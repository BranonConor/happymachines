# Getting started

[Home](../README.md) · [Office guide](office-guide.md) · [Safety & recovery](safety-and-data.md)

## Prerequisites

Install Git, npm, Node.js **22.23.1**, and use a WebGL-capable browser
on the same computer as the server. HappyMachines is local-only and binds to
`127.0.0.1`; app-managed provider credentials are stored locally, while native
Claude Code authentication remains under Claude Code's control.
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

New-office entry offers ChatGPT, GitHub Copilot, and Claude Code. ChatGPT
requires plan usage and an offered model. Running those agents also requires
the Codex CLI app-server (`codex` on `PATH`, or set
`HAPPYMACHINES_CODEX_PATH`). Copilot requires operator OAuth App configuration.
Claude Code requires its CLI on the HappyMachines server `PATH`; its entry
button opens provider-owned terminal sign-in on macOS, and on other platforms
instructs you to run `claude auth login` in your own terminal. It uses the one
native CLI identity shared with this machine, not a separate HappyMachines
account or isolated credential store. Claude.ai login may replace the machine's
existing Claude Code login. The exact model entitlement is not independently
verified; the profile uses Claude Code's configured default and surfaces runtime
failures. Anthropic's guidance on third-party Claude.ai login through the Agent
SDK remains unresolved for this product, so production release is gated pending
explicit provider clarification. None of these routes has been live-verified
in the bounded beta.

Existing offices retain their profiles and can use
[Copilot authentication recovery](#copilot-authentication-recovery) when needed.
The SDK includes its runtime; a separate `copilot` executable on `PATH` is not
required to start it. Existing offices can also configure BYOM profiles, whose
endpoints must support the model's streaming and tool calls. Claude Code
profiles use the official Agent SDK with the user's unmodified local CLI and
provider-owned authentication; HappyMachines neither reads nor stores its
credentials. Claude Code releases before 2.1.341 lack the newer default
credential-hiding behavior, and its Bash sandbox does not cover macOS Keychain
access or native `Read` tools. This relies on the ordinary same-user local
trust model and does not provide account isolation. The provider's terms for
third-party Claude.ai login through the Agent SDK remain unresolved for this
product.
For private GitHub repositories
and authenticated merged-PR verification, sign in separately with `gh auth login`.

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

When no saved room exists, choose **ChatGPT** and complete sign-in or select an
existing connected account.
The existing entry UI may still request storage confirmation until the
separately developed provider-entry update is installed.
Select an account with plan usage enabled and one of its offered models, then
select **Enter office**. You can cancel sign-in or review an unknown outcome
before trying again. A failed or empty model list can be retried.

Copilot and Claude Code can also enter a new office. Copilot requires operator
OAuth App configuration. Claude Code uses the one CLI identity shared with the
machine; on macOS, sign-in opens Claude Code's own Terminal flow. On platforms
without automatic terminal launch, run `claude auth login` yourself and use
**Refresh Claude Code status**. Signing in may replace the machine's existing
Claude Code login. The shown default model alias and signed-in status do not
prove entitlement or a successful model request. API-key and local-model
profiles are available after entry. Existing rooms, including empty rooms and
rooms created before entry enforcement, open normally and retain their default
and agents.

## Configure models after entry

After entry, open **Overview → Model provider → Add a model profile**. Add a named Copilot, OpenAI-compatible HTTPS, Anthropic
HTTPS, Azure HTTPS, or local Ollama profile, then select a default for **new
agents**. Ollama's default loopback endpoint is
`http://127.0.0.1:11434/v1` and needs no key by default. Remote endpoints
must use HTTPS, without URL credentials or query parameters.

**Provider support and credential storage:** App-managed ChatGPT and Copilot
connection tokens are stored in an **unencrypted plaintext** local file with
owner-only Unix permissions. These permissions do not protect tokens from
processes running as the same user, administrators, or backups. The automatic
local storage policy does not require a separate storage-consent step; existing
records are retained without inferring historical consent. Claude Code uses
its own provider-managed CLI identity; HappyMachines does not persist or relay
its authentication credentials. Its status is not an entitlement or inference
check, and disconnecting in HappyMachines does not sign out the CLI. Production
release remains gated pending explicit Anthropic clarification about the
third-party Claude.ai login/rate-limit route through the Agent SDK. See
[provider authentication findings](provider-auth-contract-findings.md).

For ChatGPT, connect an account in **Connected accounts**, choose an account
with plan usage enabled, then add a **ChatGPT** profile and select one of that
account's offered models. If the list fails or is empty, check the selected
account's connection and use **Retry model list**. The profile cannot be saved
until an offered model is selected; retrying the list does not sign in or
change existing assignments. Claude Code profiles instead select the native
CLI's `default` model alias; HappyMachines does not claim a fetched catalog or
account entitlement. Both profile kinds can be selected for new agents or a
new assignment on an existing persona. Copilot sign-in, API-key endpoints, and
subscription accounts are separate choices.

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

- Check the printed URL on the same machine, and check **Manage agents →
  Overview** for an **SDK needs attention** message and retry button when
  disconnected. There is no permanent Overview "Connection" section.
- For Copilot, check sign-in in the server's environment; for ChatGPT plan use,
  check `codex` availability and that OAuth granted plan usage; for Claude Code,
  check that `claude` is on the server `PATH` and run `claude auth status` in the
  same user environment. Sign in with `claude auth login` only in Claude Code's
  own terminal; HappyMachines will not relay codes or credentials. For BYOM, check endpoint reachability,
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
