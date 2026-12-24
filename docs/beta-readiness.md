# Bounded beta readiness handoff

**Snapshot:** 2026-12-23

**Milestone 41 source revision:** [`dd95066`](https://github.com/BranonConor/happymachines/commit/dd95066a4f2b441aeb8c410b273bee3a32d84b12)

**Milestones 42–46 handoff baseline:** `549b3f9d4f763c720532728458d73c864e88eda8`,
tree `d14c565c02a8a51c2c8e3a6b335b1ea23a38c3e7`.

**Disposition:** Milestone 41 bounded provider-neutral onboarding and continuity acceptance **passes for synthetic local evidence only**. It is not a live-provider acceptance or a live-beta readiness claim. Copilot OAuth device sign-in is implemented; the prior review reported no operator client ID configured, and this handoff did not inspect the environment. Regardless of OAuth configuration, account-backed Copilot model/runtime use is now hard-gated because the pinned runtime's token-to-tool-child boundary remains unverified. Provider policy, protocol, and isolation prerequisites also remain unresolved.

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
autonomy, provider isolation, or live readiness. Completed historical
milestones 39–41 are not reopened; their bounded acceptance is not evidence
that separate live prerequisites and journeys have been satisfied.

| Milestone | Status and acceptance criteria |
| --- | --- |
| 42 — supported controls and foundation | **Partial:** a dedicated credential-store directory has explicit, recoverable legacy migration and cooperative ownership. Claude worker create, resume and relaunch request SDK command sandbox directory read/write denies, including scratch sessions; synthetic configuration and lifecycle tests do not establish native enforcement. Codex accepts only exact `codex-cli 0.138.0`, selects a named profile on start/resume/restart, pins session-level profile and empty legacy-root overrides, validates loaded config layers, and checks the selected-profile provenance plus no-turn sandbox compatibility projection. A matched macOS arm64 native command-sandbox matrix with clean and persisted legacy config observed identical tested write decisions; the earlier apparent legacy-root bypass was a temporary-path confound and is not supported by the matched results. Native tests denied synthetic credential/runtime-home reads and writes, but Edit (`:workspace`) allowed `TMPDIR` and broad `/private/tmp` writes; both profiles allowed tested external reads. The app-server projection is not an atomic attestation of later command execution. Model-turn execution, other tool/MCP/subprocess paths, managed-policy outcomes and Linux enforcement remain unverified; Windows and unknown targets fail closed. Unsupported or unavailable sandbox backends can prevent scratch commands from running. |
| 43 — autonomous grants | **Partial:** ordinary and objective Edit turns use the existing validated worktree operation boundary without per-call review; unsupported or out-of-grant calls are denied, including scratch shell calls without a grant. Managed approval is reported as unsupported rather than bypassed. The separately validated publishing exception supports running ordinary and objective tasks without a viewer when their task, grant, branch, remote and eligibility remain valid. Callback checks are not atomic with execution; this policy does not prove provider sandbox or network enforcement or constrain normal shell command effects. |
| 44 — cross-provider secret protections | **Partial, broader acceptance pending:** a bounded process-only literal registry protects newly accepted provider display text at the room-state/live-chat/persistence boundary, tool-free room suggestions/reviews, and main request errors. Assistant text waits for final/idle completion; unfinished text is withheld on interruption. Synthetic coverage is not live-provider acceptance. See the [exact scope, limits and exclusions](safety-and-data.md#bounded-application-output-credential-redaction). Codex's exact-version native command sandbox denied reads and writes to synthetic canonical credential and runtime-home canaries in an isolated macOS arm64 matrix; it does not establish app-server model-turn enforcement, other platforms, native tools, MCP, subprocesses, or network policy. Claude command sandbox configuration remains an unverified isolation foundation. Cross-provider tool/native/MCP/subprocess/network isolation, historical/encoded secrets and unlisted output surfaces remain open. Trust the server and official provider runtimes as credential-bearing components. |
| 45 — Copilot account experience | **Pending:** use one operator-owned OAuth configuration and end-user device consent; verify account-bound model selection and task lifecycle, refresh, disconnect, cancellation and recovery. Account-backed runtime use stays disabled until its isolation prerequisite is met. |
| 46 — acceptance and handoff | **Pending:** record observed synthetic and separately authorized live-provider journeys, sandbox/canary and failure evidence, limits, and safe preview behavior; update the handoff without treating mocks as live or OS-isolation proof. |

### Planned non-game UI quality sequence

The following work is **proposed and not started**, sequenced after the
login/provider milestones 42–46 above; it does not change their gates or claim
live-provider acceptance. Build incrementally on the existing product rather
than implementing a wholesale redesign. Visual checks require an authorized
isolated preview, not the shared running server. For each milestone, record
desktop and narrow viewport evidence in both themes; check keyboard-only
navigation, accessible names and visible focus, contrast, and reduced motion.
Include loading, empty, error, and long-content states where applicable, plus
focused automated interaction/regression tests. Record untested or blocked
cases rather than treating screenshots or mocks as live evidence.

| Milestone | Scope and verifiable outcome |
| --- | --- |
| 47 — experience inventory and shared direction | Inventory the HUD, navigation and drawers, coworker chat, team updates, code workspace, provider/settings surfaces, `/design`, and `/workbench`; capture representative current states and prioritize inconsistencies. Agree on a small, brand-grounded direction and a surface-by-surface backlog, without mandating a component library or a template. Acceptance: inventory identifies each surface, its core journey and accessibility gaps; reviewed visual comparisons cover the shared shell in both themes and viewport sizes, with a documented priority order. |
| 48 — conversation and team flow | Improve the coworker transcript, composer, progress, errors, and team handoffs as one coherent journey. Acceptance: a user can send, stop, follow real activity and find a result or blocker without losing context; long messages and streaming remain usable at both viewport sizes. Focused tests cover these states and preserve event provenance, recovery and access boundaries. |
| 49 — code workspace and review | Improve code/diff navigation, branch/task identity, resizing, review and check evidence, including stale, loading and failure states. Acceptance: users can locate a changed file, identify the relevant task/branch and review current versus stale evidence by keyboard; focused tests preserve permissions, review freshness and resize behavior. Compare workspace and chat together for visual coherence. |
| 50 — navigation, setup and settings | Bring the HUD, agent roster/setup, overview, provider/account and settings surfaces into the same experience; build on, rather than redo, the completed login/provider work. Acceptance: common navigation, setup and recovery paths are understandable and keyboard-operable; disabled, disconnected and failure states remain truthful, with focused tests for existing consent, account, grant and non-modal panel behavior. Do not weaken provider gates. |
| 51 — authoring surfaces and cross-journey quality | Align `/design` and `/workbench` controls and feedback with the established work-surface direction without changing world rendering or approved assets. Acceptance: representative edit, validation and recovery paths remain usable by keyboard; targeted tests cover affected authoring flows. Review the end-to-end non-game journey at both viewport sizes and themes, resolve or explicitly record remaining accessibility and visual issues, and publish the evidence and follow-up backlog. |

### Current source and evidence boundary

The handoff baseline incorporates #145 (Copilot account runtime gate,
`feb00d58`), #146 (private credential store, `9f0b446`), #147 (ordinary
shell boundary, `6882b18`), #149 (standing grants, `d33e8e5`), #148 (Claude
sandbox configuration, `12985aba`), #150 (scoped publication, `e11938cb`),
and #151 (bounded output redaction, `b71da896`), through #152
(`549b3f9d`). These merge revisions are source evidence, not a new test run or
deployment certification.

