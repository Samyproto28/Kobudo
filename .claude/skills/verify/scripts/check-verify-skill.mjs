#!/usr/bin/env node
// Offline local self-check for the verify skill and extension harness.
// It never reads .env.local, calls gh, touches the network or writes evidence.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  EVIDENCE_SLICE_DIR,
  PROTECTED_FIXTURE_PR_NUMBERS,
  PROTECTED_HISTORICAL_FILES,
  REPO_ROOT,
  assertCleanupBranchAllowed,
  assertCleanupPrAllowed,
  assertDisposableVerifyBranch,
  assertSafeEvidenceTarget,
  extensionEvidenceDir,
  extensionEvidenceRelDir,
  isDisposableVerifyBranch,
  isPersistentFixtureBranch,
  resolveDoctorOutput,
  resolveExtensionEvidenceContext,
  sanitizeRunId,
} from './lib.mjs';
import {
  LEGACY_FIXTURES,
  PERSISTENT_FIXTURES,
  RECHECK_VERTICALS,
  REQUIRED_EXTENSION_RULE_IDS,
} from './fixtures.mjs';
import {
  detectForbiddenContent,
  guardCheckPresentation,
  prepareEvidenceDocuments,
} from './privacy-guard.mjs';

function must(condition, message) {
  if (!condition) throw new Error(message);
}

function expectThrow(fn, message) {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  must(threw, message);
}

function expectNoThrow(fn, message) {
  try {
    fn();
  } catch (error) {
    throw new Error(`${message}: ${error.message}`);
  }
}

const EXPECTED_H2 = [
  'Sub-features',
  'How to get to it (user POV)',
  'Driving it with verify-staging',
  'Gotchas',
];

const REQUIRED_FEATURE_FILES = [
  'health.md',
  'webhook-ingress.md',
  'pr-review.md',
  'recheck-lifecycle.md',
  'python-rules.md',
  'php-rules.md',
  'sql-rls.md',
  'sql-grants.md',
  'client-credentials.md',
  'extension-recheck.md',
];

function validateFeatureFile(filePath) {
  const name = path.basename(filePath);
  const text = fs.readFileSync(filePath, 'utf8');
  const lines = text.split(/\r?\n/);
  must(/^# \S/.test(lines[0] ?? ''), `${name}: first line must be an H1 title`);
  const h2Indexes = [];
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.startsWith('## ')) {
      h2Indexes.push({ index, title: line.slice(3).trim() });
    } else if (line.startsWith('##') && !line.startsWith('###')) {
      throw new Error(`${name}: malformed H2 heading on line ${index + 1}`);
    }
  }
  const headings = h2Indexes.map((item) => item.title);
  must(
    headings.length === EXPECTED_H2.length &&
      headings.every((title, index) => title === EXPECTED_H2[index]),
    `${name}: H2 headings must be exactly ${EXPECTED_H2.join(' | ')}`,
  );
  const intro = lines.slice(1, h2Indexes[0].index);
  while (intro.length > 0 && intro[0].trim() === '') intro.shift();
  while (intro.length > 0 && intro[intro.length - 1].trim() === '') intro.pop();
  must(intro.length > 0, `${name}: missing intro paragraph`);
  must(intro.every((line) => line.trim() !== ''), `${name}: intro must be one paragraph`);
  must(!intro.some((line) => line.startsWith('#')), `${name}: intro must not contain headings`);
  for (let index = 0; index < h2Indexes.length; index += 1) {
    const start = h2Indexes[index].index + 1;
    const end =
      index + 1 < h2Indexes.length ? h2Indexes[index + 1].index : lines.length;
    const sectionLines = lines.slice(start, end);
    must(
      sectionLines.some((line) => line.trim() !== ''),
      `${name}: section "${h2Indexes[index].title}" is empty`,
    );
  }
}

