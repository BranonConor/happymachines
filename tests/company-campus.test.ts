import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs";
import { workstationApproachPoint } from "../agent-inc/game/environment-content";
import { environmentNavigationIssues, routeThroughEnvironment, visualCommuteQueuePoints } from "../agent-inc/game/live-layout";
import { companyCampusSlots, type CampusRoomSnapshot } from "../agent-inc-live/src/campus-placement";

const campus = loadEnvironmentPacks([{ fileName: "happymachines.company-campus.json",
  content: await readFile(new URL("../agent-inc/game/environments/happymachines.company-campus.json", import.meta.url), "utf8") }])[0]!;
const departments = ["executive", "research", "design", "engineering", "quality", "operations"] as const;
function snapshot(): CampusRoomSnapshot {
  return {
    ceoAgentId: "agent-0",
    agents: Array.from({ length: 16 }, (_, index) => ({
      id: `agent-${index}`, sessionId: `session-${index}`, personaId: `persona-${index}`, deskIndex: index, archived: false,
    })),
    personas: Array.from({ length: 16 }, (_, index) => ({
      id: `persona-${index}`, homeDepartmentId: departments[index % departments.length], profile: { specialties: [] },
    })),
  };
}

test("company campus has seven connected suites and capacity for sixteen without a CEO", () => {
  assert.equal(campus.campus?.zones.length, 7);
  assert.equal(campus.desks.length, 17);
  assert.deepEqual(environmentNavigationIssues(campus), []);
  const queues = visualCommuteQueuePoints(campus, campus.desks.length);
  for (const desk of campus.desks) {
    assert.ok(routeThroughEnvironment(workstationApproachPoint(desk), queues[desk.slot]!, campus), desk.id);
  }
  const room = snapshot();
  for (const ceoAgentId of ["agent-0", undefined]) {
    const mapped = companyCampusSlots({ ...room, ceoAgentId }, campus);
    assert.equal(mapped.size, 16);
    assert.equal(new Set(mapped.values()).size, 16);
    assert.equal([...mapped.entries()].find(([, slot]) => slot === 0)?.[0], ceoAgentId);
  }
});

test("company scene placement follows real identity and home department across updates", () => {
  const room = snapshot();
  const before = companyCampusSlots(room, campus);
  const designer = room.agents.find(agent => agent.id === "agent-2")!;
  const designZone = campus.campus!.zones.find(zone => zone.id === "design-suite")!;
  assert.ok(designZone.workstationIds.includes(campus.desks.find(desk => desk.slot === before.get(designer.id))!.id));
  const changed: CampusRoomSnapshot = {
    ...room,
    agents: [...room.agents].reverse().map(agent => agent.id === designer.id ? { ...agent, sessionId: "reconnected" } : agent),
    personas: room.personas!.map(persona => persona.id === designer.personaId ? { ...persona, homeDepartmentId: "quality" } : persona),
  };
  const after = companyCampusSlots(changed, campus);
  const qualityZone = campus.campus!.zones.find(zone => zone.id === "quality-suite")!;
  assert.ok(qualityZone.workstationIds.includes(campus.desks.find(desk => desk.slot === after.get(designer.id))!.id));
  assert.equal(after.get("agent-0"), 0);
  assert.equal(room.agents.find(agent => agent.id === designer.id)?.deskIndex, 2);
});

test("company scene retains compatible seats as residents join and reconnect", () => {
  const room = snapshot();
  const designer = room.agents.find(agent => agent.id === "agent-2")!;
  const initialRoom: CampusRoomSnapshot = {
    ...room,
    agents: [room.agents[0]!, designer],
  };
  const initial = companyCampusSlots(initialRoom, campus);
  const joined: CampusRoomSnapshot = {
    ...initialRoom,
    agents: [...initialRoom.agents, {
      id: "agent-01", sessionId: "new-session", personaId: designer.personaId,
      deskIndex: 3, archived: false,
    }],
  };
  const next = companyCampusSlots(joined, campus, initial);
  assert.equal(next.get(designer.id), initial.get(designer.id));
  assert.notEqual(next.get("agent-01"), initial.get(designer.id));
  const reconnected = {
    ...joined,
    agents: joined.agents.map(agent => agent.id === designer.id ? { ...agent, sessionId: "reconnected" } : agent),
  };
  assert.equal(companyCampusSlots(reconnected, campus, next).get(designer.id), next.get(designer.id));
  assert.equal(designer.deskIndex, 2);
});
