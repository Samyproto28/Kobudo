#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CHECK_NAME,
  PROTECTED_FIXTURE_PR_NUMBERS,
  REPO_ROOT,
  REVIEW_COMMENT_MARKER,
  assertCleanupBranchAllowed,
  assertCleanupPrAllowed,
  assertDisposableVerifyBranch,
  fetchWithTimeout,
  ghApi,
  parseCliArgs,
  resolveBaseUrl,
  resolveExtensionEvidenceContext,
  resolveRepo,
  sleep,
  writeJsonFile,
  writeTextFile,
} from './lib.mjs';
import {
  LEGACY_FIXTURES,
  PERSISTENT_FIXTURES,
  RECHECK_VERTICALS,
} from './fixtures.mjs';

const args = parseCliArgs(process.argv.slice(2));
let evidenceContext;
try {
  evidenceContext = resolveExtensionEvidenceContext(args);
} catch (error) {
  process.stderr.write(`verify-staging: ${error.message}\n`);
  process.exit(1);
}
const baseUrl = resolveBaseUrl(args);
const repo = resolveRepo(args);
const evidenceDir = evidenceContext.evidenceDir;
const runId = evidenceContext.runId;
const timeoutMs = Number(args['timeout-ms'] ?? 120000);
if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
  process.stderr.write('verify-staging: --timeout-ms must be a positive number\n');
  process.exit(1);
}
const fixtureManifestPath = path.join(evidenceDir, 'fixture-prs.json');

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
  evidenceDir: path.relative(REPO_ROOT, evidenceDir),
  assertions: [],
  evidence: {
    health: null,
    webhook: null,
    findingsPr: null,
    cleanPr: null,
    persistentFixtures: [],
    legacyFixtures: [],
    extensionRechecks: [],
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
const protectedPrNumbers = new Set(PROTECTED_FIXTURE_PR_NUMBERS);

function snake(value) {
  return String(value).replace(/[^A-Za-z0-9]+/g, '_');
}

function assert(name, condition, actual) {
  const ok = Boolean(condition);
  result.assertions.push({ name, ok, actual });
  if (!ok) {
    throw new Error(`Assertion failed: ${name}`);
  }
}

function repoPath(suffix) {
  return `repos/${repo}${suffix}`;
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function safeComment(comment) {
  const body = typeof comment?.body === 'string' ? comment.body : '';
  return {
    id: comment?.id ?? null,
    url: comment?.html_url ?? null,
    login: comment?.user?.login ?? null,
    created_at: comment?.created_at ?? null,
    updated_at: comment?.updated_at ?? null,
    body_sha256: sha256Hex(body),
    body_bytes: Buffer.byteLength(body, 'utf8'),
    marker_present: body.includes(REVIEW_COMMENT_MARKER),
    active_findings_announced: body.includes('Hallazgos activos:'),
    no_findings_notice: body.includes('sin hallazgos'),
    has_code_fence: body.includes('```'),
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
      has_text: Boolean(check.output?.text),
      annotations_count: check.output?.annotations_count ?? 0,
    },
  };
}

function checkNoStructuredOutput(check) {
  return Boolean(check) && !check.output.has_text && check.output.annotations_count === 0;
}

function checkOutputSummary(check) {
  if (!check) return null;
  return {
    title: check.output.title,
    summary: check.output.summary,
    has_text: check.output.has_text,
    annotations_count: check.output.annotations_count,
  };
}

function getRawKobudoComments(prNumber) {
  const comments = ghApi(repoPath(`/issues/${prNumber}/comments?per_page=100`));
  if (!Array.isArray(comments)) return [];
  return comments.filter(
    (comment) =>
      typeof comment.body === 'string' && comment.body.includes(REVIEW_COMMENT_MARKER),
  );
}

function getKobudoChecks(headSha) {
  const response = ghApi(repoPath(`/commits/${headSha}/check-runs`));
  const runs = Array.isArray(response?.check_runs) ? response.check_runs : [];
  return runs.filter((check) => check.name === CHECK_NAME).map(safeCheckRun);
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
  let lastSafe = null;
  while (Date.now() < deadline) {
    const rawComments = getRawKobudoComments(prNumber);
    const comments = rawComments.map(safeComment);
    const checks = getKobudoChecks(headSha);
    const snapshot = {
      rawComments,
      comments,
      checks,
      completedCheck: checks.find((check) => check.status === 'completed') ?? null,
    };
    if (predicate(snapshot)) return snapshot;
    lastSafe = {
      commentCount: rawComments.length,
      commentIds: rawComments.map((comment) => comment.id),
      checks: checks.map((check) => ({
        id: check.id,
        status: check.status,
        conclusion: check.conclusion,
      })),
    };
    await sleep(2500);
  }
  throw new Error(`Timed out waiting for ${label}. Last snapshot: ${JSON.stringify(lastSafe)}`);
}

function commentMentionsRule(body, ruleId) {
  return body.includes(`- **Regla:** \`${ruleId}\``);
}

function commentMentionsLocation(body, filePath) {
  return body.includes(`- **Ubicación:** \`${filePath}:`);
}

function assertCommentHasNoForbidden(prefix, rawComment, comment, definition) {
  const fragments = definition.forbiddenFragments ?? [];
  const leaked = fragments.filter((fragment) => rawComment.body.includes(fragment));
  const hasCodeFence = rawComment.body.includes('```');
  assert(`${prefix}_comment_no_raw_values`, leaked.length === 0 && !hasCodeFence, {
    commentId: comment?.id ?? null,
    forbiddenChecked: fragments.length,
    leakedCount: leaked.length,
    hasCodeFence,
  });
}

function assertNoFindingsComment(prefix, rawComment, comment) {
  const noFindings = rawComment.body.includes('sin hallazgos');
  const activeAnnounced = rawComment.body.includes('Hallazgos activos:');
  const ruleLines = rawComment.body.includes('**Regla:**');
  assert(`${prefix}_comment_no_findings`, noFindings && !activeAnnounced && !ruleLines, {
    commentId: comment?.id ?? null,
    hasNoFindingsNotice: noFindings,
    activeFindingsAnnounced: activeAnnounced,
    hasRuleLines: ruleLines,
  });
}

async function createBranch(branch, sha) {
  assertDisposableVerifyBranch(branch);
  ghApi(repoPath('/git/refs'), {
    method: 'POST',
    body: { ref: `refs/heads/${branch}`, sha },
  });
  state.branches.push(branch);
}

async function putFile({ branch, filePath, content, message, sha }) {
  assertDisposableVerifyBranch(branch);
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
  assertDisposableVerifyBranch(head);
  const response = ghApi(repoPath('/pulls'), {
    method: 'POST',
    body: { title, head, base: 'main', body },
  });
  if (PROTECTED_FIXTURE_PR_NUMBERS.includes(response.number)) {
    throw new Error(`Refusing to treat protected fixture PR #${response.number} as disposable`);
  }
  state.prs.push(response.number);
  return {
    number: response.number,
    url: response.html_url,
    headSha: response.head?.sha ?? null,
  };
}

function cleanupPr(prNumber) {
  try {
    assertCleanupPrAllowed(prNumber, {
      protectedPrNumbers: [...protectedPrNumbers],
      allowedPrNumbers: state.prs,
    });
    ghApi(repoPath(`/pulls/${prNumber}`), { method: 'PATCH', body: { state: 'closed' } });
    result.cleanup.closedPrs.push(prNumber);
  } catch (error) {
    result.cleanup.errors.push(`close PR #${prNumber}: ${error.message}`);
  }
}

function cleanupBranch(branch) {
  try {
    assertCleanupBranchAllowed(branch, { allowedBranches: state.branches });
    ghApi(repoPath(`/git/refs/heads/${branch}`), { method: 'DELETE' });
    result.cleanup.deletedBranches.push(branch);
  } catch (error) {
    result.cleanup.errors.push(`delete branch ${branch}: ${error.message}`);
  }
}

function loadFixtureManifest() {
  if (!fs.existsSync(fixtureManifestPath)) {
    throw new Error(
      `Missing fixture manifest at ${path.relative(REPO_ROOT, fixtureManifestPath)}. Run seed-fixtures.mjs with the same --run-id first.`,
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(fixtureManifestPath, 'utf8'));
  } catch {
    throw new Error('fixture-prs.json is not valid JSON');
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.fixtures) ||
    !Array.isArray(parsed.legacy)
  ) {
    throw new Error('fixture-prs.json has an unexpected shape');
  }
  if (parsed.runId !== runId) {
    throw new Error('fixture-prs.json runId does not match --run-id');
  }
  if (parsed.repo !== repo) {
    throw new Error('fixture-prs.json repo does not match the target repo');
  }
  for (const entry of [...parsed.fixtures, ...parsed.legacy]) {
    if (Number.isInteger(entry?.number)) protectedPrNumbers.add(entry.number);
  }
  for (const definition of PERSISTENT_FIXTURES) {
    const entry = parsed.fixtures.find((item) => item?.key === definition.key);
    if (!entry) {
      throw new Error(`fixture-prs.json is missing persistent fixture ${definition.key}`);
    }
    if (entry.headBranch !== definition.branch) {
      throw new Error(`fixture-prs.json fixture ${definition.key} branch mismatch`);
    }
    if (
      JSON.stringify(entry.expectedRuleIds) !== JSON.stringify(definition.expectedRuleIds)
    ) {
      throw new Error(`fixture-prs.json fixture ${definition.key} expectedRuleIds mismatch`);
    }
    if (!Number.isInteger(entry.number)) {
      throw new Error(`fixture-prs.json fixture ${definition.key} has an invalid PR number`);
    }
  }
  for (const definition of LEGACY_FIXTURES) {
    const entry = parsed.legacy.find((item) => item?.number === definition.number);
    if (!entry) {
      throw new Error(`fixture-prs.json is missing legacy fixture #${definition.number}`);
    }
    if (entry.headBranch !== definition.branch) {
      throw new Error(`fixture-prs.json legacy fixture #${definition.number} branch mismatch`);
    }
  }
  return parsed;
}

