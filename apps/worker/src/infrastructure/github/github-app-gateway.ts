import { createSign } from "node:crypto";
import { SafeAppError } from "../../domain/error-codes.js";
import type { CheckPresentation } from "../../domain/review-formatters.js";
import type {
  CheckRunId,
  CommentId,
  HeadSha,
  PullRequestSnapshot,
  RepoPullRequestRef,
} from "../../domain/review-types.js";
import type { GitHubGateway } from "../../ports/github-gateway.js";
import type { Clock } from "../../ports/clock.js";

export interface GitHubHttpRequest {
  readonly method: "GET" | "POST" | "PATCH";
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}

export interface GitHubHttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly bodyText: string;
}

export type GitHubHttpTransport = (request: GitHubHttpRequest) => Promise<GitHubHttpResponse>;

export interface GitHubAppGatewayOptions {
  readonly appId: string;
  readonly privateKeyBase64: string;
  readonly clock: Clock;
  readonly http?: GitHubHttpTransport;
  readonly baseUrl?: string;
  readonly authRetryDelaysMs?: readonly number[];
}

const API_VERSION = "2022-11-28";
const USER_AGENT = "kobudo-worker";
const CHECK_NAME = "Kobudo Security";
const MAX_FILES = 3000;
const FILES_PER_PAGE = 100;
const MAX_COMMENT_PAGES = 100;
const MAX_CHECK_RUN_PAGES = 100;
const DEFAULT_AUTH_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000];

const defaultHttpTransport: GitHubHttpTransport = async (request) => {
  const response = await fetch(request.url, {
    method: request.method,
    headers: request.headers,
    ...(request.body === undefined ? {} : { body: request.body }),
  });
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  return {
    status: response.status,
    headers,
    bodyText: await response.text(),
  };
};

export class GitHubAppGateway implements GitHubGateway {
  private readonly appId: string;
  private readonly privateKeyPem: string;
  private readonly clock: Clock;
  private readonly http: GitHubHttpTransport;
  private readonly baseUrl: string;
  private readonly authRetryDelaysMs: readonly number[];

  constructor(options: GitHubAppGatewayOptions) {
    this.appId = options.appId;
    this.privateKeyPem = Buffer.from(options.privateKeyBase64, "base64").toString("utf8");
    this.clock = options.clock;
    this.http = options.http ?? defaultHttpTransport;
    this.baseUrl = (options.baseUrl ?? "https://api.github.com").replace(/\/+$/, "");
    this.authRetryDelaysMs = options.authRetryDelaysMs ?? DEFAULT_AUTH_RETRY_DELAYS_MS;
  }

  async fetchPullRequest(input: { readonly ref: RepoPullRequestRef }): Promise<PullRequestSnapshot> {
    return this.withAuthRetry(() => this.fetchPullRequestOnce(input));
  }

  private async fetchPullRequestOnce(input: {
    readonly ref: RepoPullRequestRef;
  }): Promise<PullRequestSnapshot> {
    const { ref } = input;
    const installationToken = await this.requestInstallationToken(ref.installationId);
    const repoPath = repositoryPath(ref.repoFullName);
    const pullUrl = `${this.baseUrl}/repos/${repoPath}/pulls/${ref.prNumber}`;
    const pullResponse = await this.requestWithToken({
      method: "GET",
      url: pullUrl,
      token: installationToken,
    });
    const pullJson = parseJson(pullResponse);
    if (!isRecord(pullJson) || !isRecord(pullJson.head) || typeof pullJson.head.sha !== "string" || pullJson.head.sha.length === 0) {
      throw new SafeAppError("github_permanent_error", "permanent");
    }
    if (typeof pullJson.html_url !== "string" || pullJson.html_url.length === 0) {
      throw new SafeAppError("github_permanent_error", "permanent");
    }

    const files: { readonly path: string; readonly patch: string | null }[] = [];
    for (let page = 1; page <= Math.ceil(MAX_FILES / FILES_PER_PAGE); page++) {
      const filesUrl = `${this.baseUrl}/repos/${repoPath}/pulls/${ref.prNumber}/files?per_page=${FILES_PER_PAGE}&page=${page}`;
      const filesResponse = await this.requestWithToken({
        method: "GET",
        url: filesUrl,
        token: installationToken,
      });
      const filesJson = parseJson(filesResponse);
      if (!Array.isArray(filesJson)) {
        throw new SafeAppError("github_permanent_error", "permanent");
      }
      for (const item of filesJson) {
        if (!isRecord(item) || typeof item.filename !== "string" || item.filename.length === 0) {
          throw new SafeAppError("github_permanent_error", "permanent");
        }
        files.push({
          path: item.filename,
          patch: typeof item.patch === "string" ? item.patch : null,
        });
        if (files.length >= MAX_FILES) break;
      }
      if (files.length >= MAX_FILES || !hasNextPage(filesJson.length, filesResponse.headers)) {
        break;
      }
    }

    return {
      ref,
      headSha: pullJson.head.sha,
      htmlUrl: pullJson.html_url,
      files,
    };
  }

