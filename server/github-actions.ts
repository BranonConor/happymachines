import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { chmod, lstat, mkdir, open, realpath } from "node:fs/promises";
import { join } from "node:path";
import { ConnectionStore } from "./connections.js";
import { parseRepoHint, canonicalGitHubUrl } from "./github-repositories.js";

const exec = promisify(execFile);
export function githubAuthEvidence(value: unknown, expectedLogin?: string): "valid" | "invalid" | "unknown" {
  if (!Array.isArray(value)) return "unknown";
  if (value.length === 0) return "invalid";
  if (value.length !== 1) return "unknown";
  const row: unknown = value[0];
  if (!row || typeof row !== "object" || Array.isArray(row)) return "unknown";
  const v = row as Record<string, unknown>;
  if (typeof v.login !== "string" || !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(v.login) ||
    typeof v.active !== "boolean" || (v.state !== "success" && v.state !== "failure") ||
    typeof v.tokenSource !== "string" || !["keyring", "oauth_token", "GH_TOKEN", "GITHUB_TOKEN", "default"].includes(v.tokenSource)) {
    return "unknown";
  }
  return v.active && v.state === "success" && v.tokenSource === "keyring" &&
    (!expectedLogin || v.login.toLowerCase() === expectedLogin.toLowerCase()) ? "valid" : "invalid";
}
export type GitHubStatus = { status: "required" | "connected" | "failed" | "expired" | "disconnected";
  login?: string; message: string; secureStorage: boolean; configured: boolean };
export type GitHubAgentAction = (action: "connect" | "create" | "run", input: unknown, sessionId?: string) => Promise<string>;
export type GitHubCreateInput = { owner: string; name: string; description: string; visibility: "private" | "public" };
export type GitHubRunInput = { repository?: string; args: string[] };
export type GitHubAuthorization = { repository?: string; write: boolean; highImpact: boolean; detail: string };
export type GitHubRunner = (args: string[], cwd: string, profile?: string) => Promise<string>;

/** Only supported gh status/commands see the system keyring. No token is extracted or exported. */
export function githubCliEnvironment(home: string, path: string): NodeJS.ProcessEnv {
  return { HOME: home, PATH: path, GH_HOST: "github.com", GH_PROMPT_DISABLED: "1", GH_PAGER: "cat",
    GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_COUNT: "0", GIT_CONFIG_PARAMETERS: "", GIT_TEMPLATE_DIR: "/dev/null", LANG: "en_US.UTF-8" };
}
export function validateGitHubCreate(value: unknown): GitHubCreateInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Choose repository details.");
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(key => !["owner", "name", "description", "visibility"].includes(key)) ||
    typeof v.owner !== "string" || !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(v.owner) ||
    typeof v.name !== "string" || typeof v.description !== "string" || v.description.length > 350 ||
    /[\u0000-\u001f\u007f]/.test(v.description) ||
    (v.visibility !== undefined && v.visibility !== "private" && v.visibility !== "public")) {
    throw new Error("Invalid owner, repository name, description or visibility.");
  }
  parseRepoHint(`${v.owner}/${v.name}`, v.owner);
  return { owner: v.owner, name: v.name, description: v.description,
    visibility: v.visibility === "public" ? "public" : "private" };
}
const readCommands: Record<string, readonly string[]> = {
  repo: ["list", "view"], search: ["repos", "issues", "prs", "commits", "code"],
  pr: ["list", "view", "diff", "checks"], issue: ["list", "view"], run: ["list", "view"],
  release: ["list", "view"], project: ["list", "view", "item-list", "field-list"],
};
const writeCommands: Record<string, readonly string[]> = {
  issue: ["create", "edit", "comment"], pr: ["create", "edit", "comment", "review", "ready", "close", "reopen"],
};
const valueFlags = new Set(["--json", "--limit", "--state", "--title", "--body", "--base", "--label",
  "--assignee", "--milestone", "--search", "--author", "--visibility", "--language", "--topic",
  "--sort", "--order", "--match", "--include-forks", "--add-label", "--remove-label"]);
