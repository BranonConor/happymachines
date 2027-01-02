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
become unknown rather than being presented as active or released. Previously
confirmed identities in unknown, failed, interrupted, or completed states
remain visible with unconfirmed availability while their CEO task is running
and connected. After task end or disconnection, presentation expires 60 seconds
after the latest relevant recorded worker or terminal-task update; a stale
record can therefore disappear immediately on disconnection. This policy does
not assert release, and unconfirmed IDs never create identities. Workstation
capacity affects presentation only. Individual Codex worker tool activity is
not forwarded, so the campus uses a generic activity rather than guessing a
discipline or action. Copilot's existing adapter retains aggregate subagent
traces but does not yet expose reliable individual employee observations.
Claude's native Agent tool remains outside the configured tool allowlist.

When a visible worker is confirmed released, the scene briefly routes it
toward its campus connector before removing it. This is a bounded visual cue,
not an active employee or a provider action. It is skipped for hidden scenes,
reduced motion, and unobserved releases; an unavailable route leaves the actor
stationary until the cue expires. A resumed worker interrupts the cue.
Reloading does not replay historical releases.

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
- Completed workers are not assumed retained or released. Codex's observed
  `completed` state establishes assignment completion, not retained
  availability; the current contract provides no confirmed available state.
  Detailed per-worker work and retained-idle behavior are not yet available.
- Full milestone-6 live scenarios remain unverified. Provider visibility,
  cancellation, restart, and rendering
  independence need genuine-use acceptance in addition to deterministic tests.

## Milestone acceptance

| Milestone | Implemented and deterministic evidence | Still open |
| --- | --- | --- |
| 1. CEO | CEO-only creation and chat, legacy preservation, full-office virtual-seat migration, and existing access checks | Authorized normal provider execution has not been demonstrated |
| 2. Workforce | Scoped Codex identity, deduplication, working/completed/released observations, session isolation, and synthetic production HTTP/SSE coverage | A genuine CEO-issued delegation appearing on the campus has not been demonstrated |
| 3. Behavior | Generic work, stable visual seats and safe movement fallbacks | Actual per-worker tool activity and mixed-discipline live behavior are not exposed by the current Codex adapter |
| 4. Lifecycle | Read-only inspector, synthetic resumption, confirmed release, bounded departure cue, and honest unknown/completed states | Retained availability cannot be established from the observed Codex status contract; live lifecycle acceptance remains open |
| 5. History | Persisted observed lower bounds, deduplicated verified outcomes and fictional valuation policy v1 | Full historical totals cannot be reconstructed; genuine-use acceptance remains open |
| 6. Genuine use | Deterministic fixtures exercise lifecycle and boundaries without provider access | All authorized live scenarios remain unverified: CEO-only work, delegation, concurrency, retained resumption, mixed work, release, cancellation, reload/reconnect and renderer-disabled execution |

### Test comparison limitations

Untouched main (`785db03`) recorded 750 tests: 700 passed, 10 failed,
4 cancelled and 36 skipped. The later concurrent candidate run reported 587
tests: 531 passed, 14 failed, 7 cancelled and 35 skipped. It timed out entire
files, so these totals do not establish a regression-free suite.

The seven timed-out files were `ceo-stroll-ui.test.tsx`,
`living-campus-renderer-ui.test.ts`, `living-company-ui.test.ts`,
`provider-entry-ui.test.tsx`, `room.test.ts`, `scene-navigation-ui.test.tsx`,
and `task-check-journey-ui.test.tsx`. A subsequent serial retry passed the CEO
stroll, synthetic Living Company HUD and unread-indicator tests, and reproduced
the baseline camera failure and three baseline room failures. It was stopped
during `room.test.ts`, before scene-navigation and task-check; it has no final
suite summary. Two new production HTTP/SSE failures from the concurrent run
passed after their historical fixtures were migrated; their exact-tree and
approval assertions were retained. The complete candidate suite and a
like-for-like failure comparison remain outstanding.

The lifecycle follow-up passed 83 focused tests and the isolated production
HUD fixture at desktop and mobile sizes, including a confirmed-release cue
and its expiry. Synthetic screenshots were captured for working, unconfirmed,
departing and released states. These fixtures do not demonstrate live provider
execution and do not replace the missing full-suite comparison.

The seven timed-out files were subsequently run individually and serially at
`d9c3bb6`: 260 tests, 246 passed, five failed and nine skipped, with no
cancellations. Four failures matched the untouched baseline: the camera
interruption test and the room tests for uncertain identity save, app sign-out,
and default-model provenance. The fifth, full verified objective history, had
passed on baseline; increasing the task overflow bound had inadvertently
increased the verification limit too. The follow-up restores the original
verification limit while still accepting the extra record previously permitted
on disk. Its focused boundary test and company-history tests pass. The entire
seven-file run has not been repeated after that fix, and this targeted
accounting still does not constitute a complete full-suite comparison.
