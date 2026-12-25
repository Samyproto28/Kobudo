import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
export const EVIDENCE_SLICE_DIR = 'verification/evidence/slice-1-esqueleto';
export const EXTENSION_EVIDENCE_PREFIX = 'extension-';
export const PROTECTED_FIXTURE_PR_NUMBERS = Object.freeze([1, 2, 3]);
export const PROTECTED_HISTORICAL_FILES = Object.freeze([
  'doctor.json',
  'result.json',
  'summary.md',
  'fixture-prs.json',
]);
export const DEFAULT_BASE_URL = 'https://web-production-aa21503b.up.railway.app';
export const DEFAULT_REPO = 'Samyproto28/kobudo-staging-fixture';
export const APP_ID = 6352708;
export const APP_SLUG = 'kobudo-security-staging';
export const REVIEW_COMMENT_MARKER = '<!-- kobudo-security:review -->';
export const CHECK_NAME = 'Kobudo Security';
export const EXPECTED_PERMISSIONS = {
  checks: 'write',
  contents: 'write',
  metadata: 'read',
  pull_requests: 'write',
};

export function parseCliArgs(argv) {
  const args = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith('--')) {
      args._.push(item);
      continue;
    }
    const key = item.slice(2);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

export function loadEnvLocal() {
  const envPath = path.join(REPO_ROOT, '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const env = {};
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    let value = match[2];
    if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1).replace(/'\\''/g, "'");
    } else if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    env[match[1]] = value;
  }
  return env;
}

export function resolveBaseUrl(args) {
  const env = loadEnvLocal();
  const value =
    args['base-url'] ||
    process.env.STAGING_WEB_URL ||
    env.STAGING_WEB_URL ||
    DEFAULT_BASE_URL;
  return String(value).replace(/\/+$/, '');
}

export function resolveRepo(args) {
  const env = loadEnvLocal();
  return String(
    args.repo ||
      process.env.STAGING_TEST_REPO ||
      env.STAGING_TEST_REPO ||
      DEFAULT_REPO,
  );
}

