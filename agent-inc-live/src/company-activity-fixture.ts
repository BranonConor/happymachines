import type { AgentTaskEventType } from "../../shared/agent-task-events.js";
import type { WorldActorActivitySnapshot, WorldTaskActivitySnapshot } from "./world-activity-contract";

export type CompanyActivityFixtureStep = {
  id: string;
  title: string;
  description: string;
  now: number;
  actor: WorldActorActivitySnapshot;
  task?: WorldTaskActivitySnapshot;
  relatedAgents?: readonly { id: string; actor: WorldActorActivitySnapshot; task?: WorldTaskActivitySnapshot }[];
};

const taskId = "synthetic-root-task";
const startedAt = 1_000;

function event(id: string, sequence: number, type: AgentTaskEventType, summary: string,
  traceStepId?: string, occurredAt = startedAt + sequence * 100): WorldTaskActivitySnapshot["events"][number] {
  return { id, sequence, type, occurredAt, summary, ...(traceStepId ? { traceStepId } : {}) };
}

function task(events: WorldTaskActivitySnapshot["events"], options: {
  id?: string;
  status?: WorldTaskActivitySnapshot["status"];
  needsHumanAttention?: boolean;
  completedAt?: number;
  trace?: WorldTaskActivitySnapshot["trace"];
} = {}): WorldTaskActivitySnapshot {
  return {
    version: 1,
    id: options.id ?? taskId,
    status: options.status ?? "running",
    updatedAt: events.at(-1)?.occurredAt ?? startedAt,
    ...(options.completedAt === undefined ? {} : { completedAt: options.completedAt }),
    needsHumanAttention: options.needsHumanAttention ?? false,
    events,
    trace: options.trace ?? [],
  };
}

const taskStarted = event("event-started", 1, "task.started", "Founder request accepted.");
const researchStarted = event("event-research-started", 2, "tool.started", "Search web", "trace-research");
const researchCompleted = event("event-research-completed", 3, "tool.completed", "Research complete", "trace-research");
const delegated = event("event-delegated", 4, "task.delegated", "Follow-up assigned to a teammate.");
const editStarted = event("event-edit-started", 5, "tool.started", "Edit source files", "trace-edit");
const testsStarted = event("event-tests-started", 6, "tool.started", "Run tests", "trace-tests");
const editCompleted = event("event-edit-completed", 7, "tool.completed", "Edits complete", "trace-edit");
const testsCompleted = event("event-tests-completed", 8, "tool.completed", "Tests complete", "trace-tests");
const verificationStarted = event("event-verification-started", 9, "verification.started", "Run the configured checks.");
const reviewReady = event("event-review-ready", 10, "review.automated", "Review requires a human decision.");
const taskCompleted = event("event-task-completed", 11, "task.completed", "Implementation task completed.");
const cancellation = event("event-cancelled", 1, "task.cancelled", "Synthetic task canceled.", undefined, 5_000);
const failure = event("event-failed", 1, "task.failed", "Synthetic task failed.", undefined, 6_000);
const secondRootStarted = event("event-second-root-started", 1, "task.started",
  "Independent synthetic root started.", undefined, 2_500);
const unknownSignal = event("event-unknown", 1, "task.started", "Synthetic start.", undefined, 9_000);

const trace = (id: string, title: string, toolName: string, status: "running" | "done" = "running") => ({
  id, title, toolName, status,
});

