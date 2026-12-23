import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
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
import { NoopAnalytics } from "../src/infrastructure/analytics/noop-analytics.js";
import {
  AnalyticsViolationError,
  createAnalyticsRecorder,
} from "./analytics-recorder.js";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type ExpectTrue<T extends true> = T;
type ExpectedFunnelEventName =
  | "scan_page_view"
  | "scan_valid"
  | "signup"
  | "app_install"
  | "first_finding"
  | "first_fix"
  | "pql"
  | "paid";

export type FunnelEventNameIsExact = ExpectTrue<
  Equal<FunnelEventName, ExpectedFunnelEventName>
>;
export type FunnelEventPropsMapKeysAreExact = ExpectTrue<
  Equal<keyof FunnelEventPropsMap, ExpectedFunnelEventName>
>;
export type AnonymousFunnelPropsKeysAreExact = ExpectTrue<
  Equal<
    keyof AnonymousFunnelProps,
    "ref" | "scanId" | "utmSource" | "utmMedium" | "utmCampaign" | "plan"
  >
>;
export type AnonymousFunnelRefValuesAreExact = ExpectTrue<
  Equal<
    NonNullable<AnonymousFunnelProps["ref"]>,
    "scan" | "partner" | "creator" | "agent" | "indie" | "self_reported"
  >
>;
export type AnonymousFunnelPlanValuesAreExact = ExpectTrue<
  Equal<NonNullable<AnonymousFunnelProps["plan"]>, "indie" | "pro" | "team" | "repo">
>;

