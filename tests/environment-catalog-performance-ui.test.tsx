import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import { COPILOT_PROFILE } from "../server/providers.js";
import { RoomController } from "../server/room.js";
import { FileStore } from "../server/storage.js";
import type { Adapter, LiveSession } from "../server/types.js";

declare global {
  interface Window { catalogProfileTasks: { start: number; duration: number }[] }
}

class SeedAdapter implements Adapter {
  async probe(): Promise<void> {}
  async prepareWorkspace(root: string, agentId: string): Promise<string> { return join(root, "agents", agentId); }
  async create(): Promise<LiveSession> { throw new Error("Provider sessions are not permitted in this fixture."); }
  async resume(): Promise<LiveSession> { throw new Error("Provider sessions are not permitted in this fixture."); }
  async deleteSession(): Promise<void> {}
  async stop(): Promise<void> {}
}

test("isolated production catalog response and fallback retain usable room options", {
  skip: "The live room picker was removed; room catalog validation remains covered independently.", timeout: 180_000,
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-catalog-profile-")));
  const workspace = join(root, "workspace");
  const env = { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: root, TMPDIR: join(root, "tmp"),
    HAPPYMACHINES_CODEX_HOME: join(root, "codex"), GIT_CONFIG_GLOBAL: join(root, "gitconfig") };
  let server: ChildProcess | undefined;
  let output = "";
  try {
    for (const dir of ["tmp", ".local/worktrees", "workspace", "tests/fixtures"]) {
      await mkdir(join(root, dir), { recursive: true });
    }
    await writeFile(join(workspace, ".deskbound-workspace"), "Synthetic fixture\n");
    await Promise.all([
      cp("server", join(root, "server"), { recursive: true }),
      cp("shared", join(root, "shared"), { recursive: true }),
      cp("agent-inc-live/src/room.ts", join(root, "agent-inc-live/src/room.ts")),
      cp("agent-inc/game", join(root, "agent-inc/game"), { recursive: true }),
      cp(".nvmrc", join(root, ".nvmrc")),
      cp("package.json", join(root, "package.json")),
      symlink(join(process.cwd(), "node_modules"), join(root, "node_modules"), "dir"),
    ]);
    await build({ logLevel: "silent", build: { outDir: join(root, "dist"), emptyOutDir: true, sourcemap: "hidden" } });
    await writeFile(join(root, "agent-inc/game/environments/happymachines.invalid-fixture.json"),
      JSON.stringify({ version: 1, id: "happymachines.invalid-fixture" }));
    await writeFile(join(root, "server/sdk.ts"),
      await readFile(new URL("./fixtures/fake-sdk-adapter.mjs", import.meta.url), "utf8"));
    execFileSync("git", ["init", "-q", "--template=/dev/null", root], { env });
    execFileSync("git", ["-C", root, "remote", "add", "origin", "https://github.com/example/example.git"], { env });
    const state = join(root, ".local/room-state.json");
    const room = await RoomController.open(new SeedAdapter(), new FileStore(state), workspace,
      join(root, ".local/worktrees"), undefined, undefined, undefined, undefined, undefined, undefined, true);
    await room.completeProviderEntryProfile(COPILOT_PROFILE);
    await room.close();
    const listener = createServer();
    listener.listen(0, "127.0.0.1");
    await once(listener, "listening");
    const address = listener.address();
    assert.ok(address && typeof address !== "string");
    const port = address.port;
    await new Promise<void>((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
    server = spawn(process.execPath, ["--import", "tsx", "--import",
      fileURLToPath(new URL("./fixtures/deny-provider-fetch.mjs", import.meta.url)), join(root, "server/main.ts"),
      "--workspace", workspace, "--state", state, "--port", String(port), "--manual-provider-startup"],
    { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
    server.stdout!.on("data", chunk => { output += String(chunk); });
    server.stderr!.on("data", chunk => { output += String(chunk); });
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Server did not start: ${output}`)), 20_000);
      server!.once("exit", code => { clearTimeout(timeout); reject(new Error(`Server exited ${code}: ${output}`)); });
      server!.stdout!.on("data", chunk => {
        if (String(chunk).includes("HappyMachines SDK office:")) { clearTimeout(timeout); resolve(); }
      });
    });
    const origin = `http://127.0.0.1:${port}`;
    const browser = await chromium.launch({ headless: true, args: ["--disable-gpu"],
      executablePath: process.platform === "darwin" ?
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath() });
    try {
      for (const mode of ["production", "fallback", "no-worker", "invalid-runtime"] as const) {
        const fallback = mode === "fallback";
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const statuses: number[] = [];
        const workers: string[] = [];
        let workerFallbackWarnings = 0;
        page.on("worker", worker => { workers.push(worker.url()); });
        page.on("console", message => {
          if (message.type() === "warning" && message.text().includes("Room catalog validation worker unavailable")) {
            workerFallbackWarnings++;
          }
        });
        await page.addInitScript(() => {
          window.catalogProfileTasks = [];
          new PerformanceObserver(list => window.catalogProfileTasks.push(...list.getEntries().map(entry =>
            ({ start: entry.startTime, duration: entry.duration })))).observe({ type: "longtask", buffered: true });
        });
        await page.route("**/*", route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin) return route.abort("blockedbyclient");
          if (fallback && url.pathname === "/api/environment-packs") {
            return route.fulfill({ status: 503, body: "Synthetic catalog failure" });
          }
          if (mode === "invalid-runtime" && url.pathname === "/api/environment-packs") {
            return route.fulfill({ status: 200, json: {
              environments: [{ version: 1, id: "happymachines.invalid-runtime" }],
              issues: [{ fileName: "untrusted-runtime-marker.json", message: "Must not be accepted" }],
            } });
          }
          return route.continue();
        });
        page.on("response", response => {
          if (new URL(response.url()).pathname === "/api/environment-packs") statuses.push(response.status());
        });
        await page.goto(origin);
        await page.getByRole("button", { name: "Open Overview" }).waitFor({ timeout: 45_000 });
        if (mode === "no-worker") {
          await page.evaluate(`Object.defineProperty(window, "Worker", { configurable: true,
            value: function () { throw new Error("Synthetic worker restriction"); } })`);
        }
        const session = await context.newCDPSession(page);
        await session.send("Profiler.enable");
        await session.send("Profiler.setSamplingInterval", { interval: 1000 });
        const profileClock = await page.evaluate(() => performance.now());
        await session.send("Profiler.start");
        await page.evaluate(() => { window.catalogProfileTasks = []; });
        await page.getByRole("button", { name: "Open Overview" }).click();
        await page.getByRole("tab", { name: "Settings", exact: true }).click();
        if (mode === "production" || mode === "no-worker") {
          await page.getByText(/happymachines.invalid-fixture.json/).waitFor({ timeout: 45_000 });
        }
        await page.getByRole("combobox", { name: "Office world" }).click();
        await page.getByRole("option", { name: /HappyMachines Campus/ }).waitFor({ timeout: 45_000 });
        await page.waitForTimeout(500);
        const tasks = await page.evaluate(() => window.catalogProfileTasks);
        const { profile } = await session.send("Profiler.stop");
        const nodes = new Map(profile.nodes.map(node => [node.id, node]));
        let elapsed = profileClock;
        const entries: Record<string, number>[] = tasks.map(() => ({}));
        profile.samples?.forEach((id, index) => {
          const delta = (profile.timeDeltas?.[index] ?? 0) / 1000;
          elapsed += delta;
          const frame = nodes.get(id)?.callFrame;
          const taskIndex = tasks.findIndex(task => elapsed >= task.start && elapsed < task.start + task.duration);
          if (taskIndex >= 0 && frame) {
            const key = `${frame.functionName || "(anonymous)"} ${frame.url}:${frame.lineNumber + 1}:${frame.columnNumber}`;
            entries[taskIndex]![key] = (entries[taskIndex]![key] ?? 0) + delta;
          }
        });
        const largest = tasks.map((task, i) => ({ ...task, top: Object.entries(entries[i]!)
          .sort((a, b) => b[1] - a[1]).slice(0, 3) })).sort((a, b) => b.duration - a.duration).slice(0, 4);
        t.diagnostic(`${mode} catalog statuses ${JSON.stringify(statuses)}; workers ${JSON.stringify(workers)}; ` +
          `${tasks.length} long tasks; largest ${JSON.stringify(largest)}`);
        assert.ok(statuses.includes(fallback ? 503 : 200));
        if (mode !== "no-worker") assert.ok(workers.some(url => url.includes("environment-catalog-worker")),
          "catalog validation runs in a worker");
        else assert.ok(workerFallbackWarnings > 0, "unavailable workers fall back to synchronous validation");
        if (mode === "invalid-runtime") {
          assert.ok(workers.filter(url => url.includes("environment-catalog-worker")).length >= 2,
            "invalid runtime response is rejected and bundled packs are validated separately");
          assert.equal(await page.getByText(/untrusted-runtime-marker.json/).count(), 0);
        }
        await session.detach();
        await context.close();
      }
    } finally { await browser.close(); }
  } finally {
    if (server && server.exitCode === null) {
      const exited = once(server, "exit");
      server.kill("SIGTERM");
      await exited;
    }
    await rm(root, { recursive: true, force: true });
  }
});
