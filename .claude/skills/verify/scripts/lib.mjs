import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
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

export function writeJsonFile(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export function writeTextFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}
