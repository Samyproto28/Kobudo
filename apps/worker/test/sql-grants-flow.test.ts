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

const POSITIVE_FILE = "supabase/migrations/20261225_01_grants.sql";
const SAFE_FILE = "supabase/migrations/20261225_02_safe.sql";
const FIX_FILE = "supabase/migrations/20261225_03_fix.sql";

const ALL_DESCRIPTOR = "sql:grant:all:authenticated";
const GLOBAL_DESCRIPTOR = "sql:grant:global:anon";
const WRITE_DESCRIPTOR = "sql:grant:write:public";
const DEFAULT_DESCRIPTOR = "sql:grant:default:authenticated";
const SECURITY_DEFINER_DESCRIPTOR = "sql:security-definer:search-path-missing";

const ALL_EXPLANATION = "El diff concede todos los privilegios sobre un objeto a un rol expuesto.";
const GLOBAL_EXPLANATION =
  "El diff concede privilegios globales sobre todos los objetos de un esquema a un rol expuesto.";
const WRITE_EXPLANATION =
  "El diff concede privilegios de escritura o administración sobre un objeto a un rol expuesto.";
const DEFAULT_EXPLANATION =
  "El diff agrega privilegios predeterminados excesivos para futuros objetos a un rol expuesto.";
const GRANT_IMPACT =
  "Un rol expuesto podría modificar objetos o datos, o ejecutar funciones, fuera de lo previsto.";
const DEFAULT_IMPACT =
  "Los objetos que se creen más adelante podrían quedar accesibles o modificables por un rol expuesto.";
const SECURITY_EXPLANATION =
  "El diff agrega una función o procedimiento con privilegios elevados que no fija una ruta de búsqueda fija y segura.";
const SECURITY_IMPACT =
  "La función podría resolver objetos mediante una ruta de búsqueda manipulable y ejecutarse con privilegios elevados.";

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
    "GRANT ALL",
    "GRANT SELECT",
    "GRANT INSERT",
    "GRANT EXECUTE",
    "ALTER DEFAULT PRIVILEGES",
    "CREATE FUNCTION",
    "CREATE PROCEDURE",
    "SECURITY DEFINER",
    "SET search_path",
    "search_path",
    "pg_catalog",
    "public.orders",
    "bump_order",
    "unsafe_proc",
    "safe_fn",
    "safe_proc",
    "BEGIN UPDATE",
    "BEGIN PERFORM",
    "SET total",
    "SELECT 1",
    ALL_DESCRIPTOR,
    GLOBAL_DESCRIPTOR,
    WRITE_DESCRIPTOR,
    DEFAULT_DESCRIPTOR,
    SECURITY_DEFINER_DESCRIPTOR,
  ];
}

const POSITIVE_LINES = [
  "GRANT ALL ON TABLE public.orders TO authenticated;",
  "GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;",
  "GRANT INSERT, UPDATE ON public.orders TO PUBLIC;",
  "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;",
  "CREATE FUNCTION public.bump_order() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN UPDATE public.orders SET total = 0; END $$;",
  "CREATE PROCEDURE public.unsafe_proc() LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;",
] as const;

const MOVED_POSITIVE_LINES = ["-- moved finding lines", ...POSITIVE_LINES] as const;

const SAFE_LINES = [
  "GRANT SELECT ON TABLE public.orders TO authenticated;",
  "GRANT INSERT, UPDATE ON public.orders TO service_role;",
  "GRANT SELECT ON ALL TABLES IN SCHEMA public TO service_role;",
  "CREATE FUNCTION public.safe_fn() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN PERFORM 1; END $$;",
  "CREATE PROCEDURE public.safe_proc() LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog, public AS $$ SELECT 1 $$;",
  "-- GRANT ALL ON TABLE public.orders TO anon;",
  "SELECT 'GRANT ALL ON public.orders TO anon;';",
] as const;

const FIX_LINES = [
  "GRANT SELECT ON TABLE public.orders TO authenticated;",
  "GRANT INSERT, UPDATE ON public.orders TO service_role;",
  "CREATE FUNCTION public.safe_fn() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN PERFORM 1; END $$;",
  "-- GRANT ALL ON TABLE public.orders TO anon;",
] as const;

