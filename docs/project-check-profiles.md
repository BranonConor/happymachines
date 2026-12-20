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
