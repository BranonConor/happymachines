import { loadEnvironmentDefinition, type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";
import campusContent from "../../agent-inc/game/environments/happymachines.campus.json";

/** Synthetic art-direction fixture; it is not a selectable or persisted room pack. */
export function livingCampusDraft(): WorldEnvironmentDefinition {
  const source = loadEnvironmentDefinition(campusContent);
  const deskPositions = [
    [-8, -7], [-5.7, -7], [-8, -4.8], [-5.7, -4.8],
    [3.8, -7], [-4.1, 5], [6, -7], [-1.8, 5.2], [8.2, -7], [0.5, 5.4],
    [3.8, -4.8], [-3.5, 7.3], [6, -4.8], [-1.1, 7.5], [8.2, -4.8], [1.3, 7.4],
  ];
  const plantPositions = [[-1.5, 0], [8.7, 0.5], [-9, 8.5], [9, 8.5], [-9.3, -8.3], [9.3, -8.3]];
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
      affordances: zone.affordances.map(item => ({ ...item, approach: { x: 4.1, z: 3.5 } })),
    };
  });
  return {
    ...source,
    rearTransitions: undefined,
    room: { ...source.room, halfWidth: 11, back: -10, front: 10 },
    defaultDeskCount: 16,
    desks: source.desks.map((desk, index) => ({
      ...desk, position: { x: deskPositions[index]![0]!, z: deskPositions[index]![1]! },
    })),
    plants: source.plants.map((plant, index) => ({
      ...plant, position: { x: plantPositions[index]![0]!, z: plantPositions[index]![1]! },
    })),
    geometryPlacements: [{
      id: "courtyard-landmark-plinth", position: [-1.5, 0, 0],
      pieces: [
        { offset: [-2, 0.18, 0], size: [0.25, 0.36, 2.6], color: 0xb5a991 },
        { offset: [2, 0.18, 0], size: [0.25, 0.36, 2.6], color: 0xb5a991 },
        { offset: [0, 0.18, -1.18], size: [3.8, 0.36, 0.25], color: 0xb5a991 },
        { offset: [0, 0.18, 1.18], size: [3.8, 0.36, 0.25], color: 0xb5a991 },
        { offset: [-2, 0.4, 0], size: [0.32, 0.08, 2.7], color: 0xd7cab0 },
        { offset: [2, 0.4, 0], size: [0.32, 0.08, 2.7], color: 0xd7cab0 },
        { offset: [0, 0.4, -1.18], size: [3.8, 0.08, 0.32], color: 0xd7cab0 },
        { offset: [0, 0.4, 1.18], size: [3.8, 0.08, 0.32], color: 0xd7cab0 },
        { offset: [-1.8, 1.42, -1.1], size: [0.16, 2.04, 0.16], color: 0x76553b },
        { offset: [1.8, 1.42, -1.1], size: [0.16, 2.04, 0.16], color: 0x76553b },
        { offset: [-1.8, 1.42, 1.1], size: [0.16, 2.04, 0.16], color: 0x76553b },
        { offset: [1.8, 1.42, 1.1], size: [0.16, 2.04, 0.16], color: 0x76553b },
        { offset: [0, 2.4, -1.1], size: [3.8, 0.16, 0.18], color: 0x94704d },
        { offset: [0, 2.4, 1.1], size: [3.8, 0.16, 0.18], color: 0x94704d },
        { offset: [-1.2, 2.47, 0], size: [0.12, 0.1, 2.3], color: 0xa57e58 },
        { offset: [-0.4, 2.47, 0], size: [0.12, 0.1, 2.3], color: 0xa57e58 },
        { offset: [0.4, 2.47, 0], size: [0.12, 0.1, 2.3], color: 0xa57e58 },
        { offset: [1.2, 2.47, 0], size: [0.12, 0.1, 2.3], color: 0xa57e58 },
        { offset: [1.55, 2.15, -1.08], size: [0.16, 0.2, 0.16], color: 0xe9c995 },
      ],
    }, {
      id: "engineering-shared-table", position: [5.4, 0, 6.3],
      pieces: [
        { offset: [0, 0.8, 0], size: [1.4, 0.15, 1.1], color: 0x94704d },
        { offset: [-0.5, 0.4, -0.35], size: [0.12, 0.8, 0.12], color: 0x39413f },
        { offset: [0.5, 0.4, -0.35], size: [0.12, 0.8, 0.12], color: 0x39413f },
        { offset: [-0.5, 0.4, 0.35], size: [0.12, 0.8, 0.12], color: 0x39413f },
        { offset: [0.5, 0.4, 0.35], size: [0.12, 0.8, 0.12], color: 0x39413f },
        { offset: [-0.28, 0.91, -0.15], size: [0.52, 0.07, 0.34], color: 0x4c716b },
        { offset: [-0.2, 0.98, -0.1], size: [0.42, 0.07, 0.28], color: 0xd2c1a0 },
      ],
    }, {
      id: "engineering-wall-shelf", position: [-6.4, 0, 4.1],
      pieces: [
        { offset: [0, 1.35, 0], size: [0.8, 0.08, 0.28], color: 0x94704d },
        { offset: [-0.24, 1.58, 0], size: [0.12, 0.38, 0.18], color: 0x547466 },
        { offset: [-0.08, 1.55, 0], size: [0.12, 0.32, 0.18], color: 0xb97862 },
        { offset: [0.08, 1.6, 0], size: [0.12, 0.42, 0.18], color: 0x89839d },
        { offset: [0.24, 1.55, 0], size: [0.12, 0.32, 0.18], color: 0xc9bda5 },
      ],
    }, ...[
      { id: "engineering-west-frame", x: -5.9, width: 2.2 },
      { id: "engineering-center-frame", x: 2.3, width: 1.4 },
      { id: "engineering-east-frame", x: 6.1, width: 1.8 },
    ].map(({ id, x, width }) => ({
      id, position: [x, 0, 3.1] as [number, number, number],
      pieces: [
        { offset: [0, 2.27, 0] as [number, number, number], size: [width, 0.14, 0.28] as [number, number, number], color: 0x39413f },
        { offset: [-width / 2 + 0.07, 1.13, 0] as [number, number, number], size: [0.14, 2.26, 0.28] as [number, number, number], color: 0x39413f },
        { offset: [width / 2 - 0.07, 1.13, 0] as [number, number, number], size: [0.14, 2.26, 0.28] as [number, number, number], color: 0x39413f },
      ],
    })), ...[-6].map((x, index) => ({
      id: `courtyard-bench-${index + 1}`, position: [x, 0, -1.4] as [number, number, number],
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
      position: { x: -1.7, z: 6.2 }, size: [6.8, 4.7],
      palette: { base: 0x465b56, border: 0x89958b, field: 0x607a70, weaveLight: 0x6a8379, weaveDark: 0x566e65 } },
    { ...source.loungeRugs[1]!, id: "engineering-lounge-rug",
      position: { x: 5.3, z: 7.3 }, size: [3.1, 3.3],
      palette: { base: 0x7f685c, border: 0xb69d8a, field: 0x9d8173, weaveLight: 0xb69d8a, weaveDark: 0x856b60 } }],
    floorLamps: [{ ...source.floorLamps[0]!, position: { x: 6.2, z: 7.4 } }],
    lounge: undefined, divider: undefined, coffee: undefined,
    localLights: [{ id: "engineering-light", position: [5.4, 1.8, 7.5], color: 0xffc478,
      intensity: 2.1, distance: 5, decay: 2, nightBoost: 3 },
    { id: "engineering-work-light", position: [-2.4, 2, 5.7], color: 0xffd09a,
      intensity: 2.4, distance: 4, decay: 2, nightBoost: 4.5 },
    { id: "engineering-review-light", position: [0.5, 2, 6.4], color: 0xffca88,
      intensity: 2, distance: 3.5, decay: 2, nightBoost: 4 },
    { id: "courtyard-lantern-light", position: [0.05, 2.15, -1.08], color: 0xffc782,
      intensity: 1.3, distance: 3.5, decay: 2, nightBoost: 3 }],
    daylight: source.daylight.map(frame => frame.time >= 0.79 || frame.time === 0
      ? { ...frame, ambient: Math.max(frame.ambient, 0.85), skyColor: 0x8193a6, bounceColor: 0xb5c0c3 }
      : frame.time === 0.67
        ? { ...frame, sunColor: 0xffcf8a, skyColor: 0xb5c9c4, bounceColor: 0xe6d6b2 }
        : frame),
    campus: {
      zones,
      connectors: [
        { id: "executive-to-research", fromZoneId: "executive-studio", toZoneId: "research-design-studio",
          from: { x: -2.5, z: -3.3 }, to: { x: 3.3, z: -3.3 } },
        { id: "executive-to-engineering", fromZoneId: "executive-studio", toZoneId: "engineering-studio",
          from: { x: -2.5, z: -3.3 }, to: { x: 4.1, z: 3.3 } },
      ],
    },
    spatialLayout: {
      groundColor: 0x71855f,
      surfaces: [
        { id: "executive-floor", bounds: { minX: -10, maxX: -2, minZ: -9, maxZ: -3 }, color: 0xffffff, material: "wood" },
        { id: "research-floor", bounds: { minX: 3, maxX: 10, minZ: -8.5, maxZ: -2.5 }, color: 0xe9e3ce, material: "wood" },
        { id: "engineering-floor", bounds: { minX: -7, maxX: 7, minZ: 3, maxZ: 9 }, color: 0xffffff, material: "wood" },
        { id: "garden-spine", bounds: { minX: 3.2, maxX: 5, minZ: -3, maxZ: 3 }, color: 0xc6b79c },
        { id: "garden-crossing", bounds: { minX: -4, maxX: 5, minZ: -3.8, maxZ: -2.4 }, color: 0xc6b79c },
        { id: "garden-research-path", bounds: { minX: 3, maxX: 5, minZ: -3, maxZ: -1.5 }, color: 0xb9a98e },
        { id: "garden-planter-terrace", bounds: { minX: -4, maxX: 1.2, minZ: -1.8, maxZ: 1.8 }, color: 0xb9ad91 },
        { id: "engineering-courtyard-apron", bounds: { minX: -6.8, maxX: 7, minZ: 1.85, maxZ: 3 }, color: 0xc8b89e },
        { id: "engineering-west-garden-walk", bounds: { minX: -7.2, maxX: -5.8, minZ: -2.4, maxZ: 1.85 }, color: 0xb8aa91 },
        { id: "engineering-east-garden-walk", bounds: { minX: 6.1, maxX: 7.3, minZ: -2.4, maxZ: 1.85 }, color: 0xb8aa91 },
        { id: "garden-west-terrace", bounds: { minX: -10, maxX: -7.2, minZ: 2.2, maxZ: 5.2 }, color: 0xa9997c },
        { id: "garden-east-terrace", bounds: { minX: 7.2, maxX: 10, minZ: 2.2, maxZ: 5.2 }, color: 0xa9997c },
      ],
      walls: [
        { id: "executive-rear", bounds: { minX: -10, maxX: -2, minZ: -9, maxZ: -8.8 }, height: 2.5, color: 0xe2d9c5,
          window: { width: 4, height: 1.2, sill: 0.8 } },
        { id: "research-rear", bounds: { minX: 3, maxX: 10, minZ: -8.5, maxZ: -8.3 }, height: 2.3, color: 0xcbd8cf,
          window: { width: 3.5, height: 1.1, sill: 0.8 } },
        { id: "engineering-rear", bounds: { minX: -7, maxX: -4.8, minZ: 3, maxZ: 3.2 }, height: 2.2, color: 0xe2d9c5,
          window: { width: 1.4, height: 1.45, sill: 0.42 } },
        { id: "engineering-courtyard-pier", bounds: { minX: 1.6, maxX: 3, minZ: 3, maxZ: 3.2 }, height: 2.2, color: 0xe2d9c5,
          window: { width: 0.7, height: 1.45, sill: 0.42 } },
        { id: "engineering-rear-east", bounds: { minX: 5.2, maxX: 7, minZ: 3, maxZ: 3.2 }, height: 2.2, color: 0xe2d9c5,
          window: { width: 1, height: 1.45, sill: 0.42 } },
        { id: "executive-side", bounds: { minX: -10, maxX: -9.8, minZ: -8.8, maxZ: -5.8 }, height: 1.8, color: 0xe2d9c5 },
        { id: "research-side", bounds: { minX: 9.8, maxX: 10, minZ: -8.3, maxZ: -5.8 }, height: 1.6, color: 0xcbd8cf },
        { id: "engineering-side", bounds: { minX: -7, maxX: -6.8, minZ: 3.2, maxZ: 7.2 }, height: 2.05, color: 0xe2d9c5 },
        { id: "engineering-side-east", bounds: { minX: 6.8, maxX: 7, minZ: 3.2, maxZ: 7.2 }, height: 2.05, color: 0xe2d9c5 },
      ],
      overheads: [{ id: "engineering-courtyard-lintel",
        bounds: { minX: -7, maxX: 7, minZ: 2.96, maxZ: 3.24 },
        bottom: 2.2, height: 0.14, color: 0x39413f }],
    },
  };
}
