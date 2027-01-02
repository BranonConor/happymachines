# Getting started

[Home](../README.md) · [Office guide](office-guide.md) · [Safety & recovery](safety-and-data.md)

## Prerequisites

Install Git, npm, Node.js **22.23.1**, and use a WebGL-capable browser
on the same computer as the server. HappyMachines is local-only and binds to
`127.0.0.1`; provider credentials are stored locally.
The repository pins Node.js **22.23.1** in `.nvmrc`, `.node-version`,
`.tool-versions`, and Volta config; Volta also pins npm **10.9.8**. If you use
nvm, run `nvm install && nvm use`. The app's npm commands select this exact
installed version even when a different Node is first on your `PATH`, and pass
it to child processes. They can find installations managed by nvm, asdf, mise,
Volta, fnm, or nodenv. If npm itself was launched with a different Node/npm,
the app commands automatically restart through the pinned toolchain. Volta
users get the same version from the project config. Dependency installation
rejects mismatched Node versions so install scripts cannot silently run under
another runtime; run `nvm install && nvm use` before `npm install`. Use
`npm run node:check` to see the selected Node and npm executables. The wrapper
cannot change the version shown by `node --version` in the parent shell; use
`nvm use` for direct shell commands outside HappyMachines' npm scripts.
If startup looks unhealthy, `npm run doctor` checks the pinned toolchain,
installed build tools, generated sprite and character catalogs, free disk space,
and the size of retained agent worktrees. To also check whether the app answers
over HTTP, run `npm run doctor -- --check-app`; add `--port 4173` when it runs on
another port. The HTTP check is opt-in because some managed shells cannot access
localhost even when the app is running. To check whether this machine can start
the restricted project-check and branch-preview runners, run
`npm run doctor -- --check-sandboxes`. That probe does not run project code or
prove that the sandbox contains every attempted escape; use the release
scenarios for that. The doctor reports issues without changing your workspace
or agent state; it never removes branches or files.

For a genuinely new office, entry supports a ChatGPT account with
plan usage enabled and an offered model, or a configured GitHub Copilot account.
Running ChatGPT agents uses the packaged Codex 0.138.0 app-server. Install
dependencies with optional platform packages enabled. `HAPPYMACHINES_CODEX_PATH`
can explicitly select another trusted executable, but the exact 0.138.0 version
gate still applies; ambient PATH and the ChatGPT desktop app are not used.
Copilot interactive sign-in requires an
operator-configured OAuth App and is not live-validated; third-party Claude
subscription use may require Anthropic approval and is not an entry option.
These routes have not been live-verified in the bounded beta.