async function assertPersistentFixture(definition, entry) {
  const prefix = `fixture_${snake(definition.key)}`;
  const pr = ghApi(repoPath(`/pulls/${entry.number}`));
  assert(`${prefix}_pr_open`, pr?.state === 'open', {
    number: entry.number,
    state: pr?.state ?? null,
  });
  assert(`${prefix}_branch_matches`, pr?.head?.ref === definition.branch, {
    expected: definition.branch,
    actual: pr?.head?.ref ?? null,
  });
  assert(`${prefix}_head_matches_record`, pr?.head?.sha === entry.headSha, {
    recorded: entry.headSha ?? null,
    actual: pr?.head?.sha ?? null,
  });
  const headSha = pr?.head?.sha;
  if (typeof headSha !== 'string' || headSha.length === 0) {
    throw new Error(`Persistent fixture PR #${entry.number} has no head SHA`);
  }
  const snapshot = await waitForReview(
    pr.number,
    headSha,
    (snap) =>
      snap.rawComments.length > 0 &&
      snap.checks.some((check) => check.status === 'completed' && Boolean(check.conclusion)),
    `${prefix} review`,
  );
  const rawComment = snapshot.rawComments[0] ?? { body: '' };
  const comment = snapshot.comments[0] ?? null;
  const check = snapshot.checks[0] ?? null;

  assert(`${prefix}_comment_single`, snapshot.rawComments.length === 1, {
    count: snapshot.rawComments.length,
    ids: snapshot.comments.map((item) => item.id),
  });
  const markerPresent = rawComment.body.includes(REVIEW_COMMENT_MARKER);
  assert(`${prefix}_comment_marker`, markerPresent, {
    commentId: comment?.id ?? null,
    markerPresent,
  });

  if (definition.kind === 'positive') {
    const activeAnnounced = /\bHallazgos activos:\s*[1-9]\d*\./.test(rawComment.body);
    assert(`${prefix}_comment_active_findings`, activeAnnounced, {
      commentId: comment?.id ?? null,
      activeFindingsAnnounced: activeAnnounced,
    });
    const presentRules = definition.expectedRuleIds.filter((ruleId) =>
      commentMentionsRule(rawComment.body, ruleId),
    );
    assert(
      `${prefix}_comment_rule_ids`,
      presentRules.length === definition.expectedRuleIds.length,
      { expected: definition.expectedRuleIds, present: presentRules },
    );
    const expectedFiles = definition.expectedFiles ?? [definition.filePath];
    const presentLocations = expectedFiles.filter((filePath) =>
      commentMentionsLocation(rawComment.body, filePath),
    );
    assert(`${prefix}_comment_locations`, presentLocations.length === expectedFiles.length, {
      expected: expectedFiles,
      present: presentLocations,
    });
    const hasExplanation = rawComment.body.includes('**Explicación:**');
    const hasImpact = rawComment.body.includes('**Impacto:**');
    assert(`${prefix}_comment_explanation_and_impact`, hasExplanation && hasImpact, {
      commentId: comment?.id ?? null,
      hasExplanation,
      hasImpact,
    });
    assertCommentHasNoForbidden(prefix, rawComment, comment, definition);
    assert(`${prefix}_check_single`, snapshot.checks.length === 1, {
      count: snapshot.checks.length,
      ids: snapshot.checks.map((item) => item.id),
    });
    assert(
      `${prefix}_check_neutral_completed`,
      check?.status === 'completed' && check?.conclusion === 'neutral',
      {
        checkId: check?.id ?? null,
        status: check?.status ?? null,
        conclusion: check?.conclusion ?? null,
      },
    );
    assert(
      `${prefix}_check_details_url_is_comment`,
      Boolean(check && comment) && check.details_url === comment.url,
      {
        detailsUrl: check?.details_url ?? null,
        commentUrl: comment?.url ?? null,
      },
    );
    assert(
      `${prefix}_check_no_structured_output`,
      checkNoStructuredOutput(check),
      checkOutputSummary(check),
    );
  } else {
    assertNoFindingsComment(prefix, rawComment, comment);
    assertCommentHasNoForbidden(prefix, rawComment, comment, definition);
    assert(`${prefix}_check_single`, snapshot.checks.length === 1, {
      count: snapshot.checks.length,
      ids: snapshot.checks.map((item) => item.id),
    });
    assert(
      `${prefix}_check_success_completed`,
      check?.status === 'completed' && check?.conclusion === 'success',
      {
        checkId: check?.id ?? null,
        status: check?.status ?? null,
        conclusion: check?.conclusion ?? null,
      },
    );
    assert(
      `${prefix}_check_details_url_is_comment`,
      Boolean(check && comment) && check.details_url === comment.url,
      {
        detailsUrl: check?.details_url ?? null,
        commentUrl: comment?.url ?? null,
      },
    );
    assert(
      `${prefix}_check_no_structured_output`,
      checkNoStructuredOutput(check),
      checkOutputSummary(check),
    );
  }

  result.evidence.persistentFixtures.push({
    key: definition.key,
    vertical: definition.vertical,
    kind: definition.kind,
    prNumber: pr.number,
    url: pr.html_url ?? entry.url ?? null,
    branch: definition.branch,
    headSha,
    expectedRuleIds: definition.expectedRuleIds,
    comment,
    check,
    commentCount: snapshot.rawComments.length,
    checks: snapshot.checks,
  });
}

