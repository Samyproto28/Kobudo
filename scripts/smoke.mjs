import { spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXPECTED_TABLES = ["findings", "jobs", "pull_request_states", "review_runs"];

const dummyWebhookSecret = randomBytes(16).toString("hex");
const dummyHmacSecret = randomBytes(32).toString("hex");
const dummyPrivateKeyPem = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({
  type: "pkcs8",
  format: "pem",
});
const dummyPrivateKeyBase64 = Buffer.from(dummyPrivateKeyPem).toString("base64");
const redactionValues = [dummyWebhookSecret, dummyHmacSecret, dummyPrivateKeyBase64, dummyPrivateKeyPem];

function redact(text) {
  let output = String(text);
  for (const value of redactionValues) {
    if (value.length > 0) output = output.split(value).join("[redacted]");
  }
  return output;
}

function baseEnv() {
  const env = { NEXT_TELEMETRY_DISABLED: "1" };
  if (process.env.PATH !== undefined) env.PATH = process.env.PATH;
  if (process.env.HOME !== undefined) env.HOME = process.env.HOME;
  return env;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isGroupAlive(pid) {
  if (pid === undefined) return false;
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    return error?.code !== "ESRCH";
  }
}

function signalGroup(pid, signal) {
  if (pid === undefined) return;
  try {
    process.kill(-pid, signal);
  } catch {
    // The process group already exited.
  }
}

function spawnProcess(label, command, args, env) {
  const child = spawn(command, args, {
    cwd: ROOT,
    env,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stdoutLines = [];
  const stderrLines = [];
  let stdoutBuffer = "";
  let stderrBuffer = "";
  let resolved = false;
  let resolveExit;
  const exit = new Promise((resolve) => {
    resolveExit = resolve;
  });
  const finish = (result) => {
    if (resolved) return;
    resolved = true;
    resolveExit(result);
  };

  const consume = (streamName, chunk) => {
    if (streamName === "stdout") {
      stdoutBuffer += chunk;
      const parts = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = parts.pop() ?? "";
      for (const line of parts) stdoutLines.push(line);
    } else {
      stderrBuffer += chunk;
      const parts = stderrBuffer.split(/\r?\n/);
      stderrBuffer = parts.pop() ?? "";
      for (const line of parts) stderrLines.push(line);
    }
  };

  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => consume("stdout", chunk));
  child.stderr.on("data", (chunk) => consume("stderr", chunk));
  child.once("error", (error) => finish({ code: null, signal: null, error }));
  child.once("exit", (code, signal) => {
    if (stdoutBuffer.length > 0) stdoutLines.push(stdoutBuffer);
    if (stderrBuffer.length > 0) stderrLines.push(stderrBuffer);
    finish({ code, signal, error: null });
  });

  return {
    label,
    child,
    pid: child.pid,
    exit,
    exitInfo: null,
    stdoutLines,
    stderrLines,
    hasEvent(eventName) {
      return stdoutLines.some((line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith("{")) return false;
        try {
          return JSON.parse(trimmed).event === eventName;
        } catch {
          return false;
        }
      });
    },
    tail() {
      const lines = [...stdoutLines.slice(-15), ...stderrLines.slice(-15)];
      return redact(lines.join("\n"));
    },
  };
}

async function waitForGroupGone(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isGroupAlive(pid)) return true;
    await delay(50);
  }
  return !isGroupAlive(pid);
}

async function forceStop(proc) {
  if (proc === null || proc === undefined || proc.pid === undefined) return;
  if (!isGroupAlive(proc.pid)) return;
  signalGroup(proc.pid, "SIGTERM");
  if (!(await waitForGroupGone(proc.pid, 3_000))) {
    signalGroup(proc.pid, "SIGKILL");
    await waitForGroupGone(proc.pid, 2_000);
  }
}

async function stopGracefully(proc, options = {}) {
  const { expectedEvent, timeoutMs = 10_000 } = options;
  if (proc.pid === undefined || !isGroupAlive(proc.pid)) {
    throw new Error(`${proc.label} exited before graceful stop\n${proc.tail()}`);
  }
  signalGroup(proc.pid, "SIGTERM");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isGroupAlive(proc.pid)) break;
    await delay(50);
  }
  if (isGroupAlive(proc.pid)) {
    signalGroup(proc.pid, "SIGKILL");
    await waitForGroupGone(proc.pid, 2_000);
    throw new Error(`${proc.label} did not stop gracefully within ${timeoutMs}ms`);
  }
  await Promise.race([proc.exit, delay(1_000)]);
  if (expectedEvent !== undefined && !proc.hasEvent(expectedEvent)) {
    throw new Error(`${proc.label} stopped without logging ${expectedEvent}\n${proc.tail()}`);
  }
}

