#!/usr/bin/env node
import path from 'node:path';
import {
  CHECK_NAME,
  REPO_ROOT,
  REVIEW_COMMENT_MARKER,
  fetchWithTimeout,
  ghApi,
  parseCliArgs,
  resolveBaseUrl,
  resolveRepo,
  sleep,
  writeJsonFile,
  writeTextFile,
} from './lib.mjs';

const args = parseCliArgs(process.argv.slice(2));
const baseUrl = resolveBaseUrl(args);
const repo = resolveRepo(args);
const evidenceDir = path.resolve(
  REPO_ROOT,
  typeof args['evidence-dir'] === 'string'
    ? args['evidence-dir']
    : 'verification/evidence/slice-1-esqueleto',
);
const timeoutMs = Number(args['timeout-ms'] ?? 120000);
const runId =
  typeof args['run-id'] === 'string'
    ? args['run-id']
    : `${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${Math.random().toString(16).slice(2, 6)}`;

const UNSAFE_SOURCE = `export function renderVerifyMessage(el: HTMLElement, message: string): void {
  el.innerHTML = message;
}
`;
const SAFE_SOURCE = `export function renderVerifyMessage(el: HTMLElement, message: string): void {
  el.textContent = message;
}
`;
const SAFE_FOLLOWUP_SOURCE = `export function renderVerifyMessage(el: HTMLElement, message: string): void {
  // Safe rendering: resolved findings stay terminal.
  el.textContent = message;
}
`;
const CLEAN_SOURCE = `export function renderVerifyClean(name: string): string {
  return \`Hello, \${name}\`;
}
`;

const findingsBranch = `verify/slice1-${runId}-findings`;
const cleanBranch = `verify/slice1-${runId}-clean`;

const result = {
  ok: false,
  runId,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  target: { baseUrl, repo },
  assertions: [],
  evidence: {
    health: null,
    webhook: null,
    findingsPr: null,
    cleanPr: null,
  },
  cleanup: {
    closedPrs: [],
    deletedBranches: [],
    errors: [],
  },
  error: null,
};

const state = {
  branches: [],
  prs: [],
};

function assert(name, condition, actual) {
  const ok = Boolean(condition);
  result.assertions.push({ name, ok, actual });
  if (!ok) {
    throw new Error(`Assertion failed: ${name}`);
  }
}

function recordOnly(name, condition, actual) {
  const ok = Boolean(condition);
  result.assertions.push({ name, ok, actual });
  return ok;
}

function repoPath(suffix) {
  return `repos/${repo}${suffix}`;
}

function safeComment(comment) {
  return {
    id: comment.id,
    url: comment.html_url,
    login: comment.user?.login ?? null,
    created_at: comment.created_at ?? null,
    updated_at: comment.updated_at ?? null,
    body: comment.body ?? '',
  };
}

function safeCheckRun(check) {
  return {
    id: check.id,
    name: check.name,
    status: check.status,
    conclusion: check.conclusion ?? null,
    details_url: check.details_url ?? null,
    external_id: check.external_id ?? null,
    app: check.app?.slug ?? null,
    output: {
      title: check.output?.title ?? null,
      summary: check.output?.summary ?? null,
      text: check.output?.text ?? null,
      annotations_count: check.output?.annotations_count ?? 0,
    },
  };
}

function getKobudoComments(prNumber) {
  const comments = ghApi(repoPath(`/issues/${prNumber}/comments?per_page=100`));
  if (!Array.isArray(comments)) return [];
  return comments
    .filter((comment) => typeof comment.body === 'string' && comment.body.includes(REVIEW_COMMENT_MARKER))
    .map(safeComment);
}

function getKobudoChecks(headSha) {
  const response = ghApi(repoPath(`/commits/${headSha}/check-runs`));
  const runs = Array.isArray(response?.check_runs) ? response.check_runs : [];
  return runs
    .filter((check) => check.name === CHECK_NAME)
    .map(safeCheckRun);
}

