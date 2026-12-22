import assert from "node:assert/strict";
import { fork, type ChildProcess } from "node:child_process";
import { chmod, link, lstat, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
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
