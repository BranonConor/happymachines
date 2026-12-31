import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentTaskEventType } from "../shared/agent-task-events.js";
import { COMPANY_ACTIVITY_FIXTURE } from "../agent-inc-live/src/company-activity-fixture.js";
import { projectWorldActivity } from "../agent-inc-live/src/world-activity.js";

test("canonical synthetic activity fixture resolves the expected lifecycle cues", () => {
  const expected: Record<string, { presence: string; notice: string | null; recovery?: string; character?: string }> = {
    "identity-ready": { presence: "waiting", notice: null },
    queued: { presence: "waiting", notice: null },
    "turn-started": { presence: "thinking", notice: "thinking" },
    research: { presence: "working", notice: "research" },
    handoff: { presence: "thinking", notice: "delegating" },
    implementation: { presence: "working", notice: "editing" },
    "parallel-tools": { presence: "working", notice: "checks" },
    "multiple-roots": { presence: "working", notice: "checks" },
    "permission-wait": { presence: "blocked", notice: "blocked" },
    verification: { presence: "working", notice: "checks" },
    review: { presence: "waiting", notice: "review" },
    completed: { presence: "waiting", notice: "complete", character: "celebrating" },
    settled: { presence: "waiting", notice: null },
    cancelled: { presence: "waiting", notice: null },
    failed: { presence: "blocked", notice: "blocked", recovery: "error" },
    "stale-connection": { presence: "away", notice: "blocked", recovery: "disconnected" },
    reconnected: { presence: "working", notice: "research" },
    "unknown-event": { presence: "thinking", notice: "thinking" },
  };

  assert.deepEqual(COMPANY_ACTIVITY_FIXTURE.map(step => step.id), Object.keys(expected));
  for (const step of COMPANY_ACTIVITY_FIXTURE) {
    const projection = projectWorldActivity(step.actor, step.now, step.task);
    const want = expected[step.id]!;
    assert.equal(projection.presence, want.presence, step.id);
    assert.equal(projection.workstationNotice, want.notice, step.id);
    assert.equal(projection.recoveryCue ?? undefined, want.recovery, step.id);
    assert.equal(projection.characterCue ?? undefined, want.character, step.id);
  }
});

test("queued and idle fixture frames never produce active work cues", () => {
  for (const id of ["identity-ready", "queued"]) {
    const step = COMPANY_ACTIVITY_FIXTURE.find(item => item.id === id)!;
    const projection = projectWorldActivity(step.actor, step.now, step.task);
    assert.equal(step.task, undefined);
    assert.equal(projection.presence, "waiting");
    assert.equal(projection.workstationNotice, null);
  }
});

test("pending delegation proposals stay distinct from accepted handoffs", () => {
  const step = COMPANY_ACTIVITY_FIXTURE.find(item => item.id === "turn-started")!;
  const proposal = {
    ...step.task!,
    events: [{ id: "proposal", sequence: 2, type: "delegation.proposed" as AgentTaskEventType,
      occurredAt: step.now, summary: "Suggested a follow-up task." }],
  };
  assert.equal(projectWorldActivity(step.actor, step.now, proposal).workstationNotice, "thinking");

  const accepted = {
    ...proposal,
    events: [{ id: "delegated", sequence: 3, type: "task.delegated" as AgentTaskEventType,
      occurredAt: step.now + 1, summary: "Assigned a follow-up task." }],
  };
  assert.equal(projectWorldActivity(step.actor, step.now + 1, accepted).workstationNotice, "delegating");
});

test("snapshot replay and incrementally accumulated events resolve identical activity", () => {
  const states = new Map<string, {
    taskId: string;
    events: Map<string, NonNullable<typeof COMPANY_ACTIVITY_FIXTURE[number]["task"]>["events"][number]>;
  }>();

  for (const step of COMPANY_ACTIVITY_FIXTURE) {
    const agents = [
      { id: "synthetic-coworker-a", actor: step.actor, task: step.task },
      ...(step.relatedAgents ?? []),
    ];
    for (const agent of agents) {
      if (!agent.task) {
        states.delete(agent.id);
        continue;
      }
      let state = states.get(agent.id);
      if (!state || state.taskId !== agent.task.id) {
        state = { taskId: agent.task.id, events: new Map() };
        states.set(agent.id, state);
      }
      for (const event of agent.task.events) {
        const current = state.events.get(event.id);
        if (!current || event.sequence > current.sequence) state.events.set(event.id, event);
      }
      const incrementallyProjectedTask = {
        ...agent.task,
        events: [...state.events.values()].sort((a, b) => a.sequence - b.sequence || a.id.localeCompare(b.id)),
      };
      assert.deepEqual(projectWorldActivity(agent.actor, step.now, agent.task),
        projectWorldActivity(agent.actor, step.now, incrementallyProjectedTask), `${step.id} · ${agent.id}`);
    }
  }
});

