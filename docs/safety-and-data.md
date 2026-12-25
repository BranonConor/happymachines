# Safety, state, and recovery

[Home](../README.md) · [Getting started](getting-started.md) · [Office guide](office-guide.md)

## The trust boundary

HappyMachines runs for **one local user** at `127.0.0.1`, with same-origin
write and browser-cookie checks. Don't expose it through a proxy or treat it
as a hosted multi-user service. Repository access has two clear choices:
**Read access** allows bounded research of a verified repository; **Edit
access** allows reading and changing code in the agent's managed branch. Once
Edit is granted, routine supported work tools are approved automatically in
that branch, including validated shell requests for ordinary and objective
turns when no browser is connected. Requests outside the standing grant or
unsupported by the policy are denied rather than prompting per call. Managed
approval requirements are reported as unsupported, not bypassed. Generic
sandbox-bypass requests are denied; the separate publishing exception below
is narrower. There is no separate worktree-approval or autonomy switch.

Publishing is limited to the active agent's verified Edit worktree. HappyMachines
checks that the branch and GitHub remote still match the grant before it
automatically approves a push or pull request command on an ordinary turn
or a running objective, including when no viewer is connected. The running
task, registered worktree, assignment, session, grant and write eligibility
must still match after validation. Pull request commands
cannot name a different repository, source branch, or base branch. This check
does not make the worktree itself a sandbox; the local GitHub CLI still uses
the computer user's existing `gh` login. Normal shell authorization checks the
working directory and reported paths, not command effects. Publication checks
are callbacks rather than atomic execution: filesystem, Git configuration and
runtime state can change after approval. Provider sandbox and network behavior
differs; this exception is not a universal publication or secret-containment guarantee.

HappyMachines only accepts verified GitHub repositories. A separate Git
worktree keeps changes away from your checkout. Repository sessions also ask
Copilot and Claude's native runtimes to sandbox their command tools: the
approved repository is read-only, while an Edit task's worktree and its shared
Git metadata are writable. Copilot sessions fail to start if their runtime is
too old to enforce the sandbox; Claude commands fail closed if the sandbox
cannot start. Copilot scratch sessions also request a native sandbox with the
scratch directory writable. Copilot checks for a usable backend and the
reported shell, network, and denied-path capabilities before starting or
resuming a session, changing its directory, and sending a turn. Its session
policy denies the canonical provider-credential directory, disables sandbox
bypass, and requests sandboxing for MCP, language-server and extension
processes. Overlapping working directories and repository paths are rejected.
Both old and new policies request the same credential deny during directory
changes. Policy updates must report success before a directory change; an
unconfirmed update blocks later sends until access is restored or the session
is reconnected. Updating the policy and working directory is not atomic with
already-running tools, and a failed update does not stop such tools.
HappyMachines' own tool permission checks remain active as a second layer.
The Codex app-server applies its own workspace access rules.

This requirement also applies when the user has disabled the runtime sandbox
in their own settings: HappyMachines requests it for these sessions. If the
backend or required capability is unavailable, or the runtime is too old,
Copilot/API-key/local-model agent sessions do not start or resume. The SDK
documents rejecting conflicting managed policy, but HappyMachines does not
independently inspect the effective managed configuration. Scratch child
processes now receive the existing repository sandbox
network policy: outbound access is enabled and host-local network access is
disabled, subject to managed restrictions.

These boundaries differ by provider and are not a complete machine-wide
isolation guarantee. Copilot's sandbox also grants access to developer
toolchains and caches needed to run local build tools. The providers may use
different sandbox backends and expose different tools; actions outside the
assigned repository workflow can still be blocked. Give
Edit access only to repositories and agents you trust, and don't paste secrets
into chat.

The Copilot path deny is a native runtime policy, not proof of isolation from
the trusted host, the runtime itself, in-process HappyMachines tools, or every
provider-native tool and extension. Filesystem paths and backend availability
can change after checks. It does not mask environment credentials or establish
isolation of tokens passed over session RPC. Connected Copilot account execution
uses the ordinary local harness trust model: the server, provider runtime, and
same-user processes and tools are trusted with local access. Do not treat
these controls as protection against hostile code running as the same user.
Account tokens are stored in owner-only local plaintext JSON; account-specific
runtime homes and an allowlisted environment reduce accidental sharing, but
do not prove token isolation from shell, MCP, or extension subprocesses.
Existing outbound network policy for sandboxed repository sessions is unchanged.

