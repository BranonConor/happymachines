# HappyMachines agent harness and orchestration proposal

## Direction

Build HappyMachines as a durable work harness around persistent agents. A person should be able to describe an outcome in chat, give an agent read or edit access to a repository, and follow the work through a clear progress view, code changes, and a pull request when one is created. The harness should manage planning, branch and worktree setup, execution, review, recovery, and handoff behind the scenes.

Keep the agent identity and conversation persistent. Make each task a distinct, recoverable run with its own plan, repository, branch/worktree, status, checkpoints, and result. The user should not have to understand worktrees or juggle provider sessions to get work done.

## Product principles

- **Outcome first.** The user describes what should be true; the manager turns that into a small, inspectable plan.
- **Clear capability.** Repository access is Read or Edit. Edit authorizes routine code changes and the harness to create a branch and pull request as needed. Read never writes.
- **Autonomy with evidence.** Routine implementation proceeds without unnecessary approval steps. The UI shows real progress, tool activity, changed files, verification, and blockers.
- **Persistent identity, isolated runs.** An agent keeps its role and history while each assignment has a clean, traceable execution context.
- **Recoverable by design.** Restarting the server or losing a provider connection must not erase the task, lose the last useful checkpoint, or leave the UI pretending work is still active.
- **Trustworthy reporting.** Show actual provider and harness events with concise summaries. Do not present private chain-of-thought as a trace.

## Current architecture to build on

The repository already has a useful seam: provider adapters in `server/codex.ts`, `server/claude.ts`, and `server/sdk.ts` normalize events into `AgentRuntimeEvent` in `server/types.ts`; `server/room.ts` owns room/session state, messages, repository assignments, and worktree behavior; `server/main.ts` exposes HTTP and SSE; the client composes the office and chat in `agent-inc-live/src/office.tsx` and `agent-inc-live/src/conversation-transcript.tsx`.

Keep provider-specific payloads inside adapters. Evolve the neutral event contract and durable run model before adding more UI-only status. Preserve the repository grant as the source of truth for Read/Edit. Treat worktree isolation as an implementation boundary, not as a security sandbox.

## Core concepts

| Concept | Lifetime | Responsibility |
| --- | --- | --- |
| Agent persona | Persistent | Name, role, working preferences, allowed capabilities, and durable conversation identity. |
| Task | Persistent | User goal, acceptance criteria, plan, dependencies, and final outcome. |
| Assignment | Persistent while active | Connects a task to an agent, repository grant, and execution policy. |
| Run | One attempt | Provider session, branch/worktree, checkpoints, event cursor, verification, and terminal result. Retries create a new attempt under the same task. |
| Work item | One plan step | A bounded unit of work with an owner, status, dependency links, and evidence. |
| Repository grant | Persistent policy | Read or Edit capability for a repository; the server enforces it for every run and resume. |
| Artifact | Persistent output | Diff snapshots, logs, verification results, commits, and pull request metadata linked to the run. |

The task is the stable unit of intent. A run can be retried without duplicating the task or losing its history. A branch is an artifact of a run, not the task identity.

## Manager-to-team workflow

1. **Intake:** The manager reads the request, current agent context, repository grant, and relevant project guidance. If the request is actionable, it records the goal and success conditions.
2. **Plan:** It creates a short plan with independent work items, dependencies, and validation steps. Small requests can use one work item without showing a formal plan ceremony.
3. **Prepare:** The harness validates the grant and repository identity, creates or resumes an isolated branch/worktree, and records the run before starting the provider.
4. **Delegate:** The manager assigns work to available specialist workers based on task fit, repo access, current load, and skills. Parallelize only independent work; serialize changes that overlap in files or shared resources.
5. **Observe:** Workers emit durable events. The manager follows progress, detects stalls or failures, updates the task plan, and asks the user only when a real decision or missing input is necessary.
6. **Review:** A reviewer checks the diff against the request and acceptance criteria. The harness runs configured verification and records the results. For a single small change this can be a lightweight self-review step.
7. **Deliver:** The manager reports what changed, what verification ran, and any remaining limitations. Diff, branch, and pull request links live with the code canvas and task, not in settings.

```mermaid
flowchart LR
  U[User request] --> M[Manager records task and plan]
  M --> H[Harness validates grant and prepares run]
  H --> W1[Worker agent]
  H --> W2[Independent worker]
  W1 --> E[Durable event and artifact stream]
  W2 --> E
  E --> R[Review and verification]
  R --> D[Manager delivers result, diff, and PR]
  E -->|failure or restart| C[Checkpoint and recovery]
  C --> W1
```

