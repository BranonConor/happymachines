# Around the office

[Home](../README.md) · [Getting started](getting-started.md) · [Safety & recovery](safety-and-data.md)

This guide also describes retained legacy coworker workflows. CEO-seeded
offices no longer create new application-managed coworkers; see the
[Living Company architecture](architecture/living-company.md) for the
current native-worker projection and its limitations.

## Desks and conversations

Open **Overview** from the office HUD for the office summary and configuration.
From there, **Open Store** shows decorative upgrades; use **Back to Overview**
or Escape to return to the Store entry. Escape closes Overview and returns
focus to its HUD control.

Your office's **CEO** is your one point of contact. The chat bubble in the top
right (or clicking the CEO in the scene) opens their conversation. A new CEO is
started automatically after provider entry, without sending a message or granting
repository access. If a saved provider session is paused, reconnect from the
conversation. Choose a different CEO in **Settings → Your
CEO**. An existing designated CEO is kept as-is. If all 16 legacy desks are
taken, the newly seeded CEO uses a separate virtual seat without moving the
legacy agents. Archive that virtual-seat CEO before changing its designation.

In the Living Company scene, identifiable native Codex workers may appear
temporarily while initializing or working. Click one to inspect its observed
status; it is not another chat or a managed coworker. Legacy coworker records
and their work remain available, but are not shown as native employees.

On the Living Company island, an available CEO may stroll between department
entrances and pause to check in. The stroll stops for conversation, work,
attention, reduced motion, or a hidden tab. It is visual only: it does not
start work, contact a provider, or change saved state.

In legacy office projections, idle coworkers leave at **5 PM** and return at **8 AM** in the
browser's current local timezone, including daylight-saving changes. Active
work and handoff turns remain visible after hours; new work brings a coworker
back. This is a scene projection, not a work schedule or execution control.
Refreshing or restarting reconstructs it from the current room and local time.
The office time control can lock or preview lighting independently; it never
changes the actual shift clock.

After hours, the home strip shows only coworkers currently projected home.
Each home disappears when its coworker returns or is recalled; the CEO conversation remains available. The scene is fictional and
does not use a local home directory or a real-world location. The office time
menu can turn the brief visual commute effect off for the current page; it is
also suppressed by the system reduced-motion preference.

The home illustrations reuse the scene-eligible `studio-lounge-sofa-review-01`,
`studio-bookcase-review-01`, and `office-monstera-01` catalog assets and each
coworker's existing character art. Their original sources, prompts, dimensions,
job IDs and hashes remain in the asset manifest; no new art was generated for
these compositions. The monstera is scene-eligible but retains its existing
proposed status rather than being newly approved.

When a coworker's completed task needs review, choose **Review changes** in
the CEO conversation to open its code canvas and review checklist. Failed or
interrupted tasks show retry controls there, including a fresh-worktree option
when recovery requires it. The code canvas can show the task branch, changed
files, pull request, recorded terminal output, and an explicitly started preview.
Recovered unlinked branches can be reviewed or reconnected from the CEO's
settings. Worktrees separate changes from your checkout; they are not an OS
sandbox.

## Persistent objectives

Choose **Hackathon** in a conversation or send `/goal Draft the release notes`.
An objective follows the same work item and assignment across attempts; it is
not limited to six rounds. Open **Objective progress and stop controls** to see
the current stop reason, reserved provider turns, accounted lifetime, saved
summary, and **Pause objective**, **Resume objective**, or **Cancel objective**.
The ordinary chat **Stop** action cancels the active objective too.

The default budget is **100 provider turns and a 30-minute lifetime**. Set
explicit limits with `/goal [turns=40 minutes=60] Draft the release notes`.
Limits must be whole numbers: 1–1000 turns and 1–1440 minutes. Invalid limits
are rejected, not replaced with defaults. Each attempt reserves one turn
durably before dispatch; failed preparation and uncertain sends are not
refunded. This counts HappyMachines provider turns, not the SDK's internal
requests, tokens, or billing. A lifetime timer aborts an overlong active turn.
Elapsed lifetime uses a monotonic clock within a process. Paused time and
restart downtime also count; restart adds wall-clock time since the last
saved accounting point. A backward clock across restart stops at the resource
limit rather than guessing how much budget remains.

The loop stops visibly for human-verified completion, an explicit pause or
cancellation, an agent-reported blocker, two consecutive attempts without new
observed tool-result metadata or branch content changes, or an exhausted budget. Assistant text alone
does not count as progress. The repetition guard compares bounded tool
names, safe inputs, typed result metadata, and harness-read branch fingerprints, not private narration or raw
tool output; it may conservatively stop useful work whose progress cannot be
observed. Review the saved attempt before resuming. Missing continuation
status also blocks rather than repeatedly calling a provider. Resume retains
the original budget, repetition counter, repository checks, and task branch.
Cancellation and exhausted limits are final; they cannot be reset by retry.
Only one non-final objective per agent is allowed.

