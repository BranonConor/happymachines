# HappyMachines

<img src="public/favicon.svg" alt="HappyMachines pixel mark" width="64" height="64">

**A little 3D office for your local AI helpers.** Give each agent a desk, a
conversation, and a job; you stay in charge of what it can read or change.
HappyMachines runs provider-native agent sessions in your machine, in the original
[AgentCorp](https://github.com/BranonConor/agentcorp) office. It does not connect
to agents already running in provider apps or CLIs.

### Take a look around

| In the office | What you can do |
| --- | --- |
| **Desks & chats** | Hire up to 16 agents, chat with them at their desks, and move or swap seats in the office. Conversations stay with each agent. |
| **Projects & assignments** | Give an agent Read or Edit access to a verified GitHub repo. Edit lets HappyMachines manage the code branch and routine work steps behind the scenes. |
| **Meetings & reviews** | Hand selected agents an agenda and excerpts, approving each turn yourself. Record decisions and follow-ups. |
| **A little progress** | Confirm outcomes or verified merged PRs to earn career XP and office credits; spend credits on decor. |
| **Your choice of engine** | Use Copilot, ChatGPT plan through Codex app-server, Claude Code, or configure an API/local model profile. Optional Brave-powered web search is opt-in. |

## Get the doors open

You'll need **Git, npm, Node.js 22.23.1, and a WebGL-capable browser**. The
project pins Node.js 22.23.1 and npm 10.9.8. With nvm, run
`nvm install && nvm use`. Build and run commands select the pinned Node even if
another version is first on your PATH, and pass it to helper processes. They can
find pinned installations managed by nvm, asdf, mise, Volta, fnm, or nodenv.
Dependency installs reject a mismatched Node version. Run
`npm run node:check` to see which Node the project commands use.
For the default Copilot profile, install and sign in to
[Copilot CLI](https://github.com/github/copilot-sdk/blob/main/docs/getting-started.md)
(`copilot login` if needed). ChatGPT plan use requires the Codex CLI; Claude Code
use requires a token from `claude setup-token`. BYOM model profiles do not require
a Copilot subscription. Provider setup and assignment selection are in the app's
Overview settings.

```sh
git clone https://github.com/BranonConor/happymachines.git
cd happymachines
npm install
npm run dev
```

Open the printed URL (normally **http://127.0.0.1:4174**) on the **same machine**.
The app creates a dedicated default workspace and state under `.local/`. To use
separate ones, pass `--workspace ./sandbox` and `--state .local/other-state.json`.
Both `.local/` and `./sandbox` are gitignored. [Setup and model profiles](docs/getting-started.md)
covers alternate paths, ports, and credentials.

## Your first five minutes

1. Click **+ Add agent** in the header, name your new hire, and choose **Save & start chat**.
2. Ask a small question. Each agent has its own chat and SDK session.
3. To work with code, add a verified GitHub repository in that agent's settings and choose **Read access** or **Edit access**.
   Edit lets the agent read and change code on a managed branch; you can review the result in its computer view.
4. Click a desk label in the scene to move or swap an agent. Click its computer to open that agent's chat and code view.
5. Try **Manage agents → Meetings** for a turn-by-turn handoff, or
   **Overview → Open Store** after you've confirmed earned rewards.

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
- [Office & project workflows](docs/office-guide.md) — agents, grants, worktrees, meetings, rewards, and limits.
- [Safety, state & recovery](docs/safety-and-data.md) — permissions, privacy, backups, and the real boundaries.
- [Technical reference](docs/technical-reference.md) — exact behavior, limits, and implementation notes.
- [License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.txt)

The room and procedural art are adapted with the owner's permission from
[BranonConor/agentcorp](https://github.com/BranonConor/agentcorp) at
`724d9031530c81618bf32007fbaa17ac412af7a2`. The original extension is a
separate project, not installed here. The MIT license covers the owner's code
and art; third-party dependencies retain their own licenses. See the
[provenance and public-release caveat](docs/technical-reference.md#original-scene-provenance)
before redistributing.