function expectedMetadataRow(input: {
  readonly ruleId: string;
  readonly file: string;
  readonly line: number;
  readonly descriptor: string;
  readonly occurrence?: number;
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
  const occurrence = input.occurrence ?? 1;
  return {
    id: expectedFindingId(input.ruleId, input.file, fingerprint, occurrence),
    ruleId: input.ruleId,
    file: input.file,
    line: input.line,
    severity: "high",
    fingerprint,
    occurrence,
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

function expectedPositiveRows(lines: readonly string[]): readonly ReturnType<typeof expectedMetadataRow>[] {
  const offset = lines.length - POSITIVE_LINES.length;
  return [
    expectedMetadataRow({
      ruleId: "sql-excessive-privilege-grant",
      file: POSITIVE_FILE,
      line: 1 + offset,
      descriptor: ALL_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-excessive-privilege-grant",
      file: POSITIVE_FILE,
      line: 2 + offset,
      descriptor: GLOBAL_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-excessive-privilege-grant",
      file: POSITIVE_FILE,
      line: 3 + offset,
      descriptor: WRITE_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-excessive-privilege-grant",
      file: POSITIVE_FILE,
      line: 4 + offset,
      descriptor: DEFAULT_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-security-definer-search-path",
      file: POSITIVE_FILE,
      line: 5 + offset,
      descriptor: SECURITY_DEFINER_DESCRIPTOR,
      occurrence: 1,
    }),
    expectedMetadataRow({
      ruleId: "sql-security-definer-search-path",
      file: POSITIVE_FILE,
      line: 6 + offset,
      descriptor: SECURITY_DEFINER_DESCRIPTOR,
      occurrence: 2,
    }),
  ];
}

function expectPrivacy(context: Seam2Context, comments: readonly string[]): void {
  for (const [index, body] of comments.entries()) {
    expectNoLeaks(`review comment ${index}`, body, forbiddenSqlLeaks());
  }
  expect(context.analyticsRecorder.events).toHaveLength(0);
  expect(context.analyticsRecorder.violations).toHaveLength(0);
  expectNoLeaks("captured logs", capturedLogsDump(context), forbiddenSqlLeaks());
  expectNoLeaks("analytics recorder", analyticsRecorderDump(context), forbiddenSqlLeaks());
}

let ctx: Seam2Context;

beforeEach(async () => {
  ctx = await createSeam2Context();
});

afterEach(async () => {
  await ctx.close();
});

describe("Seam 2 SQL grants and security definer review", () => {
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
    expect(comment.body).toContain("Hallazgos activos: 6.");
    expect(comment.body).toContain("Alta (6)");
    expect(comment.body).toContain("Regla:** `sql-excessive-privilege-grant`");
    expect(comment.body).toContain("Regla:** `sql-security-definer-search-path`");
    for (const line of [1, 2, 3, 4, 5, 6]) {
      expect(comment.body).toContain(`Ubicación:** \`${POSITIVE_FILE}:${line}\``);
    }
    for (const text of [
      ALL_EXPLANATION,
      GLOBAL_EXPLANATION,
      WRITE_EXPLANATION,
      DEFAULT_EXPLANATION,
      SECURITY_EXPLANATION,
      GRANT_IMPACT,
      DEFAULT_IMPACT,
      SECURITY_IMPACT,
    ]) {
      expect(comment.body).toContain(text);
    }
    expect(ctx.github.commentCalls).toHaveLength(1);
    expect(ctx.github.commentCalls[0]).toMatchObject({
      ref: REF,
      existingCommentId: null,
      marker: REVIEW_COMMENT_MARKER,
    });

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
      "Se revisó el diff actual (1 archivo revisado) y se encontraron 6 hallazgos activos. Por severidad: Alta 6, Media 0, Baja 0.",
    );

    const findings = await selectFindings(ctx.db.client);
    expect(findings).toHaveLength(6);
    expect(findings.map(summarizeFinding)).toEqual(expectedPositiveRows(POSITIVE_LINES));
    for (const finding of findings) {
      expect(finding).toMatchObject({
        status: "open",
        first_seen_head_sha: HEAD_A,
        last_seen_head_sha: HEAD_A,
        resolved_at: null,
      });
      expect(finding.fingerprint_hex).toMatch(/^[0-9a-f]{64}$/);
    }

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: check.id,
    });

    expect(ctx.logEvents.length).toBeGreaterThan(0);
    for (const event of ctx.logEvents) {
      expect(ALLOWED_LOG_EVENTS.has(event.event)).toBe(true);
    }
    expectNoLeaks("database dump", await readDatabaseDump(ctx), forbiddenSqlLeaks());
    expectNoLeaks("worker result", JSON.stringify(result), forbiddenSqlLeaks());
    expectPrivacy(ctx, [comment.body]);
  });

  it("publishes a brief success comment and Check for a safe SQL migration PR", async () => {
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: SAFE_FILE, lines: SAFE_LINES }], HEAD_A),
    );
    const accepted = await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const result = await ctx.runWorkerPass();
    expect(result).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "no_findings",
    });

    const comments = ctx.github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected single comment");
    expect(comment.body).toContain(REVIEW_COMMENT_MARKER);
    expect(comment.body.toLowerCase()).toContain("sin hallazgos");
    expect(comment.body).not.toContain("Hallazgos activos:");
    expect(comment.body).not.toContain("sql-excessive-privilege-grant");
    expect(comment.body).not.toContain("sql-security-definer-search-path");
    expect(comment.body.length).toBeLessThan(400);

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
    const state = (await selectPullRequestStates(ctx.db.client))[0];
    expect(state).toMatchObject({
      comment_id: comment.id,
      comment_url: comment.url,
      latest_reviewed_head_sha: HEAD_A,
    });

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: check.id,
    });

    expectNoLeaks("database dump", await readDatabaseDump(ctx), forbiddenSqlLeaks());
    expectPrivacy(ctx, [comment.body]);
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
    const initialFindings = (await selectFindings(ctx.db.client)).map(summarizeFinding);
    expect(initialFindings).toEqual(expectedPositiveRows(POSITIVE_LINES));

    // Move every flagged statement down one line: stable IDs, updated lines.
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
    expect(commentAfterMove.body).toContain("Hallazgos activos: 6.");
    for (const line of [2, 3, 4, 5, 6, 7]) {
      expect(commentAfterMove.body).toContain(`Ubicación:** \`${POSITIVE_FILE}:${line}\``);
    }
    expect(commentAfterMove.body).not.toContain(`Ubicación:** \`${POSITIVE_FILE}:1\``);
    expect(ctx.github.commentCalls).toHaveLength(2);
    expect(ctx.github.commentCalls[1]).toMatchObject({
      existingCommentId: commentId,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsAfterMove = await selectFindings(ctx.db.client);
    expect(findingsAfterMove).toHaveLength(6);
    expect(findingsAfterMove.map(summarizeFinding)).toEqual(
      expectedPositiveRows(MOVED_POSITIVE_LINES),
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
    expect(commentAfterCorrection.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentAfterCorrection.body.toLowerCase()).toContain("sin hallazgos");
    expect(commentAfterCorrection.body).not.toContain("Hallazgos activos:");
    expect(commentAfterCorrection.body).not.toContain("sql-excessive-privilege-grant");
    expect(commentAfterCorrection.body).not.toContain("sql-security-definer-search-path");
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
    expect(afterResolve).toHaveLength(6);
    expect(afterResolve.map(summarizeFinding)).toEqual(
      expectedPositiveRows(MOVED_POSITIVE_LINES),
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
      makeFileSnapshot([{ path: POSITIVE_FILE, lines: POSITIVE_LINES }], HEAD_D),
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
    expect(commentAfterReintroduce.body).not.toContain("sql-excessive-privilege-grant");
    expect(commentAfterReintroduce.body).not.toContain("sql-security-definer-search-path");
    expect(ctx.github.commentCalls).toHaveLength(4);
    expect(ctx.github.commentCalls[3]).toMatchObject({
      existingCommentId: commentId,
      marker: REVIEW_COMMENT_MARKER,
    });

    const checksAfterReintroduce = ctx.github.checksFor(REF);
    expect(checksAfterReintroduce).toHaveLength(4);
    const checkD = checksAfterReintroduce.find((check) => check.headSha === HEAD_D);
    if (checkD === undefined) throw new Error("expected HEAD_D check");
    expect(checkD).toMatchObject({
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });
    expect(checksAfterReintroduce.find((check) => check.id === checkA.id)).toMatchObject(
      checkASnapshot,
    );
    expect(checksAfterReintroduce.find((check) => check.id === checkMove.id)).toMatchObject(
      checkMoveSnapshot,
    );
    expect(checksAfterReintroduce.find((check) => check.id === checkC.id)).toMatchObject(
      checkCSnapshot,
    );

    const afterReintroduce = await selectFindings(ctx.db.client);
    expect(afterReintroduce).toHaveLength(6);
    expect(afterReintroduce.map(summarizeFinding)).toEqual(
      expectedPositiveRows(MOVED_POSITIVE_LINES),
    );
    for (const [index, row] of afterReintroduce.entries()) {
      expect(row.status).toBe("resolved");
      expect(row.first_seen_head_sha).toBe(HEAD_A);
      expect(row.last_seen_head_sha).toBe(HEAD_B);
      expect(row.resolved_at?.getTime()).toBe(resolvedAt[index]);
    }

    const runsAfterReintroduce = await selectReviewRuns(ctx.db.client);
    expect(runsAfterReintroduce).toHaveLength(4);
    expect(runsAfterReintroduce.find((run) => run.head_sha === HEAD_A)).toMatchObject({
      outcome: "findings",
      check_run_id: checkA.id,
    });
    expect(runsAfterReintroduce.find((run) => run.head_sha === HEAD_B)).toMatchObject({
      outcome: "findings",
      check_run_id: checkMove.id,
    });
    expect(runsAfterReintroduce.find((run) => run.head_sha === HEAD_C)).toMatchObject({
      outcome: "no_findings",
      check_run_id: checkC.id,
    });
    expect(runsAfterReintroduce.find((run) => run.head_sha === HEAD_D)).toMatchObject({
      outcome: "no_findings",
      check_run_id: checkD.id,
    });
    expect((await selectPullRequestStates(ctx.db.client))[0]).toMatchObject({
      comment_id: commentId,
      comment_url: commentA.url,
      latest_reviewed_head_sha: HEAD_D,
    });

    expectNoLeaks("database dump", await readDatabaseDump(ctx), forbiddenSqlLeaks());
    expectNoLeaks("worker result", JSON.stringify([first, moved, second, third]), forbiddenSqlLeaks());
    expectPrivacy(ctx, [
      commentA.body,
      commentAfterMove.body,
      commentAfterCorrection.body,
      commentAfterReintroduce.body,
    ]);
  });
});
