# HappyMachines technical reference

HappyMachines is a local, single-user workspace with a persistent CEO
conversation and a read-only campus projection of observed native workers. The
app starts provider-native sessions created by HappyMachines and does not
connect to sessions already running in provider apps or CLIs. Legacy coworker
records and their work remain preserved. See the
[Living Company architecture](architecture/living-company.md) for current
provider visibility and remaining gates; legacy team details below describe
preserved infrastructure, not the intended new-office workflow.

## Install and run

Use Git, npm, Node.js **22.23.1**, and a WebGL-capable browser. The
repository pins Node.js **22.23.1** in `.nvmrc`, `.node-version`, and the Volta
configuration. With nvm, run `nvm install && nvm use`. App commands require the
exact pinned version and pass it to their child processes; `npm run
node:check` shows the selected runtime.

```sh
git clone https://github.com/BranonConor/happymachines.git
cd happymachines
npm install
npm run dev
```

The default command creates a dedicated workspace and state under `.local/` and
serves the app at `http://127.0.0.1:4174`. To isolate a run, pass
`--workspace ./sandbox --state .local/other-state.json`; workspace paths must
not point to your home directory or an existing checkout. `.local/` and the
default scratch workspace are ignored by Git. Use `npm start` to serve an
already-built app with the same defaults.
Team handoffs run up to three ready tasks at a time by default; tune that
resource limit with `--max-team-tasks 1` through `--max-team-tasks 8`.
The task attempt history limit defaults to 500 and can be changed at startup
with `--max-task-history 50` through `--max-task-history 5000`; active attempts
are retained even if that means the configured limit is temporarily exceeded.
Saved state allows room for the configured limit plus one active attempt per
office agent. Pruning removes complete finished retry groups when possible; if
one retry chain alone exceeds the limit, it removes its oldest finished attempt
and keeps the newest attempt and current work item intact.
The default Copilot profile uses Copilot CLI; ChatGPT plan profiles use the
Codex CLI app-server; Claude Code profiles use Anthropic's Agent SDK; and BYOM
profiles use a configured compatible endpoint. Provider setup is in the
Overview panel. Private GitHub access uses your separate `gh` login.

## Agents, desks, and conversations

Every office has a durable CEO identity. Before provider entry it is stored as
`pendingCeo`; entry turns it into a dormant
agent with no session, excluded from delegation and from project grants.
If all legacy desks are occupied, the CEO uses a distinct logical virtual seat.
`POST /api/ceo-activate` starts its session explicitly and is idempotent. The
single-contact rule is a UI rule; `/api/send` still accepts coworker IDs for
internal and preserved task workflows.

There are **16 legacy office desks**. The Living Company scene shows the CEO
and currently observed native workers, not legacy coworkers as employees. The
CEO chat is the entrypoint for work, pending teammate decisions, task review and recovery. The review card
opens the task's code canvas without changing the selected conversation.

An agent persona stores its identity and working guidance. Assignments store
the provider session, messages, repository grant, and task history. A new
assignment starts a fresh session without deleting the previous history. Agent
work is represented by user-visible progress traces and a code view; the trace
shows reported tool activity and outcomes, not private model reasoning. Stopping
a turn records the stop in its progress trace.
Code task traces also include a collapsed **Context used** section. It lists only
the bounded repository guidance, relevant source files, project skills, shared
project notes, team notes, and prior-attempt evidence that HappyMachines actually
included in that run. It shows source names rather than file contents or private
model reasoning. Shared notes are user-curated per verified repository and are
included only after the agent's project access has been checked. Each note can
be corrected in place while retaining its source label; updates receive a fresh
approval timestamp and are picked up by later relevant code tasks.

## Repository access and code changes

The user-facing repository choices are **Read access** and **Edit access**.
Repositories must be identified through the verified GitHub lookup; a local
filesystem path is not a repository grant.

- **Read access** permits bounded research of tracked, regular text files in
the selected repository. It does not permit code changes.
- **Edit access** permits reading and changing code. HappyMachines prepares a
task branch and worktree behind the scenes and automatically approves routine
supported operations for that repository while the task runs there. There is
no separate worktree-approval or autonomy switch.

The code view shows the task branch, its changed files, and any pull request.
For completed, reviewable code work, the agent normally publishes the task
branch and opens a pull request so the result is ready to inspect. Exploratory,
incomplete, or explicitly local-only work stays unpublished. Review the result
before merging it. Removing Edit access prevents future tasks from using that
grant. A Git worktree keeps changes separate from the original
checkout; it is **not an operating-system sandbox**. An approved shell command
can reach files, credentials, and network services available to the local
computer account. Operations outside the assigned repository workflow may be
blocked or require a decision.

