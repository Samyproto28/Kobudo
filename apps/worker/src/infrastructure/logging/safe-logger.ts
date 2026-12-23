import { isSafeErrorCode } from "../../domain/error-codes.js";
import type { SafeLogEvent, SafeLogger } from "../../ports/safe-logger.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SafeLogSink = (line: string) => void;

export function formatSafeLogEvent(event: SafeLogEvent): string {
  const candidate: unknown = event;
  if (typeof candidate !== "object" || candidate === null) throw invalidLogEvent();
  const record = candidate as Record<string, unknown>;
  const name = record.event;
  if (typeof name !== "string") throw invalidLogEvent();

  switch (name) {
    case "worker_started":
    case "worker_stopped":
    case "worker_idle":
      assertOnlyKeys(record, ["event"]);
      return JSON.stringify({ event: name });

    case "job_claimed":
    case "job_completed": {
      assertOnlyKeys(record, ["event", "jobId"]);
      const jobId = record.jobId;
      if (typeof jobId !== "string" || !UUID_PATTERN.test(jobId)) throw invalidLogEvent();
      return JSON.stringify({ event: name, jobId });
    }

    case "worker_error": {
      assertOnlyKeys(record, ["event", "errorCode"]);
      const errorCode = record.errorCode;
      if (!isSafeErrorCode(errorCode)) throw invalidLogEvent();
      return JSON.stringify({ event: name, errorCode });
    }

    case "job_retry_scheduled":
    case "job_failed": {
      assertOnlyKeys(record, ["event", "jobId", "errorCode"]);
      const jobId = record.jobId;
      const errorCode = record.errorCode;
      if (typeof jobId !== "string" || !UUID_PATTERN.test(jobId) || !isSafeErrorCode(errorCode)) {
        throw invalidLogEvent();
      }
      return JSON.stringify({ event: name, jobId, errorCode });
    }

    default:
      throw invalidLogEvent();
  }
}

export function createSafeLogger(sink: SafeLogSink = (line) => console.info(line)): SafeLogger {
  return {
    log(event) {
      sink(formatSafeLogEvent(event));
    },
  };
}

function assertOnlyKeys(record: Record<string, unknown>, allowed: readonly string[]): void {
  const keys = Object.keys(record);
  if (keys.length !== allowed.length || keys.some((key) => !allowed.includes(key))) {
    throw invalidLogEvent();
  }
}

function invalidLogEvent(): Error {
  return new Error("invalid_log_event");
}
