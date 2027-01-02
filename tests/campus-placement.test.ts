import assert from "node:assert/strict";
import { test } from "node:test";
import { campusResidentsFromRoom, livingCompanyManagedAgents, placeCampusResidents, type CampusResident, type CampusSeat } from "../agent-inc-live/src/campus-placement";

const seats: CampusSeat[] = [
  { id: "ceo", ceoOnly: true },
  { id: "design-1", departmentId: "design" },
  { id: "engineering-1", departmentId: "engineering" },
  { id: "shared" },
];
const residents: CampusResident[] = [
  { id: "c", sessionId: "s-c", logicalSlot: 4, homeDepartmentId: "engineering" },
  { id: "a", sessionId: "s-a", logicalSlot: 0, homeDepartmentId: "design" },
  { id: "b", sessionId: "s-b", logicalSlot: 2 },
  { id: "d", sessionId: "s-d", logicalSlot: 9, homeDepartmentId: "design" },
];

test("living company shows only the CEO from the legacy managed roster", () => {
  const agents = [{ id: "ceo", sessionId: "one" }, { id: "legacy", sessionId: "two" }];
  const before = structuredClone(agents);
  assert.deepEqual(livingCompanyManagedAgents(agents, "ceo"), [agents[0]]);
  assert.deepEqual(livingCompanyManagedAgents(agents, undefined), []);
  assert.deepEqual(agents, before, "the presentation does not alter saved coworkers");
});

test("CEO identity, home and capacity are presentation-only and deterministic", () => {
  const before = structuredClone(residents);
  const result = placeCampusResidents(residents, seats, "c");
  assert.deepEqual(result.placed.map(({ agentId, seatId, reason }) => [agentId, seatId, reason]), [
    ["a", "design-1", "home"], ["b", "engineering-1", "overflow"],
    ["c", "ceo", "ceo"], ["d", "shared", "overflow"],
  ]);
  assert.deepEqual(residents, before);
  assert.deepEqual(placeCampusResidents([...residents].reverse(), [...seats].reverse(), "c"), result);
  assert.deepEqual(placeCampusResidents(residents, seats.slice(0, 3), "c").unplaced.map(item => item.id), ["d"]);
});

test("reassignment, missing CEO and reconnect do not impersonate a CEO", () => {
  const initial = placeCampusResidents(residents, seats, "c");
  const reassigned = residents.map(item => item.id === "a" ? { ...item, homeDepartmentId: "engineering" as const } : item);
  const next = placeCampusResidents(reassigned, seats, "missing", initial.placed);
  assert.ok(!next.placed.some(item => item.seatId === "ceo"));
  assert.equal(next.placed.find(item => item.agentId === "a")?.seatId, "engineering-1");
  assert.deepEqual(placeCampusResidents([...reassigned].reverse(), seats, "missing", next.placed), next);
  const reconnected = reassigned.map(item => item.id === "a" ? { ...item, sessionId: "new-session" } : item);
  const afterReconnect = placeCampusResidents(reconnected, seats, "missing", next.placed);
  assert.equal(afterReconnect.placed.find(item => item.agentId === "a")?.seatId, "engineering-1");
  assert.equal(afterReconnect.placed.find(item => item.agentId === "a")?.sessionId, "new-session");
});

test("duplicate logical slots and invalid seat metadata surface errors", () => {
  assert.throws(() => placeCampusResidents([...residents, { ...residents[0]!, id: "x", sessionId: "s-x" }], seats, "c"));
  assert.throws(() => placeCampusResidents(residents, [...seats, seats[0]!], "c"));
  assert.throws(() => placeCampusResidents(residents, [...seats, { id: "other-ceo", ceoOnly: true }], "c"));
});

test("room projection follows home department and recognized legacy specialties, not capability or display name", () => {
  const projected = campusResidentsFromRoom({
    ceoAgentId: "person-with-missing-profile",
    agents: [
      { id: "person-with-missing-profile", sessionId: "one", deskIndex: 0, archived: false },
      { id: "designer", sessionId: "two", personaId: "p1", deskIndex: 1, archived: false },
      { id: "legacy", sessionId: "three", personaId: "p2", deskIndex: 2, archived: false },
      { id: "former", sessionId: "four", personaId: "p1", deskIndex: null, archived: true },
    ],
    personas: [
      { id: "p1", homeDepartmentId: "design", capabilities: ["engineering", "research"], profile: { specialties: [] } },
      { id: "p2", profile: { specialties: ["Engineering", "Research"] } },
    ],
  });
  assert.deepEqual(projected.map(item => item.homeDepartmentId), [undefined, "design", "engineering"]);
  const assigned = placeCampusResidents(projected, seats, "person-with-missing-profile");
  assert.equal(assigned.placed.find(item => item.agentId === "person-with-missing-profile")?.seatId, "ceo");
  assert.equal(assigned.placed.find(item => item.agentId === "designer")?.seatId, "design-1");
});

test("all six departments remain visible with a reserved CEO seat and a separate overflow seat", () => {
  const departments = ["executive", "research", "design", "engineering", "quality", "operations"] as const;
  const allSeats: CampusSeat[] = [
    { id: "ceo", ceoOnly: true },
    ...departments.flatMap(departmentId => [1, 2].map(index => ({ id: `${departmentId}-${index}`, departmentId }))),
    ...[1, 2, 3, 4].map(index => ({ id: `overflow-${index}` })),
  ];
  const workers: CampusResident[] = Array.from({ length: 16 }, (_, index) => ({
    id: `agent-${String(index).padStart(2, "0")}`, sessionId: `session-${index}`, logicalSlot: index,
    homeDepartmentId: departments[index % departments.length],
  }));
  for (const ceoId of ["agent-00", undefined]) {
    const result = placeCampusResidents(workers, allSeats, ceoId);
    assert.equal(result.placed.length, 16);
    assert.equal(result.unplaced.length, 0);
    assert.equal(new Set(result.placed.map(item => item.seatId)).size, 16);
    assert.equal(result.placed.find(item => item.seatId === "ceo")?.agentId, ceoId);
    assert.ok(departments.every(department => result.placed.some(item => item.seatId.startsWith(`${department}-`))));
  }
});
