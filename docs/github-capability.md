# GitHub capability: browser consent and scoped actions

This stacked draft adds a provider-independent GitHub capability to the existing
CEO conversation and agent settings. It is an incremental foundation, **not**
completion of the full authenticated-autonomy acceptance scenarios.

## Current architecture and boundaries

`server/github-repositories.ts` already uses public metadata and authenticated
`gh` for private lookup, cloning and publication checks. `server/room.ts` owns
repository grants, verified task worktrees, publishing policy, pending decisions
and task recovery. The Copilot, Codex and Claude adapters share application tools
through the SDK or in-process MCP. Native worker observations are presentation
records, not independently configured agents or security principals.

Provider credentials remain in the existing private `ConnectionStore`.
The GitHub capability records connection identity, an app-owned Keychain reference,
the local disconnect choice and mutation fingerprints there. **JSON never stores
a repository OAuth token.** Repository credentials use the documented
`@napi-rs/keyring` 2.1.3 `AsyncEntry` API under the service
`com.happymachines.github-repositories`, keyed by this store's host identity.
This is separate from gh's private entries and from model-provider credentials.
Switching providers does not remove this capability.

Browser connections verify `/user`, the immutable account ID, and GitHub's
`X-OAuth-Scopes` evidence before accepting repository access. The legacy
existing-keyring check uses supported `gh auth status` JSON, explicitly projecting only
`login`, `active`, `state` and `tokenSource`. It accepts an unambiguous successful
account only when the CLI reports **keyring** storage. It then creates an
owner-only `GH_CONFIG_DIR` containing identity metadata, not credentials, and
verifies both status and `/user` through that exact profile. Subsequent operations
use the same profile; switching the host's active account does not silently change
the capability account. Changing the connected account requires disconnect and
explicit reconnect.

The subprocess environment is constructed from an allowlist, not copied from
the provider process. It does not inherit `GH_TOKEN`, `GITHUB_TOKEN`, provider
keys, SSH agents, proxy credentials, shell initialization or Node hooks.
HappyMachines never invokes `gh auth token` or reads personal gh configuration or
another application's Keychain items. Legacy CLI connections let gh use its
supported keyring lookup. For app-owned browser connections, supported mediated
gh commands receive `GH_TOKEN` only in their server-owned `execFile` environment.
It is never inherited by an agent shell, provider runtime, employee or MCP.
Known Homebrew installation paths are included in CLI discovery even with an
isolated server PATH; discovery inspects executables, not credentials.

