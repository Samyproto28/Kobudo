import type { JobId } from "../domain/review-types.js";
import type { Clock } from "../ports/clock.js";
import type { JobQueue } from "../ports/job-queue.js";
import type { SafeLogger } from "../ports/safe-logger.js";

export type WorkerTickResult =
  | { readonly kind: "idle" }
  | { readonly kind: "completed"; readonly jobId: JobId };

export interface WorkerTickDeps {
  readonly jobs: JobQueue;
  readonly clock: Clock;
  readonly log: SafeLogger;
  readonly owner: string;
  readonly leaseMs: number;
}

export interface WorkerLoopOptions extends WorkerTickDeps {
  readonly pollIntervalMs: number;
  readonly signal?: AbortSignal;
}

export async function runWorkerTick(deps: WorkerTickDeps): Promise<WorkerTickResult> {
  const job = await deps.jobs.claimNext({
    owner: deps.owner,
    now: deps.clock.now(),
    leaseMs: deps.leaseMs,
  });
  if (job === null) {
    deps.log.log({ event: "worker_idle" });
    return { kind: "idle" };
  }

  deps.log.log({ event: "job_claimed", jobId: job.id });
  await deps.jobs.complete(job.id, deps.clock.now());
  deps.log.log({ event: "job_completed", jobId: job.id });
  return { kind: "completed", jobId: job.id };
}

export async function runWorkerLoop(options: WorkerLoopOptions): Promise<void> {
  while (!options.signal?.aborted) {
    let result: WorkerTickResult;
    try {
      result = await runWorkerTick(options);
    } catch {
      options.log.log({ event: "worker_error", errorCode: "internal_error" });
      await waitForPoll(options.pollIntervalMs, options.signal);
      continue;
    }

    if (options.signal?.aborted) break;
    if (result.kind === "idle") {
      await waitForPoll(options.pollIntervalMs, options.signal);
    }
  }
}

function waitForPoll(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
