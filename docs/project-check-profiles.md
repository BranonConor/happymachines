# Project check profiles

Projects can define a few named, repeatable check sequences in
`.happymachines/checks.json`. HappyMachines reads this file from the task's
approved worktree and offers the profiles in the code workspace.

```json
{
  "version": 1,
  "profiles": [
    {
      "id": "review",
      "version": 1,
      "label": "Review changes",
      "checks": ["typecheck", "lint", "test", "build"]
    }
  ]
}
```

The top-level `version` is the manifest format. Each profile has a stable
`id`, a positive `version` that should be raised when its meaning changes, a
short display `label`, and an ordered list of package scripts to run. A profile
may contain up to eight checks. At most eight profiles are shown.

HappyMachines only accepts the built-in check names `build`, `check`, `lint`,
`test`, `test:ci`, `test:unit`, `typecheck`, `type-check`, and `validate`, and
each name must exist in the project's `package.json` scripts. The profile file
cannot provide shell commands or arguments. The harness fingerprints the
selected profile when it is listed and refuses to run it if the profile
changes before the run starts. Individual supported scripts can still be run
when a profile file is missing or invalid.

On projects without this file, HappyMachines offers a conservative Node
default based on the scripts it finds. Check results continue to record the
actual script names, outcomes, code fingerprint, and bounded output; a profile
is a convenience for choosing a sequence, not proof that the code is correct.


## HappyMachines repository profiles

The first configured profile is the default selection in the code workspace.

| Profile | Commands | When to use |
| --- | --- | --- |
| Quick unit smoke check (default) | `npm run test:unit` | Fast representative check of provider profile validation, delegation scope and retry decisions. |
| Full review / release | `npm run typecheck`, `npm test`, `npm run build` | Broad review, release and riskier cross-cutting changes. |

The smoke check runs three focused unit test files with the pinned Node launcher,
without generating sprite/character catalogs or invoking TypeScript build checks.
It is intentionally limited. Choose targeted tests for the code actually changed
(e.g. `npm test -- tests/<file>.test.ts`). Test permission enforcement,
persistence/recovery and orchestration paths when touched, regardless of the
quick smoke result. All existing suites and the full profile remain available.

For docs-only or config-only work, validate the relevant format and inspect the diff.
For asset-only changes, use the pixel-art skill and `npm run world:validate`.
Run typecheck, build, full suite and browser checks when the scope warrants them.
Use browser verification for authorized, specific visual or interaction work.
Record any intentionally omitted or unavailable verification in the handoff.

Browser tests use Playwright's headless Chromium shell, not the installed Chrome
application. Install the matching shell with
`npm exec -- playwright-core install --only-shell chromium` if it is missing.
Set `HM_TEST_BROWSER_EXECUTABLE` only when intentionally using another headless
Chromium executable. Hardware-profile fixtures still run headlessly; do not
treat their results as equivalent to a headful GPU benchmark.
