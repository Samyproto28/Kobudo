import { createHmac, generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { handleGitHubWebhook } from "../src/application/handle-github-webhook.js";
import { processNextReviewJob } from "../src/application/process-review-job.js";
import {
  GitHubAppGateway,
  type GitHubHttpRequest,
  type GitHubHttpResponse,
} from "../src/infrastructure/github/github-app-gateway.js";
import { FingerprintHmac } from "../src/infrastructure/fingerprint/fingerprint-hmac.js";
import { createSafeLogger } from "../src/infrastructure/logging/safe-logger.js";
import { createAnalyticsRecorder } from "./analytics-recorder.js";
import {
  createTestDatabase,
  TestClock,
  type TestDatabase,
} from "./helpers.js";
import {
  createSeam2Context,
  expectedFingerprint,
  HEAD_A,
  HEAD_B,
  HEAD_C,
  HMAC_SECRET,
  makeSnapshot,
  PR_HTML_URL,
  REF,
  WEBHOOK_SECRET,
} from "./seam2-support.js";

const ALLOWED_TABLES = ["findings", "jobs", "pull_request_states", "review_runs"] as const;
type AllowedTable = (typeof ALLOWED_TABLES)[number];

const ALLOWED_COLUMNS: Readonly<Record<AllowedTable, readonly string[]>> = {
  jobs: [
    "id",
    "kind",
    "installation_id",
    "repository_id",
    "repo_full_name",
    "pr_number",
    "head_sha",
    "action",
    "dedupe_key",
    "status",
    "attempts",
    "max_attempts",
    "available_at",
    "lease_owner",
    "lease_until",
    "last_error_code",
    "created_at",
    "updated_at",
  ],
  review_runs: [
    "id",
    "installation_id",
    "repository_id",
    "repo_full_name",
    "pr_number",
    "head_sha",
    "status",
    "outcome",
    "check_run_id",
    "check_external_id",
    "failure_reason",
    "started_at",
    "finished_at",
  ],
  pull_request_states: [
    "installation_id",
    "repository_id",
    "repo_full_name",
    "pr_number",
    "comment_id",
    "comment_url",
    "latest_reviewed_head_sha",
    "updated_at",
  ],
  findings: [
    "id",
    "installation_id",
    "repository_id",
    "repo_full_name",
    "pr_number",
    "rule_id",
    "file",
    "line",
    "severity",
    "fingerprint_hex",
    "occurrence",
    "status",
    "first_seen_head_sha",
    "last_seen_head_sha",
    "created_at",
    "updated_at",
    "resolved_at",
  ],
};

const FORBIDDEN_COLUMN_NAMES: ReadonlySet<string> = new Set([
  "code",
  "raw_code",
  "diff",
  "patch",
  "head_diff",
  "body",
  "comment",
  "comment_body",
  "prompt",
  "prompts",
  "token",
  "access_token",
  "installation_token",
  "secret",
  "hmac_secret",
  "normalized_pattern",
  "normalizedpattern",
  "raw_pattern",
  "pattern",
  "email",
  "login",
]);

const EXPECTED_NORMALIZED_BY_RULE: ReadonlyMap<string, string> = new Map([
  ["js-dynamic-code-execution", "eval:call"],
  ["js-command-injection", "child_process.execSync:dynamic-command"],
  ["js-unsafe-html-sink", "innerHTML:dynamic-value"],
]);

interface DatabaseAudit {
  readonly rowsByTable: Readonly<Record<AllowedTable, readonly Record<string, unknown>[]>>;
  readonly dump: string;
}

async function readDatabaseAudit(client: TestDatabase["client"]): Promise<DatabaseAudit> {
  const tables = await client.query<{ table_name: string }>(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
  );
  expect(tables.rows.map((row) => row.table_name)).toEqual([...ALLOWED_TABLES].sort());

  const columns = await client.query<{ table_name: string; column_name: string }>(
    "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position",
  );
  const columnsByTable = new Map<string, string[]>();
  for (const row of columns.rows) {
    expect(FORBIDDEN_COLUMN_NAMES.has(row.column_name), row.column_name).toBe(false);
    const existing = columnsByTable.get(row.table_name) ?? [];
    existing.push(row.column_name);
    columnsByTable.set(row.table_name, existing);
  }
  expect([...columnsByTable.keys()].sort()).toEqual([...ALLOWED_TABLES].sort());
  for (const table of ALLOWED_TABLES) {
    expect([...(columnsByTable.get(table) ?? [])].sort(), table).toEqual(
      [...ALLOWED_COLUMNS[table]].sort(),
    );
  }

  const rowsByTable = {} as Record<AllowedTable, readonly Record<string, unknown>[]>;
  for (const table of ALLOWED_TABLES) {
    const result = await client.query<Record<string, unknown>>(`SELECT * FROM ${table}`);
    rowsByTable[table] = result.rows;
  }
  return { rowsByTable, dump: JSON.stringify(rowsByTable) };
}

function expectNotLeaked(label: string, dump: string, forbidden: readonly string[]): void {
  for (const value of forbidden) {
    expect(dump, `${label} leaked raw value`).not.toContain(value);
    const escaped = JSON.stringify(value).slice(1, -1);
    if (escaped !== value) {
      expect(dump, `${label} leaked escaped value`).not.toContain(escaped);
    }
  }
}

function expectFindingsMetadataOnly(rows: readonly Record<string, unknown>[]): void {
  expect(rows).toHaveLength(3);
  for (const row of rows) {
    const ruleId = row.rule_id;
    expect(typeof ruleId).toBe("string");
    const normalized = EXPECTED_NORMALIZED_BY_RULE.get(String(ruleId));
    if (normalized === undefined) throw new Error(`unexpected rule ${String(ruleId)}`);
    expect(row.fingerprint_hex).toBe(expectedFingerprint(normalized));
    expect(row.fingerprint_hex).toMatch(/^[0-9a-f]{64}$/);
    expect(row.status).toBe("resolved");
    expect(JSON.stringify(row)).not.toContain(normalized);
  }
}

function jsonResponse(status: number, body: unknown): GitHubHttpResponse {
  return { status, headers: {}, bodyText: JSON.stringify(body) };
}

describe("Seam 2 full-flow privacy audit", () => {
  it("keeps code, diff, prompts, tokens, secrets, comment bodies and normalized patterns out of DB, logs, gateway recorder and analytics across review and re-checks", async () => {
    const ctx = await createSeam2Context();
    try {
      const codeSentinel = "eval(userControlledSecretCode)";
      const diffSentinel = `@@ -0,0 +1 @@\n+${codeSentinel};`;
      const promptSentinel = "PROMPT_SENTINEL_TICKET06_FULL_FLOW";
      const webhookTokenSentinel = "ghs_webhook_payload_token_ticket06";
      const normalizedPatterns = [...EXPECTED_NORMALIZED_BY_RULE.values()];
      const rawPatchLines = ["execSync(commandFromUser)", "element.innerHTML = userHtml"];

      ctx.github.setSnapshot(
        makeSnapshot(
          [
            {
              path: "src/auth.ts",
              patch: [
                "@@ -1,4 +2,6 @@",
                " const keep = 1;",
                "-const removed = eval(removedFromDiff);",
                `+${codeSentinel};`,
                "+execSync(commandFromUser);",
                " context",
                "+element.innerHTML = userHtml;",
              ].join("\n"),
            },
            {
              path: "docs/guide.md",
              patch: "@@ -0,0 +1 @@\n+eval(ignoredFromMarkdown);",
            },
          ],
          HEAD_A,
        ),
      );

      await ctx.enqueueWebhook({
        action: "opened",
        headSha: HEAD_A,
        extra: {
          code: codeSentinel,
          diff: diffSentinel,
          prompt: promptSentinel,
          token: webhookTokenSentinel,
        },
      });
      const first = await ctx.runWorkerPass();
      expect(first).toMatchObject({ kind: "completed", outcome: "findings" });

      const commentAfterFirstPass = ctx.github.commentsFor(REF)[0];
      if (commentAfterFirstPass === undefined) throw new Error("expected single comment");
      const commentId = commentAfterFirstPass.id;
      const firstCommentBody = commentAfterFirstPass.body;

      ctx.clock.advance(10_000);
      ctx.github.setSnapshot(
        makeSnapshot(
          [
            {
              path: "src/auth.ts",
              patch: '@@ -0,0 +1,2 @@\n+const safeValue = "literal";\n+const other = "ok";',
            },
          ],
          HEAD_B,
        ),
      );
      await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
      const second = await ctx.runWorkerPass();
      expect(second).toMatchObject({ kind: "completed", outcome: "no_findings" });

      ctx.clock.advance(10_000);
      ctx.github.setSnapshot(
        makeSnapshot(
          [{ path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" }],
          HEAD_C,
        ),
      );
      await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_C });
      const third = await ctx.runWorkerPass();
      expect(third).toMatchObject({ kind: "completed", outcome: "no_findings" });

      const storedComments = ctx.github.commentsFor(REF);
      expect(storedComments).toHaveLength(1);
      const finalComment = storedComments[0];
      if (finalComment === undefined) throw new Error("expected single comment");
      expect(finalComment.id).toBe(commentId);
      expect(finalComment.body.toLowerCase()).toContain("sin hallazgos");
      const finalCommentBody = finalComment.body;

      for (const body of [firstCommentBody, finalCommentBody]) {
        expectNotLeaked("review comment body", body, [
          codeSentinel,
          diffSentinel,
          promptSentinel,
          webhookTokenSentinel,
          WEBHOOK_SECRET,
          HMAC_SECRET,
          "removedFromDiff",
          "ignoredFromMarkdown",
          ...normalizedPatterns,
          ...rawPatchLines,
        ]);
      }

      const database = await readDatabaseAudit(ctx.db.client);
      expect(database.rowsByTable.jobs).toHaveLength(3);
      expect(database.rowsByTable.review_runs).toHaveLength(3);
      expect(database.rowsByTable.pull_request_states).toHaveLength(1);
      expectFindingsMetadataOnly(database.rowsByTable.findings);

      const logDump = JSON.stringify(ctx.logEvents);
      expect(ctx.logEvents.length).toBeGreaterThan(0);
      const allowedLogEvents = new Set([
        "worker_started",
        "worker_stopped",
        "worker_idle",
        "worker_error",
        "job_claimed",
        "job_completed",
        "job_retry_scheduled",
        "job_failed",
      ]);
      for (const event of ctx.logEvents) {
        expect(allowedLogEvents.has(event.event)).toBe(true);
      }

      const gatewayCallDump = JSON.stringify({
        fetchCalls: ctx.github.fetchCalls,
        commentCalls: ctx.github.commentCalls,
        checkCalls: ctx.github.checkCalls,
      });
      const gatewayStoreDump = JSON.stringify({
        checks: [...ctx.github.checks.values()],
      });
      const analyticsDump = JSON.stringify({
        events: ctx.analyticsRecorder.events,
        violations: ctx.analyticsRecorder.violations,
      });

      expect(ctx.analyticsRecorder.events).toHaveLength(0);
      expect(ctx.analyticsRecorder.violations).toHaveLength(0);

      const forbidden = [
        codeSentinel,
        diffSentinel,
        promptSentinel,
        webhookTokenSentinel,
        WEBHOOK_SECRET,
        HMAC_SECRET,
        firstCommentBody,
        finalCommentBody,
        "removedFromDiff",
        "ignoredFromMarkdown",
        "userInput",
        ...normalizedPatterns,
        ...rawPatchLines,
      ];
      expectNotLeaked("database dump", database.dump, forbidden);
      expectNotLeaked("captured logs", logDump, forbidden);
      expectNotLeaked("fake gateway call records", gatewayCallDump, forbidden);
      expectNotLeaked("fake gateway check store", gatewayStoreDump, forbidden);
      expectNotLeaked("analytics recorder", analyticsDump, forbidden);

      for (const call of ctx.github.commentCalls) {
        expect(Object.keys(call).sort()).toEqual([
          "existingCommentId",
          "marker",
          "ref",
        ]);
      }
      expect(database.dump).toContain("src/auth.ts");
      expect(database.dump).not.toContain("normalized_pattern");
    } finally {
      await ctx.close();
    }
  });

  it("uses the real GitHub adapter with on-demand memory-only installation tokens and no leaks", async () => {
    const testDb = await createTestDatabase();
    const consoleSpies = (["log", "info", "warn", "error"] as const).map((method) =>
      vi.spyOn(console, method),
    );
    try {
      const clock = new TestClock(new Date("2026-12-23T12:00:00.000Z"));
      const keyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
      const privateKeyPem = keyPair.privateKey
        .export({ type: "pkcs8", format: "pem" })
        .toString();
      const privateKeyBase64 = Buffer.from(privateKeyPem, "utf8").toString("base64");
      const codeSentinel = "eval(adapterSecretCode)";
      const diffSentinel = `@@ -0,0 +1 @@\n+${codeSentinel};`;
      const promptSentinel = "PROMPT_SENTINEL_TICKET06_ADAPTER";
      const webhookTokenSentinel = "ghs_adapter_webhook_payload_sentinel";
      const normalizedPatterns = [...EXPECTED_NORMALIZED_BY_RULE.values()];
      const rawPatchLines = ["execSync(commandFromUser)", "element.innerHTML = userHtml"];

      let currentHeadSha = HEAD_A;
      let currentFiles = [
        {
          filename: "src/auth.ts",
          patch: [
            "@@ -0,0 +1,3 @@",
            `+${codeSentinel};`,
            "+execSync(commandFromUser);",
            "+element.innerHTML = userHtml;",
          ].join("\n"),
        },
      ];

      interface StoredComment {
        readonly id: number;
        body: string;
        readonly html_url: string;
      }
      interface StoredCheck {
        readonly id: number;
        readonly name: string;
        readonly head_sha: string;
        external_id: string;
        details_url: string;
        status: string;
        conclusion: string | null;
        output: { title: string; summary: string };
      }

      const tokensIssued: string[] = [];
      const transportRequests: GitHubHttpRequest[] = [];
      const commentStore: StoredComment[] = [];
      const checkStore: StoredCheck[] = [];
      let tokenCounter = 0;
      let nextCommentId = 777;
      let nextCheckId = 4321;

      const transport = async (request: GitHubHttpRequest): Promise<GitHubHttpResponse> => {
        transportRequests.push(request);
        const url = new URL(request.url);
        if (
          request.method === "POST" &&
          url.pathname === `/app/installations/${REF.installationId}/access_tokens`
        ) {
          tokenCounter += 1;
          const token = `ghs_ticket06_adapter_token_${tokenCounter}`;
          tokensIssued.push(token);
          return jsonResponse(201, { token, expires_at: "2026-12-23T13:00:00Z" });
        }
        if (
          request.method === "GET" &&
          url.pathname === `/repos/${REF.repoFullName}/pulls/${REF.prNumber}`
        ) {
          return jsonResponse(200, { head: { sha: currentHeadSha }, html_url: PR_HTML_URL });
        }
        if (
          request.method === "GET" &&
          url.pathname === `/repos/${REF.repoFullName}/pulls/${REF.prNumber}/files`
        ) {
          return jsonResponse(200, currentFiles);
        }
        if (
          request.method === "GET" &&
          url.pathname ===
            `/repos/${REF.repoFullName}/commits/${currentHeadSha}/check-runs`
        ) {
          return jsonResponse(200, {
            total_count: checkStore.length,
            check_runs: checkStore,
          });
        }
        if (
          request.method === "POST" &&
          url.pathname === `/repos/${REF.repoFullName}/check-runs`
        ) {
          const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
          const output = body.output as { title?: unknown; summary?: unknown } | undefined;
          const id = nextCheckId;
          nextCheckId += 1;
          const stored: StoredCheck = {
            id,
            name: String(body.name ?? ""),
            head_sha: String(body.head_sha ?? ""),
            external_id: String(body.external_id ?? ""),
            details_url: String(body.details_url ?? ""),
            status: String(body.status ?? ""),
            conclusion: typeof body.conclusion === "string" ? body.conclusion : null,
            output: {
              title: String(output?.title ?? ""),
              summary: String(output?.summary ?? ""),
            },
          };
          checkStore.push(stored);
          return jsonResponse(201, { id, name: stored.name });
        }
        const checkPathPrefix = `/repos/${REF.repoFullName}/check-runs/`;
        if (request.method === "PATCH" && url.pathname.startsWith(checkPathPrefix)) {
          const id = Number(url.pathname.slice(checkPathPrefix.length));
          const existing = checkStore.find((check) => check.id === id);
          if (existing === undefined) throw new Error(`unexpected_check_${id}`);
          const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
          const output = body.output as { title?: unknown; summary?: unknown } | undefined;
          existing.external_id = String(body.external_id ?? existing.external_id);
          existing.details_url = String(body.details_url ?? existing.details_url);
          existing.status = String(body.status ?? existing.status);
          if (typeof body.conclusion === "string") existing.conclusion = body.conclusion;
          if (output !== undefined) {
            existing.output = {
              title: String(output.title ?? ""),
              summary: String(output.summary ?? ""),
            };
          }
          return jsonResponse(200, { id, name: existing.name });
        }
        const commentsPath = `/repos/${REF.repoFullName}/issues/${REF.prNumber}/comments`;
        if (request.method === "GET" && url.pathname === commentsPath) {
          return jsonResponse(200, commentStore);
        }
        if (request.method === "POST" && url.pathname === commentsPath) {
          const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
          const id = nextCommentId;
          nextCommentId += 1;
          const stored: StoredComment = {
            id,
            body: String(body.body ?? ""),
            html_url: `${PR_HTML_URL}#issuecomment-${id}`,
          };
          commentStore.push(stored);
          return jsonResponse(201, { id, html_url: stored.html_url });
        }
        const commentPathPrefix = `/repos/${REF.repoFullName}/issues/comments/`;
        if (request.method === "PATCH" && url.pathname.startsWith(commentPathPrefix)) {
          const id = Number(url.pathname.slice(commentPathPrefix.length));
          const existing = commentStore.find((comment) => comment.id === id);
          if (existing === undefined) throw new Error(`unexpected_comment_${id}`);
          const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
          existing.body = String(body.body ?? "");
          return jsonResponse(200, { id, html_url: existing.html_url });
        }
        throw new Error(`unexpected_request ${request.method} ${request.url}`);
      };

      const gateway = new GitHubAppGateway({
        appId: "12345",
        privateKeyBase64,
        clock,
        http: transport,
      });
      const fingerprints = new FingerprintHmac(HMAC_SECRET);
      const analytics = createAnalyticsRecorder();
      const logLines: string[] = [];
      const log = createSafeLogger((line) => logLines.push(line));

      async function enqueueAuditWebhook(options: {
        readonly action: "opened" | "synchronize";
        readonly headSha: string;
        readonly extra?: Record<string, unknown>;
      }): Promise<string> {
        const payload = {
          action: options.action,
          installation: { id: REF.installationId },
          repository: { id: REF.repositoryId, full_name: REF.repoFullName },
          pull_request: {
            number: REF.prNumber,
            head: { sha: options.headSha },
            html_url: PR_HTML_URL,
          },
          ...(options.extra ?? {}),
        };
        const body = new TextEncoder().encode(JSON.stringify(payload));
        const signature = `sha256=${createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex")}`;
        const result = await handleGitHubWebhook(
          { rawBody: body, signatureSha256: signature, eventName: "pull_request" },
          { webhookSecret: WEBHOOK_SECRET, jobs: testDb.jobs, clock },
        );
        if (result.kind !== "accepted") throw new Error(`expected accepted, got ${result.kind}`);
        return result.jobId;
      }

      const jobA = await enqueueAuditWebhook({
        action: "opened",
        headSha: HEAD_A,
        extra: {
          code: codeSentinel,
          diff: diffSentinel,
          prompt: promptSentinel,
          token: webhookTokenSentinel,
        },
      });
      expect(tokensIssued).toHaveLength(0);
      expect(transportRequests).toHaveLength(0);

      const deps = {
        jobs: testDb.jobs,
        reviews: testDb.reviews,
        github: gateway,
        fingerprints,
        analytics: analytics.analytics,
        clock,
        log,
      };
      const first = await processNextReviewJob(deps);
      expect(first).toMatchObject({ kind: "completed", jobId: jobA, outcome: "findings" });
      expect(tokensIssued).toHaveLength(4);
      expect(commentStore).toHaveLength(1);
      const firstComment = commentStore[0];
      if (firstComment === undefined) throw new Error("expected comment after first pass");
      const commentId = firstComment.id;
      const firstCommentBody = firstComment.body;

      clock.advance(10_000);
      currentHeadSha = HEAD_B;
      currentFiles = [
        {
          filename: "src/auth.ts",
          patch: '@@ -0,0 +1 @@\n+const safeValue = "literal";',
        },
      ];
      const jobB = await enqueueAuditWebhook({ action: "synchronize", headSha: HEAD_B });
      expect(tokensIssued).toHaveLength(4);
      const second = await processNextReviewJob(deps);
      expect(second).toMatchObject({
        kind: "completed",
        jobId: jobB,
        outcome: "no_findings",
      });

      expect(tokensIssued).toHaveLength(8);
      expect(new Set(tokensIssued).size).toBe(8);
      expect(commentStore).toHaveLength(1);
      const finalComment = commentStore[0];
      if (finalComment === undefined) throw new Error("expected single comment after re-check");
      expect(finalComment.id).toBe(commentId);
      expect(finalComment.body.toLowerCase()).toContain("sin hallazgos");
      const finalCommentBody = finalComment.body;
      expect(checkStore).toHaveLength(2);

      const tokensUsedInAuthorization = new Set<string>();
      for (const request of transportRequests) {
        const bodyText = request.body ?? "";
        for (const token of tokensIssued) {
          expect(request.url).not.toContain(token);
          expect(bodyText).not.toContain(token);
        }
        const authorization = request.headers.Authorization ?? "";
        expect(authorization.startsWith("Bearer ")).toBe(true);
        if (request.url.includes("/access_tokens")) {
          for (const token of tokensIssued) {
            expect(authorization).not.toContain(token);
          }
        } else {
          const token = authorization.slice("Bearer ".length);
          expect(tokensIssued).toContain(token);
          tokensUsedInAuthorization.add(token);
        }
      }
      expect([...tokensUsedInAuthorization].sort()).toEqual([...tokensIssued].sort());

      const database = await readDatabaseAudit(testDb.client);
      expect(database.rowsByTable.jobs).toHaveLength(2);
      expect(database.rowsByTable.review_runs).toHaveLength(2);
      expect(database.rowsByTable.pull_request_states).toHaveLength(1);
      expectFindingsMetadataOnly(database.rowsByTable.findings);

      const parsedLogs = logLines.map((line) => {
        const parsed: unknown = JSON.parse(line);
        expect(isRecord(parsed)).toBe(true);
        return parsed as Record<string, unknown>;
      });
      expect(parsedLogs.length).toBeGreaterThan(0);
      const allowedLogEvents = new Set([
        "worker_started",
        "worker_stopped",
        "worker_idle",
        "worker_error",
        "job_claimed",
        "job_completed",
        "job_retry_scheduled",
        "job_failed",
      ]);
      for (const event of parsedLogs) {
        expect(typeof event.event).toBe("string");
        expect(allowedLogEvents.has(String(event.event))).toBe(true);
      }
      const logDump = logLines.join("\n");
      const analyticsDump = JSON.stringify({
        events: analytics.events,
        violations: analytics.violations,
      });
      const resultDump = JSON.stringify([first, second]);
      const transportNonHeaderDump = JSON.stringify(
        transportRequests.map((request) => ({
          method: request.method,
          url: request.url,
          body: request.body,
        })),
      );
      const githubStoreDump = JSON.stringify({
        comments: commentStore,
        checks: checkStore,
      });

      expect(analytics.events).toHaveLength(0);
      expect(analytics.violations).toHaveLength(0);

      const forbiddenEverywhere = [
        codeSentinel,
        diffSentinel,
        promptSentinel,
        webhookTokenSentinel,
        WEBHOOK_SECRET,
        HMAC_SECRET,
        privateKeyBase64,
        privateKeyPem,
        ...tokensIssued,
        ...normalizedPatterns,
        ...rawPatchLines,
      ];
      expectNotLeaked("database dump", database.dump, [
        ...forbiddenEverywhere,
        firstCommentBody,
        finalCommentBody,
      ]);
      expectNotLeaked("safe log lines", logDump, [
        ...forbiddenEverywhere,
        firstCommentBody,
        finalCommentBody,
      ]);
      expectNotLeaked("analytics recorder", analyticsDump, [
        ...forbiddenEverywhere,
        firstCommentBody,
        finalCommentBody,
      ]);
      expectNotLeaked("worker results", resultDump, [
        ...forbiddenEverywhere,
        firstCommentBody,
        finalCommentBody,
      ]);
      expectNotLeaked("transport urls and bodies", transportNonHeaderDump, forbiddenEverywhere);
      expectNotLeaked("simulated GitHub store", githubStoreDump, forbiddenEverywhere);

      const consoleCalls = consoleSpies.reduce(
        (total, spy) => total + spy.mock.calls.length,
        0,
      );
      expect(consoleCalls).toBe(0);
    } finally {
      for (const spy of consoleSpies) spy.mockRestore();
      await testDb.close();
    }
  });
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