export function gh(args, options = {}) {
  const result = spawnSync('gh', args, {
    cwd: options.cwd ?? REPO_ROOT,
    encoding: 'utf8',
    input: options.input,
  });
  if (result.error) {
    throw new Error(`Could not run gh: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim();
    throw new Error(`gh ${args.slice(0, 3).join(' ')} failed (exit ${result.status}): ${detail}`);
  }
  return result.stdout;
}

export function ghApi(resourcePath, options = {}) {
  const args = ['api', resourcePath];
  if (options.method && options.method !== 'GET') {
    args.push('--method', options.method);
  }
  let input = options.input;
  if (options.body !== undefined) {
    args.push('--input', '-');
    input = JSON.stringify(options.body);
  }
  if (options.jq) {
    args.push('--jq', options.jq);
  }
  const stdout = gh(args, { input });
  if (!stdout.trim()) return null;
  try {
    return JSON.parse(stdout);
  } catch {
    return stdout;
  }
}

export function ghApiOrNull(resourcePath, options = {}) {
  try {
    return ghApi(resourcePath, options);
  } catch (error) {
    if (/HTTP 404|Not Found/i.test(error.message)) return null;
    throw error;
  }
}

export function repoPath(repo, suffix) {
  return `repos/${repo}${suffix}`;
}

export async function waitForPrHead(repo, pullNumber, expectedHeadSha, options = {}) {
  const attempts = options.attempts ?? 20;
  const intervalMs = options.intervalMs ?? 1000;
  const sleepAfterLast = options.sleepAfterLast ?? false;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const pull = ghApi(repoPath(repo, `/pulls/${pullNumber}`));
    if (pull?.head?.sha === expectedHeadSha) return pull;
    if (attempt + 1 < attempts || sleepAfterLast) {
      await sleep(intervalMs);
    }
  }
  const message =
    typeof options.errorMessage === 'function'
      ? options.errorMessage({ attempts, pullNumber, expectedHeadSha })
      : (options.errorMessage ??
        `Timed out waiting for PR #${pullNumber} head to become ${expectedHeadSha}`);
  throw new Error(message);
}

export function createAppJwt(env = loadEnvLocal()) {
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_PRIVATE_KEY_BASE64) {
    throw new Error('Missing GITHUB_APP_ID or GITHUB_APP_PRIVATE_KEY_BASE64 in .env.local');
  }
  const pem = Buffer.from(env.GITHUB_APP_PRIVATE_KEY_BASE64, 'base64').toString('utf8');
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const payload = encode({ iat: now - 60, exp: now + 540, iss: env.GITHUB_APP_ID });
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = signer.sign(pem, 'base64url');
  return `${signingInput}.${signature}`;
}

export async function appGet(jwt, resourcePath) {
  const response = await fetch(`https://api.github.com${resourcePath}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${jwt}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'kobudo-verify-skill',
    },
    signal: AbortSignal.timeout(30000),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

export async function fetchWithTimeout(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(options.timeoutMs ?? 30000),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { response, text, json };
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitFor(probe, options = {}) {
  const timeoutMs = options.timeoutMs ?? 90000;
  const intervalMs = options.intervalMs ?? 2500;
  const deadline = Date.now() + timeoutMs;
  let lastValue;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      lastError = undefined;
      if (value) return value;
      lastValue = value;
    } catch (error) {
      lastError = error;
    }
    await sleep(intervalMs);
  }
  const suffix = lastError
    ? ` Last error: ${lastError.message}`
    : lastValue !== undefined
      ? ` Last value: ${JSON.stringify(lastValue)}`
      : '';
  throw new Error(`Timed out after ${timeoutMs}ms.${suffix}`);
}

const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

export function sanitizeRunId(value) {
  if (typeof value !== 'string') {
    throw new Error('run-id is required and must be a string');
  }
  if (!RUN_ID_PATTERN.test(value) || value.includes('..')) {
    throw new Error(
      'Invalid run-id: use 1-80 letters, digits, dots, dashes or underscores, starting with a letter or digit, without ".."',
    );
  }
  return value;
}

export function generateRunId(now = new Date()) {
  const stamp = now.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${stamp}-${suffix}`;
}

function isInsideOrEqual(parent, child) {
  const relative = path.relative(parent, child);
  return (
    relative === '' ||
    (relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
}

export function extensionEvidenceDir(runId, repoRoot = REPO_ROOT) {
  const id = sanitizeRunId(runId);
  return path.resolve(
    repoRoot,
    EVIDENCE_SLICE_DIR,
    `${EXTENSION_EVIDENCE_PREFIX}${id}`,
  );
}

export function extensionEvidenceRelDir(runId) {
  return `${EVIDENCE_SLICE_DIR}/${EXTENSION_EVIDENCE_PREFIX}${sanitizeRunId(runId)}`;
}

export function assertSafeEvidenceTarget(targetPath, repoRoot = REPO_ROOT) {
  const resolved = path.resolve(repoRoot, targetPath);
  const evidenceRoot = path.resolve(repoRoot, 'verification/evidence');
  if (!isInsideOrEqual(evidenceRoot, resolved)) return resolved;
  const sliceRoot = path.resolve(repoRoot, EVIDENCE_SLICE_DIR);
  const relative = path.relative(sliceRoot, resolved);
  if (relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(
      `Refusing evidence write outside ${EVIDENCE_SLICE_DIR}/extension-<run-id>/: ${path.relative(repoRoot, resolved)}`,
    );
  }
  const parts = relative.split(path.sep);
  const folder = parts[0] ?? '';
  const folderRunId = folder.startsWith(EXTENSION_EVIDENCE_PREFIX)
    ? folder.slice(EXTENSION_EVIDENCE_PREFIX.length)
    : '';
  let validFolder = false;
  if (folderRunId.length > 0 && !folderRunId.includes('..')) {
    try {
      validFolder = sanitizeRunId(folderRunId) === folderRunId;
    } catch {
      validFolder = false;
    }
  }
  if (parts.length < 2 || !validFolder) {
    throw new Error(
      `Refusing write to historical root evidence or outside an extension-<run-id> folder: ${path.relative(repoRoot, resolved)}`,
    );
  }
  return resolved;
}

export function resolveExtensionEvidenceContext(args = {}, options = {}) {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const rawRunId = args['run-id'];
  const evidenceDirArg =
    typeof args['evidence-dir'] === 'string' ? args['evidence-dir'] : undefined;
  let runId;
  if (rawRunId !== undefined) {
    if (rawRunId === true) {
      throw new Error('Invalid run-id: a value is required after --run-id');
    }
    runId = sanitizeRunId(rawRunId);
  } else if (evidenceDirArg !== undefined) {
    const base = path.basename(path.resolve(repoRoot, evidenceDirArg));
    if (base.startsWith(EXTENSION_EVIDENCE_PREFIX)) {
      runId = sanitizeRunId(base.slice(EXTENSION_EVIDENCE_PREFIX.length));
    }
  }
  if (runId === undefined) {
    if (options.generateIfMissing === false) {
      throw new Error('run-id is required');
    }
    runId = generateRunId();
  }
  const canonical = extensionEvidenceDir(runId, repoRoot);
  if (evidenceDirArg !== undefined) {
    const resolved = path.resolve(repoRoot, evidenceDirArg);
    const sliceRoot = path.resolve(repoRoot, EVIDENCE_SLICE_DIR);
    if (resolved !== sliceRoot && resolved !== canonical) {
      throw new Error(
        `Evidence directory for extension runs must be ${path.relative(repoRoot, canonical)} (passing the slice root maps to it as well)`,
      );
    }
  }
  return {
    runId,
    evidenceDir: canonical,
    relativeEvidenceDir: path.relative(repoRoot, canonical),
    repoRoot,
  };
}

export function resolveDoctorOutput(args = {}, options = {}) {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const outArg = typeof args.out === 'string' ? args.out : undefined;
  if (args.out !== undefined && outArg === undefined) {
    throw new Error('--out requires a file path');
  }
  const hasRunId = args['run-id'] !== undefined;
  const hasEvidenceDir = args['evidence-dir'] !== undefined;
  if (outArg !== undefined) {
    const resolved = assertSafeEvidenceTarget(path.resolve(repoRoot, outArg), repoRoot);
    const sliceRoot = path.resolve(repoRoot, EVIDENCE_SLICE_DIR);
    const relative = path.relative(sliceRoot, resolved);
    const insideSlice =
      relative !== '' &&
      relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative);
    if (insideSlice) {
      const parts = relative.split(path.sep);
      const folder = parts[0] ?? '';
      if (path.basename(resolved) !== 'doctor.json') {
        throw new Error('Doctor --out inside the extension folder must be doctor.json');
      }
      const folderRunId = sanitizeRunId(
        folder.slice(EXTENSION_EVIDENCE_PREFIX.length),
      );
      if (hasRunId || hasEvidenceDir) {
        const context = resolveExtensionEvidenceContext(args, {
          repoRoot,
          generateIfMissing: false,
        });
        if (context.runId !== folderRunId) {
          throw new Error('--out does not match --run-id/--evidence-dir');
        }
        if (path.dirname(resolved) !== context.evidenceDir) {
          throw new Error('--out must be inside the run-id extension evidence folder');
        }
      }
      return { runId: folderRunId, outputPath: resolved };
    }
    if (hasRunId || hasEvidenceDir) {
      throw new Error(
        'Use --run-id to write doctor.json under the extension evidence folder, or pass --out outside verification/evidence',
      );
    }
    return { runId: null, outputPath: resolved };
  }
  if (hasRunId || hasEvidenceDir) {
    const context = resolveExtensionEvidenceContext(args, { repoRoot });
    return {
      runId: context.runId,
      outputPath: path.join(context.evidenceDir, 'doctor.json'),
    };
  }
  return { runId: null, outputPath: null };
}

export function isPersistentFixtureBranch(branch) {
  return typeof branch === 'string' && branch.startsWith('fixture/');
}

export function isDisposableVerifyBranch(branch) {
  return (
    typeof branch === 'string' &&
    /^verify\/slice1-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(branch) &&
    !branch.includes('..')
  );
}

export function assertDisposableVerifyBranch(branch) {
  if (isPersistentFixtureBranch(branch)) {
    throw new Error(`Refusing write to persistent fixture branch ${branch}`);
  }
  if (!isDisposableVerifyBranch(branch)) {
    throw new Error(`Refusing write outside disposable verify/slice1-* branches: ${branch}`);
  }
  return branch;
}

export function assertCleanupPrAllowed(prNumber, options = {}) {
  const protectedNumbers = new Set([
    ...PROTECTED_FIXTURE_PR_NUMBERS,
    ...(options.protectedPrNumbers ?? []),
  ]);
  if (!Number.isInteger(prNumber) || prNumber <= 0) {
    throw new Error(`Invalid PR number for cleanup: ${prNumber}`);
  }
  if (protectedNumbers.has(prNumber)) {
    throw new Error(`Refusing to close protected fixture PR #${prNumber}`);
  }
  if (Array.isArray(options.allowedPrNumbers) && !options.allowedPrNumbers.includes(prNumber)) {
    throw new Error(`Refusing to close PR #${prNumber} not created by this verification run`);
  }
  return prNumber;
}

export function assertCleanupBranchAllowed(branch, options = {}) {
  if (isPersistentFixtureBranch(branch)) {
    throw new Error(`Refusing to delete persistent fixture branch ${branch}`);
  }
  if (!isDisposableVerifyBranch(branch)) {
    throw new Error(`Refusing to delete non-disposable branch ${branch}`);
  }
  if (Array.isArray(options.allowedBranches) && !options.allowedBranches.includes(branch)) {
    throw new Error(`Refusing to delete branch ${branch} not created by this verification run`);
  }
  return branch;
}

export function writeJsonFile(filePath, data) {
  const safePath = assertSafeEvidenceTarget(filePath);
  fs.mkdirSync(path.dirname(safePath), { recursive: true });
  fs.writeFileSync(safePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export function writeTextFile(filePath, content) {
  const safePath = assertSafeEvidenceTarget(filePath);
  fs.mkdirSync(path.dirname(safePath), { recursive: true });
  fs.writeFileSync(safePath, content, 'utf8');
}
