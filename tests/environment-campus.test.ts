import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { validateEnvironmentDefinition } from "../agent-inc/game/environment-content.js";
import { environmentNavigationIssues } from "../agent-inc/game/live-layout.js";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs.js";

async function loadCampus() {
  const content = await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8");
  return loadEnvironmentPacks([{ fileName: "happymachines.campus.json", content }])[0]!;
}

test("campus draft maps all workstations to three connected functional zones", async () => {
  const campus = await loadCampus();
  const zones = campus.campus?.zones ?? [];
  assert.equal(zones.length, 3);
  assert.deepEqual([...new Set(zones.flatMap(zone => zone.workstationIds))].sort(),
    campus.desks.map(desk => desk.id).sort());
  assert.ok(zones.every(zone => zone.affordances.length && zone.departmentIds.length));
  assert.deepEqual(environmentNavigationIssues(campus), []);
});

test("campus schema rejects overlapping workstation ownership and unknown departments", async () => {
  const source = await loadCampus();
  const duplicateDesk = structuredClone(source);
  Object.assign(duplicateDesk.campus!.zones[1], {
    workstationIds: [...duplicateDesk.campus!.zones[1]!.workstationIds, "office-desk-01"],
  });
  assert.throws(() => validateEnvironmentDefinition(duplicateDesk), /invalid or duplicate campus zone/i);

  const unknownDepartment = structuredClone(source);
  Object.assign(unknownDepartment.campus!.zones[0], { departmentIds: ["untrusted-role"] });
  assert.throws(() => validateEnvironmentDefinition(unknownDepartment), /invalid or duplicate campus zone/i);
});
