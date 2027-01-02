import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs";
import { environmentNavigationIssues } from "../agent-inc/game/live-layout";
import { companyCampusSlots, livingCompanyManagedAgents, type CampusRoomSnapshot } from "../agent-inc-live/src/campus-placement";

const environment = loadEnvironmentPacks([{ fileName: "happymachines.living-company.json",
  content: await readFile(new URL("../agent-inc/game/environments/happymachines.living-company.json", import.meta.url), "utf8") }])[0]!;

test("a virtual-seat CEO projects into the campus without placing legacy coworkers", () => {
  const agents = Array.from({ length: 17 }, (_, index) => ({
    id: `agent-${index}`, sessionId: `session-${index}`, deskIndex: index, archived: false,
  }));
  const ceoAgentId = "agent-16";
  const slots = companyCampusSlots({ ceoAgentId, agents: livingCompanyManagedAgents(agents, ceoAgentId) }, environment);
  assert.deepEqual([...slots], [[ceoAgentId, 0]]);
  assert.equal(agents.length, 17);
});

test("island homes project legacy departments without changing durable desks", () => {
  const departments = ["executive", "operations", "research", "design", "engineering", "quality"] as const;
  const room: CampusRoomSnapshot = {
    ceoAgentId: "agent-0",
    agents: Array.from({ length: 16 }, (_, index) => ({
      id: `agent-${index}`, sessionId: `session-${index}`, personaId: `persona-${index}`, deskIndex: index, archived: false,
    })),
    personas: Array.from({ length: 16 }, (_, index) => ({
      id: `persona-${index}`, homeDepartmentId: departments[index % departments.length], profile: { specialties: [] },
    })),
  };
  assert.deepEqual(environment.campus?.zones.map(zone => zone.label), ["CEO", "Product", "Design", "Engineering"]);
  assert.deepEqual(environmentNavigationIssues(environment), []);
  const before = structuredClone(room);
  const slots = companyCampusSlots(room, environment);
  assert.equal(slots.size, 16);
  assert.equal(slots.get("agent-0"), 0);
  for (const [id, label] of [["agent-1", "Product"], ["agent-2", "Design"], ["agent-5", "Engineering"]] as const) {
    const desk = environment.desks.find(item => item.slot === slots.get(id));
    assert.ok(environment.campus?.zones.find(zone => zone.label === label)?.workstationIds.includes(desk!.id));
  }
  assert.deepEqual(room, before);
  assert.equal(companyCampusSlots({ ...room, ceoAgentId: undefined }, environment).size, 16);
});

test("presentation seats survive joins, reordered snapshots and reconnects", () => {
  const agents = ["chief", "worker-z", "worker-y"].map((id, deskIndex) => ({
    id, sessionId: `session-${id}`, personaId: "product", deskIndex, archived: false,
  }));
  const room: CampusRoomSnapshot = {
    ceoAgentId: "chief", agents,
    personas: [{ id: "product", homeDepartmentId: "operations", profile: { specialties: [] } }],
  };
  const initial = companyCampusSlots(room, environment);
  const joined = { ...room, agents: [
    { id: "worker-a", sessionId: "session-worker-a", personaId: "product", deskIndex: 3, archived: false },
    ...[...agents].reverse(),
  ] };
  const retained = companyCampusSlots(joined, environment, initial);
  for (const agent of agents) assert.equal(retained.get(agent.id), initial.get(agent.id));
  const reconnected = { ...joined, agents: joined.agents.map(agent =>
    agent.id === "worker-z" ? { ...agent, sessionId: "new-session" } : agent).reverse() };
  assert.deepEqual(companyCampusSlots(reconnected, environment, retained), retained);
  const changedCeo = companyCampusSlots({ ...reconnected, ceoAgentId: "worker-z" }, environment, retained);
  assert.equal(changedCeo.get("worker-z"), 0);
  assert.notEqual(changedCeo.get("chief"), 0);
  assert.deepEqual(agents.map(agent => agent.deskIndex), [0, 1, 2]);
});
