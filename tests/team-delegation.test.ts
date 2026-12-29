import assert from "node:assert/strict";
import { test } from "node:test";
import { activeDelegationTeam, delegationTeamOptions, hasAvailableTeamDelegate, teamAllowsDelegationTo } from "../shared/team-delegation.js";

test("automatic delegation availability matches the configured manager roster", () => {
  const available = ["manager", "researcher", "writer"];
  assert.equal(hasAvailableTeamDelegate("manager", undefined, available, available), true,
    "an unset roster means any available coworker may receive work");
  assert.equal(hasAvailableTeamDelegate("manager", ["writer"], available, available), true,
    "a configured roster uses its available members");
  assert.equal(hasAvailableTeamDelegate("manager", ["archived"], available, available), true,
    "an archived-only roster has no active connections");
  assert.equal(hasAvailableTeamDelegate("manager", [], available, available), true,
    "an empty roster permits eligible coworkers");
  assert.equal(hasAvailableTeamDelegate("manager", ["writer"], ["manager", "researcher"], available), false,
    "a temporarily unavailable active connection still restricts the roster");
  assert.equal(hasAvailableTeamDelegate("manager", ["manager"], available, available), false,
    "an agent cannot be its own delegate");
});

test("the server and chat hint share the same roster eligibility rule", () => {
  assert.equal(teamAllowsDelegationTo(undefined, "researcher"), true);
  assert.equal(teamAllowsDelegationTo([], "researcher"), true);
  assert.equal(teamAllowsDelegationTo(["writer"], "researcher"), false);
  assert.equal(teamAllowsDelegationTo(["writer"], "writer"), true);
  assert.deepEqual(activeDelegationTeam(["archived", "writer"], ["manager", "writer"]), ["writer"]);
  assert.equal(activeDelegationTeam(["archived"], ["manager", "writer"]), undefined);
});

test("saved team settings keep removed selected teammates visible for cleanup", () => {
  assert.deepEqual(delegationTeamOptions(["writer", "removed"],
    [{ id: "writer", name: "Writer", availability: "Idle" }],
    [{ id: "removed", name: "Former teammate" }, { id: "other", name: "Unselected former teammate" }]), [
    { id: "writer", name: "Writer", availability: "Idle" },
    { id: "removed", name: "Former teammate", availability: "Former teammate" },
  ]);
});