async function runCommand(label, args, env, timeoutMs) {
  const proc = spawnProcess(label, "pnpm", args, env);
  const timer = setTimeout(() => {
    signalGroup(proc.pid, "SIGKILL");
  }, timeoutMs);
  const result = await proc.exit;
  clearTimeout(timer);
  if (result.error !== null) {
    throw new Error(`${label} could not start (${result.error.code ?? "spawn_error"})`);
  }
  if (result.code !== 0) {
    throw new Error(
      `${label} failed (exit ${result.code ?? result.signal})\n${proc.tail()}`,
    );
  }
  await waitForGroupGone(proc.pid, 1_000);
  return proc;
}

async function queryRows(pglite, sql) {
  const result = await pglite.query(sql);
  return result.rows;
}

async function readSchemaState(pglite) {
  const tables = (
    await queryRows(
      pglite,
      "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
    )
  ).map((row) => row.table_name);
  const migrations = await queryRows(
    pglite,
    'select count(*)::int as count from "drizzle"."__drizzle_migrations"',
  );
  return { tables, applied: Number(migrations[0]?.count ?? 0) };
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address !== null && typeof address === "object") resolve(address.port);
        else reject(new Error("free port unavailable"));
      });
    });
  });
}

async function waitForHealth(proc, port, timeoutMs) {
  const url = `http://127.0.0.1:${port}/api/health`;
  const deadline = Date.now() + timeoutMs;
  let lastReason = "no response";
  while (Date.now() < deadline) {
    if (!isGroupAlive(proc.pid)) {
      throw new Error(`web exited before becoming healthy\n${proc.tail()}`);
    }
    try {
      const response = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(2_000),
      });
      const text = await response.text();
      if (response.status !== 200) {
        lastReason = `http ${response.status}`;
      } else if (!(response.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
        lastReason = "non-json content type";
      } else {
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          lastReason = "invalid JSON";
          body = null;
        }
        if (body !== null) {
          const keys = Object.keys(body).sort();
          if (
            keys.length === 2 &&
            keys[0] === "ok" &&
            keys[1] === "service" &&
            body.ok === true &&
            body.service === "kobudo-web"
          ) {
            const serialized = JSON.stringify(body);
            for (const value of [dummyWebhookSecret, dummyPrivateKeyBase64, dummyHmacSecret, "postgresql://"]) {
              if (serialized.includes(value) || text.includes(value)) {
                throw new Error("health response exposed sensitive or environment data");
              }
            }
            return serialized;
          }
          lastReason = "unexpected JSON shape";
        }
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("exposed sensitive")) throw error;
      lastReason = error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "connection not ready";
    }
    await delay(150);
  }
  throw new Error(`web health check timed out (${lastReason})`);
}

async function waitForEvent(proc, eventName, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.hasEvent(eventName)) return;
    if (!isGroupAlive(proc.pid)) {
      throw new Error(`${proc.label} exited before logging ${eventName}\n${proc.tail()}`);
    }
    await delay(100);
  }
  throw new Error(`${proc.label} did not log ${eventName} within ${timeoutMs}ms\n${proc.tail()}`);
}