## Run lifecycle and recovery

Use explicit task and run states, with a small stable vocabulary:

`queued → planning → ready → running → verifying → completed`

Other transitions include `waiting_for_user`, `cancelling`, `cancelled`, `retrying`, `needs_attention`, and `failed`. A disconnected provider is a run condition, not proof that work completed. The manager can resume from a validated checkpoint, or create a new run attempt while retaining prior logs and artifacts.

Persist run identity, assignment, repository and branch identity, provider session reference, event sequence, last checkpoint, current work item, and terminal state. On resume, re-check the repository grant and the saved worktree's repository/branch identity before trusting it. If it fails validation, offer an explicit recovery path that creates a fresh worktree from the recorded branch and preserves the old run for inspection.

Use stable IDs and idempotency keys for start, stop, retry, event append, and artifact update operations. Persist events before publishing them to SSE so reconnecting clients can request events after a sequence cursor. A small append-only event log plus snapshots is enough to start; do not require a large distributed workflow service before the single-machine lifecycle is reliable.

## Event contract and progress UI

Keep one versioned, provider-neutral event envelope:

```ts
type RunEvent = {
  id: string;
  taskId: string;
  runId: string;
  sequence: number;
  timestamp: string;
  type: string;
  workItemId?: string;
  payload: unknown;
};
```

Start with events such as `task.created`, `plan.updated`, `work_item.started`, `assistant.message.delta`, `tool.started`, `tool.completed`, `tool.failed`, `file.changed`, `diff.updated`, `checkpoint.created`, `verification.started`, `verification.completed`, `branch.created`, `pull_request.opened`, `run.waiting_for_user`, `run.failed`, `run.cancelled`, and `run.completed`.

The trace should be built from these real events. Use safe, concise input/output summaries, and avoid dumping secrets or huge tool output into the transcript. Show user-facing progress text separately from tool details. When a provider offers no useful event for a state, say that the agent is working; do not invent a command or claim access to hidden reasoning.

The UI can stay conversational: messages remain the primary narrative, a compact trace groups real work steps, and a code panel tab opens as soon as the run has a repository and branch. The task header can show the active branch and PR. Future sibling tabs can expose terminal output, preview, and run logs without taking over the chat.

## Context and harness engineering

Assemble task context in layers instead of replaying a full conversation into every worker:

1. Product-wide safety and capability rules.
2. Repository `AGENTS.md` and project-specific engineering skill.
3. The agent persona's compact role and preferences.
4. The task goal, acceptance criteria, plan, and relevant recent messages.
5. A repository map, selected files/symbols, and directly relevant implementation conventions.
6. Run checkpoint: completed work, decisions, current branch state, outstanding issues, and next step.
7. Only the skills that match this task (for example UI composition, React performance, shadcn usage, or debugging).

Create a small repository map from source folders, package scripts, entry points, and existing docs; refresh it when relevant files change. Save compact checkpoint summaries at meaningful transitions. Keep memory scoped to persona, project, and task; retrieve only what the active task needs. Include provenance for retrieved decisions so the manager can distinguish project facts from guesses.

## Autonomy and policy

The user-facing policy remains simple: repository Read or Edit. The server should enforce it at every tool and file operation. Edit permits ordinary local edits and branch/PR workflow; it does not imply that the execution environment is a sandbox or grant access to other repositories. Preserve an audit record of which grant authorized each run. Surface unusual, out-of-policy, or unavailable operations as actionable blockers, not as routine confirmation dialogs.

## Recommended delivery sequence

### Phase 1: dependable single-agent runs

- Persist tasks, run attempts, state transitions, and sequenced provider-neutral events. (Task event history, sequence-driven trace ordering, and retry attempt lineage are implemented; see current status.)
- Make start, cancel, reconnect, and retry idempotent.
- Add checkpoint/resume validation for repository and branch identity.
- Refresh file changes and diff snapshots while the agent is working, not only after it exits.
- Make the current trace and code canvas consume the same event/run identifiers.

