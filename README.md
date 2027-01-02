<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/happymachines-horizontal-dark.svg">
  <img src="public/brand/happymachines-horizontal-light.svg" alt="HappyMachines" width="460">
</picture>

<p align="center">
  <img src="docs/images/hero-day.png" alt="The HappyMachines office at dusk: open studios and a garden on a floating island, with a gold star marking the CEO" width="100%">
  <img src="docs/images/hero-night.png" alt="The same island at night, with lamps and monitors lit" width="100%">
</p>

**A local workspace for an AI CEO, with an office you can explore.**
Talk to your CEO and stay in charge of what it can read or change. Native
subagents observed during its work can appear as temporary employees in the
campus. HappyMachines starts provider-native agent sessions on your machine in an office adapted from
[AgentCorp](https://github.com/BranonConor/agentcorp). It does not connect to
agents already running in provider apps or CLIs.

## Around the office

| In the office | What you can do |
| --- | --- |
| **CEO conversation** | Give the CEO an outcome and follow its work from the chat and code view. |
| **Projects & access** | Grant Read or Edit access to a verified GitHub repo. Edit lets HappyMachines manage the code branch and routine work steps behind the scenes. |
| **Observed employees** | When supported Codex collaboration events identify native workers, the campus can show them while initializing or working. Inspect an employee for observed status; the inspector cannot direct or manage the worker. |
| **Company history** | The Office overview shows recorded hires, lower bounds for observed peak workforce and confirmed departures, and existing user-verified goals and verified merged pull requests. |
| **Your choice of engine** | Existing offices can configure Copilot, ChatGPT plan through Codex app-server, Claude Code, or API/local model profiles, subject to provider approval and availability. Optional Brave-powered web search is opt-in. |

## Get the doors open

You'll need **Git, npm, Node.js 22.23.1, and a WebGL-capable browser**. The
project pins Node.js 22.23.1 and npm 10.9.8. With nvm, run
`nvm install && nvm use`. Build and run commands select the pinned Node even if
another version is first on your PATH, and pass it to helper processes. They can
find pinned installations managed by nvm, asdf, mise, Volta, fnm, or nodenv.
Dependency installs reject a mismatched Node version. Run
`npm run node:check` to see which Node the project commands use.
New offices currently require explicit entry with a ChatGPT account, plan usage,
and an offered model; running agents also requires the Codex CLI. Copilot
interactive sign-in is not validated for entry, and third-party Claude
subscription use may require approval. Returning offices keep their defaults;
see the [Copilot recovery guide](docs/getting-started.md#copilot-authentication-recovery)
for existing Copilot profiles. API/local profiles can be configured after entry.
Private repositories and authenticated merged-PR verification require separate
GitHub CLI authentication.

```sh
git clone https://github.com/BranonConor/happymachines.git
cd happymachines
npm install
npm run dev
```

Open the printed URL (normally **http://127.0.0.1:4174**) on the **same machine**.
The app creates a dedicated default workspace and state under `.local/`. To use
separate ones, pass `--workspace ./sandbox` and `--state .local/other-state.json`.
The workspace must be an empty scratch directory or one previously marked by
HappyMachines; don't use your home directory or an existing checkout.
Both `.local/` and `./sandbox` are gitignored. [Setup and model profiles](docs/getting-started.md)
covers alternate paths, ports, and credentials.

## Your first five minutes

1. A new office holds a CEO identity. Complete provider entry, then use the chat bubble in the top right. The CEO's provider session starts automatically; no message is sent and no repository access is granted automatically. If provider startup is paused, reconnect from the conversation.
2. Grant the CEO the repository access needed for the task. Native delegation does not itself grant additional access.
3. Ask the CEO for an outcome. When its runtime exposes identifiable native-worker activity, employees may appear on campus. Their visibility depends on provider events, not on manually configuring a team.
4. Inspect the work and approve or publish changes through the existing review controls. The scene and employee inspector do not control execution.

The native workforce is an in-progress integration: live provider-to-campus
behavior is not yet validated. The current projection supports Codex
collaboration observations, but not individual worker tool activity; Copilot
and Claude do not yet produce individual campus employees. A completed
assignment does not prove a worker was released. Existing coworkers and their
history remain saved, but new application-managed coworkers are not created in
CEO-seeded offices. An existing full office with no designated CEO requires a
desk to be freed or an existing agent to be designated before its pending CEO
can activate.

**Before granting access:** This is a **local, single-user, loopback-only** app,
not a remote service or an OS sandbox. Read access is for bounded repository
research. Edit access lets the agent change files in its assigned branch and
allows routine supported work steps without a separate prompt. A Git worktree
keeps changes separate from your checkout but **does not confine a shell**;
commands can still reach files and services available to your computer account.
Choose repositories and model endpoints you trust, and don't paste secrets into
chat. [Read the safety and recovery guide](docs/safety-and-data.md).

## The handbook

- [Design system](docs/design-system.md) — brand assets, color and type tokens, themes, and UI guidance.
- [Setup, sign-in & model profiles](docs/getting-started.md) — CLI vs BYOM, ports, and optional Brave search.
- [Office & project workflows](docs/office-guide.md) — grants, worktrees, limits, and retained legacy workflows.
- [Safety, state & recovery](docs/safety-and-data.md) — permissions, privacy, backups, and the real boundaries.
- [Technical reference](docs/technical-reference.md) — exact behavior, limits, and implementation notes.
- [Living Company architecture](docs/architecture/living-company.md) — native-worker observation and current limitations.
- [Bounded beta readiness](docs/beta-readiness.md) — current CI evidence, live-provider blockers, and operator checklist.
- [License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.txt)

The room and procedural art are adapted with the owner's permission from
[BranonConor/agentcorp](https://github.com/BranonConor/agentcorp) at
`724d9031530c81618bf32007fbaa17ac412af7a2`. The original extension is a
separate project, not installed here. The MIT license covers the owner's code
and art; third-party dependencies retain their own licenses. See the
[provenance and public-release caveat](docs/technical-reference.md#original-scene-provenance)
before redistributing.
