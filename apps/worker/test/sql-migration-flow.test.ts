import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { REVIEW_COMMENT_MARKER } from "../src/domain/review-formatters.js";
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
import {
  selectFindings,
  selectJobs,
  selectPullRequestStates,
  selectReviewRuns,
  type FindingRow,
} from "./helpers.js";

const POSITIVE_FILE = "supabase/migrations/20261224_01_init.sql";
const SAFE_FILE = "supabase/migrations/20261224_02_safe.sql";
const FIX_FILE = "supabase/migrations/20261224_03_fix.sql";

const TABLE_DESCRIPTOR = "sql:table-public:no-rls";
const USING_ANON_DESCRIPTOR = "sql:policy:using-true:anon";
const DISABLE_DESCRIPTOR = "sql:migration:disable-rls";
const DROP_DESCRIPTOR = "sql:migration:drop-policy";

const TABLE_EXPLANATION =
  "El diff agrega una tabla en el esquema público sin habilitar Row Level Security en el SQL agregado.";
const TABLE_IMPACT =
  "Sin Row Level Security, los roles expuestos podrían leer o modificar las filas de la tabla si tienen permisos sobre ella.";
const POLICY_EXPLANATION =
  "El diff agrega o modifica una política de Row Level Security con una condición trivial que permite todas las filas a un rol expuesto.";
const POLICY_IMPACT =
  "La política anula la protección de Row Level Security y expone todas las filas de la tabla a ese rol.";
const REMOVAL_EXPLANATION =
  "El diff agrega una migración que desactiva Row Level Security o elimina una política existente.";
const REMOVAL_IMPACT =
  "La tabla puede quedar expuesta sin Row Level Security o sin la política que restringía el acceso a sus filas.";

const ALLOWED_LOG_EVENTS = new Set([
  "worker_started",
  "worker_stopped",
  "worker_idle",
  "worker_error",
  "job_claimed",
  "job_completed",
  "job_retry_scheduled",
  "job_failed",
]);

function expectNotLeaked(label: string, dump: string, forbidden: readonly string[]): void {
  for (const value of forbidden) {
    expect(dump, `${label} leaked ${value}`).not.toContain(value);
  }
}

let ctx: Seam2Context;

beforeEach(async () => {
  ctx = await createSeam2Context();
});

afterEach(async () => {
  await ctx.close();
});

async function databaseDump(context: Seam2Context): Promise<string> {
  const client = context.db.client;
  return JSON.stringify({
    jobs: await selectJobs(client),
    reviewRuns: await selectReviewRuns(client),
    states: await selectPullRequestStates(client),
    findings: await selectFindings(client),
  });
}

function forbiddenSqlLeaks(): readonly string[] {
  return [
    "CREATE TABLE",
    "CREATE POLICY",
    "ALTER TABLE",
    "DROP POLICY",
    "ROW LEVEL SECURITY",
    "USING (true)",
    "WITH CHECK",
    "public.orders",
    "public.billing",
    "public.accounts",
    "read all orders",
    "strict billing",
    "own accounts",
    "owner_id",
    "auth.uid",
    TABLE_DESCRIPTOR,
    USING_ANON_DESCRIPTOR,
    DISABLE_DESCRIPTOR,
    DROP_DESCRIPTOR,
  ];
}

function positivePatch(): string {
  return [
    "@@ -0,0 +1,7 @@",
    "+CREATE TABLE public.orders (",
    "+  id uuid primary key,",
    "+  owner_id uuid",
    "+);",
    '+CREATE POLICY "read all orders" ON public.orders FOR SELECT TO anon USING (true);',
    "+ALTER TABLE public.billing DISABLE ROW LEVEL SECURITY;",
    '+DROP POLICY "strict billing" ON public.billing;',
  ].join("\n");
}

function safePatch(): string {
  return [
    "@@ -0,0 +1,5 @@",
    "+CREATE TABLE public.accounts (",
    "+  id uuid primary key",
    "+);",
    "+ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;",
    '+CREATE POLICY "own accounts" ON public.accounts TO authenticated USING (owner_id = auth.uid());',
  ].join("\n");
}