During background diff updates and when the task diff is loaded, HappyMachines
checks GitHub for a pull request belonging to that exact repository and branch.
A verified link is saved with the task's bounded diff snapshot, so a PR created
while the code view is closed is still picked up, and the code view can show it
after a refresh or temporary GitHub CLI outage. The saved URL is revalidated
against the task repository when room state is loaded; arbitrary links from
agent text or tool output are not treated as pull requests.
Team handoff outcomes also keep that verified link with the worker's saved
diff summary, so a manager can open the PR from the handoff after the worker's
task is no longer the active run.

Repository snapshots come from the remote default branch and do not include
unpushed changes from another checkout. Private repository lookup and cloning
may require `gh auth login`. The configured search tool is optional; when
enabled, search queries leave the computer for the selected provider. Do not
send secrets in prompts or search queries.

## Local data and recovery

The default room state is `.local/state.json`; provider credentials are stored
separately in `.local/provider-credentials/connections.json` beside the server installation. Only
one server may own that credential store at a time, regardless of `--state`,
workspace or port; see [credential ownership and recovery](safety-and-data.md#state-backups-and-recovery).
Scratch files use the selected
workspace. Repository snapshots and task worktrees are stored in `.local/`.
These files are local state, not source code; do not commit them. Back them up
before moving the installation or changing workspace paths.

Room state is schema version **33**. Supported older versions migrate forward
with a non-overwritten backup beside the state file. The JSON store serializes
writes and replaces state atomically. Do not run two servers against the same
state file. Active conversations are stored once on the agent record; the
matching assignment transcript is rebuilt from that record on startup. This
avoids writing every active message twice while preserving completed assignment
history. Restart with the same state and workspace to restore the local room;
agent and assignment message records are validated before restore. Unfinished
tasks remain interrupted in history, while a reconnected agent
returns to ready status and can start a new turn or retry that task.
Transient provider connection failures use a bounded 1.5, 5, and 15 second
retry schedule. The current retry number and due time are saved with the agent,
so a server restart honors the pending retry instead of resetting the backoff.
Graceful shutdown cancels the in-memory timer but keeps that saved retry record
for the next launch.
Messages entered while a new agent session is starting or while an agent is
working are saved in room state and delivered by the server when the session is
ready or the current turn ends. Each queued message keeps its request ID, so a
lost response can be retried without creating duplicate work. The queue is
bounded to 20 pending messages per agent; an accepted message moves into normal
task history before it leaves the queue. Queued messages are delivered in
order before a newer chat send can overtake them. Starting a new assignment is
blocked while that assignment still has queued messages, so they cannot
silently cross into a different task history. Firing the agent discards its
unsent queue; archiving keeps it with the agent so it can resume if restored.
The conversation shows the first few pending messages and offers **Clear
pending** to discard queued messages; it will not cancel a message the server
has already begun dispatching. If first-session setup fails, queued messages
remain saved; a successful manual reconnect resumes delivery in order instead
of leaving them stranded. Schema 34 stores the queue under the general
`queuedPrompts` name and migrates the former startup-only field without losing
pending messages.
Authentication, permission, cancellation, and other non-transient failures are
not retried automatically. Reconnection restores the chat session only; it
never replays an unfinished task.

Before resuming an edit session, HappyMachines confirms the saved worktree is
inside that agent's managed folder and is still attached to the approved
repository. A failed check leaves the workspace untouched and blocks that
session from resuming until it is repaired or its access is changed.

## World architecture

The world is evolving from the existing renderer, not being rewritten. World
content definitions describe environments, furniture, characters, and sprite
art. The standalone game simulation owns game-mode positions and state; the
live office projects harness state into a small `WorldSceneState` renderer
contract. Both can use the same presentation engine without making the live
office construct game-economy state. The scene presents agent work: trouble
moving an agent in the room must never block the real task.

The [world architecture audit](architecture/data-driven-world-audit.md),
[world content pack guide](architecture/world-content-packs.md), and
[agent harness and orchestration proposal](agent-harness-orchestration-proposal.md)
describe the current boundaries, shipped pieces, and remaining milestones.

## Original scene and licensing

The scene was ported from [BranonConor/agentcorp](https://github.com/BranonConor/agentcorp)
at commit `724d9031530c81618bf32007fbaa17ac412af7a2`, with the repository
owner's permission. The source is adapted in this project rather than installed
as an extension. See [LICENSE](../LICENSE) and
[THIRD_PARTY_NOTICES.txt](../THIRD_PARTY_NOTICES.txt) for ownership and
third-party license information. The owner should resolve any employment or
other obligations before distribution.
