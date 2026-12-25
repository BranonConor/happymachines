# Provider authentication and runtime contract findings

**Snapshot:** 2026-12-23, originally based on repository revision
`bf020612ff926e5af4a67081bab6bbaf09409cf1`. Provider documentation can
change. This is a source and implementation review, not a signed-in
acceptance test. No provider login, real-account status probe, user consent,
successful model request, or paid task was performed. A single fixed harmless
prompt was sent through the pinned runtime using a synthetic invalid token to
exercise the session-token callback; it failed with a `ResponseError` before
any model result.

## Evidence and versions

| Evidence | What it establishes | What it does not establish |
| --- | --- | --- |
| Official provider documentation linked below | Published routes, policy, and protocol requirements at this snapshot | That HappyMachines is approved, correctly integrated, or entitled for a particular account |
| `package-lock.json` and versioned package files | Copilot SDK `1.0.34`, bundled runtime `1.0.112`; Claude Agent SDK `0.3.295`; historical bundled Claude Code `2.1.295` used by the old canary only | The current native Claude CLI version or that a real account authenticated or a model request succeeded |
| Repository source and synthetic tests | Native Claude identity state, fake-CLI status/lifecycle cases, SDK wiring and the other assertions described below | Successful authentication, entitlement, model use, or sandbox enforcement against a live provider |

The current native Claude integration resolves the user-owned `claude` CLI
from the server `PATH`; its version is not pinned or probed here. These tests
use fake executables and fixtures only. No actual Claude CLI was run and no
native credential store was accessed for this integration.

