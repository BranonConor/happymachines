# Provider authentication and runtime contract findings

**Snapshot:** 2026-12-22, originally based on repository revision
`bf020612ff926e5af4a67081bab6bbaf09409cf1`. Provider documentation can
change. This is a source and implementation review, not a signed-in
acceptance test. No provider login, account status probe, consent, model
request, or paid task was performed for this review.

## Evidence and versions

| Evidence | What it establishes | What it does not establish |
| --- | --- | --- |
| Official provider documentation linked below | Published routes, policy, and protocol requirements at this snapshot | That HappyMachines is approved, correctly integrated, or entitled for a particular account |
| `package-lock.json` and published versioned package files | Copilot SDK `1.0.34`, bundled runtime `1.0.112`; Claude Agent SDK `0.3.295`, bundled Claude Code `2.1.295` | That dependencies were installed or those binaries were executed in this worktree |
| Repository source and existing mock tests | The code paths and assertions described below | Successful authentication, refresh, model use, or sandbox enforcement against a live provider |

The manifest pins Copilot exactly but uses `^0.3.295` for Claude; the lockfile
resolves Claude to `0.3.295`. The versioned [Copilot package
metadata](https://unpkg.com/@github/copilot-sdk@1.0.34/package.json),
[Copilot types](https://unpkg.com/@github/copilot-sdk@1.0.34/dist/types.d.ts),
[Copilot client implementation](https://unpkg.com/@github/copilot-sdk@1.0.34/dist/client.js),
[experimental RPC declarations](https://unpkg.com/@github/copilot-sdk@1.0.34/dist/generated/rpc.d.ts),
[Claude package metadata](https://unpkg.com/@anthropic-ai/claude-agent-sdk@0.3.295/package.json)
and [Claude types](https://unpkg.com/@anthropic-ai/claude-agent-sdk@0.3.295/sdk.d.ts)
were inspected as public package source; local `node_modules` was absent.
The repository does not pin the external Codex executable: `server/codex.ts`
resolves it from `HAPPYMACHINES_CODEX_PATH` or `PATH`. Its actual installed
version and compatibility were not checked. The public [app-server
documentation](https://developers.openai.com/codex/app-server/) is not a
version-specific proof for that executable.

## Supported routes and current integration

### GitHub Copilot

[GitHub's SDK authentication guide](https://docs.github.com/en/copilot/how-tos/copilot-sdk/auth/authenticate)
documents a CLI signed-in user, an authorized GitHub OAuth/GitHub App user
token passed explicitly, and supported environment tokens, subject to account
entitlement and policy. It describes system-keychain storage for interactive
CLI sign-in and explicit session-scoped token providers for rotating
credentials. Current documentation is not by itself proof that every current
feature works in the pinned runtime.

HappyMachines constructs a single Copilot client with `mode: "empty"` and
`useLoggedInUser: true`; it has no Copilot account connection or login UI.
The pinned client implementation sets `COPILOT_DISABLE_KEYTAR=1` in empty
mode, so a normal CLI login
in a different home or keychain is not evidence that this process can see it.
The supported environment-token recovery requires configuration by the server
owner in the actual server process. An environment variable is not a secure
vault or an OS sandbox, and the app does not manage its lifetime, refresh,
revocation, or owner identity. Those remain the credential owner's and
provider's responsibility. The Copilot auth probe is not model-use proof.

The pinned generated RPC declarations contain **experimental** login steps,
including account selection and plaintext-storage consent. This is a lead,
not evidence that the bundled runtime implements the flow, that it works in
empty mode, that credentials survive restart, or that GitHub supports it as
HappyMachines' sign-in design. Do not silently persist plaintext or fall back
to another account. Establish a supported, account-bound path and test
cancel, expiry, refresh, revoke, and restart before offering interactive
Copilot connections. A chosen account must not silently become the ambient
CLI, environment, or another user's account.

`SdkAdapter` now routes operations through a client context selected from the
profile. Its production resolver maps every existing profile to the same
ambient client, preserving existing behavior; the injected multi-context
factory is exercised only with fixtures. Context IDs must be nonsecret and
uniquely identify immutable client configuration for the adapter's lifetime.
This boundary does not implement Copilot account login, credential rotation,
or account isolation in production. It must not be used to pass real tokens
until those lifecycle and subprocess boundaries are established.

The pinned SDK's `dist/client.js` sets `COPILOT_SDK_AUTH_TOKEN` in the spawned
runtime environment when the client-level `gitHubToken` option is used, and
passes its name via `--auth-token-env`. The SDK's extension documentation
describes filtering sensitive variables for extension processes, but that is
not proof that shell tools or every subprocess exclude this token. No
account-token path is exposed by this change; verify that propagation with
isolated synthetic fixtures before enabling one. Runtime session-scoped token
providers also require version-specific validation and safe error handling.

### ChatGPT plan through Codex app-server

OpenAI documents [Sign in with ChatGPT for open-source/local
apps](https://developers.openai.com/siwc/token-sharing-open-source), with
plan usage optional and separately consented. Paid or remotely hosted use
has a separate interest process. Its [sign-in
guide](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
specifies a per-host ID, per-registration client ID, browser consent, callback
validation, verified identity, granted scopes, and protected storage.
[Model listing](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
is account-specific; a list is not proof that a particular inference succeeds.
The [Codex integration](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server)
uses a plan-authorized access token with the public Responses endpoint, not
an API key or an undocumented subscription endpoint. Its bundled `model/list`
can be a catalog rather than an entitlement check.

OpenAI documents a one-hour access token and a rotating refresh token with a
30-day lifetime renewed by each successful refresh ([token
reference](https://developers.openai.com/siwc/token-sharing-open-source/token-reference)).
It requires serialized refreshes, replacement storage, sign-out revocation,
and stopping token use; if remote revocation is unconfirmed, disclose that
fact ([accounts and sessions](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)).
With the documented `env_key` configuration, refresh requires restarting
app-server and resuming its saved thread. Model and tool limits are
provider-specific ([preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)).

In source, `ChatGPTSignIn` keeps an in-memory pending attempt, validates the
returning identity before replacing the selected record, gates plan use on
the granted scope, and coalesces refresh within one server process.
The app can cancel an attempt after popup closure, timeout, or an explicit
action. The authenticated app sends an opaque attempt handle and a
browser-instance identifier in a same-origin POST; neither replaces the OAuth
state, PKCE, nonce, client registration, or subject checks. Attempts for the
same browser and selected account supersede one another, without cancelling
other accounts or browser instances. Cancellation and credential writes share
the store queue: a cancellation acknowledged before rename prevents that
attempt's write; once rename wins, cancellation reports completion, including
any unconfirmed durability. A failed request leaves the outcome unconfirmed
until the app can check again. In-memory attempts do not survive a server
restart, so an unavailable attempt has an unknown outcome rather than a
claimed cancellation. Cancellation does not revoke or remove an existing
account. A tab stores only its nonsecret browser and attempt references in
session storage and checks an unfinished attempt after remount before allowing
another sign-in. If the server no longer recognizes the attempt, the app
refreshes the account list and asks the user to review it and acknowledge the
unknown outcome before discarding only the local reference. A network failure
does not offer that recovery as if the server had forgotten the attempt.
Connecting an account does not select it as the default model.
`CodexAppServerSession` launches with the documented Responses configuration
and restarts/resumes when a subsequent send observes a changed token.
Disconnect stops affected room sessions, attempts remote revocation, then
clears the local tokens and reports whether revocation was confirmed. It
retains the selected registration's client ID, verified subject, local ID and
account display information, along with the host ID; no access, refresh or ID
token is retained in that registration. A disconnected registration can be
selected for a fresh, consented sign-in using its original client and host;
the newly verified subject must match. Existing tokens are not used as hints
after disconnect. A disconnect reservation invalidates earlier sign-ins and
refresh writes for that account.

Revocation retries network failures and HTTP 5xx up to three attempts per
discovery or revocation request, with exponential backoff and jitter, within
a shared 12-second network budget and a three-second per-request timeout.
It honors a longer `Retry-After` when it fits the budget; otherwise it stops
unconfirmed. It does not retry 429, since the revocation response does not
establish that a rate limit is temporary rather than a permanent quota or
policy condition; see OpenAI's [rate-limit
guidance](https://developers.openai.com/api/docs/guides/rate-limits).
Waiting for an already-running refresh is separately capped
at 15 seconds. The credential mutation queue is not held during network
requests or backoff. A failed local write is reported; after rename, a failed
directory sync reports unconfirmed durability. Servers sharing a credential
store are excluded for the lifetime of the owning process, independently of
room state and port; a crashed owner's marker requires manual offline recovery
as described in [safety and data](safety-and-data.md). This coordination does
not recover a token when the provider rotates it but local persistence fails.
These are mock-tested integration behaviors, not live
provider verification. A restart during an unfinished turn and entitlement
changes remain unverified.

### Claude Agent SDK

Anthropic's [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview)
and [quickstart](https://code.claude.com/docs/en/agent-sdk/quickstart) say:
“Unless previously approved, Anthropic does not allow third party developers
to offer claude.ai login or rate limits for their products, including agents
built on the Claude Agent SDK.” The quickstart directs developers to API-key
or supported cloud-provider authentication instead. The separate
[plan-specific help article](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)
states that SDK and third-party app usage still draws from subscription
limits and distinguishes linked Console API credits. That describes usage;
it does not explicitly establish approval for this product to offer its own
consumer subscription login. The documents' scope is not fully reconciled;
do not infer a blanket ban on a developer's own SDK use or permission for
HappyMachines. Obtain Anthropic clarification or applicable prior approval
before advertising or offering a third-party subscription connection.

The existing adapter accepts a user-supplied setup token, passes it as
`CLAUDE_CODE_OAUTH_TOKEN`, and resumes SDK queries. This implementation is
not proof that this product's subscription route is supported or authorized.
The connection record contains a user-chosen label and token-derived ID, not
a verified account identity or entitlement. No token expiry or refresh is
managed by HappyMachines. Disconnect removes the local token; it does not
remotely revoke it. Cancellation, restart, account ownership, and expiry are
not live-verified. Anthropic's API-key SDK route is documented, but this
adapter currently scrubs the API-key environment and expects a setup token;
the existing Anthropic BYOM profile uses the Copilot runtime instead. Do not
describe those two routes as the same implementation.

## Storage, consent, and account boundaries

`server/connections.ts` atomically writes `.local/connections.json` with
owner-only directory/file modes on Unix. It is **plaintext JSON, not
encrypted**, and permissions do not protect against the same OS user,
privileged processes, backups, or every filesystem/platform. The Connected accounts UI discloses plaintext storage and requires affirmative
consent before a new ChatGPT sign-in or Claude token save. ChatGPT consent is
bound to the pending sign-in attempt; the server also enforces consent before
credential writes. Existing records are not presumed to have consent: their
owners can explicitly allow storage for each account without reauthorizing.
An expired ChatGPT credential cannot be refreshed until that account's
storage consent is recorded. A Claude
setup token is entered in the local browser form and sent to the server;
connection list responses omit it, but it does transit that form/request.
Loading a valid existing connection file hardens its permissions without
rewriting its contents or inferring consent. Consent is recorded as nonsecret
per-account policy metadata and does not authorize provider usage or tools.
Explicit credential changes are serialized and staged: a failure before the
atomic rename leaves the prior in-memory and on-disk records intact. If the
rename succeeds but the directory sync fails, the new record is visible in
memory and on disk, but the operation reports that durability is unconfirmed.
This transaction handling does not provide encryption.
ChatGPT access and refresh tokens are held server-side; an authorization URL
can include a retained ID-token hint and must not be logged. Neither provider's
credentials belong in room state, logs, or transcript. An OS-backed credential store is a candidate,
not an implemented guarantee: validate availability, access, failure, and
account ownership on each supported platform. If plaintext is unavoidable,
explain the risk and obtain explicit consent **before** writing credentials;
decline leaves existing credentials unchanged and stores no new credential. Recovery and backups need equally
clear protection and deletion semantics.

Connection identifies a provider account, not the person authenticated to
HappyMachines, a repository grant, or an approval to execute tools. Never
infer one from another. Preserve existing profile/assignment identities,
conversations, saved offices, and model choices during future changes.

## Shared harness and next milestones

`AgentRuntimeEvent`, `AgentPermissionRequest`, `LiveSession`, and `Adapter`
in `server/types.ts` already provide a partial runtime-neutral boundary;
`ModelProfile` in `server/providers.ts` and `PublicConnection` in
`server/connections.ts` are not yet a unified connection/model/capability
contract. `probe` has different meanings: Copilot checks reported auth;
ChatGPT checks a plan-scoped token and executable availability; Claude checks
that a token exists. None establishes a successful authorized turn.

The harness owns durable identity, roles/team, context and memory assembly,
task/objective lifecycle, repository and tool authorization, approvals,
scheduling and budgets, provenance/results/history, and scene projection.
Adapters translate provider events and permissions into that architecture;
provider-native contractors remain attributable to their parent and bounded
by the harness scope. Copilot sandbox configuration, Codex read-only versus
workspace-write and approval policy, and Claude command sandbox/permission
callbacks are different controls, not identical OS isolation. Provider-native
tools, visibility, model capabilities, and enforcement differ. Do not invent
hidden reasoning or imply unsupported controls are enforced.

Before **39**, establish an explicit provider/account state model including
unavailable, approval-required, pending/cancelled, expired, disconnected and
unconfirmed revocation; supported secure storage/consent; account ownership;
and no Copilot prerequisite, implicit fallback, or provider switching for
native alternatives. Current Copilot default and global connection surfaces
need evaluation rather than an assumption of equal entry.

The historical `pending-entry-foundation` marker is inert creation provenance,
not proof that an office is still new. Every existing room, including marked,
empty, and previously used rooms, remains a returning office. A room first
created under schema 41 instead requires explicit entry and has no default
profile. Its ChatGPT account and model are validated against the account's
current catalog, then saved together with the completed entry state. Concurrent
account changes invalidate the selection. If the save cannot be confirmed,
restart the server to inspect the saved state before trying again.

Entry presents ChatGPT, GitHub Copilot, and Claude Code without a Copilot
prerequisite. ChatGPT uses the existing sign-in flow and requires affirmative
plaintext storage consent. Copilot interactive sign-in is not validated here;
third-party Claude subscription use may require Anthropic approval. Neither is
presented as a working entry route. Credential storage consent is not provider
authorization or tool approval.

The locally testable **40** continuity path now validates ChatGPT model profiles
against the selected account's current catalog at the server write boundary;
catalog reads require the plan-usage scope, and profile creation is serialized
against account refresh/disconnect changes. Claude Code model profiles likewise
require an active local Claude connection. Catalog presence is not an inference
authorization result or a successful turn. The default profile changes only
through its explicit setting, while each assignment stores an immutable profile
snapshot; an explicit assignment switch creates a new session and retains the
prior assignment's messages and profile. Existing scripted adapter and room
tests cover create/resume/send, tool/permission translation, and lifecycle
continuity without live credentials.

This closes the feasible local routing-continuity gap, not provider validation
or the full **39** parity claim. Remaining external limits are the unpinned
Codex executable/protocol compatibility, Anthropic's unresolved third-party
subscription approval and supported route, and Copilot's unvalidated account
authentication lifecycle. **41** requires separately authorized live
acceptance and enforceable isolation/limits.
Milestone 36's live beta remains blocked as described in
[beta readiness](beta-readiness.md).

Existing `tests/connections.test.ts` uses fake tokens, mocked fetch/identity
verification, and temporary files to exercise selected local behavior;
`tests/codex-runtime.test.ts` and `tests/claude-runtime.test.ts` exercise
scripted adapter behavior. Those are not provider authentication or a
live-provider journey. No tests were run for this documentation review.
