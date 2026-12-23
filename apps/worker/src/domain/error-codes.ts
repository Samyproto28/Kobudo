export const SAFE_ERROR_CODES = [
  "internal_error",
  "webhook_invalid_payload",
  "github_unavailable",
  "github_rate_limited",
  "github_auth_failed",
  "github_not_found",
  "github_permanent_error",
  "stale_head",
  "lease_expired",
  "job_failed",
] as const;

export type SafeErrorCode = (typeof SAFE_ERROR_CODES)[number];

const safeErrorCodeSet: ReadonlySet<string> = new Set(SAFE_ERROR_CODES);

export function isSafeErrorCode(value: unknown): value is SafeErrorCode {
  return typeof value === "string" && safeErrorCodeSet.has(value);
}

export function toSafeErrorCode(value: string): SafeErrorCode {
  return isSafeErrorCode(value) ? value : "internal_error";
}
