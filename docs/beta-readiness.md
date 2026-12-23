# Bounded beta readiness handoff

**Snapshot:** 2026-12-22

**Milestone 41 source revision:** [`dd95066`](https://github.com/BranonConor/happymachines/commit/dd95066a4f2b441aeb8c410b273bee3a32d84b12)

**Disposition:** Milestone 41 bounded provider-neutral onboarding and continuity acceptance **passes for synthetic local evidence only**. It is not a live-provider acceptance or a live-beta readiness claim. Copilot OAuth device sign-in is implemented but has no operator client ID configured. Regardless of OAuth configuration, account-backed Copilot model/runtime use is now hard-gated because the pinned runtime's token-to-tool-child boundary remains unverified. Provider policy, protocol, and isolation prerequisites also remain unresolved.

This is a point-in-time handoff, not a general release certification. Keep
automated, scripted/mock, and live-provider evidence separate. A test pass does
not establish provider authorization, operating-system isolation, or a
successful user journey.

For later provider-policy and plaintext-storage findings, see the dated
[provider authentication review](provider-auth-contract-findings.md); the
historical prerequisite table below is not evidence that a subscription route
is approved for this product.

## Approved follow-on milestones

These are pending acceptance; the storage foundation alone does not satisfy
autonomy, provider isolation, or live readiness. Milestones 39–41 remain
blocked for live acceptance until their actual prerequisites and journeys are
observed.

| Milestone | Status and acceptance criteria |
| --- | --- |
| 42 — supported controls and foundation | **Partial:** a dedicated credential-store directory has explicit, recoverable legacy migration and cooperative ownership. Claude worker create, resume and relaunch request SDK command sandbox directory read/write denies, including scratch sessions; synthetic configuration and lifecycle tests do not establish native enforcement. Unsupported or unavailable sandbox backends can prevent scratch commands from running. |
| 43 — autonomous grants | **Partial:** ordinary and objective Edit turns use the existing validated worktree operation boundary without per-call review; unsupported or out-of-grant calls are denied, including scratch shell calls without a grant. Managed approval is reported as unsupported rather than bypassed. The separately validated publishing exception supports running ordinary and objective tasks without a viewer when their task, grant, branch, remote and eligibility remain valid. Callback checks are not atomic with execution; this policy does not prove provider sandbox or network enforcement or constrain normal shell command effects. |
| 44 — cross-provider secret protections | **Partial, broader acceptance pending:** a bounded process-only literal registry protects newly accepted provider display text at the room-state/live-chat/persistence boundary, tool-free room suggestions/reviews, and main request errors. Assistant text waits for final/idle completion; unfinished text is withheld on interruption. Synthetic coverage is not native or live-provider acceptance. See the [exact scope, limits and exclusions](safety-and-data.md#bounded-application-output-credential-redaction). Claude command sandbox configuration remains an unverified isolation foundation. Cross-provider tool/native/MCP/subprocess/network isolation, historical/encoded secrets and unlisted output surfaces remain open. Trust the server and official provider runtimes as credential-bearing components. |
| 45 — Copilot account experience | **Pending:** use one operator-owned OAuth configuration and end-user device consent; verify account-bound model selection and task lifecycle, refresh, disconnect, cancellation and recovery. Account-backed runtime use stays disabled until its isolation prerequisite is met. |
| 46 — acceptance and handoff | **Pending:** record observed synthetic and separately authorized live-provider journeys, sandbox/canary and failure evidence, limits, and safe preview behavior; update the handoff without treating mocks as live or OS-isolation proof. |

## Milestone 41 bounded acceptance

The source revision is the current `main` merge commit for PR #141. At the start
of this acceptance, local `HEAD` and `origin/main` both resolved to
`dd95066a4f2b441aeb8c410b273bee3a32d84b12`; its parents are
`495e720b9b33347f9e05abae4287e2fb8bae45c2` and
`1f1188e42a64cbec25a0c6e141c6dcd4436ea0bf`. The focused command below passed
**248 tests, 0 failed** on that source revision:

```sh
npm test -- tests/provider-entry.test.ts tests/connections.test.ts tests/connection-ownership.test.ts tests/providers.test.ts tests/codex-runtime.test.ts tests/claude-runtime.test.ts tests/room.test.ts
```

These are local fixtures, temporary credential files, fake account/model
responses, and scripted runtimes. They make no real provider requests. The
matrix records the test evidence by provider and journey; absence of a test
result is not treated as a pass.

| Provider | Onboarding and account lifecycle | Returning, model, and assignment continuity | Runtime, tools, and result |
| --- | --- | --- | --- |
| ChatGPT plan / Codex | **Synthetic PASS:** `tests/provider-entry.test.ts` — `entry route rejects unsupported and stale selections before account calls`, `saved subscription profiles validate the live account binding and ChatGPT model catalog`; `tests/connections.test.ts` — `connection API actions require affirmative consent and do not claim failed saves`, `denial, wrong identity, wrong registration and failed writes retain previous credentials`, `cancelling an exchanging ChatGPT attempt prevents a late credential write`, `supersession is limited to the same browser and selected account`, `legacy credentials require explicit account consent before refresh or replacement`, `a server restart reports an unknown attempt without modifying existing records`, `an attempt that expires during token exchange cannot commit`, and `ChatGPT refresh is single-flight and disconnect revokes the rotated refresh token`. These are fake OAuth/callback and store cases, not account sign-in. | **Synthetic PASS:** `tests/room.test.ts` — `fresh rooms require explicit provider entry across restart`, `legacy empty rooms with and without the foundation marker remain returning`, `provider entry foundation preserves legacy agents, assignments and model bindings`, `the default model and assigned model provenance survive restart and assignment switch`, and `disconnecting one subscription account aborts only matching agent sessions and preserves assignment history`. These tests cover local state and mocks, not account sign-in or model use. | **Synthetic PASS:** `tests/codex-runtime.test.ts` — `Codex app-server streams turns, applies room permission decisions, and resumes on repository changes`, `Codex associates notifications with the acknowledged turn across completion, cancellation, and restart`, and `Codex app-server routes autonomous team delegation through the room tool`. A real Codex binary/protocol and signed-in turn are **unverified**. |
| Claude Code | **Synthetic PASS:** `tests/connections.test.ts` — `connection API actions require affirmative consent and do not claim failed saves`; `tests/provider-entry.test.ts` — `saved subscription profiles validate the live account binding and ChatGPT model catalog` also checks that a Claude profile requires an active local connection. This does not resolve Anthropic's third-party subscription approval or establish a supported HappyMachines sign-in route. | **Limited:** The profile requires a connected local record. Claude token expiry/refresh, remote revoke, and account identity are not managed/verified by this app; no live reconnect was run. | **Synthetic PASS:** `tests/claude-runtime.test.ts` — `Claude runtime streams replies, gates tools through room permission, and resumes in the selected directory`, `Claude runtime denies tools during a meeting without requesting user approval`, and `Claude MCP tools accept ordered manager plans longer than three tasks`. A signed-in Claude turn is **not run**. |
| GitHub Copilot | **Synthetic PASS:** `tests/copilot-auth.test.ts` covers device-flow identity verification, consent, pending/slowdown, cancellation, expiry, refresh rotation, and no-secret refresh; `tests/provider-entry.test.ts` covers account-bound catalog gates. This is not live authorization evidence. The implementation uses a GitHub **OAuth App** device grant with `read:user offline_access`, not a GitHub App's permission model. | **Synthetic PASS:** `tests/provider-entry.test.ts` and `tests/sdk-client-context.test.ts` cover account-bound profile selection and per-account SDK routing; `tests/room.test.ts` covers assignment provenance and disconnect behavior. No live account switch or refresh was accepted. | **Limited:** the pinned SDK client registers the documented session token-provider callback, but exact runtime dispatch and token isolation from shell/MCP/extension children remain **unverified**. A signed-in runtime turn is not accepted. |

| Provider-neutral journey | Synthetic evidence and result |
| --- | --- |
| Fresh, legacy-empty, and old-foundation rooms | **PASS:** `tests/room.test.ts` — `fresh rooms require explicit provider entry across restart`, `legacy empty rooms with and without the foundation marker remain returning`, and `provider entry foundation preserves legacy agents, assignments and model bindings` prove first-use entry remains explicit while existing offices remain returning. |
| Profile selection, account/model binding, and history | **PASS:** `tests/connections.test.ts` — `entry revalidates the catalog and serializes account changes with commit`; `tests/room.test.ts` — `the default model and assigned model provenance survive restart and assignment switch`, `disconnecting one subscription account aborts only matching agent sessions and preserves assignment history`. |
| Identity, team, context/memory, scheduling, and scene attribution | **PASS as persisted harness behavior, not provider parity:** `tests/room.test.ts` — `profile, curated memory, independent sequential assignment and permission isolation survive restart`, `team membership and an empty team persist through a file-backed restart`, `a manager delegates dependent work in order while enough teammates handle independent work`, `team restart keeps interrupted teammates stopped and resumes only the selected queued retry`, `v2 policy migration preserves sixteen distinct sessions, assignments, memories and remote grants`, and `real tool lifecycle events drive only the owning sprite`. |
| Common harness permissions, cancellation, tools, and objective budgets | **PASS:** `tests/room.test.ts` — `per-agent permission is one-time, rejects cross-agent decisions and denies when the browser leaves`, `STOP aborts only the active SDK turn, rejects pending permission and reports failure`, `verified research policy authorizes only selected read-only SDK tool, never shell or writes`, `objective provider-turn budget is durable across crash recovery and cannot be extended by resume`, and `objective shell actions always need explicit human permission, including within an Edit workspace`; Codex and Claude adapter-specific cases are listed above. |
| Credential-store lifetime and offline crash handling | **PASS:** all four tests in `tests/connection-ownership.test.ts`, including `one process owns a canonical credential store until exit; another store remains usable` and `startup failure releases ownership, while a crash requires explicit offline recovery`. This does not demonstrate OS-level isolation. |

**Explicitly not accepted:** real account authorization, live catalog/model calls,
paid provider requests, live refresh/disconnect/reconnect, provider session
restart, Claude subscription-route approval, Codex executable/protocol
compatibility, multi-account live switching, or enforceable
OS/provider/network/spend boundaries. Local headless UI tests were run, but no
live-provider or real-account browser journey was run. The synthetic account
supersession and assignment-switch tests are not evidence of live multi-account
model switching.

**Disposition:** the local onboarding/continuity regressions in this bounded
matrix are accepted as tested at `dd95066`; Milestone 41 live acceptance and
Milestone 36 live beta remain blocked. A live run requires an explicitly
authorized, owner-controlled disposable remote; an approved official
authorization route for each provider tested; a pinned and verified Codex
runtime where applicable; and demonstrated enforceable isolation and exercise
limits. Do not infer any of those prerequisites from this test pass.

## Historical Milestone 37 readiness evidence at 5de3274

| Area | Status | Evidence and scope |
| --- | --- | --- |
| Revision | **PASS** | Local `main`, `origin/main`, and this worktree were at `5de3274907170ea05856b553d9a1a131276dcdb0`; `git ls-remote origin refs/heads/main` returned the same SHA. |
| Merged PR | **PASS** | [PR #130](https://github.com/BranonConor/happymachines/pull/130) merged to `main` at the reviewed revision. Its normal merge commit has parents `db03e99192eb1652d185e4b0eec69e6896130168` and `9d79f7aa8df0cfd9f98d320ae6b705a8c9d567e5`. |
| Required CI / protection | **LIMITED** | The `main` branch-protection API returned “Branch not protected” (404); the repository rulesets API returned an empty list. No required check could be established from those APIs. |
| Quality workflow | **PASS on PR head, not a merge-commit run** | [Validate app and world content](https://github.com/BranonConor/happymachines/actions/runs/51061229115/job/157657772289) completed successfully on PR head `9d79f7aa8df0cfd9f98d320ae6b705a8c9d567e5` on 2026-12-22. The check-runs API returned zero runs for merge commit `5de3274`; do not describe the PR-head run as a run on that merge commit. |
| Automated focused coverage | **PASS on PR head** | That Quality job passed authored-world validation, typecheck, manager/team workflow tests, transcript/trace tests, persistent objective stop/recovery tests, live-world simulation tests, unsigned SDK/local-Git handoff tests, and production build. These are automated repository checks, not signed-in provider journeys. |
| Prior focused-test report | **Reported PASS; not rerun for this handoff** | The preceding milestone reported 56 roster/world/delegation/feed tests passing at `5de3274`. This handoff did not rerun them; the PR Quality job above is the independently observed CI evidence. |
| Disposable fixture preparation | **MOCK / reported PASS** | Milestone 35 prepared a synthetic, no-remote fixture at baseline `fc092745a7e806cf7c4234608c7f5084e3f5b478`; its single fixture test was reported passing. The scenario artifact explicitly says no app, authentication, provider status probe, or provider-backed task was run. |
| Live coding and general-work journeys | **BLOCKED / NOT RUN** | No provider authentication, consent, model request, repository task, app startup with a real provider, or restart/recovery journey was performed. The owner reported prior shared-preview provider connection failures; no fresh provider-status probe was made. The prepared fixture is not a verified GitHub repository; no authorization was given to create or upload one. |
| Runtime isolation and provider boundaries | **NOT RUN / BLOCKED** | The available home/worktree/environment-variable setup is not machine-wide isolation. No verified isolated runtime or enforceable provider, network, filesystem, time, turn, and spend limits were available for the live exercise. CI and mock checks do not prove these boundaries. |

The Quality workflow's named checks and results can be inspected in its
[job log](https://github.com/BranonConor/happymachines/actions/runs/51061229115/job/157657772289).
The repository's [check profiles](project-check-profiles.md) explain the scope
of local project checks. Neither is evidence of a live-provider beta.

## Bounded operator checklist

Do not start a live exercise until every live-run prerequisite below is met.
For routine local setup and recovery details, use
[Getting started](getting-started.md) and
[Safety, state, and recovery](safety-and-data.md).

### Setup and recovery

- [ ] Use a supported OS/runtime and pinned Node.js 22.23.1 / npm 10.9.8; verify with `npm run node:check`.
- [ ] Start only against a fresh empty scratch workspace or one previously marked by the app. Do not select a home directory, current checkout, or Copilot home.
- [ ] Back up the room state, workspace, repository clones, and edit worktrees together before moving or restoring an installation. Keep connection credentials out of room state, chat, logs, and tracked files.
- [ ] On recovery, restart with the same state and workspace paths; inspect the saved task and attempt history. Retry explicitly and verify that it creates the expected new attempt without replaying or duplicating a dispatch.
- [ ] Treat repository Edit grants, provider-native command sandboxes, local checks, previews, and OS-level isolation as different controls. A worktree or environment variable is not an OS sandbox.

### Supported provider prerequisites

These are documented setup requirements, **not providers verified by this
handoff**. External providers receive prompts and relevant context.

| Route | Prerequisite before a task |
| --- | --- |
| GitHub Copilot | For account connection only, register a GitHub OAuth App (not a GitHub App), enable device flow, and set `HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID`; the flow requests only `read:user offline_access`, and the user must approve on GitHub. A client secret is optional for device exchange/refresh and is used only for remote grant revocation. Account-backed Copilot models and sessions remain disabled until token isolation from shell/MCP/extension subprocesses is verified for the exact runtime or a supported runtime control is adopted. A terminal keychain login is not evidence for the bundled runtime. |
| ChatGPT plan / Codex | Complete the supported ChatGPT account consent with plan usage enabled and an offered model selected; have `codex` available or configure `HAPPYMACHINES_CODEX_PATH`. |
| Claude Code | Generate a setup token with `claude setup-token`, configure it through local settings, and verify the Claude Code runtime is available. |
| BYOM / API-key endpoint | Configure the key securely in the server environment and enter only its variable name; verify HTTPS for remote endpoints plus required streaming and tool-call support. |
| Local Ollama | Verify the configured local endpoint and selected model are reachable and support the required tool calls. The documented default endpoint is `http://127.0.0.1:11434/v1`. |

Use the provider's official sign-in/configuration within the isolated runtime.
Do not copy credentials from another user's environment or collect them in
chat. A successful connection or auth probe alone does not prove a model
request can complete.

### Required bounded journeys (currently not run)

Use only a newly created, synthetic, owner-controlled disposable GitHub
repository containing the fixture, after separate explicit approval for that
external creation/upload. Grant only the needed repository access; deny pushes,
PR creation, and other publishing. Before any prompt is sent, confirm the
selected provider is authorized for both manager and teammate. Run the two
requests serially:

1. **Coding / manager delegation:** Trim surrounding whitespace in the fixture's
   greeting function and add the whitespace assertion. Inspect the saved owner,
   source task and handoff IDs, teammate task/attempt, exact two-file diff, and
   harness-run check result/fingerprint. Confirm the manager's final update
   matches the saved teammate result.
2. **General work / manager delegation:** Request exactly two short checklist
   bullets, with no repository edits. Compare repository status before and
   after; confirm the saved response is attributed to the teammate and visible
   to the manager.

For both, confirm task ownership and history, bounded progress/outcomes, and no
duplicate dispatch. After terminal results, restart with the same isolated
state/workspace and confirm the same task, handoff, teammate attempt, outcomes,
diff and check freshness remain visible without an implicit retry. If restart
could cause an unauthorized send or isolation cannot be maintained, stop and
record restart recovery as **not run**. Follow the [release scenario
checklist](harness-release-scenarios.md) and the evidence assertions summarized
above. The detailed Milestone 35 scenario artifact is private to its preparation
session and is not included in this repository.

The prepared scenario's ceilings are at most two user requests, ten total
provider turns, ten minutes, and USD 1 total spend (or a lower provider-side
limit), with no automatic retries or failure injection against real provider
tasks. Stop before sending if these limits cannot be enforced.

### Permissions, persistence, and evidence

- [ ] Verify the exact GitHub repository identity and grant **Read** or **Edit** only as needed. Edit permits supported work in the agent's managed branch; it is not unrestricted machine access or a sandbox.
- [ ] Keep repository research/read scope, code-edit scope, provider authentication, and any human approval to publish distinct. Do not authorize publication for this scenario.
- [ ] Record only safe synthetic evidence: app revision, isolation method, provider/model, fixture identity and initial commit, date, limits, task/attempt identifiers, result, and a short evidence link. Do not retain credentials, private paths, or raw provider output in shared reports.
- [ ] Mark results `pass`, `fail`, `inconclusive`, `not run`, or `blocked` according to observed evidence. Scripted models, loopback SDK fixtures, and unit tests are always **mock/automated**, never live-provider proof.

## Known limits and checks not run

- Live signed-in provider behavior, manager-to-teammate coding and general-work
  completion, real interruption/restart recovery, and authorized GitHub delivery
  remain **not run**.
- No sandbox containment, machine-wide isolation, provider authorization, or
  per-exercise spend/turn ceiling was demonstrated by the CI run or fixture.
- Authored identity coverage is 16 selectable styles: three have walking
  animation and 13 are standing-only; this is not full animation parity.
- The unrelated panel UI fixture CSS omission has not been shown to cause a
  release-blocking product failure; do not treat it as a blocker without
  specific reproduction evidence.
- Historical Milestone 37 note: no additional local checks were run for that
  documentation-only handoff. Its merge commit had no independently observed
  check-run record; the cited passing CI evidence belonged to PR head
  `9d79f7aa8df0cfd9f98d320ae6b705a8c9d567e5`. This is superseded for the
  Milestone 41 source by the focused synthetic test run recorded above.
