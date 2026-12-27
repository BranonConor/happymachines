import { copyFile, mkdir, open, readFile, rename, rm, stat, unlink } from "node:fs/promises";
import { constants } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { dirname } from "node:path";
import type { LegacyRoom, Room } from "./types.js";

export interface Store {
  read(): Promise<Room | LegacyRoom | null>;
  write(room: Room): Promise<void>;
}

export class StoreConflictError extends Error {
  constructor() {
    super("Room state changed on disk after this server loaded it. Stop other HappyMachines servers using this state file, then restart; the newer saved state was left untouched.");
    this.name = "StoreConflictError";
  }
}

export class StoreWriteUncertainError extends Error {
  constructor(cause: unknown) {
    super("Room save may have reached disk, but could not be confirmed. Restart before making changes.", { cause });
    this.name = "StoreWriteUncertainError";
  }
}

class StoreBusyError extends Error {
  constructor() {
    super("Another HappyMachines server is saving this room state. Stop duplicate servers and restart this one.");
    this.name = "StoreBusyError";
  }
}

class StoreOwnedError extends Error {
  constructor() {
    super("This room state is already open in another HappyMachines server. Keep using that server or stop it before starting another.");
    this.name = "StoreOwnedError";
  }
}

export class FileStore implements Store {
  private queue: Promise<void> = Promise.resolve();
  private lastKnownDigest: string | null | undefined;
  private outcomeUncertain = false;
  constructor(private readonly file: string) {}
  static async acquireOwnership(file: string): Promise<() => Promise<void>> {
    await mkdir(dirname(file), { recursive: true });
    return acquireFileLock(`${file}.owner`, () => new StoreOwnedError());
  }
  async read(): Promise<Room | LegacyRoom | null> {
    if (this.outcomeUncertain) throw new StoreWriteUncertainError("A previous save could not be confirmed.");
    try {
      const contents = await readFile(this.file, "utf8");
      this.lastKnownDigest = digest(contents);
      return JSON.parse(contents) as Room | LegacyRoom;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        this.lastKnownDigest = null;
        return null;
      }
      throw error;
    }
  }
  protected async syncDirectory(): Promise<void> {
    const directory = await open(dirname(this.file), "r");
    try { await directory.sync(); } finally { await directory.close(); }
  }
  write(room: Room): Promise<void> {
    const snapshot = JSON.stringify(room);
    const next = this.queue.then(async () => {
      if (this.outcomeUncertain) throw new StoreWriteUncertainError("A previous save could not be confirmed.");
      let replaceAttempted = false;
      await mkdir(dirname(this.file), { recursive: true });
      const releaseWriteLock = await acquireWriteLock(this.file);
      try {
        try {
          let previousContents: string | null;
          try { previousContents = await readFile(this.file, "utf8"); }
          catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            previousContents = null;
          }
          const previousDigest = previousContents === null ? null : digest(previousContents);
          // Another app process or an external edit may have replaced the room
          // after this server loaded it. Refuse to overwrite newer work with a
          // stale in-memory snapshot; the person can restart from the latest save.
          if (this.lastKnownDigest !== undefined && previousDigest !== this.lastKnownDigest) {
            throw new StoreConflictError();
          }
          // Direct Store users may write without calling read first. Establish the
          // baseline at their first serialized write.
          if (this.lastKnownDigest === undefined) this.lastKnownDigest = previousDigest;
          // Keep this independent of the current schema number: when the room
          // schema advances, the first write must still preserve the old state.
          if (room.schemaVersion !== undefined && room.schemaVersion >= 2) {
            try {
              const previous = JSON.parse(await readFile(this.file, "utf8")) as { schemaVersion?: number };
              if (previous.schemaVersion === undefined ||
                (previous.schemaVersion !== undefined && previous.schemaVersion >= 2 && previous.schemaVersion < room.schemaVersion)) {
                const backupPath = `${this.file}.v${previous.schemaVersion ?? 1}.bak`;
                await copyFile(this.file, backupPath, constants.COPYFILE_EXCL).catch(async error => {
                  if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
                  if (await readFile(backupPath, "utf8") !== await readFile(this.file, "utf8")) {
                    throw new Error(`Existing ${backupPath} differs from the current state; refusing migration without a matching backup.`);
                  }
                });
                const backup = await open(backupPath, "r");
                try {
                  await backup.chmod(0o600);
                  await backup.sync();
                } finally { await backup.close(); }
              } else if (previous.schemaVersion !== room.schemaVersion) {
                throw new Error("Unknown state schema; refusing to overwrite it.");
              }
            } catch (error) {
              if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
            }
          }
          const temporary = `${this.file}.${randomUUID()}.tmp`;
          try {
            const handle = await open(temporary, "wx", 0o600);
            try {
              await handle.writeFile(snapshot);
              await handle.sync();
            } finally {
              await handle.close();
            }
            replaceAttempted = true;
            await rename(temporary, this.file);
            this.lastKnownDigest = digest(snapshot);
          } catch (error) {
            await rm(temporary, { force: true });
            throw error;
          }
          await this.syncDirectory();
        } finally {
          await releaseWriteLock();
        }
      } catch (error) {
        if (replaceAttempted) {
          // Do not let a later snapshot overwrite a replacement whose outcome is unknown.
          this.outcomeUncertain = true;
          throw new StoreWriteUncertainError(error);
        }
        throw error;
      }
    });
    this.queue = next.catch(() => {});
    return next;
  }
}

