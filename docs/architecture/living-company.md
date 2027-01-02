# Living Company: observation and execution

The CEO is the ordinary managed agent and human conversation. A native worker
is a provider-owned execution identity, not a HappyMachines persona, agent
session, repository grant, or scheduling resource. The campus is a read-only
projection and never creates, resumes, closes, or grants access to a worker.
Existing `RoomController` task, permission, and persistence paths remain
authoritative.

## Current implementation

The Codex 0.138.0 app-server adapter normalizes root-thread collaboration
observations into `native_worker.observed` events. Records are scoped to
provider, CEO session, and worker ID. Repeated snapshots update the same record;
completion, failure, interruption, unknown state, and provider-reported shutdown
remain distinct. An unconfirmed lookup cannot create an employee or undo a
confirmed release. Initializing and working observations can appear in unused
production-campus workstations while their CEO task is running. A completed
worker may remain visible during that turn as availability unconfirmed, without
active-work or idle-break behavior. Names and appearances derive from the
scoped identity; the inspector is read-only.

On turn end, cancellation, or server restart, previously active observations
become unknown rather than being presented as active or released. Workstation
capacity affects presentation only. Individual Codex worker tool activity is
not forwarded, so the campus uses a generic activity rather than guessing a
discipline or action. Copilot's existing adapter retains aggregate subagent
traces but does not yet expose reliable individual employee observations.
Claude's native Agent tool remains outside the configured tool allowlist.

Room schema 50 retains legacy coworker data and native worker observations.
Workforce history persists the peak simultaneously observed and confirmed
release transitions; its totals are lower bounds because earlier activity and
unreported provider events cannot be reconstructed. The overview derives
verified goals and merged PRs from existing durable evidence rather than
counting model completion claims. The optional fictional valuation uses policy
version 1: a $100,000 starting value, $5,000 per distinct user-verified goal,
and $15,000 per distinct verified merged PR. Goals attributed to an assignment
with a verified merged PR are excluded from the goal increment to avoid
double-counting; it is not a financial measure and never affects execution.
Worker records have a 2,048-entry limit; the server logs when the limit
prevents recording additional identities.

A full 16-desk legacy room receives a CEO in a separate logical virtual seat;
no legacy agent is moved, archived, or terminated. The scene maps that seat to
the CEO's existing physical campus position. While this CEO is active, changing
the designation requires explicitly archiving it first; its session and
history remain preserved.

## Open acceptance gates

- Live authorized CEO delegation has not been demonstrated; synthetic scene
  tests are not evidence of provider execution.
- Completed workers are not assumed retained or released, and detailed
  per-worker work, retained-idle behavior, and departure animation are not yet
  available.
- Full milestone-6 live scenarios remain unverified. Provider visibility,
  cancellation, restart, and rendering
  independence need genuine-use acceptance in addition to deterministic tests.
