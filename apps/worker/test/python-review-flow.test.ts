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
} from "./helpers.js";

let ctx: Seam2Context;

beforeEach(async () => {
  ctx = await createSeam2Context();
});

afterEach(async () => {
  await ctx.close();
});

const COMMAND_SENTINEL = "dynamicCommandValueTicket08";
const CODE_SENTINEL = "dynamicCodeValueTicket08";
const COMMAND_LINE = `os.system(${COMMAND_SENTINEL})`;
const CODE_LINE = `eval(${CODE_SENTINEL})`;
const COMMAND_DESCRIPTOR = "py:os.system:dynamic-command";
const CODE_DESCRIPTOR = "py:eval:call";

function rawPythonForbidden(): readonly string[] {
  return [
    COMMAND_SENTINEL,
    CODE_SENTINEL,
    COMMAND_LINE,
    CODE_LINE,
    "import os",
    "os.system(",
    "eval(",
    COMMAND_DESCRIPTOR,
    CODE_DESCRIPTOR,
    "py:subprocess.run:dynamic-command",
  ];
}

describe("Seam 2 Python review flow", () => {
  it("publishes one comment with Python findings and a neutral completed Check for a positive .py PR", async () => {
    ctx.github.setSnapshot(
      makeFileSnapshot(
        [
          {
            path: "scripts/deploy.py",
            lines: ["import os", `target = ${COMMAND_SENTINEL}`, COMMAND_LINE, CODE_LINE],
          },
        ],
        HEAD_A,
      ),
    );

    const accepted = await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    expect(accepted.duplicate).toBe(false);
    const result = await ctx.runWorkerPass();

    expect(result).toMatchObject({
      kind: "completed",
      jobId: accepted.jobId,
      outcome: "findings",
    });

    const comments = ctx.github.commentsFor(REF);
    expect(comments).toHaveLength(1);
    const comment = comments[0];
    if (comment === undefined) throw new Error("expected single comment");
    const body = comment.body;

    expect(body).toContain(REVIEW_COMMENT_MARKER);
    expect(body).toContain("Hallazgos activos: 2");
    expect(body).toContain("Alta (2)");
    expect(body).toContain("py-command-injection");
    expect(body).toContain("py-dynamic-code-execution");
    expect(body).toContain("scripts/deploy.py:3");
    expect(body).toContain("scripts/deploy.py:4");
    expect(body).toContain(
      "El diff agrega una llamada que ejecuta un comando del sistema con un valor que no es una cadena literal.",
    );
    expect(body).toContain(
      "Si ese valor incluye datos de entrada, un atacante puede ejecutar comandos arbitrarios en el servidor.",
    );
    expect(body).toContain(
      "El diff agrega una llamada que evalúa texto como código en tiempo de ejecución.",
    );
    expect(body).toContain(
      "Si ese texto viene de datos externos, un atacante puede ejecutar código arbitrario en la aplicación.",
    );
    expect(ctx.github.commentCalls).toHaveLength(1);
    expect(ctx.github.commentCalls[0]).toMatchObject({
      ref: REF,
      existingCommentId: null,
      marker: REVIEW_COMMENT_MARKER,
    });

    const checks = ctx.github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected single check");
    expect(check).toMatchObject({
      ref: REF,
      headSha: HEAD_A,
      status: "completed",
      conclusion: "neutral",
      title: "Revisión de PR con hallazgos",
      detailsUrl: comment.url,
    });
    expect(check.summary).toContain("2 hallazgos activos");
    expect(check.summary).toContain("Alta 2");

    const commandFingerprint = expectedFingerprint(COMMAND_DESCRIPTOR);
    const codeFingerprint = expectedFingerprint(CODE_DESCRIPTOR);
    const commandId = expectedFindingId(
      "py-command-injection",
      "scripts/deploy.py",
      commandFingerprint,
    );
    const codeId = expectedFindingId(
      "py-dynamic-code-execution",
      "scripts/deploy.py",
      codeFingerprint,
    );
    const findings = await selectFindings(ctx.db.client);
    expect(findings).toHaveLength(2);
    expect(findings).toEqual([
      expect.objectContaining({
        id: commandId,
        rule_id: "py-command-injection",
        file: "scripts/deploy.py",
        line: 3,
        severity: "high",
        fingerprint_hex: commandFingerprint,
        occurrence: 1,
        status: "open",
        first_seen_head_sha: HEAD_A,
        last_seen_head_sha: HEAD_A,
        resolved_at: null,
      }),
      expect.objectContaining({
        id: codeId,
        rule_id: "py-dynamic-code-execution",
        file: "scripts/deploy.py",
        line: 4,
        severity: "high",
        fingerprint_hex: codeFingerprint,
        occurrence: 1,
        status: "open",
        first_seen_head_sha: HEAD_A,
        last_seen_head_sha: HEAD_A,
        resolved_at: null,
      }),
    ]);
    expect(commandFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(codeFingerprint).toMatch(/^[0-9a-f]{64}$/);

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: check.id,
    });

    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    expect(ctx.logEvents.length).toBeGreaterThan(0);
    const forbidden = rawPythonForbidden();
    expectNoLeaks("review comment", body, forbidden);
    expectNoLeaks("database dump", await readDatabaseDump(ctx), forbidden);
    expectNoLeaks("captured logs", capturedLogsDump(ctx), forbidden);
    expectNoLeaks("analytics recorder", analyticsRecorderDump(ctx), forbidden);
  });

  it("publishes a brief no-findings comment and a success Check for a negative .py PR", async () => {
    const negativeLines = [
      "import os, re, subprocess",
      'pattern = re.compile("safeLiteral")',
      "model.eval()",
      'os.system("ls -la")',
      'os.popen("echo safeLiteral")',
      'subprocess.run(["ls", "-l"], shell=False)',
      'subprocess.run("echo safeLiteral", shell=True)',
      'text = "eval(negativeStringTicket08)"',
      "# os.system(negativeCommandTicket08)",
      '"""',
      "os.system(negativeDocStringTicket08)",
      "eval(negativeDocStringCodeTicket08)",
      '"""',
    ];
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: "scripts/deploy.py", lines: negativeLines }], HEAD_A),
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
    expect(comment.body).not.toContain("py-");
    expect(comment.body.length).toBeLessThan(400);

    const checks = ctx.github.checksFor(REF);
    expect(checks).toHaveLength(1);
    const check = checks[0];
    if (check === undefined) throw new Error("expected single check");
    expect(check).toMatchObject({
      headSha: HEAD_A,
      status: "completed",
      conclusion: "success",
      detailsUrl: comment.url,
    });
    expect(check.title.toLowerCase()).toContain("sin hallazgos");
    expect(check.summary.toLowerCase()).toContain("sin hallazgos");
    expect(check.summary.toLowerCase()).not.toContain("inconcluso");

    expect(await selectFindings(ctx.db.client)).toEqual([]);
    const state = (await selectPullRequestStates(ctx.db.client))[0];
    expect(state).toMatchObject({
      comment_id: comment.id,
      comment_url: comment.url,
      latest_reviewed_head_sha: HEAD_A,
    });

    const forbidden = [
      "negativeCommandTicket08",
      "negativeStringTicket08",
      "negativeDocStringTicket08",
      "negativeDocStringCodeTicket08",
      "os.system(",
      "eval(",
      "re.compile(",
      "model.eval()",
      COMMAND_DESCRIPTOR,
      CODE_DESCRIPTOR,
    ];
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    expectNoLeaks("review comment", comment.body, forbidden);
    expectNoLeaks("database dump", await readDatabaseDump(ctx), forbidden);
    expectNoLeaks("captured logs", capturedLogsDump(ctx), forbidden);
    expectNoLeaks("analytics recorder", analyticsRecorderDump(ctx), forbidden);
  });

  it("moves Python findings across lines, resolves them with the same comment ID and preserves earlier Checks", async () => {
    const fixedLines = ["import os", 'os.system("ls -la")'];
    ctx.github.setSnapshot(
      makeFileSnapshot(
        [
          {
            path: "scripts/deploy.py",
            lines: ["import os", COMMAND_LINE, CODE_LINE],
          },
        ],
        HEAD_A,
      ),
    );

    const acceptedA = await ctx.enqueueWebhook({ action: "opened", headSha: HEAD_A });
    const first = await ctx.runWorkerPass();
    expect(first).toMatchObject({
      kind: "completed",
      jobId: acceptedA.jobId,
      outcome: "findings",
    });

    const commentA = ctx.github.commentsFor(REF)[0];
    if (commentA === undefined) throw new Error("expected comment after push A");
    const bodyA = commentA.body;
    const checksA = ctx.github.checksFor(REF);
    expect(checksA).toHaveLength(1);
    const checkA = checksA[0];
    if (checkA === undefined) throw new Error("expected check after push A");
    const checkASnapshot = {
      id: checkA.id,
      headSha: checkA.headSha,
      status: checkA.status,
      conclusion: checkA.conclusion,
      title: checkA.title,
      summary: checkA.summary,
      detailsUrl: checkA.detailsUrl,
    };

    const commandFingerprint = expectedFingerprint(COMMAND_DESCRIPTOR);
    const codeFingerprint = expectedFingerprint(CODE_DESCRIPTOR);
    const commandId = expectedFindingId(
      "py-command-injection",
      "scripts/deploy.py",
      commandFingerprint,
    );
    const codeId = expectedFindingId(
      "py-dynamic-code-execution",
      "scripts/deploy.py",
      codeFingerprint,
    );
    const findingsA = await selectFindings(ctx.db.client);
    expect(findingsA).toHaveLength(2);
    expect(findingsA.find((finding) => finding.id === commandId)).toMatchObject({
      line: 2,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(findingsA.find((finding) => finding.id === codeId)).toMatchObject({
      line: 3,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });

    // Move the same patterns to new lines without changing their identity.
    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(
      makeFileSnapshot(
        [
          {
            path: "scripts/deploy.py",
            lines: ["import os", "# moved below the import", "", COMMAND_LINE, CODE_LINE],
          },
        ],
        HEAD_B,
      ),
    );
    const acceptedMove = await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    const moved = await ctx.runWorkerPass();
    expect(moved).toMatchObject({
      kind: "completed",
      jobId: acceptedMove.jobId,
      outcome: "findings",
    });

    const commentsAfterMove = ctx.github.commentsFor(REF);
    expect(commentsAfterMove).toHaveLength(1);
    const commentAfterMove = commentsAfterMove[0];
    if (commentAfterMove === undefined) throw new Error("expected comment after move push");
    expect(commentAfterMove.id).toBe(commentA.id);
    expect(commentAfterMove.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentAfterMove.body).toContain("Hallazgos activos: 2");
    expect(commentAfterMove.body).toContain("scripts/deploy.py:4");
    expect(commentAfterMove.body).toContain("scripts/deploy.py:5");
    expect(commentAfterMove.body).not.toContain("scripts/deploy.py:2");
    expect(commentAfterMove.body).not.toContain("scripts/deploy.py:3");
    expect(ctx.github.commentCalls).toHaveLength(2);
    expect(ctx.github.commentCalls[1]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsAfterMove = await selectFindings(ctx.db.client);
    expect(findingsAfterMove).toHaveLength(2);
    expect(findingsAfterMove.find((finding) => finding.id === commandId)).toMatchObject({
      rule_id: "py-command-injection",
      file: "scripts/deploy.py",
      line: 4,
      severity: "high",
      fingerprint_hex: commandFingerprint,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
      resolved_at: null,
    });
    expect(findingsAfterMove.find((finding) => finding.id === codeId)).toMatchObject({
      rule_id: "py-dynamic-code-execution",
      file: "scripts/deploy.py",
      line: 5,
      severity: "high",
      fingerprint_hex: codeFingerprint,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
      resolved_at: null,
    });

    const checksAfterMove = ctx.github.checksFor(REF);
    expect(checksAfterMove).toHaveLength(2);
    const checkMove = checksAfterMove.find((check) => check.headSha === HEAD_B);
    if (checkMove === undefined) throw new Error("expected check after move push");
    const checkMoveSnapshot = {
      id: checkMove.id,
      headSha: checkMove.headSha,
      status: checkMove.status,
      conclusion: checkMove.conclusion,
      title: checkMove.title,
      summary: checkMove.summary,
      detailsUrl: checkMove.detailsUrl,
    };
    expect(checkMove).toMatchObject({
      status: "completed",
      conclusion: "neutral",
      detailsUrl: commentA.url,
    });
    expect(checkMove.summary).toContain("2 hallazgos activos");
    expect(checkA).toMatchObject(checkASnapshot);

    // Corrective push resolves the same findings and keeps the same comment.
    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: "scripts/deploy.py", lines: fixedLines }], HEAD_C),
    );
    const acceptedCorrection = await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_C });
    const second = await ctx.runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: acceptedCorrection.jobId,
      outcome: "no_findings",
    });

    const commentsAfterCorrection = ctx.github.commentsFor(REF);
    expect(commentsAfterCorrection).toHaveLength(1);
    const commentAfterCorrection = commentsAfterCorrection[0];
    if (commentAfterCorrection === undefined) throw new Error("expected comment after correction");
    expect(commentAfterCorrection.id).toBe(commentA.id);
    expect(commentAfterCorrection.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentAfterCorrection.body.toLowerCase()).toContain("sin hallazgos");
    expect(commentAfterCorrection.body).not.toContain("Hallazgos activos:");
    expect(commentAfterCorrection.body).not.toContain("### 🔴");
    expect(commentAfterCorrection.body).not.toContain("py-");
    expect(ctx.github.commentCalls).toHaveLength(3);
    expect(ctx.github.commentCalls[2]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsAfterCorrection = await selectFindings(ctx.db.client);
    expect(findingsAfterCorrection).toHaveLength(2);
    const resolvedCommand = findingsAfterCorrection.find((finding) => finding.id === commandId);
    const resolvedCode = findingsAfterCorrection.find((finding) => finding.id === codeId);
    if (resolvedCommand === undefined || resolvedCode === undefined) {
      throw new Error("expected resolved Python findings");
    }
    expect(resolvedCommand).toMatchObject({
      rule_id: "py-command-injection",
      file: "scripts/deploy.py",
      line: 4,
      severity: "high",
      fingerprint_hex: commandFingerprint,
      occurrence: 1,
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
    });
    expect(resolvedCode).toMatchObject({
      rule_id: "py-dynamic-code-execution",
      file: "scripts/deploy.py",
      line: 5,
      severity: "high",
      fingerprint_hex: codeFingerprint,
      occurrence: 1,
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
    });
    expect(resolvedCommand.resolved_at).toBeInstanceOf(Date);
    expect(resolvedCode.resolved_at).toBeInstanceOf(Date);
    const commandResolvedAt = resolvedCommand.resolved_at;
    const codeResolvedAt = resolvedCode.resolved_at;

    const checksAfterCorrection = ctx.github.checksFor(REF);
    expect(checksAfterCorrection).toHaveLength(3);
    const checkC = checksAfterCorrection.find((check) => check.headSha === HEAD_C);
    if (checkC === undefined) throw new Error("expected check after correction");
    const checkCSnapshot = {
      id: checkC.id,
      headSha: checkC.headSha,
      status: checkC.status,
      conclusion: checkC.conclusion,
      title: checkC.title,
      summary: checkC.summary,
      detailsUrl: checkC.detailsUrl,
    };
    expect(checkC).toMatchObject({
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });
    expect(checkC.title.toLowerCase()).toContain("sin hallazgos");
    expect(checkA).toMatchObject(checkASnapshot);
    expect(checkMove).toMatchObject(checkMoveSnapshot);

    const runsAfterCorrection = await selectReviewRuns(ctx.db.client);
    expect(runsAfterCorrection).toHaveLength(3);
    expect(runsAfterCorrection.find((run) => run.head_sha === HEAD_C)).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: checkC.id,
    });
    expect(runsAfterCorrection.find((run) => run.head_sha === HEAD_B)).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: checkMove.id,
    });
    expect(runsAfterCorrection.find((run) => run.head_sha === HEAD_A)).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: checkA.id,
    });

    const stateAfterCorrection = (await selectPullRequestStates(ctx.db.client))[0];
    expect(stateAfterCorrection).toMatchObject({
      comment_id: commentA.id,
      comment_url: commentA.url,
      latest_reviewed_head_sha: HEAD_C,
    });

    // Reintroducing the same patterns stays terminal.
    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(
      makeFileSnapshot(
        [{ path: "scripts/deploy.py", lines: ["import os", COMMAND_LINE, CODE_LINE] }],
        HEAD_D,
      ),
    );
    const acceptedReintroduce = await ctx.enqueueWebhook({
      action: "synchronize",
      headSha: HEAD_D,
    });
    const third = await ctx.runWorkerPass();
    expect(third).toMatchObject({
      kind: "completed",
      jobId: acceptedReintroduce.jobId,
      outcome: "no_findings",
    });

    const commentsAfterReintroduce = ctx.github.commentsFor(REF);
    expect(commentsAfterReintroduce).toHaveLength(1);
    const commentAfterReintroduce = commentsAfterReintroduce[0];
    if (commentAfterReintroduce === undefined) {
      throw new Error("expected comment after reintroduce push");
    }
    expect(commentAfterReintroduce.id).toBe(commentA.id);
    expect(commentAfterReintroduce.body.toLowerCase()).toContain("sin hallazgos");
    expect(commentAfterReintroduce.body).not.toContain("py-");
    expect(ctx.github.commentCalls).toHaveLength(4);
    expect(ctx.github.commentCalls[3]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsAfterReintroduce = await selectFindings(ctx.db.client);
    expect(findingsAfterReintroduce).toHaveLength(2);
    expect(findingsAfterReintroduce.find((finding) => finding.id === commandId)).toMatchObject({
      status: "resolved",
      line: 4,
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
    });
    expect(findingsAfterReintroduce.find((finding) => finding.id === codeId)).toMatchObject({
      status: "resolved",
      line: 5,
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
    });
    expect(findingsAfterReintroduce.find((finding) => finding.id === commandId)?.resolved_at).toEqual(
      commandResolvedAt,
    );
    expect(findingsAfterReintroduce.find((finding) => finding.id === codeId)?.resolved_at).toEqual(
      codeResolvedAt,
    );

    const checksAfterReintroduce = ctx.github.checksFor(REF);
    expect(checksAfterReintroduce).toHaveLength(4);
    const checkD = checksAfterReintroduce.find((check) => check.headSha === HEAD_D);
    if (checkD === undefined) throw new Error("expected check after reintroduce push");
    expect(checkD).toMatchObject({
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });
    expect(checkA).toMatchObject(checkASnapshot);
    expect(checkMove).toMatchObject(checkMoveSnapshot);
    expect(checkC).toMatchObject(checkCSnapshot);

    const runsAfterReintroduce = await selectReviewRuns(ctx.db.client);
    expect(runsAfterReintroduce).toHaveLength(4);
    expect(runsAfterReintroduce.find((run) => run.head_sha === HEAD_D)).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: checkD.id,
    });
    expect((await selectPullRequestStates(ctx.db.client))[0]).toMatchObject({
      comment_id: commentA.id,
      comment_url: commentA.url,
      latest_reviewed_head_sha: HEAD_D,
    });

    const forbidden = [...rawPythonForbidden(), "ls -la"];
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    expectNoLeaks("initial comment", bodyA, forbidden);
    expectNoLeaks("moved comment", commentAfterMove.body, forbidden);
    expectNoLeaks("corrected comment", commentAfterCorrection.body, forbidden);
    expectNoLeaks("reintroduced comment", commentAfterReintroduce.body, forbidden);
    expectNoLeaks("database dump", await readDatabaseDump(ctx), forbidden);
    expectNoLeaks("captured logs", capturedLogsDump(ctx), forbidden);
    expectNoLeaks("analytics recorder", analyticsRecorderDump(ctx), forbidden);
  });
});