async function assertLegacyFixture(definition, entry) {
  const prefix = `legacy_fixture_${definition.number}`;
  const pr = ghApi(repoPath(`/pulls/${definition.number}`));
  assert(`${prefix}_open`, pr?.state === 'open', {
    number: definition.number,
    state: pr?.state ?? null,
  });
  assert(`${prefix}_branch_matches`, pr?.head?.ref === definition.branch, {
    expected: definition.branch,
    actual: pr?.head?.ref ?? null,
  });
  assert(`${prefix}_head_matches_record`, pr?.head?.sha === entry.headSha, {
    recorded: entry.headSha ?? null,
    actual: pr?.head?.sha ?? null,
  });
  const headSha = pr?.head?.sha;

  let comment = null;
  let check = null;
  let checks = [];
  let rawCount = 0;

  if (definition.expect === 'resolved-success' || definition.expect === 'success') {
    const snapshot = await waitForReview(
      pr.number,
      headSha,
      (snap) =>
        snap.rawComments.length > 0 &&
        snap.checks.some((item) => item.status === 'completed' && Boolean(item.conclusion)),
      `${prefix} review`,
    );
    rawCount = snapshot.rawComments.length;
    const rawComment = snapshot.rawComments[0] ?? { body: '' };
    comment = snapshot.comments[0] ?? null;
    check = snapshot.checks[0] ?? null;
    checks = snapshot.checks;
    assert(`${prefix}_comment_single`, rawCount === 1, {
      count: rawCount,
      ids: snapshot.comments.map((item) => item.id),
    });
    const noFindings = rawComment.body.includes('sin hallazgos');
    const activeAnnounced = rawComment.body.includes('Hallazgos activos:');
    assert(`${prefix}_comment_no_findings`, noFindings && !activeAnnounced, {
      commentId: comment?.id ?? null,
      hasNoFindingsNotice: noFindings,
      activeFindingsAnnounced: activeAnnounced,
    });
    assert(`${prefix}_check_single`, snapshot.checks.length === 1, {
      count: snapshot.checks.length,
      ids: snapshot.checks.map((item) => item.id),
    });
    assert(
      `${prefix}_check_success_completed`,
      check?.status === 'completed' && check?.conclusion === 'success',
      {
        checkId: check?.id ?? null,
        status: check?.status ?? null,
        conclusion: check?.conclusion ?? null,
      },
    );
    assert(
      `${prefix}_check_details_url_is_comment`,
      Boolean(check && comment) && check.details_url === comment.url,
      { detailsUrl: check?.details_url ?? null, commentUrl: comment?.url ?? null },
    );
    assert(
      `${prefix}_check_no_structured_output`,
      checkNoStructuredOutput(check),
      checkOutputSummary(check),
    );
  } else {
    const rawComments = getRawKobudoComments(pr.number);
    rawCount = rawComments.length;
    checks = getKobudoChecks(headSha);
    comment = rawComments[0] ? safeComment(rawComments[0]) : null;
    check = checks[0] ?? null;
    result.assertions.push({
      name: `${prefix}_recorded_read_only`,
      ok: true,
      actual: { prNumber: pr.number, commentCount: rawCount, checkCount: checks.length },
    });
  }

  result.evidence.legacyFixtures.push({
    key: definition.key,
    prNumber: pr.number,
    url: pr.html_url ?? entry.url ?? null,
    branch: definition.branch,
    headSha,
    expectedRuleIds: definition.expectedRuleIds,
    comment,
    check,
    commentCount: rawCount,
    checks,
    recordedOnly: definition.expect === 'record-only',
  });
}

