import { writeFile } from "node:fs/promises";
import { loadEnvironmentDefinition, validateEnvironmentAssetReferences, validateEnvironmentDefinition } from "../agent-inc/game/environment-content";
import { ENVIRONMENT_ASSET_REGISTRY } from "../agent-inc/game/asset-registry";
import { environmentNavigationIssues } from "../agent-inc/game/live-layout";
import campusContent from "../agent-inc/game/environments/happymachines.campus.json";

const source = loadEnvironmentDefinition(campusContent);
const suites = [
  { id: "ceo-office", label: "CEO office", department: "executive", x: -12, z: -9, count: 1 },
  { id: "executive-suite", label: "Executive", department: "executive", x: -4, z: -9, count: 3 },
  { id: "research-suite", label: "Research", department: "research", x: 4, z: -9, count: 3 },
  { id: "design-suite", label: "Design", department: "design", x: 12, z: -9, count: 3 },
  { id: "engineering-suite", label: "Engineering", department: "engineering", x: -9, z: 8, count: 3 },
  { id: "quality-suite", label: "Quality", department: "quality", x: 0, z: 8, count: 2 },
  { id: "operations-suite", label: "Operations", department: "operations", x: 9, z: 8, count: 2 },
] as const;
const desks = suites.flatMap(suite => Array.from({ length: suite.count }, (_, index) => {
  const positions = suite.count === 1 ? [0] : suite.count === 2 ? [-1.15, 1.15] : [-2.15, 0, 2.15];
  return { suite, x: suite.x + positions[index]!, z: suite.z };
})).map(({ x, z }, slot) => ({
  ...source.desks[slot % source.desks.length]!,
  id: `company-desk-${String(slot + 1).padStart(2, "0")}`,
  slot, position: { x, z },
}));
let cursor = 0;
const zones = suites.map(suite => {
  const workstationIds = desks.slice(cursor, cursor + suite.count).map(desk => desk.id);
  cursor += suite.count;
  return {
    id: suite.id, label: suite.label, departmentIds: [suite.department],
    bounds: { minX: suite.x - 3.2, maxX: suite.x + 3.2, minZ: suite.z - 2.7, maxZ: suite.z + 2.7 },
    workstationIds,
    affordances: [{
      id: `${suite.id}-workstations`, kind: "workstation" as const, workstationIds,
      approach: { x: suite.x, z: suite.z + 2.2 }, capacity: suite.count,
      supportedActions: ["work", "talk", "review"] as ("work" | "talk" | "review")[],
    }],
  };
});
const floors = suites.map(suite => ({
  id: `${suite.id}-floor`, bounds: {
    minX: suite.x - 3.2, maxX: suite.x + 3.2, minZ: suite.z - 2.7, maxZ: suite.z + 2.7,
  }, color: 0xe7ddc6, material: "wood" as const,
}));
const surfaces = [
  ...floors,
  { id: "courtyard-rear-walk", bounds: { minX: -13.6, maxX: 13.6, minZ: -5.8, maxZ: -4.7 }, color: 0xc6b79c },
  { id: "courtyard-front-walk", bounds: { minX: -10.5, maxX: 10.5, minZ: 4, maxZ: 5.3 }, color: 0xc6b79c },
  { id: "courtyard-spine", bounds: { minX: -2.8, maxX: -.2, minZ: -4.7, maxZ: 4 }, color: 0xb9ad91 },
];
const plantPositions = [
  [-12, -4.3], [-5, -4.3], [5, -4.3], [12, -4.3],
  [-12, 3.2], [-5, 3.2], [5, 3.2], [12, 3.2],
];
const plants = plantPositions.map(([x, z], index) => ({
  ...source.plants[index % source.plants.length]!,
  id: `company-courtyard-plant-${index + 1}`, position: { x: x!, z: z! },
}));
const walls = suites.flatMap(suite => {
  const z = suite.z - 2.7;
  const frontRow = suite.z > 0;
  return [
    ...(frontRow ? [
      { id: `${suite.id}-rear-left`, bounds: { minX: suite.x - 3.2, maxX: suite.x - 1.45, minZ: z, maxZ: z + .18 }, height: 2.2, color: 0xe2d9c5 },
      { id: `${suite.id}-rear-right`, bounds: { minX: suite.x + 1.45, maxX: suite.x + 3.2, minZ: z, maxZ: z + .18 }, height: 2.2, color: 0xe2d9c5 },
    ] : [
      { id: `${suite.id}-rear`, bounds: { minX: suite.x - 3.2, maxX: suite.x + 3.2, minZ: z, maxZ: z + .18 }, height: 2.2, color: 0xe2d9c5,
        window: { width: 3.1, height: 1.1, sill: .8 } },
    ]),
    { id: `${suite.id}-west`, bounds: { minX: suite.x - 3.2, maxX: suite.x - 3.02, minZ: z + .18, maxZ: z + 2.1 }, height: 1.7, color: 0xe2d9c5 },
    { id: `${suite.id}-east`, bounds: { minX: suite.x + 3.02, maxX: suite.x + 3.2, minZ: z + .18, maxZ: z + 2.1 }, height: 1.7, color: 0xe2d9c5 },
  ];
});
const pergola = {
  id: "courtyard-landmark-plinth", position: [-1.5, 0, 0] as const,
  pieces: [
    { offset: [-2, .18, 0], size: [.25, .36, 2.6], color: 0xb5a991 },
    { offset: [2, .18, 0], size: [.25, .36, 2.6], color: 0xb5a991 },
    { offset: [0, .18, -1.18], size: [3.8, .36, .25], color: 0xb5a991 },
    { offset: [0, .18, 1.18], size: [3.8, .36, .25], color: 0xb5a991 },
    { offset: [-2, .4, 0], size: [.32, .08, 2.7], color: 0xd7cab0 },
    { offset: [2, .4, 0], size: [.32, .08, 2.7], color: 0xd7cab0 },
    { offset: [0, .4, -1.18], size: [3.8, .08, .32], color: 0xd7cab0 },
    { offset: [0, .4, 1.18], size: [3.8, .08, .32], color: 0xd7cab0 },
    { offset: [-1.8, 1.42, -1.1], size: [.16, 2.04, .16], color: 0x76553b },
    { offset: [1.8, 1.42, -1.1], size: [.16, 2.04, .16], color: 0x76553b },
    { offset: [-1.8, 1.42, 1.1], size: [.16, 2.04, .16], color: 0x76553b },
    { offset: [1.8, 1.42, 1.1], size: [.16, 2.04, .16], color: 0x76553b },
    { offset: [0, 2.4, -1.1], size: [3.8, .16, .18], color: 0x94704d },
    { offset: [0, 2.4, 1.1], size: [3.8, .16, .18], color: 0x94704d },
    ...[-1.2, -.4, .4, 1.2].map(x => ({ offset: [x, 2.47, 0], size: [.12, .1, 2.3], color: 0xa57e58 })),
    { offset: [1.55, 2.15, -1.08], size: [.16, .2, .16], color: 0xe9c995 },
  ].map(piece => ({ ...piece, offset: piece.offset as [number, number, number], size: piece.size as [number, number, number] })),
};
const environment = {
  ...source,
  id: "happymachines.company-campus", name: "Company courtyard",
  rearTransitions: undefined, lounge: undefined, divider: undefined, coffee: undefined,
  room: { ...source.room, halfWidth: 17, back: -13, front: 12 },
  defaultDeskCount: 16, desks,
  plants, spritePlacements: [], floorLamps: [], loungeRugs: [], localLights: [],
  geometryPlacements: [pergola],
  daylight: source.daylight.map(frame => frame.time >= .79 || frame.time === 0
    ? { ...frame, ambient: Math.max(frame.ambient, .85), skyColor: 0x8193a6, bounceColor: 0xb5c0c3 }
    : frame.time === .67
      ? { ...frame, sunColor: 0xffcf8a, skyColor: 0xb5c9c4, bounceColor: 0xe6d6b2 }
      : frame),
  campus: {
    zones,
    connectors: zones.slice(1).map(zone => ({
      id: `${zone.id}-connection`, fromZoneId: zones[0]!.id, toZoneId: zone.id,
      from: { x: zones[0]!.bounds.maxX - .2, z: zones[0]!.bounds.maxZ - .2 },
      to: { x: (zone.bounds.minX + zone.bounds.maxX) / 2,
        z: zone.bounds.maxZ < 0 ? zone.bounds.maxZ - .3 : zone.bounds.minZ + .3 },
    })),
  },
  spatialLayout: { groundColor: 0x71855f, surfaces, walls },
};
validateEnvironmentDefinition(environment);
validateEnvironmentAssetReferences(environment, ENVIRONMENT_ASSET_REGISTRY);
const issues = environmentNavigationIssues(environment);
if (issues.length) throw new Error(JSON.stringify(issues, null, 2));
await writeFile("agent-inc/game/environments/happymachines.company-campus.json", `${JSON.stringify(environment, null, 2)}\n`);