function fixPatch(): string {
  return [
    "@@ -0,0 +1,4 @@",
    "+CREATE TABLE public.accounts (",
    "+  id uuid primary key",
    "+);",
    "+ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;",
    '+CREATE POLICY "own accounts" ON public.accounts FOR SELECT TO authenticated USING (owner_id = auth.uid());',
  ].join("\n");
}

function retryPatch(): string {
  return [
    "@@ -0,0 +1 @@",
    '+CREATE POLICY "read all orders" ON public.orders TO anon USING (true);',
  ].join("\n");
}

function expectedMetadataRow(input: {
  readonly ruleId: string;
  readonly file: string;
  readonly line: number;
  readonly descriptor: string;
}): {
  readonly id: string;
  readonly ruleId: string;
  readonly file: string;
  readonly line: number;
  readonly severity: string;
  readonly fingerprint: string;
  readonly occurrence: number;
} {
  const fingerprint = expectedFingerprint(input.descriptor);
  return {
    id: expectedFindingId(input.ruleId, input.file, fingerprint, 1),
    ruleId: input.ruleId,
    file: input.file,
    line: input.line,
    severity: "high",
    fingerprint,
    occurrence: 1,
  };
}

function summarizeFinding(row: FindingRow): {
  readonly id: string;
  readonly ruleId: string;
  readonly file: string;
  readonly line: number;
  readonly severity: string;
  readonly fingerprint: string;
  readonly occurrence: number;
} {
  return {
    id: row.id,
    ruleId: row.rule_id,
    file: row.file,
    line: row.line,
    severity: row.severity,
    fingerprint: row.fingerprint_hex,
    occurrence: row.occurrence,
  };
}

