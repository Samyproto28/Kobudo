import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { REVIEW_COMMENT_MARKER } from "../src/domain/review-formatters.js";
import { selectFindings, selectPullRequestStates, selectReviewRuns } from "./helpers.js";
import {
  createSeam2Context,
  expectedFindingId,
  expectedFingerprint,
  HEAD_A,
  HEAD_B,
  HEAD_C,
  makeSnapshot,
  REF,
  type Seam2Context,
} from "./seam2-support.js";

let ctx: Seam2Context;

beforeEach(async () => {
  ctx = await createSeam2Context();
});

afterEach(async () => {
  await ctx.close();
});

async function readDatabaseDump(): Promise<string> {
  const tables = await Promise.all([
    ctx.db.client.query("SELECT * FROM jobs"),
    ctx.db.client.query("SELECT * FROM review_runs"),
    ctx.db.client.query("SELECT * FROM pull_request_states"),
    ctx.db.client.query("SELECT * FROM findings"),
  ]);
  return JSON.stringify(tables.map((table) => table.rows));
}

function varDump(): string {
  return JSON.stringify({
    events: ctx.analyticsRecorder.events,
    violations: ctx.analyticsRecorder.violations,
  });
}

function expectNoLeaks(
  label: string,
  text: string,
  forbidden: readonly string[],
): void {
  for (const value of forbidden) {
    expect(text, `${label} leaked raw value`).not.toContain(value);
  }
}