const booleanFlags = new Set(["--draft", "--fill", "--fill-first", "--comments", "--archived", "--log", "--log-failed"]);
export function validateGitHubRun(value: unknown): GitHubRunInput & { write: boolean } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Provide structured GitHub CLI arguments.");
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(key => !["args", "repository"].includes(key)) || !Array.isArray(v.args) ||
    v.args.length < 2 || v.args.length > 40 || v.args.some(arg => typeof arg !== "string" || arg.length > 4000 ||
      /[\u0000-\u001f\u007f]/.test(arg))) throw new Error("Invalid GitHub CLI arguments.");
  const args: string[] = v.args;
  const [family, command] = args;
  const write = !!writeCommands[family!]?.includes(command!);
  if (!write && !readCommands[family!]?.includes(command!)) throw new Error("This command is outside the supported GitHub capability. Use existing repository execution for git work; destructive operations are not enabled.");
  if (args.some(arg => /^(?:--(?:hostname|host|repo|owner|template|jq|config|web|with-token|show-token|input|output|body-file|template-file)|-[RFHqwt])(?:=|$)/.test(arg)) ||
    args.some(arg => /^-[RFHqwt]/.test(arg)) ||
    args.some(arg => /\b(?:gh[pousr]_[A-Za-z0-9]|github_pat_)/.test(arg))) {
    throw new Error("Host/repository overrides, executable formatting, token input and file indirection are not allowed.");
  }
  let repository: string | undefined;
  if (v.repository !== undefined) {
    if (typeof v.repository !== "string" || !v.repository.includes("/")) throw new Error("Use an exact owner/repo.");
    repository = parseRepoHint(v.repository, "");
  }
  if ((write || ["pr", "issue", "run", "release"].includes(family!)) && !repository) throw new Error("This operation needs an exact authorized repository.");
  if (family === "search" && command === "code" && !repository) throw new Error("Code search needs an exact authorized repository.");
  for (let index = 2; index < args.length; index++) {
    const arg = args[index]!;
    if (booleanFlags.has(arg)) continue;
    if (valueFlags.has(arg)) {
      if (++index >= args.length) throw new Error("GitHub CLI flag is missing a value.");
      continue;
    }
    if (arg.startsWith("-") || (!["search"].includes(family!) && (arg.includes("/") || arg.includes(":")))) {
      throw new Error("Unsupported GitHub CLI flag or positional repository override.");
    }
    if (write) throw new Error("Select a target using supported arguments, not a positional repository override.");
  }
  if (family === "repo" && command === "view") {
    if (!repository || args.length !== 2 && args[2] !== "--json") throw new Error("Use repository selection, not a positional repository override.");
  }
  return { args: [...args], ...(repository ? { repository } : {}), write };
}

