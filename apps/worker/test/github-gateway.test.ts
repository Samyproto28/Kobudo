import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { SafeAppError } from "../src/domain/error-codes.js";
import type { RepoPullRequestRef } from "../src/domain/review-types.js";
import {
  GitHubAppGateway,
  type GitHubHttpRequest,
  type GitHubHttpResponse,
  type GitHubHttpTransport,
} from "../src/infrastructure/github/github-app-gateway.js";
import { TestClock } from "./helpers.js";

const REF: RepoPullRequestRef = {
  installationId: 101,
  repositoryId: 202,
  repoFullName: "acme/demo",
  prNumber: 9,
};
const HEAD_SHA = "a".repeat(40);
const PR_URL = "https://github.com/acme/demo/pull/9";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const privateKeyBase64 = Buffer.from(privateKeyPem, "utf8").toString("base64");

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): GitHubHttpResponse {
  return { status, headers, bodyText: JSON.stringify(body) };
}

function makeGateway(
  transport: GitHubHttpTransport,
  clock = new TestClock(new Date("2026-12-23T12:00:00.000Z")),
): GitHubAppGateway {
  return new GitHubAppGateway({
    appId: "12345",
    privateKeyBase64,
    clock,
    http: transport,
    authRetryDelaysMs: [0, 0, 0],
  });
}

