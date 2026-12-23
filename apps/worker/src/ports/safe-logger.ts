import type { SafeErrorCode } from "../domain/error-codes.js";
import type { JobId } from "../domain/review-types.js";

export type SafeLogEvent =
  | { readonly event: "worker_started" }
  | { readonly event: "worker_stopped" }
  | { readonly event: "worker_idle" }
  | { readonly event: "worker_error"; readonly errorCode: SafeErrorCode }
  | { readonly event: "job_claimed"; readonly jobId: JobId }
  | { readonly event: "job_completed"; readonly jobId: JobId }
  | { readonly event: "job_retry_scheduled"; readonly jobId: JobId; readonly errorCode: SafeErrorCode }
  | { readonly event: "job_failed"; readonly jobId: JobId; readonly errorCode: SafeErrorCode };

export interface SafeLogger {
  log(event: SafeLogEvent): void;
}