describe("Seam 2 PHP deterministic review", () => {
  it("reviews a positive PHP PR snapshot with one comment, a neutral Check and metadata-only findings", async () => {
    const rawSentinels = [
      "userControlledPhpPayload",
      "dynamicInput",
      "dynamicPhpCommand",
      "eval($userControlledPhpPayload)",
      'shell_exec($dynamicPhpCommand)',
      '$_GET["dynamicInput"]',
      '"ls " . $userControlledPhpPayload',
    ];
    const patch = [
      "@@ -0,0 +1,5 @@",
      "+<?php",
      '+$userControlledPhpPayload = $_GET["dynamicInput"];',
      "+eval($userControlledPhpPayload);",
      '+$dynamicPhpCommand = "ls " . $userControlledPhpPayload;',
      "+shell_exec($dynamicPhpCommand);",
    ].join("\n");

    ctx.github.setSnapshot(
      makeSnapshot([{ path: "app/handler.php", patch }], HEAD_A),
    );
    const accepted = await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const result = await ctx.runWorkerPass();
    expect(result).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });

    const comments = ctx.github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected one PHP comment");
    expect(comment.body).toContain(REVIEW_COMMENT_MARKER);
    expect(comment.body).toContain("Hallazgos activos: 2");
    expect(comment.body).toContain("php-dynamic-code-execution");
    expect(comment.body).toContain("php-command-injection");
    expect(comment.body).toContain("app/handler.php:3");
    expect(comment.body).toContain("app/handler.php:5");
    expect(comment.body).toContain(
      "El diff agrega una llamada que evalúa texto como código en tiempo de ejecución.",
    );
    expect(comment.body).toContain(
      "Si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en el servidor.",
    );
    expect(comment.body).toContain(
      "El diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal.",
    );
    expect(comment.body).toContain(
      "Si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor.",
    );
    expect(comment.body).toContain("Explicación");
    expect(comment.body).toContain("Impacto");
    expect(comment.body).not.toContain("php:eval:call");
    expect(comment.body).not.toContain("php:shell_exec:dynamic-command");
    for (const sentinel of rawSentinels) {
      expect(comment.body).not.toContain(sentinel);
    }
    expect(comment.body).not.toContain("@@");

    const checks = ctx.github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected one PHP check");
    expect(check).toMatchObject({
      headSha: HEAD_A,
      status: "completed",
      conclusion: "neutral",
      externalId: `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_A}`,
    });
    expect(check.summary).toContain("2 hallazgos activos");

    const evalFingerprint = expectedFingerprint("php:eval:call");
    const commandFingerprint = expectedFingerprint("php:shell_exec:dynamic-command");
    const findings = await selectFindings(ctx.db.client);
    expect(findings).toHaveLength(2);
    const byRule = new Map(findings.map((finding) => [finding.rule_id, finding]));
    expect(byRule.get("php-dynamic-code-execution")).toMatchObject({
      id: expectedFindingId("php-dynamic-code-execution", "app/handler.php", evalFingerprint),
      installation_id: REF.installationId,
      repository_id: REF.repositoryId,
      repo_full_name: REF.repoFullName,
      pr_number: REF.prNumber,
      rule_id: "php-dynamic-code-execution",
      file: "app/handler.php",
      line: 3,
      severity: "high",
      fingerprint_hex: evalFingerprint,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
      resolved_at: null,
    });
    expect(byRule.get("php-command-injection")).toMatchObject({
      id: expectedFindingId(
        "php-command-injection",
        "app/handler.php",
        commandFingerprint,
      ),
      rule_id: "php-command-injection",
      file: "app/handler.php",
      line: 5,
      severity: "high",
      fingerprint_hex: commandFingerprint,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
      resolved_at: null,
    });
    for (const finding of findings) {
      expect(finding.fingerprint_hex).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(finding)).not.toContain("php:eval:call");
      expect(JSON.stringify(finding)).not.toContain("php:shell_exec:dynamic-command");
    }

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      head_sha: HEAD_A,
      status: "completed",
      outcome: "findings",
      check_run_id: check.id,
    });
    const states = await selectPullRequestStates(ctx.db.client);
    expect(states[0]).toMatchObject({
      comment_id: comment.id,
      comment_url: comment.url,
      latest_reviewed_head_sha: HEAD_A,
    });

    const forbidden = [
      ...rawSentinels,
      "<?php",
      "php:eval:call",
      "php:shell_exec:dynamic-command",
    ];
    const dbDump = await readDatabaseDump();
    const logDump = JSON.stringify(ctx.logEvents);
    const analyticsDump = varDump();
    expect(ctx.logEvents.length).toBeGreaterThan(0);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);

    expectNoLeaks("review comment", comment.body, forbidden);
    expectNoLeaks("database dump", dbDump, forbidden);
    expectNoLeaks("captured logs", logDump, forbidden);
    expectNoLeaks("analytics recorder", analyticsDump, forbidden);
  });

  it("publishes a brief no-findings comment and a success Check for a negative PHP PR snapshot", async () => {
    const rawSentinels = [
      "ignoredPhpComment",
      "ignoredPhpHash",
      "ignoredPhpBlock",
      "ignoredPhpString",
      "ignoredPhpNowdoc",
      "ignoredPhpHeredoc",
    ];
    const patch = [
      "@@ -0,0 +1,20 @@",
      "+<?php",
      "+// eval($ignoredPhpComment);",
      "+# system($ignoredPhpHash);",
      "+/* shell_exec($ignoredPhpBlock);",
      "+   exec($ignoredPhpBlock); */",
      '+$note = "eval($ignoredPhpString) and system($ignoredPhpString)";',
      "+$single = 'shell_exec($ignoredPhpString)';",
      '+shell_exec("ls -la");',
      "+system('whoami');",
      '+exec("git status", $output);',
      "+$out = <<<'NOWDOC'",
      "+passthru($ignoredPhpNowdoc)",
      "+NOWDOC;",
      "+$doc = <<<HEREDOC",
      "+passthru($ignoredPhpHeredoc)",
      "+HEREDOC;",
      '+shell_exec(<<<CMD',
      "+ls -la",
      "+CMD",
      "+);",
    ].join("\n");

    ctx.github.setSnapshot(
      makeSnapshot([{ path: "app/safe.php", patch }], HEAD_A),
    );
    await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const result = await ctx.runWorkerPass();
    expect(result).toMatchObject({ kind: "completed", outcome: "no_findings" });

    expect(await selectFindings(ctx.db.client)).toHaveLength(0);

    const comments = ctx.github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected one comment");
    expect(comment.body).toContain(REVIEW_COMMENT_MARKER);
    expect(comment.body).toContain("sin hallazgos");
    expect(comment.body.length).toBeLessThan(400);
    expect(comment.body).not.toContain("php-dynamic-code-execution");
    expect(comment.body).not.toContain("php-command-injection");

    const checks = ctx.github.checksFor(REF);
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({
      headSha: HEAD_A,
      status: "completed",
      conclusion: "success",
    });
    expect(checks[0]?.title.toLowerCase()).toContain("sin hallazgos");

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs[0]).toMatchObject({ status: "completed", outcome: "no_findings" });

    const forbidden = [
      ...rawSentinels,
      "<?php",
      "shell_exec(",
      "passthru(",
      "system(",
      "exec(",
      "NOWDOC",
      "HEREDOC",
      "ls -la",
      "whoami",
      "git status",
    ];
    const dbDump = await readDatabaseDump();
    const logDump = JSON.stringify(ctx.logEvents);
    const analyticsDump = varDump();
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);

    expectNoLeaks("review comment", comment.body, forbidden);
    expectNoLeaks("database dump", dbDump, forbidden);
    expectNoLeaks("captured logs", logDump, forbidden);
    expectNoLeaks("analytics recorder", analyticsDump, forbidden);
  });

  it("resolves a PHP finding on a corrective push with the same comment ID, no duplicate or reopen, and preserves the old head Check", async () => {
    const rawSentinels = [
      "userControlledPhpPayload",
      "dynamicInput",
      "phpInput",
      "eval($userControlledPhpPayload)",
      "eval($phpInput)",
    ];

    const patchA = [
      "@@ -0,0 +1,3 @@",
      "+<?php",
      '+$userControlledPhpPayload = $_GET["dynamicInput"];',
      "+eval($userControlledPhpPayload);",
    ].join("\n");
    ctx.github.setSnapshot(
      makeSnapshot([{ path: "app/handler.php", patch: patchA }], HEAD_A),
    );
    const acceptedA = await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const first = await ctx.runWorkerPass();
    expect(first).toMatchObject({
      kind: "completed",
      jobId: acceptedA.jobId,
      outcome: "findings",
    });

    const commentA = ctx.github.commentsFor(REF)[0];
    if (commentA === undefined) throw new Error("expected comment A");
    const firstCommentBody = commentA.body;
    expect(firstCommentBody).toContain("app/handler.php:3");
    expect(firstCommentBody).toContain("php-dynamic-code-execution");
    expect(firstCommentBody).not.toContain("php:eval:call");

    const checkA = ctx.github.checksFor(REF)[0];
    if (checkA === undefined) throw new Error("expected check A");
    const checkASnapshot = {
      id: checkA.id,
      headSha: checkA.headSha,
      status: checkA.status,
      conclusion: checkA.conclusion,
      title: checkA.title,
      summary: checkA.summary,
      detailsUrl: checkA.detailsUrl,
    };
    expect(checkA).toMatchObject({
      headSha: HEAD_A,
      status: "completed",
      conclusion: "neutral",
    });

    const fingerprint = expectedFingerprint("php:eval:call");
    const findingId = expectedFindingId(
      "php-dynamic-code-execution",
      "app/handler.php",
      fingerprint,
    );
    const findingsA = await selectFindings(ctx.db.client);
    expect(findingsA).toHaveLength(1);
    expect(findingsA[0]).toMatchObject({
      id: findingId,
      rule_id: "php-dynamic-code-execution",
      file: "app/handler.php",
      line: 3,
      severity: "high",
      fingerprint_hex: fingerprint,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
      resolved_at: null,
    });
    expect(JSON.stringify(findingsA[0])).not.toContain("php:eval:call");

    // Corrective push: the eval call disappears.
    ctx.clock.advance(10_000);
    const patchB = [
      "@@ -0,0 +1,3 @@",
      "+<?php",
      '+$phpInput = $_GET["dynamicInput"]; // no dynamic call here',
      '+$safe = "eval($phpInput)";',
    ].join("\n");
    ctx.github.setSnapshot(
      makeSnapshot([{ path: "app/handler.php", patch: patchB }], HEAD_B),
    );
    const acceptedB = await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    const second = await ctx.runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: acceptedB.jobId,
      outcome: "no_findings",
    });

    const commentsB = ctx.github.commentsFor(REF);
    expect(commentsB).toHaveLength(1);
    const commentB = commentsB[0];
    if (commentB === undefined) throw new Error("expected comment B");
    expect(commentB.id).toBe(commentA.id);
    expect(commentB.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentB.body).toContain("sin hallazgos");
    expect(commentB.body.length).toBeLessThan(400);
    expect(commentB.body).not.toContain("php-dynamic-code-execution");
    expect(commentB.body).not.toContain("app/handler.php:3");
    expect(ctx.github.commentCalls).toHaveLength(2);
    expect(ctx.github.commentCalls[1]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsB = await selectFindings(ctx.db.client);
    expect(findingsB).toHaveLength(1);
    const evalB = findingsB[0];
    if (evalB === undefined) throw new Error("expected resolved finding");
    expect(evalB).toMatchObject({
      id: findingId,
      rule_id: "php-dynamic-code-execution",
      file: "app/handler.php",
      line: 3,
      severity: "high",
      fingerprint_hex: fingerprint,
      occurrence: 1,
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(evalB.resolved_at).toBeInstanceOf(Date);
    const resolvedAt = evalB.resolved_at;

    const checksB = ctx.github.checksFor(REF);
    expect(checksB).toHaveLength(2);
    const checkB = checksB.find((check) => check.headSha === HEAD_B);
    if (checkB === undefined) throw new Error("expected check B");
    expect(checkB.id).not.toBe(checkA.id);
    expect(checkB).toMatchObject({
      headSha: HEAD_B,
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });
    expect(checkB.title.toLowerCase()).toContain("sin hallazgos");
    expect(checkA).toMatchObject(checkASnapshot);

    // Reintroducing the pattern does not reopen the resolved finding.
    ctx.clock.advance(10_000);
    const patchC = [
      "@@ -0,0 +1,3 @@",
      "+<?php",
      '+$phpInput = $_GET["dynamicInput"];',
      "+eval($phpInput);",
    ].join("\n");
    ctx.github.setSnapshot(
      makeSnapshot([{ path: "app/handler.php", patch: patchC }], HEAD_C),
    );
    const acceptedC = await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_C });
    const third = await ctx.runWorkerPass();
    expect(third).toMatchObject({
      kind: "completed",
      jobId: acceptedC.jobId,
      outcome: "no_findings",
    });

    const commentsC = ctx.github.commentsFor(REF);
    expect(commentsC).toHaveLength(1);
    const commentC = commentsC[0];
    if (commentC === undefined) throw new Error("expected comment C");
    expect(commentC.id).toBe(commentA.id);
    expect(commentC.body).toContain("sin hallazgos");
    expect(commentC.body).not.toContain("php-dynamic-code-execution");
    expect(commentC.body).not.toContain("app/handler.php");
    expect(ctx.github.commentCalls).toHaveLength(3);
    expect(ctx.github.commentCalls.slice(1).map((call) => call.existingCommentId)).toEqual([
      commentA.id,
      commentA.id,
    ]);
    expect(ctx.github.commentCalls.every((call) => call.marker === REVIEW_COMMENT_MARKER)).toBe(
      true,
    );

    const findingsC = await selectFindings(ctx.db.client);
    expect(findingsC).toHaveLength(1);
    const evalC = findingsC[0];
    if (evalC === undefined) throw new Error("expected terminal finding");
    expect(evalC).toMatchObject({
      id: findingId,
      line: 3,
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(evalC.resolved_at?.getTime()).toBe(resolvedAt?.getTime());

    const checksC = ctx.github.checksFor(REF);
    expect(checksC).toHaveLength(3);
    expect(new Set(checksC.map((check) => check.id)).size).toBe(3);
    expect(new Set(checksC.map((check) => check.headSha)).size).toBe(3);
    const checkC = checksC.find((check) => check.headSha === HEAD_C);
    if (checkC === undefined) throw new Error("expected check C");
    expect(checkC).toMatchObject({ status: "completed", conclusion: "success" });
    expect(checkA).toMatchObject(checkASnapshot);
    expect(checkB).toMatchObject({
      id: checkB.id,
      headSha: HEAD_B,
      status: "completed",
      conclusion: "success",
    });

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(3);
    expect(runs.map((run) => run.head_sha).sort()).toEqual(
      [HEAD_A, HEAD_B, HEAD_C].sort(),
    );
    expect(runs.find((run) => run.head_sha === HEAD_A)).toMatchObject({
      outcome: "findings",
      check_run_id: checkA.id,
    });
    expect(runs.find((run) => run.head_sha === HEAD_B)).toMatchObject({
      outcome: "no_findings",
      check_run_id: checkB.id,
    });
    expect(runs.find((run) => run.head_sha === HEAD_C)).toMatchObject({
      outcome: "no_findings",
      check_run_id: checkC.id,
    });

    const forbidden = [
      ...rawSentinels,
      "<?php",
      "@@",
      "php:eval:call",
    ];
    const dbDump = await readDatabaseDump();
    const logDump = JSON.stringify(ctx.logEvents);
    const analyticsDump = varDump();
    expect(ctx.logEvents.length).toBeGreaterThan(0);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);

    expectNoLeaks("initial review comment", firstCommentBody, forbidden);
    expectNoLeaks("database dump", dbDump, forbidden);
    expectNoLeaks("captured logs", logDump, forbidden);
    expectNoLeaks("analytics recorder", analyticsDump, forbidden);
    for (const comment of commentsC) {
      expectNoLeaks("recheck comment", comment.body, forbidden);
    }
  });
});