function verifyAppJwt(authorization: string | undefined, now: Date): void {
  if (authorization === undefined) throw new Error("missing authorization");
  expect(authorization.startsWith("Bearer ")).toBe(true);
  const jwt = authorization.slice("Bearer ".length);
  const parts = jwt.split(".");
  expect(parts).toHaveLength(3);
  const [encodedHeader, encodedPayload, signature] = parts;
  if (encodedHeader === undefined || encodedPayload === undefined || signature === undefined) {
    throw new Error("malformed jwt");
  }
  const header = JSON.parse(Buffer.from(encodedHeader, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
  const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
  expect(header).toMatchObject({ alg: "RS256", typ: "JWT" });
  const nowSeconds = Math.floor(now.getTime() / 1000);
  expect(payload).toMatchObject({
    iss: "12345",
    iat: nowSeconds - 60,
    exp: nowSeconds + 600,
  });
  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${encodedHeader}.${encodedPayload}`);
  expect(verifier.verify(publicKey, Buffer.from(signature, "base64url"))).toBe(true);
}

describe("GitHubAppGateway", () => {
  it("requests an installation token on demand per operation, paginates files and verifies JWT RS256", async () => {
    const clock = new TestClock(new Date("2026-12-23T12:00:00.000Z"));
    const tokens = ["ghs_token_first", "ghs_token_second"];
    let tokenCalls = 0;
    const requests: GitHubHttpRequest[] = [];
    const verifyAuth = (request: GitHubHttpRequest, expectedToken: string): void => {
      expect(request.headers.Authorization).toBe(`Bearer ${expectedToken}`);
      expect(request.headers.Accept).toBe("application/vnd.github+json");
      expect(request.headers["X-GitHub-Api-Version"]).toBe("2022-11-28");
      expect(typeof request.headers["User-Agent"]).toBe("string");
      expect((request.headers["User-Agent"] ?? "").length).toBeGreaterThan(0);
      expect(request.url).not.toContain(expectedToken);
      expect(request.body ?? "").not.toContain(expectedToken);
    };

    const transport: GitHubHttpTransport = async (request) => {
      requests.push(request);
      const url = new URL(request.url);

      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        tokenCalls += 1;
        expect(request.body).toBeUndefined();
        verifyAppJwt(request.headers.Authorization, clock.now());
        return jsonResponse(201, {
          token: tokens[tokenCalls - 1],
          expires_at: "2026-12-23T13:00:00Z",
        });
      }

      if (request.method === "GET" && url.pathname === "/repos/acme/demo/pulls/9") {
        verifyAuth(request, tokens[0] ?? "");
        return jsonResponse(200, { head: { sha: HEAD_SHA }, html_url: PR_URL });
      }

      if (request.method === "GET" && url.pathname === "/repos/acme/demo/pulls/9/files") {
        verifyAuth(request, tokens[0] ?? "");
        expect(url.searchParams.get("per_page")).toBe("100");
        if (url.searchParams.get("page") === "1") {
          return jsonResponse(
            200,
            [
              {
                filename: "src/auth.ts",
                patch: "@@ -0,0 +1 @@\n+eval(userInput);",
              },
            ],
            {
              link: '<https://api.github.com/repos/acme/demo/pulls/9/files?per_page=100&page=2>; rel="next"',
            },
          );
        }
        expect(url.searchParams.get("page")).toBe("2");
        return jsonResponse(200, [{ filename: "assets/logo.png" }]);
      }

      if (request.method === "PATCH" && url.pathname === "/repos/acme/demo/issues/comments/777") {
        verifyAuth(request, tokens[1] ?? "");
        expect(request.body).toBe(JSON.stringify({ body: "updated comment body" }));
        return jsonResponse(200, {
          id: 777,
          html_url: "https://github.com/acme/demo/pull/9#issuecomment-777",
        });
      }

      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport, clock);
    const consoleSpies = (["log", "info", "warn", "error"] as const).map((method) =>
      vi.spyOn(console, method),
    );

    const snapshot = await gateway.fetchPullRequest({ ref: REF });
    expect(snapshot).toEqual({
      ref: REF,
      headSha: HEAD_SHA,
      htmlUrl: PR_URL,
      files: [
        { path: "src/auth.ts", patch: "@@ -0,0 +1 @@\n+eval(userInput);" },
        { path: "assets/logo.png", patch: null },
      ],
    });
    expect(tokenCalls).toBe(1);
    expect(JSON.stringify(snapshot)).not.toContain(tokens[0]);
    expect(JSON.stringify(snapshot)).not.toContain(privateKeyBase64);

    const commentResult = await gateway.upsertReviewComment({
      ref: REF,
      existingCommentId: "777",
      presentation: { marker: "<!-- marker -->", body: "updated comment body" },
    });
    expect(commentResult).toEqual({
      commentId: "777",
      url: "https://github.com/acme/demo/pull/9#issuecomment-777",
    });
    expect(tokenCalls).toBe(2);
    expect(JSON.stringify(commentResult)).not.toContain(tokens[1]);
    expect(
      requests.some((request) => request.method === "GET" && request.url.includes("/issues/9/comments")),
    ).toBe(false);
    for (const request of requests) {
      expect(request.url).not.toContain(tokens[0] ?? "");
      expect(request.url).not.toContain(tokens[1] ?? "");
      expect(request.body ?? "").not.toContain(tokens[0] ?? "");
      expect(request.body ?? "").not.toContain(tokens[1] ?? "");
      expect(request.url).not.toContain(privateKeyBase64);
      expect(request.body ?? "").not.toContain(privateKeyBase64);
    }

    const logged = consoleSpies.some((spy) => spy.mock.calls.length > 0);
    for (const spy of consoleSpies) spy.mockRestore();
    expect(logged).toBe(false);
  });

  it("finds the hidden marker across comment pages and updates that comment", async () => {
    const token = "ghs_marker_token";
    let tokenCalls = 0;
    const requests: GitHubHttpRequest[] = [];
    const transport: GitHubHttpTransport = async (request) => {
      requests.push(request);
      const url = new URL(request.url);
      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        tokenCalls += 1;
        return jsonResponse(201, { token });
      }
      if (request.method === "GET" && url.pathname === "/repos/acme/demo/issues/9/comments") {
        expect(request.headers.Authorization).toBe(`Bearer ${token}`);
        if (url.searchParams.get("page") === "1") {
          return jsonResponse(
            200,
            [{ id: 111, body: "<!-- other marker -->", html_url: "https://example.test/111" }],
            {
              link: '<https://api.github.com/repos/acme/demo/issues/9/comments?per_page=100&page=2>; rel="next"',
            },
          );
        }
        expect(url.searchParams.get("page")).toBe("2");
        return jsonResponse(200, [
          {
            id: 555,
            body: "<!-- kobudo-security:review -->\nold body",
            html_url: "https://github.com/acme/demo/pull/9#issuecomment-555",
          },
        ]);
      }
      if (request.method === "PATCH" && url.pathname === "/repos/acme/demo/issues/comments/555") {
        expect(request.headers.Authorization).toBe(`Bearer ${token}`);
        expect(request.body).toBe(JSON.stringify({ body: "new marker body" }));
        return jsonResponse(200, {
          id: 555,
          html_url: "https://github.com/acme/demo/pull/9#issuecomment-555",
        });
      }
      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport);
    const result = await gateway.upsertReviewComment({
      ref: REF,
      existingCommentId: null,
      presentation: { marker: "<!-- kobudo-security:review -->", body: "new marker body" },
    });

    expect(result).toEqual({
      commentId: "555",
      url: "https://github.com/acme/demo/pull/9#issuecomment-555",
    });
    expect(tokenCalls).toBe(1);
    expect(typeof result.commentId).toBe("string");
    expect(
      requests.some(
        (request) => request.method === "POST" && request.url.endsWith("/issues/9/comments"),
      ),
    ).toBe(false);
    expect(
      requests.filter(
        (request) =>
          request.method === "GET" && request.url.includes("/issues/9/comments"),
      ),
    ).toHaveLength(2);
  });

  it("creates one comment when no existing id or marker is found and converts numeric ids to strings", async () => {
    const token = "ghs_create_token";
    let tokenCalls = 0;
    const requests: GitHubHttpRequest[] = [];
    const transport: GitHubHttpTransport = async (request) => {
      requests.push(request);
      const url = new URL(request.url);
      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        tokenCalls += 1;
        return jsonResponse(201, { token });
      }
      if (request.method === "GET" && url.pathname === "/repos/acme/demo/issues/9/comments") {
        return jsonResponse(200, []);
      }
      if (request.method === "POST" && url.pathname === "/repos/acme/demo/issues/9/comments") {
        expect(request.headers.Authorization).toBe(`Bearer ${token}`);
        expect(request.headers["Content-Type"]).toBe("application/json");
        expect(request.body).toBe(JSON.stringify({ body: "fresh body" }));
        return jsonResponse(201, {
          id: 888,
          html_url: "https://github.com/acme/demo/pull/9#issuecomment-888",
        });
      }
      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport);
    const result = await gateway.upsertReviewComment({
      ref: REF,
      existingCommentId: null,
      presentation: { marker: "<!-- kobudo-security:review -->", body: "fresh body" },
    });
    expect(result).toEqual({
      commentId: "888",
      url: "https://github.com/acme/demo/pull/9#issuecomment-888",
    });
    expect(typeof result.commentId).toBe("string");
    expect(tokenCalls).toBe(1);
    expect(requests.filter((request) => request.method === "PATCH")).toHaveLength(0);
    expect(
      requests.filter(
        (request) =>
          request.method === "POST" && request.url.endsWith("/issues/9/comments"),
      ),
    ).toHaveLength(1);
  });

  it("maps HTTP failures to safe codes without leaking bodies, headers or tokens", async () => {
    const token = "ghs_error_token";
    const bodySecret = "SERVER_BODY_SECRET_MUST_NOT_LEAK";
    const headerSecret = "SERVER_HEADER_SECRET_MUST_NOT_LEAK";
    const transport: GitHubHttpTransport = async (request) => {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/app/installations/")) {
        return jsonResponse(201, { token });
      }
      if (url.pathname === "/repos/acme/demo/pulls/9") {
        return jsonResponse(
          500,
          { message: bodySecret, token },
          { "x-server-secret": headerSecret },
        );
      }
      throw new Error(`unexpected request ${request.url}`);
    };

    const gateway = makeGateway(transport);
    let caught: unknown;
    try {
      await gateway.fetchPullRequest({ ref: REF });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SafeAppError);
    if (!(caught instanceof SafeAppError)) throw new Error("expected SafeAppError");
    expect(caught.code).toBe("github_unavailable");
    expect(caught.classification).toBe("transient");
    expect(caught.message).toBe("github_unavailable");
    const text = `${caught.message} ${String(caught)} ${JSON.stringify(caught)}`;
    expect(text).not.toContain(bodySecret);
    expect(text).not.toContain(headerSecret);
    expect(text).not.toContain(token);

    const notFoundTransport: GitHubHttpTransport = async (request) => {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/app/installations/")) {
        return jsonResponse(201, { token });
      }
      return jsonResponse(404, { message: bodySecret });
    };
    const notFoundGateway = makeGateway(notFoundTransport);
    let notFound: unknown;
    try {
      await notFoundGateway.fetchPullRequest({ ref: REF });
    } catch (error) {
      notFound = error;
    }
    expect(notFound).toBeInstanceOf(SafeAppError);
    if (notFound instanceof SafeAppError) {
      expect(notFound.code).toBe("github_not_found");
      expect(notFound.classification).toBe("permanent");
      expect(`${notFound.message} ${String(notFound)}`).not.toContain(bodySecret);
    }

    const authTransport: GitHubHttpTransport = async () => jsonResponse(401, { message: bodySecret });
    const authGateway = makeGateway(authTransport);
    let authError: unknown;
    try {
      await authGateway.fetchPullRequest({ ref: REF });
    } catch (error) {
      authError = error;
    }
    expect(authError).toBeInstanceOf(SafeAppError);
    if (authError instanceof SafeAppError) {
      expect(authError.code).toBe("github_auth_failed");
      expect(authError.classification).toBe("permanent");
      expect(`${authError.message} ${String(authError)}`).not.toContain(bodySecret);
    }
  });

  it("creates one human-readable Check run with installation token on demand", async () => {
    const token = "ghs_check_create_token";
    const externalId = `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_SHA}`;
    const clock = new TestClock(new Date("2026-12-23T12:00:00.000Z"));
    let tokenCalls = 0;
    const requests: GitHubHttpRequest[] = [];
    const transport: GitHubHttpTransport = async (request) => {
      requests.push(request);
      const url = new URL(request.url);
      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        tokenCalls += 1;
        expect(request.body).toBeUndefined();
        verifyAppJwt(request.headers.Authorization, clock.now());
        return jsonResponse(201, { token });
      }
      if (
        request.method === "GET" &&
        url.pathname === `/repos/acme/demo/commits/${HEAD_SHA}/check-runs`
      ) {
        expect(request.headers.Authorization).toBe(`Bearer ${token}`);
        expect(url.searchParams.get("check_name")).toBe("Kobudo Security");
        expect(url.searchParams.get("filter")).toBe("all");
        expect(url.searchParams.get("per_page")).toBe("100");
        expect(url.searchParams.get("page")).toBe("1");
        return jsonResponse(200, { total_count: 0, check_runs: [] });
      }
      if (request.method === "POST" && url.pathname === "/repos/acme/demo/check-runs") {
        expect(request.headers.Authorization).toBe(`Bearer ${token}`);
        expect(request.headers.Accept).toBe("application/vnd.github+json");
        expect(request.headers["X-GitHub-Api-Version"]).toBe("2022-11-28");
        expect(request.headers["Content-Type"]).toBe("application/json");
        const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
        expect(body).toMatchObject({
          name: "Kobudo Security",
          head_sha: HEAD_SHA,
          external_id: externalId,
          details_url: PR_URL,
          status: "in_progress",
          started_at: clock.now().toISOString(),
          output: {
            title: "Revisión de PR en curso",
            summary: "Kobudo Security está revisando el diff actual de este PR.",
          },
        });
        expect(body.conclusion).toBeUndefined();
        expect(body.actions).toBeUndefined();
        expect(Object.keys(body).sort()).toEqual(
          [
            "details_url",
            "external_id",
            "head_sha",
            "name",
            "output",
            "started_at",
            "status",
          ].sort(),
        );
        expect(Object.keys(body.output as Record<string, unknown>).sort()).toEqual([
          "summary",
          "title",
        ]);
        expect(request.url).not.toContain(token);
        expect(request.body ?? "").not.toContain(token);
        expect(request.body ?? "").not.toContain(privateKeyBase64);
        return jsonResponse(201, { id: 4321, name: "Kobudo Security" });
      }
      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport, clock);
    const consoleSpies = (["log", "info", "warn", "error"] as const).map((method) =>
      vi.spyOn(console, method),
    );

    const result = await gateway.upsertReviewCheck({
      ref: REF,
      headSha: HEAD_SHA,
      checkExternalId: externalId,
      existingCheckRunId: null,
      presentation: {
        status: "in_progress",
        title: "Revisión de PR en curso",
        summary: "Kobudo Security está revisando el diff actual de este PR.",
        detailsUrl: PR_URL,
      },
    });
    expect(result).toEqual({ checkRunId: "4321" });
    expect(typeof result.checkRunId).toBe("string");
    expect(tokenCalls).toBe(1);
    expect(
      requests.filter(
        (request) =>
          request.method === "GET" && request.url.includes("/check-runs"),
      ),
    ).toHaveLength(1);
    expect(
      requests.filter(
        (request) =>
          request.method === "POST" && request.url.endsWith("/check-runs"),
      ),
    ).toHaveLength(1);
    for (const request of requests) {
      expect(request.url).not.toContain(token);
      expect(request.body ?? "").not.toContain(token);
      expect(request.url).not.toContain(privateKeyBase64);
      expect(request.body ?? "").not.toContain(privateKeyBase64);
    }
    const logged = consoleSpies.some((spy) => spy.mock.calls.length > 0);
    for (const spy of consoleSpies) spy.mockRestore();
    expect(logged).toBe(false);
  });

  it("updates a Check run by persisted id without listing or creating another", async () => {
    const token = "ghs_check_update_token";
    const externalId = `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_SHA}`;
    const commentUrl = "https://github.com/acme/demo/pull/9#issuecomment-555";
    const reason = "No se encontró el Pull Request o su diff en GitHub.";
    const requests: GitHubHttpRequest[] = [];
    const transport: GitHubHttpTransport = async (request) => {
      requests.push(request);
      const url = new URL(request.url);
      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        return jsonResponse(201, { token });
      }
      if (request.method === "PATCH" && url.pathname === "/repos/acme/demo/check-runs/777") {
        expect(request.headers.Authorization).toBe(`Bearer ${token}`);
        const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
        expect(body).toMatchObject({
          name: "Kobudo Security",
          external_id: externalId,
          details_url: commentUrl,
          status: "completed",
          conclusion: "neutral",
          output: {
            title: "Inconcluso",
            summary: `La revisión del PR no pudo completarse. Motivo: ${reason}`,
          },
        });
        expect(body.actions).toBeUndefined();
        expect(body.head_sha).toBeUndefined();
        expect(Object.keys(body.output as Record<string, unknown>).sort()).toEqual([
          "summary",
          "title",
        ]);
        expect(request.url).not.toContain(token);
        expect(request.body ?? "").not.toContain(token);
        return jsonResponse(200, { id: 777, name: "Kobudo Security" });
      }
      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport);
    const result = await gateway.upsertReviewCheck({
      ref: REF,
      headSha: HEAD_SHA,
      checkExternalId: externalId,
      existingCheckRunId: "777",
      presentation: {
        status: "completed",
        conclusion: "neutral",
        title: "Inconcluso",
        summary: `La revisión del PR no pudo completarse. Motivo: ${reason}`,
        detailsUrl: commentUrl,
      },
    });

    expect(result).toEqual({ checkRunId: "777" });
    expect(typeof result.checkRunId).toBe("string");
    expect(
      requests.filter((request) => request.method === "GET").length,
    ).toBe(0);
    expect(
      requests.filter(
        (request) =>
          request.method === "POST" && !request.url.includes("/access_tokens"),
      ),
    ).toHaveLength(0);
  });

  it("finds an existing Check by external_id and head SHA across pages before updating it", async () => {
    const token = "ghs_check_find_token";
    const externalId = `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_SHA}`;
    let tokenCalls = 0;
    const requests: GitHubHttpRequest[] = [];
    const transport: GitHubHttpTransport = async (request) => {
      requests.push(request);
      const url = new URL(request.url);
      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        tokenCalls += 1;
        return jsonResponse(201, { token });
      }
      if (
        request.method === "GET" &&
        url.pathname === `/repos/acme/demo/commits/${HEAD_SHA}/check-runs`
      ) {
        expect(request.headers.Authorization).toBe(`Bearer ${token}`);
        expect(url.searchParams.get("check_name")).toBe("Kobudo Security");
        expect(url.searchParams.get("filter")).toBe("all");
        if (url.searchParams.get("page") === "1") {
          return jsonResponse(
            200,
            {
              total_count: 3,
              check_runs: [
                {
                  id: 111,
                  name: "Other Check",
                  head_sha: HEAD_SHA,
                  external_id: externalId,
                },
                {
                  id: 112,
                  name: "Kobudo Security",
                  head_sha: "b".repeat(40),
                  external_id: externalId,
                },
                {
                  id: 222,
                  name: "Kobudo Security",
                  head_sha: HEAD_SHA,
                  external_id: "kobudo-review:v1:other",
                },
              ],
            },
            {
              link: `<https://api.github.com/repos/acme/demo/commits/${HEAD_SHA}/check-runs?per_page=100&page=2>; rel="next"`,
            },
          );
        }
        expect(url.searchParams.get("page")).toBe("2");
        return jsonResponse(200, {
          total_count: 3,
          check_runs: [
            {
              id: 555,
              name: "Kobudo Security",
              head_sha: HEAD_SHA,
              external_id: externalId,
            },
          ],
        });
      }
      if (request.method === "PATCH" && url.pathname === "/repos/acme/demo/check-runs/555") {
        expect(request.headers.Authorization).toBe(`Bearer ${token}`);
        const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
        expect(body).toMatchObject({
          external_id: externalId,
          details_url: "https://github.com/acme/demo/pull/9#issuecomment-888",
          status: "completed",
          conclusion: "success",
          output: {
            title: "Revisión de PR sin hallazgos",
            summary: "Se revisó el diff actual (1 archivo revisado) sin hallazgos activos.",
          },
        });
        expect(body.actions).toBeUndefined();
        return jsonResponse(200, { id: 555, name: "Kobudo Security" });
      }
      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport);
    const result = await gateway.upsertReviewCheck({
      ref: REF,
      headSha: HEAD_SHA,
      checkExternalId: externalId,
      existingCheckRunId: null,
      presentation: {
        status: "completed",
        conclusion: "success",
        title: "Revisión de PR sin hallazgos",
        summary: "Se revisó el diff actual (1 archivo revisado) sin hallazgos activos.",
        detailsUrl: "https://github.com/acme/demo/pull/9#issuecomment-888",
      },
    });

    expect(result).toEqual({ checkRunId: "555" });
    expect(tokenCalls).toBe(1);
    expect(
      requests.filter(
        (request) =>
          request.method === "POST" && request.url.endsWith("/check-runs"),
      ),
    ).toHaveLength(0);
    expect(
      requests.filter(
        (request) =>
          request.method === "GET" && request.url.includes("/check-runs"),
      ),
    ).toHaveLength(2);
  });

  it("maps Check API failures to safe errors without leaking body, headers or token", async () => {
    const token = "ghs_check_error_token";
    const bodySecret = "CHECK_BODY_SECRET_MUST_NOT_LEAK";
    const headerSecret = "CHECK_HEADER_SECRET_MUST_NOT_LEAK";
    const transport: GitHubHttpTransport = async (request) => {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/app/installations/")) {
        return jsonResponse(201, { token });
      }
      if (url.pathname.includes("/check-runs")) {
        return jsonResponse(
          404,
          { message: bodySecret, token },
          { "x-secret": headerSecret },
        );
      }
      throw new Error(`unexpected request ${request.url}`);
    };

    const gateway = makeGateway(transport);
    let caught: unknown;
    try {
      await gateway.upsertReviewCheck({
        ref: REF,
        headSha: HEAD_SHA,
        checkExternalId: "kobudo-review:v1:error",
        existingCheckRunId: null,
        presentation: {
          status: "in_progress",
          title: "Revisión de PR en curso",
          summary: "Kobudo Security está revisando el diff actual de este PR.",
          detailsUrl: PR_URL,
        },
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SafeAppError);
    if (!(caught instanceof SafeAppError)) throw new Error("expected SafeAppError");
    expect(caught.code).toBe("github_not_found");
    expect(caught.classification).toBe("permanent");
    const text = `${caught.message} ${String(caught)} ${JSON.stringify(caught)}`;
    expect(text).not.toContain(bodySecret);
    expect(text).not.toContain(headerSecret);
    expect(text).not.toContain(token);
  });

  it("retries a transient installation token 401 with fresh auth material and does not leak the failure body", async () => {
    const bodySecret = "TRANSIENT_TOKEN_401_BODY_SECRET_MUST_NOT_LEAK";
    const secondToken = "ghs_token_transient_second";
    let tokenCalls = 0;
    const requests: GitHubHttpRequest[] = [];
    const transport: GitHubHttpTransport = async (request) => {
      requests.push(request);
      const url = new URL(request.url);
      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        tokenCalls += 1;
        expect(request.body).toBeUndefined();
        if (tokenCalls === 1) {
          return jsonResponse(401, { message: bodySecret });
        }
        return jsonResponse(201, { token: secondToken });
      }
      if (request.method === "GET" && url.pathname === "/repos/acme/demo/pulls/9") {
        expect(request.headers.Authorization).toBe(`Bearer ${secondToken}`);
        return jsonResponse(200, { head: { sha: HEAD_SHA }, html_url: PR_URL });
      }
      if (request.method === "GET" && url.pathname === "/repos/acme/demo/pulls/9/files") {
        expect(request.headers.Authorization).toBe(`Bearer ${secondToken}`);
        return jsonResponse(200, []);
      }
      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport);
    const snapshot = await gateway.fetchPullRequest({ ref: REF });

    expect(snapshot).toEqual({
      ref: REF,
      headSha: HEAD_SHA,
      htmlUrl: PR_URL,
      files: [],
    });
    expect(tokenCalls).toBe(2);
    expect(JSON.stringify(snapshot)).not.toContain(bodySecret);
    for (const request of requests) {
      expect(request.url).not.toContain(bodySecret);
      expect(request.body ?? "").not.toContain(bodySecret);
    }
  });

  it("retries an authenticated comment request after a transient 401 without duplicating the comment", async () => {
    const bodySecret = "COMMENT_API_401_BODY_SECRET_MUST_NOT_LEAK";
    const firstToken = "ghs_comment_token_first";
    const secondToken = "ghs_comment_token_second";
    let tokenCalls = 0;
    let createAttempts = 0;
    const storedComments: string[] = [];
    const requests: GitHubHttpRequest[] = [];
    const transport: GitHubHttpTransport = async (request) => {
      requests.push(request);
      const url = new URL(request.url);
      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        tokenCalls += 1;
        return jsonResponse(201, {
          token: tokenCalls === 1 ? firstToken : secondToken,
        });
      }
      if (request.method === "GET" && url.pathname === "/repos/acme/demo/issues/9/comments") {
        expect(request.headers.Authorization).toBe(
          `Bearer ${tokenCalls === 1 ? firstToken : secondToken}`,
        );
        return jsonResponse(
          200,
          storedComments.map((body, index) => ({
            id: 900 + index,
            body,
            html_url: `https://github.com/acme/demo/pull/9#issuecomment-${900 + index}`,
          })),
        );
      }
      if (request.method === "POST" && url.pathname === "/repos/acme/demo/issues/9/comments") {
        createAttempts += 1;
        expect(request.body).toBe(JSON.stringify({ body: "transient comment body" }));
        if (createAttempts === 1) {
          expect(request.headers.Authorization).toBe(`Bearer ${firstToken}`);
          return jsonResponse(401, { message: bodySecret });
        }
        expect(request.headers.Authorization).toBe(`Bearer ${secondToken}`);
        storedComments.push("transient comment body");
        return jsonResponse(201, {
          id: 888,
          html_url: "https://github.com/acme/demo/pull/9#issuecomment-888",
        });
      }
      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport);
    const result = await gateway.upsertReviewComment({
      ref: REF,
      existingCommentId: null,
      presentation: { marker: "<!-- marker -->", body: "transient comment body" },
    });

    expect(result).toEqual({
      commentId: "888",
      url: "https://github.com/acme/demo/pull/9#issuecomment-888",
    });
    expect(tokenCalls).toBe(2);
    expect(createAttempts).toBe(2);
    expect(storedComments).toEqual(["transient comment body"]);
    expect(JSON.stringify(result)).not.toContain(bodySecret);
    for (const request of requests) {
      expect(request.url).not.toContain(bodySecret);
      expect(request.body ?? "").not.toContain(bodySecret);
    }
  });

  it("retries an authenticated check run request after a transient 401 without duplicating the check run", async () => {
    const bodySecret = "CHECK_API_401_BODY_SECRET_MUST_NOT_LEAK";
    const firstToken = "ghs_check_token_first";
    const secondToken = "ghs_check_token_second";
    const externalId = `kobudo-review:v1:${REF.repositoryId}:${REF.prNumber}:${HEAD_SHA}`;
    let tokenCalls = 0;
    let createAttempts = 0;
    const storedChecks: Record<string, unknown>[] = [];
    const requests: GitHubHttpRequest[] = [];
    const transport: GitHubHttpTransport = async (request) => {
      requests.push(request);
      const url = new URL(request.url);
      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        tokenCalls += 1;
        return jsonResponse(201, {
          token: tokenCalls === 1 ? firstToken : secondToken,
        });
      }
      if (
        request.method === "GET" &&
        url.pathname === `/repos/acme/demo/commits/${HEAD_SHA}/check-runs`
      ) {
        expect(request.headers.Authorization).toBe(
          `Bearer ${tokenCalls === 1 ? firstToken : secondToken}`,
        );
        return jsonResponse(200, {
          total_count: storedChecks.length,
          check_runs: storedChecks.map((check, index) => ({
            id: 500 + index,
            ...check,
          })),
        });
      }
      if (request.method === "POST" && url.pathname === "/repos/acme/demo/check-runs") {
        createAttempts += 1;
        const body = JSON.parse(request.body ?? "{}") as Record<string, unknown>;
        expect(body.name).toBe("Kobudo Security");
        expect(body.external_id).toBe(externalId);
        expect(body.head_sha).toBe(HEAD_SHA);
        if (createAttempts === 1) {
          expect(request.headers.Authorization).toBe(`Bearer ${firstToken}`);
          return jsonResponse(401, { message: bodySecret });
        }
        expect(request.headers.Authorization).toBe(`Bearer ${secondToken}`);
        storedChecks.push(body);
        return jsonResponse(201, { id: 4321, name: "Kobudo Security" });
      }
      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport);
    const result = await gateway.upsertReviewCheck({
      ref: REF,
      headSha: HEAD_SHA,
      checkExternalId: externalId,
      existingCheckRunId: null,
      presentation: {
        status: "in_progress",
        title: "Revisión de PR en curso",
        summary: "Kobudo Security está revisando el diff actual de este PR.",
        detailsUrl: PR_URL,
      },
    });

    expect(result).toEqual({ checkRunId: "4321" });
    expect(tokenCalls).toBe(2);
    expect(createAttempts).toBe(2);
    expect(storedChecks).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain(bodySecret);
    for (const request of requests) {
      expect(request.url).not.toContain(bodySecret);
      expect(request.body ?? "").not.toContain(bodySecret);
    }
  });

  it("exhausts auth retries on persistent 401 and throws a permanent safe error without leaking secrets", async () => {
    const bodySecret = "PERSISTENT_401_BODY_SECRET_MUST_NOT_LEAK";
    const headerSecret = "PERSISTENT_401_HEADER_SECRET_MUST_NOT_LEAK";
    const token = "ghs_persistent_token";
    let tokenCalls = 0;
    let apiAttempts = 0;
    const transport: GitHubHttpTransport = async (request) => {
      const url = new URL(request.url);
      if (
        request.method === "POST" &&
        url.pathname === `/app/installations/${REF.installationId}/access_tokens`
      ) {
        tokenCalls += 1;
        return jsonResponse(201, { token });
      }
      if (request.method === "GET" && url.pathname === "/repos/acme/demo/pulls/9") {
        apiAttempts += 1;
        return jsonResponse(
          401,
          { message: bodySecret, token },
          { "x-secret": headerSecret },
        );
      }
      throw new Error(`unexpected request ${request.method} ${request.url}`);
    };

    const gateway = makeGateway(transport);
    let caught: unknown;
    try {
      await gateway.fetchPullRequest({ ref: REF });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(SafeAppError);
    if (!(caught instanceof SafeAppError)) throw new Error("expected SafeAppError");
    expect(caught.code).toBe("github_auth_failed");
    expect(caught.classification).toBe("permanent");
    expect(caught.message).toBe("github_auth_failed");
    expect(apiAttempts).toBe(4);
    expect(tokenCalls).toBe(4);
    const text = `${caught.message} ${String(caught)} ${JSON.stringify(caught)}`;
    expect(text).not.toContain(bodySecret);
    expect(text).not.toContain(headerSecret);
    expect(text).not.toContain(token);
    expect(text).not.toContain(privateKeyBase64);
  });
});