describe("Seam 2 SQL migration review", () => {
  it("publishes one neutral comment and Check for positive SQL findings without leaking SQL or descriptors", async () => {
    ctx.github.setSnapshot(
      makeSnapshot([{ path: POSITIVE_FILE, patch: positivePatch() }], HEAD_A),
    );
    const accepted = await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    expect(accepted.duplicate).toBe(false);

    const result = await ctx.runWorkerPass();
    expect(result).toMatchObject({ kind: "completed", jobId: accepted.jobId, outcome: "findings" });

    const comments = ctx.github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected single comment");
    expect(comment.body).toContain(REVIEW_COMMENT_MARKER);
    expect(comment.body).toContain("Hallazgos activos: 4.");
    expect(comment.body).toContain("Regla:** `sql-table-without-rls`");
    expect(comment.body).toContain(`Ubicación:** \`${POSITIVE_FILE}:1\``);
    expect(comment.body).toContain("Regla:** `sql-permissive-rls-policy`");
    expect(comment.body).toContain(`Ubicación:** \`${POSITIVE_FILE}:5\``);
    expect(comment.body).toContain("Regla:** `sql-migration-rls-removal`");
    expect(comment.body).toContain(`Ubicación:** \`${POSITIVE_FILE}:6\``);
    expect(comment.body).toContain(`Ubicación:** \`${POSITIVE_FILE}:7\``);
    expect(comment.body).toContain(TABLE_EXPLANATION);
    expect(comment.body).toContain(TABLE_IMPACT);
    expect(comment.body).toContain(POLICY_EXPLANATION);
    expect(comment.body).toContain(POLICY_IMPACT);
    expect(comment.body).toContain(REMOVAL_EXPLANATION);
    expect(comment.body).toContain(REMOVAL_IMPACT);

    const checks = ctx.github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected check");
    expect(check).toMatchObject({
      headSha: HEAD_A,
      status: "completed",
      conclusion: "neutral",
      title: "Revisión de PR con hallazgos",
      detailsUrl: comment.url,
    });
    expect(check.summary).toBe(
      "Se revisó el diff actual (1 archivo revisado) y se encontraron 4 hallazgos activos. Por severidad: Alta 4, Media 0, Baja 0.",
    );

    const findings = await selectFindings(ctx.db.client);
    expect(findings).toHaveLength(4);
    const expected = [
      expectedMetadataRow({
        ruleId: "sql-table-without-rls",
        file: POSITIVE_FILE,
        line: 1,
        descriptor: TABLE_DESCRIPTOR,
      }),
      expectedMetadataRow({
        ruleId: "sql-permissive-rls-policy",
        file: POSITIVE_FILE,
        line: 5,
        descriptor: USING_ANON_DESCRIPTOR,
      }),
      expectedMetadataRow({
        ruleId: "sql-migration-rls-removal",
        file: POSITIVE_FILE,
        line: 6,
        descriptor: DISABLE_DESCRIPTOR,
      }),
      expectedMetadataRow({
        ruleId: "sql-migration-rls-removal",
        file: POSITIVE_FILE,
        line: 7,
        descriptor: DROP_DESCRIPTOR,
      }),
    ];
    expect(findings.map(summarizeFinding)).toEqual(expected);
    for (const finding of findings) {
      expect(finding).toMatchObject({
        status: "open",
        first_seen_head_sha: HEAD_A,
        last_seen_head_sha: HEAD_A,
        resolved_at: null,
      });
      expect(finding.fingerprint_hex).toMatch(/^[0-9a-f]{64}$/);
    }

    const dbDump = await databaseDump(ctx);
    const logDump = JSON.stringify(ctx.logEvents);
    const analyticsDump = JSON.stringify({
      events: ctx.analyticsRecorder.events,
      violations: ctx.analyticsRecorder.violations,
    });
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    expect(ctx.logEvents.length).toBeGreaterThan(0);
    for (const event of ctx.logEvents) {
      expect(ALLOWED_LOG_EVENTS.has(event.event)).toBe(true);
    }
    const leaks = forbiddenSqlLeaks();
    expectNotLeaked("comment", comment.body, leaks);
    expectNotLeaked("database", dbDump, leaks);
    expectNotLeaked("logs", logDump, leaks);
    expectNotLeaked("analytics", analyticsDump, leaks);
    expectNotLeaked("worker result", JSON.stringify(result), leaks);
  });

  it("publishes a brief success comment and Check for a safe SQL migration PR", async () => {
    ctx.github.setSnapshot(makeSnapshot([{ path: SAFE_FILE, patch: safePatch() }], HEAD_A));
    await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });

    const result = await ctx.runWorkerPass();
    expect(result).toMatchObject({ kind: "completed", outcome: "no_findings" });

    const comments = ctx.github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected single comment");
    expect(comment.body.toLowerCase()).toContain("sin hallazgos");
    expect(comment.body).not.toContain("Hallazgos activos:");

    const checks = ctx.github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected check");
    expect(check).toMatchObject({
      headSha: HEAD_A,
      status: "completed",
      conclusion: "success",
      title: "Revisión de PR sin hallazgos",
      detailsUrl: comment.url,
    });
    expect(check.summary).toBe(
      "Se revisó el diff actual (1 archivo revisado) sin hallazgos activos.",
    );

    expect(await selectFindings(ctx.db.client)).toEqual([]);

    const dbDump = await databaseDump(ctx);
    const logDump = JSON.stringify(ctx.logEvents);
    const analyticsDump = JSON.stringify({
      events: ctx.analyticsRecorder.events,
      violations: ctx.analyticsRecorder.violations,
    });
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    const leaks = forbiddenSqlLeaks();
    expectNotLeaked("comment", comment.body, leaks);
    expectNotLeaked("database", dbDump, leaks);
    expectNotLeaked("logs", logDump, leaks);
    expectNotLeaked("analytics", analyticsDump, leaks);
  });

  it("resolves SQL findings on a corrective push with the same comment ID and preserves the old head Check", async () => {
    ctx.github.setSnapshot(
      makeSnapshot([{ path: POSITIVE_FILE, patch: positivePatch() }], HEAD_A),
    );
    await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const first = await ctx.runWorkerPass();
    expect(first).toMatchObject({ kind: "completed", outcome: "findings" });

    const commentA = ctx.github.commentsFor(REF)[0];
    const checkA = ctx.github.checksFor(REF)[0];
    if (commentA === undefined || checkA === undefined) {
      throw new Error("expected comment and check");
    }
    const commentId = commentA.id;
    const checkASnapshot = {
      id: checkA.id,
      headSha: checkA.headSha,
      status: checkA.status,
      conclusion: checkA.conclusion,
      title: checkA.title,
      summary: checkA.summary,
      detailsUrl: checkA.detailsUrl,
      externalId: checkA.externalId,
    };
    const resolvedSnapshot = (await selectFindings(ctx.db.client)).map((row) => ({
      id: row.id,
      rule_id: row.rule_id,
      file: row.file,
      line: row.line,
      fingerprint_hex: row.fingerprint_hex,
    }));

    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(makeSnapshot([{ path: FIX_FILE, patch: fixPatch() }], HEAD_B));
    await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    const second = await ctx.runWorkerPass();
    expect(second).toMatchObject({ kind: "completed", outcome: "no_findings" });

    const commentsB = ctx.github.commentsFor(REF);
    expect(commentsB).toHaveLength(1);
    const commentB = commentsB[0];
    if (commentB === undefined) throw new Error("expected single comment");
    expect(commentB.id).toBe(commentId);
    expect(commentB.body.toLowerCase()).toContain("sin hallazgos");
    expect(commentB.body).not.toContain("sql-table-without-rls");
    expect(ctx.github.commentCalls[1]).toMatchObject({
      existingCommentId: commentId,
      marker: REVIEW_COMMENT_MARKER,
    });

    const checksB = ctx.github.checksFor(REF);
    expect(checksB).toHaveLength(2);
    const checkB = checksB.find((check) => check.headSha === HEAD_B);
    if (checkB === undefined) throw new Error("expected HEAD_B check");
    expect(checkB).toMatchObject({
      status: "completed",
      conclusion: "success",
      title: "Revisión de PR sin hallazgos",
      detailsUrl: commentB.url,
    });
    expect(checksB.find((check) => check.id === checkA.id)).toMatchObject(checkASnapshot);

    const afterResolve = await selectFindings(ctx.db.client);
    expect(afterResolve).toHaveLength(4);
    for (const row of afterResolve) {
      expect(row.status).toBe("resolved");
      expect(row.first_seen_head_sha).toBe(HEAD_A);
      expect(row.last_seen_head_sha).toBe(HEAD_A);
      expect(row.resolved_at).toBeInstanceOf(Date);
    }
    const resolvedAt = afterResolve.map((row) => row.resolved_at?.getTime());

    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(makeSnapshot([{ path: POSITIVE_FILE, patch: retryPatch() }], HEAD_C));
    await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_C });
    const third = await ctx.runWorkerPass();
    expect(third).toMatchObject({ kind: "completed", outcome: "no_findings" });

    const commentsC = ctx.github.commentsFor(REF);
    expect(commentsC).toHaveLength(1);
    const commentC = commentsC[0];
    if (commentC === undefined) throw new Error("expected single comment");
    expect(commentC.id).toBe(commentId);
    expect(commentC.body.toLowerCase()).toContain("sin hallazgos");

    const checksC = ctx.github.checksFor(REF);
    expect(checksC).toHaveLength(3);
    const checkC = checksC.find((check) => check.headSha === HEAD_C);
    expect(checkC).toMatchObject({ status: "completed", conclusion: "success" });
    expect(checksC.find((check) => check.id === checkA.id)).toMatchObject(checkASnapshot);

    const afterRetry = await selectFindings(ctx.db.client);
    expect(afterRetry).toHaveLength(4);
    expect(
      afterRetry.map((row) => ({
        id: row.id,
        rule_id: row.rule_id,
        file: row.file,
        line: row.line,
        fingerprint_hex: row.fingerprint_hex,
      })),
    ).toEqual(resolvedSnapshot);
    for (const row of afterRetry) {
      expect(row.status).toBe("resolved");
      expect(row.resolved_at?.getTime()).toBe(resolvedAt[afterRetry.indexOf(row)]);
    }

    const dbDump = await databaseDump(ctx);
    const logDump = JSON.stringify(ctx.logEvents);
    const analyticsDump = JSON.stringify({
      events: ctx.analyticsRecorder.events,
      violations: ctx.analyticsRecorder.violations,
    });
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    const leaks = forbiddenSqlLeaks();
    for (const body of [commentA.body, commentB.body, commentC.body]) {
      expectNotLeaked("comment", body, leaks);
    }
    expectNotLeaked("database", dbDump, leaks);
    expectNotLeaked("logs", logDump, leaks);
    expectNotLeaked("analytics", analyticsDump, leaks);
  });
});