async function runFindingsFlow(mainSha) {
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
      snap.rawComments.length > 0 &&
      snap.checks.some((check) => check.status === 'completed' && Boolean(check.conclusion)),
    `initial review of PR #${findingsPr.number}`,
  );
  const initialRaw = initial.rawComments[0] ?? { body: '' };
  const initialComment = initial.comments[0] ?? null;
  assert('findings_comment_single', initial.rawComments.length === 1, {
    count: initial.rawComments.length,
    ids: initial.comments.map((comment) => comment.id),
  });
  const reportsOneFinding = initialRaw.body.includes('Hallazgos activos: 1.');
  assert('findings_comment_reports_one_finding', reportsOneFinding, {
    commentId: initialComment?.id ?? null,
    reportsOneFinding,
  });
  const hasRuleId = initialRaw.body.includes('js-unsafe-html-sink');
  assert('findings_comment_rule_id', hasRuleId, {
    commentId: initialComment?.id ?? null,
    hasRuleId,
  });
  const hasLocation = initialRaw.body.includes('src/verify-html-sink.ts:2');
  assert('findings_comment_location', hasLocation, {
    commentId: initialComment?.id ?? null,
    hasLocation,
  });
  const hasExplanation = initialRaw.body.includes('**Explicación:**');
  const hasImpact = initialRaw.body.includes('**Impacto:**');
  assert('findings_comment_explanation_and_impact', hasExplanation && hasImpact, {
    commentId: initialComment?.id ?? null,
    hasExplanation,
    hasImpact,
  });
  const hasRawSource = initialRaw.body.includes('el.innerHTML = message');
  const hasCodeFence = initialRaw.body.includes('```');
  assert('findings_comment_no_raw_code', !hasRawSource && !hasCodeFence, {
    commentId: initialComment?.id ?? null,
    hasRawSource,
    hasCodeFence,
  });
  assert('findings_check_single', initial.checks.length === 1, {
    count: initial.checks.length,
    ids: initial.checks.map((check) => check.id),
  });
  const initialCheck = initial.checks[0] ?? null;
  assert(
    'findings_check_neutral_completed',
    initialCheck?.status === 'completed' && initialCheck?.conclusion === 'neutral',
    {
      checkId: initialCheck?.id ?? null,
      status: initialCheck?.status ?? null,
      conclusion: initialCheck?.conclusion ?? null,
    },
  );
  assert(
    'findings_check_details_url_is_comment',
    Boolean(initialCheck && initialComment) && initialCheck.details_url === initialComment.url,
    { detailsUrl: initialCheck?.details_url ?? null, commentUrl: initialComment?.url ?? null },
  );
  assert(
    'findings_check_no_structured_output',
    checkNoStructuredOutput(initialCheck),
    checkOutputSummary(initialCheck),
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
      commentCount: initial.rawComments.length,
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
      snap.rawComments.length === 1 &&
      snap.rawComments[0].id === initialComment?.id &&
      snap.rawComments[0].body.includes('sin hallazgos') &&
      !snap.rawComments[0].body.includes('Hallazgos activos:') &&
      snap.checks.some((check) => check.status === 'completed' && check.conclusion === 'success'),
    `corrective push review of PR #${findingsPr.number}`,
  );
  const correctedRaw = corrected.rawComments[0] ?? { body: '' };
  const correctedComment = corrected.comments[0] ?? null;
  assert('correction_same_comment_id', correctedComment?.id === initialComment?.id, {
    before: initialComment?.id ?? null,
    after: correctedComment?.id ?? null,
  });
  assert('correction_comment_single', corrected.rawComments.length === 1, {
    count: corrected.rawComments.length,
    ids: corrected.comments.map((comment) => comment.id),
  });
  assertNoFindingsComment('correction', correctedRaw, correctedComment);
  const correctedCheck =
    corrected.checks.find((check) => check.status === 'completed' && check.conclusion === 'success') ??
    null;
  assert('correction_check_success', Boolean(correctedCheck), {
    checkIds: corrected.checks.map((check) => check.id),
    conclusions: corrected.checks.map((check) => check.conclusion),
  });
  assert(
    'correction_check_details_url_is_same_comment',
    Boolean(correctedCheck && initialComment) && correctedCheck.details_url === initialComment.url,
    {
      detailsUrl: correctedCheck?.details_url ?? null,
      commentUrl: initialComment?.url ?? null,
    },
  );
  const correctedNewHead = correctedCheck?.external_id?.endsWith(correctedFile.commitSha) === true;
  assert('correction_check_new_head', correctedNewHead, {
    externalId: correctedCheck?.external_id ?? null,
    headSha: correctedFile.commitSha,
  });
  const oldHeadChecks = getKobudoChecks(seeded.commitSha);
  assert(
    'old_head_check_preserved',
    oldHeadChecks.some((check) => check.id === initialCheck?.id && check.conclusion === 'neutral'),
    {
      oldHeadChecks: oldHeadChecks.map((check) => ({
        id: check.id,
        status: check.status,
        conclusion: check.conclusion,
        external_id: check.external_id,
      })),
    },
  );

  result.evidence.findingsPr.correction = {
    headSha: correctedFile.commitSha,
    commitUrl: correctedFile.commitUrl,
    comment: correctedComment,
    check: correctedCheck,
    commentCount: corrected.rawComments.length,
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
      snap.rawComments.length === 1 &&
      snap.rawComments[0].id === initialComment?.id &&
      snap.rawComments[0].body.includes('sin hallazgos') &&
      !snap.rawComments[0].body.includes('Hallazgos activos:') &&
      snap.checks.some((check) => check.status === 'completed' && check.conclusion === 'success'),
    `follow-up push review of PR #${findingsPr.number}`,
  );
  const followupRaw = followup.rawComments[0] ?? { body: '' };
  const followupComment = followup.comments[0] ?? null;
  assert('followup_same_comment_id', followupComment?.id === initialComment?.id, {
    before: initialComment?.id ?? null,
    after: followupComment?.id ?? null,
  });
  assert('followup_comment_single', followup.rawComments.length === 1, {
    count: followup.rawComments.length,
    ids: followup.comments.map((comment) => comment.id),
  });
  const followupNoFindings = followupRaw.body.includes('sin hallazgos');
  const followupActiveAnnounced = followupRaw.body.includes('Hallazgos activos:');
  assert('followup_no_reopened_finding', followupNoFindings && !followupActiveAnnounced, {
    commentId: followupComment?.id ?? null,
    hasNoFindingsNotice: followupNoFindings,
    activeFindingsAnnounced: followupActiveAnnounced,
  });
  const followupCheck =
    followup.checks.find((check) => check.status === 'completed' && check.conclusion === 'success') ??
    null;
  assert(
    'followup_check_success_new_head',
    Boolean(followupCheck) && followupCheck.id !== correctedCheck?.id,
    {
      followupCheckId: followupCheck?.id ?? null,
      correctedCheckId: correctedCheck?.id ?? null,
    },
  );
  const preservedAfterFollowup = [
    ...getKobudoChecks(seeded.commitSha),
    ...getKobudoChecks(correctedFile.commitSha),
  ];
  assert(
    'prior_head_checks_preserved',
    preservedAfterFollowup.some(
      (check) => check.id === initialCheck?.id && check.conclusion === 'neutral',
    ) &&
      preservedAfterFollowup.some(
        (check) => check.id === correctedCheck?.id && check.conclusion === 'success',
      ),
    {
      preservedChecks: preservedAfterFollowup.map((check) => ({
        id: check.id,
        status: check.status,
        conclusion: check.conclusion,
        external_id: check.external_id,
      })),
    },
  );

  result.evidence.findingsPr.followup = {
    headSha: followupFile.commitSha,
    commitUrl: followupFile.commitUrl,
    comment: followupComment,
    check: followupCheck,
    commentCount: followup.rawComments.length,
    checks: followup.checks,
  };
}

