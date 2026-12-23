import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SafeAppError } from "../src/domain/error-codes.js";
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
  selectPullRequestStates,
  selectReviewRuns,
} from "./helpers.js";

let ctx: Seam2Context;
let testDb: Seam2Context["db"];
let clock: Seam2Context["clock"];
let github: Seam2Context["github"];
let fingerprints: Seam2Context["fingerprints"];
let enqueueWebhook: Seam2Context["enqueueWebhook"];
let runWorkerPass: Seam2Context["runWorkerPass"];
let jobRow: Seam2Context["jobRow"];

beforeEach(async () => {
  ctx = await createSeam2Context();
  testDb = ctx.db;
  clock = ctx.clock;
  github = ctx.github;
  fingerprints = ctx.fingerprints;
  enqueueWebhook = ctx.enqueueWebhook;
  runWorkerPass = ctx.runWorkerPass;
  jobRow = ctx.jobRow;
});

afterEach(async () => {
  await ctx.close();
});

describe("Seam 2 re-check lifecycle across pushes", () => {
  it("keeps stable finding IDs across moved lines, resolves terminally and updates one comment and per-head Checks", async () => {
    const evalFingerprint = expectedFingerprint("eval:call");
    const htmlFingerprint = expectedFingerprint("innerHTML:dynamic-value");
    const evalId = expectedFindingId("js-dynamic-code-execution", "src/auth.ts", evalFingerprint);
    const htmlId = expectedFindingId("js-unsafe-html-sink", "src/auth.ts", htmlFingerprint);

    // Push A (opened): two findings; removed/context/unsupported-extension lines never create findings.
    github.setSnapshot(
      makeSnapshot(
        [
          {
            path: "src/auth.ts",
            patch: "@@ -0,0 +1,2 @@\n+eval(userInput);\n+element.innerHTML = userHtml;",
          },
          {
            path: "src/legacy.ts",
            patch: "@@ -1,2 +1,2 @@\n-eval(removedFromDiff);\n eval(contextLineFromPatch);",
          },
          {
            path: "docs/guide.md",
            patch: "@@ -0,0 +1 @@\n+eval(ignoredMarkdown);",
          },
        ],
        HEAD_A,
      ),
    );
    const acceptedA = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const first = await runWorkerPass();
    expect(first).toMatchObject({
      kind: "completed",
      jobId: acceptedA.jobId,
      outcome: "findings",
    });

    const commentA = github.commentsFor(REF)[0];
    if (commentA === undefined) throw new Error("expected comment");
    const checksA = github.checksFor(REF);
    expect(checksA).toHaveLength(1);
    const checkA = checksA[0];
    if (checkA === undefined) throw new Error("expected check");
    const runsA = await selectReviewRuns(testDb.client);
    expect(runsA).toHaveLength(1);
    const runA = runsA[0];
    if (runA === undefined) throw new Error("expected run");
    expect(checkA.summary).toContain("2 hallazgos activos");
    const checkASnapshot = {
      id: checkA.id,
      headSha: checkA.headSha,
      status: checkA.status,
      conclusion: checkA.conclusion,
      title: checkA.title,
      summary: checkA.summary,
      detailsUrl: checkA.detailsUrl,
    };

    const findingsA = await selectFindings(testDb.client);
    expect(findingsA).toHaveLength(2);
    expect(findingsA.map((finding) => finding.id).sort()).toEqual([evalId, htmlId].sort());
    for (const finding of findingsA) {
      expect(finding).toMatchObject({
        status: "open",
        first_seen_head_sha: HEAD_A,
        last_seen_head_sha: HEAD_A,
        resolved_at: null,
      });
    }
    expect(commentA.body).toContain("Hallazgos activos: 2");
    expect(commentA.body).toContain("src/auth.ts:1");
    expect(commentA.body).toContain("src/auth.ts:2");
    expect(commentA.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentA.body).not.toContain("removedFromDiff");
    expect(commentA.body).not.toContain("contextLineFromPatch");
    expect(commentA.body).not.toContain("ignoredMarkdown");

    // Push B (synchronize): eval moves to line 3, innerHTML is fixed.
    clock.advance(10_000);
    github.setSnapshot(
      makeSnapshot(
        [
          {
            path: "src/auth.ts",
            patch: '@@ -0,0 +1,3 @@\n+const safeValue = "literal";\n+// moved finding below\n+eval(userInput);',
          },
          {
            path: "docs/guide.md",
            patch: "@@ -0,0 +1 @@\n+eval(ignoredMarkdown);",
          },
        ],
        HEAD_B,
      ),
    );
    const acceptedB = await enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    const second = await runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: acceptedB.jobId,
      outcome: "findings",
    });

    const commentB = github.commentsFor(REF)[0];
    if (commentB === undefined) throw new Error("expected comment");
    expect(commentB.id).toBe(commentA.id);
    expect(commentB.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentB.body).toContain("Hallazgos activos: 1");
    expect(commentB.body).toContain("src/auth.ts:3");
    expect(commentB.body).toContain("js-dynamic-code-execution");
    expect(commentB.body).not.toContain("js-unsafe-html-sink");
    expect(github.commentCalls[1]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsB = await selectFindings(testDb.client);
    const evalB = findingsB.find((finding) => finding.id === evalId);
    const htmlB = findingsB.find((finding) => finding.id === htmlId);
    expect(findingsB).toHaveLength(2);
    expect(evalB).toMatchObject({
      rule_id: "js-dynamic-code-execution",
      line: 3,
      severity: "high",
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
      resolved_at: null,
    });
    expect(htmlB).toMatchObject({
      rule_id: "js-unsafe-html-sink",
      line: 2,
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    const htmlResolvedAt = htmlB?.resolved_at;
    expect(htmlResolvedAt).toBeInstanceOf(Date);

    const checksB = github.checksFor(REF);
    expect(checksB).toHaveLength(2);
    const checkB = checksB.find((check) => check.headSha === HEAD_B);
    if (checkB === undefined) throw new Error("expected HEAD_B check");
    expect(checkB.id).not.toBe(checkA.id);
    expect(checkB).toMatchObject({
      status: "completed",
      conclusion: "neutral",
      detailsUrl: commentA.url,
      externalId: `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_B}`,
    });
    expect(checkB.summary).toContain("1 hallazgo activo");
    expect(checkB.summary).toContain("Alta 1");
    expect(checkA).toMatchObject(checkASnapshot);

    const runsB = await selectReviewRuns(testDb.client);
    expect(runsB).toHaveLength(2);
    const runB = runsB.find((run) => run.head_sha === HEAD_B);
    if (runB === undefined) throw new Error("expected HEAD_B run");
    expect(runB.id).not.toBe(runA.id);
    expect(runB).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: checkB.id,
    });
    expect(runsB.find((run) => run.id === runA.id)).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: checkA.id,
    });

    // Push C (synchronize): the resolved innerHTML pattern returns, but it stays terminal.
    clock.advance(10_000);
    github.setSnapshot(
      makeSnapshot(
        [
          {
            path: "src/auth.ts",
            patch: '@@ -0,0 +1,4 @@\n+const safeValue = "literal";\n+eval(userInput);\n+const other = 1;\n+element.innerHTML = userHtml;',
          },
        ],
        HEAD_C,
      ),
    );
    const acceptedC = await enqueueWebhook({ action: "synchronize", headSha: HEAD_C });
    const third = await runWorkerPass();
    expect(third).toMatchObject({
      kind: "completed",
      jobId: acceptedC.jobId,
      outcome: "findings",
    });

    const commentC = github.commentsFor(REF)[0];
    if (commentC === undefined) throw new Error("expected comment");
    expect(commentC.id).toBe(commentA.id);
    expect(commentC.body).toContain("Hallazgos activos: 1");
    expect(commentC.body).toContain("src/auth.ts:2");
    expect(commentC.body).not.toContain("js-unsafe-html-sink");
    expect(commentC.body).not.toContain("src/auth.ts:4");

    const findingsC = await selectFindings(testDb.client);
    const evalC = findingsC.find((finding) => finding.id === evalId);
    const htmlC = findingsC.find((finding) => finding.id === htmlId);
    expect(evalC).toMatchObject({
      line: 2,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_C,
    });
    expect(htmlC).toMatchObject({
      line: 2,
      status: "resolved",
      last_seen_head_sha: HEAD_A,
      resolved_at: htmlResolvedAt,
    });
    expect(await selectFindings(testDb.client)).toHaveLength(2);

    const checksC = github.checksFor(REF);
    expect(checksC).toHaveLength(3);
    const checkC = checksC.find((check) => check.headSha === HEAD_C);
    if (checkC === undefined) throw new Error("expected HEAD_C check");
    expect(checkC).toMatchObject({ status: "completed", conclusion: "neutral" });
    expect(checkC.summary).toContain("1 hallazgo activo");
    expect(checksB.map((check) => check.id).sort()).toEqual(
      github.checksFor(REF).filter((check) => check.headSha !== HEAD_C).map((check) => check.id).sort(),
    );

    // Push D (synchronize): all active findings resolve; the same comment becomes brief sin hallazgos.
    clock.advance(10_000);
    github.setSnapshot(
      makeSnapshot(
        [
          {
            path: "src/auth.ts",
            patch: '@@ -0,0 +1,2 @@\n+const safeValue = "literal";\n+const safeOther = "ok";',
          },
        ],
        "d".repeat(40),
      ),
    );
    const acceptedD = await enqueueWebhook({ action: "synchronize", headSha: "d".repeat(40) });
    const fourth = await runWorkerPass();
    expect(fourth).toMatchObject({
      kind: "completed",
      jobId: acceptedD.jobId,
      outcome: "no_findings",
    });

    const commentsD = github.commentsFor(REF);
    expect(commentsD).toHaveLength(1);
    const commentD = commentsD[0];
    if (commentD === undefined) throw new Error("expected comment");
    expect(commentD.id).toBe(commentA.id);
    expect(commentD.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentD.body).toContain("sin hallazgos");
    expect(commentD.body).not.toContain("js-dynamic-code-execution");
    expect(commentD.body).not.toContain("js-unsafe-html-sink");
    expect(commentD.body).not.toContain("src/auth.ts");
    expect(commentD.body.length).toBeLessThan(400);
    expect(github.commentCalls).toHaveLength(4);
    expect(github.commentCalls.slice(1).map((call) => call.existingCommentId)).toEqual([
      commentA.id,
      commentA.id,
      commentA.id,
    ]);
    expect(github.commentCalls.every((call) => call.marker === REVIEW_COMMENT_MARKER)).toBe(true);

    const findingsD = await selectFindings(testDb.client);
    expect(findingsD).toHaveLength(2);
    expect(findingsD.find((finding) => finding.id === evalId)).toMatchObject({
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_C,
      line: 2,
    });
    expect(findingsD.find((finding) => finding.id === htmlId)).toMatchObject({
      status: "resolved",
      resolved_at: htmlResolvedAt,
    });
    const evalResolvedAt = findingsD.find((finding) => finding.id === evalId)?.resolved_at;
    expect(evalResolvedAt).toBeInstanceOf(Date);

    const checksD = github.checksFor(REF);
    expect(checksD).toHaveLength(4);
    expect(new Set(checksD.map((check) => check.id)).size).toBe(4);
    expect(new Set(checksD.map((check) => check.headSha)).size).toBe(4);
    const checkD = checksD.find((check) => check.headSha === "d".repeat(40));
    if (checkD === undefined) throw new Error("expected HEAD_D check");
    expect(checkD).toMatchObject({ status: "completed", conclusion: "success" });
    expect(checkD.title.toLowerCase()).toContain("sin hallazgos");
    expect(checkD.summary.toLowerCase()).toContain("sin hallazgos");
    expect(checkD.summary.toLowerCase()).not.toContain("inconcluso");
    expect(checkA).toMatchObject(checkASnapshot);

    const runsD = await selectReviewRuns(testDb.client);
    expect(runsD).toHaveLength(4);
    expect(runsD.map((run) => run.head_sha).sort()).toEqual(
      [HEAD_A, HEAD_B, HEAD_C, "d".repeat(40)].sort(),
    );
    expect(runsD.find((run) => run.head_sha === HEAD_A)).toMatchObject({
      outcome: "findings",
      check_run_id: checkA.id,
    });
    expect(runsD.find((run) => run.head_sha === HEAD_B)).toMatchObject({
      outcome: "findings",
      check_run_id: checkB.id,
    });
    expect(runsD.find((run) => run.head_sha === HEAD_C)).toMatchObject({
      outcome: "findings",
      check_run_id: checkC.id,
    });
    expect(runsD.find((run) => run.head_sha === "d".repeat(40))).toMatchObject({
      outcome: "no_findings",
      check_run_id: checkD.id,
    });

    const stateAfterD = (await selectPullRequestStates(testDb.client))[0];
    expect(stateAfterD).toMatchObject({
      comment_id: commentA.id,
      comment_url: commentA.url,
      latest_reviewed_head_sha: "d".repeat(40),
    });
    expect(github.commentCalls).toHaveLength(4);
  });

  it("returns skipped_stale for an old head job without touching newer state, comment, check or resolved findings", async () => {
    github.setSnapshot(
      makeSnapshot(
        [
          {
            path: "src/auth.ts",
            patch: "@@ -0,0 +1 @@\n+eval(userInput);",
          },
        ],
        HEAD_A,
      ),
    );
    const acceptedA = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const first = await runWorkerPass();
    expect(first).toMatchObject({ kind: "completed", jobId: acceptedA.jobId, outcome: "findings" });

    const findingA = (await selectFindings(testDb.client))[0];
    if (findingA === undefined) throw new Error("expected finding");
    const commentA = github.commentsFor(REF)[0];
    if (commentA === undefined) throw new Error("expected comment");
    const checkA = github.checksFor(REF)[0];
    if (checkA === undefined) throw new Error("expected check");

    clock.advance(10_000);
    github.setSnapshot(
      makeSnapshot(
        [
          {
            path: "src/auth.ts",
            patch: '@@ -0,0 +1 @@\n+const safeValue = "literal";',
          },
        ],
        HEAD_B,
      ),
    );
    const acceptedB = await enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    const second = await runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: acceptedB.jobId,
      outcome: "no_findings",
    });

    const resolvedFindings = await selectFindings(testDb.client);
    expect(resolvedFindings).toHaveLength(1);
    expect(resolvedFindings[0]).toMatchObject({ id: findingA.id, status: "resolved" });
    const resolvedAt = resolvedFindings[0]?.resolved_at;
    expect(resolvedAt).toBeInstanceOf(Date);

    const commentB = github.commentsFor(REF)[0];
    if (commentB === undefined) throw new Error("expected comment");
    expect(commentB.id).toBe(commentA.id);
    expect(commentB.body).toContain("sin hallazgos");
    const bodyAfterB = commentB.body;
    const checksAfterB = github.checksFor(REF);
    expect(checksAfterB).toHaveLength(2);
    expect(checksAfterB.map((check) => check.headSha).sort()).toEqual([HEAD_A, HEAD_B].sort());
    expect(checkA.status).toBe("completed");
    expect(checkA.conclusion).toBe("neutral");
    const checkCallsAfterB = github.checkCalls.length;
    const commentCallsAfterB = github.commentCalls.length;
    const runsAfterB = await selectReviewRuns(testDb.client);
    expect(runsAfterB).toHaveLength(2);
    const stateAfterB = (await selectPullRequestStates(testDb.client))[0];
    if (stateAfterB === undefined) throw new Error("expected state");
    expect(stateAfterB).toMatchObject({
      comment_id: commentA.id,
      latest_reviewed_head_sha: HEAD_B,
    });

    await testDb.client.query(
      "UPDATE jobs SET status = 'pending', lease_owner = NULL, lease_until = NULL WHERE id = $1",
      [acceptedA.jobId],
    );
    clock.advance(10_000);
    // The stateful PR head is now HEAD_B; an old HEAD_A job sees the newer snapshot.
    const stale = await runWorkerPass();
    expect(stale).toEqual({ kind: "skipped_stale", jobId: acceptedA.jobId });

    expect(github.commentsFor(REF)).toHaveLength(1);
    expect(github.commentsFor(REF)[0]?.id).toBe(commentA.id);
    expect(github.commentsFor(REF)[0]?.body).toBe(bodyAfterB);
    expect(github.commentCalls).toHaveLength(commentCallsAfterB);

    const checksAfterStale = github.checksFor(REF);
    expect(checksAfterStale).toHaveLength(2);
    expect(checksAfterStale.map((check) => check.id).sort()).toEqual(
      checksAfterB.map((check) => check.id).sort(),
    );
    expect(checkA).toMatchObject({
      id: checkA.id,
      headSha: HEAD_A,
      status: "completed",
      conclusion: "neutral",
    });
    expect(github.checkCalls).toHaveLength(checkCallsAfterB);

    const runsAfterStale = await selectReviewRuns(testDb.client);
    expect(runsAfterStale).toHaveLength(2);
    expect(runsAfterStale.map((run) => run.id).sort()).toEqual(
      runsAfterB.map((run) => run.id).sort(),
    );
    const runA = runsAfterStale.find((run) => run.head_sha === HEAD_A);
    expect(runA).toMatchObject({ status: "completed", outcome: "findings" });

    const findingsAfterStale = await selectFindings(testDb.client);
    expect(findingsAfterStale).toHaveLength(1);
    expect(findingsAfterStale[0]).toMatchObject({
      id: findingA.id,
      status: "resolved",
      resolved_at: resolvedAt,
    });
    const stateAfterStale = (await selectPullRequestStates(testDb.client))[0];
    expect(stateAfterStale).toMatchObject({
      comment_id: commentA.id,
      latest_reviewed_head_sha: HEAD_B,
    });
    expect(await jobRow(acceptedA.jobId)).toMatchObject({
      status: "completed",
      lease_owner: null,
      lease_until: null,
    });
  });

  it("uses the existing comment URL for an inconclusive Check when a later push fails permanently", async () => {
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" }],
        HEAD_A,
      ),
    );
    const acceptedA = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const first = await runWorkerPass();
    expect(first).toMatchObject({ kind: "completed", jobId: acceptedA.jobId, outcome: "findings" });
    const commentA = github.commentsFor(REF)[0];
    if (commentA === undefined) throw new Error("expected comment");
    const checkA = github.checksFor(REF)[0];
    if (checkA === undefined) throw new Error("expected check");
    const checkASnapshot = {
      id: checkA.id,
      status: checkA.status,
      conclusion: checkA.conclusion,
      title: checkA.title,
      summary: checkA.summary,
      detailsUrl: checkA.detailsUrl,
    };

    clock.advance(10_000);
    const acceptedB = await enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    github.setFetchFailure(new SafeAppError("github_auth_failed", "permanent"));
    const second = await runWorkerPass();
    expect(second.kind).toBe("inconclusive");
    if (second.kind !== "inconclusive") throw new Error("expected inconclusive");
    expect(second.jobId).toBe(acceptedB.jobId);
    expect(second.reason).toContain("GitHub");

    const checks = github.checksFor(REF);
    expect(checks).toHaveLength(2);
    const checkB = checks.find((check) => check.headSha === HEAD_B);
    if (checkB === undefined) throw new Error("expected HEAD_B check");
    expect(checkB).toMatchObject({
      status: "completed",
      conclusion: "neutral",
      title: "Inconcluso",
      detailsUrl: commentA.url,
    });
    expect(checkB.summary).toContain(second.reason);
    expect(checkB.summary.toLowerCase()).not.toContain("sin hallazgos");
    expect(checkA).toMatchObject(checkASnapshot);

    const runs = await selectReviewRuns(testDb.client);
    expect(runs).toHaveLength(2);
    const runB = runs.find((run) => run.head_sha === HEAD_B);
    if (runB === undefined) throw new Error("expected HEAD_B run");
    expect(runB).toMatchObject({
      id: second.reviewRunId,
      status: "inconclusive",
      outcome: null,
      failure_reason: second.reason,
      check_run_id: checkB.id,
    });
    expect(await jobRow(acceptedB.jobId)).toMatchObject({
      status: "failed",
      last_error_code: "github_auth_failed",
    });
    expect(github.commentsFor(REF)).toHaveLength(1);
    expect(github.commentsFor(REF)[0]?.id).toBe(commentA.id);
  });

  it("does not let a store-level stale head overwrite newer comment and state", async () => {
    const t0 = clock.now();
    const staleRun = await testDb.reviews.beginReviewRun({
      ref: REF,
      headSha: HEAD_A,
      checkExternalId: fingerprints.checkExternalId(REF, HEAD_A),
      now: t0,
    });
    expect(staleRun.headSha).toBe(HEAD_A);

    clock.advance(10_000);
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/safe.ts", patch: '@@ -0,0 +1 @@\n+const safeValue = "literal";' }],
        HEAD_B,
      ),
    );
    const acceptedB = await enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    const newer = await runWorkerPass();
    expect(newer).toMatchObject({ kind: "completed", jobId: acceptedB.jobId, outcome: "no_findings" });
    const commentB = github.commentsFor(REF)[0];
    if (commentB === undefined) throw new Error("expected comment");
    const bodyB = commentB.body;
    const checkB = github.checksFor(REF)[0];
    if (checkB === undefined) throw new Error("expected check");
    const checkBSnapshot = {
      id: checkB.id,
      headSha: checkB.headSha,
      status: checkB.status,
      conclusion: checkB.conclusion,
      title: checkB.title,
      summary: checkB.summary,
      detailsUrl: checkB.detailsUrl,
    };
    const commentCallsBefore = github.commentCalls.length;

    clock.advance(10_000);
    github.setSnapshot(
      makeSnapshot(
        [{ path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" }],
        HEAD_A,
      ),
    );
    const acceptedA = await enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const stale = await runWorkerPass();
    expect(stale).toEqual({ kind: "skipped_stale", jobId: acceptedA.jobId });

    expect(await selectFindings(testDb.client)).toHaveLength(0);
    expect(github.commentsFor(REF)).toHaveLength(1);
    expect(github.commentsFor(REF)[0]?.id).toBe(commentB.id);
    expect(github.commentsFor(REF)[0]?.body).toBe(bodyB);
    expect(github.commentCalls).toHaveLength(commentCallsBefore);
    expect(checkB).toMatchObject(checkBSnapshot);
    const state = (await selectPullRequestStates(testDb.client))[0];
    expect(state).toMatchObject({
      comment_id: commentB.id,
      latest_reviewed_head_sha: HEAD_B,
    });
    expect(await jobRow(acceptedA.jobId)).toMatchObject({
      status: "completed",
      lease_owner: null,
      lease_until: null,
    });
  });
});
