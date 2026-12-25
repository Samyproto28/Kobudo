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

function pythonPatch(lines: readonly string[]): string {
  return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map((line) => `+${line}`)].join("\n");
}

function snapshotFor(headSha: string, lines: readonly string[]) {
  return makeSnapshot(
    [{ path: "scripts/deploy.py", patch: pythonPatch(lines) }],
    headSha,
  );
}

function expectNoLeaks(label: string, dump: string, forbidden: readonly string[]): void {
  for (const value of forbidden) {
    expect(dump, `${label} leaked raw value ${value}`).not.toContain(value);
  }
}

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
      snapshotFor(HEAD_A, [
        "import os",
        `target = ${COMMAND_SENTINEL}`,
        COMMAND_LINE,
        CODE_LINE,
      ]),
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
    expectNoLeaks("database dump", JSON.stringify({ findings, runs }), forbidden);
    expectNoLeaks("captured logs", JSON.stringify(ctx.logEvents), forbidden);
    expectNoLeaks(
      "analytics recorder",
      JSON.stringify({
        events: ctx.analyticsRecorder.events,
        violations: ctx.analyticsRecorder.violations,
      }),
      forbidden,
    );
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
    ctx.github.setSnapshot(snapshotFor(HEAD_A, negativeLines));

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
    expectNoLeaks("database dump", JSON.stringify(await selectFindings(ctx.db.client)), forbidden);
    expectNoLeaks("captured logs", JSON.stringify(ctx.logEvents), forbidden);
    expectNoLeaks(
      "analytics recorder",
      JSON.stringify({
        events: ctx.analyticsRecorder.events,
        violations: ctx.analyticsRecorder.violations,
      }),
      forbidden,
    );
  });

  it("resolves Python findings on a corrective push with the same comment ID and preserves earlier Checks", async () => {
    const fixedLines = ["import os", 'os.system("ls -la")'];
    ctx.github.setSnapshot(
      snapshotFor(HEAD_A, [
        "import os",
        COMMAND_LINE,
        CODE_LINE,
      ]),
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

    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(snapshotFor(HEAD_B, fixedLines));
    const acceptedB = await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_B });
    const second = await ctx.runWorkerPass();
    expect(second).toMatchObject({
      kind: "completed",
      jobId: acceptedB.jobId,
      outcome: "no_findings",
    });

    const commentsAfterB = ctx.github.commentsFor(REF);
    expect(commentsAfterB).toHaveLength(1);
    const commentAfterB = commentsAfterB[0];
    if (commentAfterB === undefined) throw new Error("expected comment after push B");
    expect(commentAfterB.id).toBe(commentA.id);
    expect(commentAfterB.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentAfterB.body.toLowerCase()).toContain("sin hallazgos");
    expect(commentAfterB.body).not.toContain("Hallazgos activos:");
    expect(commentAfterB.body).not.toContain("### 🔴");
    expect(commentAfterB.body).not.toContain("py-");
    expect(ctx.github.commentCalls).toHaveLength(2);
    expect(ctx.github.commentCalls[1]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsAfterB = await selectFindings(ctx.db.client);
    expect(findingsAfterB).toHaveLength(2);
    const resolvedCommand = findingsAfterB.find((finding) => finding.id === commandId);
    const resolvedCode = findingsAfterB.find((finding) => finding.id === codeId);
    if (resolvedCommand === undefined || resolvedCode === undefined) {
      throw new Error("expected resolved Python findings");
    }
    expect(resolvedCommand).toMatchObject({
      rule_id: "py-command-injection",
      file: "scripts/deploy.py",
      line: 2,
      severity: "high",
      fingerprint_hex: commandFingerprint,
      occurrence: 1,
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(resolvedCode).toMatchObject({
      rule_id: "py-dynamic-code-execution",
      file: "scripts/deploy.py",
      line: 3,
      severity: "high",
      fingerprint_hex: codeFingerprint,
      occurrence: 1,
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(resolvedCommand.resolved_at).toBeInstanceOf(Date);
    expect(resolvedCode.resolved_at).toBeInstanceOf(Date);
    const commandResolvedAt = resolvedCommand.resolved_at;
    const codeResolvedAt = resolvedCode.resolved_at;

    const checksAfterB = ctx.github.checksFor(REF);
    expect(checksAfterB).toHaveLength(2);
    const checkB = checksAfterB.find((check) => check.headSha === HEAD_B);
    if (checkB === undefined) throw new Error("expected check after push B");
    expect(checkB).toMatchObject({
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });
    expect(checkB.title.toLowerCase()).toContain("sin hallazgos");
    expect(checkB.summary.toLowerCase()).toContain("sin hallazgos");
    expect(checkA).toMatchObject(checkASnapshot);

    const runsAfterB = await selectReviewRuns(ctx.db.client);
    expect(runsAfterB).toHaveLength(2);
    expect(runsAfterB.find((run) => run.head_sha === HEAD_B)).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: checkB.id,
    });
    expect(runsAfterB.find((run) => run.head_sha === HEAD_A)).toMatchObject({
      status: "completed",
      outcome: "findings",
      check_run_id: checkA.id,
    });

    const stateAfterB = (await selectPullRequestStates(ctx.db.client))[0];
    expect(stateAfterB).toMatchObject({
      comment_id: commentA.id,
      comment_url: commentA.url,
      latest_reviewed_head_sha: HEAD_B,
    });

    // Push C reintroduces the same patterns; resolved findings stay terminal.
    ctx.clock.advance(10_000);
    ctx.github.setSnapshot(
      snapshotFor(HEAD_C, ["import os", COMMAND_LINE, CODE_LINE]),
    );
    const acceptedC = await ctx.enqueueWebhook({ action: "synchronize", headSha: HEAD_C });
    const third = await ctx.runWorkerPass();
    expect(third).toMatchObject({
      kind: "completed",
      jobId: acceptedC.jobId,
      outcome: "no_findings",
    });

    const commentsAfterC = ctx.github.commentsFor(REF);
    expect(commentsAfterC).toHaveLength(1);
    const commentAfterC = commentsAfterC[0];
    if (commentAfterC === undefined) throw new Error("expected comment after push C");
    expect(commentAfterC.id).toBe(commentA.id);
    expect(commentAfterC.body.toLowerCase()).toContain("sin hallazgos");
    expect(commentAfterC.body).not.toContain("py-");
    expect(ctx.github.commentCalls).toHaveLength(3);
    expect(ctx.github.commentCalls[2]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsAfterC = await selectFindings(ctx.db.client);
    expect(findingsAfterC).toHaveLength(2);
    expect(findingsAfterC.find((finding) => finding.id === commandId)).toMatchObject({
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(findingsAfterC.find((finding) => finding.id === commandId)?.resolved_at).toEqual(
      commandResolvedAt,
    );
    expect(findingsAfterC.find((finding) => finding.id === codeId)).toMatchObject({
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_A,
    });
    expect(findingsAfterC.find((finding) => finding.id === codeId)?.resolved_at).toEqual(
      codeResolvedAt,
    );

    const checksAfterC = ctx.github.checksFor(REF);
    expect(checksAfterC).toHaveLength(3);
    const checkC = checksAfterC.find((check) => check.headSha === HEAD_C);
    if (checkC === undefined) throw new Error("expected check after push C");
    expect(checkC).toMatchObject({
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });
    expect(checkA).toMatchObject(checkASnapshot);
    expect(checkB).toMatchObject({
      id: checkB.id,
      headSha: HEAD_B,
      status: "completed",
      conclusion: "success",
      title: checkB.title,
      summary: checkB.summary,
      detailsUrl: commentA.url,
    });

    const runsAfterC = await selectReviewRuns(ctx.db.client);
    expect(runsAfterC).toHaveLength(3);
    expect(runsAfterC.find((run) => run.head_sha === HEAD_C)).toMatchObject({
      status: "completed",
      outcome: "no_findings",
      check_run_id: checkC.id,
    });
    const stateAfterC = (await selectPullRequestStates(ctx.db.client))[0];
    expect(stateAfterC).toMatchObject({
      comment_id: commentA.id,
      comment_url: commentA.url,
      latest_reviewed_head_sha: HEAD_C,
    });

    const forbidden = [...rawPythonForbidden(), "ls -la"];
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);
    expectNoLeaks("initial comment", bodyA, forbidden);
    expectNoLeaks("updated comment", commentAfterC.body, forbidden);
    expectNoLeaks(
      "database dump",
      JSON.stringify({ findings: findingsAfterC, runs: runsAfterC }),
      forbidden,
    );
    expectNoLeaks("captured logs", JSON.stringify(ctx.logEvents), forbidden);
    expectNoLeaks(
      "analytics recorder",
      JSON.stringify({
        events: ctx.analyticsRecorder.events,
        violations: ctx.analyticsRecorder.violations,
      }),
      forbidden,
    );
  });
});
