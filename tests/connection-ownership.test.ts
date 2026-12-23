import assert from "node:assert/strict";
import { fork, type ChildProcess } from "node:child_process";
import { chmod, link, lstat, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const fixture = fileURLToPath(new URL("./fixtures/connection-owner-child.ts", import.meta.url));
const initial = JSON.stringify({ hostId: "host", credentials: [{ id: "account", provider: "chatgpt",
  clientId: "client", subject: "subject", idToken: "id", accessToken: "old-access", refreshToken: "old-refresh",
  scopes: ["chatgpt.tokens.use.direct"], expiresAt: 0, updatedAt: 1, storageConsent: "plaintext-v1" }] }, null, 2);

function child(file: string, mode?: string): ChildProcess {
  return fork(fixture, mode ? [file, mode] : [file], { execArgv: ["--import", "tsx"], stdio: ["pipe", "ignore", "pipe", "ipc"] });
}
async function message(process: ChildProcess): Promise<Record<string, unknown>> {
  const [result] = await once(process, "message");
  return result as Record<string, unknown>;
}
async function exited(process: ChildProcess): Promise<[number | null, NodeJS.Signals | null]> {
  if (process.exitCode !== null || process.signalCode !== null) return [process.exitCode, process.signalCode];
  return await once(process, "exit") as [number | null, NodeJS.Signals | null];
}

test("one process owns a canonical credential store until exit; another store remains usable", async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-owner-"));
  const file = join(root, "connections.json");
  const alias = join(root, "alias");
  let owner: ChildProcess | undefined;
  let other: ChildProcess | undefined;
  try {
    await writeFile(file, initial, { mode: 0o600 });
    await chmod(root, 0o700);
    await symlink(root, alias);
    owner = child(file);
    assert.deepEqual(await message(owner), { event: "ready", hostId: "host" });
    assert.equal(await readFile(file, "utf8"), initial);
    assert.equal((await lstat(file)).mode & 0o777, 0o600);
    assert.equal((await lstat(root)).mode & 0o777, 0o700);

    const loser = child(join(alias, "connections.json"));
    const failure = await message(loser);
    assert.equal(failure.event, "failed");
    assert.match(String(failure.message), /already owned.*--state or --port/);
    assert.deepEqual(await exited(loser), [1, null]);
    assert.equal(await readFile(file, "utf8"), initial);

    other = child(join(root, "other", "connections.json"));
    assert.equal((await message(other)).event, "ready");
    owner.send("refresh");
    assert.equal((await message(owner)).event, "network");
    const refreshed = await message(owner);
    assert.equal(refreshed.event, "refreshed");
    assert.equal((refreshed.credential as { refreshToken: string }).refreshToken, "rotated-refresh");
    owner.send("disconnect");
    const disconnected = await message(owner);
    assert.deepEqual(disconnected.registration, { id: "account", clientId: "client", subject: "subject" });
    const disk = JSON.parse(await readFile(file, "utf8"));
    assert.equal(disk.hostId, "host");
    assert.deepEqual(disk.credentials, []);
    assert.deepEqual(disk.registrations, [{ id: "account", clientId: "client", subject: "subject" }]);
    owner.send("stop");
    assert.deepEqual(await exited(owner), [0, null]);
    const successor = child(file);
    assert.equal((await message(successor)).event, "ready");
    successor.send("stop");
    assert.deepEqual(await exited(successor), [0, null]);
    other.send("stop");
    assert.deepEqual(await exited(other), [0, null]);
  } finally {
    if (owner?.exitCode === null && owner.signalCode === null) owner.kill("SIGKILL");
    if (other?.exitCode === null && other.signalCode === null) other.kill("SIGKILL");
    await rm(root, { recursive: true, force: true });
  }
});

