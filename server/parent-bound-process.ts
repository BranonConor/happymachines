/**
 * Start a command under a tiny supervisor that exits with HappyMachines.
 *
 * Some platforms do not have a reliable parent-death signal. The open stdin
 * pipe acts as a lifetime signal instead: when the server exits unexpectedly,
 * the pipe closes, the supervisor gives the command a short grace period, and
 * then kills its dedicated process group. The supervisor itself must be
 * launched inside the same OS sandbox as the command it starts.
 */
export function parentBoundCommand(command: string, args: string[], privateHome: string): { command: string; args: string[] } {
  const supervisor = `const { spawn } = require("node:child_process");
const { rmSync } = require("node:fs");
const [command, privateHome, ...args] = process.argv.slice(1);
let child;
let stopping = false;
let resolveChildStarted;
const childStarted = new Promise(resolve => { resolveChildStarted = resolve; });
const groupExists = pid => {
  if (!pid) return false;
  try { process.kill(-pid, 0); return true; }
  catch (error) { return error.code !== "ESRCH"; }
};
const finish = (code, cleanHome = true) => {
  stopping = true;
  process.stdin.destroy();
  if (cleanHome) try { rmSync(privateHome, { recursive: true, force: true }); } catch {}
  process.exit(code);
};
const stopGroup = async code => {
  // A server exit can close stdin before Node has delivered the spawn event.
  // Wait for that outcome so a just-created command cannot slip past cleanup without a
  // PID for us to signal.
  if (!child?.pid) {
    const started = await childStarted;
    if (!started || !child?.pid) { finish(code); return; }
  }
  if (child?.pid && groupExists(child.pid)) {
    try { process.kill(-child.pid, "SIGTERM"); } catch {}
    const deadline = Date.now() + 700;
    while (Date.now() < deadline && groupExists(child.pid)) await new Promise(resolve => setTimeout(resolve, 40));
    if (groupExists(child.pid)) try { process.kill(-child.pid, "SIGKILL"); } catch {}
    const killDeadline = Date.now() + 500;
    while (Date.now() < killDeadline && groupExists(child.pid)) await new Promise(resolve => setTimeout(resolve, 40));
  }
  finish(code, !child?.pid || !groupExists(child.pid));
};
const stop = () => {
  if (stopping) return;
  stopping = true;
  void stopGroup(130);
};
try {
  child = spawn(command, args, { detached: true, stdio: ["ignore", "inherit", "inherit"], env: process.env });
  child.once("spawn", () => { resolveChildStarted(true); });
  child.once("error", () => { resolveChildStarted(false); if (!stopping) { stopping = true; void stopGroup(127); } });
  child.once("exit", (code, signal) => { if (!stopping) { stopping = true; void stopGroup(signal ? 1 : code ?? 1); } });
} catch {
  stopping = true;
  finish(127);
}
process.stdin.on("end", stop);
process.stdin.on("close", stop);
for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, stop);
process.stdin.resume();`;
  return { command: process.execPath, args: ["-e", supervisor, command, privateHome, ...args] };
}
