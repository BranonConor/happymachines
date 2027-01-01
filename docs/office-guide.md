# Around the office

[Home](../README.md) · [Getting started](getting-started.md) · [Safety & recovery](safety-and-data.md)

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
CEO**. An existing designated CEO is kept as-is. If all 16 desks are taken and
no CEO is designated, appoint a coworker or free a desk. Coworker views are for
inspecting work and answering permission requests, not for sending messages.

There are **16 desks**. Use **Add agent** in the navigation drawer to open agent setup,
enter a name and optional working instructions, then choose **Save & start
chat**. A new agent takes an open desk automatically. Closing setup keeps the
agent for later. Click the agent's sprite or choose it in **Manage agents →
Agents** to open its conversation.

Each new agent is assigned a random unused authored character identity from
the 16 selectable styles. Copper, Mint, and Lilac have walking animation; the
other 13 are standing-only. An agent keeps its identity when archived, and
retired personas keep theirs while their records remain. If all identities
are reserved, change an existing agent to the Coworker style with a
non-Copper appearance to release its authored identity before creating
another. The profile picker marks identities already in use; the currently
selected identity remains available to that agent. Existing saved appearance
IDs are not reassigned.

The scene is also the desk control. Hover a desk to see its number and current
occupant; click the desk label to open its assignment popover. Choosing an
agent moves them there, swapping with the current occupant when needed. Click
the computer to open that agent's conversation with the code view. Moving a
desk assignment doesn't replace the agent's conversation. Agents visit the
lounge after two uninterrupted idle minutes and return when work resumes.
During an active handoff turn, only the current speaker is shown in an available
lounge seat; the scene does not change the handoff or the agent's work. If no
seat is available, they remain at their workstation.
Archiving frees the desk; restoring an agent places them at an open desk.

Idle coworkers leave the office at **5 PM** and return at **8 AM** in the
browser's current local timezone, including daylight-saving changes. Active
work and handoff turns remain visible after hours; new work brings a coworker
back. This is a scene projection, not a work schedule or execution control.
Refreshing or restarting reconstructs it from the current room and local time.
The office time control can lock or preview lighting independently; it never
changes the actual shift clock.

After hours, the home strip shows only coworkers currently projected home.
Each home disappears when its coworker returns or is recalled; chat and task
history remain available in the usual panels. The scene is fictional and
does not use a local home directory or a real-world location. The office time
menu can turn the brief visual commute effect off for the current page; it is
also suppressed by the system reduced-motion preference.

The home illustrations reuse the scene-eligible `studio-lounge-sofa-review-01`,
`studio-bookcase-review-01`, and `office-monstera-01` catalog assets and each
coworker's existing character art. Their original sources, prompts, dimensions,
job IDs and hashes remain in the asset manifest; no new art was generated for
these compositions. The monstera is scene-eligible but retains its existing
proposed status rather than being newly approved.

Inside the computer, **Code** shows the selected task branch, changed files,
and any pull request. **Terminal** is a read-only history of shell commands
and output already recorded for that task; it does not start commands. In
**Preview**, choose **Start preview** to run that branch's `dev` script and
view its app in the computer. The branch needs Edit access, a `package.json`
with a `dev` script, and installed dependencies. Preview runs only after you
start it, stops when you switch agent or branch, and is limited to two active
previews at a time. If you refresh the page while staying on the same branch,
opening Preview reconnects to its running server instead of starting a second
copy.

**Edit agent** updates its persona for the *next* assignment, not the current
conversation. **New assignment** makes a fresh SDK session while retaining
the old transcript and worktree. **Archive** frees the desk and pauses the
agent without deleting its history; **Restore** reconnects it when a desk is
free. **Fire permanently…** confirms the SDK-session retention choice but
does **not** clean up scratch files, cloned repos, or worktrees. Permissions
and pending turns must finish before archive or fire.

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
The agent's career panel retains human-verified objective evidence with the
original assignment, objective, and task IDs, even after task history is
pruned. It stores an excerpt of at most 500 characters and no
diff or generated output; verification does not award XP. Each assignment can
retain 5,016 such records; when full, further verification is refused rather
than silently discarding earlier evidence.

The optional **Human-accepted handoffs** disclosure in the career panel shows
the 20 most recently reviewed handoff tasks accepted as of their last saved
branch snapshot, with their
meeting and task IDs and any retained review note. It is derived from saved
handoffs, not a new reward: completed tasks without a human acceptance, stale
reviews, and older reviews whose freshness is unknown are excluded. It does not
recheck branches live. It awards
no XP or credits and does not affect teammate eligibility or access. The list
reflects current retained handoff records, not a permanent audit log; a retry,
reassignment, later review, or removed handoff can change what appears.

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

