import { createHash, randomUUID } from "node:crypto";
import type { GitHubTokenProvider } from "@github/copilot-sdk";
import type { CopilotCredential, ConnectionStore, PublicConnection } from "./connections.js";

const DEVICE_CODE_URL = "https://github.com/login/device/code";
const ACCESS_TOKEN_URL = "https://github.com/login/oauth/access_token";
const USER_URL = "https://api.github.com/user";
const REVOKE_URL = "https://api.github.com/applications";
const TOKEN_REFRESH_MARGIN_MS = 90 * 60_000;
export type CopilotOAuthConfiguration = Readonly<{ clientId?: string; clientSecret?: string }>;
export const DEFAULT_GITHUB_OAUTH_CLIENT_ID = "Ov23ctqiw5rENStSkhey";

export function copilotOAuthConfiguration(environment: NodeJS.ProcessEnv = process.env): CopilotOAuthConfiguration {
  return {
    clientId: environment.HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID ?? DEFAULT_GITHUB_OAUTH_CLIENT_ID,
    clientSecret: environment.HAPPYMACHINES_GITHUB_OAUTH_CLIENT_SECRET,
  };
}
type DeviceAttempt = {
  id: string; owner: string; clientId: string; deviceCode: string; userCode: string;
  verificationUri: string; expiresAt: number; intervalSeconds: number; nextPollAt: number;
  disconnectEpochs: Map<string, number>; status: "pending" | "exchanging" | "completed" | "cancelled" | "failed";
  error?: string; connectionId?: string; polling?: AbortController;
};
type DeviceCodeResponse = { device_code?: unknown; user_code?: unknown; verification_uri?: unknown;
  expires_in?: unknown; interval?: unknown; error?: unknown };
type DeviceTokenResponse = { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown;
  refresh_token_expires_in?: unknown; error?: unknown };
type GitHubUser = { id?: unknown; login?: unknown; name?: unknown };
type TokenTiming = { now: () => number };