The desired interaction is an upfront repository and capability grant, not
repeated prompts for every supported tool call. Reuse official provider
controls where they can meet the requested boundary; fail closed or explicitly
report unsupported behavior where they cannot. The HappyMachines host and
official runtimes are trusted credential-bearing components. A worktree,
standing grant, or clean child environment is not a general shell sandbox.
Feature-routing and policy-configuration tests establish what the app requests
and permits; only separately observed native enforcement can establish a
specific supported OS/runtime boundary, and only a live journey establishes
actual provider/account behavior.

#151's protected display boundary, process-only literal registry, buffering,
fail-closed capacity/work limits, and precise exclusions are documented in
[safety and data](safety-and-data.md#bounded-application-output-credential-redaction).
It is exact case-sensitive matching, not DLP, native isolation, protection of
historical or transformed secrets, all logs/API responses, or shell/MCP/network
access. Do not extrapolate its application-output coverage to other surfaces.

The shared preview on port 4174 was preserved at the previously reported #143
state; no safe interruption or release was authorized. It was not probed,
restarted, or upgraded for this handoff. Do not present it as a deployment of
the current baseline.

### Remaining acceptance evidence

| Route or boundary | Supported/configured today | Evidence still needed |
| --- | --- | --- |
| Copilot connected account | Product operator registers one GitHub OAuth App and configures its client ID once; each end user consents through device flow. SDK session token-provider dispatch was observed once with a synthetic invalid token, not a model turn. Account-backed runtime use is hard-gated; the ambient path remains separate. | For each supported runtime/platform, establish token isolation from shell, MCP and extension children through supported controls and/or appropriate observed boundary evidence, not a universal source-proof requirement. Keep the gate until satisfied. Then separately authorize and observe account-bound catalog/selection, task, rotation, disconnect/reconnect, cancellation and recovery. No claim is made for ambient credentials. |
| ChatGPT / Codex | Account-bound plan routing and scripted app-server tests exist. The adapter rejects every CLI version except exact `codex-cli 0.138.0`, selects a permission profile on start/resume/restart, pins the profile and empty legacy-root overrides, checks config layers, and verifies the returned profile provenance and sandbox compatibility projection. An isolated no-turn app-server probe with synthetic clean and persisted legacy config reported the same profile and explicit-root projection; this is not an atomic command-rule attestation. Matched native macOS arm64 command-sandbox tests observed credential/runtime-home read/write denial and tested write decisions across workspace, scratch, temp, and external canaries. Edit's `:workspace` base allows tested `TMPDIR` and `/private/tmp` writes, and both profiles allowed tested external reads. | Verify app-server model-turn command enforcement, managed-policy outcomes, Linux enforcement, and any claimed native tool, MCP, subprocess and network boundaries; no model turn or real account was used. The profile ID and compatibility projection are not final-rule proof. Then separately authorize live account/model, refresh, resume, disconnect and bounded task journeys. See the [version-specific source review](provider-auth-contract-findings.md#versioned-codex-permission-profile-source-evidence). |
| Claude | SDK worker create/resume/relaunch requests command-sandbox credential directory read/write denies, including scratch sessions; synthetic configuration tests are not sandbox execution. | Confirm Anthropic's applicable third-party subscription approval or use an actually implemented, supported route. Verify effective managed policy, `allowRead` precedence, supported platform sandbox behavior and credential denial for the claimed command paths; evaluate direct native tools, MCP and subprocesses independently. Then separately authorize a live journey. |
| Cross-provider / grants / publication | Private-store migration and ownership, standing worktree grants, and scoped unattended publication have source and synthetic coverage. #151 protects only its documented output surfaces. | Verify intended grant/revocation, unsupported operations, publication eligibility and denial, no-viewer execution, failure/recovery, and credential boundaries end to end under the claimed runtime/platform. Normal shell effects and network access require their own enforceable controls. Demonstrate any required time, turn and spend ceilings; a policy callback alone is not atomic execution or isolation proof. |

### Safe validation sequence and authorization

1. **Offline synthetic configuration:** With dedicated temporary workspaces,
   synthetic credentials/canaries and isolated homes/configuration, exercise
   each configuration and routing path, including failure, managed-policy
   overrides, create/resume/relaunch, grants and revocation. Codex's
   `config/read` checks, selected-profile provenance and no-turn sandbox
   compatibility projection were exercised against the exact isolated native
   binary with clean and persisted legacy configuration. Lower-precedence
   user/project legacy roots were visible but did not change the observed
   profile projection. Native read/write canaries compared clean, legacy, and
   empty-root-override command sandboxes; the results are limited to the tested
   paths and macOS arm64. A thread start may load
   system/project/managed config, instructions and persistence even without a
   turn: isolate or explicitly account for each input rather than assuming it
   is hermetic.
2. **Native boundary:** Obtain explicit authorization to execute the identified
   official runtime, the exact version and supported OS/platform, an isolated
   execution environment with no real HOME, ambient auth, real store or
   external network, and a dedicated temporary credential directory and
   workspace with fake canaries. Test allowed workspace operations and denied
   reads/writes across every claimed native, command, MCP and child-process
   path, including relevant managed policy and failure cases. Record exact
   effective controls, versions, outcomes and unsupported or inconclusive
   cases without exposing canary values. Do not equate synthetic config tests
   or selected profile names with this result.
3. **Live acceptance:** Separately obtain explicit approval for provider
   authentication, the specific supported product/account route, model,
   disposable owner-controlled repository and any external creation/upload,
   allowed network and provider use, spend/time/turn caps, and operator setup.
   Demonstrate the applicable isolation and enforcement first. Use isolated
   state and a dedicated workspace, never real HOME or ambient credentials;
   authorize publication separately if that journey is in scope. Record each
   journey as pass, fail, inconclusive, blocked or not run. Authentication,
   catalog lookup, and a model turn are distinct observations.

These are staged prerequisites, not a blanket prohibition on all safe offline
work. This handoff authorizes no provider-native execution, real-store or environment
inspection, provider authentication, network probe, live request, or shared
preview operation. No such action was performed.

## Milestone 41 bounded acceptance

The source revision was the `main` merge commit for PR #141 at that time. At the start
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
result is not treated as a pass. These assertions are historical at `dd95066`:
later #147/#149 changed ordinary and objective shell policy, and the later
synthetic token-provider dispatch observation supersedes the earlier lack of
dispatch evidence. Neither change establishes native enforcement.

| Provider | Onboarding and account lifecycle | Returning, model, and assignment continuity | Runtime, tools, and result |
| --- | --- | --- | --- |
| ChatGPT plan / Codex | **Synthetic PASS:** `tests/provider-entry.test.ts` — `entry route rejects unsupported and stale selections before account calls`, `saved subscription profiles validate the live account binding and ChatGPT model catalog`; `tests/connections.test.ts` — `connection API actions require affirmative consent and do not claim failed saves`, `denial, wrong identity, wrong registration and failed writes retain previous credentials`, `cancelling an exchanging ChatGPT attempt prevents a late credential write`, `supersession is limited to the same browser and selected account`, `legacy credentials require explicit account consent before refresh or replacement`, `a server restart reports an unknown attempt without modifying existing records`, `an attempt that expires during token exchange cannot commit`, and `ChatGPT refresh is single-flight and disconnect revokes the rotated refresh token`. These are fake OAuth/callback and store cases, not account sign-in. | **Synthetic PASS:** `tests/room.test.ts` — `fresh rooms require explicit provider entry across restart`, `legacy empty rooms with and without the foundation marker remain returning`, `provider entry foundation preserves legacy agents, assignments and model bindings`, `the default model and assigned model provenance survive restart and assignment switch`, and `disconnecting one subscription account aborts only matching agent sessions and preserves assignment history`. These tests cover local state and mocks, not account sign-in or model use. | **Synthetic PASS:** `tests/codex-runtime.test.ts` covers mocked lifecycle/protocol behavior, exact-version rejection, fail-closed config/projection validation, and profile provenance. Separately, an isolated official `codex-cli 0.138.0` macOS arm64 artifact matched the GitHub-published digest; clean and persisted-legacy no-turn app-server probes reported the requested profile and sandbox projection. Matched native command-sandbox read/write canaries observed credential/runtime-home denial, broad tested external reads, Edit `TMPDIR` and `/private/tmp` writes, and no tested write expansion from persisted legacy roots. These are narrow synthetic results, not account sign-in, model-turn command enforcement, or proof of final compiled rules. See the [version-specific source review and probe record](provider-auth-contract-findings.md#implemented-exact-version-control-and-isolated-evidence-2026-12-23). |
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
paid provider requests, live refresh/disconnect/reconnect, a signed-in Codex
model turn or token-refresh restart, Claude subscription-route approval,
multi-account live switching, or enforceable cross-platform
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