export class GitHubActions {
  private connection: GitHubStatus = { status: "required", message: "Connect GitHub to use authorized repositories.",
    secureStorage: false, configured: true };
  private epoch = 0;
  private checkedAt = 0;
  private verificationSequence = 0;
  private checking?: Promise<GitHubStatus>;
  private boundLogin?: string;
  private profile?: string;
  private operations = new Map<string, "in-flight" | "uncertain" | "created">();
  constructor(private store: ConnectionStore, private cwd: string, private run: GitHubRunner = async (args, cwd, profile) => {
    try {
      const { stdout } = await exec("gh", args, { cwd, env: {
        ...githubCliEnvironment(homedir(), process.env.PATH ?? "/usr/bin:/bin"), ...(profile ? { GH_CONFIG_DIR: profile } : {}) },
        timeout: 120_000, maxBuffer: 512 * 1024 });
      return stdout;
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") throw new Error("Install GitHub CLI (gh) in the server runtime, then reconnect.");
      // CLI stderr can contain remote content or credential information.
      throw new Error("GitHub CLI failed or timed out. Check authentication, repository access and organization SSO. Check mutation outcome before retrying.");
    }
  }, private now = Date.now) {}
  private async isolatedProfile(login: string): Promise<string> {
    const name = `github-cli-${createHash("sha256").update(`${this.store.hostId()}:${login}`).digest("hex").slice(0, 24)}`;
    const directory = join(this.store.credentialDirectory, name);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    if ((await lstat(directory)).isSymbolicLink() || await realpath(directory) !== directory) {
      throw new Error("GitHub CLI profile must be an owned real directory.");
    }
    await chmod(directory, 0o700);
    const file = join(directory, "hosts.yml");
    try {
      const handle = await open(file, "wx", 0o600);
      try {
        // Identity metadata only; gh resolves this user's token from its OS keyring.
        await handle.writeFile(`github.com:\n    user: ${login}\n    git_protocol: https\n    users:\n        ${login}: {}\n`);
        await handle.sync();
      } finally { await handle.close(); }
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === "EEXIST")) throw error;
    }
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw new Error("GitHub CLI identity profile is not a regular private file.");
    await chmod(file, 0o600);
    return directory;
  }
  status(): GitHubStatus { return { ...this.connection }; }
  async check(connect = false, force = false): Promise<GitHubStatus> {
    const saved = this.store.gitHubCapability();
    if (!this.boundLogin) this.boundLogin = saved.login;
    if (!connect && saved.disabled) {
      this.connection = { ...this.connection, status: "disconnected", secureStorage: false, message: "GitHub capability is disconnected. Reconnect explicitly to use the shared CLI account." };
    }
    if (!connect && this.connection.status === "disconnected") return this.status();
    if (!connect && !force && this.connection.status === "connected" && this.now() - this.checkedAt < 60_000) return this.status();
    if (this.checking) return this.checking;
    const epoch = this.epoch;
    this.checking = (async () => {
      let invalidAuthorization = false;
      try {
        // Explicit projection excludes the token field, even masked tokens.
        if (this.boundLogin && !this.profile) this.profile = await this.isolatedProfile(this.boundLogin);
        const statusArgs = ["auth", "status", "--active", "--hostname", "github.com", "--json", "hosts",
          "--jq", '.hosts["github.com"] | map({login,active,state,tokenSource})'];
        const output = await this.run(statusArgs, this.cwd, this.profile);
        const accounts: unknown = JSON.parse(output);
        invalidAuthorization = githubAuthEvidence(accounts, this.boundLogin) === "invalid";
        if (!Array.isArray(accounts) || accounts.length !== 1) {
          throw new Error("No unambiguous active GitHub account. Run gh auth login in this server's terminal, then check again.");
        }
        const a = accounts[0] as Record<string, unknown>;
        if (a.active !== true || a.state !== "success" || typeof a.login !== "string" ||
          !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(a.login)) {
          throw new Error("GitHub authorization is missing or revoked. Run gh auth login in this server's terminal, then check again.");
        }
        if (a.tokenSource !== "keyring") {
          throw new Error("GitHub CLI is not using secure keyring storage. Configure the OS credential store and authenticate with gh; plaintext/environment credentials are not accepted.");
        }
        if (this.boundLogin && a.login.toLowerCase() !== this.boundLogin.toLowerCase()) {
          throw new Error("The active GitHub account changed. Disconnect and explicitly reconnect to use the new account.");
        }
        const profile = await this.isolatedProfile(a.login);
        const isolated: unknown = JSON.parse(await this.run(statusArgs, this.cwd, profile));
        invalidAuthorization = githubAuthEvidence(isolated, a.login) === "invalid";
        if (!Array.isArray(isolated) || isolated.length !== 1 || isolated[0]?.login !== a.login ||
          isolated[0]?.state !== "success" || isolated[0]?.active !== true || isolated[0]?.tokenSource !== "keyring") {
          throw new Error("The isolated GitHub execution profile cannot use this account securely. Sign in with the OS keyring and retry.");
        }
        const user: unknown = JSON.parse(await this.run(["api", "user", "--jq", "{login,id}"], this.cwd, profile));
        if (!user || typeof user !== "object" || !("login" in user) || user.login !== a.login ||
          !("id" in user) || typeof user.id !== "number" || !Number.isSafeInteger(user.id) || user.id <= 0) {
          invalidAuthorization = !!user && typeof user === "object" && "login" in user &&
            typeof user.login === "string" && user.login !== a.login;
          throw new Error("GitHub account identity could not be verified.");
        }
        if (epoch !== this.epoch) return this.status();
        await this.store.saveGitHubCapability(false, a.login, () => {
          if (epoch !== this.epoch) throw new Error("GitHub capability was disconnected.");
        });
        if (epoch !== this.epoch) return this.status();
        this.boundLogin = a.login; this.profile = profile; this.checkedAt = this.now();
        this.verificationSequence++;
        this.connection = { status: "connected", login: a.login, message: `GitHub connected as ${a.login}.`,
          secureStorage: true, configured: true };
      } catch (error) {
        if (epoch === this.epoch) this.connection = { ...this.connection,
          status: invalidAuthorization ? this.boundLogin ? "expired" : "failed" : this.connection.status,
          message: error instanceof Error ? error.message : "GitHub connection failed.",
          secureStorage: invalidAuthorization ? false : this.connection.secureStorage, configured: true };
      }
      return this.status();
    })();
    try { return await this.checking; } finally { this.checking = undefined; }
  }
  async disconnect(): Promise<GitHubStatus> {
    this.epoch++; this.boundLogin = undefined; this.profile = undefined; this.checkedAt = 0;
    this.connection = { status: "disconnected", configured: true, secureStorage: false,
      message: "Disconnected from HappyMachines. Shared gh credentials and provider login were not changed. In-flight mutations may finish; inspect GitHub before retrying." };
    await this.store.saveGitHubCapability(true);
    return this.status();
  }
  private async connected() {
    const status = await this.check();
    if (status.status !== "connected" || !status.login) throw new Error(status.message);
    if (!this.profile) throw new Error("GitHub execution profile is unavailable.");
    return { login: status.login, epoch: this.epoch, profile: this.profile };
  }
  async execute(input: unknown, authorize: (request: GitHubAuthorization) => Promise<boolean>, active = () => true, cwd = this.cwd) {
    const v = validateGitHubRun(input);
    const account = await this.connected();
    if (v.write) {
      const sequence = this.verificationSequence;
      const status = await this.check(false, true);
      if (this.verificationSequence === sequence || status.status !== "connected" ||
        status.login !== account.login || account.epoch !== this.epoch) {
        throw new Error("GitHub account or authorization changed before the operation.");
      }
    }
    if (!await authorize({ repository: v.repository, write: v.write, highImpact: false,
      detail: `GitHub account: ${account.login}\n${v.args.join(" ")}\nRepository: ${v.repository ?? "discovery"}` }) ||
      !active() || account.epoch !== this.epoch) throw new Error("GitHub action is outside the current task or repository grant.");
    const args = [...v.args];
    if (v.repository) {
      if (args[0] === "repo") args.splice(2, 0, v.repository);
      else args.push("--repo", v.repository);
    }
    if (v.write && ["create", "comment"].includes(args[1]!)) {
      const key = `gh:${createHash("sha256").update(JSON.stringify([account.login, v.repository, args])).digest("hex")}`;
      await this.store.reserveGitHubMutation(key, () => {
        if (!active() || account.epoch !== this.epoch) throw new Error("GitHub action was cancelled.");
      });
    }
    if (!active() || account.epoch !== this.epoch) throw new Error("GitHub action was cancelled.");
    try {
      return this.store.outputRedactor.redact(await this.run(args, cwd, account.profile));
    } catch (error) {
      this.checkedAt = 0;
      if (account.epoch === this.epoch) {
        try {
          const accounts: unknown = JSON.parse(await this.run(["auth", "status", "--active", "--hostname", "github.com",
            "--json", "hosts", "--jq", '.hosts["github.com"] | map({login,active,state,tokenSource})'], this.cwd, account.profile));
          if (githubAuthEvidence(accounts, account.login) === "invalid") {
            if (account.epoch === this.epoch) this.connection = { ...this.connection, status: "expired", secureStorage: false,
              message: "GitHub authorization is no longer valid. Reconnect and inspect any mutation outcome before retrying." };
          }
        } catch {
          if (account.epoch === this.epoch) this.connection = { ...this.connection,
            message: "GitHub operation failed and authorization could not be rechecked. Inspect the operation outcome before retrying." };
        }
      }
      throw error;
    }
  }
  creationResult(reference: string) { return this.store.gitHubCreationResult(reference); }
  creationResults(reference: string) { return this.store.gitHubCreationResults(reference); }
  async create(input: unknown, authorize: (request: GitHubAuthorization) => Promise<boolean>, active = () => true,
    reference?: string) {
    const v = validateGitHubCreate(input);
    const account = await this.connected();
    const fullName = `${v.owner}/${v.name}`;
    const key = `${account.login.toLowerCase()}:${fullName.toLowerCase()}`;
    if (this.operations.has(key)) throw new Error("Repository creation was already attempted. Check GitHub; no retry.");
    if (!await authorize({ repository: fullName, write: true, highImpact: v.visibility === "public",
      detail: `Create GitHub repository\nAccount: ${account.login}\nOwner/repository: ${fullName}\nVisibility: ${v.visibility}\nDescription: ${v.description || "(none)"}\nNo project access is granted.` })) throw new Error("Repository creation was denied or cancelled.");
    if (!active() || account.epoch !== this.epoch) throw new Error("GitHub identity or task changed. No repository was created.");
    const sequence = this.verificationSequence;
    await this.check(false, true);
    if (this.verificationSequence === sequence || !active() || this.connection.status !== "connected" || account.epoch !== this.epoch ||
      this.connection.login !== account.login) throw new Error("GitHub identity or task changed. No repository was created.");
    await this.store.reserveGitHubMutation(key, () => {
      if (!active() || account.epoch !== this.epoch) throw new Error("GitHub action was cancelled.");
    });
    if (!active() || account.epoch !== this.epoch) throw new Error("GitHub action was cancelled.");
    this.operations.set(key, "in-flight");
    let result: { fullName: string; url: string; visibility: "private" | "public" };
    try {
      const output = (await this.run(["repo", "create", fullName, `--${v.visibility}`,
        "--description", v.description, "--add-readme"], this.cwd, account.profile)).trim();
      const expected = canonicalGitHubUrl(fullName).slice(0, -4);
      if (output.toLowerCase() !== expected.toLowerCase()) throw new Error("GitHub CLI returned an unverified repository URL.");
      const metadata: unknown = JSON.parse(await this.run(["repo", "view", fullName, "--json", "nameWithOwner,url,isPrivate"], this.cwd, account.profile));
      if (!metadata || typeof metadata !== "object" || !("nameWithOwner" in metadata) || typeof metadata.nameWithOwner !== "string" ||
        metadata.nameWithOwner.toLowerCase() !== fullName.toLowerCase() || !("url" in metadata) || metadata.url !== output ||
        !("isPrivate" in metadata) || metadata.isPrivate !== (v.visibility === "private")) throw new Error("GitHub repository identity or visibility could not be confirmed.");
      this.operations.set(key, "created");
      result = { fullName, url: output, visibility: v.visibility };
    } catch {
      this.operations.set(key, "uncertain");
      throw new Error(`Repository creation outcome is uncertain. Check https://github.com/${fullName}; do not retry the mutation. The attempt is durably recorded.`);
    }
    if (reference) {
      try { await this.store.saveGitHubCreationResult(key, `${reference}:${key}`, result); }
      catch {
        throw new Error(`GitHub verified creation at ${result.url}, but saving its recovery record failed. Inspect the repository and use existing project settings; do not retry creation.`);
      }
    }
    return JSON.stringify({ ...result, adoptionRequired: true,
      message: "Created. Use existing project settings and explicit Read/Edit grants before cloning or editing. Authentication never grants arbitrary repository access." });
  }
}
