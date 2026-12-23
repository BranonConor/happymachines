import { closeSync, fsyncSync, openSync, unlinkSync, writeFileSync } from "node:fs";
import { chmod, lstat, mkdir, open, readFile, readdir, realpath, rename } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { ConnectionStore } from "./connections.js";

/**
 * The marker is removed only at process exit, after no asynchronous provider
 * work can continue. A crash leaves it behind for conservative manual recovery.
 */
export async function openOwnedConnectionStore(file: string): Promise<ConnectionStore> {
  const requested = resolve(file);
  await mkdir(dirname(requested), { recursive: true, mode: 0o700 });
  const directory = await realpath(dirname(requested));
  const canonicalFile = join(directory, basename(requested));
  acquireOwner(canonicalFile);
  await validateCredentialFile(canonicalFile);
  const store = new ConnectionStore(canonicalFile);
  await store.init();
  return store;
}

function acquireOwner(file: string): void {
  const marker = `${file}.owner`;
  let descriptor: number;
  try {
    descriptor = openSync(marker, "wx", 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`Provider credential store ${file} is already owned or has an abandoned ownership marker. Stop all HappyMachines servers using this store before following the manual recovery instructions in docs/safety-and-data.md. Changing --state or --port does not select another credential store.`);
    }
    throw error;
  }
  process.once("exit", () => {
    try {
      unlinkSync(marker);
      closeSync(descriptor);
    } catch (error) {
      console.error(`Could not release provider credential ownership at ${marker}:`, error);
      process.exitCode = 1;
    }
  });
  writeFileSync(descriptor, `HappyMachines process ${process.pid}\n`);
}

async function validateCredentialFile(file: string): Promise<boolean> {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.nlink !== 1) {
      throw new Error(`Provider credential store ${file} must be a regular file with no other hard links; symbolic links are not supported.`);
    }
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return false;
  }
}

const LEGACY_GUARD = "HappyMachines private credential directory: do not remove without offline rollback.\n";

async function syncDirectory(directory: string): Promise<void> {
  const handle = await open(directory, "r");
  try { await handle.sync(); } finally { await handle.close(); }
}

async function validateCredentialContents(file: string, label: string): Promise<void> {
  let data: unknown;
  try { data = JSON.parse(await readFile(file, "utf8")); }
  catch { throw new Error(`The ${label} provider credential file is unreadable; refusing to replace it.`); }
  if (!data || typeof data !== "object" || typeof (data as { hostId?: unknown }).hostId !== "string" ||
      !Array.isArray((data as { credentials?: unknown }).credentials)) {
    throw new Error(`The ${label} provider credential file has an invalid shape; refusing to replace it.`);
  }
}

/**
 * Keep the old ownership marker as a durable guard, so older servers refuse to
 * create a divergent store. The separate active marker serializes new servers.
 */
export async function openPrivateConnectionStore(localPath: string, migrateLegacy = false): Promise<ConnectionStore> {
  await mkdir(localPath, { recursive: true, mode: 0o700 });
  const local = await realpath(localPath);
  const legacy = join(local, "connections.json");
  const directory = join(local, "provider-credentials");
  const file = join(directory, "connections.json");
  acquireOwner(join(local, "provider-credentials"));

  const legacyExists = await validateCredentialFile(legacy);
  if (legacyExists && !migrateLegacy) {
    throw new Error("A legacy provider credential store needs explicit migration. Stop all older servers and restart with --migrate-provider-store; see docs/safety-and-data.md.");
  }
  try { await mkdir(directory, { mode: 0o700 }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  const info = await lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink() || await realpath(directory) !== directory) {
    throw new Error("The private provider credential directory must be a real directory, not a symbolic link.");
  }
  await chmod(directory, 0o700);
  const newExists = await validateCredentialFile(file);
  if (legacyExists && newExists) {
    throw new Error("Both legacy and private provider credential stores exist. Stop all servers and reconcile them offline; neither was changed.");
  }
  if ((await readdir(local)).some(name => /^connections\.json\..+\.tmp$/.test(name))) {
    throw new Error("Legacy credential temporary files exist. Stop all servers and resolve them offline before startup; see docs/safety-and-data.md.");
  }
  if (legacyExists) await validateCredentialContents(legacy, "legacy");
  if (newExists) await validateCredentialContents(file, "private");
  const guard = `${legacy}.owner`;
  let guardCreated = false;
  try {
    const fd = openSync(guard, "wx", 0o600);
    try { writeFileSync(fd, LEGACY_GUARD); fsyncSync(fd); } finally { closeSync(fd); }
    await syncDirectory(local);
    guardCreated = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const marker = await lstat(guard);
    if (!marker.isFile() || marker.nlink !== 1 || await readFile(guard, "utf8") !== LEGACY_GUARD) {
      throw new Error("The legacy provider credential store is already owned or has an abandoned ownership marker. Stop all servers and follow offline recovery in docs/safety-and-data.md.");
    }
  }
  if (await validateCredentialFile(legacy) !== legacyExists || await validateCredentialFile(file) !== newExists) {
    throw new Error("Provider credential paths changed during startup; refusing to choose a store. Stop all servers and inspect both locations offline.");
  }
  if ((await readdir(local)).some(name => /^connections\.json\..+\.tmp$/.test(name))) {
    throw new Error("Legacy credential temporary files exist. Stop all servers and resolve them offline before startup; see docs/safety-and-data.md.");
  }
  if (!guardCreated && !legacyExists && !newExists) {
    throw new Error("The provider credential migration guard exists but neither store is present. Stop all servers and recover the store offline; refusing to create an empty store.");
  }
  if (legacyExists) {
    await rename(legacy, file);
    try { await syncDirectory(directory); await syncDirectory(local); }
    catch (error) { throw new Error("Provider credential migration renamed the store, but directory sync failed; durability is unconfirmed. Stop and inspect both locations offline.", { cause: error }); }
  }
  return openOwnedConnectionStore(file);
}