Disconnect disables future capability operations and persists across restart.
Internal pre-mutation identity checks never reconnect or clear that choice;
only explicit browser consent or the existing-connection check can do so. Failed repository/issue
operations are not evidence of expired authentication: only authoritative
projected auth status can expire it. A failed status probe preserves the current
connection and surfaces the inability to recheck alongside the operation error.
It does **not** run `gh auth logout`, revoke shared tokens, change other apps or
disconnect the model provider. App-owned OAuth credentials are deleted on
disconnect. Remote token revocation is attempted only when a configured client
secret supports GitHub's documented token-revocation endpoint. With the supplied
public client ID alone, remote revocation requires the user to visit
[GitHub Settings → Applications](https://github.com/settings/applications).
Local disable remains durable if Keychain deletion fails; the error requires
unlocking Keychain and repeating disconnect. A mutation already dispatched may finish; its
outcome must be checked.

## Contextual connection and continuation

`request_github_connection` creates a structured request on the CEO containing
an ID, integration, task ID, session ID, status and explanation. It cannot accept
credentials or executable inputs and does not start login.

An already-connected CLI account returns immediately. Otherwise the original
runtime tool waits, with a five-minute bound, while the existing chat displays
**Connect GitHub** inside the original task's transcript message. Concurrent requests share the same card. A successful
server-side check completes the waiting tool in the same original task; it does
not restart a model session or replay the user's prompt. Cancellation, task stop,
shutdown and changed assignment/session prevent continuation.

The inline action starts browser/device consent after a user-initiated
write/read/delete probe of one random app-owned Keychain test item. It requests
`repo read:user offline_access` from the approved app. GitHub's OAuth `repo` scope
is broad public/private repository authorization, not a per-repository grant;
the inline consent copy states this and existing task policy still gates actions.
The device code and GitHub link are the only authorization values sent to the
browser. Tokens stay server-side. Pending, cancellation, failure and retry stay
in the same transcript; technical details are collapsed. No toast or modal takes
over the conversation. An existing-keyring check remains under Connection details.

After server restart, process-local waiters do not exist. Saved requests are
marked interrupted; use existing task recovery after reviewing progress.
Automatic restart-time continuation is not implemented, because replaying a
partially completed workflow can duplicate external mutations.

The follow-up adds **Resume linked task** after a verified connection for a
persisted interrupted request. This is an explicit user-driven recovery attempt,
not restoration of the lost tool invocation. It reuses the existing task retry
path, original goal, work-item history, branch checks and a stable request ID;
repeated clicks resolve to one accepted attempt. A changed session/assignment,
cancelled card, disconnected/different account, newer task attempt or live task
is refused. Connecting alone never replays the original prompt. Inspect progress
and any external mutation before choosing recovery. Durable mutation reservations
remain in force across the new attempt.

## Secure browser storage and current limits

The installed GitHub CLI is **2.98.0**. Its versioned source confirms that
`AuthConfig.Login` tries `keyring.Set`, but writes `oauth_token` into configuration
if secure storage fails. The hidden `--secure-storage` login flag is explicitly
a backwards-compatibility no-op. Checking a keyring before login does not prove
the later credential write cannot fail. Passing an app-issued device token to
`gh auth login --with-token` has the same fallback and cannot enforce secure
storage. Writing into gh's private keyring service directly would introduce an
unsupported credential-sharing mechanism.

The browser path never invokes gh login or writes its configuration. It uses
the supplied public OAuth App ID `Ov23ctqiw5rENStSkhey`, independently of the
separate Copilot `read:user offline_access` flow and entitlement checks. No client
secret is fabricated. Empty/invalid OAuth configuration disables consent.

The native adapter currently supports **macOS only** and fails explicitly
elsewhere, or when the native package/Keychain is unavailable. No plaintext
fallback exists. The availability probe runs only on a user action, never startup.
Failed token writes/readbacks/metadata commits discard the credential and surface
cleanup/revocation instructions. Expiring tokens rotate in the same Keychain slot;
failed post-exchange rotation durably disables further refresh instead of blindly
retrying a consumed refresh token. Attempts are bounded, paced and cleared on
cancellation, expiry, disconnect and shutdown. A native Keychain operation already
started cannot be forcibly cancelled by this library; dismiss any OS permission
prompt to complete cancellation. Post-operation guards prevent late authorization.

Refresh is single-flight from before its first asynchronous Keychain read. A
durable in-flight marker is written before exchanging a rotating refresh token;
only verified secure persistence clears it. Lost responses, malformed responses,
GitHub errors or a process restart during exchange quarantine that credential
and require reconnect instead of submitting a possibly consumed token again.
Disconnect remains authoritative through the exchange and persistence guards.
Connection, approval and result actions are durable assistant-message events
inserted where the harness requests the interaction, not prepended to the task
prompt. Their stable IDs and position survive status updates and restart.
Pending actions remain inline controls; completed, cancelled and failed actions
become compact trace rows. Failed connections retain inline retry and collapsed
diagnostics. Task/assignment ownership gates controls without deleting history.
Retries retain previous terminal failure/cancellation rows and append their new
outcome at its actual position; the active inline control keeps its place while
consent is pending.
Concurrent starts cannot acquire the same pending task slot twice. Start/poll
failures update only their exact pending attempt, so duplicate or stale responses
cannot clear a newer connection.
User and system task prompts use the same event path. No manual creation-intent
editor or intent-based authorization exists.

The Keychain adapter uses documented `deleteCredential`: `true` means deleted,
`false` means absent, and rejection blocks consent. Probe failures preserve both
write/read stage and cleanup failures using bounded, allowlisted error codes;
raw native exception messages and probe values never enter chat/logs. Generic
live cleanup failure evidence does not establish the underlying native cause.

The implementation and native bindings are fixture-tested, **not live Keychain,
OAuth authorization or repository-creation acceptance**. No real authorization or
external mutation was performed by the coding agent. GitHub device consent still
requires entering GitHub's code; it is not an automatic authorization bypass.

Sources:

- [GitHub CLI login manual](https://cli.github.com/manual/gh_auth_login)
- [GitHub CLI status manual](https://cli.github.com/manual/gh_auth_status)
- [gh 2.98.0 login flags and flow](https://github.com/cli/cli/blob/v2.98.0/pkg/cmd/auth/login/login.go)
- [gh 2.98.0 secure storage and account resolution](https://github.com/cli/cli/blob/v2.98.0/internal/config/config.go)
- [Documented native Keychain API and error semantics](https://github.com/Brooooooklyn/keyring-node)
- [GitHub OAuth device flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow)

## Routine operations and authorization

`run_github` accepts structured argument arrays, not a shell command. It supports
repository discovery, public/authorized search, issue and PR operations, checks,
runs and read-only release/project inspection. Explicit repository selection is
controlled by the server. Token/auth/config commands, raw API calls, extensions,
host overrides, file indirection, executable formatting and destructive commands
are refused. Code search and repository operations require existing grants.

Routine operations within a matching standing Read/Edit grant do not add an
approval dialog. Task-specific Read restrictions still prohibit mutations.
PR creation additionally requires the current verified task worktree and the
existing exact publishing policy. Git branches, edits, commits, cloning and
pushes continue through existing repository execution; this capability does not
claim that it has replaced or authenticated those separate paths.

`create_github_repository` validates owner, name, description and visibility
(private by default), binds the action to the connected account, invokes
GitHub's server-side repository REST endpoint for browser connections (no gh
installation required), or `gh repo create` for legacy connections, then checks
the real returned URL, repository identity and
visibility. Every creation requires the existing scoped Allow once/Deny decision
showing the exact account/owner/repository/visibility, including private creation
and existing grants. Read-only tasks refuse mutations. Free-form model text is
never authorization. Legacy saved creation-intent metadata is discarded during
recovery and never grants authority or transfers to a retry.

Creation does not adopt a project or grant arbitrary access. Add the repository
through existing project/access settings and explicitly choose Read/Edit.
The verified result also has a compact **Add project with Read/Edit access**
action in CEO chat. Only this explicit user action invokes existing repository
discovery/identity validation, adds a catalog entry with office-wide sharing off,
then records the selected CEO's persona policy. It does not clone, prepare a
worktree, grant employees access or loosen the current task's Read restriction.
If discovery fails, no access is granted; a catalog-only entry can remain if the
assignment changes between catalog adoption and access assignment.
Private adoption metadata is read through the connected app account in the
existing repository-discovery service. This does not authorize git cloning,
pushes or arbitrary agent shell authentication; those retain their existing
execution/publishing boundaries.
Creation and non-idempotent create/comment attempts are durably reserved before
dispatch and never automatically retried. Timeouts, conflicts or unexpected
metadata require checking GitHub. Reservations are conservative across restart,
including a crash immediately before dispatch; there is no automatic reset.

Verified creation results are additionally saved beside the mutation reservation
in the existing private store, bound to the original agent/assignment/task and
account/repository mutation key. Multiple creations in one task have independent
outcomes; the chat selector defaults to the latest and can explicitly adopt any
verified result. Legacy single-result records remain readable alongside the new
collection. No one-repository-per-task limit is introduced.
If saving the room fails afterwards, the storage error remains visible and
restart reconciles the verified URL into that exact task for explicit adoption,
without another external command or mutation. If the private-store outcome save
itself fails, the error includes the verified URL and directs the user to existing
project settings; creation is still not retried.

Tools are supplied to Copilot, Codex and Claude independently of model login.
Native runtime workers can use only the capabilities actually inherited by
their provider, scoped to the parent task's callback. Projected employee
observations receive no tools or credentials. Real native-worker inheritance is
not established by the synthetic duplicate-request tests.

## Copilot compatibility

The repository pins `@github/copilot-sdk` and its platform runtime to **1.0.34**.
The SDK exposes `getAuthStatus` and an `authType` of `gh-cli`. Official current
[Copilot authentication documentation](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli)
describes gh as the lowest-priority fallback, and distinguishes supported OAuth
tokens from unsupported classic PATs.

HappyMachines' account-routed Copilot clients deliberately use
`useLoggedInUser: false`, require an explicit provider connection and verify the
real model catalog. This draft preserves those gates. It does not assume a
keyring-backed gh account has the right token type or Copilot entitlement.
The packaged runtime does not expose a standalone `--version` command.
Unified Copilot single-sign-in is therefore unverified and not enabled.

## Milestones and acceptance evidence

| Area | Implemented evidence | Remaining |
| --- | --- | --- |
| 1. Foundation | Independent capability, supported status, isolated account/identity verification, secure-storage refusal | Unified provider entitlement resolution |
| 2. Chat authorization | Inline transcript card, secure macOS browser/device consent, same-task continuation, cancellation/coalescing, explicit linked restart recovery | Live native/OAuth acceptance; restoration of lost pending-tool invocation |
| 3. Workflows | Policy-mediated operations, scoped creation/ledger, explicit verified CEO-only adoption | Real end-to-end development workflow; automatic adoption |
| 4. Copilot onboarding | Official/versioned compatibility findings; existing gates preserved | Verified single-sign-in |
| 5. Campus | Existing real tool trace and permission state, no scene dependency or scene edits | Additional shipping/behavior mappings |
| 6. Hardening | Local disconnect persistence, account isolation, errors, tests and management UI | Actual native-worker and recovery acceptance |

| Scenario | Synthetic evidence | Actual acceptance |
| --- | --- | --- |
| A. Existing GitHub auth | Secure status/cache/profile tests | Only opt-in supported status and read-only identity check; no private-repo task |
| B. New connection | App-scoped native-store/device lifecycle fixtures, inline transcript actions and original-tool continuation | No live Keychain or OAuth sign-in performed; macOS-only backend |
| C. Copilot single sign-in | Existing provider gates retained | Not verified/enabled |
| D. Repository creation | Validation, scoped approval, URL/identity, conflict/timeout, durable no-retry, explicit Read adoption | No external repository created |
| E. Autonomous PR workflow | CLI policy and exact-worktree guard | No live branch/push/PR workflow run |
| F. Native subagents | Shared parent callback/duplicate requests | Provider-native inheritance not live verified |
| G. Provider switch | Capability independent of provider credentials | No live model-provider switch |
| H. Expiration | Refused stale/failed auth, no mutation replay and idempotent linked restart recovery | No live revocation; lost pending tool cannot be restored |
| I. Boundaries | Read/Edit denial, scoped creation, CLI override rejection | No unauthorized operation attempted |
| J. Campus independence | No scene imports or animation dependency in broker | No live multi-agent rendering-disabled run |

Focused verification:

```sh
npm test -- tests/github-actions.test.ts tests/github-oauth.test.ts tests/github-capability-room.test.ts tests/github-provider-contract.test.ts tests/github-connection-ui.test.tsx tests/copilot-auth.test.ts
npm run typecheck
npm run build
```

The browser test uses only Playwright's headless shell, synthetic routes and
desktop/mobile viewports; it never accesses a live authenticated page.
The initial snapshot's focused feature suite passed 26 tests; the follow-up's
focused suite passed 33 at that historical candidate, including restart, the then-present intent feature, failed persistence and explicit adoption.
A wider authentication,
provider-runtime, repository and CEO server regression selection passed 110.
The combined approved-OAuth-default and review-fix selection passed 54 tests.
The subsequent coherent status/outcome/intent review delta passed 59 combined
focused tests, typecheck and build. A single authoritative auth-evidence classifier
is shared across common refresh and post-operation checks; missing/null/unknown
fields do not establish revocation. Room-only historical outcomes are validated
and merged with private per-mutation results, never replaced. Bounded collection
validation also runs on room deserialization. Chat adoption and scoped creation approval
are independent surfaces, so a new exact target remains authorable after creation.
Review reproductions cover approval/disconnect persistence, operation failures
with valid/revoked/unavailable auth evidence, and room-save failure followed by
restart, verified-outcome retrieval and explicit adoption with one external
creation attempt. These remain deterministic synthetic tests, not live mutations.
Common connection refreshes also preserve last verified status on transport,
parse or incomplete identity-probe errors instead of inferring expiration.
Authoritative failed auth/account evidence still expires the capability.
Typecheck and production build passed. The separate existing full-campus
`ceo-ui.test.tsx` timed out on both this feature and an untouched `eec3ef1`
baseline; the baseline reached its 360-second test limit. No scene changes were
made to work around that environmental/baseline failure.
`tests/github-cli-live-status.test.ts` is separately opt-in with
`HM_GITHUB_REAL_STATUS=1`, requires explicit permission for supported CLI status
and read-only identity checks, and never logs a token, starts authorization or
creates a resource. Synthetic success is not genuine authorization or mutation.
That opt-in read-only status/identity check passed in the isolated profile;
none of the live mutation or model-provider scenarios A-J were run.