Existing offices retain their profiles and can use
[Copilot authentication recovery](#copilot-authentication-recovery) when needed.
The SDK includes its runtime; a separate `copilot` executable on `PATH` is not
required to start it. Existing offices can also configure BYOM profiles, whose
endpoints must support the model's streaming and tool calls. The existing
Claude Code profile uses Anthropic's Agent SDK and a `claude setup-token`, but
its presence does not establish approval for third-party subscription use.
The provider-independent [GitHub capability](github-capability.md) appears in
CEO transcript messages and agent settings. On macOS, **Connect GitHub** starts
GitHub's browser/device consent after verifying app-owned Keychain storage.
It requests public/private repository permission separately from model login;
task approvals and project grants still apply. No terminal setup or gh installation
is needed for browser connection or repository creation. Other platforms currently
fail explicitly rather than storing tokens in plaintext. An existing-keyring CLI
check remains available under Connection details. Git cloning/publishing retain
their separate authentication and exact-worktree policy.
Interrupted GitHub requests offer explicit linked task recovery after connection;
they do not replay a lost tool automatically. Every repository creation requires
exact scoped approval; verified results have a separate Read/Edit adoption action.

## Run the office

```sh
git clone https://github.com/BranonConor/happymachines.git
cd happymachines
npm install
npm run dev
```

Open the printed loopback URL, normally `http://127.0.0.1:4174`. The app makes
a dedicated default workspace and state under `.local/`. To use a separate
workspace, pass `--workspace ./sandbox`; it must be a **new empty scratch
folder** or one this app previously marked. Never choose your home directory,
a current work checkout, or your Copilot home. The example `sandbox/` and the
app's `.local/` state are gitignored.

`npm run dev` builds the UI and starts the server (restart after UI edits).
`npm start` serves an already-built UI. Use `--port 4173` to change the port or
`--state .local/other-state.json` for an isolated state file. Don't run two
servers on the same state path.

To open an existing office without automatically restoring provider sessions,
start with `npm run dev -- --manual-provider-startup` (or add that flag to
`npm start --`). Saved agents show **Connection paused**; open an agent and
select **Reconnect agent** when ready. Reconnecting can send that agent's saved
queued messages and resume eligible team work. Other paused sessions remain
offline until explicitly reconnected. Saved conversations, assignments, and
default models are retained. The usual startup behavior remains automatic when
the flag is omitted. This mode is not a network sandbox: explicit account,
model, agent, and repository actions can still contact external services.

Team follow-ups run up to three ready tasks at once by default; tune that with
`--max-team-tasks 1` through `--max-team-tasks 8`. Task-attempt history keeps
the latest 500 attempts by default; use `--max-task-history 50` through
`--max-task-history 5000` to change the retention limit. Active attempts are
never removed to satisfy that limit.

## Enter a new office

When no saved room exists, **ChatGPT → Sign in** opens the provider window from
that click. There is no second HappyMachines connect screen or sign-in click.
Allow pop-ups if the browser blocks the window, then click **Sign in** again.
Successful authorization is checked against the server-owned attempt, even if
the provider window stays open. HappyMachines verifies plan eligibility and
loads the real account catalog, then enters automatically using the previous
model for that account when it is still offered, or the first current
non-retired model. You can change the default model later in Overview.

The provider selector renders no account expander, loading text or second
connect screen. **Sign in** starts provider authorization; when a saved
ChatGPT default exists it reuses that registration, not its authorization result.
The provider owns its account picker, consent and browser session, so it may
reuse a provider-side login. Saved accounts remain accessible in
**Overview → Profile and account** after entry.

Closing the ChatGPT provider window reconciles the pending attempt without
removing existing accounts. Errors and recovery actions appear only in an accessible
bottom banner; sign-in can be retried from the provider button. A catalog failure
has a banner retry without restarting authorization. After a server
restart, an unknown attempt requires account review and explicit acknowledgement
before another attempt. Unknown or unconfirmed authorization never counts as
successful entry.

GitHub Copilot uses its supported device flow in a small modal with **Copy code**
and **Open GitHub**. The app supplies its public OAuth client ID by default;
operators can override it with `HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID`. An
explicit empty or invalid override disables sign-in rather than using the
default. Configuration alone does not verify account entitlement or inference.
If copying fails, the code remains selectable for manual
copying. Escape or **Cancel sign-in** cancels the attempt. Verified authorization
automatically enters using the previous still-offered model for that account,
or the first offered model; no extra model-selection screen is required.
Claude is shown as unavailable for entry. API-key and local-model profiles are also not available
until after entry. Existing rooms, including empty rooms and rooms created
before entry enforcement, open normally and retain their default and agents.

## Sign out or disconnect an account

Open **Overview → Profile and account → Sign out of HappyMachines** to return
to login. This is a local workspace entry gate shared by tabs on that server,
not a separate user-security boundary: it does not clear the server's loopback
access cookie, revoke account tokens or log out of the provider's website.
Saved accounts, personas, conversations, assignments, repository grants and
workspaces remain intact. Idle provider sessions close, new work is gated, and
restarting the server keeps the office signed out. Stop active work/objectives
and wait for in-flight connections or office actions to finish before signing
out; refusal leaves the workspace unchanged. An uncertain save requires a
server restart to inspect the saved outcome.

**Disconnect** is separate: it removes only that account's local credentials,
stops matching sessions, and attempts remote token revocation for ChatGPT and
GitHub where supported. The UI reports unconfirmed revocation honestly; use
the provider's application-authorizations settings to revoke access remotely.
Claude setup-token revocation is manual in Claude account settings. Unrelated
accounts and all assignment/workspace history remain. Disconnect does not
claim to clear provider browser cookies; use **Sign out of HappyMachines**
when you want to return to login.

## Configure models after entry

After entry, open **Overview → Model provider → Add a model profile**. Add a named Copilot, OpenAI-compatible HTTPS, Anthropic
HTTPS, Azure HTTPS, or local Ollama profile, then select a default for **new
agents**. Ollama's default loopback endpoint is
`http://127.0.0.1:11434/v1` and needs no key by default. Remote endpoints
must use HTTPS, without URL credentials or query parameters.

**Provider support and credential storage:** The app currently stores connection
tokens in an **unencrypted plaintext** local file with owner-only Unix
permissions. These permissions do not protect tokens from processes running as
the same user, administrators, or backups. The automatic local storage policy
does not require a separate storage-consent step; existing records are retained
without inferring historical consent.
Anthropic's current SDK guidance
requires clarification or prior approval before offering third-party Claude
subscription login. See [provider authentication findings](provider-auth-contract-findings.md)
before using or offering a subscription connection. These routes have not
been live-verified in the bounded beta.

For subscription-backed engines, first connect an account in the
**Connected accounts** section. ChatGPT opens its OAuth consent
screen; choose an account with plan usage enabled, then add a **ChatGPT**
profile and select one of that account's offered models. If the list fails or
is empty, check the selected account's connection and use **Retry model list**.
The profile cannot be saved until an offered model is selected; retrying the
list does not sign in or change existing assignments. The existing settings
also expose a Claude setup-token profile, but that implementation is not proof
that the subscription route is authorized for this product. Both
profile kinds can be selected for new agents or a new assignment on an existing
persona. Copilot sign-in, API-key endpoints, and subscription accounts are
separate choices.

For other providers, set the API key securely in the **server process
environment** and enter only the **environment variable name** in the form.
Never paste a key into a profile, chat, tracked file, or shell history. Model
IDs, wire deployment/API settings, token limits, and supported capabilities
must match your provider; listing Copilot models requires server-side Copilot authentication. Profiles
are immutable. A changed default affects new agents; use **New assignment**
to choose a different profile for an existing agent. External endpoints receive
the prompt, context, and tool content.

## Copilot authentication recovery

Use **Copilot connection help** in a failed ambient Copilot conversation to
find recovery guidance. **Retry setup** / **Retry agent connection** checks
again; it does not sign in, modify credentials, or change the saved profile.
Your persona, workspace, and conversation remain saved after an auth failure.

For configured GitHub sign-in, connect an account through the one-time device
code, then select an available model. The server operator must configure the
OAuth application described in [provider authentication findings](provider-auth-contract-findings.md).
The connected account path and existing ambient Copilot profiles are separate.

For an existing ambient profile, HappyMachines runs the bundled Copilot SDK in **empty mode**, which disables
system keychain access. A normal terminal's `copilot login` may store its
credential in that keychain, so repeating it is not a reliable recovery path
for this server. HappyMachines does not accept a Copilot token in the UI.

The person running the server must configure a supported credential locally:

1. Follow [GitHub's environment authentication instructions](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli#authenticating-with-environment-variables).
   One supported option is a fine-grained personal access token with your
   **personal account** as resource owner and the **Account → Copilot Requests**
   permission. Classic PATs are not supported. Do not expand repository access
   just to resolve authentication; Copilot account entitlement and organization
   policies still apply.
2. Use the local launcher's protected secret/environment configuration to pass
   `COPILOT_GITHUB_TOKEN` to the actual HappyMachines server process. An isolated
   launcher, such as one using `env -i`, must explicitly pass the variable
   through. Exporting it in an unrelated terminal cannot update a running
   server. Never paste the value into chat, this UI, command arguments, logs,
   shell history, or project files.
3. Restart HappyMachines using the **same workspace and state paths**, then
   retry the saved agent's setup or connection. If another person owns the
   server, ask them to configure it locally; browser access does not give you
   access to their process environment. If no secure launcher configuration is
   available, authentication remains blocked rather than falling back to
   another user's credentials.

ChatGPT and Claude Code account connections are separate providers; neither
authenticates Copilot. Changing the default model profile affects new agents
only, not existing assignments. A successful auth probe or ready session is
not proof that an authorized model request has completed.

## Optional web search

The office's `search_web` tool is **off by default**. To use it, obtain a
[Brave Search API](https://api-dashboard.search.brave.com/app/documentation/web-search/get-started)
key and configure `AGENTCORP_SEARCH_PROVIDER=brave` and
`AGENTCORP_BRAVE_API_KEY` securely in the server environment, then restart.
Both names are historical compatibility settings. There is no automatic
keyless hosted search fallback. Without the configuration the tool is absent;
an unknown provider fails startup explicitly.

**Every agent-initiated query goes to Brave without a separate permission
prompt** and may cost money. Don't put secrets in queries. Results are
snippets and links, not fetched pages or guaranteed facts. The server limits
queries to 200 characters, five results, one request per two seconds, and
50 requests per run. [Details and limits](technical-reference.md#install-and-run).

## If something doesn't connect

- Check the printed URL on the same machine, and check **Overview** for an **SDK needs attention** message and retry button when
  disconnected. There is no permanent Overview "Connection" section.
- For Copilot, check sign-in in the server's environment; for ChatGPT plan use,
  check `codex` availability and that OAuth granted plan usage; for Claude Code,
  reconnect with a fresh `claude setup-token`. For BYOM, check endpoint reachability,
  credentials, streaming, and tool-call support.
- Copilot sign-in must be available to the HappyMachines server process. If it
  runs with an isolated home directory or environment, a login in your normal
  shell may not be visible there, and a login stored in a system credential store
  may not be available to the bundled runtime. Sign in through the intended
  environment, then retry the saved agent's setup. Restart HappyMachines if its
  launch environment changed; don't copy credentials into the workspace.
- For private repos, check `gh auth login` and access to that exact repo;
  public repo metadata and clone do not require `gh`.
- If the workspace is refused, choose a fresh empty directory or the exact
  previously marked workspace. For resume errors, see [recovery](safety-and-data.md#state-backups-and-recovery).