The opt-in macOS synthetic canary `tests/copilot-sandbox-native.test.ts`
exercises the adapter's scratch filesystem policy with SDK `1.0.34`, bundled
runtime `1.0.112`, and Node `22.23.1`. It uses a synthetic home and credential
directory, no account or model request, and invokes native Bash and a
test-only stdio MCP server with positive workspace writes and denied credential
reads and writes. The canary replaces only the child network policy with an
explicit loopback-only policy; this is not the production network policy or a
host-wide network boundary. Run it with the pinned Node/npm on PATH and an
empty environment, for example:

```sh
env -i HOME=/tmp TMPDIR=/tmp PATH="<pinned-node-bin>:/usr/bin:/bin:/usr/sbin:/sbin" \
  HM_RUN_SYNTHETIC_COPILOT_SANDBOX=1 npm test -- tests/copilot-sandbox-native.test.ts
```

It does not exercise token-provider RPC, extensions, built-in file tools,
repository worktrees, or native resume/restart; mocked lifecycle tests are not
native enforcement evidence.

### Synthetic BYOM environment canary

On macOS, `npm run test:byom-canary` runs the pinned Copilot SDK and bundled
runtime in temporary homes under a Seatbelt policy that allows outbound
connections only to the ephemeral loopback port of the scripted fixture. A
clean-environment supervisor binds that port and a second test listener before
launching the sandboxed worker. The worker must reach the first and receive an
OS permission denial for the second before continuing. The supervisor itself
is outside that worker policy; it only hosts those test listeners and launches
the worker. The launcher refuses to run without `sandbox-exec`. It uses a random
synthetic API key and a scripted
Anthropic-compatible HTTP fixture bound to loopback; it does not contact a
provider or use an account. The fixture confirms that the key supplied in the
SDK session's provider configuration reaches the local endpoint. The test
then invokes the runtime's actual Bash and stdio MCP tools and checks their
process environments for that exact key. A separate positive-control run
deliberately puts the synthetic key in the child environment and requires
both probes to detect it. The tools are invoked directly through the SDK's
tool RPC after the fake turn; the scripted model does not choose or invoke them.

The pinned SDK's explicit client `env` replaces the inherited runtime
environment; the canary supplies `copilotRuntimeEnvironment` with a temporary
home and confirms the parent-only synthetic variable was excluded. On macOS
arm64 with SDK `1.0.34` and runtime `1.0.112`, both positive controls detected
the deliberately inherited key and the restricted-environment run did not
find the exact key in those two subprocess environments. This is a narrow
observation of this fixture, not evidence that the actual BYOM client uses this
configuration: existing BYOM sessions use the ambient client and environment.
The single-port network controls and both synthetic runs passed. An earlier
exact-port attempt timed out because the fixture ignored the runtime's
`server/discover` request; replying with JSON-RPC method-not-found allowed MCP
initialization to finish.

Startup, session, model turn, probes and cleanup have operation deadlines;
the supervisor also bounds worker execution and attempts termination on
timeout. A timeout does not prove that all descendants were terminated: if
forced shutdown cannot be confirmed, inspect the reported temporary directory
and associated processes before removing it.

The test does **not** inspect extension processes, other built-in tools, process
arguments, files, parent or sibling processes, encoded or partial credentials,
network exfiltration, resume/restart, other SDK versions or other platforms.
It does not exercise HappyMachines' production sandbox policy or prove general
credential isolation. To extend it, launch a test-only extension through the
runtime's actual extension mechanism and require an independently observed
startup marker, then apply the same positive and restricted-environment checks.
Exercise each claimed native tool against relevant synthetic credential locations
with readable positive controls, not just tool-registration assertions. Repeat
those cases with the production-equivalent client and sandbox configuration,
including resume and each supported host/version. Keep the connected Copilot
account gate and new-office BYOM entry unchanged; a successful fake model turn
is not live-provider or account acceptance.

