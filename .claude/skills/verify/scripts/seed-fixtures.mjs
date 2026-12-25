#!/usr/bin/env node
import path from 'node:path';
import {
  CHECK_NAME,
  REPO_ROOT,
  REVIEW_COMMENT_MARKER,
  ghApi,
  ghApiOrNull,
  parseCliArgs,
  resolveExtensionEvidenceContext,
  resolveRepo,
  sleep,
  writeJsonFile,
} from './lib.mjs';
import { LEGACY_FIXTURES, PERSISTENT_FIXTURES } from './fixtures.mjs';

function repoPath(suffix) {
  return `repos/${repo}${suffix}`;
}

function ensureBranch(branch, mainSha) {
  const existing = ghApiOrNull(repoPath(`/git/ref/heads/${branch}`));
  if (existing?.object?.sha) return existing.object.sha;
  ghApi(repoPath('/git/refs'), {
    method: 'POST',
    body: { ref: `refs/heads/${branch}`, sha: mainSha },
  });
  return mainSha;
}

function readFileOnBranch(branch, filePath) {
  const response = ghApiOrNull(
    repoPath(`/contents/${filePath}?ref=${encodeURIComponent(branch)}`),
  );
  if (!response || Array.isArray(response) || typeof response.content !== 'string') {
    return null;
  }
  return {
    sha: response.sha,
    content: Buffer.from(response.content, 'base64').toString('utf8'),
  };
}

function ensureFileOnBranch(branch, branchHeadSha, filePath, content, commitMessage) {
  const existing = readFileOnBranch(branch, filePath);
  if (existing && existing.content === content) {
    return { changed: false, headSha: branchHeadSha };
  }
  const body = {
    message: commitMessage,
    content: Buffer.from(content, 'utf8').toString('base64'),
    branch,
  };
  if (existing?.sha) body.sha = existing.sha;
  const response = ghApi(repoPath(`/contents/${filePath}`), { method: 'PUT', body });
  const commitSha = response?.commit?.sha;
  if (typeof commitSha !== 'string' || commitSha.length === 0) {
    throw new Error(`Fixture file update on ${branch} did not return a commit SHA`);
  }
  return { changed: true, headSha: commitSha };
}

function findOpenPrForBranch(branch) {
  const owner = repo.split('/')[0];
  const head = encodeURIComponent(`${owner}:${branch}`);
  const pulls = ghApi(repoPath(`/pulls?state=open&head=${head}&per_page=100`));
  if (!Array.isArray(pulls)) return null;
  return (
    pulls.find(
      (pull) => pull?.state === 'open' && pull?.head?.ref === branch && pull?.base?.ref === 'main',
    ) ?? null
  );
}

function ensurePullRequest(fixture, branch) {
  const existing = findOpenPrForBranch(branch);
  if (existing) return existing;
  return ghApi(repoPath('/pulls'), {
    method: 'POST',
    body: {
      title: fixture.title,
      head: branch,
      base: 'main',
      body: fixture.body,
    },
  });
}

const PR_HEAD_POLL_ATTEMPTS = 20;
const PR_HEAD_POLL_INTERVAL_MS = 1000;

async function waitForPrHead(pullNumber, expectedHeadSha) {
  for (let attempt = 0; attempt < PR_HEAD_POLL_ATTEMPTS; attempt += 1) {
    const pull = ghApi(repoPath(`/pulls/${pullNumber}`));
    if (pull?.head?.sha === expectedHeadSha) return pull;
    if (attempt + 1 < PR_HEAD_POLL_ATTEMPTS) {
      await sleep(PR_HEAD_POLL_INTERVAL_MS);
    }
  }
  throw new Error(
    `Fixture PR #${pullNumber} head did not reach the seeded commit SHA after ${PR_HEAD_POLL_ATTEMPTS} attempts`,
  );
}

async function recordPersistentFixture(fixture, pull, expectedHeadSha) {
  if (!Number.isInteger(pull?.number)) {
    throw new Error(`Fixture ${fixture.key} is missing its PR number`);
  }
  const fullPr = await waitForPrHead(pull.number, expectedHeadSha);
  const headSha = fullPr?.head?.sha;
  if (typeof headSha !== 'string' || headSha.length === 0) {
    throw new Error(`Fixture PR #${pull.number} is missing its head SHA`);
  }
  return {
    key: fixture.key,
    vertical: fixture.vertical,
    kind: fixture.kind,
    number: fullPr.number,
    state: fullPr.state,
    url: fullPr.html_url,
    title: fullPr.title,
    headBranch: fullPr.head?.ref ?? null,
    headSha,
    filePath: fixture.filePath,
    expectedRuleIds: [...fixture.expectedRuleIds],
    synthetic: true,
  };
}

