import { randomUUID } from "node:crypto";

export interface GitHubSecretStore {
  probe(): Promise<void>;
  read(reference: string): Promise<string | null>;
  write(reference: string, secret: string): Promise<void>;
  remove(reference: string): Promise<void>;
}

/** App-owned entries only. No gh service names, CLI arguments or disk fallback. */
export class GitHubKeychain implements GitHubSecretStore {
  constructor(private readonly platform = process.platform) {}
  private async entry(reference: string) {
    if (this.platform !== "darwin") throw new Error("Secure GitHub connection currently requires macOS Keychain.");
    try {
      const { AsyncEntry } = await import("@napi-rs/keyring");
      return new AsyncEntry("com.happymachines.github-repositories", reference);
    } catch {
      throw new Error("Secure GitHub storage is unavailable. Ask your server administrator to enable macOS Keychain.");
    }
  }
  async probe(): Promise<void> {
    const entry = await this.entry(`probe-${randomUUID()}`);
    const value = randomUUID();
    try {
      await entry.setPassword(value);
      if (await entry.getPassword() !== value) throw new Error("Keychain verification failed.");
    } catch {
      throw new Error("Unlock macOS Keychain and try again. GitHub sign-in has not started.");
    } finally {
      try { await entry.deletePassword(); }
      catch { throw new Error("Keychain cleanup failed. Ask your server administrator before connecting GitHub."); }
    }
  }
  async read(reference: string): Promise<string | null> {
    try { return await (await this.entry(reference)).getPassword(); }
    catch { throw new Error("Unlock macOS Keychain and try again."); }
  }
  async write(reference: string, secret: string): Promise<void> {
    try { await (await this.entry(reference)).setPassword(secret); }
    catch { throw new Error("GitHub credentials could not be saved securely."); }
  }
  async remove(reference: string): Promise<void> {
    try { await (await this.entry(reference)).deletePassword(); }
    catch { throw new Error("GitHub is disabled, but Keychain cleanup failed. Unlock Keychain and disconnect again."); }
  }
}