async function runCleanFlow(mainSha) {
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
      snap.rawComments.length > 0 &&
      snap.checks.some((check) => check.status === 'completed' && Boolean(check.conclusion)),
    `clean review of PR #${cleanPr.number}`,
  );
  const cleanRaw = clean.rawComments[0] ?? { body: '' };
  const cleanComment = clean.comments[0] ?? null;
  assert('clean_comment_single', clean.rawComments.length === 1, {
    count: clean.rawComments.length,
    ids: clean.comments.map((comment) => comment.id),
  });
  assertNoFindingsComment('clean', cleanRaw, cleanComment);
  assert('clean_check_single', clean.checks.length === 1, {
    count: clean.checks.length,
    ids: clean.checks.map((check) => check.id),
  });
  const cleanCheck = clean.checks[0] ?? null;
  assert(
    'clean_check_success_completed',
    cleanCheck?.status === 'completed' && cleanCheck?.conclusion === 'success',
    {
      checkId: cleanCheck?.id ?? null,
      status: cleanCheck?.status ?? null,
      conclusion: cleanCheck?.conclusion ?? null,
    },
  );
  assert(
    'clean_check_details_url_is_comment',
    Boolean(cleanCheck && cleanComment) && cleanCheck.details_url === cleanComment.url,
    { detailsUrl: cleanCheck?.details_url ?? null, commentUrl: cleanComment?.url ?? null },
  );
  assert(
    'clean_check_no_structured_output',
    checkNoStructuredOutput(cleanCheck),
    checkOutputSummary(cleanCheck),
  );

  result.evidence.cleanPr = {
    number: cleanPr.number,
    url: cleanPr.url,
    branch: cleanBranch,
    headSha: cleanFile.commitSha,
    commitUrl: cleanFile.commitUrl,
    comment: cleanComment,
    check: cleanCheck,
    commentCount: clean.rawComments.length,
    checks: clean.checks,
  };
}

