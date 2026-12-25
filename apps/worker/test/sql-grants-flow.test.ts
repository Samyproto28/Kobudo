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

function positivePatch(): string {
  return [
    "@@ -0,0 +1,6 @@",
    "+GRANT ALL ON TABLE public.orders TO authenticated;",
    "+GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon;",
    "+GRANT INSERT, UPDATE ON public.orders TO PUBLIC;",
    "+ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated;",
    "+CREATE FUNCTION public.bump_order() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN UPDATE public.orders SET total = 0; END $$;",
    "+CREATE PROCEDURE public.unsafe_proc() LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;",
  ].join("\n");
}

function safePatch(): string {
  return [
    "@@ -0,0 +1,7 @@",
    "+GRANT SELECT ON TABLE public.orders TO authenticated;",
    "+GRANT INSERT, UPDATE ON public.orders TO service_role;",
    "+GRANT SELECT ON ALL TABLES IN SCHEMA public TO service_role;",
    "+CREATE FUNCTION public.safe_fn() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN PERFORM 1; END $$;",
    "+CREATE PROCEDURE public.safe_proc() LANGUAGE sql SECURITY DEFINER SET search_path TO pg_catalog, public AS $$ SELECT 1 $$;",
    "+-- GRANT ALL ON TABLE public.orders TO anon;",
    "+SELECT 'GRANT ALL ON public.orders TO anon;';",
  ].join("\n");
}

function fixPatch(): string {
  return [
    "@@ -0,0 +1,4 @@",
    "+GRANT SELECT ON TABLE public.orders TO authenticated;",
    "+GRANT INSERT, UPDATE ON public.orders TO service_role;",
    "+CREATE FUNCTION public.safe_fn() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN PERFORM 1; END $$;",
    "+-- GRANT ALL ON TABLE public.orders TO anon;",
  ].join("\n");
}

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

function expectedPositiveRows(): readonly ReturnType<typeof expectedMetadataRow>[] {
  return [
    expectedMetadataRow({
      ruleId: "sql-excessive-privilege-grant",
      file: POSITIVE_FILE,
      line: 1,
      descriptor: ALL_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-excessive-privilege-grant",
      file: POSITIVE_FILE,
      line: 2,
      descriptor: GLOBAL_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-excessive-privilege-grant",
      file: POSITIVE_FILE,
      line: 3,
      descriptor: WRITE_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-excessive-privilege-grant",
      file: POSITIVE_FILE,
      line: 4,
      descriptor: DEFAULT_DESCRIPTOR,
    }),
    expectedMetadataRow({
      ruleId: "sql-security-definer-search-path",
      file: POSITIVE_FILE,
      line: 5,
      descriptor: SECURITY_DEFINER_DESCRIPTOR,
      occurrence: 1,
    }),
    expectedMetadataRow({
      ruleId: "sql-security-definer-search-path",
      file: POSITIVE_FILE,
      line: 6,
      descriptor: SECURITY_DEFINER_DESCRIPTOR,
      occurrence: 2,
    }),
  ];
}

function expectNoLeaks(label: string, value: string): void {
  expectNotLeaked(label, value, forbiddenSqlLeaks());
}

function expectPrivacy(context: Seam2Context, comments: readonly string[]): void {
  for (const [index, body] of comments.entries()) {
    expectNoLeaks(`review comment ${index}`, body);
  }
  expect(context.analyticsRecorder.events).toHaveLength(0);
  expect(context.analyticsRecorder.violations).toHaveLength(0);
  expectNoLeaks("captured logs", JSON.stringify(context.logEvents));
  expectNoLeaks(
    "analytics recorder",
    JSON.stringify({
      events: context.analyticsRecorder.events,
      violations: context.analyticsRecorder.violations,
    }),
  );
}

