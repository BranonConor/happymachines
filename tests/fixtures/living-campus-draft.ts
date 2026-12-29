import { loadEnvironmentDefinition, type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";
import campusContent from "../../agent-inc/game/environments/happymachines.campus.json";

/** Synthetic art-direction fixture; it is not a selectable or persisted room pack. */
export function livingCampusDraft(): WorldEnvironmentDefinition {
  const source = loadEnvironmentDefinition(campusContent);
  const deskPositions = [
    [-8, -7], [-5.7, -7], [-8, -4.8], [-5.7, -4.8],
    [3.8, -7], [-4, 5], [6, -7], [-2, 5], [8.2, -7], [3.5, 5],
    [3.8, -4.8], [-3.15, 7.3], [6, -4.8], [-1.05, 7.3], [8.2, -4.8], [3.5, 7.3],
  ];
  const plantPositions = [[-8.7, 0.5], [8.7, 0.5], [-9, 8.5], [9, 8.5], [-9.3, -8.3], [9.3, -8.3]];
  const zones = source.campus!.zones.map(zone => {
    if (zone.id === "executive-studio") return {
      ...zone, bounds: { minX: -10, maxX: -2, minZ: -9, maxZ: -3 },
      affordances: zone.affordances.map(item => ({
        ...item, approach: item.kind === "handoff-point" ? { x: -3.4, z: -3.5 } : { x: -6, z: -4 },
      })),
    };
    if (zone.id === "research-design-studio") return {
      ...zone, bounds: { minX: 3, maxX: 10, minZ: -8.5, maxZ: -2.5 },
      affordances: zone.affordances.map(item => ({ ...item, approach: { x: 6, z: -3 } })),
    };
    return {
      ...zone, bounds: { minX: -7, maxX: 7, minZ: 3, maxZ: 9 },
      affordances: zone.affordances.map(item => ({ ...item, approach: { x: 0, z: 3.5 } })),
    };
  });
  return {
    ...source,
    room: { ...source.room, halfWidth: 11, back: -10, front: 10 },
    defaultDeskCount: 16,
    desks: source.desks.map((desk, index) => ({
      ...desk, position: { x: deskPositions[index]![0]!, z: deskPositions[index]![1]! },
    })),
    plants: [...source.plants.map((plant, index) => ({
      ...plant, position: { x: plantPositions[index]![0]!, z: plantPositions[index]![1]! },
    })), { ...source.plants[0]!, id: "courtyard-landmark", position: { x: 0, z: 0 }, size: 1.2 }],
    geometryPlacements: [{
      id: "courtyard-landmark-plinth", position: [0, 0, 0],
      pieces: [
        { offset: [-1, 0.05, 0], size: [0.2, 0.1, 2.2], color: 0xc9bda5 },
        { offset: [1, 0.05, 0], size: [0.2, 0.1, 2.2], color: 0xc9bda5 },
        { offset: [0, 0.05, -1], size: [1.8, 0.1, 0.2], color: 0xc9bda5 },
        { offset: [0, 0.05, 1], size: [1.8, 0.1, 0.2], color: 0xc9bda5 },
        { offset: [-0.95, 1.05, -0.85], size: [0.14, 2.1, 0.14], color: 0x806344 },
        { offset: [0.95, 1.05, -0.85], size: [0.14, 2.1, 0.14], color: 0x806344 },
        { offset: [-0.95, 1.05, 0.85], size: [0.14, 2.1, 0.14], color: 0x806344 },
        { offset: [0.95, 1.05, 0.85], size: [0.14, 2.1, 0.14], color: 0x806344 },
        { offset: [0, 2.1, -0.85], size: [2.05, 0.14, 0.16], color: 0xa77c50 },
        { offset: [0, 2.1, 0.85], size: [2.05, 0.14, 0.16], color: 0xa77c50 },
        { offset: [-0.95, 2.1, 0], size: [0.14, 0.14, 1.8], color: 0xa77c50 },
        { offset: [0.95, 2.1, 0], size: [0.14, 0.14, 1.8], color: 0xa77c50 },
        { offset: [-0.65, 2.18, 0], size: [0.12, 0.1, 1.85], color: 0xa77c50 },
        { offset: [0, 2.18, 0], size: [0.12, 0.1, 1.85], color: 0xa77c50 },
        { offset: [0.65, 2.18, 0], size: [0.12, 0.1, 1.85], color: 0xa77c50 },
      ],
    }, {
      id: "engineering-shared-table", position: [5.4, 0, 6.3],
      pieces: [
        { offset: [0, 0.8, 0], size: [1.4, 0.15, 1.1], color: 0x94704d },
        { offset: [-0.5, 0.4, -0.35], size: [0.12, 0.8, 0.12], color: 0x39413f },
        { offset: [0.5, 0.4, -0.35], size: [0.12, 0.8, 0.12], color: 0x39413f },
        { offset: [-0.5, 0.4, 0.35], size: [0.12, 0.8, 0.12], color: 0x39413f },
        { offset: [0.5, 0.4, 0.35], size: [0.12, 0.8, 0.12], color: 0x39413f },
      ],
    }, {
      id: "engineering-wall-shelf", position: [-6.4, 0, 3.24],
      pieces: [
        { offset: [0, 1.35, 0], size: [0.8, 0.08, 0.28], color: 0x94704d },
        { offset: [-0.24, 1.58, 0], size: [0.12, 0.38, 0.18], color: 0x547466 },
        { offset: [-0.08, 1.55, 0], size: [0.12, 0.32, 0.18], color: 0xb97862 },
        { offset: [0.08, 1.6, 0], size: [0.12, 0.42, 0.18], color: 0x89839d },
        { offset: [0.24, 1.55, 0], size: [0.12, 0.32, 0.18], color: 0xc9bda5 },
      ],
    }, ...[-8.4, 8.4].map((x, index) => ({
      id: `courtyard-bench-${index + 1}`, position: [x, 0, 3.8] as [number, number, number],
      pieces: [
        { offset: [0, 0.48, 0] as [number, number, number], size: [1.8, 0.12, 0.55] as [number, number, number], color: 0x94704d },
        { offset: [-0.65, 0.24, 0] as [number, number, number], size: [0.12, 0.48, 0.42] as [number, number, number], color: 0x39413f },
        { offset: [0.65, 0.24, 0] as [number, number, number], size: [0.12, 0.48, 0.42] as [number, number, number], color: 0x39413f },
      ],
    }))], spritePlacements: [{
      ...source.spritePlacements[1]!, position: [-6, 0.065, 8.3],
    }, {
      id: "engineering-reference-shelf", assetId: "studio-bookcase-review-01", source: "catalog",
      position: [5.8, 0.065, 4.3], size: [1.2, 1.9], castsShadow: true,
      contact: { size: [0.8, 0.35], y: 0.065, opacity: 0.45 },
    }, {
      id: "engineering-conversation-sofa", assetId: "studio-lounge-sofa-review-01", source: "catalog",
      position: [5.5, 0.065, 8.5], size: [2.4, 1.35], castsShadow: true,
      contact: { size: [1.8, 0.45], y: 0.065, opacity: 0.4 },
    }], loungeRugs: [{ ...source.loungeRugs[1]!, id: "engineering-work-rug",
      position: { x: -3, z: 6.2 }, size: [4.5, 4.7],
      palette: { base: 0x465b56, border: 0x89958b, field: 0x607a70, weaveLight: 0x6a8379, weaveDark: 0x566e65 } }],
    floorLamps: [{ ...source.floorLamps[0]!, position: { x: 8.4, z: 6.7 } }],
    lounge: undefined, divider: undefined, coffee: undefined,
    localLights: [{ id: "engineering-light", position: [6, 2.2, 8.3], color: 0xffce8a,
      intensity: 1.2, distance: 5, decay: 2, nightBoost: 1.4 },
    { id: "engineering-work-light", position: [-3, 2.3, 5], color: 0xffd9a1,
      intensity: 1.6, distance: 5, decay: 2, nightBoost: 3 },
    { id: "engineering-review-light", position: [3.7, 2.3, 6.2], color: 0xffd9a1,
      intensity: 1.5, distance: 5, decay: 2, nightBoost: 3 }],
    daylight: source.daylight.map(frame => frame.time >= 0.79 || frame.time === 0
      ? { ...frame, ambient: Math.max(frame.ambient, 1.05), skyColor: 0x8193a6, bounceColor: 0xb5c0c3 }
      : frame.time === 0.67
        ? { ...frame, sunColor: 0xffcf8a, skyColor: 0xb5c9c4, bounceColor: 0xe6d6b2 }
        : frame),
    campus: {
      zones,
      connectors: [
        { id: "executive-to-research", fromZoneId: "executive-studio", toZoneId: "research-design-studio",
          from: { x: -2.5, z: -3.3 }, to: { x: 3.3, z: -3.3 } },
        { id: "executive-to-engineering", fromZoneId: "executive-studio", toZoneId: "engineering-studio",
          from: { x: -2.5, z: -3.3 }, to: { x: 0, z: 3.3 } },
      ],
    },
    spatialLayout: {
      groundColor: 0x71855f,
      surfaces: [
        { id: "executive-floor", bounds: { minX: -10, maxX: -2, minZ: -9, maxZ: -3 }, color: 0xffffff, material: "wood" },
        { id: "research-floor", bounds: { minX: 3, maxX: 10, minZ: -8.5, maxZ: -2.5 }, color: 0xe9e3ce, material: "wood" },
        { id: "engineering-floor", bounds: { minX: -7, maxX: 7, minZ: 3, maxZ: 9 }, color: 0xffffff, material: "wood" },
        { id: "garden-spine", bounds: { minX: -2, maxX: 2, minZ: -3, maxZ: 3 }, color: 0xc6b79c },
        { id: "garden-crossing", bounds: { minX: -4, maxX: 4, minZ: -3.8, maxZ: -2.4 }, color: 0xc6b79c },
        { id: "garden-research-path", bounds: { minX: 3, maxX: 5, minZ: -3, maxZ: -1.5 }, color: 0xb9a98e },
        { id: "garden-west-terrace", bounds: { minX: -10, maxX: -7.2, minZ: 2.2, maxZ: 5.2 }, color: 0xa9997c },
        { id: "garden-east-terrace", bounds: { minX: 7.2, maxX: 10, minZ: 2.2, maxZ: 5.2 }, color: 0xa9997c },
      ],
      walls: [
        { id: "executive-rear", bounds: { minX: -10, maxX: -2, minZ: -9, maxZ: -8.8 }, height: 2.5, color: 0xe2d9c5,
          window: { width: 4, height: 1.2, sill: 0.8 } },
        { id: "research-rear", bounds: { minX: 3, maxX: 10, minZ: -8.5, maxZ: -8.3 }, height: 2.3, color: 0xcbd8cf,
          window: { width: 3.5, height: 1.1, sill: 0.8 } },
        { id: "engineering-rear", bounds: { minX: -7, maxX: -2, minZ: 3, maxZ: 3.2 }, height: 2.2, color: 0xe2d9c5,
          window: { width: 2.7, height: 1, sill: 0.7 } },
        { id: "engineering-rear-east", bounds: { minX: 2, maxX: 7, minZ: 3, maxZ: 3.2 }, height: 2.2, color: 0xe2d9c5,
          window: { width: 2.7, height: 1, sill: 0.7 } },
        { id: "executive-side", bounds: { minX: -10, maxX: -9.8, minZ: -8.8, maxZ: -5.8 }, height: 1.8, color: 0xe2d9c5 },
        { id: "research-side", bounds: { minX: 9.8, maxX: 10, minZ: -8.3, maxZ: -5.8 }, height: 1.6, color: 0xcbd8cf },
        { id: "engineering-side", bounds: { minX: -7, maxX: -6.8, minZ: 3.2, maxZ: 6 }, height: 1.4, color: 0xe2d9c5 },
        { id: "engineering-side-east", bounds: { minX: 6.8, maxX: 7, minZ: 3.2, maxZ: 6 }, height: 1.4, color: 0xe2d9c5 },
      ],
    },
  };
}
