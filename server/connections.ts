import { createHash, randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type JWTPayload } from "jose";
import { CredentialOutputRedactor, type OutputRedactor } from "./output-redaction.js";

const ISSUER = "https://auth.openai.com";
const RESOURCE = "https://api.openai.com/v1";
const AUTHORIZE = `${ISSUER}/api/accounts/authorize`;
const TOKEN = `${ISSUER}/api/accounts/oauth/token`;
const JWKS = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks.json`));
const OPENID_CONFIGURATION = `${ISSUER}/.well-known/openid-configuration`;
const CHATGPT_SCOPE = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const STORAGE_CONSENT = "plaintext-v1" as const;
const CONSENT_REQUIRED = "Plaintext credential storage consent is required. Review and allow storage for this account in Connected accounts.";

type ChatGPTCredential = {
  id: string; provider: "chatgpt"; clientId: string; subject: string; email?: string; name?: string;
  idToken: string; accessToken: string; refreshToken: string; scopes: string[]; expiresAt: number; updatedAt: number;
  storageConsent?: typeof STORAGE_CONSENT;
};
type ChatGPTRegistration = { id: string; clientId: string; subject: string; email?: string; name?: string };
type ClaudeCredential = { id: string; provider: "claude"; token: string; label: string; updatedAt: number; storageConsent?: typeof STORAGE_CONSENT };
export type CopilotCredential = { id: string; provider: "copilot"; clientId: string; subject: string; login: string;
  name?: string; accessToken: string; refreshToken: string; expiresAt: number; refreshExpiresAt: number;
  updatedAt: number; storageConsent?: typeof STORAGE_CONSENT };
type CopilotRegistration = { id: string; clientId: string; subject: string; login: string; name?: string };
export type GitHubOAuthRegistration = { reference: string; clientId: string; subject: string; login: string };
type CredentialFile = { hostId: string; credentials: ChatGPTCredential[]; registrations?: ChatGPTRegistration[];
  githubMutations?: string[];
  githubCreationResults?: Record<string, { fullName: string; url: string; visibility: "private" | "public" }>;
  githubCapability?: { disabled: boolean; login?: string };
  githubOAuth?: GitHubOAuthRegistration;
  githubOAuthRefreshPending?: boolean;
  claudeCredentials?: ClaudeCredential[]; copilotCredentials?: CopilotCredential[]; copilotRegistrations?: CopilotRegistration[] };
type StoredCredentialFile = CredentialFile & { claudeCredentials?: ClaudeCredential[]; copilotCredentials?: CopilotCredential[] };
export type PublicConnection = { id: string; provider: "chatgpt" | "claude" | "copilot"; label: string; connectedAt: number; planUsage: boolean;
  storageConsentRequired: boolean; disconnected?: boolean; email?: string; name?: string };
type AttemptStatus = "pending" | "exchanging" | "cancelled" | "completed" | "failed";
type PendingAuthorization = { id: string; owner: string; state: string; nonce: string; verifier: string; redirectUri: string;
  clientId?: string; connectionId?: string; createdAt: number;
  status: AttemptStatus; error?: string; completedConnectionId?: string; disconnectEpochs: Map<string, number> };
type VerifyIdToken = (token: string, clientId: string, nonce: string) => Promise<JWTPayload>;
type RevokeTiming = { now: () => number; delay: (ms: number) => Promise<void>; random: () => number;
  requestTimeoutMs?: number; refreshWaitTimeoutMs?: number };

function randomSecret(bytes = 32): string { return randomBytes(bytes).toString("base64url"); }

async function syncCredentialDirectory(directory: string): Promise<void> {
  const handle = await open(directory, "r");
  try { await handle.sync(); } finally { await handle.close(); }
}

/** Local per-user credential file, separate from Room state and always written owner-only. */
export class ConnectionStore {
  #output = new CredentialOutputRedactor();
  readonly outputRedactor: OutputRedactor;
  private data: StoredCredentialFile = { hostId: `urn:uuid:${randomUUID()}`, credentials: [], claudeCredentials: [] };
  private initialized: Promise<void> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private generation = 0;
  private disconnecting = new Set<string>();
  private disconnectEpochs = new Map<string, number>();
  constructor(private readonly file: string, private readonly syncDirectory = syncCredentialDirectory,
    private readonly beforeRename: () => Promise<void> = async () => {}) {
    const redactor = this.#output;
    this.outputRedactor = Object.freeze({
      redact: (text: string, extra?: readonly string[]) => redactor.redact(text, extra),
      finish: (text: string, extra?: readonly string[]) => redactor.finish(text, extra),
      get unavailable() { return redactor.unavailable; }
    });
  }

  registerCredentialTokens(credential: { token?: unknown; idToken?: unknown; accessToken?: unknown; refreshToken?: unknown }): void {
    this.#output.register([credential.token, credential.idToken, credential.accessToken, credential.refreshToken]);
  }

  get credentialDirectory(): string { return dirname(this.file); }

  async init(): Promise<void> {
    if (!this.initialized) this.initialized = (async () => {
      let needsInitialWrite = true;
      try {
        const data = JSON.parse(await readFile(this.file, "utf8")) as CredentialFile;
        if (typeof data.hostId === "string" && Array.isArray(data.credentials)) {
          this.data = { ...data, claudeCredentials: Array.isArray(data.claudeCredentials) ? data.claudeCredentials : [],
            copilotCredentials: Array.isArray(data.copilotCredentials) ? data.copilotCredentials : [] };
          needsInitialWrite = false;
        } else throw new Error("Invalid provider credential file.");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("Provider credential file is unreadable; refusing to replace it.");
      }
      this.#output.register([
        ...this.data.credentials.flatMap(item => [item.idToken, item.accessToken, item.refreshToken]),
        ...(this.data.claudeCredentials ?? []).map(item => item.token),
        ...(this.data.copilotCredentials ?? []).flatMap(item => [item.accessToken, item.refreshToken]),
      ]);
      if (needsInitialWrite) await this.persist(this.data, () => {});
      await chmod(dirname(this.file), 0o700);
      await chmod(this.file, 0o600);
    })();
    await this.initialized;
  }

  private async persist(snapshot: StoredCredentialFile, committed: () => void): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
    await chmod(dirname(this.file), 0o700);
    const temp = `${this.file}.${randomUUID()}.tmp`;
    try {
      const handle = await open(temp, "wx", 0o600);
      try { await handle.writeFile(JSON.stringify(snapshot)); await handle.sync(); } finally { await handle.close(); }
      await this.beforeRename();
      await rename(temp, this.file);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
    // Rename is the commit point: subsequent operations must see the file's
    // new contents even if syncing its directory fails.
    committed();
    try { await this.syncDirectory(dirname(this.file)); }
    catch (error) {
      throw new Error("Provider credential file was replaced, but directory sync failed; durability is unconfirmed.", { cause: error });
    }
  }

  serialize<T>(operation: () => T | Promise<T>): Promise<T> {
    const next = this.queue.then(operation);
    this.queue = next.then(() => undefined, () => undefined);
    return next;
  }

  private mutate<T>(change: (current: StoredCredentialFile) => { snapshot: StoredCredentialFile; result: T },
    committed?: () => void, failed?: (error: unknown) => void): Promise<T> {
    return this.serialize(async () => {
      try {
        const { snapshot, result } = change(this.data);
        await this.persist(snapshot, () => { this.data = snapshot; this.generation++; committed?.(); });
        return result;
      } catch (error) { failed?.(error); throw error; }
    });
  }

  list(): PublicConnection[] {
    return [...this.data.credentials.map(item => ({ id: item.id, provider: item.provider,
      label: item.email ?? item.name ?? `ChatGPT account · ${item.id.slice(-4)}`, connectedAt: item.updatedAt,
      ...(item.email ? { email: item.email } : {}), ...(item.name ? { name: item.name } : {}),
      planUsage: item.scopes.includes("chatgpt.tokens.use.direct"), storageConsentRequired: false })),
      ...(this.data.registrations ?? []).filter(item => !this.data.credentials.some(credential => credential.id === item.id)).map(item => ({
        id: item.id, provider: "chatgpt" as const, label: `${item.email ?? item.name ?? "ChatGPT account"} · ${item.id.slice(-4)}`,
        connectedAt: 0, planUsage: false, storageConsentRequired: false, disconnected: true,
        ...(item.email ? { email: item.email } : {}), ...(item.name ? { name: item.name } : {})
      })), ...(this.data.claudeCredentials ?? []).map(item => ({
      id: item.id, provider: item.provider, label: item.label, connectedAt: item.updatedAt, planUsage: true,
      storageConsentRequired: false
    })), ...(this.data.copilotCredentials ?? []).map(item => ({
      id: item.id, provider: item.provider, label: item.name ?? item.login, connectedAt: item.updatedAt,
      planUsage: true, storageConsentRequired: false
    })), ...(this.data.copilotRegistrations ?? []).filter(item =>
      !(this.data.copilotCredentials ?? []).some(credential => credential.id === item.id)).map(item => ({
      id: item.id, provider: "copilot" as const, label: item.name ?? item.login, connectedAt: 0,
      planUsage: false, storageConsentRequired: false, disconnected: true
    }))];
  }
  get(id: string): ChatGPTCredential | undefined {
    const credential = this.data.credentials.find(item => item.id === id);
    return credential ? { ...credential, scopes: [...credential.scopes] } : undefined;
  }
  registration(id: string): ChatGPTRegistration | undefined {
    const item = this.data.credentials.find(credential => credential.id === id) ?? this.data.registrations?.find(registration => registration.id === id);
    return item && { id: item.id, clientId: item.clientId, subject: item.subject,
      ...(item.email ? { email: item.email } : {}), ...(item.name ? { name: item.name } : {}) };
  }
  epochs(): Map<string, number> { return new Map(this.disconnectEpochs); }
  epoch(id: string): number { return this.disconnectEpochs.get(id) ?? 0; }
  async save(credential: ChatGPTCredential, _storageConsent?: boolean, guard?: () => void, committed?: () => void,
    failed?: (error: unknown) => void): Promise<void> {
    this.registerCredentialTokens(credential);
    const record = { ...credential, scopes: [...credential.scopes] };
    await this.mutate(current => {
      guard?.();
      if (this.disconnecting.has(record.id)) throw new Error("This account is being disconnected.");
      const existing = current.credentials.find(item => item.id === record.id);
      const registration = current.registrations?.find(item => item.id === record.id);
      if (registration && (registration.clientId !== record.clientId || registration.subject !== record.subject)) {
        throw new Error("The selected ChatGPT account registration changed.");
      }
      if (existing?.storageConsent && record.storageConsent === undefined) record.storageConsent = existing.storageConsent;
      return { snapshot: { ...current,
        registrations: (current.registrations ?? []).filter(item => item.id !== record.id),
        credentials: existing ? current.credentials.map(item => item.id === record.id ? record : item)
          : [...current.credentials, record] }, result: undefined };
    }, committed, failed);
  }
  async remove(id: string): Promise<void> {
    await this.mutate(current => {
      const credential = current.credentials.find(item => item.id === id);
      const registration = credential && { id: credential.id, clientId: credential.clientId, subject: credential.subject,
        ...(credential.email ? { email: credential.email } : {}), ...(credential.name ? { name: credential.name } : {}) };
      const copilotCredential = (current.copilotCredentials ?? []).find(item => item.id === id);
      const copilotRegistration = copilotCredential && { id: copilotCredential.id, clientId: copilotCredential.clientId,
        subject: copilotCredential.subject, login: copilotCredential.login, ...(copilotCredential.name ? { name: copilotCredential.name } : {}) };
      return { snapshot: { ...current,
      credentials: current.credentials.filter(item => item.id !== id),
      registrations: registration ? [...(current.registrations ?? []).filter(item => item.id !== id), registration] : current.registrations,
      claudeCredentials: (current.claudeCredentials ?? []).filter(item => item.id !== id),
      copilotCredentials: (current.copilotCredentials ?? []).filter(item => item.id !== id),
      copilotRegistrations: copilotRegistration ? [...(current.copilotRegistrations ?? []).filter(item => item.id !== id), copilotRegistration] : current.copilotRegistrations
      }, result: undefined };
    });
  }
  getClaude(id: string): ClaudeCredential | undefined {
    const credential = (this.data.claudeCredentials ?? []).find(item => item.id === id);
    return credential ? { ...credential } : undefined;
  }
  getCopilot(id: string): CopilotCredential | undefined {
    const credential = (this.data.copilotCredentials ?? []).find(item => item.id === id);
    return credential ? { ...credential } : undefined;
  }
  async reserveGitHubMutation(key: string, guard: () => void): Promise<void> {
    await this.mutate(current => {
      guard();
      if (current.githubMutations?.includes(key)) throw new Error("This GitHub creation was already attempted. Check GitHub; no mutation was retried.");
      if ((current.githubMutations?.length ?? 0) >= 1000) throw new Error("GitHub mutation history is full. Review it offline before further creation.");
      return { snapshot: { ...current, githubMutations: [...(current.githubMutations ?? []), key] }, result: undefined };
    });
  }
  gitHubCapability(): { disabled: boolean; login?: string } {
    return { ...this.data.githubCapability ?? { disabled: false } };
  }
  gitHubOAuth(): GitHubOAuthRegistration | undefined {
    return this.data.githubOAuth ? { ...this.data.githubOAuth } : undefined;
  }
  async saveGitHubOAuth(registration: GitHubOAuthRegistration | undefined, guard: () => void = () => {}): Promise<void> {
    await this.mutate(current => {
      guard();
      return { snapshot: { ...current, githubOAuth: registration,
        githubOAuthRefreshPending: false,
        ...(registration ? { githubCapability: { disabled: false, login: registration.login } } : {}) }, result: undefined };
    });
  }
  gitHubRefreshPending(): boolean { return this.data.githubOAuthRefreshPending === true; }
  async saveGitHubRefreshPending(pending: boolean, guard: () => void = () => {}): Promise<void> {
    await this.mutate(current => {
      guard();
      return { snapshot: { ...current, githubOAuthRefreshPending: pending }, result: undefined };
    });
  }
  gitHubCreationResult(reference: string): { fullName: string; url: string; visibility: "private" | "public" } | undefined {
    const result = this.data.githubCreationResults?.[reference];
    return result ? validateGitHubOutcome(result) : undefined;
  }
  async saveGitHubCreationResult(key: string, reference: string,
    result: { fullName: string; url: string; visibility: "private" | "public" }): Promise<void> {
    await this.mutate(current => {
      if (!current.githubMutations?.includes(key)) throw new Error("GitHub creation has no durable mutation reservation.");
      const previous = current.githubCreationResults?.[reference];
      if (previous && JSON.stringify(previous) !== JSON.stringify(result)) throw new Error("This task already has a different verified creation result.");
      return { snapshot: { ...current, githubCreationResults: {
        ...current.githubCreationResults, [reference]: { ...result } } }, result: undefined };
    });
  }
  gitHubCreationResults(reference: string): { fullName: string; url: string; visibility: "private" | "public" }[] {
    const results = Object.keys(this.data.githubCreationResults ?? {})
      .filter(key => key === reference || key.startsWith(`${reference}:`))
      .map(key => this.gitHubCreationResult(key)!)
      .filter(Boolean);
    return [...new Map(results.map(result => [result.fullName.toLowerCase(), result])).values()];
  }
  async saveGitHubCapability(disabled: boolean, login?: string, guard: () => void = () => {}): Promise<void> {
    await this.mutate(current => {
      guard();
      return { snapshot: { ...current, githubCapability: {
        disabled, ...(login ? { login } : {}) } }, result: undefined };
    });
  }
  async saveCopilot(credential: CopilotCredential, _storageConsent?: boolean, guard?: () => void,
    committed?: () => void, failed?: (error: unknown) => void): Promise<void> {
    this.registerCredentialTokens(credential);
    const record = { ...credential };
    await this.mutate(current => {
      guard?.();
      if (this.disconnecting.has(record.id)) throw new Error("This account is being disconnected.");
      const existing = (current.copilotCredentials ?? []).find(item => item.id === record.id);
      const registration = (current.copilotRegistrations ?? []).find(item => item.id === record.id);
      if ((registration && (registration.clientId !== record.clientId || registration.subject !== record.subject)) ||
        (existing && (existing.clientId !== record.clientId || existing.subject !== record.subject))) {
        throw new Error("The selected Copilot account identity changed.");
      }
      if (existing?.storageConsent && record.storageConsent === undefined) record.storageConsent = existing.storageConsent;
      const publicRegistration: CopilotRegistration = { id: record.id, clientId: record.clientId, subject: record.subject,
        login: record.login, ...(record.name ? { name: record.name } : {}) };
      return { snapshot: { ...current,
        copilotRegistrations: [...(current.copilotRegistrations ?? []).filter(item => item.id !== record.id), publicRegistration],
        copilotCredentials: [...(current.copilotCredentials ?? []).filter(item => item.id !== record.id), record]
      }, result: undefined };
    }, committed, failed);
  }
  async saveClaude(token: string, label = "Claude Code account", _storageConsent?: boolean): Promise<PublicConnection> {
    this.registerCredentialTokens({ token });
    const id = createHash("sha256").update(token).digest("hex").slice(0, 24);
    return this.mutate(current => {
      const existing = (current.claudeCredentials ?? []).find(item => item.id === id);
      const record = { id, provider: "claude" as const, token, label, updatedAt: Date.now(),
        ...(existing?.storageConsent ? { storageConsent: existing.storageConsent } : {}) };
      return { snapshot: { ...current, claudeCredentials: [...(current.claudeCredentials ?? []).filter(item => item.id !== id), record] },
        result: { id, provider: record.provider, label, connectedAt: record.updatedAt, planUsage: true, storageConsentRequired: false } };
    });
  }
  async allowStorage(id: string, provider: "chatgpt" | "claude" | "copilot", storageConsent: unknown): Promise<void> {
    if (storageConsent !== true) throw new Error(CONSENT_REQUIRED);
    await this.mutate(current => {
      const found = provider === "chatgpt" ? current.credentials.some(item => item.id === id)
        : provider === "claude" ? (current.claudeCredentials ?? []).some(item => item.id === id)
          : (current.copilotCredentials ?? []).some(item => item.id === id);
      if (!found) throw new Error("Selected account was not found.");
      return { snapshot: { ...current,
        credentials: current.credentials.map(item => provider === "chatgpt" && item.id === id ? { ...item, storageConsent: STORAGE_CONSENT } : item),
        claudeCredentials: (current.claudeCredentials ?? []).map(item => provider === "claude" && item.id === id ? { ...item, storageConsent: STORAGE_CONSENT } : item),
        copilotCredentials: (current.copilotCredentials ?? []).map(item => provider === "copilot" && item.id === id ? { ...item, storageConsent: STORAGE_CONSENT } : item)
      }, result: undefined };
    });
  }
  hostId(): string { return this.data.hostId; }
  version(): number { return this.generation; }
  isDisconnecting(id: string): boolean { return this.disconnecting.has(id); }
  beginDisconnect(id: string): Promise<void> {
    return this.serialize(() => {
      if (this.disconnecting.has(id)) throw new Error("This account is already being disconnected.");
      if (!this.get(id) && !this.getClaude(id) && !this.getCopilot(id)) throw new Error("Selected account was not found.");
      this.disconnecting.add(id);
      this.disconnectEpochs.set(id, this.epoch(id) + 1);
      this.generation++;
    });
  }
  endDisconnect(id: string): Promise<void> {
    return this.serialize(() => { this.disconnecting.delete(id); this.disconnectEpochs.set(id, this.epoch(id) + 1); this.generation++; });
  }
}

type ChatGPTRefreshState = { refreshing: Map<string, Promise<string>>; rotatedDuringDisconnect: Map<string, ChatGPTCredential>;
  abandonedRefresh: Set<string> };
const chatGPTRefreshStates = new WeakMap<ConnectionStore, ChatGPTRefreshState>();

export class ChatGPTSignIn {
  private pending = new Map<string, PendingAuthorization>();
  private attempts = new Map<string, PendingAuthorization>();
  private readonly refreshState: ChatGPTRefreshState;
  constructor(private readonly store: ConnectionStore, private readonly appName: string, private readonly fetcher: typeof fetch = fetch,
    private readonly verifyIdToken: VerifyIdToken = async (token, clientId, nonce) => {
      const { payload } = await jwtVerify(token, JWKS as JWTVerifyGetKey, { issuer: ISSUER, audience: clientId });
      if (payload.nonce !== nonce) throw new Error("ChatGPT identity token nonce did not match this sign-in attempt.");
      return payload;
    }, private readonly revokeTiming: RevokeTiming = {
      now: Date.now, delay: ms => new Promise(resolve => setTimeout(resolve, ms)), random: Math.random
    }) {
    let state = chatGPTRefreshStates.get(store);
    if (!state) {
      state = { refreshing: new Map(), rotatedDuringDisconnect: new Map(), abandonedRefresh: new Set() };
      chatGPTRefreshStates.set(store, state);
    }
    this.refreshState = state;
  }
  private get refreshing() { return this.refreshState.refreshing; }
  private get rotatedDuringDisconnect() { return this.refreshState.rotatedDuringDisconnect; }
  private get abandonedRefresh() { return this.refreshState.abandonedRefresh; }

  endDisconnect(id: string): void {
    if (this.refreshing.has(id)) this.abandonedRefresh.add(id);
    this.rotatedDuringDisconnect.delete(id);
  }

  async revoke(id: string): Promise<boolean> {
    const refresh = this.refreshing.get(id);
    if (refresh) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const settled = await Promise.race([
        refresh.then(() => true, () => true),
        new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), this.revokeTiming.refreshWaitTimeoutMs ?? 15_000); })
      ]);
      if (timer) clearTimeout(timer);
      if (!settled) { this.abandonedRefresh.add(id); this.rotatedDuringDisconnect.delete(id); return false; }
    }
    const credential = this.rotatedDuringDisconnect.get(id) ?? this.store.get(id);
    if (!credential) return true;
    const deadline = this.revokeTiming.now() + 12_000;
    const request = async (url: string, init: RequestInit, parseMetadata = false): Promise<{ response: Response; metadata?: { revocation_endpoint?: string } } | undefined> => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const remaining = deadline - this.revokeTiming.now();
        if (remaining <= 0) return undefined;
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let response: Response | undefined;
        try {
          const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => { controller.abort(); reject(new Error("Revocation request timed out.")); },
              Math.min(this.revokeTiming.requestTimeoutMs ?? 3_000, remaining));
          });
          const result = await Promise.race([(async () => {
            const response = await this.fetcher(url, { ...init, signal: controller.signal });
            const metadata = parseMetadata && response.ok ? await response.json() as { revocation_endpoint?: string } : undefined;
            return { response, metadata };
          })(), timeout]);
          response = result.response;
          if (response.status < 500 || response.status > 599) return result;
        } catch {
          // A timeout or transport failure is unconfirmed and may be retried.
        } finally { if (timer) clearTimeout(timer); }
        if (attempt === 2) return undefined;
        const retryAfter = response?.headers.get("retry-after");
        let minimum = 0;
        if (retryAfter) {
          const seconds = Number(retryAfter);
          const date = Date.parse(retryAfter);
          if (Number.isFinite(seconds) && seconds >= 0) minimum = seconds * 1000;
          else if (Number.isFinite(date)) minimum = Math.max(0, date - this.revokeTiming.now());
        }
        const delay = Math.max(minimum, 250 * 2 ** attempt + Math.floor(this.revokeTiming.random() * 100));
        if (delay >= deadline - this.revokeTiming.now()) return undefined;
        await this.revokeTiming.delay(delay);
      }
      return undefined;
    };
    try {
      const discovery = await request(OPENID_CONFIGURATION, {}, true);
      const endpoint = discovery?.metadata?.revocation_endpoint;
      if (!discovery?.response.ok || !endpoint) return false;
      const endpointUrl = new URL(endpoint);
      if (endpointUrl.protocol !== "https:" || endpointUrl.username || endpointUrl.password) return false;
      const result = await request(endpoint, { method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: credential.refreshToken, token_type_hint: "refresh_token", client_id: credential.clientId }) });
      return result?.response.status === 200;
    } catch { return false; }
    finally { this.rotatedDuringDisconnect.delete(id); }
  }

  start(redirectUri: string, existingConnectionId?: string, _storageConsent?: boolean, owner = "internal"): string {
    for (const [id, request] of this.attempts) {
      if (Date.now() - request.createdAt > 30 * 60_000 && request.status !== "exchanging") {
        this.pending.delete(request.state);
        this.attempts.delete(id);
      }
    }
    const existing = existingConnectionId ? this.store.registration(existingConnectionId) : undefined;
    if (existingConnectionId && !existing) throw new Error("Selected ChatGPT account was not found.");
    if (existingConnectionId && this.store.isDisconnecting(existingConnectionId)) throw new Error("This account is being disconnected.");
    const state = randomSecret();
    const nonce = randomSecret();
    const verifier = randomSecret(48);
    const attempt: PendingAuthorization = { id: randomUUID(), owner, state, nonce, verifier, redirectUri,
      ...(existing ? { clientId: existing.clientId, connectionId: existing.id } : {}), createdAt: Date.now(),
      status: "pending", disconnectEpochs: this.store.epochs() };
    this.pending.set(state, attempt);
    this.attempts.set(attempt.id, attempt);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const url = new URL(AUTHORIZE);
    const params: Record<string, string> = {
      client_id: existing?.clientId ?? "dynamic_agent_client", response_type: "code", redirect_uri: redirectUri,
      scope: CHATGPT_SCOPE, resource: RESOURCE, state, nonce, code_challenge_method: "S256",
      code_challenge: challenge, ext_agent_host_id: this.store.hostId()
    };
    if (existing) {
      const token = this.store.get(existing.id)?.idToken;
      if (token) params.id_token_hint = token;
      if (existing.email) params.login_hint = existing.email;
    } else params.agent_name_hint = this.appName;
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
  }

  async startTracked(redirectUri: string, owner: string, existingConnectionId?: string, storageConsent?: boolean,
    supersedes?: string): Promise<{ authorizeUrl: string; attemptId: string }> {
    return this.store.serialize(() => {
      if (existingConnectionId && !this.store.registration(existingConnectionId)) throw new Error("Selected ChatGPT account was not found.");
      if (supersedes) {
        const previous = this.attempts.get(supersedes);
        if (!previous || previous.owner !== owner || previous.connectionId !== existingConnectionId) {
          throw new Error("Sign-in attempt not found for this client and account.");
        }
      }
      for (const previous of this.attempts.values()) {
        if (previous.owner === owner && previous.connectionId === existingConnectionId &&
          (previous.status === "pending" || previous.status === "exchanging")) {
          previous.status = "cancelled";
          this.pending.delete(previous.state);
        }
      }
      const authorizeUrl = this.start(redirectUri, existingConnectionId, storageConsent, owner);
      const state = new URL(authorizeUrl).searchParams.get("state")!;
      return { authorizeUrl, attemptId: this.pending.get(state)!.id };
    });
  }

  async poll(owner: string, id: string): Promise<{ status: AttemptStatus | "unknown"; error?: string; connectionId?: string }> {
    return this.store.serialize(() => {
      const attempt = this.attempts.get(id);
      if (!attempt) return { status: "unknown" as const };
      if (attempt.owner !== owner) throw new Error("Sign-in attempt not found for this client.");
      return { status: attempt.status, ...(attempt.error ? { error: attempt.error } : {}),
        ...(attempt.status === "completed" && attempt.completedConnectionId ? { connectionId: attempt.completedConnectionId } : {}) };
    });
  }

  async cancel(owner: string, id: string): Promise<{ status: "cancelled" | "completed" | "failed" | "unknown"; error?: string; connectionId?: string }> {
    return this.store.serialize(() => {
      const attempt = this.attempts.get(id);
      if (!attempt) return { status: "unknown" as const };
      if (attempt.owner !== owner) throw new Error("Sign-in attempt not found for this client.");
      if (attempt.status === "completed") return { status: "completed" as const, ...(attempt.error ? { error: attempt.error } : {}),
        ...(attempt.completedConnectionId ? { connectionId: attempt.completedConnectionId } : {}) };
      if (attempt.status === "failed") return { status: "failed" as const, error: attempt.error };
      attempt.status = "cancelled";
      this.pending.delete(attempt.state);
      return { status: "cancelled" as const };
    });
  }

  async complete(query: URLSearchParams): Promise<void> {
    const state = query.get("state") ?? "";
    const attempt = this.pending.get(state);
    if (!attempt || attempt.status !== "pending" || Date.now() - attempt.createdAt > 10 * 60_000) throw new Error("Sign-in expired or state did not match. Start again.");
    this.pending.delete(state);
    attempt.status = "exchanging";
    try {
      if (query.has("error")) throw new Error(query.get("error_description") ?? "ChatGPT sign-in was cancelled.");
      const code = query.get("code");
      const returnedClientId = query.get("client_id") ?? attempt.clientId;
      if (!code) throw new Error("ChatGPT did not return an authorization code.");
      if (!returnedClientId) throw new Error("ChatGPT did not return its registered client ID.");
      if (attempt.clientId && returnedClientId !== attempt.clientId) throw new Error("ChatGPT returned a different client registration than the one selected.");
      const tokenResponse = await this.fetcher(TOKEN, { method: "POST", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", client_id: returnedClientId, code,
          code_verifier: attempt.verifier, redirect_uri: attempt.redirectUri, resource: RESOURCE }) });
      if (!tokenResponse.ok) throw new Error(`ChatGPT token exchange failed (${tokenResponse.status}). Start a fresh sign-in.`);
      const tokens = await tokenResponse.json() as { access_token?: string; refresh_token?: string; id_token?: string; scope?: string; expires_in?: number };
      this.store.registerCredentialTokens({ accessToken: tokens.access_token, refreshToken: tokens.refresh_token, idToken: tokens.id_token });
      if (!tokens.access_token || !tokens.refresh_token || !tokens.id_token) throw new Error("ChatGPT returned an incomplete credential response.");
      const verified = await this.verifyIdToken(tokens.id_token, returnedClientId, attempt.nonce);
      const subject = verified.sub;
      if (!subject) throw new Error("ChatGPT identity token has no subject.");
      if (attempt.connectionId && this.store.registration(attempt.connectionId)?.subject !== subject) {
        throw new Error("The signed-in ChatGPT account did not match the selected account. Its existing credentials were kept.");
      }
      const id = attempt.connectionId ?? createHash("sha256").update(`${returnedClientId}:${subject}`).digest("hex").slice(0, 24);
      await this.store.save({ id, provider: "chatgpt", clientId: returnedClientId, subject,
        ...(typeof verified.email === "string" ? { email: verified.email } : {}),
        ...(typeof verified.name === "string" ? { name: verified.name } : {}),
        idToken: tokens.id_token, accessToken: tokens.access_token, refreshToken: tokens.refresh_token,
        scopes: (tokens.scope ?? "").split(/\s+/).filter(Boolean), expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
        updatedAt: Date.now() }, undefined, () => {
        if (attempt.status !== "exchanging") throw new Error("ChatGPT sign-in was cancelled.");
        if (Date.now() - attempt.createdAt > 10 * 60_000) throw new Error("ChatGPT sign-in expired. Start again.");
        if (this.store.epoch(id) !== (attempt.disconnectEpochs.get(id) ?? 0)) throw new Error("The ChatGPT account was disconnected during sign-in. Start again.");
        if (attempt.connectionId) {
          const current = this.store.registration(attempt.connectionId);
          if (current?.subject !== subject || current.clientId !== attempt.clientId) {
            throw new Error("The selected ChatGPT account changed during sign-in. Its existing credentials were kept.");
          }
        }
      }, () => { attempt.completedConnectionId = id; attempt.status = "completed"; }, error => {
        if (attempt.status === "exchanging" || attempt.status === "completed") {
          if (attempt.status === "exchanging") attempt.status = "failed";
          attempt.error = error instanceof Error ? error.message : String(error);
        }
      });
    } catch (error) {
      if (attempt.status === "exchanging") {
        attempt.status = "failed";
        attempt.error = error instanceof Error ? error.message : String(error);
      } else if (attempt.status === "completed") {
        attempt.error = error instanceof Error ? error.message : String(error);
      }
      throw error;
    }
  }

  async accessToken(id: string): Promise<string> {
    if (this.store.isDisconnecting(id)) throw new Error("This account is being disconnected.");
    const credential = this.store.get(id);
    if (!credential) throw new Error("ChatGPT account is disconnected.");
    if (credential.expiresAt > Date.now() + 60_000) return credential.accessToken;
    const current = this.refreshing.get(id);
    if (current) return current;
    this.abandonedRefresh.delete(id);
    const refresh = this.refreshCredential(credential);
    this.refreshing.set(id, refresh);
    try { return await refresh; }
    finally { if (this.refreshing.get(id) === refresh) this.refreshing.delete(id); }
  }

  private async refreshCredential(credential: ChatGPTCredential): Promise<string> {
    const epoch = this.store.epoch(credential.id);
    const response = await this.fetcher(TOKEN, { method: "POST", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", client_id: credential.clientId,
        refresh_token: credential.refreshToken, resource: RESOURCE }) });
    if (!response.ok) throw new Error("ChatGPT sign-in expired. Reconnect the account.");
    const next = await response.json() as { access_token?: string; refresh_token?: string; id_token?: string; scope?: string; expires_in?: number };
    this.store.registerCredentialTokens({ accessToken: next.access_token, refreshToken: next.refresh_token, idToken: next.id_token });
    if (!next.access_token || !next.refresh_token) throw new Error("ChatGPT returned an incomplete refresh response.");
    const refreshed = { ...credential, accessToken: next.access_token, refreshToken: next.refresh_token,
      idToken: next.id_token ?? credential.idToken,
      scopes: (next.scope ?? credential.scopes.join(" ")).split(/\s+/).filter(Boolean),
      expiresAt: Date.now() + (next.expires_in ?? 3600) * 1000, updatedAt: Date.now() };
    await this.store.save(refreshed, undefined, () => {
      if (this.store.epoch(credential.id) !== epoch) throw new Error("The ChatGPT account was disconnected while refreshing.");
      if (JSON.stringify(this.store.get(credential.id)) !== JSON.stringify(credential)) {
        throw new Error("The ChatGPT account changed while credentials were refreshing. Try again.");
      }
    }, undefined, () => {
      if (!this.abandonedRefresh.has(credential.id) && this.store.isDisconnecting(credential.id) &&
        JSON.stringify(this.store.get(credential.id)) === JSON.stringify(credential)) {
        this.rotatedDuringDisconnect.set(credential.id, refreshed);
      }
    });
    return refreshed.accessToken;
  }

  async planAccessToken(id: string): Promise<string> {
    const credential = this.store.get(id);
    if (!credential?.scopes.includes("chatgpt.tokens.use.direct")) {
      throw new Error("This ChatGPT account did not grant plan usage. Reconnect and allow the optional plan-usage permission.");
    }
    return this.accessToken(id);
  }

  async models(id: string): Promise<{ id: string; name: string }[]> {
    const response = await this.fetcher(`${RESOURCE}/models`, { signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${await this.planAccessToken(id)}` } });
    if (!response.ok) throw new Error(`Could not load ChatGPT models (${response.status}).`);
    const result = await response.json() as { models?: { slug?: string; display_name?: string; visibility?: string }[] };
    return (result.models ?? []).filter(model => model.visibility === "list" && model.slug)
      .map(model => ({ id: model.slug!, name: model.display_name ?? model.slug! }));
  }

  async selectEntry(id: string, model: string, commit: () => Promise<void>): Promise<void> {
    await this.selectModel(id, model, commit);
  }

  async selectModel(id: string, model: string, commit: () => Promise<void>): Promise<void> {
    await this.store.serialize(() => {
      if (this.store.isDisconnecting(id)) throw new Error("This account is being disconnected.");
    });
    const token = await this.planAccessToken(id);
    const generation = await this.store.serialize(() => {
      const credential = this.store.get(id);
      if (!credential || this.store.isDisconnecting(id) || credential.accessToken !== token ||
        !credential.scopes.includes("chatgpt.tokens.use.direct")) {
        throw new Error("The selected ChatGPT account changed. Review it and try again.");
      }
      return this.store.version();
    });
    const response = await this.fetcher(`${RESOURCE}/models`, { signal: AbortSignal.timeout(15_000),
      headers: { authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`Could not validate ChatGPT models (${response.status}).`);
    const result = await response.json() as { models?: { slug?: string; visibility?: string }[] };
    if (!Array.isArray(result.models) || !result.models.some(item => item.visibility === "list" && item.slug === model)) {
      throw new Error("The selected model is no longer available for this account.");
    }
    await this.store.serialize(async () => {
      const credential = this.store.get(id);
      if (this.store.version() !== generation || !credential || this.store.isDisconnecting(id) || credential.accessToken !== token ||
        !credential.scopes.includes("chatgpt.tokens.use.direct")) {
        throw new Error("The selected account changed while validating the model. Review it and try again.");
      }
      await commit();
    });
  }
}
import { validateGitHubOutcome } from "./github-outcomes.js";
