import { writeFile } from "node:fs/promises";
import { ENVIRONMENT_ASSET_REGISTRY } from "../agent-inc/game/asset-registry";
import { loadEnvironmentDefinition, validateEnvironmentAssetReferences, validateEnvironmentDefinition } from "../agent-inc/game/environment-content";
import { environmentNavigationIssues } from "../agent-inc/game/live-layout";
import campusContent from "../agent-inc/game/environments/happymachines.company-campus.json";

const source = loadEnvironmentDefinition(campusContent);
const offices = [
  { id: "ceo-office", label: "CEO", department: "executive",
    bounds: { minX: 4.5, maxX: 8.3, minZ: 3.3, maxZ: 5.7 }, approach: { x: 5, z: 3.7 }, points: [[6.4, 5.25]] },
  { id: "product-office", label: "Product", department: "product",
    bounds: { minX: -2.7, maxX: 2.7, minZ: -7.8, maxZ: -4.3 }, approach: { x: 0, z: -4.4 },
    points: [[-1.6, -6.1], [-.8, -5.2], [0, -6.1], [.8, -5.2], [1.6, -6.1]] },
  { id: "design-office", label: "Design", department: "design",
    bounds: { minX: 3.4, maxX: 8.9, minZ: -4, maxZ: .6 }, approach: { x: 8.5, z: .2 },
    points: [[4.5, -2.9], [6.1, -3], [7.7, -2.9], [5.1, -.6], [7.1, -.6]] },
  { id: "engineering-office", label: "Engineering", department: "engineering",
    bounds: { minX: -9.3, maxX: -2.9, minZ: -5.8, maxZ: -.3 }, approach: { x: -3.2, z: -.5 },
    points: [[-8.1, -4.4], [-6.1, -4.4], [-4.3, -4.4], [-8.1, -1.6], [-6.1, -1.6], [-4.3, -1.6]] },
] as const;
const desks = offices.flatMap(office => office.points.map(([x, z]) => ({ x, z }))).map((position, slot) => ({
  ...source.desks[slot]!,
  id: `living-company-desk-${String(slot + 1).padStart(2, "0")}`,
  slot, position, footprint: { offset: [0, -.3] as [number, number], size: [.25, .25] as [number, number] },
}));
let cursor = 0;
const zones = offices.map(office => {
  const workstationIds = desks.slice(cursor, cursor + office.points.length).map(desk => desk.id);
  cursor += office.points.length;
  return {
    id: office.id, label: office.label, departmentIds: [office.department], bounds: office.bounds, workstationIds,
    affordances: [{ id: `${office.id}-workstations`, kind: "workstation" as const, workstationIds,
      approach: office.approach, capacity: workstationIds.length, supportedActions: ["work", "talk", "review"] as ("work" | "talk" | "review")[] }],
  };
});
const environment = {
  ...source,
  id: "happymachines.living-company", name: "Living Company",
  room: { ...source.room, halfWidth: 10.6, back: -8.7, front: 8.7 },
  desks, defaultDeskCount: 16,
  plants: [], geometryPlacements: [], spritePlacements: [], localLights: [],
  camera: { ...source.camera, position: [19, 21.8, 28] as [number, number, number],
    target: [0, .8, 0] as [number, number, number] },
  spatialLayout: { groundColor: 0x6d8250, surfaces: [], walls: [] },
  campus: {
    zones,
    connectors: zones.slice(1).map(zone => ({
      id: `${zone.id}-connection`, fromZoneId: zones[0]!.id, toZoneId: zone.id,
      from: zones[0]!.affordances[0]!.approach, to: zone.affordances[0]!.approach,
    })),
  },
};
validateEnvironmentDefinition(environment);
validateEnvironmentAssetReferences(environment, ENVIRONMENT_ASSET_REGISTRY);
const issues = environmentNavigationIssues(environment);
if (issues.length) throw new Error(JSON.stringify(issues, null, 2));
await writeFile("agent-inc/game/environments/happymachines.living-company.json", `${JSON.stringify(environment, null, 2)}\n`);