The computer's **Preview** app can start a project's `dev` script only after a
person clicks Start preview and the server revalidates the task's current Edit
grant and registered branch. The development server binds to loopback and is
embedded in a restricted frame. Preview processes receive a small allowlisted
environment and a temporary empty home/config directory rather than the
HappyMachines server's provider credentials. The frame allows app scripts and
forms but blocks popups, downloads, and referrer sharing with the preview.
Preview processes still run as the local computer user and can access local
files or network services, so this is not an operating system sandbox. Removing
Edit access stops affected previews, as do
switching agents or branches and server shutdown. Stopping a preview waits for
its process to exit (forcing it only after a short graceful-stop window) before
removing its temporary configuration directory, so a late shutdown cannot leave
the project process running against deleted settings.

## Data and privacy

Copilot and API-key profiles use the Copilot SDK runtime. ChatGPT plan profiles
send prompts to the Responses API through Codex app-server; Claude Code profiles
use Anthropic's Agent SDK. BYOM sends prompts, context, and tool content to the
endpoint **you** configure. OAuth/setup tokens are stored as **unencrypted
plaintext** in `.local/provider-credentials/connections.json`, with owner-only Unix file permissions.
Those permissions do not protect against processes running as the same user,
administrators, or backups. The `automatic-local-v1` policy stores and refreshes
credentials locally without an additional storage-consent step. Existing records
are used as stored; historical consent fields are preserved, not inferred.
Tokens are not included in room state or connection-list responses;
the Claude setup token is submitted through the local settings form. See
[provider authentication findings](provider-auth-contract-findings.md) for
provider policy and lifecycle limitations. ChatGPT disconnect attempts remote
refresh-token revocation before clearing local credentials. Optional Brave web search sends **each query** to
Brave without an individual search prompt, and the query joins SDK tool-call
history; leave it disabled if that is not acceptable. Private repo lookup
may use your separate `gh` login. Do not paste secrets into prompts, notes,
model-profile fields, or tracked files. Readable repo files may themselves
contain sensitive information.

