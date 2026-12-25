import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { REVIEW_COMMENT_MARKER } from "../src/domain/review-formatters.js";
import {
  analyticsRecorderDump,
  capturedLogsDump,
  createSeam2Context,
  expectNoLeaks,
  expectedFindingId,
  expectedFingerprint,
  HEAD_A,
  HEAD_B,
  HEAD_C,
  HEAD_D,
  makeFileSnapshot,
  readDatabaseDump,
  REF,
  type Seam2Context,
} from "./seam2-support.js";
import {
  selectFindings,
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

const POSITIVE_LINES = [
  "CREATE TABLE public.orders (",
  "  id uuid primary key,",
  "  owner_id uuid",
  ");",
  'CREATE POLICY "read all orders" ON public.orders FOR SELECT TO anon USING (true);',
  "ALTER TABLE public.billing DISABLE ROW LEVEL SECURITY;",
  'DROP POLICY "strict billing" ON public.billing;',
] as const;

const MOVED_POSITIVE_LINES = ["-- moved finding lines", ...POSITIVE_LINES] as const;

const SAFE_LINES = [
  "CREATE TABLE public.accounts (",
  "  id uuid primary key",
  ");",
  "ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;",
  'CREATE POLICY "own accounts" ON public.accounts TO authenticated USING (owner_id = auth.uid());',
] as const;

const FIX_LINES = [
  "CREATE TABLE public.accounts (",
  "  id uuid primary key",
  ");",
  "ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;",
  'CREATE POLICY "own accounts" ON public.accounts FOR SELECT TO authenticated USING (owner_id = auth.uid());',
] as const;

const RETRY_LINES = [
  'CREATE POLICY "read all orders" ON public.orders TO anon USING (true);',
] as const;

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

function expectedRowsFor(lines: readonly string[]): readonly ReturnType<typeof expectedMetadataRow>[] {
  const offset = lines.length - POSITIVE_LINES.length;
  return [
    expectedMetadataRow({
      ruleId: "sql-table-without-rls",
      file: POSITIVE_FILE,
      line: 1 + offset,
      descriptor: TABLE_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-permissive-rls-policy",
      file: POSITIVE_FILE,
      line: 5 + offset,
      descriptor: USING_ANON_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-migration-rls-removal",
      file: POSITIVE_FILE,
      line: 6 + offset,
      descriptor: DISABLE_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-migration-rls-removal",
      file: POSITIVE_FILE,
      line: 7 + offset,
      descriptor: DROP_DESCRIPTOR,
    }),
  ];
}

let ctx: Seam2Context;

beforeEach(async () => {
  ctx = await createSeam2Context();
});

afterEach(async () => {
  await ctx.close();
});

describe("Seam 2 SQL migration review", () => {
  it("publishes one neutral comment and Check for positive SQL findings without leaking SQL or descriptors", async () => {
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: POSITIVE_FILE, lines: POSITIVE_LINES }], HEAD_A),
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
    expect(findings.map(summarizeFinding)).toEqual(expectedRowsFor(POSITIVE_LINES));
    for (const finding of findings) {
      expect(finding).toMatchObject({
        status: "open",
        first_seen_head_sha: HEAD_A,
        last_seen_head_sha: HEAD_A,
        resolved_at: null,
      });
      expect(finding.fingerprint_hex).toMatch(/^[0-9a-f]{64}$/);
    }

    const dbDump = await readDatabaseDump(ctx);
    const logDump = capturedLogsDump(ctx);
    const analyticsDump = analyticsRecorderDump(ctx);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    expect(ctx.logEvents.length).toBeGreaterThan(0);
    for (const event of ctx.logEvents) {
      expect(ALLOWED_LOG_EVENTS.has(event.event)).toBe(true);
    }
    const leaks = forbiddenSqlLeaks();
    expectNoLeaks("comment", comment.body, leaks);
    expectNoLeaks("database", dbDump, leaks);
    expectNoLeaks("logs", logDump, leaks);
    expectNoLeaks("analytics", analyticsDump, leaks);
    expectNoLeaks("worker result", JSON.stringify(result), leaks);
  });

  it("publishes a brief success comment and Check for a safe SQL migration PR", async () => {
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: SAFE_FILE, lines: SAFE_LINES }], HEAD_A),
    );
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

    const dbDump = await readDatabaseDump(ctx);
    const logDump = capturedLogsDump(ctx);
    const analyticsDump = analyticsRecorderDump(ctx);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    const leaks = forbiddenSqlLeaks();
    expectNoLeaks("comment", comment.body, leaks);
    expectNoLeaks("database", dbDump, leaks);
    expectNoLeaks("logs", logDump, leaks);
    expectNoLeaks("analytics", analyticsDump, leaks);
  });

  it("moves SQL findings across lines, resolves them with the same comment ID and preserves earlier Checks", async () => {
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: POSITIVE_FILE, lines: POSITIVE_LINES }], HEAD_A),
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
    const initialSnapshot = (await selectFindings(ctx.db.client)).map(summarizeFinding);
    expect(initialSnapshot).toEqual(expectedRowsFor(POSITIVE_LINES));

    // Move every flagged pattern to new lines: same identities, updated lines.
    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: POSITIVE_FILE, lines: MOVED_POSITIVE_LINES }], HEAD_B),
    );
    await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    const moved = await ctx.runWorkerPass();
    expect(moved).toMatchObject({ kind: "completed", outcome: "findings" });

    const commentsAfterMove = ctx.github.commentsFor(REF);
    expect(commentsAfterMove).toHaveLength(1);
    const commentAfterMove = commentsAfterMove[0];
    if (commentAfterMove === undefined) throw new Error("expected single comment");
    expect(commentAfterMove.id).toBe(commentId);
    expect(commentAfterMove.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentAfterMove.body).toContain("Hallazgos activos: 4.");
    for (const line of [2, 6, 7, 8]) {
      expect(commentAfterMove.body).toContain(`Ubicación:** \`${POSITIVE_FILE}:${line}\``);
    }
    expect(commentAfterMove.body).not.toContain(`Ubicación:** \`${POSITIVE_FILE}:1\``);
    expect(ctx.github.commentCalls).toHaveLength(2);
    expect(ctx.github.commentCalls[1]).toMatchObject({
      existingCommentId: commentId,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsAfterMove = await selectFindings(ctx.db.client);
    expect(findingsAfterMove.map(summarizeFinding)).toEqual(
      expectedRowsFor(MOVED_POSITIVE_LINES),
    );
    for (const row of findingsAfterMove) {
      expect(row).toMatchObject({
        status: "open",
        first_seen_head_sha: HEAD_A,
        last_seen_head_sha: HEAD_B,
        resolved_at: null,
      });
    }

    const checksAfterMove = ctx.github.checksFor(REF);
    expect(checksAfterMove).toHaveLength(2);
    const checkMove = checksAfterMove.find((check) => check.headSha === HEAD_B);
    if (checkMove === undefined) throw new Error("expected HEAD_B check");
    const checkMoveSnapshot = {
      id: checkMove.id,
      headSha: checkMove.headSha,
      status: checkMove.status,
      conclusion: checkMove.conclusion,
      title: checkMove.title,
      summary: checkMove.summary,
      detailsUrl: checkMove.detailsUrl,
      externalId: checkMove.externalId,
    };
    expect(checkMove).toMatchObject({
      status: "completed",
      conclusion: "neutral",
      detailsUrl: commentA.url,
    });
    expect(checksAfterMove.find((check) => check.id === checkA.id)).toMatchObject(checkASnapshot);

    // Corrective push resolves every finding on the same comment.
    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: FIX_FILE, lines: FIX_LINES }], HEAD_C),
    );
    await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_C });
    const second = await ctx.runWorkerPass();
    expect(second).toMatchObject({ kind: "completed", outcome: "no_findings" });

    const commentsAfterCorrection = ctx.github.commentsFor(REF);
    expect(commentsAfterCorrection).toHaveLength(1);
    const commentAfterCorrection = commentsAfterCorrection[0];
    if (commentAfterCorrection === undefined) throw new Error("expected single comment");
    expect(commentAfterCorrection.id).toBe(commentId);
    expect(commentAfterCorrection.body.toLowerCase()).toContain("sin hallazgos");
    expect(commentAfterCorrection.body).not.toContain("sql-table-without-rls");
    expect(ctx.github.commentCalls).toHaveLength(3);
    expect(ctx.github.commentCalls[2]).toMatchObject({
      existingCommentId: commentId,
      marker: REVIEW_COMMENT_MARKER,
    });

    const checksAfterCorrection = ctx.github.checksFor(REF);
    expect(checksAfterCorrection).toHaveLength(3);
    const checkC = checksAfterCorrection.find((check) => check.headSha === HEAD_C);
    if (checkC === undefined) throw new Error("expected HEAD_C check");
    const checkCSnapshot = {
      id: checkC.id,
      headSha: checkC.headSha,
      status: checkC.status,
      conclusion: checkC.conclusion,
      title: checkC.title,
      summary: checkC.summary,
      detailsUrl: checkC.detailsUrl,
      externalId: checkC.externalId,
    };
    expect(checkC).toMatchObject({
      status: "completed",
      conclusion: "success",
      title: "Revisión de PR sin hallazgos",
      detailsUrl: commentAfterCorrection.url,
    });
    expect(checksAfterCorrection.find((check) => check.id === checkA.id)).toMatchObject(
      checkASnapshot,
    );
    expect(checksAfterCorrection.find((check) => check.id === checkMove.id)).toMatchObject(
      checkMoveSnapshot,
    );

    const afterResolve = await selectFindings(ctx.db.client);
    expect(afterResolve).toHaveLength(4);
    expect(afterResolve.map(summarizeFinding)).toEqual(
      expectedRowsFor(MOVED_POSITIVE_LINES),
    );
    for (const row of afterResolve) {
      expect(row.status).toBe("resolved");
      expect(row.first_seen_head_sha).toBe(HEAD_A);
      expect(row.last_seen_head_sha).toBe(HEAD_B);
      expect(row.resolved_at).toBeInstanceOf(Date);
    }
    const resolvedAt = afterResolve.map((row) => row.resolved_at?.getTime());

    // Reintroducing the patterns stays terminal.
    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: POSITIVE_FILE, lines: RETRY_LINES }], HEAD_D),
    );
    await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_D });
    const third = await ctx.runWorkerPass();
    expect(third).toMatchObject({ kind: "completed", outcome: "no_findings" });

    const commentsAfterReintroduce = ctx.github.commentsFor(REF);
    expect(commentsAfterReintroduce).toHaveLength(1);
    const commentAfterReintroduce = commentsAfterReintroduce[0];
    if (commentAfterReintroduce === undefined) throw new Error("expected single comment");
    expect(commentAfterReintroduce.id).toBe(commentId);
    expect(commentAfterReintroduce.body.toLowerCase()).toContain("sin hallazgos");
    expect(ctx.github.commentCalls).toHaveLength(4);
    expect(ctx.github.commentCalls[3]).toMatchObject({
      existingCommentId: commentId,
      marker: REVIEW_COMMENT_MARKER,
    });

    const checksAfterReintroduce = ctx.github.checksFor(REF);
    expect(checksAfterReintroduce).toHaveLength(4);
    const checkD = checksAfterReintroduce.find((check) => check.headSha === HEAD_D);
    if (checkD === undefined) throw new Error("expected HEAD_D check");
    expect(checkD).toMatchObject({ status: "completed", conclusion: "success" });
    expect(checksAfterReintroduce.find((check) => check.id === checkA.id)).toMatchObject(
      checkASnapshot,
    );
    expect(checksAfterReintroduce.find((check) => check.id === checkMove.id)).toMatchObject(
      checkMoveSnapshot,
    );
    expect(checksAfterReintroduce.find((check) => check.id === checkC.id)).toMatchObject(
      checkCSnapshot,
    );

    const afterRetry = await selectFindings(ctx.db.client);
    expect(afterRetry).toHaveLength(4);
    expect(afterRetry.map(summarizeFinding)).toEqual(
      expectedRowsFor(MOVED_POSITIVE_LINES),
    );
    for (const [index, row] of afterRetry.entries()) {
      expect(row.status).toBe("resolved");
      expect(row.first_seen_head_sha).toBe(HEAD_A);
      expect(row.last_seen_head_sha).toBe(HEAD_B);
      expect(row.resolved_at?.getTime()).toBe(resolvedAt[index]);
    }

    const runsAfterReintroduce = await selectReviewRuns(ctx.db.client);
    expect(runsAfterReintroduce).toHaveLength(4);
    expect(runsAfterReintroduce.find((run) => run.head_sha === HEAD_A)).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: checkA.id,
    });
    expect(runsAfterReintroduce.find((run) => run.head_sha === HEAD_B)).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: checkMove.id,
    });
    expect(runsAfterReintroduce.find((run) => run.head_sha === HEAD_C)).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: checkC.id,
    });
    expect(runsAfterReintroduce.find((run) => run.head_sha === HEAD_D)).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: checkD.id,
    });
    expect((await selectPullRequestStates(ctx.db.client))[0]).toMatchObject({
      comment_id: commentId,
      comment_url: commentA.url,
      latest_reviewed_head_sha: HEAD_D,
    });

    const dbDump = await readDatabaseDump(ctx);
    const logDump = capturedLogsDump(ctx);
    const analyticsDump = analyticsRecorderDump(ctx);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    const leaks = forbiddenSqlLeaks();
    for (const body of [
      commentA.body,
      commentAfterMove.body,
      commentAfterCorrection.body,
      commentAfterReintroduce.body,
    ]) {
      expectNoLeaks("comment", body, leaks);
    }
    expectNoLeaks("database", dbDump, leaks);
    expectNoLeaks("logs", logDump, leaks);
    expectNoLeaks("analytics", analyticsDump, leaks);
  });
});
