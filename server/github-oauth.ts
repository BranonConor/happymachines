import { createHash, randomUUID } from "node:crypto";
import { ConnectionStore, type GitHubOAuthRegistration } from "./connections.js";
import type { CopilotOAuthConfiguration } from "./copilot-auth.js";
import type { GitHubSecretStore } from "./github-keychain.js";

const DEVICE = "https://github.com/login/device/code";
const TOKEN = "https://github.com/login/oauth/access_token";
const USER = "https://api.github.com/user";
const scopes = "repo read:user offline_access";
type Credential = GitHubOAuthRegistration & {
  accessToken: string; refreshToken?: string; expiresAt?: number; refreshExpiresAt?: number;
};
type Attempt = {
  id: string; owner: string; epoch: number; state: "pending" | "completed" | "cancelled" | "failed";
  code: string; expiresAt: number; interval: number; nextPoll: number; controller: AbortController;
  operation?: Promise<unknown>; error?: string;
  timer?: ReturnType<typeof setTimeout>;
};
export type GitHubDeviceAttempt = {
  attemptId: string; userCode: string; verificationUri: string; expiresAt: number; intervalSeconds: number;
};
export class GitHubIdentityError extends Error {}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("GitHub returned an invalid response.");
  return value as Record<string, unknown>;
}
function token(value: unknown): value is string {
  return typeof value === "string" && value.length >= 20 && value.length <= 4096 && !/\s/.test(value);
}
function validLogin(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(value);
}