**Goal reached** is an agent report, not verified accomplishment. It stops
the loop at **awaiting-verification**. Inspect the deliverables and every
acceptance criterion, enter your **human verification evidence**, then choose
**Verify completion**. The saved completion identifies the reviewed attempt
and your evidence. Choose **Resume objective** instead if more work is needed.
This milestone does not add an autonomous verifier or artifact pipeline.
Human verification of an already reported result does not spend a provider
turn and remains available after restart, including after the final budgeted turn.
Verification evidence remains saved with the objective and assignment.

Objectives persist in room state. After a restart, running work becomes
paused for explicit review and resume; an uncertain provider turn is never
automatically replayed. Legacy hackathons also recover paused, never as
verified completion. Only pre-objective room formats receive legacy budget
initialization; missing budget data in the current format rejects recovery
without overwriting saved progress. Persistence errors revoke continuation, surface an error,
and require restarting and inspecting durable state before more work can be
sent through that agent.

An objective uses the existing Edit grant for supported worktree file and shell
operations without a per-call review. Unsupported or out-of-scope requests are
denied; managed approval cannot be supplied by this automatic policy. Pause,
cancellation, and lifetime expiry revoke in-flight permission checks. The
separately validated publishing exception also applies to a running objective
without a connected viewer, provided its task, grant, registered branch and
remote still match. The worktree check is not a shell sandbox and does not by
itself constrain command effects. Permission callbacks cannot make validation
and subsequent execution atomic; provider sandbox and network behavior varies.
An objective's budget covers one agent only: if team work is necessary, pause and create a separate
authorized team request rather than escaping the objective budget through
delegation.

## Working with a team

Ask the CEO for an outcome. Eligible delegated work can run autonomously within
existing team membership, repository grants, and scheduling limits. The CEO
conversation shows pending permission and repository requests, reconnect
controls, task review, and retry actions. Manual coworker and organization
management and individual coworker conversation browsing are no longer in the
HUD. Saved team configuration and task history are retained.

## Read a project, then maybe edit it

Add a verified GitHub repository in the CEO's settings, then choose **Read
access** or **Edit access** on that repository's row. You can also set a shared
project policy in the overview. Only verified GitHub repositories are accepted;
the chooser asks you to pick the exact owner and repository when a name is
ambiguous.

**Read access** allows bounded research of tracked text files. **Edit access**
allows the agent to read and change code. HappyMachines creates and manages a
separate task branch and worktree when code work starts, and routine supported
tools run without individual approval prompts. The code view shows the branch
and its changes. You remain responsible for reviewing the work; an ordinary
Edit task may publish through the validated exception described above.
A worktree separates changes from your checkout; it is **not an operating
system sandbox**, and an approved shell command may access files or services
available to your computer account. Removing Edit access prevents new work from
using that grant.
[Full grant and cache semantics](technical-reference.md#install-and-run).

## The Store

Open **Overview → Open Store** for decor. Existing career and reward records
remain saved, but individual career and assignment-history panels are no longer
available in the HUD. SDK usage is separate from in-app credits.

## Visual workbench

Open `/workbench` to inspect the shared sprite library and preview registered room environments. The room layout view can place and rotate desks, adjust furniture artwork and dimensions, add simple composed fixtures, move room props, and tune workstation activity cues: halo and placard placement, screen glow reach, work and recovery colors, and the safe words that map real tool labels to activity cues. Changes update an isolated preview and can be downloaded as a validated draft; they never change the live office until a draft is deliberately adopted into the environment source. Reset cue positions and colors to the shared defaults at any time. The `/design` route remains the focused sprite showcase, with a link to the room workbench.

To see the available starting rooms, run `npm run world:new -- --list-templates`. To preview a room before creating it, add `--dry-run`; this validates the content and proposed stable ID without writing a file. To start a new room pack, run `npm run world:new -- --name "Cozy Cabin"`. This creates a validated JSON copy of the office room, assigns it the stable ID `happymachines.cozy-cabin`, and makes it available to the workbench and environment picker automatically. Choose another existing room with `--template happymachines.night-studio` when you want its layout and palette as a starting point. To install a room draft exported from `/workbench`, use `npm run world:new -- --name "Cozy Cabin" --from ~/Downloads/happymachines.custom-room.json`; this gives the draft a permanent room ID and validates its assets before it is added to the environment folder. The command publishes the finished file atomically and refuses to overwrite an existing room, including if two creation commands race. It never changes the default room or the office scene. Run `npm run world:validate` before sharing a new pack.