test("multiple roots remain distinct and reconnect reuses its snapshot without replay effects", () => {
  const parallel = COMPANY_ACTIVITY_FIXTURE.find(step => step.id === "multiple-roots")!;
  assert.equal(parallel.relatedAgents?.length, 1);
  assert.notEqual(parallel.task?.id, parallel.relatedAgents?.[0]?.task?.id);
  assert.equal(projectWorldActivity(parallel.actor, parallel.now, parallel.task).workstationNotice, "checks");
  assert.equal(projectWorldActivity(parallel.relatedAgents![0]!.actor, parallel.now,
    parallel.relatedAgents![0]!.task).workstationNotice, "thinking");

  const research = COMPANY_ACTIVITY_FIXTURE.find(step => step.id === "research")!;
  const reconnected = COMPANY_ACTIVITY_FIXTURE.find(step => step.id === "reconnected")!;
  assert.deepEqual(
    projectWorldActivity(research.actor, research.now, research.task),
    projectWorldActivity(reconnected.actor, reconnected.now, reconnected.task),
  );
  assert.equal(reconnected.task?.events.filter(event => event.type === "tool.started").length, 1,
    "reconnect projects one current tool event, not repeated celebration or work effects");
});

test("missing tool-end events retain current work and late duplicates cannot displace newer evidence", () => {
  const research = COMPANY_ACTIVITY_FIXTURE.find(step => step.id === "research")!;
  assert.equal(projectWorldActivity(research.actor, research.now, research.task).workstationNotice, "research");

  const runningTask = research.task!;
  const lateAndDuplicate = {
    ...runningTask,
    events: [
      ...runningTask.events,
      { id: "late-start", sequence: 1, type: "task.started" as AgentTaskEventType,
        occurredAt: 1_000, summary: "Late duplicate start." },
      { ...runningTask.events[1]! },
    ],
  };
  assert.equal(projectWorldActivity(research.actor, research.now, lateAndDuplicate).workstationNotice, "research");
});

test("unknown runtime event types fall back to generic known task state", () => {
  const step = COMPANY_ACTIVITY_FIXTURE.find(item => item.id === "unknown-event")!;
  const withUnknownType = {
    ...step.task!,
    events: [{ ...step.task!.events[0]!, type: "tool.future-event" as AgentTaskEventType }],
  };
  const projection = projectWorldActivity(step.actor, step.now, withUnknownType);
  assert.equal(projection.presence, "thinking");
  assert.equal(projection.workstationNotice, "thinking");
});

test("unknown tool names are generic work and newer cancellation immediately clears stale traces", () => {
  const step = COMPANY_ACTIVITY_FIXTURE.find(item => item.id === "research")!;
  const task = {
    ...step.task!,
    trace: [{ id: "unknown-tool", title: "Frobulate", toolName: "Frobulator", status: "running" as const }],
    events: [{ id: "unknown-start", sequence: 1, type: "tool.started" as const,
      traceStepId: "unknown-tool", occurredAt: step.now, summary: "Frobulate" }],
  };
  const active = projectWorldActivity(step.actor, step.now, task);
  assert.equal(active.presence, "working");
  assert.equal(active.workstationNotice, "working");

  const cancelled = {
    ...task,
    events: [...task.events, { id: "cancelled", sequence: 2, type: "task.cancelled" as const,
      occurredAt: step.now + 1, summary: "Cancelled" }],
  };
  const afterCancellation = projectWorldActivity(step.actor, step.now + 1, cancelled);
  assert.equal(afterCancellation.presence, "waiting");
  assert.equal(afterCancellation.workstationNotice, null);
  assert.equal(projectWorldActivity(step.actor, step.now + 2, { ...task, id: "next-task" }).workstationNotice, "working",
    "a newer task snapshot does not wait for an earlier animation to finish");
});

test("fixture events use stable evidence IDs and bounded non-sensitive summaries", () => {
  const seen = new Set<string>();
  for (const step of COMPANY_ACTIVITY_FIXTURE) {
    const taskSnapshots = [step.task, ...(step.relatedAgents ?? []).map(agent => agent.task)];
    for (const event of taskSnapshots.flatMap(snapshot => snapshot?.events ?? [])) {
      assert.match(event.id, /^event-[a-z-]+$/);
      assert.ok(event.sequence >= 0);
      assert.ok(event.summary.length <= 1_000);
      seen.add(event.id);
    }
  }
  assert.equal(seen.size, 15);
});