export class GitHubRepositorySignIn {
  private attempts = new Map<string, Attempt>();
  private epoch = 0;
  private refreshing?: Promise<Credential>;
  constructor(private readonly store: ConnectionStore, private readonly secrets: GitHubSecretStore,
    private readonly config: CopilotOAuthConfiguration, private readonly fetcher: typeof fetch = fetch,
    private readonly now = Date.now) {
    this.store.registerCredentialTokens({ token: config.clientSecret });
  }
  configured() {
    return typeof this.config.clientId === "string" && /^[A-Za-z0-9._-]{1,256}$/.test(this.config.clientId);
  }
  registered() { return !!this.store.gitHubOAuth(); }
  authorizationEpoch() { return this.epoch; }
  private reference() {
    return createHash("sha256").update(`${this.store.hostId()}:github-repositories`).digest("hex");
  }
  private async request(url: string, body: URLSearchParams, signal?: AbortSignal) {
    let response: Response;
    try {
      response = await this.fetcher(url, { method: "POST",
        headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
        body, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) });
    } catch { throw new Error("GitHub sign-in could not reach the server. Try again."); }
    if (!response.ok) throw new Error(`GitHub sign-in failed (${response.status}). Try again.`);
    try { return record(await response.json()); }
    catch { throw new Error("GitHub returned an invalid sign-in response. Try again."); }
  }
  async start(owner: string, id: string = randomUUID()): Promise<GitHubDeviceAttempt> {
    if (!this.configured()) throw new Error("GitHub browser sign-in is not configured. Contact your server administrator.");
    if (this.refreshing) throw new Error("GitHub authorization is being checked. Wait for it to finish or disconnect before reconnecting.");
    if (this.attempts.has(id)) throw new Error("This sign-in attempt has ended. Try again.");
    if (this.registered() && !this.store.gitHubCapability().disabled && !this.store.gitHubRefreshPending()) {
      throw new Error("Disconnect the current GitHub account before connecting another.");
    }
    for (const previous of this.attempts.values()) {
      if (previous.state === "pending" && this.now() >= previous.expiresAt) {
        previous.state = "failed"; previous.code = ""; previous.controller.abort();
      }
      if (previous.state === "pending") {
        throw new Error("A browser is already connecting GitHub. Cancel that attempt before trying again.");
      }
    }
    for (const [key, value] of this.attempts) {
      if (value.state !== "pending" && this.now() - value.expiresAt > 30 * 60_000) this.attempts.delete(key);
    }
    if (this.attempts.size >= 20) throw new Error("Too many GitHub sign-in attempts. Try again later.");
    const attempt: Attempt = { id, owner, epoch: this.epoch, state: "pending", code: "",
      expiresAt: this.now() + 15 * 60_000, interval: 5, nextPoll: 0, controller: new AbortController() };
    this.attempts.set(id, attempt);
    this.scheduleExpiry(attempt);
    const work = (async () => {
      await this.secrets.probe();
      this.guard(attempt);
      if (this.store.gitHubCapability().disabled || this.store.gitHubRefreshPending()) {
        await this.secrets.remove(this.reference());
        await this.store.saveGitHubOAuth(undefined);
        this.guard(attempt);
      }
      const data = await this.request(DEVICE, new URLSearchParams({ client_id: this.config.clientId!, scope: scopes }),
        attempt.controller.signal);
      this.guard(attempt);
      if (!token(data.device_code) || typeof data.user_code !== "string" || !/^[A-Za-z0-9-]{4,32}$/.test(data.user_code) ||
        data.verification_uri !== "https://github.com/login/device" || typeof data.expires_in !== "number" ||
        !Number.isFinite(data.expires_in) || data.expires_in < 60 || data.expires_in > 3600) {
        throw new Error("GitHub device sign-in is unavailable. Check that device flow is enabled for the OAuth app.");
      }
      attempt.code = data.device_code;
      attempt.expiresAt = this.now() + data.expires_in * 1000;
      this.scheduleExpiry(attempt);
      attempt.interval = typeof data.interval === "number" && Number.isFinite(data.interval) ?
        Math.max(1, Math.min(60, Math.ceil(data.interval))) : 5;
      attempt.nextPoll = this.now() + attempt.interval * 1000;
      return { attemptId: id, userCode: data.user_code, verificationUri: data.verification_uri,
        expiresAt: attempt.expiresAt, intervalSeconds: attempt.interval };
    })();
    attempt.operation = work;
    try { return await work; }
    catch (error) {
      if (attempt.state !== "cancelled") { attempt.state = "failed"; attempt.error = error instanceof Error ? error.message : "Could not connect GitHub."; }
      attempt.code = "";
      throw new Error(attempt.state === "cancelled" ? "GitHub sign-in cancelled." : attempt.error);
    } finally { attempt.operation = undefined; if (attempt.state !== "pending") clearTimeout(attempt.timer); }
  }
  private scheduleExpiry(attempt: Attempt) {
    clearTimeout(attempt.timer);
    attempt.timer = setTimeout(() => {
      if (attempt.state !== "pending") return;
      attempt.state = "failed"; attempt.code = ""; attempt.error = "GitHub code expired. Try again.";
      attempt.controller.abort();
    }, Math.max(1, attempt.expiresAt - this.now()));
    attempt.timer.unref();
  }
  private guard(attempt: Attempt) {
    if (attempt.state !== "pending" || attempt.epoch !== this.epoch || attempt.controller.signal.aborted) {
      throw new Error("GitHub sign-in cancelled.");
    }
    if (this.now() >= attempt.expiresAt) throw new Error("GitHub code expired. Try again.");
  }
  private require(owner: string, id: string) {
    const attempt = this.attempts.get(id);
    if (!attempt || attempt.owner !== owner) throw new Error("GitHub sign-in expired or restarted. Try again.");
    return attempt;
  }
  async poll(owner: string, id: string): Promise<{ status: Attempt["state"]; retryAfterMs?: number; error?: string }> {
    const attempt = this.require(owner, id);
    if (attempt.epoch !== this.epoch) return { status: "cancelled" };
    if (attempt.state !== "pending") return { status: attempt.state, ...(attempt.error ? { error: attempt.error } : {}) };
    if (attempt.operation) return { status: "pending", retryAfterMs: attempt.interval * 1000 };
    if (this.now() < attempt.nextPoll) return { status: "pending", retryAfterMs: attempt.nextPoll - this.now() };
    const work = this.exchange(attempt);
    attempt.operation = work;
    try { return await work; } finally { attempt.operation = undefined; if (attempt.state !== "pending") clearTimeout(attempt.timer); }
  }
  private async exchange(attempt: Attempt): Promise<{ status: Attempt["state"]; retryAfterMs?: number; error?: string }> {
    let credential: Credential | undefined;
    let wrote = false;
    try {
      this.guard(attempt);
      attempt.nextPoll = this.now() + attempt.interval * 1000;
      const data = await this.request(TOKEN, new URLSearchParams({ client_id: this.config.clientId!,
        device_code: attempt.code, grant_type: "urn:ietf:params:oauth:grant-type:device_code" }), attempt.controller.signal);
      this.store.registerCredentialTokens({ accessToken: data.access_token, refreshToken: data.refresh_token });
      // Retain a returned token for cleanup even if cancellation won the exchange race.
      if (token(data.access_token)) credential = { reference: this.reference(), clientId: this.config.clientId!,
        subject: "", login: "", accessToken: data.access_token, ...(token(data.refresh_token) ? { refreshToken: data.refresh_token } : {}) };
      this.guard(attempt);
      if (data.error === "authorization_pending" || data.error === "slow_down") {
        if (data.error === "slow_down") attempt.interval = Math.min(60, attempt.interval + 5);
        attempt.nextPoll = this.now() + attempt.interval * 1000;
        return { status: "pending", retryAfterMs: attempt.interval * 1000 };
      }
      if (data.error === "access_denied") { attempt.state = "cancelled"; attempt.code = ""; return { status: "cancelled" }; }
      if (data.error === "expired_token") throw new Error("GitHub code expired. Try again.");
      if (!credential) throw new Error("GitHub did not return a supported access token. Try again.");
      if (data.refresh_token !== undefined || data.expires_in !== undefined) {
        if (!token(data.refresh_token) || typeof data.expires_in !== "number" || !Number.isFinite(data.expires_in) ||
          data.expires_in <= 0 || data.expires_in > 365 * 86400 ||
          typeof data.refresh_token_expires_in !== "number" || !Number.isFinite(data.refresh_token_expires_in) ||
          data.refresh_token_expires_in <= 0 || data.refresh_token_expires_in > 365 * 86400) {
          throw new Error("GitHub token expiration is unsupported. Check OAuth app configuration.");
        }
        credential.expiresAt = this.now() + data.expires_in * 1000;
        credential.refreshExpiresAt = this.now() + data.refresh_token_expires_in * 1000;
      }
      const identity = await this.identity(credential.accessToken, attempt.controller.signal);
      credential.subject = identity.subject; credential.login = identity.login;
      this.guard(attempt);
      wrote = true;
      await this.secrets.write(credential.reference, JSON.stringify(credential));
      if (await this.secrets.read(credential.reference) !== JSON.stringify(credential)) throw new Error("GitHub Keychain verification failed.");
      this.guard(attempt);
      const { reference, clientId, subject, login } = credential;
      await this.store.saveGitHubOAuth({ reference, clientId, subject, login }, () => this.guard(attempt));
      this.guard(attempt);
      attempt.state = "completed"; attempt.code = "";
      return { status: "completed" };
    } catch (error) {
      let cleanup = "";
      if (credential) {
        const revoked = await this.revoke(credential);
        if (!revoked) cleanup = " Remove HappyMachines access in GitHub Settings if you approved consent.";
        if (wrote) {
          try { await this.secrets.remove(credential.reference); }
          catch { cleanup += " Keychain cleanup failed; unlock Keychain and disconnect again."; }
          if (this.store.gitHubOAuth()?.reference === credential.reference) {
            try { await this.store.saveGitHubCapability(true); }
            catch { cleanup += " Saving local disconnect failed; repair server storage before reconnecting."; }
          }
        }
      }
      attempt.code = "";
      if (attempt.state !== "cancelled") attempt.state = "failed";
      attempt.error = this.store.outputRedactor.finish(`${error instanceof Error ? error.message : "Could not connect GitHub."}${cleanup}`);
      return { status: attempt.state, error: attempt.error };
    }
  }
  async cancel(owner: string, id: string) {
    const existing = this.attempts.get(id);
    if (!existing) {
      if (this.attempts.size >= 20) throw new Error("Too many GitHub sign-in attempts. Try again later.");
      this.attempts.set(id, { id, owner, epoch: this.epoch, state: "cancelled", code: "",
        expiresAt: this.now(), interval: 5, nextPoll: 0, controller: new AbortController() });
      return { status: "cancelled" as const };
    }
    const attempt = this.require(owner, id);
    if (attempt.state === "completed") return { status: "completed" as const };
    attempt.state = "cancelled"; attempt.code = ""; attempt.controller.abort();
    clearTimeout(attempt.timer);
    if (attempt.operation) {
      try { await attempt.operation; }
      catch { /* The cancelled start reports its own failure to its caller. */ }
    }
    return { status: "cancelled" as const, ...(attempt.error ? { error: attempt.error } : {}) };
  }
  private async identity(accessToken: string, signal?: AbortSignal) {
    let response: Response;
    try {
      response = await this.fetcher(USER, { headers: { accept: "application/vnd.github+json",
        authorization: `Bearer ${accessToken}`, "x-github-api-version": "2022-11-28" },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) });
    } catch { throw new Error("GitHub account could not be checked. Try again."); }
    if (response.status === 401) throw new GitHubIdentityError("GitHub authorization expired. Reconnect.");
    if (!response.ok) throw new Error(`GitHub account could not be checked (${response.status}). Try again.`);
    if (!(response.headers.get("x-oauth-scopes") ?? "").split(/[,\s]+/).includes("repo")) {
      throw new GitHubIdentityError("Repository permission was not granted. Reconnect and approve repository access.");
    }
    let user: Record<string, unknown>;
    try { user = record(await response.json()); }
    catch { throw new Error("GitHub returned invalid account metadata."); }
    if (!validLogin(user.login) || typeof user.id !== "number" || !Number.isSafeInteger(user.id) || user.id <= 0) {
      throw new Error("GitHub account identity could not be verified.");
    }
    return { login: user.login, subject: String(user.id) };
  }
  private async credential(): Promise<Credential> {
    const saved = this.store.gitHubOAuth();
    if (!saved || this.store.gitHubCapability().disabled) throw new GitHubIdentityError("Connect GitHub first.");
    if (this.store.gitHubRefreshPending()) throw new GitHubIdentityError("GitHub token refresh outcome is uncertain. Reconnect; do not retry the old credential.");
    if (saved.reference !== this.reference() || !validLogin(saved.login) || !/^\d+$/.test(saved.subject) ||
      !/^[A-Za-z0-9._-]{1,256}$/.test(saved.clientId)) throw new GitHubIdentityError("GitHub account reference is invalid. Disconnect and reconnect.");
    const raw = await this.secrets.read(saved.reference);
    if (!raw) throw new GitHubIdentityError("GitHub Keychain entry is missing. Reconnect.");
    let value: Record<string, unknown>;
    try { value = record(JSON.parse(raw)); }
    catch { throw new GitHubIdentityError("GitHub Keychain record is invalid. Disconnect and reconnect."); }
    this.store.registerCredentialTokens({ accessToken: value.accessToken, refreshToken: value.refreshToken });
    if (Object.entries(saved).some(([key, item]) => value[key] !== item) || !token(value.accessToken) ||
      (value.refreshToken !== undefined && !token(value.refreshToken)) ||
      (value.expiresAt !== undefined && (typeof value.expiresAt !== "number" || !Number.isFinite(value.expiresAt))) ||
      (value.refreshExpiresAt !== undefined && (typeof value.refreshExpiresAt !== "number" || !Number.isFinite(value.refreshExpiresAt)))) {
      throw new GitHubIdentityError("GitHub Keychain identity is invalid. Disconnect and reconnect.");
    }
    return { ...saved, accessToken: value.accessToken, ...(token(value.refreshToken) ? { refreshToken: value.refreshToken } : {}),
      ...(typeof value.expiresAt === "number" ? { expiresAt: value.expiresAt } : {}),
      ...(typeof value.refreshExpiresAt === "number" ? { refreshExpiresAt: value.refreshExpiresAt } : {}) };
  }
  private async current(): Promise<Credential> {
    if (this.refreshing) return this.refreshing;
    const epoch = this.epoch;
    // Publish the owner promise before any asynchronous Keychain read.
    const work = Promise.resolve().then(async () => {
      const credential = await this.credential();
      if (epoch !== this.epoch || this.store.gitHubCapability().disabled) throw new Error("GitHub disconnected.");
      if (!credential.expiresAt || credential.expiresAt > this.now() + 60_000) return credential;
      if (!credential.refreshToken || !credential.refreshExpiresAt || credential.refreshExpiresAt <= this.now()) {
        throw new GitHubIdentityError("GitHub authorization expired. Reconnect.");
      }
      await this.store.saveGitHubRefreshPending(true, () => {
        if (epoch !== this.epoch || this.store.gitHubCapability().disabled) throw new Error("GitHub disconnected.");
      });
      if (epoch !== this.epoch || this.store.gitHubCapability().disabled) throw new Error("GitHub disconnected.");
      let next: Credential | undefined;
      try {
      const data = await this.request(TOKEN, new URLSearchParams({ client_id: credential.clientId,
        refresh_token: credential.refreshToken, grant_type: "refresh_token" }));
      this.store.registerCredentialTokens({ accessToken: data.access_token, refreshToken: data.refresh_token });
      if (!token(data.access_token) || !token(data.refresh_token) || typeof data.expires_in !== "number" ||
        !Number.isFinite(data.expires_in) || data.expires_in <= 0 || data.expires_in > 365 * 86400 ||
        typeof data.refresh_token_expires_in !== "number" || !Number.isFinite(data.refresh_token_expires_in) ||
        data.refresh_token_expires_in <= 0 || data.refresh_token_expires_in > 365 * 86400) {
        if (token(data.access_token)) {
          await this.revoke({ ...credential, accessToken: data.access_token });
          await this.store.saveGitHubCapability(true);
        }
        throw new GitHubIdentityError("GitHub token could not be refreshed. Reconnect.");
      }
      next = { ...credential, accessToken: data.access_token, refreshToken: data.refresh_token,
        expiresAt: this.now() + data.expires_in * 1000, refreshExpiresAt: this.now() + data.refresh_token_expires_in * 1000 };
        const identity = await this.identity(next.accessToken);
        if (identity.subject !== credential.subject || identity.login !== credential.login) throw new GitHubIdentityError("GitHub account changed. Reconnect.");
        if (epoch !== this.epoch || this.store.gitHubCapability().disabled) throw new Error("GitHub disconnected.");
        await this.secrets.write(next.reference, JSON.stringify(next));
        if (await this.secrets.read(next.reference) !== JSON.stringify(next)) throw new Error("Refreshed GitHub token could not be saved securely.");
        if (epoch !== this.epoch || this.store.gitHubCapability().disabled) {
          await this.secrets.remove(next.reference);
          throw new Error("GitHub disconnected.");
        }
        await this.store.saveGitHubRefreshPending(false, () => {
          if (epoch !== this.epoch || this.store.gitHubCapability().disabled) throw new Error("GitHub disconnected.");
        });
        return next;
      } catch (error) {
        const revoked = next ? await this.revoke(next) : false;
        await this.store.saveGitHubCapability(true);
        throw new GitHubIdentityError(`Refreshed GitHub credentials could not be committed securely. The refresh outcome is uncertain; reconnect instead of retrying.${revoked ? "" :
          " Remove HappyMachines access in GitHub Settings if needed."}`);
      }
    });
    this.refreshing = work;
    try { return await work; } finally { if (this.refreshing === work) this.refreshing = undefined; }
  }
  async verify() {
    const epoch = this.epoch;
    const credential = await this.current();
    const identity = await this.identity(credential.accessToken);
    if (identity.subject !== credential.subject || identity.login !== credential.login) throw new GitHubIdentityError("GitHub account changed. Disconnect and reconnect.");
    if (epoch !== this.epoch || this.store.gitHubCapability().disabled) throw new Error("GitHub disconnected.");
    return identity;
  }
  async accessToken() {
    const epoch = this.epoch;
    const credential = await this.current();
    if (epoch !== this.epoch || this.store.gitHubCapability().disabled) throw new Error("GitHub disconnected.");
    return credential.accessToken;
  }
  async create(input: { owner: string; name: string; description: string; visibility: "private" | "public" }, login: string,
    active: () => boolean = () => true) {
    const epoch = this.epoch;
    const accessToken = await this.accessToken();
    if (epoch !== this.epoch || !active()) throw new Error("GitHub action cancelled. No repository was created.");
    const path = input.owner.toLowerCase() === login.toLowerCase() ? "/user/repos" : `/orgs/${input.owner}/repos`;
    const response = await this.fetcher(`https://api.github.com${path}`, { method: "POST",
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${accessToken}`,
        "content-type": "application/json", "x-github-api-version": "2022-11-28" },
      body: JSON.stringify({ name: input.name, description: input.description, private: input.visibility === "private", auto_init: true }),
      signal: AbortSignal.timeout(30_000) });
    if (response.status !== 201) throw new Error(`GitHub repository creation failed (${response.status}). Inspect GitHub before retrying.`);
    const data = record(await response.json());
    return { nameWithOwner: data.full_name, url: data.html_url, isPrivate: data.private };
  }
  async repositoryMetadata(fullName: string): Promise<unknown | undefined> {
    if (!this.registered()) return undefined;
    await this.verify();
    const accessToken = await this.accessToken();
    const response = await this.fetcher(`https://api.github.com/repos/${fullName}`, {
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${accessToken}`, "x-github-api-version": "2022-11-28" },
      signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`GitHub repository lookup failed (${response.status}). No project access was granted.`);
    try { return await response.json(); }
    catch { throw new Error("GitHub returned invalid repository metadata."); }
  }
  private async revoke(credential: Credential): Promise<boolean> {
    if (!this.config.clientSecret) return false;
    try {
      const response = await this.fetcher(`https://api.github.com/applications/${credential.clientId}/token`, {
        method: "DELETE", headers: { authorization: `Basic ${Buffer.from(`${credential.clientId}:${this.config.clientSecret}`).toString("base64")}`,
          accept: "application/vnd.github+json", "content-type": "application/json" },
        body: JSON.stringify({ access_token: credential.accessToken }), signal: AbortSignal.timeout(10_000) });
      return response.status === 204 || response.status === 404;
    } catch { return false; }
  }
  async disconnect() {
    this.invalidate();
    for (const attempt of this.attempts.values()) {
      if (attempt.state !== "completed" && attempt.operation) await this.cancel(attempt.owner, attempt.id);
    }
    if (this.refreshing) { try { await this.refreshing; } catch { /* Refresh failure is already reported to its caller. */ } }
    const saved = this.store.gitHubOAuth();
    let remoteRevoked = false;
    if (saved) {
      if (saved.reference !== this.reference()) {
        throw new Error("GitHub is disabled, but its account reference is invalid. Other Keychain entries were not read; ask your server administrator to repair the reference.");
      }
      const raw = await this.secrets.read(saved.reference);
      if (raw) {
        let data: Record<string, unknown>;
        try { data = record(JSON.parse(raw)); }
        catch { throw new Error("GitHub is disabled, but its Keychain record is invalid. Ask your server administrator to remove the app-owned entry."); }
        if (token(data.accessToken)) remoteRevoked = await this.revoke({ ...saved, accessToken: data.accessToken });
      }
    }
    if (saved || this.attempts.size) await this.secrets.remove(this.reference());
    await this.store.saveGitHubOAuth(undefined);
    return remoteRevoked;
  }
  invalidate() {
    this.epoch++;
    for (const attempt of this.attempts.values()) {
      if (attempt.state === "pending") {
        attempt.state = "cancelled"; attempt.code = ""; attempt.controller.abort(); clearTimeout(attempt.timer);
      }
    }
  }
  async close() {
    this.invalidate();
    for (const attempt of this.attempts.values()) {
      if (attempt.state !== "completed" && attempt.operation) await this.cancel(attempt.owner, attempt.id);
      clearTimeout(attempt.timer);
      attempt.code = "";
    }
    if (this.refreshing) { try { await this.refreshing; } catch { /* The interrupted refresh reports failure to its caller. */ } }
    this.attempts.clear();
  }
}
