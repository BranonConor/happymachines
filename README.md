<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/happymachines-horizontal-dark.svg">
  <img src="public/brand/happymachines-horizontal-light.svg" alt="HappyMachines" width="460">
</picture>

<p align="center">
  <img src="docs/images/hero-day.png" alt="The HappyMachines office at dusk: open studios and a garden on a floating island, with a gold star marking the CEO" width="100%">
  <img src="docs/images/hero-night.png" alt="The same island at night, with lamps and monitors lit" width="100%">
</p>

**A local workspace for AI agents, with an office you can explore.**
Give each agent a desk, a conversation, and a job; you stay in charge of what
it can read or change. HappyMachines starts provider-native agent sessions on
your machine in an office adapted from
[AgentCorp](https://github.com/BranonConor/agentcorp). It does not connect to
agents already running in provider apps or CLIs.

## Around the office

| In the office | What you can do |
| --- | --- |
| **Desks & chats** | Hire up to 16 agents, chat at their desks, and move or swap seats. Conversations stay with each agent. New agents get a random unused authored character: three of the 16 styles have walking animation; the rest are standing-only. |
| **Projects & assignments** | Give an agent Read or Edit access to a verified GitHub repo. Edit lets HappyMachines manage the code branch and routine work steps behind the scenes. |
| **Manager-led teams** | Give a manager a team and an outcome. It can split the work across eligible teammates, track their progress, and bring their results back for your review. |
| **A little progress** | Confirm outcomes or verified merged PRs to earn career XP and office credits; spend credits on decor. |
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

1. Every office has a CEO. Complete provider entry if this is a new office, then use the chat bubble in the top right. The CEO's provider session starts automatically; no message is sent and no repository access is granted automatically. If provider startup is paused, reconnect from the conversation.
2. Add teammates from the navigation drawer (**Add agent**) and give each the project access it needs. Adding someone to a team does not grant repository access.
3. In **Agents → Org**, drag from an agent's lower connector to a recipient, or select the lower and upper connectors with the keyboard. Repeat to remove a connection. Active outgoing connections limit a sender's new assignments to those recipients. With no active outgoing connections, including legacy empty or archived-only teams, any otherwise eligible coworker may receive work; incoming connections do not restrict the recipient. This expands eligibility for older saved teams and may wake queued work. Archived teammate references remain saved and become connections again when restored. Connections are directed delegation, not reporting hierarchy, and do not grant repository access. The X discards drafts; the check reviews and confirms them. Teams save individually, so a failed batch may have already saved some teams; remaining drafts stay available. Drag the canvas to pan, or drag cards and use arrow keys to arrange them; positions are local to the current view and **Arrange nodes** resets them. Manage archived agents from **People**.
4. Ask the manager for an outcome. It can assign suitable follow-up work on its own. Watch **Team update** for progress, waits, and results; inspect a teammate only when you want more detail. In a CEO-run office you message only the CEO; teammate views show their work and permission requests.
5. Review the result. When the team changed code, inspect the combined changes before you choose to publish.
6. Click a desk label in the scene to move or swap an agent, or click its computer to open that agent's chat and code view.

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
- [Office & project workflows](docs/office-guide.md) — agents, grants, worktrees, rewards, and limits.
- [Safety, state & recovery](docs/safety-and-data.md) — permissions, privacy, backups, and the real boundaries.
- [Technical reference](docs/technical-reference.md) — exact behavior, limits, and implementation notes.
- [Bounded beta readiness](docs/beta-readiness.md) — current CI evidence, live-provider blockers, and operator checklist.
- [License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.txt)

The room and procedural art are adapted with the owner's permission from
[BranonConor/agentcorp](https://github.com/BranonConor/agentcorp) at
`724d9031530c81618bf32007fbaa17ac412af7a2`. The original extension is a
separate project, not installed here. The MIT license covers the owner's code
and art; third-party dependencies retain their own licenses. See the
[provenance and public-release caveat](docs/technical-reference.md#original-scene-provenance)
before redistributing.
