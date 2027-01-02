import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

class FixtureSession {
  constructor(sessionId, proposeTeamWork) {
    this.sessionId = sessionId;
    this.proposeTeamWork = proposeTeamWork;
    this.listeners = new Set();
    this.timers = new Set();
    this.workingDirectory = undefined;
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
    if (prompt === "fixture-check-team-tool") {
      this.later(() => this.emit({
        type: "assistant.message", ...(taskId ? { taskId } : {}),
        data: { content: this.proposeTeamWork ? "Fixture team tool available." : "Fixture team tool unavailable." },
      }), 20);
      this.later(() => this.emit({ type: "session.idle", ...(taskId ? { taskId } : {}), data: {} }), 30);
      return;
    }
    if (prompt === "fixture-native-observation") {
      for (const [status, delay] of [["starting", 50], ["working", 200], ["completed", 600], ["released", 2000]]) {
        this.later(() => this.emit({
          type: "native_worker.observed",
          ...(taskId ? { taskId } : {}),
          data: { provider: "codex", workerId: "fixture-native-worker", status, identityConfirmed: true },
        }), delay);
      }
      return;
    }
    const delivery = prompt.match(/^fixture-ceo:delivery:([a-z0-9-]+)/i);
    if (delivery && this.proposeTeamWork) {
      const [, runId] = delivery;
      await this.proposeTeamWork({
        rationale: `Synthetic isolated ${runId} research, implementation and quality delivery`,
        tasks: [
          {
            brief: "Read the fixture repository and report its setup baseline.",
            repositoryAccess: "read",
            successCriteria: ["Report the fixture repository baseline without edits."],
          },
          {
            brief: "Add the synthetic implementation note after research.",
            repositoryAccess: "edit",
            dependsOn: [1],
            successCriteria: ["The implementation note is committed on the isolated branch."],
          },
          {
            brief: "Add the synthetic quality note after implementation.",
            repositoryAccess: "edit",
            dependsOn: [2],
            successCriteria: ["The quality note is committed after implementation."],
          },
        ],
      });
      this.later(() => this.emit({
        type: "assistant.message",
        ...(taskId ? { taskId } : {}),
        data: { content: `Synthetic ${runId} research, implementation and quality work was delegated.` },
      }), 20);
      this.later(() => this.emit({
        type: "session.idle",
        ...(taskId ? { taskId } : {}),
        data: {},
      }), 30);
      return;
    }

    const stage = prompt.startsWith("- Read the fixture repository and report its setup baseline.")
      ? {
          name: "research",
          message: "Fixture baseline: README.md identifies the isolated production-server review fixture.",
        }
      : prompt.startsWith("- Add the synthetic implementation note after research.")
        ? {
            name: "engineering",
            message: "Committed the synthetic implementation note.",
            file: "synthetic-implementation.md",
            content: "Synthetic implementation evidence from the isolated production-server fixture.\n",
          }
        : prompt.startsWith("- Add the synthetic quality note after implementation.")
          ? {
              name: "quality",
              message: "Committed the synthetic quality note.",
              file: "synthetic-quality.md",
              content: "Synthetic quality evidence after the implementation dependency completed.\n",
            }
          : undefined;
    if (stage) {
      if (stage.file) {
        if (!this.workingDirectory) throw new Error(`Synthetic ${stage.name} task has no assigned worktree.`);
        const path = join(this.workingDirectory, "docs", stage.file);
        await mkdir(join(this.workingDirectory, "docs"), { recursive: true });
        await writeFile(path, stage.content);
        execFileSync("git", ["-C", this.workingDirectory, "add", path]);
        execFileSync("git", ["-C", this.workingDirectory, "-c", "user.name=Fixture",
          "-c", "user.email=fixture@example.test", "commit", "-qm", `Add synthetic ${stage.name} note`]);
      }
      const stageLog = process.env.HAPPYMACHINES_FIXTURE_STAGE_LOG;
      if (stageLog) await appendFile(stageLog, `${stage.name}\n`, "utf8");
      this.later(() => this.emit({
        type: "assistant.message",
        ...(taskId ? { taskId } : {}),
        data: { content: stage.message },
      }), 20);
      this.later(() => this.emit({
        type: "session.idle",
        ...(taskId ? { taskId } : {}),
        data: {},
      }), 30);
      return;
    }

    const companyGoal = prompt.match(/^fixture-ceo:(alpha|beta):([a-z0-9-]+)/i);
    if (companyGoal && this.proposeTeamWork) {
      const [, root, runId] = companyGoal;
      await this.proposeTeamWork({
        rationale: `Synthetic isolated ${root} delegation`,
        tasks: [{
          brief: `fixture-${root === "alpha" ? "hold" : "complete"}:${runId}`,
          successCriteria: ["Finish the synthetic root task."],
        }],
      });
      this.later(() => this.emit({
        type: "assistant.message",
        ...(taskId ? { taskId } : {}),
        data: { content: `Synthetic ${root} root was delegated.` },
      }), 20);
      this.later(() => this.emit({
        type: "session.idle",
        ...(taskId ? { taskId } : {}),
        data: {},
      }), 30);
      return;
    }
    const secret = process.env.HAPPYMACHINES_FIXTURE_API_KEY ?? "synthetic-canary";
    this.later(() => this.emit({
      type: "assistant.message_delta",
      ...(taskId ? { taskId } : {}),
      data: { deltaContent: `Synthetic streaming canary: ${secret}` },
    }), 80);
    if (prompt.includes("fixture-hold:")) return;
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

  async setWorkingDirectory(directory) { this.workingDirectory = directory; }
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

  async create(_workspace, _permission, sessionId, _repository, _requestAccess, _getGrant,
    _profile, _personaGuidance, proposeTeamWork) {
    const session = new FixtureSession(sessionId ?? `fixture-session-${this.nextSession++}`, proposeTeamWork);
    this.sessions.set(session.sessionId, session);
    return session;
  }

  async resume(sessionId, _workspace, _permission, _repository, _requestAccess, _getGrant,
    _profile, _personaGuidance, proposeTeamWork) {
    const session = this.sessions.get(sessionId) ?? new FixtureSession(sessionId, proposeTeamWork);
    this.sessions.set(sessionId, session);
    return session;
  }

  async deleteSession(sessionId) { this.sessions.delete(sessionId); }
  async stop() { for (const session of this.sessions.values()) await session.disconnect(); }
}
