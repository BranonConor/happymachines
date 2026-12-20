import { lstat, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const OWNER_FILE = ".happymachines-owner.json";
const ORPHAN_GRACE_MS = 60_000;

/** Create an isolated temporary home and record which server owns its lifetime. */
export async function createPrivateRuntimeHome(kind: "check" | "preview"): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), `happymachines-${kind}-`));
  try {
    await writeFile(join(directory, OWNER_FILE), JSON.stringify({ version: 1, pid: process.pid, createdAt: Date.now() }),
      { flag: "wx", mode: 0o600 });
    return directory;
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

/**
 * Remove only old HappyMachines runtime homes whose owning server process is
 * gone. A live or unreadable owner is always left alone. The command runners
 * already bind child lifetime to the server; this handles the host temp folder
 * left behind when that server exits before its normal cleanup path runs.
 */
export async function cleanAbandonedPrivateRuntimeHomes(): Promise<number> {
  const root = resolve(tmpdir());
  let rootReal: string;
  try { rootReal = await realpath(root); } catch { return 0; }
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); } catch { return 0; }

  let removed = 0;
  for (const entry of entries) {
    const match = /^happymachines-(?:check|preview)-[A-Za-z0-9_-]+$/.test(entry.name);
    if (!match || !entry.isDirectory()) continue;
    const directory = join(root, entry.name);
    try {
      const info = await lstat(directory);
      if (!info.isDirectory() || info.isSymbolicLink() || Date.now() - info.mtimeMs < ORPHAN_GRACE_MS) continue;
      const canonical = await realpath(directory);
      if (resolve(canonical) !== resolve(rootReal, entry.name)) continue;
      const ownerPath = join(canonical, OWNER_FILE);
      const ownerInfo = await lstat(ownerPath);
      if (!ownerInfo.isFile() || ownerInfo.isSymbolicLink() || ownerInfo.size > 512) continue;
      const owner = JSON.parse(await readFile(ownerPath, "utf8")) as { version?: unknown; pid?: unknown; createdAt?: unknown };
      if (owner.version !== 1 || !Number.isSafeInteger(owner.pid) || (owner.pid as number) < 1 ||
          !Number.isSafeInteger(owner.createdAt) || Date.now() - (owner.createdAt as number) < ORPHAN_GRACE_MS) continue;
      try {
        // EPERM means a process with that PID still exists; conservatively
        // retain the home rather than risk cleaning up another live run.
        process.kill(owner.pid as number, 0);
        continue;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") continue;
      }
      // The runner's parent-death handling stops its child process group. Only
      // after the owner is confirmed gone do we remove this private directory.
      await rm(canonical, { recursive: true, force: true });
      removed += 1;
    } catch { /* Invalid, active, or inaccessible folders are retained safely. */ }
  }
  return removed;
}
