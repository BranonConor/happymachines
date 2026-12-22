# Around the office

[Home](../README.md) · [Getting started](getting-started.md) · [Safety & recovery](safety-and-data.md)

## Desks and conversations

There are **16 desks**. Use **+ Add agent** in the HUD to open agent setup,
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
Archiving frees the desk; restoring an agent places them at an open desk.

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

## Give a manager a team

Create the manager and teammates first. Give each agent its own project access;
adding someone to a team does not grant repository access. Open the manager's
conversation, choose **Agent settings & more options**, then set **Delegation
team** to **Entire office** or **Selected teammates** and save. In the
**Organization** view, use the team settings button beside a manager or
teammate to choose who they may delegate to. An explicitly empty team remains
visible and pauses new automatic assignments. Former teammates remain saved
until removed; the chart prompts you to review them. A teammate can appear on
more than one manager's team, so change each roster when moving a reporting
line. **Entire office** permits delegation to eligible coworkers across the
office; it does not create explicit reporting lines. Tell the manager
the outcome you want in chat. It can assign follow-up work to eligible teammates
on its own; busy teammates, missing access, and task dependencies stay visible
as waiting reasons in **Team update**. Queued automatic repository work also
waits if the manager loses the Read or Edit access needed for that handoff;
restoring access lets the existing handoff continue. Open a teammate's row to
follow their work, review the exact code, and request changes. Publishing code
still needs your explicit action.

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
and its changes. You remain responsible for reviewing and publishing the work.
A worktree separates changes from your checkout; it is **not an operating
system sandbox**, and an approved shell command may access files or services
available to your computer account. Removing Edit access prevents new work from
using that grant.
[Full grant and cache semantics](technical-reference.md#install-and-run).

## Meetings, careers, and the Store

**Manage agents → Meetings** lets you select 2–4 active agents, set an agenda,
and provide an excerpt or diff (required for reviews). Approve each turn
with **Approve next turn**; the cap is 1–8 turns. Only material you explicitly
enter for a turn is forwarded. Repository material requires effective read
access for every participant and never confers tool permission. Meeting turns
deny tool requests. **This is not a clean-room review:** agents keep private
context from earlier work in their own sessions. Finish with a decision
summary and owner tasks, or cancel the handoff. When you ask a manager to plan
a request with coworkers, suggested participants follow that manager's saved
team: **Entire office** uses available coworkers, while **Selected teammates**
uses only that roster. An empty selected roster starts with no suggestions, but
you can still choose coworkers manually. Review and change participants before
creating the handoff.

You can confirm an assignment outcome, a recorded manual review, or an
attributed merged GitHub PR to earn XP and credits; an assignment gets its
outcome *or* PR reward, not both. Merged PRs need authenticated GitHub
verification. Promotions at 40/100/200 XP are cosmetic, not permissions.
**Manage agents → Overview → Open Store** offers decor purchased with earned
credits. SDK usage is shown separately and is **not money or credits**.
[Reward rules and usage details](technical-reference.md#install-and-run).
## Visual workbench

Open `/workbench` to inspect the shared sprite library and preview registered room environments. The room layout view can place and rotate desks, adjust furniture artwork and dimensions, add simple composed fixtures, move room props, and tune workstation activity cues: halo and placard placement, screen glow reach, work and recovery colors, and the safe words that map real tool labels to activity cues. Changes update an isolated preview and can be downloaded as a validated draft; they never change the live office until a draft is deliberately adopted into the environment source. Reset cue positions and colors to the shared defaults at any time. The `/design` route remains the focused sprite showcase, with a link to the room workbench.

To see the available starting rooms, run `npm run world:new -- --list-templates`. To preview a room before creating it, add `--dry-run`; this validates the content and proposed stable ID without writing a file. To start a new room pack, run `npm run world:new -- --name "Cozy Cabin"`. This creates a validated JSON copy of the office room, assigns it the stable ID `happymachines.cozy-cabin`, and makes it available to the workbench and environment picker automatically. Choose another existing room with `--template happymachines.night-studio` when you want its layout and palette as a starting point. To install a room draft exported from `/workbench`, use `npm run world:new -- --name "Cozy Cabin" --from ~/Downloads/happymachines.custom-room.json`; this gives the draft a permanent room ID and validates its assets before it is added to the environment folder. The command publishes the finished file atomically and refuses to overwrite an existing room, including if two creation commands race. It never changes the default room or the office scene. Run `npm run world:validate` before sharing a new pack.
