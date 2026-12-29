import { mkdir } from "node:fs/promises";
import { join } from "node:path";

class FixtureSession {
  constructor(sessionId) {
    this.sessionId = sessionId;
    this.listeners = new Set();
    this.timers = new Set();
  }

  onEvent(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event) {
    for (const listener of this.listeners) listener(event);
  }

  later(callback, milliseconds) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      callback();
    }, milliseconds);
    this.timers.add(timer);
  }

  async send(prompt, taskId) {
    const secret = process.env.HAPPYMACHINES_FIXTURE_API_KEY ?? "synthetic-canary";
    this.later(() => this.emit({
      type: "assistant.message_delta",
      ...(taskId ? { taskId } : {}),
      data: { deltaContent: `Synthetic streaming canary: ${secret}` },
    }), 80);
    if (prompt.startsWith("fixture-hold:")) return;
    this.later(() => this.emit({
      type: "assistant.message",
      ...(taskId ? { taskId } : {}),
      data: { content: `Synthetic fixture completed; canary ${secret}` },
    }), 900);
    this.later(() => this.emit({
      type: "session.idle",
      ...(taskId ? { taskId } : {}),
      data: {},
    }), 950);
  }

  async setWorkingDirectory() {}
  async abort() { this.clearTimers(); }
  async disconnect() { this.clearTimers(); this.listeners.clear(); }

  clearTimers() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }
}

export class SdkAdapter {
  constructor() {
    this.sessions = new Map();
    this.nextSession = 1;
    this.search = { capability: { available: false, reason: "Synthetic fixture has no web-search provider." } };
  }

  async probe() {}
  async listModels() { return []; }

  async prepareWorkspace(root, agentId) {
    const workspace = join(root, "agents", agentId);
    await mkdir(workspace, { recursive: true });
    return workspace;
  }

  async create(_workspace, _permission, sessionId) {
    const session = new FixtureSession(sessionId ?? `fixture-session-${this.nextSession++}`);
    this.sessions.set(session.sessionId, session);
    return session;
  }

  async resume(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Synthetic fixture session not found: ${sessionId}`);
    return session;
  }

  async deleteSession(sessionId) { this.sessions.delete(sessionId); }
  async stop() { for (const session of this.sessions.values()) await session.disconnect(); }
}