async function waitForPrHead(prNumber, expectedSha) {
  for (let attempt = 0; attempt < Math.ceil(timeoutMs / 1500); attempt += 1) {
    const pr = ghApi(repoPath(`/pulls/${prNumber}`));
    if (pr?.head?.sha === expectedSha) return pr;
    await sleep(1500);
  }
  throw new Error(`Timed out waiting for PR #${prNumber} head to become ${expectedSha}`);
}

async function waitForReview(prNumber, headSha, predicate, label) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const comments = getKobudoComments(prNumber);
    const checks = getKobudoChecks(headSha);
    last = {
      comments,
      checks,
      completedCheck: checks.find((check) => check.status === 'completed') ?? null,
    };
    if (predicate(last)) return last;
    await sleep(2500);
  }
  throw new Error(`Timed out waiting for ${label}. Last snapshot: ${JSON.stringify(last)}`);
}

async function createBranch(branch, sha) {
  ghApi(repoPath('/git/refs'), {
    method: 'POST',
    body: { ref: `refs/heads/${branch}`, sha },
  });
  state.branches.push(branch);
}

async function putFile({ branch, filePath, content, message, sha }) {
  const body = {
    message,
    content: Buffer.from(content, 'utf8').toString('base64'),
    branch,
  };
  if (sha) body.sha = sha;
  const response = ghApi(repoPath(`/contents/${filePath}`), {
    method: 'PUT',
    body,
  });
  return {
    commitSha: response.commit.sha,
    commitUrl: response.commit.html_url,
    contentSha: response.content.sha,
  };
}

async function openPr({ title, head, body }) {
  const response = ghApi(repoPath('/pulls'), {
    method: 'POST',
    body: { title, head, base: 'main', body },
  });
  state.prs.push(response.number);
  return {
    number: response.number,
    url: response.html_url,
    headSha: response.head?.sha ?? null,
  };
}

function cleanupPr(prNumber) {
  try {
    ghApi(repoPath(`/pulls/${prNumber}`), { method: 'PATCH', body: { state: 'closed' } });
    result.cleanup.closedPrs.push(prNumber);
  } catch (error) {
    result.cleanup.errors.push(`close PR #${prNumber}: ${error.message}`);
  }
}

function cleanupBranch(branch) {
  try {
    ghApi(repoPath(`/git/refs/heads/${branch}`), { method: 'DELETE' });
    result.cleanup.deletedBranches.push(branch);
  } catch (error) {
    result.cleanup.errors.push(`delete branch ${branch}: ${error.message}`);
  }
}

