import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { get, request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("manual startup serves a saved errored agent without starting the provider runtime", { timeout: 20_000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "manual-provider-start-"));
  let server: ChildProcess | undefined;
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
    await mkdir(join(root, "workspace"));
    const workspace = await realpath(join(root, "workspace"));
    await writeFile(join(workspace, ".deskbound-workspace"), "fixture");
    await writeFile(join(root, "state.json"), JSON.stringify({
      workspace, connected: false, error: null, revision: 0,
      agents: [{ id: "agent-1", sessionId: "session-1", workspace, workspaceKind: "root",
        deskIndex: 0, archived: false, createdAt: 1, updatedAt: 1, phase: "error",
        activity: "Saved provider error", messages: [] }]
    }));
    const credentialCanary = "z9k4w7";
    await mkdir(join(root, ".local/provider-credentials"), { recursive: true });
    await writeFile(join(root, ".local/provider-credentials/connections.json"), JSON.stringify({
      hostId: "fixture", credentials: [], claudeCredentials: [
        { id: "fixture-claude", provider: "claude", token: credentialCanary, label: "Fixture", updatedAt: 1 },
      ],
    }));
    const listener = createServer();
    listener.listen(0, "127.0.0.1");
    await once(listener, "listening");
    const address = listener.address();
    assert.ok(address && typeof address !== "string");
    const port = address.port;
    await new Promise<void>((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
    const preload = fileURLToPath(new URL("./fixtures/deny-provider-fetch.mjs", import.meta.url));
    const denyRuntime = fileURLToPath(new URL("./fixtures/deny-copilot-runtime.mjs", import.meta.url));
    const marker = join(root, "provider-started");
    const launch = (manual: boolean) => spawn(process.execPath, ["--import", "tsx", "--import", preload, "--import", denyRuntime,
      join(root, "server/main.ts"), "--workspace", workspace, "--state", join(root, "state.json"), "--port", String(port),
      ...(manual ? ["--manual-provider-startup"] : [])], {
      cwd: root, env: { PATH: process.env.PATH, HOME: root, TMPDIR: join(root, "tmp"),
        HAPPYMACHINES_CODEX_HOME: join(root, "codex"), TEST_COPILOT_MARKER: marker },
      stdio: ["ignore", "pipe", "pipe"]
    });
    server = launch(true);
    let errors = "";
    server.stderr!.on("data", chunk => { errors += String(chunk); });
    const lines = createInterface({ input: server.stdout! });
    let ready = false;
    for await (const line of lines) {
      if (line.includes("Provider session restoration is paused")) { ready = true; break; }
    }
    assert.ok(ready, errors);
    const cookie = await new Promise<string>((resolve, reject) => {
      get(`http://127.0.0.1:${port}/`, response => {
        response.resume();
        const header = response.headers["set-cookie"]?.[0];
        header ? resolve(header.split(";")[0]) : reject(new Error("Missing session cookie"));
      }).on("error", reject);
    });
    const state = await new Promise<{ agents: { sessionConnection: string; activity: string }[] }>((resolve, reject) => {
      get(`http://127.0.0.1:${port}/api/state`, { headers: { cookie } }, response => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", chunk => { body += chunk; });
        response.on("end", () => { try { resolve(JSON.parse(body)); } catch (error) { reject(error); } });
      }).on("error", reject);
    });
    assert.equal(state.agents[0].sessionConnection, "paused");
    assert.equal(state.agents[0].activity, "Saved provider error");
    for (const route of ["meeting-create", "meeting-advance", "meeting-cancel", "meeting-draft-plan",
      "meeting-draft-save", "meeting-finish", "meeting-start-followups"]) {
      const status = await new Promise<number | undefined>((resolve, reject) => {
        const post = request(`http://127.0.0.1:${port}/api/${route}`, {
          method: "POST", headers: { cookie, origin: `http://127.0.0.1:${port}`, "content-type": "application/json" },
        }, response => { response.resume(); response.on("end", () => resolve(response.statusCode)); });
        post.on("error", reject);
        post.end("{}");
      });
      assert.equal(status, 404, `${route} must no longer be accessible`);
    }
    const saveTeam = (body: object) => new Promise<{ status: number | undefined; body: {
      error?: string; personas?: { id: string; teamMemberIds?: string[] }[];
    } }>((resolve, reject) => {
      const post = request(`http://127.0.0.1:${port}/api/persona-delegation-team`, {
        method: "POST", headers: { cookie, origin: `http://127.0.0.1:${port}`, "content-type": "application/json" },
      }, response => {
        let data = "";
        response.setEncoding("utf8");
        response.on("data", chunk => { data += chunk; });
        response.on("end", () => { try { resolve({ status: response.statusCode, body: JSON.parse(data) }); } catch (error) { reject(error); } });
      });
      post.on("error", reject);
      post.end(JSON.stringify(body));
    });
    const selected = await saveTeam({ personaId: "agent-1", memberIds: [], expectedMembers: null });
    assert.equal(selected.status, 200);
    assert.deepEqual(selected.body.personas?.find(persona => persona.id === "agent-1")?.teamMemberIds, []);
    const stale = await saveTeam({ personaId: "agent-1", memberIds: null, expectedMembers: null });
    assert.equal(stale.status, 422);
    assert.match(stale.body.error ?? "", /changed elsewhere/);
    assert.equal((await saveTeam({ personaId: "agent-1", memberIds: null, expectedMembers: "invalid" })).status, 422);
    const legacy = await saveTeam({ personaId: "agent-1", memberIds: null });
    assert.equal(legacy.status, 200);
    assert.equal(legacy.body.personas?.find(persona => persona.id === "agent-1")?.teamMemberIds, undefined);
    const failure = await new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
      const post = request(`http://127.0.0.1:${port}/api/model-default`, {
        method: "POST", headers: { cookie, origin: `http://127.0.0.1:${port}`, "content-type": "application/json" },
      }, response => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", chunk => { body += chunk; });
        response.on("end", () => { resolve({ status: response.statusCode, body }); });
      });
      post.on("error", reject);
      post.end(credentialCanary); // Deliberately invalid JSON echoed by the parser's error.
    });
    assert.equal(failure.status, 400);
    assert.ok(!failure.body.includes(credentialCanary));
    assert.match(failure.body, /\[redacted\]/);
    await new Promise(resolve => setTimeout(resolve, 100));
    await assert.rejects(readFile(marker), { code: "ENOENT" });
    server.kill("SIGTERM");
    const [exitCode, signal] = await once(server, "exit");
    assert.equal(exitCode, 0, errors);
    assert.equal(signal, null);
    assert.ok(!errors.includes(credentialCanary), "the corresponding request-error log is also sanitized");
    await assert.rejects(readFile(marker), { code: "ENOENT" });
    server = launch(false);
    server.stdout!.resume();
    server.stderr!.on("data", chunk => { errors += String(chunk); });
    let started = false;
    for (let i = 0; i < 200 && !started; i++) {
      try { started = (await readFile(marker, "utf8")) === "unexpected provider startup"; }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      if (!started) await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.ok(started, `The non-manual control did not reach the stubbed runtime: ${errors}`);
    server.kill("SIGTERM");
    const [controlExitCode, controlSignal] = await once(server, "exit");
    assert.equal(controlExitCode, 0, errors);
    assert.equal(controlSignal, null);
  } finally {
    if (server?.exitCode === null && server.signalCode === null) {
      server.kill("SIGKILL");
      await once(server, "exit");
    }
    await rm(root, { recursive: true, force: true });
  }
});
