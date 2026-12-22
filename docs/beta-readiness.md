# Bounded beta readiness handoff

**Snapshot:** 2026-12-22

**Reviewed revision:** [`5de3274`](https://github.com/BranonConor/happymachines/commit/5de3274907170ea05856b553d9a1a131276dcdb0)

**Disposition:** Automated app checks passed on the merged PR's source head. A live-provider beta is **not ready to claim**: the bounded live scenario has not run and remains blocked on authorization and isolation prerequisites.

This is a point-in-time handoff, not a general release certification. Keep
automated, scripted/mock, and live-provider evidence separate. A test pass does
not establish provider authorization, operating-system isolation, or a
successful user journey.

For later provider-policy and plaintext-storage findings, see the dated
[provider authentication review](provider-auth-contract-findings.md); the
historical prerequisite table below is not evidence that a subscription route
is approved for this product.

## Evidence at this snapshot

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
| GitHub Copilot | Configure a supported Copilot credential for the HappyMachines server process using the official environment-authentication route; confirm account entitlement and policy. A terminal keychain login is not sufficient evidence for the bundled runtime. |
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
- No additional local checks were run for this documentation-only handoff.
  The merge commit has no independently observed check-run record; the passing
  CI evidence cited above belongs to PR head `9d79f7a`.
