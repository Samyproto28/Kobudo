import type {
  AnalyticsPort,
  FunnelEventName,
  FunnelEventPropsMap,
} from "../../ports/analytics-port.js";

export class NoopAnalytics implements AnalyticsPort {
  capture<E extends FunnelEventName>(_name: E, _props: FunnelEventPropsMap[E]): void {}
}