function buildSummary() {
  const lines = [];
  lines.push('# Verification evidence — Slice 1 esqueleto');
  lines.push('');
  lines.push(`- Result: ${result.ok ? 'PASS' : 'FAIL'}`);
  lines.push(`- Run ID: ${result.runId}`);
  lines.push(`- Target: ${baseUrl}`);
  lines.push(`- Repo: ${repo}`);
  lines.push(`- Started: ${result.startedAt}`);
  lines.push(`- Finished: ${result.finishedAt}`);
  if (result.error) lines.push(`- Error: ${result.error}`);
  lines.push('');

  lines.push('## Assertions');
  lines.push('');
  for (const assertion of result.assertions) {
    lines.push(`- [${assertion.ok ? 'x' : ' '}] ${assertion.name}`);
    if (!assertion.ok) {
      lines.push(`  - actual: ${JSON.stringify(assertion.actual)}`);
    }
  }
  lines.push('');

  lines.push('## Health and webhook');
  lines.push('');
  lines.push(`- Health: \`${JSON.stringify(result.evidence.health)}\``);
  lines.push(`- Missing signature: \`${JSON.stringify(result.evidence.webhook?.missingSignature)}\``);
  lines.push(`- Invalid signature: \`${JSON.stringify(result.evidence.webhook?.invalidSignature)}\``);
  lines.push('');

  const findings = result.evidence.findingsPr;
  if (findings) {
    lines.push('## Findings PR');
    lines.push('');
    lines.push(`- PR: #${findings.number} ${findings.url}`);
    lines.push(`- Branch: \`${findings.branch}\``);
    lines.push(`- Initial head: \`${findings.initial.headSha}\``);
    lines.push(`  - Comment: ${findings.initial.comment.url} (id ${findings.initial.comment.id}, count ${findings.initial.commentCount})`);
    lines.push(`  - Check: id ${findings.initial.check.id}, status ${findings.initial.check.status}, conclusion ${findings.initial.check.conclusion}`);
    if (findings.correction) {
      lines.push(`- Correction head: \`${findings.correction.headSha}\``);
      lines.push(`  - Comment: ${findings.correction.comment.url} (id ${findings.correction.comment.id}, count ${findings.correction.commentCount})`);
      lines.push(`  - Check: id ${findings.correction.check.id}, status ${findings.correction.check.status}, conclusion ${findings.correction.check.conclusion}`);
    }
    if (findings.followup) {
      lines.push(`- Follow-up head: \`${findings.followup.headSha}\``);
      lines.push(`  - Comment: ${findings.followup.comment.url} (id ${findings.followup.comment.id}, count ${findings.followup.commentCount})`);
      lines.push(`  - Check: id ${findings.followup.check.id}, status ${findings.followup.check.status}, conclusion ${findings.followup.check.conclusion}`);
    }
    lines.push('');
  }

  const clean = result.evidence.cleanPr;
  if (clean) {
    lines.push('## Clean PR');
    lines.push('');
    lines.push(`- PR: #${clean.number} ${clean.url}`);
    lines.push(`- Branch: \`${clean.branch}\``);
    lines.push(`- Head: \`${clean.headSha}\``);
    lines.push(`  - Comment: ${clean.comment.url} (id ${clean.comment.id}, count ${clean.commentCount})`);
    lines.push(`  - Check: id ${clean.check.id}, status ${clean.check.status}, conclusion ${clean.check.conclusion}`);
    lines.push('');
  }

  lines.push('## Cleanup');
  lines.push('');
  lines.push(`- Closed PRs: ${result.cleanup.closedPrs.length ? result.cleanup.closedPrs.map((n) => `#${n}`).join(', ') : 'none'}`);
  lines.push(`- Deleted branches: ${result.cleanup.deletedBranches.length ? result.cleanup.deletedBranches.map((b) => `\`${b}\``).join(', ') : 'none'}`);
  lines.push(`- Errors: ${result.cleanup.errors.length ? result.cleanup.errors.join('; ') : 'none'}`);
  lines.push('');
  return `${lines.join('\n')}\n`;
}

try {
  const health = await fetchWithTimeout(`${baseUrl}/api/health`);
  result.evidence.health = {
    status: health.response.status,
    body: health.json,
    cache_control: health.response.headers.get('cache-control'),
  };
  assert(
    'health_200_expected_body',
    health.response.status === 200 &&
      health.json?.ok === true &&
      health.json?.service === 'kobudo-web',
    result.evidence.health,
  );

  const missingSignature = await fetchWithTimeout(`${baseUrl}/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  const missingSignatureBody = {
    status: missingSignature.response.status,
    body: missingSignature.json,
  };
  const invalidSignature = await fetchWithTimeout(`${baseUrl}/webhook`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': 'ping',
      'x-hub-signature-256': 'sha256=deadbeef',
    },
    body: '{}',
  });
  const invalidSignatureBody = {
    status: invalidSignature.response.status,
    body: invalidSignature.json,
  };
  result.evidence.webhook = {
    missingSignature: missingSignatureBody,
    invalidSignature: invalidSignatureBody,
  };
  assert(
    'webhook_missing_signature_401',
    missingSignatureBody.status === 401 &&
      missingSignatureBody.body?.error === 'invalid_signature',
    missingSignatureBody,
  );
  assert(
    'webhook_invalid_signature_401',
    invalidSignatureBody.status === 401 &&
      invalidSignatureBody.body?.error === 'invalid_signature',
    invalidSignatureBody,
  );

  const mainRef = ghApi(repoPath('/git/ref/heads/main'));
  const mainSha = mainRef?.object?.sha;
  assert('main_branch_present', typeof mainSha === 'string' && mainSha.length > 0, { mainSha });

  await createBranch(findingsBranch, mainSha);
  const seeded = await putFile({
    branch: findingsBranch,
    filePath: 'src/verify-html-sink.ts',
    content: UNSAFE_SOURCE,
    message: `test(verify): seed unsafe HTML fixture ${runId}`,
  });
  const findingsPr = await openPr({
    title: `verify: slice 1 findings ${runId}`,
    head: findingsBranch,
    body:
      'Disposable Slice 1 verification PR created by .claude/skills/verify. ' +
      'It is closed and its branch deleted after evidence capture.',
  });
  assert('findings_pr_head_matches_seed', findingsPr.headSha === seeded.commitSha, {
    prHead: findingsPr.headSha,
    seededCommit: seeded.commitSha,
  });

  const initial = await waitForReview(
    findingsPr.number,
    seeded.commitSha,
    (snap) =>
      snap.comments.length > 0 &&
      snap.checks.some((check) => check.status === 'completed' && check.conclusion),
    `initial review of PR #${findingsPr.number}`,
  );
  assert('findings_comment_single', initial.comments.length === 1, {
    count: initial.comments.length,
    ids: initial.comments.map((comment) => comment.id),
  });
  const initialComment = initial.comments[0];
  assert('findings_comment_reports_one_finding', initialComment.body.includes('Hallazgos activos: 1.'), initialComment.body);
  assert('findings_comment_rule_id', initialComment.body.includes('js-unsafe-html-sink'), initialComment.body);
  assert('findings_comment_location', initialComment.body.includes('src/verify-html-sink.ts:2'), initialComment.body);
  assert(
    'findings_comment_explanation_and_impact',
    initialComment.body.includes('**Explicación:**') && initialComment.body.includes('**Impacto:**'),
    initialComment.body,
  );
  assert(
    'findings_comment_no_raw_code',
    !initialComment.body.includes('el.innerHTML = message') && !initialComment.body.includes('```'),
    initialComment.body,
  );
  assert('findings_check_single', initial.checks.length === 1, initial.checks);
  const initialCheck = initial.checks[0];
  assert(
    'findings_check_neutral_completed',
    initialCheck.status === 'completed' && initialCheck.conclusion === 'neutral',
    initialCheck,
  );
  assert('findings_check_details_url_is_comment', initialCheck.details_url === initialComment.url, {
    detailsUrl: initialCheck.details_url,
    commentUrl: initialComment.url,
  });
  assert(
    'findings_check_no_structured_output',
    !initialCheck.output.text && initialCheck.output.annotations_count === 0,
    initialCheck.output,
  );

  result.evidence.findingsPr = {
    number: findingsPr.number,
    url: findingsPr.url,
    branch: findingsBranch,
    mainSha,
    initial: {
      headSha: seeded.commitSha,
      commitUrl: seeded.commitUrl,
      comment: initialComment,
      check: initialCheck,
      commentCount: initial.comments.length,
      checks: initial.checks,
    },
    correction: null,
    followup: null,
  };

  const correctedFile = await putFile({
    branch: findingsBranch,
    filePath: 'src/verify-html-sink.ts',
    content: SAFE_SOURCE,
    message: `fix(verify): use textContent ${runId}`,
    sha: seeded.contentSha,
  });
  await waitForPrHead(findingsPr.number, correctedFile.commitSha);
  const corrected = await waitForReview(
    findingsPr.number,
    correctedFile.commitSha,
    (snap) =>
      snap.comments.length === 1 &&
      snap.comments[0].id === initialComment.id &&
      snap.comments[0].body.includes('sin hallazgos') &&
      snap.checks.some((check) => check.status === 'completed' && check.conclusion === 'success'),
    `corrective push review of PR #${findingsPr.number}`,
  );
  assert('correction_same_comment_id', corrected.comments[0].id === initialComment.id, {
    before: initialComment.id,
    after: corrected.comments[0].id,
  });
  assert('correction_comment_single', corrected.comments.length === 1, corrected.comments);
  assert('correction_comment_no_findings', corrected.comments[0].body.includes('sin hallazgos') && !corrected.comments[0].body.includes('Hallazgos activos:'), corrected.comments[0].body);
  const correctedCheck = corrected.checks.find(
    (check) => check.status === 'completed' && check.conclusion === 'success',
  );
  assert('correction_check_success', Boolean(correctedCheck), corrected.checks);
  assert('correction_check_details_url_is_same_comment', correctedCheck.details_url === initialComment.url, {
    detailsUrl: correctedCheck.details_url,
    commentUrl: initialComment.url,
  });
  assert('correction_check_new_head', correctedCheck.external_id?.endsWith(correctedFile.commitSha) === true, correctedCheck.external_id);
  const oldHeadChecks = getKobudoChecks(seeded.commitSha);
  assert(
    'old_head_check_preserved',
    oldHeadChecks.some((check) => check.id === initialCheck.id && check.conclusion === 'neutral'),
    oldHeadChecks,
  );

  result.evidence.findingsPr.correction = {
    headSha: correctedFile.commitSha,
    commitUrl: correctedFile.commitUrl,
    comment: corrected.comments[0],
    check: correctedCheck,
    commentCount: corrected.comments.length,
    checks: corrected.checks,
  };

  const followupFile = await putFile({
    branch: findingsBranch,
    filePath: 'src/verify-html-sink.ts',
    content: SAFE_FOLLOWUP_SOURCE,
    message: `chore(verify): confirm resolved finding stays terminal ${runId}`,
    sha: correctedFile.contentSha,
  });
  await waitForPrHead(findingsPr.number, followupFile.commitSha);
  const followup = await waitForReview(
    findingsPr.number,
    followupFile.commitSha,
    (snap) =>
      snap.comments.length === 1 &&
      snap.comments[0].id === initialComment.id &&
      snap.comments[0].body.includes('sin hallazgos') &&
      snap.checks.some((check) => check.status === 'completed' && check.conclusion === 'success'),
    `follow-up push review of PR #${findingsPr.number}`,
  );
  assert('followup_same_comment_id', followup.comments[0].id === initialComment.id, {
    before: initialComment.id,
    after: followup.comments[0].id,
  });
  assert('followup_comment_single', followup.comments.length === 1, followup.comments);
  assert('followup_no_reopened_finding', followup.comments[0].body.includes('sin hallazgos') && !followup.comments[0].body.includes('Hallazgos activos:'), followup.comments[0].body);
  const followupCheck = followup.checks.find(
    (check) => check.status === 'completed' && check.conclusion === 'success',
  );
  assert('followup_check_success_new_head', Boolean(followupCheck) && followupCheck.id !== correctedCheck.id, {
    followupCheck,
    correctedCheckId: correctedCheck.id,
  });
  const preservedAfterFollowup = [
    ...getKobudoChecks(seeded.commitSha),
    ...getKobudoChecks(correctedFile.commitSha),
  ];
  assert(
    'prior_head_checks_preserved',
    preservedAfterFollowup.some((check) => check.id === initialCheck.id && check.conclusion === 'neutral') &&
      preservedAfterFollowup.some((check) => check.id === correctedCheck.id && check.conclusion === 'success'),
    preservedAfterFollowup,
  );

  result.evidence.findingsPr.followup = {
    headSha: followupFile.commitSha,
    commitUrl: followupFile.commitUrl,
    comment: followup.comments[0],
    check: followupCheck,
    commentCount: followup.comments.length,
    checks: followup.checks,
  };

  await createBranch(cleanBranch, mainSha);
  const cleanFile = await putFile({
    branch: cleanBranch,
    filePath: 'src/verify-clean.ts',
    content: CLEAN_SOURCE,
    message: `test(verify): clean fixture ${runId}`,
  });
  const cleanPr = await openPr({
    title: `verify: slice 1 clean ${runId}`,
    head: cleanBranch,
    body:
      'Disposable clean Slice 1 verification PR created by .claude/skills/verify. ' +
      'It is closed and its branch deleted after evidence capture.',
  });
  assert('clean_pr_head_matches_seed', cleanPr.headSha === cleanFile.commitSha, {
    prHead: cleanPr.headSha,
    seededCommit: cleanFile.commitSha,
  });
  const clean = await waitForReview(
    cleanPr.number,
    cleanFile.commitSha,
    (snap) =>
      snap.comments.length > 0 &&
      snap.checks.some((check) => check.status === 'completed' && check.conclusion),
    `clean review of PR #${cleanPr.number}`,
  );
  assert('clean_comment_single', clean.comments.length === 1, clean.comments);
  const cleanComment = clean.comments[0];
  assert('clean_comment_no_findings', cleanComment.body.includes('sin hallazgos') && !cleanComment.body.includes('Hallazgos activos:'), cleanComment.body);
  assert('clean_check_single', clean.checks.length === 1, clean.checks);
  const cleanCheck = clean.checks[0];
  assert(
    'clean_check_success_completed',
    cleanCheck.status === 'completed' && cleanCheck.conclusion === 'success',
    cleanCheck,
  );
  assert('clean_check_details_url_is_comment', cleanCheck.details_url === cleanComment.url, {
    detailsUrl: cleanCheck.details_url,
    commentUrl: cleanComment.url,
  });
  assert(
    'clean_check_no_structured_output',
    !cleanCheck.output.text && cleanCheck.output.annotations_count === 0,
    cleanCheck.output,
  );

  result.evidence.cleanPr = {
    number: cleanPr.number,
    url: cleanPr.url,
    branch: cleanBranch,
    headSha: cleanFile.commitSha,
    commitUrl: cleanFile.commitUrl,
    comment: cleanComment,
    check: cleanCheck,
    commentCount: clean.comments.length,
    checks: clean.checks,
  };
} catch (error) {
  result.error = error.message;
} finally {
  for (const prNumber of [...state.prs].reverse()) {
    cleanupPr(prNumber);
  }
  for (const branch of [...state.branches].reverse()) {
    cleanupBranch(branch);
  }
  result.finishedAt = new Date().toISOString();
  result.ok =
    result.error === null &&
    result.assertions.every((assertion) => assertion.ok) &&
    result.cleanup.errors.length === 0;

  writeJsonFile(path.join(evidenceDir, 'result.json'), result);
  writeTextFile(path.join(evidenceDir, 'summary.md'), buildSummary());
}