  async upsertReviewComment(input: {
    readonly ref: RepoPullRequestRef;
    readonly existingCommentId: CommentId | null;
    readonly presentation: { readonly marker: string; readonly body: string };
  }): Promise<{ readonly commentId: CommentId; readonly url: string }> {
    return this.withAuthRetry(() => this.upsertReviewCommentOnce(input));
  }

  private async upsertReviewCommentOnce(input: {
    readonly ref: RepoPullRequestRef;
    readonly existingCommentId: CommentId | null;
    readonly presentation: { readonly marker: string; readonly body: string };
  }): Promise<{ readonly commentId: CommentId; readonly url: string }> {
    const { ref, existingCommentId, presentation } = input;
    const installationToken = await this.requestInstallationToken(ref.installationId);
    const repoPath = repositoryPath(ref.repoFullName);

    const found =
      existingCommentId !== null
        ? { commentId: existingCommentId, url: null as string | null }
        : await this.findCommentByMarker({
            installationToken,
            repoPath,
            prNumber: ref.prNumber,
            marker: presentation.marker,
          });

    if (found !== null) {
      const url = `${this.baseUrl}/repos/${repoPath}/issues/comments/${encodeURIComponent(found.commentId)}`;
      const response = await this.requestWithToken({
        method: "PATCH",
        url,
        token: installationToken,
        body: JSON.stringify({ body: presentation.body }),
      });
      return this.commentResultFrom(response, ref, found.commentId, found.url);
    }

    const createUrl = `${this.baseUrl}/repos/${repoPath}/issues/${ref.prNumber}/comments`;
    const response = await this.requestWithToken({
      method: "POST",
      url: createUrl,
      token: installationToken,
      body: JSON.stringify({ body: presentation.body }),
    });
    return this.commentResultFrom(response, ref, null, null);
  }

  async upsertReviewCheck(input: {
    readonly ref: RepoPullRequestRef;
    readonly headSha: HeadSha;
    readonly checkExternalId: string;
    readonly existingCheckRunId: CheckRunId | null;
    readonly presentation: CheckPresentation;
  }): Promise<{ readonly checkRunId: CheckRunId }> {
    return this.withAuthRetry(() => this.upsertReviewCheckOnce(input));
  }

  private async upsertReviewCheckOnce(input: {
    readonly ref: RepoPullRequestRef;
    readonly headSha: HeadSha;
    readonly checkExternalId: string;
    readonly existingCheckRunId: CheckRunId | null;
    readonly presentation: CheckPresentation;
  }): Promise<{ readonly checkRunId: CheckRunId }> {
    const { ref, headSha, checkExternalId, existingCheckRunId, presentation } = input;
    const installationToken = await this.requestInstallationToken(ref.installationId);
    const repoPath = repositoryPath(ref.repoFullName);

    const existingId =
      existingCheckRunId ??
      (await this.findCheckRunId({
        installationToken,
        repoPath,
        headSha,
        checkExternalId,
      }));

    if (existingId === null) {
      const response = await this.requestWithToken({
        method: "POST",
        url: `${this.baseUrl}/repos/${repoPath}/check-runs`,
        token: installationToken,
        body: JSON.stringify(
          this.checkBody({
            mode: { kind: "create", headSha },
            checkExternalId,
            presentation,
          }),
        ),
      });
      return { checkRunId: checkRunIdFromResponse(response) };
    }

    const response = await this.requestWithToken({
      method: "PATCH",
      url: `${this.baseUrl}/repos/${repoPath}/check-runs/${encodeURIComponent(existingId)}`,
      token: installationToken,
      body: JSON.stringify(
        this.checkBody({
          mode: { kind: "update" },
          checkExternalId,
          presentation,
        }),
      ),
    });
    return { checkRunId: checkRunIdFromResponse(response) };
  }

