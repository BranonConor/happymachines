# Provider and agent runtime architecture

**Authentication qualification:** The implementation described here is not
proof of live provider access. Anthropic's published Agent SDK terms and
authentication guidance leave this product's third-party Claude.ai login route
unresolved; production release remains gated pending explicit provider
clarification or applicable approval. See the [authentication and contract
findings](provider-auth-contract-findings.md).

## Current state

HappyMachines has an application-owned runtime contract for room events, permissions,
and session lifecycle. The Copilot SDK remains the adapter for Copilot and API-key /
local model profiles. ChatGPT plan profiles use the documented Codex app-server
configuration with Responses, and Claude Code profiles use Anthropic's Agent SDK.
These engines are selected as immutable profiles and stored on assignments so resume
does not silently change providers. Each supported coding runtime receives the same
bounded HappyMachines repository research and access-request tools, plus configured
web search when available. Provider-native tools and sandbox controls still differ,
so a shared app tool set does not imply identical permissions or behavior.
When a session changes repository, the adapter receives the newly validated grant
and refreshes that provider's sandbox policy before switching its working directory.
Revoking a grant replaces the old repository policy instead of carrying its paths
into the next assignment.
Copilot's options update can return `success: false` without rejecting the RPC; the
adapter treats that as a failed permission change and does not switch directories.
Room-level rollback restores the prior grant and working directory. If that also
fails, HappyMachines disconnects the uncertain session, closes any active task as
interrupted, and requires a reconnect under the saved grant before more work can run.

### Room display-output boundary

`ConnectionStore` privately owns `CredentialOutputRedactor`; its output facade
provides string redaction and delta-only completion, not a credential
enumerator. Initialization registers every stored account's token fields.
ChatGPT and Copilot initial/refresh response hooks register candidate fields
before identity verification, cancellation/error paths or rotation caches;
direct saves also register before persistence/consent guards. Removal and
rotation never evict a literal during that process. The registry is not saved
with room data, and a new process does not know retired historical values.

`main.ts` injects this facade into `RoomController` and uses it for the main
request-error response/log. The room combines stored literals with the existing
environment-secret matcher before formatting or truncating provider display
fields. It retains IDs, discriminants, numeric/status values and permission
semantics, rather than recursively rewriting entire events or user-authored
state. Tool input summaries redact the selected argument strings before
deriving filenames or command labels. Tool output remains typed metadata only.
Tool-free suggested plans and advisory reviews use the same textual boundary.

Raw assistant deltas stay in a private per-agent buffer, never a room message,
SSE payload or storage checkpoint. Public pending placeholders and tool/status
updates remain live. A complete message replaces its buffered draft; successful
delta-only idle completion redacts the whole buffer and masks any ambiguous
trailing stored/environment credential prefix. Error/stop/disconnect/session
replacement/shutdown replace unfinished text with a visible withheld notice.
This intentionally removes unfinished-text recovery and token-level assistant
streaming until a more incremental protected boundary is accepted.