process.stdout.write(
  `${JSON.stringify(
    {
      ok: result.ok,
      runId: result.runId,
      assertions: result.assertions.length,
      failedAssertions: result.assertions.filter((assertion) => !assertion.ok).map((assertion) => assertion.name),
      findingsPr: result.evidence.findingsPr
        ? {
            number: result.evidence.findingsPr.number,
            url: result.evidence.findingsPr.url,
            commentId: result.evidence.findingsPr.initial.comment.id,
            commentUrl: result.evidence.findingsPr.initial.comment.url,
            initialCheckId: result.evidence.findingsPr.initial.check.id,
            correctionCheckId: result.evidence.findingsPr.correction?.check?.id ?? null,
            followupCheckId: result.evidence.findingsPr.followup?.check?.id ?? null,
          }
        : null,
      cleanPr: result.evidence.cleanPr
        ? {
            number: result.evidence.cleanPr.number,
            url: result.evidence.cleanPr.url,
            commentId: result.evidence.cleanPr.comment.id,
            commentUrl: result.evidence.cleanPr.comment.url,
            checkId: result.evidence.cleanPr.check.id,
          }
        : null,
      cleanup: result.cleanup,
      error: result.error,
      evidenceDir,
    },
    null,
    2,
  )}\n`,
);
process.exit(result.ok ? 0 : 1);