async function runExtensionRecheck(vertical, mainSha) {
  const prefix = `recheck_${snake(vertical.key)}`;
  const branch = `verify/slice1-${runId}-recheck-${vertical.key}`;
  await createBranch(branch, mainSha);
  const seeded = await putFile({
    branch,
    filePath: vertical.filePath,
    content: vertical.positiveContent,
    message: `test(verify): seed ${vertical.key} extension recheck ${runId}`,
  });
  const pr = await openPr({
    title: `verify: slice 1 extension ${vertical.key} recheck ${runId}`,
    head: branch,
    body:
      'Disposable Slice 1 extension verification PR created by .claude/skills/verify. ' +
      'It is closed and its branch deleted after evidence capture.',
  });
  assert(`${prefix}_pr_head_matches_seed`, pr.headSha === seeded.commitSha, {
    prHead: pr.headSha,
    seededCommit: seeded.commitSha,
  });

  const initial = await waitForReview(
    pr.number,
    seeded.commitSha,
    (snap) =>
      snap.rawComments.length > 0 &&
      snap.checks.some((check) => check.status === 'completed' && Boolean(check.conclusion)),
    `${prefix} initial review`,
  );
  const initialRaw = initial.rawComments[0] ?? { body: '' };
  const initialComment = initial.comments[0] ?? null;
  const initialCheck = initial.checks[0] ?? null;
  assert(`${prefix}_initial_comment_single`, initial.rawComments.length === 1, {
    count: initial.rawComments.length,
    ids: initial.comments.map((comment) => comment.id),
  });
  const presentRules = vertical.expectedRuleIds.filter((ruleId) =>
    commentMentionsRule(initialRaw.body, ruleId),
  );
  assert(
    `${prefix}_initial_comment_rule_ids`,
    presentRules.length === vertical.expectedRuleIds.length,
    { expected: vertical.expectedRuleIds, present: presentRules },
  );
  const hasLocation = commentMentionsLocation(initialRaw.body, vertical.filePath);
  assert(`${prefix}_initial_comment_location`, hasLocation, {
    commentId: initialComment?.id ?? null,
    expectedFile: vertical.filePath,
    hasLocation,
  });
  const hasExplanation = initialRaw.body.includes('**Explicación:**');
  const hasImpact = initialRaw.body.includes('**Impacto:**');
  assert(`${prefix}_initial_comment_explanation_and_impact`, hasExplanation && hasImpact, {
    commentId: initialComment?.id ?? null,
    hasExplanation,
    hasImpact,
  });
  assertCommentHasNoForbidden(`${prefix}_initial`, initialRaw, initialComment, vertical);
  assert(`${prefix}_initial_check_single`, initial.checks.length === 1, {
    count: initial.checks.length,
    ids: initial.checks.map((check) => check.id),
  });
  assert(
    `${prefix}_initial_check_neutral_completed`,
    initialCheck?.status === 'completed' && initialCheck?.conclusion === 'neutral',
    {
      checkId: initialCheck?.id ?? null,
      status: initialCheck?.status ?? null,
      conclusion: initialCheck?.conclusion ?? null,
    },
  );
  assert(
    `${prefix}_initial_check_details_url_is_comment`,
    Boolean(initialCheck && initialComment) && initialCheck.details_url === initialComment.url,
    { detailsUrl: initialCheck?.details_url ?? null, commentUrl: initialComment?.url ?? null },
  );
  assert(
    `${prefix}_initial_check_no_structured_output`,
    checkNoStructuredOutput(initialCheck),
    checkOutputSummary(initialCheck),
  );

  const corrected = await putFile({
    branch,
    filePath: vertical.filePath,
    content: vertical.correctedContent,
    message: `fix(verify): resolve ${vertical.key} finding ${runId}`,
    sha: seeded.contentSha,
  });
  await waitForPrHead(pr.number, corrected.commitSha);
  const correction = await waitForReview(
    pr.number,
    corrected.commitSha,
    (snap) =>
      snap.rawComments.length === 1 &&
      snap.rawComments[0].id === initialComment?.id &&
      snap.rawComments[0].body.includes('sin hallazgos') &&
      !snap.rawComments[0].body.includes('Hallazgos activos:') &&
      snap.checks.some((check) => check.status === 'completed' && check.conclusion === 'success'),
    `${prefix} corrective push review`,
  );
  const correctionRaw = correction.rawComments[0] ?? { body: '' };
  const correctionComment = correction.comments[0] ?? null;
  const correctionCheck =
    correction.checks.find(
      (check) => check.status === 'completed' && check.conclusion === 'success',
    ) ?? null;
  assert(`${prefix}_correction_same_comment_id`, correctionComment?.id === initialComment?.id, {
    before: initialComment?.id ?? null,
    after: correctionComment?.id ?? null,
  });
  assert(`${prefix}_correction_comment_single`, correction.rawComments.length === 1, {
    count: correction.rawComments.length,
    ids: correction.comments.map((comment) => comment.id),
  });
  assertNoFindingsComment(`${prefix}_correction`, correctionRaw, correctionComment);
  assert(`${prefix}_correction_check_success`, Boolean(correctionCheck), {
    checkIds: correction.checks.map((check) => check.id),
    conclusions: correction.checks.map((check) => check.conclusion),
  });
  assert(
    `${prefix}_correction_check_details_url_is_same_comment`,
    Boolean(correctionCheck && initialComment) &&
      correctionCheck.details_url === initialComment.url,
    {
      detailsUrl: correctionCheck?.details_url ?? null,
      commentUrl: initialComment?.url ?? null,
    },
  );
  const correctionNewHead =
    correctionCheck?.external_id?.endsWith(corrected.commitSha) === true;
  assert(`${prefix}_correction_check_new_head`, correctionNewHead, {
    externalId: correctionCheck?.external_id ?? null,
    headSha: corrected.commitSha,
  });
  assert(
    `${prefix}_correction_check_no_structured_output`,
    checkNoStructuredOutput(correctionCheck),
    checkOutputSummary(correctionCheck),
  );
  const oldHeadChecks = getKobudoChecks(seeded.commitSha);
  assert(
    `${prefix}_old_head_check_preserved`,
    oldHeadChecks.some(
      (check) => check.id === initialCheck?.id && check.conclusion === 'neutral',
    ),
    {
      oldHeadChecks: oldHeadChecks.map((check) => ({
        id: check.id,
        status: check.status,
        conclusion: check.conclusion,
        external_id: check.external_id,
      })),
    },
  );

  const followup = await putFile({
    branch,
    filePath: vertical.filePath,
    content: vertical.followupContent,
    message: `chore(verify): confirm ${vertical.key} resolved finding stays terminal ${runId}`,
    sha: corrected.contentSha,
  });
  await waitForPrHead(pr.number, followup.commitSha);
  const followupReview = await waitForReview(
    pr.number,
    followup.commitSha,
    (snap) =>
      snap.rawComments.length === 1 &&
      snap.rawComments[0].id === initialComment?.id &&
      snap.rawComments[0].body.includes('sin hallazgos') &&
      !snap.rawComments[0].body.includes('Hallazgos activos:') &&
      snap.checks.some((check) => check.status === 'completed' && check.conclusion === 'success'),
    `${prefix} follow-up review`,
  );
  const followupRaw = followupReview.rawComments[0] ?? { body: '' };
  const followupComment = followupReview.comments[0] ?? null;
  const followupCheck =
    followupReview.checks.find(
      (check) => check.status === 'completed' && check.conclusion === 'success',
    ) ?? null;
  assert(`${prefix}_followup_same_comment_id`, followupComment?.id === initialComment?.id, {
    before: initialComment?.id ?? null,
    after: followupComment?.id ?? null,
  });
  assert(`${prefix}_followup_comment_single`, followupReview.rawComments.length === 1, {
    count: followupReview.rawComments.length,
    ids: followupReview.comments.map((comment) => comment.id),
  });
  assertNoFindingsComment(`${prefix}_followup`, followupRaw, followupComment);
  assert(
    `${prefix}_followup_check_success_new_head`,
    Boolean(followupCheck) && followupCheck.id !== correctionCheck?.id,
    {
      followupCheckId: followupCheck?.id ?? null,
      correctionCheckId: correctionCheck?.id ?? null,
    },
  );
  assert(
    `${prefix}_followup_check_details_url_is_same_comment`,
    Boolean(followupCheck && initialComment) && followupCheck.details_url === initialComment.url,
    {
      detailsUrl: followupCheck?.details_url ?? null,
      commentUrl: initialComment?.url ?? null,
    },
  );
  const followupNewHead = followupCheck?.external_id?.endsWith(followup.commitSha) === true;
  assert(`${prefix}_followup_check_new_head`, followupNewHead, {
    externalId: followupCheck?.external_id ?? null,
    headSha: followup.commitSha,
  });
  const preservedAfterFollowup = [
    ...getKobudoChecks(seeded.commitSha),
    ...getKobudoChecks(corrected.commitSha),
  ];
  assert(
    `${prefix}_prior_head_checks_preserved`,
    preservedAfterFollowup.some(
      (check) => check.id === initialCheck?.id && check.conclusion === 'neutral',
    ) &&
      preservedAfterFollowup.some(
        (check) => check.id === correctionCheck?.id && check.conclusion === 'success',
      ),
    {
      preservedChecks: preservedAfterFollowup.map((check) => ({
        id: check.id,
        status: check.status,
        conclusion: check.conclusion,
        external_id: check.external_id,
      })),
    },
  );

  result.evidence.extensionRechecks.push({
    key: vertical.key,
    vertical: vertical.vertical,
    prNumber: pr.number,
    url: pr.url,
    branch,
    filePath: vertical.filePath,
    expectedRuleIds: vertical.expectedRuleIds,
    initial: {
      headSha: seeded.commitSha,
      commitUrl: seeded.commitUrl,
      comment: initialComment,
      check: initialCheck,
      commentCount: initial.rawComments.length,
      checks: initial.checks,
    },
    correction: {
      headSha: corrected.commitSha,
      commitUrl: corrected.commitUrl,
      comment: correctionComment,
      check: correctionCheck,
      commentCount: correction.rawComments.length,
      checks: correction.checks,
    },
    followup: {
      headSha: followup.commitSha,
      commitUrl: followup.commitUrl,
      comment: followupComment,
      check: followupCheck,
      commentCount: followupReview.rawComments.length,
      checks: followupReview.checks,
    },
  });
}