Implementation status on `feat/personified-agent-workspace`: task identity is persisted for each user work turn, linked to the originating message and assignment, and carries repository/branch context plus a bounded snapshot of its real tool trace. Each code task now gets a dedicated, task-named branch and worktree, while ordinary chat stays in the agent's current workspace. The live agent trace remains capped for UI/runtime efficiency, while each task keeps its own event details after later turns or restart. Task events have per-task monotonic sequence numbers and record task lifecycle, workspace preparation, real tool start/completion/failure summaries, and changes to the task branch's diff manifest; the bounded event history migrates with schema 13 and a backup. Diff manifests store only file paths, statuses, and addition/deletion counts, never patch contents, and are refreshed from the task's validated repository branch. The conversation trace displays the latest saved diff summary. Historical event links remain valid when their detailed trace rows roll out of the shorter trace window, and `/api/task-events` supports validated cursor-based replay with truncation reporting. Restart marks unfinished tasks interrupted; users can retry them, and each retry is a new task attempt in the original run group with explicit lineage, its own transcript/trace, and a recorded outcome. When a prior branch still exists, the harness validates its identity and resumes the exact worktree so uncommitted edits survive. If validation fails, retry stops with an actionable error and preserves the previous attempt instead of silently starting clean. Chat sends and stop actions carry durable request IDs. EventSource reconnects receive a snapshot of in-flight assistant responses, avoiding a frozen partial message after a dropped connection. A task trace can open its recorded branch directly in the code canvas. **Still needed:** explicit named checkpoints and resume-from-checkpoint; manager-owned plans; verification records grounded in actual provider results; task/run separation from the current per-attempt `AgentTask` shape; and startup reconciliation for abandoned worktrees/provider sessions.

Provider trace fidelity is being tightened: permission decisions no longer count as tool completion. Claude Code tool rows finish from the SDK's `tool_result` blocks, and Codex command rows finish from `item/completed`, including an exit code when provided. These events describe observed tool activity; they are not yet a formal verification checklist or proof that a requested outcome is correct.

Recognized verification commands now add `verification.passed`, `verification.failed`, or `verification.blocked` to the durable task event history when their actual provider tool result is received. The UI labels those steps as checks. This is a narrow evidence primitive, not yet a manager-owned verification plan or a guarantee that every project-specific check is recognized.

**Exit condition:** a local run survives browser refresh and server restart, and the user can inspect the accurate branch diff throughout the run.

### Phase 2: manager plans and one worker

- Add a manager-owned task plan and one delegated worker assignment.
- Add a bounded review/verification stage with evidence attached to the task.
- Show task-level progress while preserving the worker's real chat and tool activity.

**Exit condition:** a request moves from chat to plan, work, review, and a trustworthy result without the user managing sessions or worktrees.

### Phase 3: coordinated small teams

- Add dependency-aware scheduling, concurrency limits, and file/repository conflict detection.
- Parallelize independent work; serialize shared-file work and integration.
- Record worker handoffs and reviewer feedback in the task event history.

**Exit condition:** parallel work is faster on independent tasks without increasing merge failures or losing ownership clarity.

### Phase 4: mature autonomy and operations

- Add configurable project policies, resource budgets, retry/backoff policy, and run retention.
- Add manager recovery actions for stale worktrees, provider disconnects, and partial completion.
- Add operational dashboards and structured audit/replay tools for developers.

**Exit condition:** common failures are diagnosable and recoverable from the task UI, with a clear account of what the harness did.

## Measures of quality

Track time from request to reviewable result, completion rate without unnecessary user interruption, recovery rate after disconnect/restart, verification pass rate, integration conflict rate, time spent waiting for the manager, and amount of rework after review. Keep these measures task-level and compare quality as well as speed; tool-call count and message volume are not success metrics.

## Decisions to settle during implementation

| Decision | Recommendation |
| --- | --- |
| Durable storage | Start with the existing local persistence layer and a sequenced event log; add a transactional database only when concurrent workers or multiple server instances require it. |
| Plan approval | Automatically run straightforward plans under Edit access; ask for clarification only when scope, target, or an irreversible external action is genuinely ambiguous. |
| Branch policy | Create a predictable task branch for each edit run; keep branch naming and worktree cleanup automatic and visible in code review UI. |
| Reviewer model | Begin with a bounded reviewer pass using the same acceptance criteria; add dedicated reviewer personas after event and artifact persistence are sound. |
| Parallelism | Opt in only for independent tasks and cap concurrency; never parallelize writes to a shared worktree. |
| User-visible trace | Show work items, meaningful tool activity, file/diff updates, verification, and blockers; never display private chain-of-thought. |

