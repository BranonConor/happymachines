import assert from "node:assert/strict";
import { test } from "node:test";
import { delegationTeamOptions, hasAvailableTeamDelegate, teamAllowsDelegationTo } from "../shared/team-delegation.js";

test("automatic delegation availability matches the configured manager roster", () => {
  const available = ["manager", "researcher", "writer"];
  assert.equal(hasAvailableTeamDelegate("manager", undefined, available), true,
    "an unset roster means any available coworker may receive work");
  assert.equal(hasAvailableTeamDelegate("manager", ["writer"], available), true,
    "a configured roster uses its available members");
  assert.equal(hasAvailableTeamDelegate("manager", ["archived"], available), false,
    "unavailable or removed roster members do not promise an automatic handoff");
  assert.equal(hasAvailableTeamDelegate("manager", [], available), false,
    "an explicitly empty roster disables automatic delegation");
  assert.equal(hasAvailableTeamDelegate("manager", ["manager"], available), false,
    "an agent cannot be its own delegate");
});

test("the server and chat hint share the same roster eligibility rule", () => {
  assert.equal(teamAllowsDelegationTo(undefined, "researcher"), true);
  assert.equal(teamAllowsDelegationTo(["writer"], "researcher"), false);
  assert.equal(teamAllowsDelegationTo(["writer"], "writer"), true);
});

test("saved team settings keep removed selected teammates visible for cleanup", () => {
  assert.deepEqual(delegationTeamOptions(["writer", "removed"],
    [{ id: "writer", name: "Writer", availability: "Idle" }],
    [{ id: "removed", name: "Former teammate" }, { id: "other", name: "Unselected former teammate" }]), [
    { id: "writer", name: "Writer", availability: "Idle" },
    { id: "removed", name: "Former teammate", availability: "Former teammate" },
  ]);
});
