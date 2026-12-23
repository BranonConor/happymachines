import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cp, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

async function unusedPort(): Promise<number> {
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  assert.ok(address && typeof address !== "string");
  await new Promise<void>((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return address.port;
}

test("isolated server rejects another state/port and releases ownership on SIGTERM with an open event stream", { timeout: 20_000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "connection-server-"));
  let owner: ChildProcess | undefined;
  try {
    await mkdir(join(root, "agent-inc"), { recursive: true });
    await mkdir(join(root, "agent-inc-live/src"), { recursive: true });
    await mkdir(join(root, "tmp"));
    await Promise.all([
      cp("server", join(root, "server"), { recursive: true }),
      cp("shared", join(root, "shared"), { recursive: true }),
      cp("agent-inc-live/src/room.ts", join(root, "agent-inc-live/src/room.ts")),
      cp("agent-inc/game", join(root, "agent-inc/game"), { recursive: true }),
      cp(".nvmrc", join(root, ".nvmrc")),
      cp("package.json", join(root, "package.json")),
      symlink(join(process.cwd(), "node_modules"), join(root, "node_modules"), "dir")
    ]);
    execFileSync("git", ["init", "-q", root]);
    execFileSync("git", ["-C", root, "remote", "add", "origin", "https://github.com/example/example.git"]);
    const port = await unusedPort();
    const secondPort = await unusedPort();
    const preload = fileURLToPath(new URL("./fixtures/deny-provider-fetch.mjs", import.meta.url));
    const launch = (workspace: string, state: string, selectedPort: number, migrate = false) => spawn(process.execPath, [
      "--import", "tsx", "--import", preload, join(root, "server/main.ts"),
      "--workspace", join(root, workspace), "--state", join(root, state), "--port", String(selectedPort),
      ...(migrate ? ["--migrate-provider-store"] : [])
    ], { cwd: root, env: { ...process.env, HOME: root, TMPDIR: join(root, "tmp"),
      HAPPYMACHINES_CODEX_HOME: join(root, "codex") }, stdio: ["ignore", "pipe", "pipe"] });
    await mkdir(join(root, ".local"));
    const legacy = join(root, ".local/connections.json");
    const initial = JSON.stringify({ hostId: "fake-host", credentials: [] }, null, 2);
    await writeFile(legacy, initial);
    const noMigration = launch("workspace-a", "state-a.json", port);
    let migrationError = "";
    noMigration.stderr!.on("data", chunk => { migrationError += String(chunk); });
    const [withoutFlag] = await once(noMigration, "exit");
    assert.equal(withoutFlag, 1);
    assert.match(migrationError, /explicit migration/);
    assert.equal(await readFile(legacy, "utf8"), initial);
    owner = launch("workspace-a", "state-a.json", port, true);
    let ownerErrors = "";
    owner.stderr!.on("data", chunk => { ownerErrors += String(chunk); });
    const lines = createInterface({ input: owner.stdout! });
    let ready = false;
    for await (const line of lines) {
      if (line.includes("HappyMachines SDK office:")) { ready = true; break; }
    }
    assert.ok(ready, ownerErrors);
    const file = join(root, ".local/provider-credentials/connections.json");
    const original = await readFile(file, "utf8");
    assert.equal(original, initial);
    await assert.rejects(lstat(legacy), { code: "ENOENT" });
    const loser = launch("workspace-b", "state-b.json", secondPort);
    let errors = "";
    loser.stderr!.on("data", chunk => { errors += String(chunk); });
    const [code] = await once(loser, "exit");
    assert.equal(code, 1, errors);
    assert.match(errors, /already owned.*--state or --port/);
    assert.equal(await readFile(file, "utf8"), original);
    const cookie = await new Promise<string>((resolve, reject) => {
      get(`http://127.0.0.1:${port}/`, response => {
        response.resume();
        const header = response.headers["set-cookie"]?.[0];
        header ? resolve(header.split(";")[0]) : reject(new Error("Missing session cookie"));
      }).on("error", reject);
    });
    const stream = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
      get(`http://127.0.0.1:${port}/api/events`, { headers: { cookie } }, resolve).on("error", reject);
    });
    assert.equal(stream.statusCode, 200);
    stream.resume();
    owner.kill("SIGTERM");
    const [exitCode, signal] = await once(owner, "exit");
    assert.equal(exitCode, 0, ownerErrors);
    assert.equal(signal, null);
    await assert.rejects(readFile(`${file}.owner`), { code: "ENOENT" });
    assert.equal(await readFile(file, "utf8"), original);
    execFileSync("git", ["-C", root, "remote", "remove", "origin"]);
    const startupFailure = launch("workspace-c", "state-c.json", secondPort);
    startupFailure.stderr!.resume();
    const [failedCode] = await once(startupFailure, "exit");
    assert.equal(failedCode, 1);
    await assert.rejects(readFile(`${file}.owner`), { code: "ENOENT" });
    assert.equal(await readFile(file, "utf8"), original);
  } finally {
    if (owner?.exitCode === null && owner.signalCode === null) {
      owner.kill("SIGKILL");
      await once(owner, "exit");
    }
    await rm(root, { recursive: true, force: true });
  }
});