The manifest pins Copilot exactly but uses `^0.3.295` for Claude; the lockfile
resolves Claude to `0.3.295`. The versioned [Copilot package
metadata](https://unpkg.com/@github/copilot-sdk@1.0.34/package.json),
[Copilot types](https://unpkg.com/@github/copilot-sdk@1.0.34/dist/types.d.ts),
[Copilot client implementation](https://unpkg.com/@github/copilot-sdk@1.0.34/dist/client.js),
[experimental RPC declarations](https://unpkg.com/@github/copilot-sdk@1.0.34/dist/generated/rpc.d.ts),
[Claude package metadata](https://unpkg.com/@anthropic-ai/claude-agent-sdk@0.3.295/package.json)
and [Claude types](https://unpkg.com/@anthropic-ai/claude-agent-sdk@0.3.295/sdk.d.ts)
were inspected as public package source. The repository does not bundle or
manifest-pin the external Codex executable: `server/codex.ts` still resolves
it from `HAPPYMACHINES_CODEX_PATH`, `PATH`, or the macOS ChatGPT application's
bundled binary, but now rejects anything except exact `codex-cli 0.138.0`.
Only the separate official macOS arm64 release artifact described below was
version- and sandbox-tested; no ambient installed executable was inspected.
The public [app-server documentation](https://developers.openai.com/codex/app-server/)
is not a version-specific proof for other executables.

The milestone 42–46 source handoff below is anchored to HappyMachines merge
`549b3f9d4f763c720532728458d73c864e88eda8` (tree
`d14c565c02a8a51c2c8e3a6b335b1ea23a38c3e7`). It incorporates the
version-specific Codex source review and the new isolated CLI/app-server
observations below. No provider account, network, or model turn was used.

## Supported routes and current integration

### GitHub Copilot

[GitHub's SDK authentication guide](https://docs.github.com/en/copilot/how-tos/copilot-sdk/auth/authenticate)
documents a CLI signed-in user, GitHub OAuth App/GitHub App user tokens passed
explicitly, and supported environment tokens, subject to account entitlement
and policy. It documents session-scoped token providers for rotating
credentials. Current documentation is not by itself proof that every current
feature works in the pinned runtime.

The original review found one ambient Copilot client and no app-managed
Copilot account connection. The implementation uses a **GitHub OAuth App**,
not a GitHub App, with OAuth 2.0 Device Authorization Grant. GitHub's
[OAuth App authorization guide](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)
documents device flow for headless apps, scopes, and `offline_access` refresh
tokens. The app requests `read:user` to verify identity and `offline_access`
to opt in to expiring tokens; the user approves on GitHub. GitHub's
[GitHub App user-token guide](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)
specifies app-registration permissions instead of OAuth scopes (with only
`offline_access` supported as a scope), so those two app types are not
interchangeable for this implementation.

The operator must register an OAuth App with device flow enabled and set
`HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID`. A client secret is not required for
OAuth device-code exchange or refresh of a device-flow token. GitHub's
[OAuth App authorization guide](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)
states that both web and device flows support expiring tokens; requesting
`offline_access` opts an individual authorization into an eight-hour access
token and a six-month refresh token, with refresh-token rotation. The refresh
request requires `client_secret` except when the token was generated using
device flow. This integration is explicitly GitHub.com-only and requests
`read:user offline_access`; its response validation rejects missing refresh
tokens or expiry values rather than saving a non-expiring token. GitHub says
new OAuth Apps registered on GitHub.com starting January 5, 2027 will only
support expiring user tokens. `HAPPYMACHINES_GITHUB_OAUTH_CLIENT_SECRET` is
optional and used only for GitHub-side grant revocation, whose
[REST endpoint](https://docs.github.com/en/rest/apps/oauth-applications)
requires the OAuth App client ID, secret, and access token. Without that
optional setting, disconnect removes local credentials but reports remote
revocation as unconfirmed. The user approves the device request on GitHub.
HappyMachines verifies the returned numeric account ID and login through
`GET /user` and stores a secret-free registration snapshot separately from
the token record. Missing
client ID configuration is reported as setup, not treated as a successful
connection.

The browser saves only a nonsecret attempt identifier before starting the
device request. On unmount or reload it checks and cancels that attempt before
allowing another sign-in. If the server no longer knows the outcome, the user
must review connected accounts and explicitly acknowledge the uncertainty;
acknowledging clears only the local reference. A credential rename followed by
a directory-sync failure is reported as connected with durability unconfirmed.

The product operator's one-time app registration supplies the client ID; each
end user does not create their own OAuth App. Operator registration steps are
in GitHub's [Create an OAuth
App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)
guide: under GitHub Settings → Developer settings → OAuth Apps, choose **New
OAuth App**, enter the actual public application name, homepage URL, and
callback URL required by GitHub's form, enable **Device Flow**, and leave
**Expire user access tokens** enabled if that setting is shown. The device
grant itself uses `https://github.com/login/device`; it does not use the
callback URL. Then set the app's client ID as
`HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID` in the server launch environment and
restart the server. Do not send the client secret to users or put it in the
repository; only configure it server-side if remote grant revocation is
desired.

The host-side routing implementation creates immutable,
account-specific SDK clients with separate base directories, `mode: "empty"`,
`useLoggedInUser: false`, and an explicit allowlisted environment. However,
that allowlist only prevents ambient credential variables entering the child
runtime; it does not prove that the runtime will not forward a token obtained
through session RPC to shell, MCP, or extension subprocesses. Product accepts
the ordinary same-user local harness trust model rather than making that
unverified boundary a prerequisite for account execution. Model selection
revalidates the connected account and catalog before committing. Existing
ambient Copilot profiles retain their separate default client and behavior.

Access/refresh tokens remain in the owner-only local plaintext credential
store under the automatic local storage policy. Refresh rotates both tokens
atomically and is serialized with disconnect. Disconnect stops affected room
sessions and the account runtime before attempting GitHub grant revocation and
removing local tokens; the UI reports an unconfirmed remote revocation rather
than claiming success. These OAuth lifecycle behaviors are source and
fake-response test assertions, not evidence of a live login or revocation.
The prior review reported that the OAuth client ID was not configured in the
then-inspected server environment; this handoff did not inspect it. No live
device authorization, identity response, catalog, or model acceptance was run.

The pinned SDK's `dist/client.js` sets `COPILOT_SDK_AUTH_TOKEN` in the spawned
runtime environment when the client-level `gitHubToken` option is used, and
passes its name via `--auth-token-env`. The account route does not use that
client-level option: it supplies the documented session-scoped
`GitHubTokenProvider`, while model catalog lookup uses the pinned SDK's
`client.rpc.models.list({ gitHubToken })` compatibility parameter. The pinned
SDK client registers a host RPC handler and sends a
`gitHubTokenProviderRegistrationId` with session creation. A one-off, bounded
probe of the installed runtime identified by the lockfile/package metadata as
`1.0.112` used an invalid fake canary, no logged-in user, and an isolated
environment. The runtime called the host provider exactly once and returned an
authentication `ResponseError`; the error did not contain the canary. This
shows the session-provider RPC works with the pinned runtime, but not a valid
account, successful authorization, or completed model request. No shell, MCP,
or extension child was launched after token delivery, so child-process token
non-propagation remains unverified. Inspection of the installed runtime
package confirms the SDK/runtime versions and `--auth-token-env` string, but
the implementation is in a native binary; `copilot-runtime --help` rejects
the flag, and string inspection is not proof of child environment filtering.
An attempt to inspect the exact upstream runtime source was blocked by
organization SAML authorization. Neither a successful OAuth device connection
nor a catalog response alone proves this subprocess boundary. The ambient
Copilot route remains separate and is not covered by an account-token
protection claim. The supported account path depends on provider entitlement,
the configured OAuth application, and runtime sandbox support. A successful
real account catalog and inference have not been verified by the synthetic
tests; no claim of token isolation or universal configuration security is made.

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

#### Versioned Codex permission-profile source evidence

The separately supplied source review identifies official release
`rust-v0.138.0`, commit `c18e9f478bc940ef1ef8e1c426364c0fe3d86b73`,
released 2026-06-08, with an unsigned annotated tag. The observations below
apply to this **one version**, not a minimum-version guarantee or the
other executables discovered by HappyMachines:

- The experimental `thread/start` and `thread/resume` request `permissions`
  field requires `experimentalApi` and cannot coexist with the request
  `sandbox` field. See the [versioned protocol
  types](https://github.com/openai/codex/blob/rust-v0.138.0/codex-rs/app-server-protocol/src/protocol/v2/thread.rs)
  and [app-server README](https://github.com/openai/codex/blob/rust-v0.138.0/codex-rs/app-server/README.md).
- [`thread_processor::build_thread_config_overrides`](https://github.com/openai/codex/blob/rust-v0.138.0/codex-rs/app-server/src/request_processors/thread_processor.rs)
  maps request `permissions` to `ConfigOverrides.default_permissions`.
  [`Config::load_config_with_layer_stack`](https://github.com/openai/codex/blob/rust-v0.138.0/codex-rs/core/src/config/mod.rs)
  makes an explicit override activate profile mode over loaded legacy
  fallback. Conflicts involving a `sandbox_mode` override are specific
  override-field checks, not proof that loaded legacy defaults win.
  `resolve_effective_permission_selection` proceeds through
  `compile_permission_profile_selection` and `resolve_permission_profile` in
  [core permissions](https://github.com/openai/codex/blob/rust-v0.138.0/codex-rs/core/src/config/permissions.rs).
- Managed `constrained_permission_profile` and
  `apply_managed_filesystem_constraints` apply after selection; replacement
  clears the selected identity. `activePermissionProfile` reports selected ID
  and `extends` provenance via `config_snapshot`, not an attestation of the
  final compiled filesystem rules. A profile name alone cannot prove a
  credential deny.

The current [official permissions documentation](https://developers.openai.com/codex/permissions/)
describes this feature as Beta, including read/write deny precedence and
platform constraints; a selected profile is not composed with the legacy
`sandbox_mode` fallback. In v0.138.0 an explicit `thread/start` or
`thread/resume` permissions ID activates that profile over persisted legacy
fallback settings. The adapter does not send the incompatible request-level
`sandbox` field. Instead, it pins its supported profile and empty legacy
writable roots with higher-precedence per-process session flags, while
retaining managed requirements. The narrow implementation and test evidence
below do not change the Beta status or establish provider-wide acceptance. Even
`thread/start` without a turn loads system, project and managed configuration,
instructions, and persistence; the native probe used an isolated temporary
home, project, instruction file, and state directory, but did not change or
make claims about system-managed policy.

#### Implemented exact-version control and isolated evidence (2026-12-23)

An isolated follow-up exercised the production adapter against the official
macOS arm64 0.138.0 executable with network access denied. Both read and edit
threads started and passed the adapter's profile checks with synthetic paths
containing spaces, quotes, backslashes, controls, and Unicode. A literal DEL
in a path caused the original JSON-based TOML serialization to fail; it is now
escaped as `\u007f`. Invalid Unicode strings are rejected rather than serialized
as invalid TOML. The earlier report that whitespace was required was traced to
a separate standalone probe missing the outer closing brace; the balanced
unspaced production override also worked for ordinary paths.

`tests/codex-native-profile.test.ts` is an opt-in native regression: set
`HAPPYMACHINES_TEST_CODEX_PATH` to an independently verified, trusted 0.138.0
binary and run it with synthetic HOME and TMPDIR in a network-restricted
environment. Default tests do not depend on a locally installed executable.
The native test checks startup and profile verification, not model turns or
final command enforcement. Existing managed-policy, configuration race, and
platform limitations below still apply.

The adapter accepts only the exact `--version` output `codex-cli 0.138.0`;
there is no minimum-version assumption and no legacy sandbox fallback. It
defines a read profile extending `:read-only` (with write access only to
Codex's per-session scratch directory) and an edit profile extending
`:workspace`. Both explicitly deny the canonical provider credential
directory and app Codex runtime home; edit sessions additionally grant write
access only to the validated Git common directory returned by
`repositorySandboxWritableRoots`. Scratch is outside the runtime home, passed
as `TMPDIR`, and removed at disconnect. On each launch the adapter sets
`default_permissions` to the chosen profile, requests that ID explicitly
through `thread/start` or `thread/resume`, enables `experimentalApi`, and
checks the returned selected-profile ID and base, plus the app-server
`sandbox` compatibility projection, on start and every resume/restart. That
projection must report exactly the expected explicit writable roots, disabled
network access, and the expected temp exclusions. It is an effective-policy
fact, not an attestation of the final operating-system rules. Before and after
each thread operation, `config/read` must return the effective config and all
loaded layers. The adapter verifies its profile definition and session-flag
overrides, requires `sandbox_workspace_write.writable_roots = []`, and rejects
relevant legacy-managed configuration that could outrank those flags. Lower
precedence user/project legacy settings may remain in their source layers;
they are overridden by the pinned session flags and are not, by themselves,
rejected. Missing, conflicting, or unreadable configuration facts close the
app-server. These checks do not assume that profile identity alone proves
effective filesystem rules.
The child receives an allowlisted environment with `HOME` and `CODEX_HOME`
set to the app runtime home, not ambient `HOME`; the command profile denies
access to that runtime home. A returned profile ID is selection/provenance
evidence, not proof of final compiled rules. The exact v0.138.0
[`config/read` protocol](https://github.com/openai/codex/blob/rust-v0.138.0/codex-rs/app-server-protocol/src/protocol/v2/config.rs)
supports `includeLayers` and `cwd`, and returns both effective `config` and
per-source `layers`.

The official OpenAI GitHub release asset
`codex-aarch64-apple-darwin.tar.gz` for `rust-v0.138.0` was downloaded only
to a private temporary directory on macOS arm64. Its SHA-256
`cc39c15cf2f8ba6d64e4389a600200c554deaa74f39eba49e4dbcb2f753f4a45`
matched the digest published by the official GitHub release API. The release
tag is reported as unsigned in the source review above; the digest match
checks the downloaded artifact against the publisher's listed digest, not a
cryptographic signature.

With synthetic `HOME`, `CODEX_HOME`, workspace, scratch directory, credential
canary, and an allowlisted environment (no account credential or logged-in
runtime), the binary reported `codex-cli 0.138.0`. Isolated native
`codex sandbox` probes exercised read and write attempts against synthetic
workspace, per-process `TMPDIR`, a sibling outside `TMPDIR`, `/private/tmp`,
an external worktree path, the credential canary, and a Codex-home canary.
The same matched matrix ran with clean config, persisted
`sandbox_mode = "workspace-write"` plus extra writable roots, and that
persisted config with the empty-root session override. Tested write outcomes
were the same in all three configurations:

| Profile | Workspace | `TMPDIR` | Sibling outside `TMPDIR` | `/private/tmp` | External path | Credential and Codex-home canaries |
| --- | --- | --- | --- | --- | --- | --- |
| Edit (`:workspace`) | Allow | Allow | Deny | Allow | Deny | Deny |
| Read (`:read-only` + `:tmpdir`) | Deny | Allow | Deny | Deny | Deny | Deny |

These are only the paths tested. In particular, `:workspace` allows the
process temporary directory and broad `/private/tmp` writes. Both profiles
allowed reads of the tested workspace, temporary, `/private/tmp`, and external
canaries; the read profile is read-only for writes, not a general read
restriction. Both profiles denied reads and writes to the synthetic canonical
credential directory and Codex runtime-home canaries. The earlier apparent
legacy-root bypass was confounded by temporary-path allowances: a matched clean
profile allowed the same temporary target. The matched matrix does not show
legacy roots widening the named profile.

An exact-binary app-server probe using synthetic HOME/CODEX_HOME, config,
workspace, scratch and credentials started no-turn threads with clean and
persisted legacy config. The response reported the requested profile ID/base;
its `sandbox` projection reported no explicit roots for Edit (without a Git
root) and only the synthetic scratch path for Read, with networking disabled.
The lower-precedence persisted legacy root remained visible in config layers
but did not appear in the projection. No model request, account credential, or
provider network call was used. This confirms the observed config and
compatibility projection and separately exercised the native command sandbox;
it does not join that projection atomically to the app-server's later command
execution.

These are narrow macOS arm64 results. They do **not** establish final compiled
app-server command enforcement for a model turn, direct native tools, MCP,
subprocesses, network, managed-policy outcomes, another OS/architecture, or
live account behavior. The pre/post `config/read` requests and each
`thread/start`/`thread/resume` independently load configuration, so those
observations are not an atomic snapshot. Session flags outrank project/user
settings in the reviewed v0.138.0 source; relevant legacy-managed layers are
rejected when observed, but a transient higher-precedence managed-policy
change is not atomically bound to thread creation. The source review shows
managed filesystem constraints apply after profile selection; their outcome
on this host was not independently measured. The adapter permits macOS and
Linux arm64/x64; only macOS arm64 was exercised, and Windows/other targets fail
closed. Focused mock coverage is `npm test -- tests/codex-runtime.test.ts`.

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

Anthropic's [legal and compliance
guidance](https://code.claude.com/docs/en/legal-and-compliance) permits
running an unmodified Claude Code binary under its stated conditions. The
[authentication guide](https://code.claude.com/docs/en/authentication) also
warns that separate configuration directories do not isolate a keyless Console
profile and that logging in can sign out the machine's existing account. The
[sandbox reference](https://code.claude.com/docs/en/sandbox-reference) says
the Bash sandbox does not cover macOS Keychain access or native `Read` tools;
Claude Code releases before 2.1.341 lack the newer default credential-hiding
behavior. These qualifications do not establish a broader prohibition or
approve this product's use of a consumer subscription.

The prior setup-token form and token-bearing Claude connection were removed.
HappyMachines now models exactly one machine CLI identity without an
app-managed auth credential. The server resolves the unmodified user-owned
`claude` executable from `PATH`; the Agent SDK launches it through
`pathToClaudeCodeExecutable` and `spawnClaudeCodeProcess` while retaining the
SDK `query`, existing MCP tools, command-sandbox configuration, and
`canUseTool` permission callback. On macOS, the connect action opens
`claude auth login` in provider-owned Terminal. Other platforms get an
actionable manual command and can refresh status; the app does not force an
authentication method or capture terminal output, codes, tokens, or CLI
credentials. Signing in may replace the machine's existing CLI login.

Status runs `claude auth status`, parses only its `loggedIn` boolean, and
combines that with a non-secret local enabled flag. It does not expose a
verified account identity, subscription entitlement, model catalog, or proof
that a model turn will work. New profiles use only the `default` model alias;
provider/runtime errors remain visible. Disconnect stops matching HappyMachines
sessions and disables local use but does not sign out or remotely revoke Claude
Code. Legacy app-owned Claude token records are removed during migration.
Separate `CLAUDE_CONFIG_DIR` values do not isolate a keyless Console profile.
This intentionally relies on the ordinary same-user local harness trust model,
not stronger account isolation. Production release remains gated pending
explicit provider clarification or applicable prior approval for the
third-party Claude.ai login/rate-limit route.

The synthetic integration tests inject a fake CLI and query factory. They do
not invoke Claude, prove entitlement or inference availability, exercise
native credential stores, or establish platform sandbox enforcement. In
particular, the CLI installed by an operator is not version-pinned; command
sandbox configuration must not be presented as coverage for Keychain, native
file tools, local MCP servers, or same-user processes.

## Storage, consent, and account boundaries

`server/connections.ts` atomically writes app-managed credentials with
owner-only directory/file modes on Unix. It is **plaintext JSON, not
encrypted**, and permissions do not protect against the same OS user,
privileged processes, backups, or every filesystem/platform. The
`automatic-local-v1` policy permits sign-in and refresh without a separate
storage-consent step. Existing records are retained without inferring
historical consent. The Claude native CLI identity is not stored in this file;
an existing `claudeCredentials` field is preserved as opaque data, but is not
loaded, used, redacted, or treated as a native identity. This does not sign out
the CLI. ChatGPT and Copilot credentials continue to use their existing
app-managed flows.
Loading a valid existing connection file hardens its permissions without
rewriting its contents or inferring consent. Prior consent metadata is
preserved when updating an existing account; it does not authorize provider
usage or tools.
Explicit credential changes are serialized and staged: a failure before the
atomic rename leaves the prior in-memory and on-disk records intact. If the
rename succeeds but the directory sync fails, the new record is visible in
memory and on disk, but the operation reports that durability is unconfirmed.
This transaction handling does not provide encryption.
ChatGPT access and refresh tokens are held server-side; an authorization URL
can include a retained ID-token hint and must not be logged. Neither provider's
credentials belong in room state, logs, or transcript. An OS-backed credential
store is not an implemented guarantee. Recovery and backups need equally clear
protection and deletion semantics.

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
the CLI's reported logged-in boolean and local enabled flag. None establishes
subscription entitlement or a successful authorized turn.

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

For the Claude worker adapter, the pinned Agent SDK 0.3.295 receives the
canonical private credential directory in command sandbox `denyRead` and
`denyWrite` settings for create, resume and directory relaunch, including
scratch sessions. Configuration tests use synthetic files and real temporary
Git worktrees; they do not execute the vendor sandbox. The separately callable
`@anthropic-ai/sandbox-runtime` package is not installed with this SDK, whose
platform CLI is bundled, so an offline vendor enforcement probe was not
available here. The bundled Claude Code 2.1.295 `--help` lists no standalone
sandbox execution/test subcommand; `doctor` checks installation health, not
configured-path enforcement. We did not run a provider session to obtain a
tool call. No authenticated Claude turn was attempted. The SDK describes
`allowRead` as taking precedence over `denyRead`; `settingSources: []` excludes
user/project/local settings but not managed policy, so effective policy and
platform behavior require separate verification. Overlapping working directories
or writable roots are rejected rather than relying on precedence. Launches use
canonical cwd paths; directory changes resolve aliases, and each send rechecks
the current path and settings. Existing initial workspace identity checks remain
in place. This does not
protect direct native tools, MCP servers, host processes, other providers,
older credential copies or a malicious same-user process; the SDK runtime itself
still receives its token.

The historical **39** prerequisite was an explicit provider/account state model including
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
prerequisite. ChatGPT uses the existing sign-in flow. Copilot device sign-in
still requires operator OAuth App configuration and has not been live-validated.
Claude uses provider-owned CLI authentication and exactly one machine identity;
the app does not handle CLI credentials, infer entitlement, or sign out the
provider CLI on disconnect. This supported technical route does not resolve
Anthropic's third-party Claude.ai login/rate-limit approval or this product's
terms status. Local connection state is not provider authorization or tool
approval.

The locally testable **40** continuity path now validates ChatGPT model profiles
against the selected account's current catalog at the server write boundary;
catalog reads require the plan-usage scope, and profile creation is serialized
against account refresh/disconnect changes. Claude Code model profiles likewise
require an active native CLI identity and select the `default` alias without
claiming a model catalog or entitlement. Catalog presence is not an inference
authorization result or a successful turn. The default profile changes only
through its explicit setting, while each assignment stores an immutable profile
snapshot; an explicit assignment switch creates a new session and retains the
prior assignment's messages and profile. Existing scripted adapter and room
tests cover create/resume/send, tool/permission translation, and lifecycle
continuity without live credentials.

This closes the feasible local routing-continuity gap, not provider validation
or a live-provider parity claim. This does not reopen the completed historical
39–41 milestones; their bounded synthetic evidence is distinct from later live
acceptance. Remaining external limits are the unbundled Codex executable and
the unverified app-server model-turn/tool boundaries, Anthropic's unresolved
third-party subscription approval and supported route, and Copilot's
unvalidated account authentication lifecycle. A separate live-provider acceptance requires
operator OAuth App configuration, live Copilot acceptance, and enforceable
isolation/limits; this does not reopen the completed synthetic handoff.
Milestone 36's live beta remains blocked as described in
[beta readiness](beta-readiness.md).

Existing `tests/connections.test.ts` uses fake tokens, mocked fetch/identity
verification, and temporary files to exercise selected local behavior;
`tests/codex-runtime.test.ts` and `tests/claude-runtime.test.ts` exercise
scripted adapter behavior. Those are not provider authentication or a
live-provider journey. No separate documentation test was run.