async function acquireWriteLock(file: string): Promise<() => Promise<void>> {
  return acquireFileLock(`${file}.lock`, () => new StoreBusyError());
}

async function acquireFileLock(lockPath: string, onBusy: () => Error): Promise<() => Promise<void>> {
  for (let attempt = 0; attempt < 120; attempt++) {
    let handle: Awaited<ReturnType<typeof open>> | undefined;
    try {
      const acquired = await open(lockPath, "wx", 0o600);
      handle = acquired;
      // A wall-clock start marker avoids OS uptime APIs, which can be blocked
      // by restricted macOS runners even when ordinary filesystem access works.
      await acquired.writeFile(JSON.stringify({ version: 1, pid: process.pid, startedAt: Date.now() }) + "\n");
      await acquired.sync();
      return async () => {
        await acquired.close();
        await unlink(lockPath).catch(error => {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        });
      };
    } catch (error) {
      await handle?.close().catch(() => {});
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;

      let owner: { pid: number; startedAt?: number; startedAfterBootMs?: number } | undefined;
      const lockModifiedAt = await stat(lockPath).then(info => info.mtimeMs).catch(() => undefined);
      try { owner = parseLockOwner(await readFile(lockPath, "utf8")); }
      catch (readError) {
        if ((readError as NodeJS.ErrnoException).code === "ENOENT") continue;
      }
      if (owner && !sameProcess(owner, lockModifiedAt)) {
        await unlink(lockPath).catch(error => {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        });
        continue;
      }
      // Give a newly created lock time to receive its PID before considering
      // malformed content abandoned. This also recovers from a process that
      // crashed between creating the lock and writing its owner.
      if (!owner) {
        const age = await stat(lockPath).then(info => Date.now() - info.mtimeMs).catch(() => 0);
        if (age > 30_000) {
          await unlink(lockPath).catch(error => {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          });
          continue;
        }
      }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }
  throw onBusy();
}

function parseLockOwner(contents: string): { pid: number; startedAt?: number; startedAfterBootMs?: number } | undefined {
  const value = contents.trim();
  // Read numeric locks created by earlier HappyMachines versions. They lack
  // enough information to distinguish a live owner from a reused process ID.
  if (/^\d+$/.test(value)) {
    const pid = Number(value);
    return Number.isSafeInteger(pid) && pid > 0 ? { pid } : undefined;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return undefined;
    const record = parsed as { version?: unknown; pid?: unknown; startedAt?: unknown; startedAfterBootMs?: unknown };
    if (record.version !== 1 || !Number.isSafeInteger(record.pid) || (record.pid as number) < 1) return undefined;
    if (Number.isFinite(record.startedAfterBootMs) && (record.startedAfterBootMs as number) >= 0) {
      return { pid: record.pid as number, startedAfterBootMs: record.startedAfterBootMs as number };
    }
    // Read the short-lived wall-clock format written by the previous version
    // of this lock fix while keeping upgrades safe during a running server.
    if (Number.isFinite(record.startedAt) && (record.startedAt as number) >= 0) {
      return { pid: record.pid as number, startedAt: record.startedAt as number };
    }
    return undefined;
  } catch { return undefined; }
}

function sameProcess(owner: { pid: number; startedAt?: number; startedAfterBootMs?: number }, lockModifiedAt?: number): boolean {
  if (!processIsRunning(owner.pid)) return false;
  if (owner.startedAt === undefined && owner.startedAfterBootMs === undefined && lockModifiedAt === undefined) return true;
  try {
    // `etime` is supported by both BSD/macOS and procps/Linux ps. Comparing
    // process age prevents a newly launched, unrelated process from inheriting
    // ownership merely because the OS reused a stale lock's PID.
    const elapsed = execFileSync("ps", ["-o", "etime=", "-p", String(owner.pid)],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 1_000 }).trim();
    const elapsedMs = parseElapsedTime(elapsed);
    if (elapsedMs === undefined) return true;
    const observedStart = Date.now() - elapsedMs;
    if (owner.startedAt !== undefined) return Math.abs(observedStart - owner.startedAt) <= 2_500;
    // Older lock formats recorded a boot-relative timestamp. The lock file's
    // own creation time is a portable fallback for distinguishing a live PID
    // from a later process that inherited a reused PID.
    return observedStart <= lockModifiedAt! + 2_500;
  } catch {
    // If process identity cannot be inspected, fail closed and leave the lock
    // alone. A later restart can retry; deleting a possibly live owner's lock
    // risks allowing two servers to write the same room.
    return true;
  }
}

function parseElapsedTime(value: string): number | undefined {
  // BSD ps emits MM:SS for short-lived processes, while procps may include
  // HH:MM:SS or DD-HH:MM:SS. Accept all three so identity checks work soon
  // after startup as well as for long-running servers.
  const match = /^(?:(\d+)-)?(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return undefined;
  const days = Number(match[1] ?? 0);
  const hasHours = match[2] !== undefined || match[1] !== undefined;
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3]);
  const seconds = Number(match[4]);
  if (![days, hours, minutes, seconds].every(Number.isSafeInteger) || hasHours && hours > 23 ||
      minutes > 59 || seconds > 59) return undefined;
  return (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1_000;
}

function processIsRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

function digest(contents: string): string {
  return createHash("sha256").update(contents).digest("hex");
}