const workerRoot = fileURLToPath(new URL("../", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

async function listTypeScriptFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listTypeScriptFiles(fullPath)));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("typed funnel analytics contract", () => {
  it("exposes exactly the agreed funnel catalog and anonymous allowlists", () => {
    expect(FUNNEL_EVENT_NAMES).toEqual([
      "scan_page_view",
      "scan_valid",
      "signup",
      "app_install",
      "first_finding",
      "first_fix",
      "pql",
      "paid",
    ]);
    expect(ANONYMOUS_FUNNEL_PROP_KEYS).toEqual([
      "ref",
      "scanId",
      "utmSource",
      "utmMedium",
      "utmCampaign",
      "plan",
    ]);
    expect(ANONYMOUS_FUNNEL_REFS).toEqual([
      "scan",
      "partner",
      "creator",
      "agent",
      "indie",
      "self_reported",
    ]);
    expect(ANONYMOUS_FUNNEL_PLANS).toEqual(["indie", "pro", "team", "repo"]);
  });

  it("rejects forbidden analytics properties at compile time via excess property typing", () => {
    const compileOnly = (analytics: AnalyticsPort): void => {
      analytics.capture("scan_page_view", {
        ref: "scan",
        scanId: "random-scan-id-123",
        utmSource: "newsletter",
        utmMedium: "email",
        utmCampaign: "launch",
      });
      analytics.capture("paid", { plan: "pro" });

      // @ts-expect-error repositoryId is a GitHub identifier and is not anonymous
      analytics.capture("scan_page_view", { repositoryId: 202 });
      // @ts-expect-error installationId is a GitHub identifier and is not anonymous
      analytics.capture("app_install", { installationId: 101 });
      // @ts-expect-error prNumber is a GitHub identifier and is not anonymous
      analytics.capture("first_finding", { prNumber: 9 });
      // @ts-expect-error headSha is a GitHub identifier and is not anonymous
      analytics.capture("first_fix", { headSha: "a".repeat(40) });
      // @ts-expect-error login is GitHub user PII
      analytics.capture("signup", { login: "octocat" });
      // @ts-expect-error email is PII
      analytics.capture("signup", { email: "user@example.com" });
      // @ts-expect-error repoFullName is a GitHub identifier
      analytics.capture("first_finding", { repoFullName: "acme/demo" });
      // @ts-expect-error source code must never be sent to analytics
      analytics.capture("first_finding", { code: "eval(userInput);" });
      // @ts-expect-error diff content must never be sent to analytics
      analytics.capture("first_fix", { diff: "@@ -0,0 +1 @@\n+eval(userInput);" });
      // @ts-expect-error token must never be sent to analytics
      analytics.capture("first_fix", { token: "ghs_token" });
      // @ts-expect-error normalized pattern must never be sent to analytics
      analytics.capture("first_finding", { normalizedPattern: "eval:call" });
      // @ts-expect-error comment body must never be sent to analytics
      analytics.capture("first_finding", { commentBody: "comentario" });
      // @ts-expect-error prompt must never be sent to analytics
      analytics.capture("pql", { prompt: "prompt" });
      // @ts-expect-error ref must stay in the allowlist
      analytics.capture("scan_page_view", { ref: "github" });
      // @ts-expect-error plan must stay in the allowlist
      analytics.capture("paid", { plan: "enterprise" });
      // @ts-expect-error scanId is a random opaque string, not a GitHub numeric id
      analytics.capture("scan_page_view", { scanId: 12345 });
      // @ts-expect-error event names outside the funnel catalog are rejected
      analytics.capture("page_view", {});
    };
    expect(typeof compileOnly).toBe("function");
  });

  it("records allowed catalog events with only anonymous allowlist properties", () => {
    const recorder = createAnalyticsRecorder();
    for (const eventName of FUNNEL_EVENT_NAMES) {
      recorder.analytics.capture(eventName, {
        ref: "scan",
        scanId: "scan-random-id",
        utmSource: "hn",
        utmMedium: "social",
        utmCampaign: "launch",
        plan: "pro",
      });
    }
    recorder.analytics.capture("paid", { plan: "repo" });
    recorder.analytics.capture("signup", {});

    expect(recorder.violations).toEqual([]);
    expect(recorder.events.map((event) => event.name)).toEqual([
      ...FUNNEL_EVENT_NAMES,
      "paid",
      "signup",
    ]);
    for (const event of recorder.events) {
      for (const key of Object.keys(event.props)) {
        expect(ANONYMOUS_FUNNEL_PROP_KEYS).toContain(key);
      }
    }
  });

  it("rejects unknown event names and forbidden property keys at runtime", () => {
    const unknownRecorder = createAnalyticsRecorder();
    expect(() =>
      unknownRecorder.analytics.capture(
        "page_view" as unknown as FunnelEventName,
        {} as AnonymousFunnelProps,
      ),
    ).toThrow(AnalyticsViolationError);
    expect(unknownRecorder.events).toHaveLength(0);
    expect(unknownRecorder.violations).toEqual([
      expect.objectContaining({ kind: "unknown_event" }),
    ]);

    const forbiddenKeys = [
      "repositoryId",
      "installationId",
      "prNumber",
      "headSha",
      "login",
      "code",
      "diff",
      "patch",
      "token",
      "accessToken",
      "email",
      "userEmail",
      "repoFullName",
      "normalizedPattern",
      "fingerprintHex",
      "commentBody",
      "prompt",
      "secret",
      "password",
      "installationToken",
      "rawCode",
      "utmContent",
    ];
    for (const key of forbiddenKeys) {
      const recorder = createAnalyticsRecorder();
      const props = { [key]: "forbidden-value-sentinel" } as unknown as AnonymousFunnelProps;
      expect(() => recorder.analytics.capture("first_finding", props)).toThrow(
        AnalyticsViolationError,
      );
      expect(recorder.events).toHaveLength(0);
      expect(recorder.violations).toHaveLength(1);
      expect(recorder.violations[0]).toMatchObject({ kind: "forbidden_key" });
      expect(recorder.violations[0]?.detail).toContain(key);
      expect(recorder.violations[0]?.detail).not.toContain("forbidden-value-sentinel");
      expect(String(recorder.violations[0])).not.toContain("forbidden-value-sentinel");
    }
  });

  it("rejects PII-looking values and invalid allowlisted property values at runtime", () => {
    const invalidPropsList: readonly AnonymousFunnelProps[] = [
      { ref: "github" } as unknown as AnonymousFunnelProps,
      { plan: "enterprise" } as unknown as AnonymousFunnelProps,
      { scanId: 12345 } as unknown as AnonymousFunnelProps,
      { scanId: "" } as unknown as AnonymousFunnelProps,
      { utmSource: "user@example.com" } as unknown as AnonymousFunnelProps,
      { utmCampaign: "line\nbreak" } as unknown as AnonymousFunnelProps,
      { utmMedium: null } as unknown as AnonymousFunnelProps,
    ];
    for (const props of invalidPropsList) {
      const recorder = createAnalyticsRecorder();
      expect(() => recorder.analytics.capture("scan_page_view", props)).toThrow(
        AnalyticsViolationError,
      );
      expect(recorder.events).toHaveLength(0);
      expect(recorder.violations).toHaveLength(1);
      expect(recorder.violations[0]?.kind).toMatch(/invalid_value|pii_value/);
    }

    const recorder = createAnalyticsRecorder();
    expect(() =>
      recorder.analytics.capture("scan_page_view", null as unknown as AnonymousFunnelProps),
    ).toThrow(AnalyticsViolationError);
    expect(recorder.violations[0]).toMatchObject({ kind: "invalid_props" });
  });

  it("keeps NoopAnalytics stateless and accepts catalog events without side effects", () => {
    const noop = new NoopAnalytics();
    expect(
      noop.capture("scan_page_view", {
        ref: "scan",
        scanId: "random-scan-id",
        utmSource: "newsletter",
        utmMedium: "email",
        utmCampaign: "launch",
      }),
    ).toBeUndefined();
    expect(noop.capture("paid", { plan: "pro" })).toBeUndefined();
    expect(
      Object.getOwnPropertyNames(NoopAnalytics.prototype).sort(),
    ).toEqual(["capture", "constructor"]);
  });

  it("wires NoopAnalytics in production and keeps PostHog out of packages and source", async () => {
    const workerMain = await readFile(
      path.join(workerRoot, "src/entrypoints/worker-main.ts"),
      "utf8",
    );
    expect(workerMain).toContain("NoopAnalytics");
    expect(workerMain).toMatch(/new NoopAnalytics\(\)/);

    const processJob = await readFile(
      path.join(workerRoot, "src/application/process-review-job.ts"),
      "utf8",
    );
    expect(processJob).toContain("readonly analytics: AnalyticsPort");

    const packageFiles = [
      "package.json",
      "apps/worker/package.json",
      "apps/web/package.json",
      "packages/rules/package.json",
    ];
    for (const packageFile of packageFiles) {
      const raw = await readFile(path.join(repoRoot, packageFile), "utf8");
      expect(raw, packageFile).not.toMatch(/posthog/i);
      expect(raw, packageFile).not.toMatch(/analytics-node/i);
    }

    const productionFiles = [
      ...(await listTypeScriptFiles(path.join(workerRoot, "src"))),
      ...(await listTypeScriptFiles(path.join(repoRoot, "apps/web/app"))),
      ...(await listTypeScriptFiles(path.join(repoRoot, "packages/rules/src"))),
    ];
    for (const file of productionFiles) {
      const text = await readFile(file, "utf8");
      const relative = path.relative(repoRoot, file);
      expect(text, relative).not.toMatch(/posthog/i);
      expect(text, relative).not.toMatch(/\bphc_[A-Za-z0-9]/);
      expect(text, relative).not.toMatch(/\bPOSTHOG_[A-Z0-9_]*/);
      expect(text, relative).not.toMatch(/\.capture\s*\(/);
    }

    const analyticsFiles = [
      "apps/worker/src/domain/analytics-types.ts",
      "apps/worker/src/ports/analytics-port.ts",
      "apps/worker/src/infrastructure/analytics/noop-analytics.ts",
    ];
    const forbiddenAnalyticsPatterns: readonly RegExp[] = [
      /\bfetch\s*\(/,
      /XMLHttpRequest/,
      /WebSocket/,
      /\bsendBeacon\b/,
      /node:(?:http|https|net|tls|dns|dgram)/,
      /from\s+["'](?:node:)?(?:http|https|net|tls|dns|dgram)["']/,
      /document\.cookie/,
      /localStorage/,
      /sessionStorage/,
      /autocapture/i,
      /session\s*replay/i,
      /geoip/i,
      /process\.env/,
      /\bapi[_-]?key\b/i,
      /\bphc_/,
    ];
    for (const analyticsFile of analyticsFiles) {
      const text = await readFile(path.join(repoRoot, analyticsFile), "utf8");
      for (const pattern of forbiddenAnalyticsPatterns) {
        expect(text, `${analyticsFile} matched ${String(pattern)}`).not.toMatch(pattern);
      }
    }
  });
});