describe("Seam 2 SQL grants and security definer review", () => {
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
    expect(findings.map(summarizeFinding)).toEqual(expectedPositiveRows());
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
    expectNoLeaks("database dump", await databaseDump(ctx));
    expectNoLeaks("worker result", JSON.stringify(result));
    expectPrivacy(ctx, [comment.body]);
  });

  it("publishes a brief success comment and Check for a safe SQL migration PR", async () => {
    ctx.github.setSnapshot(
      makeSnapshot([{ path: SAFE_FILE, patch: safePatch() }], HEAD_A),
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

    expectNoLeaks("database dump", await databaseDump(ctx));
    expectPrivacy(ctx, [comment.body]);
  });

  it("resolves findings on a corrective push with the same comment ID and preserves earlier Checks", async () => {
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
      occurrence: row.occurrence,
    }));
    expect(resolvedSnapshot).toHaveLength(6);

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
    expect(commentB.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentB.body.toLowerCase()).toContain("sin hallazgos");
    expect(commentB.body).not.toContain("Hallazgos activos:");
    expect(commentB.body).not.toContain("sql-excessive-privilege-grant");
    expect(commentB.body).not.toContain("sql-security-definer-search-path");
    expect(ctx.github.commentCalls).toHaveLength(2);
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
    expect(afterResolve).toHaveLength(6);
    for (const row of afterResolve) {
      expect(row.status).toBe("resolved");
      expect(row.first_seen_head_sha).toBe(HEAD_A);
      expect(row.last_seen_head_sha).toBe(HEAD_A);
      expect(row.resolved_at).toBeInstanceOf(Date);
    }
    const resolvedAt = afterResolve.map((row) => row.resolved_at?.getTime());
    expect(
      afterResolve.map((row) => ({
        id: row.id,
        rule_id: row.rule_id,
        file: row.file,
        line: row.line,
        fingerprint_hex: row.fingerprint_hex,
        occurrence: row.occurrence,
      })),
    ).toEqual(resolvedSnapshot);

    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(
      makeSnapshot([{ path: POSITIVE_FILE, patch: positivePatch() }], HEAD_C),
    );
    await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_C });
    const third = await ctx.runWorkerPass();
    expect(third).toMatchObject({ kind: "completed", outcome: "no_findings" });

    const commentsC = ctx.github.commentsFor(REF);
    expect(commentsC).toHaveLength(1);
    const commentC = commentsC[0];
    if (commentC === undefined) throw new Error("expected single comment");
    expect(commentC.id).toBe(commentId);
    expect(commentC.body.toLowerCase()).toContain("sin hallazgos");
    expect(commentC.body).not.toContain("sql-excessive-privilege-grant");
    expect(commentC.body).not.toContain("sql-security-definer-search-path");
    expect(ctx.github.commentCalls).toHaveLength(3);
    expect(ctx.github.commentCalls[2]).toMatchObject({
      existingCommentId: commentId,
      marker: REVIEW_COMMENT_MARKER,
    });

    const checksC = ctx.github.checksFor(REF);
    expect(checksC).toHaveLength(3);
    const checkC = checksC.find((check) => check.headSha === HEAD_C);
    if (checkC === undefined) throw new Error("expected HEAD_C check");
    expect(checkC).toMatchObject({
      status: "completed",
      conclusion: "success",
      detailsUrl: commentC.url,
    });
    expect(checksC.find((check) => check.id === checkA.id)).toMatchObject(checkASnapshot);
    expect(checksC.find((check) => check.id === checkB.id)).toMatchObject({
      id: checkB.id,
      headSha: HEAD_B,
      status: "completed",
      conclusion: "success",
      title: checkB.title,
      summary: checkB.summary,
      detailsUrl: commentB.url,
    });

    const afterRetry = await selectFindings(ctx.db.client);
    expect(afterRetry).toHaveLength(6);
    expect(
      afterRetry.map((row) => ({
        id: row.id,
        rule_id: row.rule_id,
        file: row.file,
        line: row.line,
        fingerprint_hex: row.fingerprint_hex,
        occurrence: row.occurrence,
      })),
    ).toEqual(resolvedSnapshot);
    for (const [index, row] of afterRetry.entries()) {
      expect(row.status).toBe("resolved");
      expect(row.first_seen_head_sha).toBe(HEAD_A);
      expect(row.last_seen_head_sha).toBe(HEAD_A);
      expect(row.resolved_at?.getTime()).toBe(resolvedAt[index]);
    }

    const runsAfterC = await selectReviewRuns(ctx.db.client);
    expect(runsAfterC).toHaveLength(3);
    expect(runsAfterC.find((run) => run.head_sha === HEAD_A)).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: checkA.id,
    });
    expect(runsAfterC.find((run) => run.head_sha === HEAD_B)).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: checkB.id,
    });
    expect(runsAfterC.find((run) => run.head_sha === HEAD_C)).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: checkC.id,
    });
    const stateAfterC = (await selectPullRequestStates(ctx.db.client))[0];
    expect(stateAfterC).toMatchObject({
      comment_id: commentId,
      comment_url: commentA.url,
      latest_reviewed_head_sha: HEAD_C,
    });

    expectNoLeaks("database dump", await databaseDump(ctx));
    expectNoLeaks("worker result", JSON.stringify([first, second, third]));
    expectPrivacy(ctx, [commentA.body, commentB.body, commentC.body]);
  });
});