## Give a manager a team

Create the manager and teammates first. Give each agent its own project access;
adding someone to a team does not grant repository access. Open the manager's
conversation, choose **Agent settings & more options**, then set **Delegation
team** to **Entire office** or **Selected teammates** and save. In the
**Organization** view, connect a sender's lower port to a recipient's upper
port. Active outgoing connections limit that sender's recipients; with none,
any otherwise eligible coworker may receive work. This also applies to older
empty or archived-only teams and can wake queued work. Archived references
remain saved and reconnect if restored. Incoming connections do not restrict a
recipient, and connections are delegation eligibility, not reporting lines.
A teammate can appear on more than one manager's team. Tell the manager
the outcome you want in chat. It can assign follow-up work to eligible teammates
on its own; busy teammates, missing access, and task dependencies stay visible
as waiting reasons in **Team update**. Queued automatic repository work also
waits if the manager loses the Read or Edit access needed for that handoff;
restoring access lets the existing handoff continue. Open a teammate's row to
follow their work, review the exact code, and request changes. Publishing a
combined team branch still needs your explicit action; separately, an ordinary
Edit task may publish through the validated exception described above.

## Read a project, then maybe edit it

Add a verified GitHub repository in an agent's settings, then choose **Read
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

## Careers and the Store

Each agent's **Resume** records role changes after saved delegation graph
changes and completed work observed after the feature was enabled. It awards
10 points for a completed work item with a finished response, plus 2 points
when the agent held a delegation role. Each 100 points earns one level, up to
99. Retries of the same work item are counted once; failed, stopped and
internal recap turns do not count. Resume levels do not change permissions.
Role badges reflect active, explicit outgoing links; cycles count as one
layer, not an endlessly deep hierarchy.

New offices track creation order and label the first ten created agents
**Founding Agent**, including agents later archived or removed. For existing
offices, creation history may be incomplete, so no founding label is inferred
and later agents are not assigned a historical order. Role and work history
starts at migration; earlier events are not reconstructed.
Changes to an agent's own role while it is archived are not reconstructed
when it returns; other active agents' resulting role changes are recorded.
Room schema 43 is not readable by older versions; the first migration retains
the previous state in a versioned backup. If a save reports an uncertain
outcome, restart before making further changes.

You can explicitly confirm an assignment outcome, an eligible historical review, or an
attributed merged GitHub PR to earn XP and credits; an assignment gets its
outcome *or* PR reward, not both. Merged PRs need authenticated GitHub
verification. An assignment prompt and response are eligibility checks, not
proof of an accomplishment: inspect the work before entering your evidence and
confirming it. Promotions at 40/100/200 XP are cosmetic, not permissions.
**Manage agents → Overview → Open Store** offers decor purchased with earned
credits. SDK usage is shown separately and is **not money or credits**.
[Reward rules and usage details](technical-reference.md#install-and-run).
## Visual workbench

Open `/workbench` to inspect the shared sprite library and preview registered room environments. The room layout view can place and rotate desks, adjust furniture artwork and dimensions, add simple composed fixtures, move room props, and tune workstation activity cues: halo and placard placement, screen glow reach, work and recovery colors, and the safe words that map real tool labels to activity cues. Changes update an isolated preview and can be downloaded as a validated draft; they never change the live office until a draft is deliberately adopted into the environment source. Reset cue positions and colors to the shared defaults at any time. The `/design` route remains the focused sprite showcase, with a link to the room workbench.

To see the available starting rooms, run `npm run world:new -- --list-templates`. To preview a room before creating it, add `--dry-run`; this validates the content and proposed stable ID without writing a file. To start a new room pack, run `npm run world:new -- --name "Cozy Cabin"`. This creates a validated JSON copy of the office room, assigns it the stable ID `happymachines.cozy-cabin`, and makes it available to the workbench and environment picker automatically. Choose another existing room with `--template happymachines.night-studio` when you want its layout and palette as a starting point. To install a room draft exported from `/workbench`, use `npm run world:new -- --name "Cozy Cabin" --from ~/Downloads/happymachines.custom-room.json`; this gives the draft a permanent room ID and validates its assets before it is added to the environment folder. The command publishes the finished file atomically and refuses to overwrite an existing room, including if two creation commands race. It never changes the default room or the office scene. Run `npm run world:validate` before sharing a new pack.