function verifyAndRecordLegacyFixture(fixture) {
  const pull = ghApi(repoPath(`/pulls/${fixture.number}`));
  if (!pull || pull.number !== fixture.number) {
    throw new Error(`Fixture PR #${fixture.number} was not found`);
  }
  if (pull.state !== 'open') {
    throw new Error(`Fixture PR #${fixture.number} is not open`);
  }
  if (pull.head?.ref !== fixture.branch) {
    throw new Error(`Fixture PR #${fixture.number} does not use branch ${fixture.branch}`);
  }
  const headSha = pull.head?.sha;
  if (typeof headSha !== 'string' || headSha.length === 0) {
    throw new Error(`Fixture PR #${fixture.number} is missing its head SHA`);
  }

  const rawComments = ghApi(repoPath(`/issues/${fixture.number}/comments?per_page=100`));
  const comments = Array.isArray(rawComments) ? rawComments : [];
  const kobudoComments = comments.filter(
    (comment) =>
      typeof comment.body === 'string' && comment.body.includes(REVIEW_COMMENT_MARKER),
  );
  const rawChecks = ghApi(repoPath(`/commits/${headSha}/check-runs`));
  const checks = Array.isArray(rawChecks?.check_runs)
    ? rawChecks.check_runs.filter((check) => check.name === CHECK_NAME)
    : [];

  if (fixture.expect === 'resolved-success' || fixture.expect === 'success') {
    if (kobudoComments.length !== 1) {
      throw new Error(
        `Fixture PR #${fixture.number} expected 1 Kobudo comment, found ${kobudoComments.length}`,
      );
    }
    const comment = kobudoComments[0];
    if (
      !comment.body.includes('sin hallazgos') ||
      comment.body.includes('Hallazgos activos:')
    ) {
      throw new Error(`Fixture PR #${fixture.number} comment is not a no-findings comment`);
    }
    const successCheck = checks.find(
      (check) =>
        check.status === 'completed' &&
        check.conclusion === 'success' &&
        check.details_url === comment.html_url,
    );
    if (!successCheck) {
      throw new Error(
        `Fixture PR #${fixture.number} is missing a completed success Check linked to its comment`,
      );
    }
  }

  const completedCheck = checks.find((check) => check.status === 'completed') ?? null;
  return {
    key: fixture.key,
    number: fixture.number,
    state: pull.state,
    url: pull.html_url,
    title: pull.title,
    headBranch: pull.head.ref,
    headSha,
    expectedRuleIds: [...fixture.expectedRuleIds],
    mode: 'existing-read-only',
    expect: fixture.expect,
    commentCount: kobudoComments.length,
    latestCheckConclusion: completedCheck?.conclusion ?? null,
    synthetic: true,
  };
}

let repo;
let runId;
let evidenceDir;
let mainSha;

try {
  const args = parseCliArgs(process.argv.slice(2));
  repo = resolveRepo(args);
  const evidenceContext = resolveExtensionEvidenceContext(args);
  runId = evidenceContext.runId;
  evidenceDir = evidenceContext.evidenceDir;

  const mainRef = ghApi(repoPath('/git/ref/heads/main'));
  mainSha = mainRef?.object?.sha;
  if (typeof mainSha !== 'string' || mainSha.length === 0) {
    throw new Error('main branch ref is missing');
  }

  const fixtures = [];
  for (const fixture of PERSISTENT_FIXTURES) {
    const branchHeadSha = ensureBranch(fixture.branch, mainSha);
    const seeded = ensureFileOnBranch(
      fixture.branch,
      branchHeadSha,
      fixture.filePath,
      fixture.content,
      `test(fixture): ensure ${fixture.key} synthetic fixture`,
    );
    const pull = ensurePullRequest(fixture, fixture.branch);
    fixtures.push(await recordPersistentFixture(fixture, pull, seeded.headSha));
  }

  const legacy = LEGACY_FIXTURES.map((fixture) => verifyAndRecordLegacyFixture(fixture));

  const manifest = {
    capturedAt: new Date().toISOString(),
    runId,
    repo,
    mainSha,
    legacy,
    fixtures,
  };
  const manifestPath = path.join(evidenceDir, 'fixture-prs.json');
  writeJsonFile(manifestPath, manifest);

  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        runId,
        evidenceDir: path.relative(REPO_ROOT, evidenceDir),
        fixtures: fixtures.map((entry) => ({
          key: entry.key,
          number: entry.number,
          url: entry.url,
          headSha: entry.headSha,
          expectedRuleIds: entry.expectedRuleIds,
        })),
        legacy: legacy.map((entry) => ({
          key: entry.key,
          number: entry.number,
          url: entry.url,
          headSha: entry.headSha,
        })),
      },
      null,
      2,
    )}\n`,
  );
} catch (error) {
  process.stderr.write(`seed-fixtures: ${error.message}\n`);
  process.exit(1);
}