Buffers are limited to 1 Mi UTF-16 code units per agent and `MAX_AGENTS` buffers;
overflow fails the turn and requests abort. Registration is atomic, with a
4,096-literal / 64 Ki-code-unit-per-literal / 4 Mi-code-unit-total limit and
no silent eviction. Capacity failure latches protection unavailable, rejects
new candidates and fails further protected output until restart. The matcher
uses explicitly metered prefix-table literal searches, a bounded candidate heap
and longest-first ties, not credential-sized regexes or unmetered `indexOf`.
Completion-prefix matching shares each literal's prefix table. Per-call scan
work is capped at 1 Mi units, reserving three times source length and marker
growth for copying, plus table allocation, comparisons/fallbacks and heap work
(including rejected overlaps). Candidate registration has a separate 16 Mi-unit
pre-hash budget that still accepts the combined memory
limits. Work exhaustion latches the same fixed unavailable failure: no raw
fallback or partial success. Event ingress fails the affected task before
publishing, blocks its objective, and performs protected terminal cleanup once;
abort-induced idle/error callbacks cannot re-abort, complete or reconnect it.
Matching is still synchronous, not a hard real-time deadline or worker boundary.
See [the precise covered fields, work bounds and exclusions](safety-and-data.md#bounded-application-output-credential-redaction).
This does not establish OS/runtime isolation, universal HTTP/log sanitation,
historical cleanup or network containment.

## Recommended shape

Keep credentials, model access, and agent runtimes as distinct layers:

1. **Provider connection**: vendor-specific sign-in or API-key setup, refresh, revocation, and secure credential storage. A connection represents an account, not a model.
2. **Model catalog/profile**: models exposed by that connection, capability metadata, and a selected model. Keep existing API-key and local-model profiles.
3. **Agent runtime**: an engine that owns the tool loop and session. Give it a stable application interface for create/resume/send/abort, normalized events, tool execution, and permission decisions.
4. **Runtime profile**: selects an engine and its model/connection. Persist this choice on an assignment so resuming a task uses its original engine.

The user experience can offer one provider picker while invoking the provider's own authentication flow. There is no shared OAuth protocol that signs a user into both OpenAI and Anthropic. MCP is a useful common interface for tools; it does not standardize model authentication or agent session semantics. ACP can be evaluated as an agent-client boundary where supported, but it is not a universal inference API.

### Connection and engine picker

Present a single **Connect an agent provider** action with options such as **ChatGPT / Codex**, **Claude Code**, **GitHub Copilot**, **API key or gateway**, and **Local model**. Keep the interaction consistent: identify what will be used, launch the provider's supported sign-in or key entry, show the connected account and subscription/API billing mode, then select an available engine/model for new assignments. The provider-specific OAuth screens and scopes stay vendor-owned; HappyMachines standardizes the surrounding setup, status, disconnect, and assignment-selection experience.

Do not collapse these options into one misleading model list. A subscription-backed coding engine (Codex or Claude Code) is a runtime choice; an API key is a model connection used by a HappyMachines-managed runtime. The picker should make that distinction clear in everyday language.

## ChatGPT plan access

OpenAI now documents Sign in with ChatGPT for eligible open-source/local apps. The supported implementation needs an OAuth authorization-code flow with PKCE and state, token refresh, ID-token validation, and account credentials kept server-side. The subscription token must not be presented as an API key or exposed through room state, logs, or the browser.

The account panel shows the verified profile label when available and lets users
continue with a saved registration. That reuses its issued client ID and identity
hints; adding another account is a separate action. Keep registrations distinct
even when their email labels match, since one person may have multiple account or
workspace registrations.

The current ChatGPT plan runtime uses the documented Codex app-server configuration:
the account token is supplied as `ACCESS_TOKEN`, the model provider uses Responses,
and the CLI owns the local coding loop. When a new Codex thread starts, HappyMachines
registers repository research, repository access requests, and configured web search
as app-server dynamic tools. Those calls return to the active HappyMachines session
and use its current repository grant callbacks. Research also verifies the grant is
unchanged after reading. App-server thread resume does not accept a new dynamic-tool
catalog, so an older saved thread keeps the tools it had when it was created; starting
a new agent session registers the current catalog. HappyMachines
adapts app-server notifications, dynamic tool calls, and approval requests into its session
and permission contract. Read assignments start in Codex's `read-only` sandbox.
Edit assignments start in `workspace-write` for the assigned task worktree. Because
Git worktrees keep branch metadata in the approved repository's shared Git directory,
HappyMachines adds that exact, validated directory as an extra writable root for Edit
sessions only. Switching repositories updates or clears that root before the session
resumes. Codex requests that need access beyond the configured sandbox still go through
the app's permission decision; Edit does not grant unrestricted access to the computer.
Codex app-server state is kept in a private `.local/codex` home by default, separate
from the user's regular Codex profile; set `HAPPYMACHINES_CODEX_HOME` to override it.
The Codex CLI must be installed and available as `codex`, or configured with
`HAPPYMACHINES_CODEX_PATH`. ChatGPT catalog choices are fetched for the selected
account. The interface uses ChatGPT plan consent; identity-only grants cannot run
this engine. Codex's command environment policy is explicitly configured to keep
token-named variables such as `ACCESS_TOKEN` out of shell tool subprocesses.

Team plan suggestions use a separate disposable Codex home and empty temporary
workspace. The prompt contains only the bounded meeting context; the planner has
no registered HappyMachines tools, starts in a read-only sandbox, and rejects
permission requests. This path is used even if a participant already has a saved
Codex conversation, so planning never resumes or adds messages to a worker's live
thread and never needs that worker's repository access.

## Claude Code / Agent SDK

Claude Code uses exactly one native CLI identity: the identity already signed
in to the `claude` executable found on the HappyMachines server's `PATH`.
HappyMachines checks `claude auth status` and retains only its `loggedIn`
boolean plus a non-secret local enabled flag. It does not read, forward, capture,
or store CLI codes, tokens, or credential files. The status signal is not an
account identity, entitlement, model-catalog, or successful-inference check.
New profiles select Claude Code's `default` model alias; provider/runtime
failures remain visible instead of implying a particular model is available.

On macOS, Connect opens the provider-owned `claude auth login` flow in Terminal
without intercepting its output; users may choose among the methods Claude
offers. Other platforms receive the exact manual command and a status-refresh
action because automatic terminal launch is unsupported there. This uses the
machine's existing CLI identity, not a separate HappyMachines account or
isolated account. Signing in can replace the machine's current Claude Code login.
Disconnect stops HappyMachines' Claude sessions and disables its local use of
that identity; it does not sign out, revoke, or alter the provider's CLI login.
The ordinary same-user local harness trust model applies. In particular,
`CLAUDE_CONFIG_DIR` or separate configuration directories do not isolate a
keyless Console profile and are not represented as account isolation.

The Agent SDK still owns the query and native agent loop. HappyMachines points
the SDK at the unmodified user-owned executable using
`pathToClaudeCodeExecutable` and `spawnClaudeCodeProcess`, while retaining the
existing MCP tools, command-sandbox configuration, and `canUseTool` permission
callback. The callback continues to apply repository grants and deny
unsupported or out-of-scope requests; the app's sandbox and lifecycle behavior
remain in force. These are distinct layers: the Claude Bash/command sandbox
does not cover macOS Keychain access or native `Read` tools, and it does not
confine arbitrary local stdio MCP servers. Claude Code versions before 2.1.341
also lack the newer default credential-hiding behavior. Do not treat command
denies as credential isolation or claim protection from the host, native tools,
MCP processes, or same-user processes.

Anthropic's [legal and compliance
guidance](https://code.claude.com/docs/en/legal-and-compliance) permits running
an unmodified Claude Code binary under its stated conditions. Separately, the
[Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview) says
third-party Claude.ai login or rate-limit use through the SDK requires prior
approval unless already approved. These statements do not establish blanket
prohibition or approval for this product. Keep production release gated pending
explicit provider clarification; do not imply a settled entitlement or terms
interpretation. See [Claude authentication](https://code.claude.com/docs/en/authentication)
and the dated [findings](provider-auth-contract-findings.md).

### Historical synthetic Claude tool-boundary canary

The historical macOS `npm run test:claude-canary` is an opt-in, real-adapter regression
with a disposable Git repository, worktree, synthetic credential files and a
scripted Messages server bound to loopback. The launcher clears the environment,
uses temporary homes and an outer Seatbelt profile denying non-loopback outbound
network; it refuses to run without macOS `sandbox-exec`. The SDK receives only
a synthetic API key and a loopback endpoint. Do not run the fixture directly:
its launcher supplies the isolation. It does not use a provider login, real
credentials, production, or preview. The fixture cleans up its temporary data.
It executes the SDK's bundled Claude runtime and tests a prior token-based
adapter; it is not evidence for the current native-executable handoff or an
instruction to run Claude during this integration's synthetic verification.

The original corrected run on source `187080c7b6018fd1e771f1746f5ab9adbaff2505`
used Node 22.23.1, Agent SDK 0.3.295 and bundled Claude runtime 2.1.295.
It used the real `ClaudeCodeSession`, `RoomController.permission` and
HappyMachines in-process MCP handlers with a test-constructed active Edit grant,
not full application or room startup. The `queryFactory` substitutes the
synthetic transport and injects a tool-free initialization message. An earlier
unprimed synthetic stream timed out before a model turn; that does not establish
whether normal production startup succeeds or fails. The maintained canary
retains the primer and tests the same boundary, not full startup.

The run completed 15 scenarios: worktree Read, Edit, Write and Grep and a
tracked README MCP read succeeded. The room callback rejected direct and
symlink-alias credential Read/Write, credential Grep and symlink-alias Glob;
the credential file remained unchanged. Credential Edit instead failed at the
native read-before-edit precondition, before the callback. In-worktree Read and
Grep ran without the callback, so it is incorrect to claim every native tool is
mediated by it. The app MCP rejected traversal, an untracked path below a symlink alias,
and access after grant revocation. The alias rejection was an exact-tracked-file
check, not proof of subsequent symlink canonicalization.

A separate vendor-only experiment explicitly approved native tools and a local
stdio MCP server: their synthetic credential Read/Write operations succeeded
despite the configured filesystem denies, while workspace controls succeeded.
This illustrates that the [Claude command sandbox](https://code.claude.com/docs/en/sandboxing)
is not the enforcement layer for those routes; it does **not** show that
HappyMachines approves them. Neither experiment establishes authenticated or
live-provider behavior, other MCP servers, hooks, extensions, atomic symlink-race
safety, all native tools, or universal process containment. Repeat separately
for other OS/runtime versions and treat the fixture as bounded evidence only.

## Provider-native contractors

The team surfaces show provider-reported contractor observations from the owning
agent's durable task trace, not office teammates or separately granted agents.
Copilot SDK subagent start, completion and failure notifications, Claude SDK
task start, progress and terminal notifications, and Codex collab agent state
reports feed the existing shared tool trace. Claude's reported tool name can
appear as progress; provider prompts, status messages and private narration are
not displayed as contractor progress. Codex requires matching parent thread,
sender thread, turn and an observed call start; late and duplicate call events
cannot supersede newer call observations. A spawn acknowledgement or pending
initialization alone is not evidence that a worker is running. Missing or
unrecognized observations are omitted; a previously running worker reported
as not found and an unfinished trace after its parent turn ends are
unconfirmed, not successful. Other lifecycle
and progress states are not inferred. The adapters and recovery behavior are
covered by synthetic tests, not authenticated live-provider verification.

## Migration sequence

1. **Implemented foundation:** application-owned runtime events and permission decisions; Copilot translation at the adapter boundary.
2. **Implemented local connections:** atomic owner-only plaintext credential file for app-managed credentials; ChatGPT OAuth refresh and attempted remote revoke; Claude's single native CLI identity uses no app-owned credential record. This is not encrypted storage or evidence of provider approval.
3. **Implemented first runtimes:** ChatGPT plan through Codex app-server and Claude through Agent SDK. Copilot, Claude, and new Codex threads expose the same bounded repository research, access-request, and configured web-search tools. Existing Codex threads retain the tools registered when they were created. Continue aligning usage and runtime-specific sandbox semantics across providers.
4. Keep API keys, Azure, Ollama, and compatible endpoints as explicit model profiles. Consider OpenRouter-style gateways as one option, not the abstraction for subscription sign-in.

## Compatibility and security invariants

- Provider account tokens never enter serialized `Room` data or client-facing events.
- Authentication, repository access, and local tool permissions remain separate decisions.
- A runtime adapter cannot grant itself filesystem or repository permissions; all tool requests pass through HappyMachines' approval policy.
- Runtime/session identity is persisted with assignments so resumes do not switch engines accidentally.
- Unsupported provider features are surfaced as capabilities; they are not silently approximated.
- Provider-native tool availability and sandbox behavior are not yet feature-identical; do not claim that a permission setting means the same thing in every engine.

## References

- [OpenAI Sign in with ChatGPT for open-source apps](https://developers.openai.com/siwc/token-sharing-open-source)
- [OpenAI registration and sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [OpenAI inference requirements](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [OpenAI preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
- [OpenAI Codex app-server integration](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server)
- [Claude Code authentication](https://code.claude.com/docs/en/authentication)
- [Claude Agent SDK with a Claude plan](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)
- [Agent Client Protocol](https://agentclientprotocol.com/)
- [OpenCode provider model](https://opencode.ai/docs/providers/)
