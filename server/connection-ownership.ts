import { closeSync, openSync, unlinkSync, writeFileSync } from "node:fs";
import { lstat, mkdir, realpath } from "node:fs/promises";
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
  const marker = `${canonicalFile}.owner`;
  let descriptor: number;
  try {
    descriptor = openSync(marker, "wx", 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`Provider credential store ${canonicalFile} is already owned or has an abandoned ownership marker. Stop all HappyMachines servers using this store before following the manual recovery instructions in docs/safety-and-data.md. Changing --state or --port does not select another credential store.`);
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
  try {
    const info = await lstat(canonicalFile);
    if (!info.isFile() || info.nlink !== 1) {
      throw new Error(`Provider credential store ${canonicalFile} must be a regular file with no other hard links; symbolic links are not supported.`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const store = new ConnectionStore(canonicalFile);
  await store.init();
  return store;
}