export function copilotRuntimeEnvironment(home: string, source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const name of ["PATH", "SystemRoot", "WINDIR", "TMP", "TEMP", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE",
    "TERM", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS"]) {
    if (source[name] !== undefined) environment[name] = source[name];
  }
  for (const name of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) {
    const value = source[name];
    if (!value) continue;
    try {
      const proxy = new URL(value);
      if (["http:", "https:", "socks:", "socks4:", "socks4a:", "socks5:", "socks5h:"].includes(proxy.protocol) &&
        !proxy.username && !proxy.password && !proxy.search && !proxy.hash) environment[name] = value;
    } catch { /* Invalid proxy settings are not passed to runtime tools. */ }
  }
  for (const name of ["NO_PROXY", "no_proxy"]) {
    if (source[name] !== undefined) environment[name] = source[name];
  }
  environment.HOME = home;
  environment.USERPROFILE = home;
  return environment;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function safeResponseError(status: number): Error {
  return new Error(`GitHub sign-in request failed (${status}). Start a new sign-in or try again later.`);
}

type CopilotRefreshState = { refreshing: Map<string, Promise<string>>; rotatedDuringDisconnect: Map<string, CopilotCredential> };
const copilotRefreshStates = new WeakMap<ConnectionStore, CopilotRefreshState>();

export class CopilotSignIn {
  private readonly attempts = new Map<string, DeviceAttempt>();
  private readonly starting = new Map<string, { owner: string; cancelled: boolean; controller: AbortController }>();
  private readonly unknownCancellations = new Map<string, { owner: string; at: number }>();
  private readonly refreshState: CopilotRefreshState;

  constructor(private readonly store: ConnectionStore, private readonly configuration: CopilotOAuthConfiguration,
    private readonly fetcher: typeof fetch = fetch, private readonly timing: TokenTiming = { now: Date.now }) {
    let state = copilotRefreshStates.get(store);
    if (!state) {
      state = { refreshing: new Map(), rotatedDuringDisconnect: new Map() };
      copilotRefreshStates.set(store, state);
    }
    this.refreshState = state;
  }
  private get refreshing() { return this.refreshState.refreshing; }
  private get rotatedDuringDisconnect() { return this.refreshState.rotatedDuringDisconnect; }

  configured(): boolean {
    return typeof this.configuration.clientId === "string" && /^[A-Za-z0-9._-]+$/.test(this.configuration.clientId) &&
      this.configuration.clientId.length <= 256 &&
      (this.configuration.clientSecret === undefined ||
        typeof this.configuration.clientSecret === "string" && this.configuration.clientSecret.length <= 4096);
  }

  async start(owner: string, _storageConsent?: boolean, requestedId: string = randomUUID()): Promise<{
    attemptId: string; userCode: string; verificationUri: string; expiresAt: number; intervalSeconds: number;
  }> {
    if (!this.configured()) {
      console.error("GitHub sign-in unavailable: OAuth client ID is not configured.");
      throw new Error("GitHub sign-in is not available. Contact your server administrator.");
    }
    for (const [id, cancellation] of this.unknownCancellations) {
      if (this.timing.now() - cancellation.at > 30 * 60_000) this.unknownCancellations.delete(id);
    }
    if (this.attempts.has(requestedId) || this.starting.has(requestedId) || this.unknownCancellations.has(requestedId)) {
      throw new Error("This sign-in attempt is no longer available. Start a new sign-in.");
    }
    for (const [id, previous] of this.starting) {
      if (previous.owner === owner) {
        previous.cancelled = true;
        this.unknownCancellations.set(id, { owner, at: this.timing.now() });
        previous.controller.abort();
      }
    }
    const startup = { owner, cancelled: false, controller: new AbortController() };
    this.starting.set(requestedId, startup);
    try {
      for (const [id, attempt] of this.attempts) {
        if (this.timing.now() - attempt.expiresAt > 30 * 60_000) this.attempts.delete(id);
      }
      const response = await this.fetcher(DEVICE_CODE_URL, {
        method: "POST",
        signal: AbortSignal.any([startup.controller.signal, AbortSignal.timeout(10_000)]),
        headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: this.configuration.clientId!.trim(), scope: "read:user offline_access" })
      });
      if (!response.ok) throw safeResponseError(response.status);
      const result = await response.json() as DeviceCodeResponse;
      if (typeof result.device_code !== "string" || result.device_code.length < 10 || result.device_code.length > 4096 ||
        /\s/.test(result.device_code) || typeof result.user_code !== "string" ||
        !/^[A-Za-z0-9-]{4,32}$/.test(result.user_code) ||
        typeof result.verification_uri !== "string" || typeof result.expires_in !== "number" ||
        !Number.isFinite(result.expires_in) || result.expires_in < 60 || result.expires_in > 86_400) {
        if (result.error === "device_flow_disabled") {
          console.error("GitHub sign-in unavailable: device flow is disabled for the configured OAuth app.");
          throw new Error("GitHub sign-in is not available. Contact your server administrator.");
        }
        throw new Error("GitHub returned an incomplete device authorization response.");
      }
      const verificationUri = new URL(result.verification_uri);
      if (verificationUri.protocol !== "https:" || verificationUri.hostname !== "github.com" || verificationUri.port ||
        verificationUri.pathname !== "/login/device" ||
        verificationUri.username || verificationUri.password || verificationUri.search || verificationUri.hash) {
        throw new Error("GitHub returned an unsupported device verification URL.");
      }
      const intervalSeconds = typeof result.interval === "number" && Number.isFinite(result.interval)
        ? Math.max(1, Math.min(60, Math.ceil(result.interval))) : 5;
      const attempt: DeviceAttempt = {
        id: requestedId, owner, clientId: this.configuration.clientId!.trim(), deviceCode: result.device_code,
        userCode: result.user_code, verificationUri: verificationUri.toString(),
        expiresAt: this.timing.now() + result.expires_in * 1000, intervalSeconds,
        nextPollAt: this.timing.now() + intervalSeconds * 1000, disconnectEpochs: this.store.epochs(),
        status: "pending"
      };
      await this.store.serialize(() => {
        if (startup.cancelled) throw new Error("GitHub sign-in was cancelled.");
        for (const previous of this.attempts.values()) {
          if (previous.owner === owner && (previous.status === "pending" || previous.status === "exchanging")) {
            previous.status = "cancelled";
            previous.deviceCode = "";
            previous.polling?.abort();
          }
        }
        this.attempts.set(attempt.id, attempt);
      });
      return { attemptId: attempt.id, userCode: attempt.userCode, verificationUri: attempt.verificationUri,
        expiresAt: attempt.expiresAt, intervalSeconds: attempt.intervalSeconds };
    } finally {
      if (this.starting.get(requestedId) === startup) this.starting.delete(requestedId);
    }
  }

  async poll(owner: string, id: string): Promise<{ status: "pending" | "completed" | "cancelled" | "failed";
    retryAfterMs?: number; connectionId?: string; error?: string; connections?: PublicConnection[] }> {
    const attempt = this.requireAttempt(owner, id);
    if (attempt.connectionId) return { status: "completed", connectionId: attempt.connectionId,
      connections: this.store.list(), ...(attempt.error ? { error: attempt.error } : {}) };
    if (attempt.status === "cancelled") return { status: "cancelled" };
    if (attempt.status === "failed") return { status: "failed", error: attempt.error };
    if (this.timing.now() >= attempt.expiresAt) {
      attempt.status = "failed";
      attempt.deviceCode = "";
      attempt.error = "The device code expired. Start a new sign-in.";
      attempt.polling?.abort();
      return { status: "failed", error: attempt.error };
    }
    if (attempt.polling) return { status: "pending", retryAfterMs: attempt.intervalSeconds * 1000 };
    const wait = attempt.nextPollAt - this.timing.now();
    if (wait > 0) return { status: "pending", retryAfterMs: wait };
    const controller = new AbortController();
    attempt.polling = controller;
    attempt.nextPollAt = this.timing.now() + attempt.intervalSeconds * 1000;
    const stopped = (): { status: "cancelled" | "failed"; error?: string } | undefined => {
      if (attempt.status === "cancelled") return { status: "cancelled" };
      if (attempt.status === "failed") return { status: "failed", error: attempt.error };
      if (this.timing.now() >= attempt.expiresAt || controller.signal.aborted) {
        attempt.status = "failed";
        attempt.deviceCode = "";
        attempt.error = this.timing.now() >= attempt.expiresAt
          ? "The device code expired. Start a new sign-in." : "GitHub sign-in was interrupted. Start a new sign-in.";
        return { status: "failed", error: attempt.error };
      }
      return undefined;
    };
    try {
      const response = await this.fetcher(ACCESS_TOKEN_URL, {
        method: "POST",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: attempt.clientId, device_code: attempt.deviceCode,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code" })
      });
      const afterFetch = stopped();
      if (afterFetch) return afterFetch;
      if (!response.ok) throw safeResponseError(response.status);
      const result = await response.json() as DeviceTokenResponse;
      this.store.registerCredentialTokens({ accessToken: result.access_token, refreshToken: result.refresh_token });
      const afterBody = stopped();
      if (afterBody) return afterBody;
      if (result.error === "authorization_pending") return { status: "pending", retryAfterMs: attempt.intervalSeconds * 1000 };
      if (result.error === "slow_down") {
        attempt.intervalSeconds = Math.min(attempt.intervalSeconds + 5, 60);
        attempt.nextPollAt = this.timing.now() + attempt.intervalSeconds * 1000;
        return { status: "pending", retryAfterMs: attempt.intervalSeconds * 1000 };
      }
      if (result.error === "expired_token") {
        attempt.status = "failed";
        attempt.deviceCode = "";
        attempt.error = "The device code expired. Start a new sign-in.";
        return { status: "failed", error: attempt.error };
      }
      if (result.error === "access_denied") {
        attempt.status = "cancelled";
        attempt.deviceCode = "";
        return { status: "cancelled" };
      }
      if (typeof result.access_token !== "string" || result.access_token.length < 20 || result.access_token.length > 4096 ||
        /\s/.test(result.access_token) || typeof result.refresh_token !== "string" ||
        result.refresh_token.length < 20 || result.refresh_token.length > 4096 || /\s/.test(result.refresh_token) ||
        typeof result.expires_in !== "number" || typeof result.refresh_token_expires_in !== "number" ||
        !Number.isFinite(result.expires_in) || result.expires_in <= 3600 ||
        result.expires_in > 365 * 24 * 60 * 60 || !Number.isFinite(result.refresh_token_expires_in) ||
        result.refresh_token_expires_in <= 0 || result.refresh_token_expires_in > 365 * 24 * 60 * 60) {
        attempt.status = "failed";
        console.error("GitHub sign-in failed: expiring access or refresh credentials were not returned; check OAuth app support for offline_access.");
        attempt.error = "GitHub sign-in could not be completed. Try again or contact your server administrator.";
        return { status: "failed", error: attempt.error };
      }
      attempt.status = "exchanging";
      const userResponse = await this.fetcher(USER_URL, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        headers: { accept: "application/vnd.github+json", authorization: `Bearer ${result.access_token}`,
          "x-github-api-version": "2022-11-28" }
      });
      if (!userResponse.ok) throw new Error(`Could not verify the GitHub account (${userResponse.status}). Start a new sign-in.`);
      const user = await userResponse.json() as GitHubUser;
      if ((typeof user.id !== "number" && typeof user.id !== "string") ||
        !/^\d+$/.test(String(user.id)) || typeof user.login !== "string" ||
        !/^[a-zA-Z0-9-]{1,39}$/.test(user.login)) {
        throw new Error("GitHub returned invalid account identity metadata.");
      }
      const subject = String(user.id);
      const accountId = createHash("sha256").update(`${attempt.clientId}:${subject}`).digest("hex").slice(0, 24);
      const credential: CopilotCredential = {
        id: accountId, provider: "copilot", clientId: attempt.clientId, subject, login: user.login,
        ...(typeof user.name === "string" ? { name: user.name.slice(0, 100) } : {}),
        accessToken: result.access_token, refreshToken: result.refresh_token,
        expiresAt: this.timing.now() + result.expires_in * 1000,
        refreshExpiresAt: this.timing.now() + result.refresh_token_expires_in * 1000,
        updatedAt: this.timing.now()
      };
      await this.store.saveCopilot(credential, undefined, () => {
        if (attempt.status !== "exchanging") throw new Error("Copilot sign-in was cancelled.");
        if (this.timing.now() >= attempt.expiresAt) throw new Error("The device code expired before sign-in completed.");
        if (this.store.epoch(accountId) !== (attempt.disconnectEpochs.get(accountId) ?? 0)) {
          throw new Error("This Copilot account was disconnected during sign-in. Start again.");
        }
      }, () => {
        attempt.status = "completed";
        attempt.deviceCode = "";
        attempt.connectionId = accountId;
      }, error => {
        attempt.deviceCode = "";
        if (attempt.status === "completed") {
          attempt.error = "The account was saved, but directory sync failed; durability is unconfirmed.";
        } else if (attempt.status === "cancelled" || attempt.status === "failed") {
          return;
        } else {
          attempt.status = "failed";
          attempt.error = this.timing.now() >= attempt.expiresAt
            ? "The device code expired before sign-in completed."
            : error instanceof Error && error.message === "This Copilot account was disconnected during sign-in. Start again."
              ? error.message
            : "Could not save the GitHub account. Start a new sign-in.";
        }
      });
      return { status: "completed", connectionId: accountId, connections: this.store.list() };
    } catch (error) {
      if (attempt.status === "completed") return { status: "completed", connectionId: attempt.connectionId,
        connections: this.store.list(), ...(attempt.error ? { error: attempt.error } : {}) };
      if (attempt.status === "exchanging" && !controller.signal.aborted) {
        attempt.status = "failed";
        attempt.deviceCode = "";
        attempt.error = error instanceof Error ? error.message : "Copilot sign-in could not be completed.";
      }
      if (controller.signal.aborted && attempt.status === "cancelled") return { status: "cancelled" };
      if (attempt.status === "failed") return { status: "failed", error: attempt.error };
      throw error;
    } finally {
      if (attempt.polling === controller) attempt.polling = undefined;
    }
  }

  async cancel(owner: string, id: string): Promise<{ status: "cancelled" | "completed" | "failed" | "unknown";
    connectionId?: string; error?: string }> {
    const attempt = this.attempts.get(id);
    if (!attempt) {
      const startup = this.starting.get(id);
      if (startup) {
        if (startup.owner !== owner) throw new Error("Sign-in attempt not found for this client.");
        startup.cancelled = true;
        this.unknownCancellations.set(id, { owner, at: this.timing.now() });
        startup.controller.abort();
        return { status: "cancelled" };
      }
      const previous = this.unknownCancellations.get(id);
      if (previous && previous.owner !== owner) throw new Error("Sign-in attempt not found for this client.");
      this.unknownCancellations.set(id, { owner, at: this.timing.now() });
      return { status: "unknown" };
    }
    if (attempt.owner !== owner) throw new Error("Sign-in attempt not found for this client.");
    return this.store.serialize(() => {
      if (attempt.status === "completed") return { status: "completed" as const, connectionId: attempt.connectionId,
        ...(attempt.error ? { error: attempt.error } : {}) };
      if (attempt.status === "failed") return { status: "failed" as const, error: attempt.error };
      attempt.status = "cancelled";
      attempt.deviceCode = "";
      attempt.polling?.abort();
      return { status: "cancelled" as const };
    });
  }

  private requireAttempt(owner: string, id: string): DeviceAttempt {
    const attempt = this.attempts.get(id);
    if (!attempt || attempt.owner !== owner) throw new Error("Sign-in attempt not found for this client.");
    return attempt;
  }

  tokenProvider(id: string): GitHubTokenProvider {
    return async ({ host }) => {
      if (host.replace(/^https:\/\//i, "").replace(/\/+$/, "").toLocaleLowerCase() !== "github.com") {
        throw new Error("This Copilot account is only connected to github.com.");
      }
      const token = await this.accessToken(id);
      if (this.store.isDisconnecting(id)) throw new Error("This Copilot account is being disconnected.");
      const credential = this.store.getCopilot(id);
      if (!credential) throw new Error("The Copilot account is disconnected.");
      const expiresIn = Math.floor((credential.expiresAt - this.timing.now()) / 1000);
      if (expiresIn <= 3600) throw new Error("The Copilot access token could not be refreshed before it expires. Reconnect the account.");
      return { kind: "token", accessToken: token, expiresIn };
    };
  }

  async accessToken(id: string): Promise<string> {
    if (this.store.isDisconnecting(id)) throw new Error("This Copilot account is being disconnected.");
    const credential = this.store.getCopilot(id);
    if (!credential) throw new Error("The Copilot account is disconnected.");
    if (credential.expiresAt - this.timing.now() > TOKEN_REFRESH_MARGIN_MS) {
      if (this.store.isDisconnecting(id)) throw new Error("This Copilot account is being disconnected.");
      return credential.accessToken;
    }
    const inFlight = this.refreshing.get(id);
    if (inFlight) {
      const token = await inFlight;
      if (this.store.isDisconnecting(id)) throw new Error("This Copilot account is being disconnected.");
      return token;
    }
    const refresh = this.refresh(id, credential);
    this.refreshing.set(id, refresh);
    try {
      const token = await refresh;
      if (this.store.isDisconnecting(id)) throw new Error("This Copilot account is being disconnected.");
      return token;
    }
    finally { if (this.refreshing.get(id) === refresh) this.refreshing.delete(id); }
  }

  private async refresh(id: string, credential: CopilotCredential): Promise<string> {
    if (credential.refreshExpiresAt <= this.timing.now()) throw new Error("The GitHub refresh token expired. Reconnect the Copilot account.");
    const epoch = this.store.epoch(id);
    const response = await this.fetcher(ACCESS_TOKEN_URL, {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: credential.clientId,
        grant_type: "refresh_token", refresh_token: credential.refreshToken })
    });
    if (!response.ok) throw safeResponseError(response.status);
    const result = await response.json() as DeviceTokenResponse;
    this.store.registerCredentialTokens({ accessToken: result.access_token, refreshToken: result.refresh_token });
    if (typeof result.access_token !== "string" || result.access_token.length < 20 || result.access_token.length > 4096 ||
      /\s/.test(result.access_token) || typeof result.refresh_token !== "string" ||
      result.refresh_token.length < 20 || result.refresh_token.length > 4096 || /\s/.test(result.refresh_token) ||
      typeof result.expires_in !== "number" || typeof result.refresh_token_expires_in !== "number" ||
      !Number.isFinite(result.expires_in) || !Number.isFinite(result.refresh_token_expires_in) ||
      result.expires_in <= 3600 || result.expires_in > 365 * 24 * 60 * 60 ||
      result.refresh_token_expires_in <= 0 || result.refresh_token_expires_in > 365 * 24 * 60 * 60) {
      throw new Error("GitHub did not return valid refreshed credentials. Reconnect the Copilot account.");
    }
    const refreshed: CopilotCredential = { ...credential, accessToken: result.access_token, refreshToken: result.refresh_token,
      expiresAt: this.timing.now() + result.expires_in * 1000,
      refreshExpiresAt: this.timing.now() + result.refresh_token_expires_in * 1000, updatedAt: this.timing.now() };
    this.rotatedDuringDisconnect.set(id, refreshed);
    await this.store.saveCopilot(refreshed, undefined, () => {
      if (this.store.epoch(id) !== epoch || this.store.isDisconnecting(id)) {
        throw new Error("The Copilot account was disconnected while refreshing.");
      }
      const current = this.store.getCopilot(id);
      if (!current || current.subject !== credential.subject || current.refreshToken !== credential.refreshToken) {
        throw new Error("The Copilot account changed while credentials were refreshing. Try again.");
      }
    }, () => this.rotatedDuringDisconnect.delete(id));
    return refreshed.accessToken;
  }

  async selectModel(id: string, model: string, loadModels: () => Promise<{ id: string }[]>,
    commit: () => Promise<void>): Promise<void> {
    const token = await this.accessToken(id);
    const epoch = await this.store.serialize(() => {
      const credential = this.store.getCopilot(id);
      if (!credential || this.store.isDisconnecting(id) || credential.accessToken !== token) {
        throw new Error("The selected Copilot account changed. Review it and try again.");
      }
      return this.store.epoch(id);
    });
    const models = await loadModels();
    if (!models.some(item => item.id === model)) throw new Error("The selected model is no longer available for this account.");
    await this.store.serialize(async () => {
      const credential = this.store.getCopilot(id);
      if (!credential || this.store.isDisconnecting(id) || this.store.epoch(id) !== epoch || credential.accessToken !== token) {
        throw new Error("The selected Copilot account changed while validating the model. Review it and try again.");
      }
      await commit();
    });
  }

  async revoke(id: string): Promise<boolean> {
    const pending = this.refreshing.get(id);
    if (pending) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([pending, new Promise(resolve => {
          timer = setTimeout(resolve, 12_000);
        })]);
      }
      catch { /* Continue with whichever credential was committed or rotated. */ }
      finally { if (timer) clearTimeout(timer); }
    }
    const credential = this.rotatedDuringDisconnect.get(id) ?? this.store.getCopilot(id);
    if (!credential || !this.configuration.clientSecret) return false;
    const authorization = Buffer.from(`${credential.clientId}:${this.configuration.clientSecret}`).toString("base64");
    try {
      const response = await this.fetcher(`${REVOKE_URL}/${encodeURIComponent(credential.clientId)}/grant`, {
        method: "DELETE", signal: AbortSignal.timeout(10_000),
        headers: { accept: "application/vnd.github+json", authorization: `Basic ${authorization}`,
          "content-type": "application/json", "x-github-api-version": "2022-11-28" },
        body: JSON.stringify({ access_token: credential.accessToken })
      });
      return response.status === 204;
    } catch { return false; }
    finally { this.rotatedDuringDisconnect.delete(id); }
  }

  endDisconnect(id: string): void {
    this.rotatedDuringDisconnect.delete(id);
  }
}
