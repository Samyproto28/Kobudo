import {
  ANONYMOUS_FUNNEL_PLANS,
  ANONYMOUS_FUNNEL_PROP_KEYS,
  ANONYMOUS_FUNNEL_REFS,
  FUNNEL_EVENT_NAMES,
  type AnonymousFunnelProps,
  type AnalyticsPort,
  type FunnelEventName,
  type FunnelEventPropsMap,
} from "../src/domain/analytics-types.js";

export interface RecordedAnalyticsEvent {
  readonly name: FunnelEventName;
  readonly props: AnonymousFunnelProps;
}

export type AnalyticsViolationKind =
  | "unknown_event"
  | "invalid_props"
  | "forbidden_key"
  | "invalid_value"
  | "pii_value";

export interface AnalyticsViolation {
  readonly kind: AnalyticsViolationKind;
  readonly detail: string;
}

export class AnalyticsViolationError extends Error {
  readonly violation: AnalyticsViolation;

  constructor(violation: AnalyticsViolation) {
    super(`analytics_${violation.kind}:${violation.detail}`);
    this.name = "AnalyticsViolationError";
    this.violation = violation;
  }
}

export interface AnalyticsRecorder {
  readonly analytics: AnalyticsPort;
  readonly events: readonly RecordedAnalyticsEvent[];
  readonly violations: readonly AnalyticsViolation[];
}

const FUNNEL_EVENT_NAME_SET: ReadonlySet<string> = new Set(FUNNEL_EVENT_NAMES);
const ALLOWED_PROP_KEY_SET: ReadonlySet<string> = new Set(ANONYMOUS_FUNNEL_PROP_KEYS);
const ALLOWED_REF_SET: ReadonlySet<string> = new Set(ANONYMOUS_FUNNEL_REFS);
const ALLOWED_PLAN_SET: ReadonlySet<string> = new Set(ANONYMOUS_FUNNEL_PLANS);
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

export function createAnalyticsRecorder(): AnalyticsRecorder {
  const events: RecordedAnalyticsEvent[] = [];
  const violations: AnalyticsViolation[] = [];
  const analytics: AnalyticsPort = {
    capture<E extends FunnelEventName>(name: E, props: FunnelEventPropsMap[E]): void {
      const validated = validateCapture(name, props, violations);
      events.push({ name, props: validated });
    },
  };
  return { analytics, events, violations };
}

function validateCapture(
  name: unknown,
  props: unknown,
  violations: AnalyticsViolation[],
): AnonymousFunnelProps {
  if (typeof name !== "string" || !FUNNEL_EVENT_NAME_SET.has(name)) {
    recordViolation(
      violations,
      "unknown_event",
      typeof name === "string" ? name : typeof name,
    );
  }
  if (!isPlainRecord(props)) {
    recordViolation(violations, "invalid_props", "props");
  }

  const keys = Object.keys(props);
  for (const key of keys) {
    if (!ALLOWED_PROP_KEY_SET.has(key)) {
      recordViolation(violations, "forbidden_key", key);
    }
  }
  for (const key of keys) {
    validateValue(key, props[key], violations);
  }
  return { ...props };
}

function validateValue(key: string, value: unknown, violations: AnalyticsViolation[]): void {
  if (key === "ref") {
    if (typeof value !== "string" || !ALLOWED_REF_SET.has(value)) {
      recordViolation(violations, "invalid_value", key);
    }
    return;
  }
  if (key === "plan") {
    if (typeof value !== "string" || !ALLOWED_PLAN_SET.has(value)) {
      recordViolation(violations, "invalid_value", key);
    }
    return;
  }
  if (typeof value !== "string") {
    recordViolation(violations, "invalid_value", key);
  }
  if (value.trim().length === 0 || /[\r\n]/.test(value)) {
    recordViolation(violations, "invalid_value", key);
  }
  if (EMAIL_PATTERN.test(value)) {
    recordViolation(violations, "pii_value", key);
  }
}

function recordViolation(
  violations: AnalyticsViolation[],
  kind: AnalyticsViolationKind,
  detail: string,
): never {
  const violation: AnalyticsViolation = { kind, detail };
  violations.push(violation);
  throw new AnalyticsViolationError(violation);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
