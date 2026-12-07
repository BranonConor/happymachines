import { copyFile, mkdir, open, readFile, rename, rm, stat, unlink } from "node:fs/promises";
import { constants } from "node:fs";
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
  constructor(private readonly file: string) {}
  static async acquireOwnership(file: string): Promise<() => Promise<void>> {
    await mkdir(dirname(file), { recursive: true });
    return acquireFileLock(`${file}.owner`, () => new StoreOwnedError());
  }
  async read(): Promise<Room | LegacyRoom | null> {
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
  write(room: Room): Promise<void> {
    const snapshot = JSON.stringify(room);
    const next = this.queue.then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      const releaseWriteLock = await acquireWriteLock(this.file);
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
          await rename(temporary, this.file);
          this.lastKnownDigest = digest(snapshot);
        } catch (error) {
          await rm(temporary, { force: true });
          throw error;
        }
        const directory = await open(dirname(this.file), "r");
        try { await directory.sync(); } finally { await directory.close(); }
      } finally {
        await releaseWriteLock();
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
      await acquired.writeFile(`${process.pid}\n`);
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

      let owner: number | undefined;
      try { owner = Number((await readFile(lockPath, "utf8")).trim()); }
      catch (readError) {
        if ((readError as NodeJS.ErrnoException).code === "ENOENT") continue;
      }
      if (owner && Number.isSafeInteger(owner) && !processIsRunning(owner)) {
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