export const COMPANY_ACTIVITY_FIXTURE: readonly CompanyActivityFixtureStep[] = [
  {
    id: "identity-ready",
    title: "Identity ready",
    description: "An existing synthetic coworker is idle. No provider session is created.",
    now: 900,
    actor: { status: "idle", activity: "Ready", updatedAt: 900 },
  },
  {
    id: "queued",
    title: "Request queued",
    description: "Queued work is not active execution; the scene remains at a neutral idle state.",
    now: 950,
    actor: { status: "idle", activity: "Queued request · not running", updatedAt: 950 },
  },
  {
    id: "turn-started",
    title: "Turn active",
    description: "The persisted task-start event is the first evidence of an active turn.",
    now: 1_200,
    actor: { status: "thinking", activity: "Working", updatedAt: 1_200 },
    task: task([taskStarted]),
  },
  {
    id: "research",
    title: "Research",
    description: "A current tool-start event and running trace support the research cue.",
    now: 1_500,
    actor: { status: "tool", activity: "Research", updatedAt: 1_500 },
    task: task([taskStarted, researchStarted], {
      trace: [trace("trace-research", "Search web", "Web search")],
    }),
  },
  {
    id: "handoff",
    title: "Handoff",
    description: "A real delegated-task event follows the completed research tool.",
    now: 1_800,
    actor: { status: "thinking", activity: "Helpers at work", updatedAt: 1_800 },
    task: task([taskStarted, researchStarted, researchCompleted, delegated], {
      trace: [trace("trace-research", "Search web", "Web search", "done")],
    }),
  },
  {
    id: "implementation",
    title: "Implementation",
    description: "A running edit tool is shown as generic implementation work.",
    now: 2_100,
    actor: { status: "tool", activity: "Editing", updatedAt: 2_100 },
    task: task([taskStarted, researchStarted, researchCompleted, delegated, editStarted], {
      trace: [
        trace("trace-research", "Search web", "Web search", "done"),
        trace("trace-edit", "Edit source files", "File edit"),
      ],
    }),
  },
  {
    id: "parallel-tools",
    title: "Parallel tools",
    description: "Concurrent work collapses to a single representative cue; no extra worker is invented.",
    now: 2_400,
    actor: { status: "tool", activity: "Checks", updatedAt: 2_400 },
    task: task([taskStarted, researchStarted, researchCompleted, delegated, editStarted, testsStarted], {
      trace: [
        trace("trace-research", "Search web", "Web search", "done"),
        trace("trace-edit", "Edit source files", "File edit"),
        trace("trace-tests", "Run tests", "Test runner"),
      ],
    }),
  },
  {
    id: "multiple-roots",
    title: "Multiple roots",
    description: "Two distinct synthetic task roots remain attached to their own coworker identities.",
    now: 2_600,
    actor: { status: "tool", activity: "Checks", updatedAt: 2_600 },
    task: task([taskStarted, researchStarted, researchCompleted, delegated, editStarted, testsStarted], {
      trace: [
        trace("trace-research", "Search web", "Web search", "done"),
        trace("trace-edit", "Edit source files", "File edit"),
        trace("trace-tests", "Run tests", "Test runner"),
      ],
    }),
    relatedAgents: [{
      id: "synthetic-coworker-b",
      actor: { status: "thinking", activity: "Working", updatedAt: 2_600 },
      task: task([secondRootStarted], { id: "synthetic-independent-root" }),
    }],
  },
  {
    id: "permission-wait",
    title: "Blocked state",
    description: "The fixture supplies an explicit blocked status; it does not claim a provider approval event.",
    now: 2_700,
    actor: { status: "blocked", activity: "Waiting for permission", updatedAt: 2_700 },
    task: task([taskStarted, researchStarted, researchCompleted, delegated, editStarted, testsStarted], {
      trace: [
        trace("trace-research", "Search web", "Web search", "done"),
        trace("trace-edit", "Edit source files", "File edit"),
        trace("trace-tests", "Run tests", "Test runner"),
      ],
    }),
  },
  {
    id: "verification",
    title: "Verification",
    description: "The verification-start event provides a checks cue after the tool snapshots settle.",
    now: 3_000,
    actor: { status: "tool", activity: "Checks", updatedAt: 3_000 },
    task: task([taskStarted, researchStarted, researchCompleted, delegated, editStarted, testsStarted,
      editCompleted, testsCompleted, verificationStarted], {
      trace: [
        trace("trace-research", "Search web", "Web search", "done"),
        trace("trace-edit", "Edit source files", "File edit", "done"),
        trace("trace-tests", "Run tests", "Test runner", "done"),
      ],
    }),
  },
  {
    id: "review",
    title: "Review",
    description: "A completed task with human attention needed stays visibly in review.",
    now: 3_300,
    actor: { status: "idle", activity: "Ready", updatedAt: 3_300 },
    task: task([taskStarted, researchStarted, researchCompleted, delegated, editStarted, testsStarted,
      editCompleted, testsCompleted, verificationStarted, reviewReady], {
      status: "completed",
      needsHumanAttention: true,
      completedAt: 3_200,
      trace: [
        trace("trace-research", "Search web", "Web search", "done"),
        trace("trace-edit", "Edit source files", "File edit", "done"),
        trace("trace-tests", "Run tests", "Test runner", "done"),
      ],
    }),
  },
  {
    id: "completed",
    title: "Completed",
    description: "Completion produces only the existing brief celebration cue, then settles.",
    now: 3_800,
    actor: { status: "idle", activity: "Ready", updatedAt: 3_800 },
    task: task([taskStarted, researchStarted, researchCompleted, delegated, editStarted, testsStarted,
      editCompleted, testsCompleted, verificationStarted, reviewReady, taskCompleted], {
      status: "completed",
      completedAt: 3_500,
      trace: [
        trace("trace-research", "Search web", "Web search", "done"),
        trace("trace-edit", "Edit source files", "File edit", "done"),
        trace("trace-tests", "Run tests", "Test runner", "done"),
      ],
    }),
  },
  {
    id: "settled",
    title: "Settled",
    description: "After the short celebration window, the completed task no longer drives activity.",
    now: 10_000,
    actor: { status: "idle", activity: "Ready", updatedAt: 10_000 },
    task: task([taskStarted, researchStarted, researchCompleted, delegated, editStarted, testsStarted,
      editCompleted, testsCompleted, verificationStarted, reviewReady, taskCompleted], {
      status: "completed",
      completedAt: 3_500,
    }),
  },
  {
    id: "cancelled",
    title: "Cancelled",
    description: "Cancellation settles without implying successful delivery.",
    now: 5_100,
    actor: { status: "idle", activity: "Ready", updatedAt: 5_100 },
    task: task([cancellation], { status: "cancelled", completedAt: 5_000 }),
  },
  {
    id: "failed",
    title: "Failed",
    description: "A durable failed outcome remains visible as an error state.",
    now: 6_100,
    actor: { status: "idle", activity: "Ready", updatedAt: 6_100 },
    task: task([failure], { status: "failed", completedAt: 6_000 }),
  },
  {
    id: "stale-connection",
    title: "Stale connection",
    description: "An offline snapshot is unavailable, not evidence of ongoing work.",
    now: 8_000,
    actor: { status: "offline", activity: "Connection stale", updatedAt: 4_000 },
  },
  {
    id: "reconnected",
    title: "Reconnect snapshot",
    description: "A reconnect rebuilds current activity from the same bounded task snapshot, without replaying old effects.",
    now: 8_500,
    actor: { status: "tool", activity: "Research", updatedAt: 8_500 },
    task: task([taskStarted, researchStarted], {
      id: "synthetic-reconnect-root",
      trace: [trace("trace-research", "Search web", "Web search")],
    }),
  },
  {
    id: "unknown-event",
    title: "Unknown event",
    description: "An unrecognized event type falls back to generic known task state.",
    now: 9_100,
    actor: { status: "tool", activity: "Working", updatedAt: 9_100 },
    task: task([{ ...unknownSignal, type: "task.future-event" as AgentTaskEventType }]),
  },
];