test("startup failure releases ownership, while a crash requires explicit offline recovery", async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-crash-"));
  const file = join(root, "connections.json");
  try {
    await writeFile(file, "{invalid", { mode: 0o600 });
    const failed = child(file);
    assert.match(String((await message(failed)).message), /unreadable/);
    assert.deepEqual(await exited(failed), [1, null]);
    await writeFile(file, initial);
    const laterFailure = child(file, "fail-after-open");
    assert.match(String((await message(laterFailure)).message), /injected startup failure/);
    assert.deepEqual(await exited(laterFailure), [1, null]);
    assert.equal(await readFile(file, "utf8"), initial);
    const owner = child(file);
    assert.equal((await message(owner)).event, "ready");
    owner.kill("SIGKILL");
    assert.deepEqual(await exited(owner), [null, "SIGKILL"]);
    const blocked = child(file);
    assert.match(String((await message(blocked)).message), /abandoned ownership marker/);
    assert.deepEqual(await exited(blocked), [1, null]);
    assert.equal(await readFile(file, "utf8"), initial);
    await rm(`${file}.owner`);
    const recovered = child(file);
    assert.equal((await message(recovered)).event, "ready");
    recovered.send("stop");
    assert.deepEqual(await exited(recovered), [0, null]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("shutdown does not release ownership while an in-flight refresh can still commit", { timeout: 10_000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-inflight-"));
  const file = join(root, "connections.json");
  let owner: ChildProcess | undefined;
  try {
    await writeFile(file, initial);
    owner = child(file);
    assert.equal((await message(owner)).event, "ready");
    owner.send("refresh-delayed");
    assert.equal((await message(owner)).event, "network");
    owner.send("stop");
    const loser = child(file);
    assert.match(String((await message(loser)).message), /already owned/);
    assert.deepEqual(await exited(loser), [1, null]);
    owner.stdin!.write("release\n");
    assert.deepEqual(await exited(owner), [0, null]);
    const disk = JSON.parse(await readFile(file, "utf8"));
    assert.equal(disk.credentials[0].refreshToken, "rotated-refresh");
    const successor = child(file);
    assert.equal((await message(successor)).event, "ready");
    successor.send("stop");
    assert.deepEqual(await exited(successor), [0, null]);
  } finally {
    if (owner?.exitCode === null && owner.signalCode === null) owner.kill("SIGKILL");
    await rm(root, { recursive: true, force: true });
  }
});

test("credential symlinks, hard links and pre-existing marker symlinks fail closed", async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-links-"));
  try {
    const target = join(root, "target");
    const file = join(root, "connections.json");
    await writeFile(target, initial);
    await symlink(target, file);
    const symlinked = child(file);
    assert.match(String((await message(symlinked)).message), /regular file/);
    assert.deepEqual(await exited(symlinked), [1, null]);
    await rm(file);
    await link(target, file);
    const hardlinked = child(file);
    assert.match(String((await message(hardlinked)).message), /hard links/);
    assert.deepEqual(await exited(hardlinked), [1, null]);
    await rm(file);
    await symlink(target, `${file}.owner`);
    const marker = child(file);
    assert.match(String((await message(marker)).message), /already owned/);
    assert.deepEqual(await exited(marker), [1, null]);
    assert.equal(await readFile(target, "utf8"), initial);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("private store migration requires explicit action, preserves bytes, and blocks older servers", async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-private-"));
  const legacy = join(root, "connections.json");
  const file = join(root, "provider-credentials", "connections.json");
  let owner: ChildProcess | undefined;
  try {
    await writeFile(legacy, initial);
    const refused = child(root, "private");
    assert.match(String((await message(refused)).message), /explicit migration/);
    assert.deepEqual(await exited(refused), [1, null]);
    assert.equal(await readFile(legacy, "utf8"), initial);
    await assert.rejects(lstat(`${legacy}.owner`), { code: "ENOENT" });

    owner = child(root, "migrate");
    assert.deepEqual(await message(owner), { event: "ready", hostId: "host" });
    assert.equal(await readFile(file, "utf8"), initial);
    await assert.rejects(lstat(legacy), { code: "ENOENT" });
    assert.equal((await lstat(join(root, "provider-credentials"))).mode & 0o777, 0o700);
    const second = child(root, "private");
    assert.match(String((await message(second)).message), /already owned/);
    assert.deepEqual(await exited(second), [1, null]);
    owner.send("stop");
    assert.deepEqual(await exited(owner), [0, null]);
    const older = child(legacy);
    assert.match(String((await message(older)).message), /already owned/);
    assert.deepEqual(await exited(older), [1, null]);
    assert.equal(await readFile(file, "utf8"), initial);

    owner = child(root, "private");
    assert.equal((await message(owner)).event, "ready");
    owner.send("refresh");
    assert.equal((await message(owner)).event, "network");
    assert.equal((await message(owner)).event, "refreshed");
    owner.send("disconnect");
    assert.equal((await message(owner)).event, "disconnected");
    owner.send("stop");
    assert.deepEqual(await exited(owner), [0, null]);
    const disk = JSON.parse(await readFile(file, "utf8"));
    assert.deepEqual(disk.credentials, []);
    assert.equal(disk.registrations[0].id, "account");
  } finally {
    if (owner?.exitCode === null && owner.signalCode === null) owner.kill("SIGKILL");
    await rm(root, { recursive: true, force: true });
  }
});

test("private store refuses ambiguous files, stale legacy markers, temporary files, and linked directories", async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-private-refuse-"));
  const legacy = join(root, "connections.json");
  const directory = join(root, "provider-credentials");
  try {
    await writeFile(legacy, initial);
    await mkdir(directory);
    await writeFile(join(directory, "connections.json"), initial);
    let attempt = child(root, "migrate");
    assert.match(String((await message(attempt)).message), /Both legacy and private/);
    assert.deepEqual(await exited(attempt), [1, null]);
    assert.equal(await readFile(legacy, "utf8"), initial);
    await rm(legacy);
    await writeFile(join(directory, "connections.json"), "{}");
    attempt = child(root, "private");
    assert.match(String((await message(attempt)).message), /invalid shape/);
    assert.deepEqual(await exited(attempt), [1, null]);
    assert.equal(await readFile(join(directory, "connections.json"), "utf8"), "{}");
    await writeFile(legacy, initial);
    await rm(join(directory, "connections.json"));
    await writeFile(`${legacy}.old.tmp`, "fixture");
    attempt = child(root, "migrate");
    assert.match(String((await message(attempt)).message), /temporary files/);
    assert.deepEqual(await exited(attempt), [1, null]);
    await rm(legacy);
    attempt = child(root, "private");
    assert.match(String((await message(attempt)).message), /temporary files/);
    assert.deepEqual(await exited(attempt), [1, null]);
    await writeFile(legacy, initial);
    await rm(`${legacy}.old.tmp`);
    await writeFile(`${legacy}.owner`, "old owner");
    attempt = child(root, "migrate");
    assert.match(String((await message(attempt)).message), /abandoned ownership marker/);
    assert.deepEqual(await exited(attempt), [1, null]);
    await rm(`${legacy}.owner`);
    await rm(directory, { recursive: true });
    await symlink(root, directory);
    attempt = child(root, "migrate");
    assert.match(String((await message(attempt)).message), /real directory/);
    assert.deepEqual(await exited(attempt), [1, null]);
    assert.equal(await readFile(legacy, "utf8"), initial);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("private store crash recovery keeps the legacy guard and refuses to replace a missing store", async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-private-crash-"));
  const file = join(root, "provider-credentials", "connections.json");
  let owner: ChildProcess | undefined;
  try {
    await writeFile(join(root, "connections.json"), initial);
    owner = child(root, "migrate");
    assert.equal((await message(owner)).event, "ready");
    owner.kill("SIGKILL");
    assert.deepEqual(await exited(owner), [null, "SIGKILL"]);
    const blocked = child(root, "private");
    assert.match(String((await message(blocked)).message), /abandoned ownership marker/);
    assert.deepEqual(await exited(blocked), [1, null]);
    await rm(join(root, "provider-credentials.owner"));
    await rm(`${file}.owner`);
    owner = child(root, "private");
    assert.equal((await message(owner)).event, "ready");
    owner.send("stop");
    assert.deepEqual(await exited(owner), [0, null]);
    assert.equal(await readFile(file, "utf8"), initial);
    await rm(file);
    const missing = child(root, "private");
    assert.match(String((await message(missing)).message), /neither store is present/);
    assert.deepEqual(await exited(missing), [1, null]);
    await assert.rejects(lstat(file), { code: "ENOENT" });
    const older = child(join(root, "connections.json"));
    assert.match(String((await message(older)).message), /already owned/);
    assert.deepEqual(await exited(older), [1, null]);
  } finally {
    if (owner?.exitCode === null && owner.signalCode === null) owner.kill("SIGKILL");
    await rm(root, { recursive: true, force: true });
  }
});

test("migration respects a live legacy owner and resumes safely from a pre-rename guarded state", async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-private-resume-"));
  const legacy = join(root, "connections.json");
  const file = join(root, "provider-credentials", "connections.json");
  let owner: ChildProcess | undefined;
  try {
    await writeFile(legacy, initial);
    owner = child(legacy);
    assert.equal((await message(owner)).event, "ready");
    const blocked = child(root, "migrate");
    assert.match(String((await message(blocked)).message), /already owned/);
    assert.deepEqual(await exited(blocked), [1, null]);
    assert.equal(await readFile(legacy, "utf8"), initial);
    owner.send("stop");
    assert.deepEqual(await exited(owner), [0, null]);
    owner = child(root, "migrate");
    assert.equal((await message(owner)).event, "ready");
    owner.send("stop");
    assert.deepEqual(await exited(owner), [0, null]);
    await rename(file, legacy);
    const needsAction = child(root, "private");
    assert.match(String((await message(needsAction)).message), /explicit migration/);
    assert.deepEqual(await exited(needsAction), [1, null]);
    owner = child(root, "migrate");
    assert.equal((await message(owner)).event, "ready");
    assert.equal(await readFile(file, "utf8"), initial);
    owner.send("stop");
    assert.deepEqual(await exited(owner), [0, null]);
  } finally {
    if (owner?.exitCode === null && owner.signalCode === null) owner.kill("SIGKILL");
    await rm(root, { recursive: true, force: true });
  }
});

test("private atomic remnants block fresh initialization, migration, and existing stores without changing files", async () => {
  for (const state of ["fresh", "legacy", "private"] as const) {
    const root = await mkdtemp(join(tmpdir(), "connection-private-remnant-"));
    let attempt: ChildProcess | undefined;
    try {
      const directory = join(root, "provider-credentials");
      await mkdir(directory);
      const remnant = join(directory, "connections.json.fake.tmp");
      await writeFile(remnant, initial);
      if (state === "legacy") await writeFile(join(root, "connections.json"), initial);
      if (state === "private") await writeFile(join(directory, "connections.json"), initial);
      attempt = child(root, state === "legacy" ? "migrate" : "private");
      assert.match(String((await message(attempt)).message), /private credential temporary files/i);
      assert.deepEqual(await exited(attempt), [1, null]);
      assert.equal(await readFile(remnant, "utf8"), initial);
      await assert.rejects(lstat(join(root, "connections.json.owner")), { code: "ENOENT" });
      if (state !== "private") await assert.rejects(lstat(join(directory, "connections.json")), { code: "ENOENT" });
      else assert.equal(await readFile(join(directory, "connections.json"), "utf8"), initial);
    } finally {
      if (attempt?.exitCode === null && attempt.signalCode === null) attempt.kill("SIGKILL");
      await rm(root, { recursive: true, force: true });
    }
  }
});

test("fresh initialization recovers after staged, guard and initial-commit failures without replacing an established store", async () => {
  for (const phase of ["before-stage", "after-stage-write", "after-stage", "after-guard", "after-initial-commit"]) {
    const root = await mkdtemp(join(tmpdir(), "connection-private-init-"));
    let owner: ChildProcess | undefined;
    try {
      owner = child(root, `fail-init-${phase}`);
      assert.match(String((await message(owner)).message), /injected/, phase);
      assert.deepEqual(await exited(owner), [1, null]);
      owner = child(root, "private");
      assert.equal((await message(owner)).event, "ready", phase);
      owner.send("stop");
      assert.deepEqual(await exited(owner), [0, null]);
      const file = join(root, "provider-credentials", "connections.json");
      const before = await readFile(file, "utf8");
      assert.deepEqual(JSON.parse(before).credentials, []);
      await rm(file);
      const missing = child(root, "private");
      assert.match(String((await message(missing)).message), /neither store is present/);
      assert.deepEqual(await exited(missing), [1, null]);
      await assert.rejects(lstat(file), { code: "ENOENT" });
    } finally {
      if (owner?.exitCode === null && owner.signalCode === null) owner.kill("SIGKILL");
      await rm(root, { recursive: true, force: true });
    }
  }
});

test("incomplete or conflicting initial stage is preserved for offline recovery", async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-private-stage-"));
  const stage = join(root, "provider-credentials", "initial-store.json");
  try {
    const failed = child(root, "fail-init-after-stage-open");
    assert.match(String((await message(failed)).message), /injected/);
    assert.deepEqual(await exited(failed), [1, null]);
    const incomplete = child(root, "private");
    assert.match(String((await message(incomplete)).message), /staged initial provider store is incomplete/);
    assert.deepEqual(await exited(incomplete), [1, null]);
    assert.equal(await readFile(stage, "utf8"), "");
    await writeFile(stage, JSON.stringify({ hostId: "fixture", credentials: [] }));
    await writeFile(join(root, "connections.json"), initial);
    const conflict = child(root, "migrate");
    assert.match(String((await message(conflict)).message), /staged initial store and an existing/);
    assert.deepEqual(await exited(conflict), [1, null]);
    assert.equal(await readFile(join(root, "connections.json"), "utf8"), initial);
    assert.ok(await readFile(stage, "utf8"));
  } finally { await rm(root, { recursive: true, force: true }); }
});