function describeComment(comment, count) {
  if (!comment) return 'none';
  return `${comment.url} (id ${comment.id}, count ${count})`;
}

function describeCheck(check) {
  if (!check) return 'none';
  return `id ${check.id}, status ${check.status}, conclusion ${check.conclusion}`;
}

function buildSummary() {
  const lines = [];
  lines.push('# Verification evidence — Slice 1 esqueleto');
  lines.push('');
  lines.push(`- Result: ${result.ok ? 'PASS' : 'FAIL'}`);
  lines.push(`- Run ID: ${result.runId}`);
  lines.push(`- Target: ${baseUrl}`);
  lines.push(`- Repo: ${repo}`);
  lines.push(`- Evidence: ${result.evidenceDir}`);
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
    lines.push(
      `  - Comment: ${describeComment(findings.initial.comment, findings.initial.commentCount)}`,
    );
    lines.push(`  - Check: ${describeCheck(findings.initial.check)}`);
    if (findings.correction) {
      lines.push(`- Correction head: \`${findings.correction.headSha}\``);
      lines.push(
        `  - Comment: ${describeComment(findings.correction.comment, findings.correction.commentCount)}`,
      );
      lines.push(`  - Check: ${describeCheck(findings.correction.check)}`);
    }
    if (findings.followup) {
      lines.push(`- Follow-up head: \`${findings.followup.headSha}\``);
      lines.push(
        `  - Comment: ${describeComment(findings.followup.comment, findings.followup.commentCount)}`,
      );
      lines.push(`  - Check: ${describeCheck(findings.followup.check)}`);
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
    lines.push(`  - Comment: ${describeComment(clean.comment, clean.commentCount)}`);
    lines.push(`  - Check: ${describeCheck(clean.check)}`);
    lines.push('');
  }

  lines.push('## Persistent fixtures');
  lines.push('');
  if (result.evidence.persistentFixtures.length === 0) {
    lines.push('- none');
  }
  for (const fixture of result.evidence.persistentFixtures) {
    lines.push(`- ${fixture.key} (${fixture.kind}, PR #${fixture.prNumber} ${fixture.url})`);
    lines.push(`  - Branch: \`${fixture.branch}\`, head: \`${fixture.headSha}\``);
    lines.push(
      `  - Expected rules: ${fixture.expectedRuleIds.length ? fixture.expectedRuleIds.map((id) => `\`${id}\``).join(', ') : 'none'}`,
    );
    lines.push(`  - Comment: ${describeComment(fixture.comment, fixture.commentCount)}`);
    lines.push(`  - Check: ${describeCheck(fixture.check)}`);
  }
  lines.push('');

  lines.push('## Legacy fixtures');
  lines.push('');
  if (result.evidence.legacyFixtures.length === 0) {
    lines.push('- none');
  }
  for (const fixture of result.evidence.legacyFixtures) {
    lines.push(
      `- #${fixture.prNumber} ${fixture.url} (${fixture.recordedOnly ? 'recorded read-only' : 'verified'})`,
    );
    lines.push(`  - Branch: \`${fixture.branch}\`, head: \`${fixture.headSha}\``);
    lines.push(`  - Comment: ${describeComment(fixture.comment, fixture.commentCount)}`);
    lines.push(`  - Check: ${describeCheck(fixture.check)}`);
  }
  lines.push('');

  lines.push('## Extension re-checks');
  lines.push('');
  if (result.evidence.extensionRechecks.length === 0) {
    lines.push('- none');
  }
  for (const recheck of result.evidence.extensionRechecks) {
    lines.push(`- ${recheck.key} (PR #${recheck.prNumber} ${recheck.url})`);
    lines.push(`  - Branch: \`${recheck.branch}\`, file: \`${recheck.filePath}\``);
    lines.push(
      `  - Expected rules: ${recheck.expectedRuleIds.length ? recheck.expectedRuleIds.map((id) => `\`${id}\``).join(', ') : 'none'}`,
    );
    lines.push(`  - Initial head: \`${recheck.initial.headSha}\``);
    lines.push(
      `    - Comment: ${describeComment(recheck.initial.comment, recheck.initial.commentCount)}`,
    );
    lines.push(`    - Check: ${describeCheck(recheck.initial.check)}`);
    lines.push(`  - Correction head: \`${recheck.correction.headSha}\``);
    lines.push(
      `    - Comment: ${describeComment(recheck.correction.comment, recheck.correction.commentCount)}`,
    );
    lines.push(`    - Check: ${describeCheck(recheck.correction.check)}`);
    lines.push(`  - Follow-up head: \`${recheck.followup.headSha}\``);
    lines.push(
      `    - Comment: ${describeComment(recheck.followup.comment, recheck.followup.commentCount)}`,
    );
    lines.push(`    - Check: ${describeCheck(recheck.followup.check)}`);
  }
  lines.push('');

  lines.push('## Cleanup');
  lines.push('');
  lines.push(
    `- Closed PRs: ${result.cleanup.closedPrs.length ? result.cleanup.closedPrs.map((n) => `#${n}`).join(', ') : 'none'}`,
  );
  lines.push(
    `- Deleted branches: ${result.cleanup.deletedBranches.length ? result.cleanup.deletedBranches.map((b) => `\`${b}\``).join(', ') : 'none'}`,
  );
  lines.push(
    `- Errors: ${result.cleanup.errors.length ? result.cleanup.errors.join('; ') : 'none'}`,
  );
  lines.push('');
  return `${lines.join('\n')}\n`;
}

try {
  const fixtureManifest = loadFixtureManifest();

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
  assert('main_branch_present', typeof mainSha === 'string' && mainSha.length > 0, {
    mainSha,
  });

  const manifestFixturesByKey = new Map(
    fixtureManifest.fixtures.map((item) => [item.key, item]),
  );
  for (const definition of PERSISTENT_FIXTURES) {
    await assertPersistentFixture(definition, manifestFixturesByKey.get(definition.key));
  }

  const legacyByNumber = new Map(fixtureManifest.legacy.map((item) => [item.number, item]));
  for (const definition of LEGACY_FIXTURES) {
    await assertLegacyFixture(definition, legacyByNumber.get(definition.number));
  }

  await runFindingsFlow(mainSha);
  await runCleanFlow(mainSha);

  for (const vertical of RECHECK_VERTICALS) {
    await runExtensionRecheck(vertical, mainSha);
  }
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
      evidenceDir: result.evidenceDir,
      assertions: result.assertions.length,
      failedAssertions: result.assertions
        .filter((assertion) => !assertion.ok)
        .map((assertion) => assertion.name),
      findingsPr: result.evidence.findingsPr
        ? {
            number: result.evidence.findingsPr.number,
            url: result.evidence.findingsPr.url,
            commentId: result.evidence.findingsPr.initial.comment?.id ?? null,
            commentUrl: result.evidence.findingsPr.initial.comment?.url ?? null,
            initialCheckId: result.evidence.findingsPr.initial.check?.id ?? null,
            correctionCheckId: result.evidence.findingsPr.correction?.check?.id ?? null,
            followupCheckId: result.evidence.findingsPr.followup?.check?.id ?? null,
          }
        : null,
      cleanPr: result.evidence.cleanPr
        ? {
            number: result.evidence.cleanPr.number,
            url: result.evidence.cleanPr.url,
            commentId: result.evidence.cleanPr.comment?.id ?? null,
            commentUrl: result.evidence.cleanPr.comment?.url ?? null,
            checkId: result.evidence.cleanPr.check?.id ?? null,
          }
        : null,
      persistentFixtures: result.evidence.persistentFixtures.map((fixture) => ({
        key: fixture.key,
        prNumber: fixture.prNumber,
        commentId: fixture.comment?.id ?? null,
        checkId: fixture.check?.id ?? null,
        conclusion: fixture.check?.conclusion ?? null,
      })),
      legacyFixtures: result.evidence.legacyFixtures.map((fixture) => ({
        key: fixture.key,
        prNumber: fixture.prNumber,
        recordedOnly: fixture.recordedOnly,
        commentCount: fixture.commentCount,
        checkConclusion: fixture.check?.conclusion ?? null,
      })),
      extensionRechecks: result.evidence.extensionRechecks.map((recheck) => ({
        key: recheck.key,
        prNumber: recheck.prNumber,
        initialCommentId: recheck.initial.comment?.id ?? null,
        initialCheckId: recheck.initial.check?.id ?? null,
        correctionCheckId: recheck.correction.check?.id ?? null,
        followupCheckId: recheck.followup.check?.id ?? null,
      })),
      cleanup: result.cleanup,
      error: result.error,
    },
    null,
    2,
  )}\n`,
);
process.exit(result.ok ? 0 : 1);
