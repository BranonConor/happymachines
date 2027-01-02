import { randomUUID } from "node:crypto";
import type { AsyncEntry } from "@napi-rs/keyring";

type KeychainEntry = Pick<AsyncEntry, "setPassword" | "getPassword" | "deleteCredential">;
type EntryFactory = (reference: string) => Promise<KeychainEntry>;

function failure(stage: string, error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  const known = ["NoStorageAccess", "PlatformFailure", "Ambiguous", "NoDefaultStore", "NotSupportedByStore",
    "NoEntry", "BadEncoding", "BadDataFormat", "BadStoreFormat", "Invalid", "GenericFailure"];
  const reason = typeof code === "string" && known.includes(code) ? code : "UnknownFailure";
  return `macOS Keychain ${stage} failed (${reason}). Unlock Keychain and allow HappyMachines access, then retry.`;
}

export interface GitHubSecretStore {
  probe(): Promise<void>;
  read(reference: string): Promise<string | null>;
  write(reference: string, secret: string): Promise<void>;
  remove(reference: string): Promise<void>;
}

/** App-owned entries only. No gh service names, CLI arguments or disk fallback. */
export class GitHubKeychain implements GitHubSecretStore {
  constructor(private readonly platform = process.platform, private readonly createEntry?: EntryFactory) {}
  private async entry(reference: string) {
    if (this.platform !== "darwin") throw new Error("Secure GitHub connection currently requires macOS Keychain.");
    if (this.createEntry) return this.createEntry(reference);
    try {
      const { AsyncEntry } = await import("@napi-rs/keyring");
      return new AsyncEntry("com.happymachines.github-repositories", reference);
    } catch {
      throw new Error("Secure GitHub storage could not load. Restore HappyMachines native dependencies, then retry.");
    }
  }
  async probe(): Promise<void> {
    const entry = await this.entry(`probe-${randomUUID()}`);
    const value = randomUUID();
    let problem = "";
    let stage = "write";
    try {
      await entry.setPassword(value);
      stage = "read";
      if (await entry.getPassword() !== value) problem = "macOS Keychain readback did not match. GitHub sign-in has not started; retry.";
    } catch (error) {
      problem = failure(stage, error);
    }
    try { await entry.deleteCredential(); }
    catch (error) { problem = [problem, failure("probe cleanup", error)].filter(Boolean).join(" "); }
    if (problem) throw new Error(problem);
  }
  async read(reference: string): Promise<string | null> {
    try { return await (await this.entry(reference)).getPassword(); }
    catch (error) { throw new Error(failure("read", error)); }
  }
  async write(reference: string, secret: string): Promise<void> {
    try { await (await this.entry(reference)).setPassword(secret); }
    catch (error) { throw new Error(failure("write", error)); }
  }
  async remove(reference: string): Promise<void> {
    try { await (await this.entry(reference)).deleteCredential(); }
    catch (error) { throw new Error(`GitHub is disabled. ${failure("disconnect cleanup", error)}`); }
  }
}
