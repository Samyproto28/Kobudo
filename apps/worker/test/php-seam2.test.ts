import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { REVIEW_COMMENT_MARKER } from "../src/domain/review-formatters.js";
import { selectFindings, selectPullRequestStates, selectReviewRuns } from "./helpers.js";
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

let ctx: Seam2Context;

beforeEach(async () => {
  ctx = await createSeam2Context();
});

afterEach(async () => {
  await ctx.close();
});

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
    ctx.github.setSnapshot(
      makeFileSnapshot(
        [
          {
            path: "app/handler.php",
            lines: [
              "<?php",
              '$userControlledPhpPayload = $_GET["dynamicInput"];',
              "eval($userControlledPhpPayload);",
              '$dynamicPhpCommand = "ls " . $userControlledPhpPayload;',
              "shell_exec($dynamicPhpCommand);",
            ],
          },
        ],
        HEAD_A,
      ),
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
    const dbDump = await readDatabaseDump(ctx);
    const logDump = capturedLogsDump(ctx);
    const analyticsDump = analyticsRecorderDump(ctx);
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
    const lines = [
      "<?php",
      "// eval($ignoredPhpComment);",
      "# system($ignoredPhpHash);",
      "/* shell_exec($ignoredPhpBlock);",
      "   exec($ignoredPhpBlock); */",
      '$note = "eval($ignoredPhpString) and system($ignoredPhpString)";',
      "$single = 'shell_exec($ignoredPhpString)';",
      'shell_exec("ls -la");',
      "system('whoami');",
      'exec("git status", $output);',
      "$out = <<<'NOWDOC'",
      "passthru($ignoredPhpNowdoc)",
      "NOWDOC;",
      "$doc = <<<HEREDOC",
      "passthru($ignoredPhpHeredoc)",
      "HEREDOC;",
      'shell_exec(<<<CMD',
      "ls -la",
      "CMD",
      ");",
    ];

    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: "app/safe.php", lines }], HEAD_A),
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
    const dbDump = await readDatabaseDump(ctx);
    const logDump = capturedLogsDump(ctx);
    const analyticsDump = analyticsRecorderDump(ctx);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);

    expectNoLeaks("review comment", comment.body, forbidden);
    expectNoLeaks("database dump", dbDump, forbidden);
    expectNoLeaks("captured logs", logDump, forbidden);
    expectNoLeaks("analytics recorder", analyticsDump, forbidden);
  });

  it("moves a PHP finding across lines, resolves it with the same comment ID and preserves earlier Checks", async () => {
    const rawSentinels = [
      "userControlledPhpPayload",
      "dynamicInput",
      "phpInput",
      "eval($userControlledPhpPayload)",
      "eval($phpInput)",
    ];

    const patchA = [
      "<?php",
      '$userControlledPhpPayload = $_GET["dynamicInput"];',
      "eval($userControlledPhpPayload);",
    ];
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: "app/handler.php", lines: patchA }], HEAD_A),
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

    // Move the eval call to another line: identity stays stable.
    ctx.clock.advance(10_000);
    const patchMove = [
      "<?php",
      '$userControlledPhpPayload = $_GET["dynamicInput"];',
      "$movedPhp = $userControlledPhpPayload; // moved line",
      "eval($userControlledPhpPayload);",
    ];
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: "app/handler.php", lines: patchMove }], HEAD_B),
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
    if (commentAfterMove === undefined) throw new Error("expected comment after move");
    expect(commentAfterMove.id).toBe(commentA.id);
    expect(commentAfterMove.body).toContain(REVIEW_COMMENT_MARKER);
    expect(commentAfterMove.body).toContain("Hallazgos activos: 1");
    expect(commentAfterMove.body).toContain("app/handler.php:4");
    expect(commentAfterMove.body).not.toContain("app/handler.php:3");
    expect(commentAfterMove.body).toContain("php-dynamic-code-execution");
    expect(commentAfterMove.body).not.toContain("php:eval:call");
    expect(ctx.github.commentCalls).toHaveLength(2);
    expect(ctx.github.commentCalls[1]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsAfterMove = await selectFindings(ctx.db.client);
    expect(findingsAfterMove).toHaveLength(1);
    expect(findingsAfterMove[0]).toMatchObject({
      id: findingId,
      rule_id: "php-dynamic-code-execution",
      file: "app/handler.php",
      line: 4,
      severity: "high",
      fingerprint_hex: fingerprint,
      occurrence: 1,
      status: "open",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
      resolved_at: null,
    });

    const checksAfterMove = ctx.github.checksFor(REF);
    expect(checksAfterMove).toHaveLength(2);
    const checkMove = checksAfterMove.find((check) => check.headSha === HEAD_B);
    if (checkMove === undefined) throw new Error("expected check after move");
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
      headSha: HEAD_B,
      status: "completed",
      conclusion: "neutral",
      detailsUrl: commentA.url,
    });
    expect(checkMove.summary).toContain("1 hallazgo activo");
    expect(checkA).toMatchObject(checkASnapshot);

    // Corrective push: the eval call disappears.
    ctx.clock.advance(10_000);
    const patchCorrection = [
      "<?php",
      '$phpInput = $_GET["dynamicInput"]; // no dynamic call here',
      '$safe = "eval($phpInput)";',
    ];
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: "app/handler.php", lines: patchCorrection }], HEAD_C),
    );
    const acceptedCorrection = await ctx.enqueueWebhook({
      action: "synchronize",
      headSha: HEAD_C,
    });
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
    expect(commentAfterCorrection.body).toContain("sin hallazgos");
    expect(commentAfterCorrection.body.length).toBeLessThan(400);
    expect(commentAfterCorrection.body).not.toContain("php-dynamic-code-execution");
    expect(commentAfterCorrection.body).not.toContain("app/handler.php:4");
    expect(ctx.github.commentCalls).toHaveLength(3);
    expect(ctx.github.commentCalls[2]).toMatchObject({
      existingCommentId: commentA.id,
      marker: REVIEW_COMMENT_MARKER,
    });

    const findingsAfterCorrection = await selectFindings(ctx.db.client);
    expect(findingsAfterCorrection).toHaveLength(1);
    const evalAfterCorrection = findingsAfterCorrection[0];
    if (evalAfterCorrection === undefined) throw new Error("expected resolved finding");
    expect(evalAfterCorrection).toMatchObject({
      id: findingId,
      rule_id: "php-dynamic-code-execution",
      file: "app/handler.php",
      line: 4,
      severity: "high",
      fingerprint_hex: fingerprint,
      occurrence: 1,
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
    });
    expect(evalAfterCorrection.resolved_at).toBeInstanceOf(Date);
    const resolvedAt = evalAfterCorrection.resolved_at;

    const checksAfterCorrection = ctx.github.checksFor(REF);
    expect(checksAfterCorrection).toHaveLength(3);
    const checkC = checksAfterCorrection.find((check) => check.headSha === HEAD_C);
    if (checkC === undefined) throw new Error("expected check C");
    const checkCSnapshot = {
      id: checkC.id,
      headSha: checkC.headSha,
      status: checkC.status,
      conclusion: checkC.conclusion,
      title: checkC.title,
      summary: checkC.summary,
      detailsUrl: checkC.detailsUrl,
    };
    expect(checkC.id).not.toBe(checkA.id);
    expect(checkC).toMatchObject({
      headSha: HEAD_C,
      status: "completed",
      conclusion: "success",
      detailsUrl: commentA.url,
    });
    expect(checkC.title.toLowerCase()).toContain("sin hallazgos");
    expect(checkA).toMatchObject(checkASnapshot);
    expect(checkMove).toMatchObject(checkMoveSnapshot);

    // Reintroducing the pattern does not reopen the resolved finding.
    ctx.clock.advance(10_000);
    const patchReintroduce = [
      "<?php",
      '$phpInput = $_GET["dynamicInput"];',
      "eval($phpInput);",
    ];
    ctx.github.setSnapshot(
      makeFileSnapshot([{ path: "app/handler.php", lines: patchReintroduce }], HEAD_D),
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
    if (commentAfterReintroduce === undefined) throw new Error("expected comment after reintroduce");
    expect(commentAfterReintroduce.id).toBe(commentA.id);
    expect(commentAfterReintroduce.body).toContain("sin hallazgos");
    expect(commentAfterReintroduce.body).not.toContain("php-dynamic-code-execution");
    expect(commentAfterReintroduce.body).not.toContain("app/handler.php");
    expect(ctx.github.commentCalls).toHaveLength(4);
    expect(ctx.github.commentCalls.slice(1).map((call) => call.existingCommentId)).toEqual([
      commentA.id,
      commentA.id,
      commentA.id,
    ]);
    expect(ctx.github.commentCalls.every((call) => call.marker === REVIEW_COMMENT_MARKER)).toBe(
      true,
    );

    const findingsAfterReintroduce = await selectFindings(ctx.db.client);
    expect(findingsAfterReintroduce).toHaveLength(1);
    const evalAfterReintroduce = findingsAfterReintroduce[0];
    if (evalAfterReintroduce === undefined) throw new Error("expected terminal finding");
    expect(evalAfterReintroduce).toMatchObject({
      id: findingId,
      line: 4,
      status: "resolved",
      first_seen_head_sha: HEAD_A,
      last_seen_head_sha: HEAD_B,
    });
    expect(evalAfterReintroduce.resolved_at?.getTime()).toBe(resolvedAt?.getTime());

    const checksAfterReintroduce = ctx.github.checksFor(REF);
    expect(checksAfterReintroduce).toHaveLength(4);
    expect(new Set(checksAfterReintroduce.map((check) => check.id)).size).toBe(4);
    expect(new Set(checksAfterReintroduce.map((check) => check.headSha)).size).toBe(4);
    const checkD = checksAfterReintroduce.find((check) => check.headSha === HEAD_D);
    if (checkD === undefined) throw new Error("expected check D");
    expect(checkD).toMatchObject({ status: "completed", conclusion: "success" });
    expect(checkA).toMatchObject(checkASnapshot);
    expect(checkMove).toMatchObject(checkMoveSnapshot);
    expect(checkC).toMatchObject(checkCSnapshot);

    const runs = await selectReviewRuns(ctx.db.client);
    expect(runs).toHaveLength(4);
    expect(runs.map((run) => run.head_sha).sort()).toEqual(
      [HEAD_A, HEAD_B, HEAD_C, HEAD_D].sort(),
    );
    expect(runs.find((run) => run.head_sha === HEAD_A)).toMatchObject({
      outcome: "findings",
      check_run_id: checkA.id,
    });
    expect(runs.find((run) => run.head_sha === HEAD_B)).toMatchObject({
      outcome: "findings",
      check_run_id: checkMove.id,
    });
    expect(runs.find((run) => run.head_sha === HEAD_C)).toMatchObject({
      outcome: "no_findings",
      check_run_id: checkC.id,
    });
    expect(runs.find((run) => run.head_sha === HEAD_D)).toMatchObject({
      outcome: "no_findings",
      check_run_id: checkD.id,
    });
    expect((await selectPullRequestStates(ctx.db.client))[0]).toMatchObject({
      comment_id: commentA.id,
      comment_url: commentA.url,
      latest_reviewed_head_sha: HEAD_D,
    });

    const forbidden = [
      ...rawSentinels,
      "<?php",
      "@@",
      "php:eval:call",
    ];
    const dbDump = await readDatabaseDump(ctx);
    const logDump = capturedLogsDump(ctx);
    const analyticsDump = analyticsRecorderDump(ctx);
    expect(ctx.logEvents.length).toBeGreaterThan(0);
    expect(ctx.analyticsRecorder.events).toHaveLength(0);
    expect(ctx.analyticsRecorder.violations).toHaveLength(0);

    expectNoLeaks("initial review comment", firstCommentBody, forbidden);
    expectNoLeaks("moved review comment", commentAfterMove.body, forbidden);
    expectNoLeaks("corrected review comment", commentAfterCorrection.body, forbidden);
    expectNoLeaks("reintroduced review comment", commentAfterReintroduce.body, forbidden);
    expectNoLeaks("database dump", dbDump, forbidden);
    expectNoLeaks("captured logs", logDump, forbidden);
    expectNoLeaks("analytics recorder", analyticsDump, forbidden);
  });
});