function validateFeatureDocs() {
  const featuresDir = path.join(REPO_ROOT, '.claude/skills/verify/features');
  const readmePath = path.join(featuresDir, 'README.md');
  must(fs.existsSync(readmePath), 'features/README.md is missing');
  const readme = fs.readFileSync(readmePath, 'utf8');
  const linkTargets = [...readme.matchAll(/\]\(\.\/([^)\s#]+\.md)\)/g)].map(
    (match) => match[1],
  );
  const files = fs
    .readdirSync(featuresDir)
    .filter((file) => file.endsWith('.md') && file !== 'README.md')
    .sort();
  for (const required of REQUIRED_FEATURE_FILES) {
    must(files.includes(required), `missing feature file ${required}`);
  }
  for (const target of new Set(linkTargets)) {
    must(files.includes(target), `README link points to missing feature file ${target}`);
  }
  for (const file of files) {
    must(
      linkTargets.includes(file),
      `feature file ${file} is not linked from features/README.md`,
    );
  }
  for (const file of files) validateFeatureFile(path.join(featuresDir, file));
  return { files: files.length, links: linkTargets.length };
}

function validateEvidencePaths() {
  const runId = '20261225-120000-ab12';
  must(sanitizeRunId(runId) === runId, 'valid run-id rejected');
  for (const invalid of [
    '',
    '../escape',
    'a/b',
    'a\\b',
    '..',
    '...',
    'bad..id',
    '-leading',
    'has space',
  ]) {
    expectThrow(
      () => sanitizeRunId(invalid),
      `invalid run-id should be rejected (${invalid.length} chars)`,
    );
  }
  const dir = extensionEvidenceDir(runId);
  must(
    dir === path.resolve(REPO_ROOT, EVIDENCE_SLICE_DIR, `extension-${runId}`),
    'extension evidence dir resolver mismatch',
  );
  must(
    extensionEvidenceRelDir(runId) === `${EVIDENCE_SLICE_DIR}/extension-${runId}`,
    'extension evidence relative dir mismatch',
  );
  for (const file of PROTECTED_HISTORICAL_FILES) {
    expectThrow(
      () => assertSafeEvidenceTarget(path.join(REPO_ROOT, EVIDENCE_SLICE_DIR, file)),
      `historical evidence file ${file} must be read-only`,
    );
  }
  for (const extra of [
    'result-failed-20261224013503-910e.json',
    'summary-failed-rerun-20261224-013914.md',
  ]) {
    expectThrow(
      () => assertSafeEvidenceTarget(path.join(REPO_ROOT, EVIDENCE_SLICE_DIR, extra)),
      `historical failed evidence ${extra} must be read-only`,
    );
  }
  expectThrow(
    () =>
      assertSafeEvidenceTarget(
        path.join(REPO_ROOT, EVIDENCE_SLICE_DIR, 'nested', 'result.json'),
      ),
    'non-extension nested evidence path should be rejected',
  );
  for (const file of ['doctor.json', 'result.json', 'summary.md', 'fixture-prs.json']) {
    expectNoThrow(
      () => assertSafeEvidenceTarget(path.join(dir, file)),
      `extension evidence file ${file} should be writable`,
    );
  }
  const mapped = resolveExtensionEvidenceContext(
    { 'run-id': runId, 'evidence-dir': EVIDENCE_SLICE_DIR },
    { repoRoot: REPO_ROOT },
  );
  must(mapped.evidenceDir === dir, 'legacy evidence-dir must map to the extension run folder');
  expectThrow(
    () =>
      resolveExtensionEvidenceContext(
        { 'run-id': runId, 'evidence-dir': 'verification/evidence/other' },
        { repoRoot: REPO_ROOT },
      ),
    'foreign evidence-dir must be rejected',
  );
  expectThrow(
    () =>
      resolveDoctorOutput(
        { out: path.join(EVIDENCE_SLICE_DIR, 'doctor.json') },
        { repoRoot: REPO_ROOT },
      ),
    'doctor --out to historical root must be rejected',
  );
  const doctorDefault = resolveDoctorOutput({ 'run-id': runId }, { repoRoot: REPO_ROOT });
  must(
    doctorDefault.outputPath === path.join(dir, 'doctor.json'),
    'doctor --run-id should target extension doctor.json',
  );
  const doctorOut = resolveDoctorOutput(
    { out: path.join(EVIDENCE_SLICE_DIR, `extension-${runId}`, 'doctor.json') },
    { repoRoot: REPO_ROOT },
  );
  must(
    doctorOut.runId === runId && doctorOut.outputPath === path.join(dir, 'doctor.json'),
    'doctor safe --out resolution mismatch',
  );
  return 'ok';
}

function validateCleanupGuards() {
  must(
    isPersistentFixtureBranch('fixture/extension-python-positive'),
    'fixture branch detector failed',
  );
  for (const bad of [
    'fixture/extension-python-positive',
    'fixture/clean',
    'fixture/template-html-sink',
    'main',
    'verify/slice2-x',
    'verify/other',
  ]) {
    expectThrow(
      () => assertDisposableVerifyBranch(bad),
      `write branch ${bad} must be rejected`,
    );
  }
  for (const good of [
    'verify/slice1-20261225-120000-ab12-findings',
    'verify/slice1-abc-recheck-python',
  ]) {
    must(isDisposableVerifyBranch(good), `disposable branch ${good} should be accepted`);
    expectNoThrow(
      () => assertDisposableVerifyBranch(good),
      `disposable branch ${good} should pass guard`,
    );
  }
  for (const branch of ['fixture/extension-python-positive', 'fixture/clean']) {
    expectThrow(
      () => assertCleanupBranchAllowed(branch, { allowedBranches: [branch] }),
      `cleanup of ${branch} must be rejected`,
    );
  }
  expectThrow(
    () =>
      assertCleanupBranchAllowed('verify/slice1-other', {
        allowedBranches: ['verify/slice1-this-run'],
      }),
    'cleanup of unowned verify branch must be rejected',
  );
  expectNoThrow(
    () =>
      assertCleanupBranchAllowed('verify/slice1-this-run', {
        allowedBranches: ['verify/slice1-this-run'],
      }),
    'cleanup of owned verify branch should pass',
  );
  for (const protectedNumber of PROTECTED_FIXTURE_PR_NUMBERS) {
    expectThrow(
      () =>
        assertCleanupPrAllowed(protectedNumber, {
          allowedPrNumbers: [protectedNumber],
          protectedPrNumbers: [...PROTECTED_FIXTURE_PR_NUMBERS],
        }),
      `cleanup of fixture PR #${protectedNumber} must be rejected`,
    );
  }
  expectThrow(
    () =>
      assertCleanupPrAllowed(4, {
        allowedPrNumbers: [4],
        protectedPrNumbers: [4],
      }),
    'cleanup of persistent fixture PR must be rejected',
  );
  expectThrow(
    () =>
      assertCleanupPrAllowed(42, {
        allowedPrNumbers: [43],
        protectedPrNumbers: [...PROTECTED_FIXTURE_PR_NUMBERS],
      }),
    'cleanup of unowned PR must be rejected',
  );
  expectNoThrow(
    () =>
      assertCleanupPrAllowed(42, {
        allowedPrNumbers: [42],
        protectedPrNumbers: [...PROTECTED_FIXTURE_PR_NUMBERS],
      }),
    'cleanup of owned disposable PR should pass',
  );
  return 'ok';
}

function validateFixtureManifest() {
  const requiredVerticals = [
    'python',
    'php',
    'sql-rls',
    'sql-grants',
    'client-credentials',
  ];
  const keys = new Set();
  const branches = new Set();
  const ruleCoverage = new Set();
  const verticalKinds = new Map();

  for (const fixture of PERSISTENT_FIXTURES) {
    must(typeof fixture.key === 'string' && fixture.key.length > 0, 'persistent fixture key missing');
    must(!keys.has(fixture.key), `duplicate fixture key ${fixture.key}`);
    keys.add(fixture.key);
    must(
      typeof fixture.branch === 'string' && fixture.branch.startsWith('fixture/'),
      `persistent fixture ${fixture.key} must use a fixture/* branch`,
    );
    must(!branches.has(fixture.branch), `duplicate fixture branch ${fixture.branch}`);
    branches.add(fixture.branch);
    must(
      requiredVerticals.includes(fixture.vertical),
      `unknown fixture vertical ${fixture.vertical}`,
    );
    must(
      typeof fixture.filePath === 'string' &&
        fixture.filePath.length > 0 &&
        Array.isArray(fixture.expectedFiles) &&
        fixture.expectedFiles.includes(fixture.filePath),
      `fixture ${fixture.key} file path metadata missing`,
    );
    must(
      typeof fixture.title === 'string' &&
        fixture.title.length > 0 &&
        typeof fixture.body === 'string' &&
        fixture.body.length > 0,
      `fixture ${fixture.key} PR metadata missing`,
    );
    must(
      typeof fixture.content === 'string' && /synthetic/i.test(fixture.content),
      `fixture ${fixture.key} is missing a synthetic marker`,
    );
    must(
      Array.isArray(fixture.forbiddenFragments) && fixture.forbiddenFragments.length > 0,
      `fixture ${fixture.key} has no forbidden comment fragments`,
    );
    if (fixture.kind === 'positive') {
      must(
        Array.isArray(fixture.expectedRuleIds) && fixture.expectedRuleIds.length > 0,
        `positive fixture ${fixture.key} needs expected rules`,
      );
      for (const ruleId of fixture.expectedRuleIds) ruleCoverage.add(ruleId);
    } else {
      must(fixture.kind === 'negative', `fixture ${fixture.key} has invalid kind`);
      must(
        Array.isArray(fixture.expectedRuleIds) && fixture.expectedRuleIds.length === 0,
        `negative fixture ${fixture.key} must not expect findings`,
      );
    }
    const kinds = verticalKinds.get(fixture.vertical) ?? new Set();
    kinds.add(fixture.kind);
    verticalKinds.set(fixture.vertical, kinds);
  }
  for (const vertical of requiredVerticals) {
    const kinds = verticalKinds.get(vertical) ?? new Set();
    must(
      kinds.has('positive') && kinds.has('negative'),
      `vertical ${vertical} needs positive and negative fixtures`,
    );
  }
  for (const ruleId of REQUIRED_EXTENSION_RULE_IDS) {
    must(ruleCoverage.has(ruleId), `persistent fixtures do not cover ${ruleId}`);
  }

  const recheckKeys = new Set();
  const recheckVerticals = new Set();
  const recheckRuleCoverage = new Set();
  for (const vertical of RECHECK_VERTICALS) {
    must(!recheckKeys.has(vertical.key), `duplicate recheck key ${vertical.key}`);
    recheckKeys.add(vertical.key);
    recheckVerticals.add(vertical.vertical);
    must(
      typeof vertical.filePath === 'string' && vertical.filePath.length > 0,
      `recheck ${vertical.key} missing file path`,
    );
    must(
      Array.isArray(vertical.expectedRuleIds) && vertical.expectedRuleIds.length > 0,
      `recheck ${vertical.key} needs expected rules`,
    );
    for (const ruleId of vertical.expectedRuleIds) recheckRuleCoverage.add(ruleId);
    must(
      typeof vertical.positiveContent === 'string' &&
        typeof vertical.correctedContent === 'string' &&
        typeof vertical.followupContent === 'string' &&
        /synthetic/i.test(vertical.positiveContent) &&
        /synthetic/i.test(vertical.correctedContent),
      `recheck ${vertical.key} missing synthetic markers`,
    );
    must(
      vertical.positiveContent !== vertical.correctedContent,
      `recheck ${vertical.key} correction must change content`,
    );
    must(
      vertical.correctedContent !== vertical.followupContent &&
        vertical.followupContent.startsWith(vertical.correctedContent),
      `recheck ${vertical.key} follow-up must extend the safe content`,
    );
    must(
      Array.isArray(vertical.forbiddenFragments) &&
        vertical.forbiddenFragments.length > 0,
      `recheck ${vertical.key} missing forbidden fragments`,
    );
  }
  for (const vertical of requiredVerticals) {
    must(recheckVerticals.has(vertical), `extended re-check missing vertical ${vertical}`);
  }
  for (const ruleId of REQUIRED_EXTENSION_RULE_IDS) {
    must(
      recheckRuleCoverage.has(ruleId),
      `extended re-check does not cover ${ruleId}`,
    );
  }

  must(LEGACY_FIXTURES.length === 3, 'expected three legacy fixtures');
  must(
    JSON.stringify(LEGACY_FIXTURES.map((item) => item.number)) === JSON.stringify([1, 2, 3]),
    'legacy fixture numbers must be 1, 2, 3',
  );
  for (const legacy of LEGACY_FIXTURES) {
    must(
      typeof legacy.branch === 'string' && legacy.branch.startsWith('fixture/'),
      `legacy fixture #${legacy.number} must use a fixture/* branch`,
    );
    must(
      Array.isArray(legacy.expectedRuleIds) && legacy.expectedRuleIds.length === 0,
      `legacy fixture #${legacy.number} has unexpected expected rules`,
    );
  }
  return {
    persistent: PERSISTENT_FIXTURES.length,
    rechecks: RECHECK_VERTICALS.length,
    legacy: LEGACY_FIXTURES.length,
    rules: REQUIRED_EXTENSION_RULE_IDS.length,
  };
}

function validatePrivacyGuard() {
  const safeCheck = {
    title: 'Revisión de PR con hallazgos',
    summary:
      'Se revisó el diff actual (3 archivos revisados) y se encontraron 2 hallazgos activos. Por severidad: Alta 2, Media 0, Baja 0.',
    detailsUrl: 'https://github.com/acme/demo/pull/9#issuecomment-1000',
  };
  const safeEvidence = {
    ok: true,
    runId: '20261225-120000-ab12',
    startedAt: '2026-12-25T12:00:00.000Z',
    finishedAt: '2026-12-25T12:01:00.000Z',
    target: { baseUrl: 'https://staging.example.test', repo: 'acme/demo' },
    assertions: [
      {
        name: 'fixture_sql_rls_positive_comment_rule_ids',
        ok: true,
        actual: { expected: ['sql-table-without-rls'], present: ['sql-table-without-rls'] },
      },
    ],
    evidence: {
      persistentFixtures: [
        {
          key: 'sql-rls-positive',
          check: safeCheck,
          comment: safeEvidenceComment(),
        },
      ],
    },
    cleanup: { closedPrs: [], deletedBranches: [], errors: [] },
    error: null,
  };
  const safeReport = detectForbiddenContent(safeEvidence, {
    forbiddenFragments: ['CREATE TABLE', 'eval($payload)'],
  });
  must(
    safeReport.ok,
    `safe evidence must pass privacy guard: ${safeReport.categories.join(',')}`,
  );
  const safeCheckGuard = guardCheckPresentation({
    ...safeCheck,
    forbiddenFragments: ['CREATE TABLE', 'eval($payload)'],
  });
  must(safeCheckGuard.ok, 'safe Check presentation must pass privacy guard');

  const leaks = [
    {
      category: 'raw-code',
      title: 'el.innerHTML = message',
      summary: 'safe summary',
      needle: 'el.innerHTML = message',
    },
    {
      category: 'raw-code',
      title: 'safe title',
      summary: 'eval($payload)',
      needle: 'eval($payload)',
    },
    {
      category: 'raw-sql',
      title: 'safe title',
      summary: 'GRANT ALL ON TABLE public.orders TO authenticated;',
      needle: 'GRANT ALL',
    },
    {
      category: 'diff',
      title: 'safe title',
      summary: '@@ -0,0 +1 @@\n+const added = "value";',
      needle: '+const added',
    },
    {
      category: 'secret-token',
      title: 'safe title',
      summary: 'token ghp_1234567890abcdefghij1234567890',
      needle: 'ghp_1234567890',
    },
    {
      category: 'connection-string',
      title: 'postgres://synthetic_user:synthetic_pass@db.example.invalid:5432/demo',
      summary: 'safe summary',
      needle: 'postgres://synthetic_user',
    },
    {
      category: 'fixture-fragment',
      title: 'safe title',
      summary: 'commentary leak_marker_fixture_ticket99 here',
      needle: 'leak_marker_fixture_ticket99',
      fragments: ['leak_marker_fixture_ticket99'],
    },
  ];

  for (const leak of leaks) {
    const fragments = leak.fragments ?? [];
    const report = detectForbiddenContent(
      { check: { title: leak.title, summary: leak.summary } },
      { forbiddenFragments: fragments },
    );
    must(!report.ok, `${leak.category} leak must be detected`);
    must(
      report.categories.includes(leak.category),
      `${leak.category} leak must report category ${leak.category}, got ${report.categories.join(',')}`,
    );
    must(
      !JSON.stringify(report).includes(leak.needle),
      `${leak.category} report must not echo matched text`,
    );

    const checkGuard = guardCheckPresentation({
      title: leak.title,
      summary: leak.summary,
      detailsUrl: safeCheck.detailsUrl,
      forbiddenFragments: fragments,
    });
    must(!checkGuard.ok, `${leak.category} Check title/summary leak must fail`);
    must(
      typeof checkGuard.error === 'string' &&
        checkGuard.error.length > 0 &&
        !checkGuard.error.includes(leak.needle),
      `${leak.category} Check guard error must be safe`,
    );
    must(
      !JSON.stringify(checkGuard).includes(leak.needle),
      `${leak.category} Check guard result must not echo matched text`,
    );

    const leakyEvidence = prepareEvidenceDocuments({
      result: {
        ok: false,
        runId: '20261225-120000-ab12',
        startedAt: '2026-12-25T12:00:00.000Z',
        finishedAt: '2026-12-25T12:01:00.000Z',
        evidenceDir: 'verification/evidence/slice-1-esqueleto/extension-20261225-120000-ab12',
        assertions: [],
        evidence: { check: { title: leak.title, summary: leak.summary } },
        cleanup: { closedPrs: [], deletedBranches: [], errors: [] },
        error: null,
      },
      summary: '# Verification evidence — Slice 1 esqueleto\n\n- Result: FAIL\n',
      forbiddenFragments: fragments,
    });
    must(!leakyEvidence.ok, `${leak.category} evidence leak must fail`);
    must(
      !JSON.stringify(leakyEvidence).includes(leak.needle),
      `${leak.category} prepared evidence must not echo matched text`,
    );
    must(
      !JSON.stringify(leakyEvidence.result).includes(leak.needle) &&
        !leakyEvidence.summary.includes(leak.needle),
      `${leak.category} redacted evidence must not contain raw text`,
    );
    const redactedReport = detectForbiddenContent(
      { result: leakyEvidence.result, summary: leakyEvidence.summary },
      { forbiddenFragments: fragments },
    );
    must(
      redactedReport.ok,
      `${leak.category} redacted evidence must itself pass the privacy guard`,
    );
  }

  const leakyResult = {
    ...safeEvidence,
    ok: false,
    error: null,
    evidence: {
      persistentFixtures: [
        {
          key: 'leaky-fixture',
          comment: safeEvidenceComment(),
          check: {
            ...safeCheck,
            output: {
              title: 'safe title',
              summary: 'el.innerHTML = message and postgres://synthetic_user:synthetic_pass@db.example.invalid:5432/demo',
            },
          },
        },
      ],
    },
  };
  const leakySummary = [
    '# Verification evidence — Slice 1 esqueleto',
    '',
    '- Result: PASS',
    '- Error: CREATE TABLE public.orders (id int);',
    '',
  ].join('\n');
  const prepared = prepareEvidenceDocuments({
    result: leakyResult,
    summary: leakySummary,
    forbiddenFragments: ['CREATE TABLE'],
  });
  must(!prepared.ok, 'leaky evidence documents must fail privacy guard');
  must(
    typeof prepared.error === 'string' &&
      prepared.error.includes('Privacy guard') &&
      !prepared.error.includes('el.innerHTML') &&
      !prepared.error.includes('CREATE TABLE') &&
      !prepared.error.includes('postgres://'),
    'redacted evidence error must carry categories only',
  );
  const combined = `${JSON.stringify(prepared.result)}\n${prepared.summary}`;
  for (const needle of [
    'el.innerHTML = message',
    'postgres://synthetic_user',
    'CREATE TABLE public.orders',
    'service_role_synthetic',
  ]) {
    must(!combined.includes(needle), `redacted evidence must not leak ${needle}`);
  }
  must(prepared.result.ok === false, 'redacted evidence result must be a failure');

  const safePrepared = prepareEvidenceDocuments({
    result: safeEvidence,
    summary: '# Verification evidence — Slice 1 esqueleto\n\n- Result: PASS\n- Run ID: 20261225-120000-ab12\n',
    forbiddenFragments: ['CREATE TABLE', 'eval($payload)'],
  });
  must(safePrepared.ok, 'safe evidence documents must pass privacy guard');
  must(safePrepared.error === null, 'safe evidence documents must have no guard error');
  must(safePrepared.result.ok === true, 'safe evidence documents must preserve the result');

  const scriptPath = path.join(REPO_ROOT, '.claude/skills/verify/scripts/verify-staging.mjs');
  const script = fs.readFileSync(scriptPath, 'utf8');
  must(
    script.includes("from './privacy-guard.mjs'") &&
      script.includes('guardCheckPresentation') &&
      script.includes('prepareEvidenceDocuments'),
    'verify-staging must wire the privacy guard for Check output and evidence',
  );
  return 'ok';
}

function safeEvidenceComment() {
  return {
    id: '1000',
    url: 'https://github.com/acme/demo/pull/9#issuecomment-1000',
    body_sha256: 'a'.repeat(64),
    body_bytes: 200,
    marker_present: true,
    active_findings_announced: true,
    no_findings_notice: false,
    has_code_fence: false,
  };
}

function validateScriptSyntax() {
  const scriptsDir = path.join(REPO_ROOT, '.claude/skills/verify/scripts');
  const expected = [
    'lib.mjs',
    'doctor.mjs',
    'verify-staging.mjs',
    'fixtures.mjs',
    'seed-fixtures.mjs',
    'check-verify-skill.mjs',
    'privacy-guard.mjs',
  ];
  const files = fs
    .readdirSync(scriptsDir)
    .filter((file) => file.endsWith('.mjs'))
    .sort();
  for (const file of expected) {
    must(files.includes(file), `missing script ${file}`);
  }
  for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', path.join(scriptsDir, file)], {
      encoding: 'utf8',
    });
    must(result.status === 0, `node --check failed for ${file}`);
  }
  return files.length;
}

const checks = [];
function runCheck(name, fn) {
  try {
    const detail = fn();
    checks.push({ name, ok: true, detail });
  } catch (error) {
    checks.push({ name, ok: false, error: error.message });
  }
}

runCheck('feature-docs', validateFeatureDocs);
runCheck('evidence-path-guards', validateEvidencePaths);
runCheck('cleanup-guards', validateCleanupGuards);
runCheck('fixture-manifest', validateFixtureManifest);
runCheck('privacy-guard', validatePrivacyGuard);
runCheck('script-syntax', validateScriptSyntax);

for (const check of checks) {
  if (!check.ok) {
    process.stdout.write(`fail ${check.name}: ${check.error}\n`);
    continue;
  }
  if (typeof check.detail === 'string') {
    process.stdout.write(`ok ${check.name} (${check.detail})\n`);
  } else if (check.detail && typeof check.detail === 'object') {
    const summary = Object.entries(check.detail)
      .map(([key, value]) => `${key}=${value}`)
      .join(', ');
    process.stdout.write(`ok ${check.name} (${summary})\n`);
  } else {
    process.stdout.write(`ok ${check.name}\n`);
  }
}

if (checks.some((check) => !check.ok)) {
  process.exit(1);
}
