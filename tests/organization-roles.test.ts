import assert from "node:assert/strict";
import { test } from "node:test";
import { organizationRoles } from "../shared/organization-roles.js";

test("roles follow longest explicit active outgoing paths", () => {
  const roles = organizationRoles([
    { id: "ceo", memberIds: ["vp"] }, { id: "vp", memberIds: ["director"] },
    { id: "director", memberIds: ["manager", "leaf"] }, { id: "manager", memberIds: ["leaf", "archived"] },
    { id: "leaf" }, { id: "isolated", memberIds: ["archived"] },
  ]);
  assert.equal(roles.get("ceo"), "Chief Executive Orchestrator (C.E.O.)");
  assert.equal(roles.get("vp"), "VP");
  assert.equal(roles.get("director"), "Director");
  assert.equal(roles.get("manager"), "Manager");
  assert.equal(roles.get("leaf"), undefined);
  assert.equal(roles.get("isolated"), undefined);
});

test("cycles collapse deterministically and do not invent repeated levels", () => {
  const members = [
    { id: "a", memberIds: ["b"] }, { id: "b", memberIds: ["a", "c"] },
    { id: "c", memberIds: ["d"] }, { id: "d" }, { id: "self", memberIds: ["self"] },
  ];
  const roles = organizationRoles(members);
  assert.equal(roles.get("a"), "Director");
  assert.equal(roles.get("b"), "Director");
  assert.equal(roles.get("c"), "Manager");
  assert.equal(roles.get("self"), "Manager");
  assert.deepEqual([...organizationRoles([...members].reverse()).entries()].sort(), [...roles.entries()].sort());
});