async function main() {
  let pglite = null;
  let socketServer = null;
  let webProc = null;
  let workerProc = null;

  try {
    const build = await runCommand("build", ["run", "build"], baseEnv(), 240_000);
    const artifacts = [
      path.join(ROOT, "apps/worker/dist/entrypoints/worker-main.js"),
      path.join(ROOT, "apps/worker/dist/entrypoints/migrate-db.js"),
      path.join(ROOT, "apps/web/.next/BUILD_ID"),
    ];
    for (const artifact of artifacts) {
      if (!existsSync(artifact)) {
        throw new Error(`missing built artifact: ${path.relative(ROOT, artifact)}`);
      }
    }
    void build;
    console.log("smoke: build ok (rules, worker, web)");

    pglite = new PGlite();
    socketServer = new PGLiteSocketServer({
      db: pglite,
      host: "127.0.0.1",
      port: 0,
      maxConnections: 20,
    });
    await socketServer.start();
    const conn = socketServer.getServerConn();
    const databaseUrl = `postgresql://postgres:postgres@${conn}/postgres`;
    redactionValues.push(databaseUrl);
    const migrateEnv = { ...baseEnv(), DATABASE_URL: databaseUrl };

    const firstMigrate = await runCommand("migrate", ["run", "db:migrate"], migrateEnv, 60_000);
    if (!firstMigrate.stdoutLines.includes("migrations_applied")) {
      throw new Error(`migrate did not report migrations_applied\n${firstMigrate.tail()}`);
    }
    const afterFirst = await readSchemaState(pglite);
    if (JSON.stringify(afterFirst.tables) !== JSON.stringify(EXPECTED_TABLES)) {
      throw new Error(`unexpected tables after migration: ${JSON.stringify(afterFirst.tables)}`);
    }
    if (afterFirst.applied < 1) {
      throw new Error("no migrations recorded after first run");
    }
    console.log(
      `smoke: migrations from clean database ok (tables: ${afterFirst.tables.join(", ")}; applied: ${afterFirst.applied})`,
    );

    const secondMigrate = await runCommand("migrate-rerun", ["run", "db:migrate"], migrateEnv, 60_000);
    if (!secondMigrate.stdoutLines.includes("migrations_applied")) {
      throw new Error(`migrate rerun did not report migrations_applied\n${secondMigrate.tail()}`);
    }
    const afterSecond = await readSchemaState(pglite);
    if (
      JSON.stringify(afterSecond.tables) !== JSON.stringify(EXPECTED_TABLES) ||
      afterSecond.applied !== afterFirst.applied
    ) {
      throw new Error(
        `migration rerun was not idempotent (tables: ${JSON.stringify(afterSecond.tables)}; applied: ${afterSecond.applied})`,
      );
    }
    console.log(`smoke: migrations rerun idempotent ok (applied: ${afterSecond.applied})`);

    const webPort = await findFreePort();
    const webDatabaseUrl = "postgresql://postgres:postgres@127.0.0.1:1/postgres";
    redactionValues.push(webDatabaseUrl);
    webProc = spawnProcess("web", "pnpm", ["run", "start:web"], {
      ...baseEnv(),
      NODE_ENV: "production",
      PORT: String(webPort),
      DATABASE_URL: webDatabaseUrl,
      GITHUB_WEBHOOK_SECRET: dummyWebhookSecret,
    });
    const healthJson = await waitForHealth(webProc, webPort, 45_000);
    console.log(`smoke: web health 200 /api/health ${healthJson}`);

    workerProc = spawnProcess("worker", "pnpm", ["run", "start:worker"], {
      ...baseEnv(),
      DATABASE_URL: databaseUrl,
      GITHUB_APP_ID: "123456",
      GITHUB_APP_PRIVATE_KEY_BASE64: dummyPrivateKeyBase64,
      FINDING_HMAC_SECRET: dummyHmacSecret,
    });
    await waitForEvent(workerProc, "worker_started", 30_000);
    await waitForEvent(workerProc, "worker_idle", 30_000);
    console.log("smoke: worker start + idle poll ok (worker_started, worker_idle)");

    await stopGracefully(workerProc, { expectedEvent: "worker_stopped" });
    workerProc = null;
    console.log("smoke: worker stopped gracefully (worker_stopped)");

    await stopGracefully(webProc);
    webProc = null;
    console.log("smoke: web stopped gracefully");

    await socketServer.stop();
    socketServer = null;
    await pglite.close();
    pglite = null;
    console.log("smoke: PASS");
  } catch (error) {
    throw new Error(redact(error instanceof Error ? error.message : String(error)));
  } finally {
    await forceStop(workerProc);
    await forceStop(webProc);
    if (socketServer !== null) await socketServer.stop().catch(() => undefined);
    if (pglite !== null) await pglite.close().catch(() => undefined);
  }
}

main().catch((error) => {
  console.error(`smoke: FAIL ${redact(error instanceof Error ? error.message : String(error))}`);
  process.exitCode = 1;
});