OpenCode [v2.6.7](https://github.com/anomalyco/opencode/blob/v2.6.7/packages/core/src/credential.ts)
and [commit 4aa3bcb](https://github.com/anomalyco/opencode/blob/4aa3bcb18c8e16f02c385805bd8bae8ab3ccc597/packages/core/src/credential.ts)
store unencrypted credential values as JSON in SQLite, restrict the database
and existing WAL/SHM files to owner-only permissions on POSIX, and serialize
refresh across processes with a file lock. OpenCode relies on inherited profile
ACLs on Windows. Older [v1.1.65](https://github.com/anomalyco/opencode/blob/v1.1.65/packages/opencode/src/auth/index.ts)
uses an owner-only JSON file instead. HappyMachines retains its own JSON store
and exclusive single-server ownership rather than SQLite or OpenCode's
multi-process lock protocol: switching formats also requires crash-safe
migration, old-version rollback and cleanup of the prior plaintext store.
This is not exact storage or concurrent-server compatibility. Separate
installations have separate stores. The existing HappyMachines Windows storage
and directory-sync behavior has not been validated as equivalent to POSIX.

OpenCode's [tool permissions](https://opencode.ai/docs/permissions/) are action
rules, not evidence that arbitrary same-user shell commands, MCP servers, or
extensions cannot access its credential database. Owner-only modes distinguish
OS users, not processes under one user. Trusting such processes is a product
choice, not a security isolation guarantee. HappyMachines accepts that local
trust model for connected Copilot account execution; the bundled runtime's
credential boundary remains unverified.

Disconnecting Claude Code clears the setup token from the local vault. Revoke
that token separately in Claude account Settings → Claude Code; this app does
not have a remote revocation endpoint for Claude setup tokens.

Meetings only forward excerpts you explicitly supply for each turn; prior
replies and complete transcripts are not automatically forwarded. However,
the participants' existing sessions retain previously seen private context.
**A meeting is a human-approved handoff, not an isolated clean room.**

### Bounded application-output credential redaction

The server keeps a private, process-only literal registry for all connected
accounts: Claude setup tokens, ChatGPT ID/access/refresh tokens, and Copilot
access/refresh tokens. It loads existing credentials before opening the room
and registers newly received candidates before verification or save. Rotated,
removed, disconnected and unsuccessfully saved candidates remain registered
until the process exits, so late provider output can still be redacted. This
does not undo a disconnect or retain retired credentials on disk. After a
restart, only credentials still in the connection file are known.

New provider display text is redacted before it enters room state, live chat
events or room persistence. The covered fields are assistant replies, published
plan titles, displayed tool names and supported argument/result/error summaries,
session errors, and their derived task traces, summaries, checkpoints and meeting
responses. Tool results still retain only typed execution metadata, not raw
stdout/stderr. Tool-free meeting suggestions redact task/criteria text; advisory
reviews redact summary, criteria notes, finding titles/details and paths. The
main HTTP request-error response and its corresponding log message use the same
redactor. Existing configured environment-secret matching is included.

**Assistant text is temporarily buffered rather than streamed token by token.**
A pending reply and "Preparing protected response" status remain visible, along
with live tool/plan progress. Text appears after a complete assistant message,
or successful idle completion when the provider supplies only deltas. An idle
answer ending in a possible credential prefix has that suffix explicitly
withheld; an innocuous ending matching such a prefix can also be masked.
Cancellation, error, disconnect and shutdown discard unfinished text and show
an explicit withheld-output notice. Finalized answers remain available, but
unfinished assistant text is not checkpointed or recovered after restart.

Each agent's private buffer accepts at most 1,048,576 UTF-16 code units, with at
most 16 buffers. Overflow fails and aborts the affected turn rather than
truncating it. The registry accepts at most 4,096 distinct nonempty literals,
65,536 UTF-16 code units per literal, and 4,194,304 total code units, including
environment literals encountered by this boundary. Registration is atomic;
there is no minimum-length filter or eviction. A capacity failure rejects the
credential operation and latches output protection unavailable until restart.
New provider display output fails with a fixed notice; stop/disconnect/shutdown
remain available. Do not retry sign-in repeatedly after that notice. Review
the configured/stored credential volume before restarting; oversized stored
registries prevent startup.

Matching still runs synchronously on the server's shared main thread, but each
`redact`/`finish` call has a separate **1,048,576-unit scan-work ceiling**.
It reserves three units per source code unit for slicing/assembly/suffix
removal, then charges prefix-table allocation/construction, comparison/fallback
loops, candidate-heap operations (including rejected overlaps) and three units
per replacement-marker code unit for expansion/copying.
Explicitly metered prefix-table searches replace repeated native `indexOf`
scans. Registration checks candidate lengths/count work before hashing strings,
with a 16,777,216-unit ceiling (1,024 per candidate plus three times its string length);
this still admits all 4,096 literals and all 4,194,304 registered code units
together. Oversized display strings fail before scanning. Tool-input JSON is
length-checked before parsing, and file-change summaries inspect only their
first eight change rows.

Work exhaustion discards the attempted result, latches protection unavailable,
and shows the fixed restart/reduce-volume notice instead of source text or a
successful completion. The affected task fails and any running objective is
blocked; late terminal callbacks neither complete it nor request another abort
or automatic reconnect. Stop/disconnect/shutdown remain available. No literals
are evicted and the credential memory limits are unchanged. A valid large
registry/answer can therefore fail explicitly even below its memory bounds.

These are deterministic algorithmic work bounds, **not wall-clock guarantees**
or a claim that memory limits bound CPU. The scanner does not yield or use a
worker. The boundary processes new display fields, not whole room snapshots.
Synthetic tests measure typical-size operation and event-loop callbacks after
near-capacity, repetitive/overlapping and maximum-registration cases; those
measurements are not service-level guarantees.

This is **application-output defense in depth**, not DLP or credential
isolation. Matching is exact and case-sensitive. Unknown, historical,
encoded/transformed secrets, already delivered text, and old saved history
are not repaired. Registering a new token cannot retract earlier output.
Opaque correlation IDs and permission decisions are not rewritten. Raw
permission payloads, repository/diff/check/preview/model-catalog and account
metadata HTTP responses, and callbacks outside the listed room display path
are not covered by this claim. Nor does it cover all server logs, native/SDK
history or telemetry, shell/MCP/subprocess output, filesystem/environment
access, or network exfiltration. User-authored input is not silently scrubbed;
existing credential-input validation can reject it. Trust the server and
provider runtimes as credential-bearing components. Milestone 44 still needs
its broader isolation and live-provider acceptance.

## State, backups, and recovery

By default, the versioned JSON room state is in **`.local/state.json`**
(override with `--state`). It records agents, personas, assignments, grants,
meetings, progression, worktree metadata, and nonsecret model profiles.
Scratch work lives under the chosen `--workspace`, clones under
`.local/repos/`, and edit worktrees under `.local/worktrees/`; the SDK also
stores history under your Copilot home. These locations are not automatically
deleted by archive, fire, or revoke. Back them up together before moving
installations or changing workspace paths; don't commit them.

The current room-state schema is **version 37**. Stable work items preserve a user goal across retries; each attempt keeps its own trace and result. Personas store stable appearance and character-definition IDs so saved coworkers keep their identity if the catalog order changes. New agents receive an unused identity from the 16 selectable authored character styles: three have walking animation and 13 are standing-only. Archived or retired personas reserve their identity while the persona record remains. Existing saved appearance IDs and duplicate character identities are not reassigned during recovery. Existing saved agent and task traces are re-sanitized during migration; new trace text is redacted before it is persisted. Task history stores the latest useful checkpoint
from observed workspace, tool, verification, or diff events. The conversation
shows that checkpoint so an interrupted task can be retried with its last known
progress in view. Provider accounts live separately from room state
in `.local/provider-credentials/connections.json`; include it only in encrypted local backups and do
not commit it. Only one server may use the installation's credential store at a
time, even when servers use different workspaces, `--state` files, or ports.
The store lives in the `provider-credentials` directory beside the running
installation, under the canonical `.local` directory. The credential file and
private directory must not be symbolic links; the credential file must not
have hard links. Claude worker sessions request the SDK's fail-closed command
sandbox with this canonical directory in `denyRead` and `denyWrite`, including
in scratch sessions and after working-directory changes. Scratch commands also
require a working supported sandbox backend; if it is unavailable or unsupported
on the platform, commands fail rather than running unsandboxed. Backend
availability and compatibility have not been independently validated. A working directory
or writable Git/worktree root that overlaps it is rejected. This is a
configuration, not a verified full isolation boundary: the host, Claude runtime,
direct provider tools, MCP tools, other providers and same-user processes remain
trusted and may still access it. Managed settings may affect sandbox behavior,
including `allowRead` exceptions. Claude's command sandbox does not itself
confine native file tools or arbitrary local stdio MCP servers; do not treat
its filesystem deny settings as authorization for those routes. A bounded,
synthetic tool-boundary canary is described in the
[provider architecture](provider-and-runtime-architecture.md#claude-code--agent-sdk);
it is not evidence of full isolation or an authenticated Claude turn.
Old copies, backups and previously created temporary files outside this
directory are not protected by its location.

### Credential-store migration and recovery

On an existing installation, stop every HappyMachines server, make an encrypted
offline backup of `.local/connections.json`, then start once with
`npm run start -- --migrate-provider-store` (include your usual startup flags).
Without that flag startup refuses to move an existing store. The move preserves
the file bytes and existing consent; no account is signed in, refreshed or
disconnected by migration. If both old and new stores exist, if a legacy
`connections.json.*.tmp` exists in either `.local` or
`.local/provider-credentials`, or if an old owner marker cannot be verified,
startup refuses to choose, even when a canonical store is present. Stop all
servers and inspect both canonical files and temporary files offline; a
temporary file may be the only copy of a rotated credential or a newer
uncommitted write. Preserve needed copies in encrypted storage, reconcile the
intended store, then remove or move the resolved temporary files before
restarting. Do not assume the canonical file is always the newest copy. Other
legacy backups are not discovered or moved automatically.

Updated servers hold `.local/provider-credentials.owner` and
`.local/provider-credentials/connections.json.owner` until process exit.
They also retain `.local/connections.json.owner` **permanently** as a guard
against older servers creating a divergent legacy store. A second updated
server fails before loading credentials; older versions that respect the
legacy ownership protocol fail on the guard. Versions predating that protocol
must never be run against the same installation. This coordination does not
cover separate copies of the credential file or hostile same-user processes.

After an unclean exit, first stop and verify that **all** servers have exited.
Only then remove stale active markers `.local/provider-credentials.owner` and
`.local/provider-credentials/connections.json.owner`, if present, and restart.
Do not remove the legacy guard during ordinary recovery. If migration stopped
before the rename, retry with the migration flag; if the private store exists
and the legacy store does not, restart normally. If both or neither exist,
stop and reconcile or restore an encrypted backup offline: startup will not
create an empty replacement for an established store.

A fresh installation stages an empty `initial-store.json` in the private
directory and syncs it before creating the legacy guard; a complete stage with
no other store is resumed on restart. A crash during the initial write can
leave an incomplete stage: stop all servers, preserve and inspect it and any
other credential files offline. Only if you have verified this was a fresh
installation with no previous connected accounts and no other recoverable
credential data, remove the incomplete stage and retry. Never discard a stage
or other file merely because its name suggests it is empty; if an existing
store or backup might exist, reconcile or restore it instead. A staged file
alongside a canonical store is ambiguous and requires offline reconciliation.
An incomplete or older legacy owner marker also requires offline inspection;
never delete an active owner's marker.

To roll back to an older ownership-aware release, stop all servers, preserve an
encrypted copy of the current private store, and move that store back to
`.local/connections.json` only if no legacy file is present. Then remove the
permanent legacy guard **as the final offline step**, and start the older
release. Do not retain two active stores or later restore an outdated token
copy after refresh or disconnect. A crash or local write failure after a
provider rotates a token can leave the saved token unusable; reconnecting may
be necessary, and recovery is not guaranteed.

A migration from an older supported state keeps a
non-overwritten versioned backup alongside the state file. Unknown versions and invalid ledgers are
refused. To roll back: stop the server, copy newer state somewhere safe,
restore the matching backup to the state path, and run the older release.
Later edits cannot be backported automatically. If another HappyMachines
process or an external tool changes the state file while this server is open,
the server refuses to overwrite that newer state, stops serving requests, and
must be restarted from the saved file. A room-owner lock prevents a second
server from opening the same state, and saves use a short exclusive lock so
two writers cannot both compare and replace the file at once. Stale locks from
crashed servers are cleared automatically. Resume with the **same workspace**; an interrupted turn
stays in task history and can be retried after the agent reconnects. A failed
SDK resume keeps its transcript visible rather than silently replacing it.
New assignments intentionally start fresh without inheriting task/session/edit
grants.

When a retired ChatGPT-plan model is migrated to the supported default, active
assignments retain their original connected account. If the generated profile
ID is already in use, migration reuses it only for the same account and model;
otherwise it creates a distinct profile. Completed assignment snapshots and
other saved profiles remain unchanged.

Graceful shutdown attempts preview cleanup, task recovery, provider disconnect,
and room-lock release as separate steps. If a preview process cannot stop cleanly,
that error is reported and the room still records interrupted work and releases
its ownership lock, so the next launch is not stranded behind an avoidable lock.

On startup, HappyMachines checks saved edit workspaces before resuming an agent:
the folder must still be in that agent's app-managed worktree area and still
belong to the approved repository. If either check fails, the agent stays
disconnected with an error and the files are left in place for inspection; the
app does not silently reuse, move, or delete them.

Meeting follow-up tasks stay as an editable draft until you finish the handoff.
Finishing it is the explicit approval: ready tasks then start automatically,
subject to the team concurrency limit, dependencies, repository access, and
file-overlap scheduler. Busy or disconnected agents remain queued until they
are ready. Older saved follow-ups migrate as unapproved and do not start just
because an older room was opened; they can be started from the handoff record.

For exact limits, migration behavior, and provenance, see the
[technical reference](technical-reference.md#safety-and-recovery).

## Running a project check

The code workspace can run a small allowlist of scripts declared in the task
branch's `package.json` (for example, `check`, `typecheck`, `lint`, `test`, or
`build`). Starting one is an explicit user action. The harness records the
result as a **HappyMachines check**, separately from an **agent-reported
check**, and shows bounded, redacted output for inspection. A check is limited
to two minutes and can be stopped. The runner starts the package manager with a
clean temporary home and without provider credentials from the server
environment. On macOS, a restricted process profile lets the check read the
task worktree and system toolchain, write only inside that worktree and its
temporary home, and blocks network access. If that restriction cannot be
enabled, the check is disabled rather than run with broader access. This covers
checks started from the code panel; it does **not** sandbox provider-driven
agent tools beyond their provider-native command sandbox, previews, or other
project processes, which still follow their provider permission rules. The
restriction may prevent checks that need network
access or files outside the worktree. A check receives no extra GitHub grant or
repository capability from HappyMachines. It is linked to a digest of the
branch diff at the moment it starts. The harness refreshes the diff after the
command finishes; if the code changed while it ran, the result is marked blocked
and asks you to rerun it. A later code edit also marks the saved result as out
of date, even if the changed file list and line counts stayed the same. Only
the digest is saved, not a copy of the source code.