  private async findCheckRunId(input: {
    readonly installationToken: string;
    readonly repoPath: string;
    readonly headSha: HeadSha;
    readonly checkExternalId: string;
  }): Promise<CheckRunId | null> {
    for (let page = 1; page <= MAX_CHECK_RUN_PAGES; page++) {
      const url = `${this.baseUrl}/repos/${input.repoPath}/commits/${encodeURIComponent(input.headSha)}/check-runs?check_name=${encodeURIComponent(CHECK_NAME)}&filter=all&per_page=${FILES_PER_PAGE}&page=${page}`;
      const response = await this.requestWithToken({
        method: "GET",
        url,
        token: input.installationToken,
      });
      const json = parseJson(response);
      if (!isRecord(json) || !Array.isArray(json.check_runs)) {
        throw new SafeAppError("github_permanent_error", "permanent");
      }
      for (const item of json.check_runs) {
        if (!isRecord(item)) continue;
        if (item.name !== CHECK_NAME) continue;
        if (item.external_id !== input.checkExternalId) continue;
        if (item.head_sha !== input.headSha) continue;
        const id = parseApiId(item.id);
        if (id === null) {
          throw new SafeAppError("github_permanent_error", "permanent");
        }
        return id;
      }
      if (!hasNextPage(json.check_runs.length, response.headers)) return null;
    }
    return null;
  }

  private checkBody(input: {
    readonly mode:
      | { readonly kind: "create"; readonly headSha: HeadSha }
      | { readonly kind: "update" };
    readonly checkExternalId: string;
    readonly presentation: CheckPresentation;
  }): Record<string, unknown> {
    const { mode, presentation } = input;
    const nowIso = this.clock.now().toISOString();
    const body: Record<string, unknown> = {
      name: CHECK_NAME,
      ...(mode.kind === "create" ? { head_sha: mode.headSha, started_at: nowIso } : {}),
      external_id: input.checkExternalId,
      details_url: presentation.detailsUrl,
      status: presentation.status,
      output: { title: presentation.title, summary: presentation.summary },
    };
    if (presentation.status === "completed") {
      if (presentation.conclusion === undefined) {
        throw new SafeAppError("internal_error", "permanent");
      }
      body.conclusion = presentation.conclusion;
      body.completed_at = nowIso;
    }
    return body;
  }

  private async findCommentByMarker(input: {
    readonly installationToken: string;
    readonly repoPath: string;
    readonly prNumber: number;
    readonly marker: string;
  }): Promise<{ readonly commentId: CommentId; readonly url: string | null } | null> {
    for (let page = 1; page <= MAX_COMMENT_PAGES; page++) {
      const url = `${this.baseUrl}/repos/${input.repoPath}/issues/${input.prNumber}/comments?per_page=${FILES_PER_PAGE}&page=${page}`;
      const response = await this.requestWithToken({
        method: "GET",
        url,
        token: input.installationToken,
      });
      const json = parseJson(response);
      if (!Array.isArray(json)) {
        throw new SafeAppError("github_permanent_error", "permanent");
      }
      for (const item of json) {
        if (!isRecord(item) || typeof item.body !== "string") continue;
        if (!item.body.includes(input.marker)) continue;
        const commentId = parseApiId(item.id);
        if (commentId === null) {
          throw new SafeAppError("github_permanent_error", "permanent");
        }
        const commentUrl =
          typeof item.html_url === "string" && item.html_url.length > 0 ? item.html_url : null;
        return { commentId, url: commentUrl };
      }
      if (!hasNextPage(json.length, response.headers)) return null;
    }
    return null;
  }

  private commentResultFrom(
    response: GitHubHttpResponse,
    ref: RepoPullRequestRef,
    fallbackCommentId: CommentId | null,
    fallbackUrl: string | null,
  ): { readonly commentId: CommentId; readonly url: string } {
    const json = parseJson(response);
    if (!isRecord(json)) {
      throw new SafeAppError("github_permanent_error", "permanent");
    }
    const responseId = parseApiId(json.id);
    const commentId = responseId ?? fallbackCommentId;
    if (commentId === null) {
      throw new SafeAppError("github_permanent_error", "permanent");
    }
    const responseUrl =
      typeof json.html_url === "string" && json.html_url.length > 0 ? json.html_url : null;
    const url =
      responseUrl ??
      fallbackUrl ??
      `https://github.com/${ref.repoFullName}/pull/${ref.prNumber}#issuecomment-${commentId}`;
    return { commentId, url };
  }

  private async withAuthRetry<T>(operation: () => Promise<T>): Promise<T> {
    let attempt = 0;
    for (;;) {
      try {
        return await operation();
      } catch (error) {
        if (!(error instanceof SafeAppError) || error.code !== "github_auth_failed") {
          throw error;
        }
        const delayMs = this.authRetryDelaysMs[attempt];
        if (delayMs === undefined) {
          throw error;
        }
        attempt += 1;
        await sleep(delayMs);
      }
    }
  }

