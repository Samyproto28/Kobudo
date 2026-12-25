#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import {
  APP_ID,
  APP_SLUG,
  EXPECTED_PERMISSIONS,
  appGet,
  createAppJwt,
  fetchWithTimeout,
  ghApi,
  loadEnvLocal,
  parseCliArgs,
  resolveBaseUrl,
  resolveDoctorOutput,
  resolveRepo,
  writeTextFile,
} from './lib.mjs';

const args = parseCliArgs(process.argv.slice(2));
let doctorOutput;
try {
  doctorOutput = resolveDoctorOutput(args);
} catch (error) {
  process.stderr.write(`doctor: ${error.message}\n`);
  process.exit(1);
}
const baseUrl = resolveBaseUrl(args);
const repo = resolveRepo(args);
const checks = [];

function record(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail });
}

async function runCheck(name, fn) {
  try {
    const { ok, detail } = await fn();
    record(name, ok, detail);
  } catch (error) {
    record(name, false, { error: error.message });
  }
}

function normalizePermissions(value) {
  if (!value || typeof value !== 'object') return null;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

await runCheck('health', async () => {
  const { response, json } = await fetchWithTimeout(`${baseUrl}/api/health`);
  const ok =
    response.status === 200 &&
    json?.ok === true &&
    json?.service === 'kobudo-web';
  return {
    ok,
    detail: {
      status: response.status,
      body: json,
      cache_control: response.headers.get('cache-control'),
    },
  };
});

await runCheck('webhook_rejects_missing_signature', async () => {
  const { response, json } = await fetchWithTimeout(`${baseUrl}/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  return {
    ok: response.status === 401 && json?.error === 'invalid_signature',
    detail: { status: response.status, body: json },
  };
});

await runCheck('webhook_rejects_invalid_signature', async () => {
  const { response, json } = await fetchWithTimeout(`${baseUrl}/webhook`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': 'ping',
      'x-hub-signature-256': 'sha256=deadbeef',
    },
    body: '{}',
  });
  return {
    ok: response.status === 401 && json?.error === 'invalid_signature',
    detail: { status: response.status, body: json },
  };
});

await runCheck('github_cli_auth', async () => {
  const auth = spawnSync('gh', ['auth', 'status'], { encoding: 'utf8' });
  const combined = `${auth.stdout ?? ''}\n${auth.stderr ?? ''}`;
  return {
    ok: auth.status === 0 && combined.includes('Logged in to github.com'),
    detail: { exit_code: auth.status, authenticated: combined.includes('Logged in to github.com') },
  };
});

await runCheck('fixture_repository', async () => {
  const repository = ghApi(`repos/${repo}`);
  const mainRef = ghApi(`repos/${repo}/git/ref/heads/main`);
  const detail = {
    full_name: repository?.full_name,
    private: repository?.private,
    default_branch: repository?.default_branch,
    push: repository?.permissions?.push === true,
    main_sha: mainRef?.object?.sha ?? null,
  };
  return {
    ok:
      repository?.full_name === repo &&
      repository?.default_branch === 'main' &&
      repository?.permissions?.push === true &&
      typeof mainRef?.object?.sha === 'string',
    detail,
  };
});

let jwt = null;
await runCheck('local_app_credentials', async () => {
  const env = loadEnvLocal();
  jwt = createAppJwt(env);
  return {
    ok: typeof jwt === 'string' && jwt.length > 0,
    detail: {
      source: '.env.local',
      has_app_id: Boolean(env.GITHUB_APP_ID),
      has_private_key: Boolean(env.GITHUB_APP_PRIVATE_KEY_BASE64),
    },
  };
});

if (jwt) {
  await runCheck('github_app_identity', async () => {
    const app = await appGet(jwt, '/app');
    const detail = {
      status: app.status,
      id: app.json?.id ?? null,
      slug: app.json?.slug ?? null,
      events: app.json?.events ?? null,
      permissions: normalizePermissions(app.json?.permissions),
    };
    return {
      ok:
        app.status === 200 &&
        detail.id === APP_ID &&
        detail.slug === APP_SLUG,
      detail,
    };
  });

  await runCheck('github_app_permissions_exact', async () => {
    const app = await appGet(jwt, '/app');
    const permissions = normalizePermissions(app.json?.permissions);
    const expected = normalizePermissions(EXPECTED_PERMISSIONS);
    return { ok: sameJson(permissions, expected), detail: { permissions, expected } };
  });

  await runCheck('github_app_events_pull_request_only', async () => {
    const app = await appGet(jwt, '/app');
    const events = app.json?.events ?? null;
    return {
      ok: Array.isArray(events) && events.length === 1 && events[0] === 'pull_request',
      detail: { events },
    };
  });

  await runCheck('webhook_points_to_staging', async () => {
    const hook = await appGet(jwt, '/app/hook/config');
    const detail = {
      status: hook.status,
      url: hook.json?.url ?? null,
      content_type: hook.json?.content_type ?? null,
      insecure_ssl: hook.json?.insecure_ssl ?? null,
      has_secret: Boolean(hook.json?.secret),
    };
    return {
      ok:
        hook.status === 200 &&
        detail.url === `${baseUrl}/webhook` &&
        detail.content_type === 'json' &&
        detail.insecure_ssl === '0' &&
        detail.has_secret,
      detail,
    };
  });

  await runCheck('installation_on_fixture_repository', async () => {
    const installation = await appGet(jwt, `/repos/${repo}/installation`);
    const detail =
      installation.status === 200
        ? {
            status: installation.status,
            id: installation.json?.id ?? null,
            app_id: installation.json?.app_id ?? null,
            target_type: installation.json?.target_type ?? null,
            repository_selection: installation.json?.repository_selection ?? null,
            suspended_at: installation.json?.suspended_at ?? null,
            account: installation.json?.account?.login ?? null,
          }
        : {
            status: installation.status,
            message: installation.json?.message ?? null,
          };
    return {
      ok:
        installation.status === 200 &&
        detail.app_id === APP_ID &&
        detail.suspended_at === null,
      detail,
    };
  });

  await runCheck('webhook_deliveries_reachable', async () => {
    const deliveries = await appGet(jwt, '/app/hook/deliveries?per_page=10');
    const rows = Array.isArray(deliveries.json)
      ? deliveries.json.map((item) => ({
          id: item.id,
          event: item.event,
          status: item.status,
          status_code: item.status_code,
          delivered_at: item.delivered_at,
        }))
      : [];
    const latest = rows[0] ?? null;
    return {
      ok: deliveries.status === 200 && (latest === null || latest.status === 'OK'),
      detail: { status: deliveries.status, latest, recent: rows.slice(0, 5) },
    };
  });
}

const result = {
  ok: checks.every((check) => check.ok),
  checkedAt: new Date().toISOString(),
  baseUrl,
  repo,
  runId: doctorOutput.runId,
  checks,
};

const output = `${JSON.stringify(result, null, 2)}\n`;
if (doctorOutput.outputPath) {
  writeTextFile(doctorOutput.outputPath, output);
}
process.stdout.write(output);
process.exit(result.ok ? 0 : 1);
