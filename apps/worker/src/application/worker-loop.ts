import { isSafeAppError } from "../domain/error-codes.js";
import {
  processNextReviewJob,
  type ProcessNextReviewJobDeps,
  type WorkerTickResult,
} from "./process-review-job.js";

export type { WorkerTickResult };

export interface WorkerTickDeps extends Omit<ProcessNextReviewJobDeps, "owner" | "leaseMs"> {
  readonly owner: string;
  readonly leaseMs: number;
}

export interface WorkerLoopOptions extends WorkerTickDeps {
  readonly pollIntervalMs: number;
  readonly signal?: AbortSignal;
}

export async function runWorkerTick(deps: WorkerTickDeps): Promise<WorkerTickResult> {
  return processNextReviewJob(deps);
}

export async function runWorkerLoop(options: WorkerLoopOptions): Promise<void> {
  while (!options.signal?.aborted) {
    let result: WorkerTickResult;
    try {
      result = await runWorkerTick(options);
    } catch (error) {
      const errorCode = isSafeAppError(error) ? error.code : "internal_error";
      options.log.log({ event: "worker_error", errorCode });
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