  private async requestInstallationToken(installationId: number): Promise<string> {
    const jwt = this.createAppJwt();
    const response = await this.sendRequest({
      method: "POST",
      url: `${this.baseUrl}/app/installations/${installationId}/access_tokens`,
      headers: apiHeaders(`Bearer ${jwt}`, false),
    });
    if (!isSuccess(response.status)) {
      throw mapHttpError(response);
    }
    const json = parseJson(response);
    if (!isRecord(json) || typeof json.token !== "string" || json.token.length === 0) {
      throw new SafeAppError("github_auth_failed", "permanent");
    }
    return json.token;
  }

  private createAppJwt(): string {
    const nowSeconds = Math.floor(this.clock.now().getTime() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ iat: nowSeconds - 60, exp: nowSeconds + 600, iss: this.appId }),
    ).toString("base64url");
    const signingInput = `${header}.${payload}`;
    try {
      const signature = createSign("RSA-SHA256")
        .update(signingInput)
        .sign(this.privateKeyPem, "base64url");
      return `${signingInput}.${signature}`;
    } catch {
      throw new SafeAppError("github_auth_failed", "permanent");
    }
  }

  private async requestWithToken(input: {
    readonly method: "GET" | "POST" | "PATCH";
    readonly url: string;
    readonly token: string;
    readonly body?: string;
  }): Promise<GitHubHttpResponse> {
    const request: GitHubHttpRequest =
      input.body === undefined
        ? {
            method: input.method,
            url: input.url,
            headers: apiHeaders(`Bearer ${input.token}`, false),
          }
        : {
            method: input.method,
            url: input.url,
            headers: apiHeaders(`Bearer ${input.token}`, true),
            body: input.body,
          };
    const response = await this.sendRequest(request);
    if (!isSuccess(response.status)) {
      throw mapHttpError(response);
    }
    return response;
  }

  private async sendRequest(request: GitHubHttpRequest): Promise<GitHubHttpResponse> {
    try {
      return await this.http(request);
    } catch {
      throw new SafeAppError("github_unavailable", "transient");
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function apiHeaders(authorization: string, includeJsonContentType: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": API_VERSION,
    "User-Agent": USER_AGENT,
    Authorization: authorization,
  };
  if (includeJsonContentType) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

function repositoryPath(repoFullName: string): string {
  const parts = repoFullName.split("/");
  if (parts.length !== 2) {
    throw new SafeAppError("github_permanent_error", "permanent");
  }
  const owner = parts[0];
  const repo = parts[1];
  if (owner === undefined || repo === undefined || owner.length === 0 || repo.length === 0) {
    throw new SafeAppError("github_permanent_error", "permanent");
  }
  return `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

function parseJson(response: GitHubHttpResponse): unknown {
  try {
    return JSON.parse(response.bodyText) as unknown;
  } catch {
    throw new SafeAppError("github_unavailable", "transient");
  }
}

function checkRunIdFromResponse(response: GitHubHttpResponse): CheckRunId {
  const json = parseJson(response);
  if (!isRecord(json)) {
    throw new SafeAppError("github_permanent_error", "permanent");
  }
  const id = parseApiId(json.id);
  if (id === null) {
    throw new SafeAppError("github_permanent_error", "permanent");
  }
  return id;
}

function isSuccess(status: number): boolean {
  return status >= 200 && status < 300;
}

function mapHttpError(response: GitHubHttpResponse): SafeAppError {
  const status = response.status;
  if (status === 429) return new SafeAppError("github_rate_limited", "transient");
  if (status === 408) return new SafeAppError("github_unavailable", "transient");
  if (status === 401) return new SafeAppError("github_auth_failed", "permanent");
  if (status === 403) {
    const remaining = getHeader(response.headers, "x-ratelimit-remaining");
    const retryAfter = getHeader(response.headers, "retry-after");
    if (remaining === "0" || retryAfter !== undefined) {
      return new SafeAppError("github_rate_limited", "transient");
    }
    return new SafeAppError("github_auth_failed", "permanent");
  }
  if (status === 404) return new SafeAppError("github_not_found", "permanent");
  if (status >= 500) return new SafeAppError("github_unavailable", "transient");
  return new SafeAppError("github_permanent_error", "permanent");
}

function getHeader(
  headers: Readonly<Record<string, string>>,
  name: string,
): string | undefined {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) return value;
  }
  return undefined;
}

function hasNextPage(itemCount: number, headers: Readonly<Record<string, string>>): boolean {
  const link = getHeader(headers, "link");
  if (link !== undefined && link.length > 0) {
    return /rel="next"/i.test(link);
  }
  return itemCount >= FILES_PER_PAGE;
}

function parseApiId(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    return value;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
