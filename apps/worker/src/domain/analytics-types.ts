export const FUNNEL_EVENT_NAMES = [
  "scan_page_view",
  "scan_valid",
  "signup",
  "app_install",
  "first_finding",
  "first_fix",
  "pql",
  "paid",
] as const;

export type FunnelEventName = (typeof FUNNEL_EVENT_NAMES)[number];

export const ANONYMOUS_FUNNEL_REFS = [
  "scan",
  "partner",
  "creator",
  "agent",
  "indie",
  "self_reported",
] as const;

export type AnonymousFunnelRef = (typeof ANONYMOUS_FUNNEL_REFS)[number];

export const ANONYMOUS_FUNNEL_PLANS = ["indie", "pro", "team", "repo"] as const;

export type AnonymousFunnelPlan = (typeof ANONYMOUS_FUNNEL_PLANS)[number];

export interface AnonymousFunnelProps {
  readonly ref?: AnonymousFunnelRef;
  readonly scanId?: string;
  readonly utmSource?: string;
  readonly utmMedium?: string;
  readonly utmCampaign?: string;
  readonly plan?: AnonymousFunnelPlan;
}

export const ANONYMOUS_FUNNEL_PROP_KEYS = [
  "ref",
  "scanId",
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "plan",
] as const satisfies readonly (keyof AnonymousFunnelProps)[];

export interface FunnelEventPropsMap {
  readonly scan_page_view: AnonymousFunnelProps;
  readonly scan_valid: AnonymousFunnelProps;
  readonly signup: AnonymousFunnelProps;
  readonly app_install: AnonymousFunnelProps;
  readonly first_finding: AnonymousFunnelProps;
  readonly first_fix: AnonymousFunnelProps;
  readonly pql: AnonymousFunnelProps;
  readonly paid: AnonymousFunnelProps;
}

export interface AnalyticsPort {
  capture<E extends FunnelEventName>(name: E, props: FunnelEventPropsMap[E]): void;
}
