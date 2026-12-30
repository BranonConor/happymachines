import { livingCampusDraft } from "./living-campus-draft";
import type { WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";

/** Design studies only: neither proposal is a selectable room or approved art. */
export function campusSpatialProposal(kind: "garden-court" | "lantern-court"): WorldEnvironmentDefinition {
  const draft = structuredClone(livingCampusDraft());
  const geometry = draft.geometryPlacements.filter(item => item.id !== "courtyard-landmark-plinth");
  const layout = draft.spatialLayout!;
  const engineering = draft.campus!.zones.find(zone => zone.id === "engineering-studio")!;
  if (kind === "garden-court") {
    geometry.push({
      id: "study-garden-island", position: [-1.5, 0, 0],
      pieces: [
        { offset: [0, .22, 0], size: [3.2, .44, 1.4], color: 0xb5a991 },
        { offset: [0, .47, 0], size: [2.9, .06, 1.1], color: 0x607a70 },
      ],
    });
    layout.surfaces = [...layout.surfaces,
      { id: "study-west-loop", bounds: { minX: -5.8, maxX: -4.3, minZ: -2.4, maxZ: 2.8 }, color: 0xc6b79c },
      { id: "study-plaza", bounds: { minX: -5.8, maxX: 5.1, minZ: 1.5, maxZ: 2.8 }, color: 0xc8b89e },
      { id: "study-workshop-veranda", bounds: { minX: -7, maxX: 7, minZ: 2.1, maxZ: 3 }, color: 0xd0bb9d, material: "wood" },
    ];
    layout.overheads = [{ id: "study-garden-canopy", bounds: { minX: -7, maxX: 7, minZ: 2.65, maxZ: 3.2 },
      bottom: 2.35, height: .16, color: 0x76553b }];
    engineering.label = "Engineering garden workshop";
  } else {
    geometry.push({
      id: "study-court-beacon", position: [-1.5, 0, 0],
      pieces: [
        { offset: [0, .2, 0], size: [1.1, .4, 1.1], color: 0xb5a991 },
        { offset: [0, 1.25, 0], size: [.24, 1.7, .24], color: 0x76553b },
        { offset: [0, 2.15, 0], size: [.65, .25, .65], color: 0xe9c995 },
      ],
    });
    draft.plants = draft.plants.map((plant, index) => index === 0 ? { ...plant, position: { x: -3.4, z: .1 } } : plant);
    layout.surfaces = [...layout.surfaces,
      { id: "study-diagonal-west", bounds: { minX: -5.8, maxX: -4.4, minZ: -2.4, maxZ: 2.8 }, color: 0xc6b79c },
      { id: "study-court-crossing", bounds: { minX: -5.8, maxX: 5.1, minZ: 1.5, maxZ: 2.8 }, color: 0xb9ad91 },
    ];
    layout.surfaces = layout.surfaces.flatMap(surface => surface.id !== "engineering-floor" ? [surface] : [
      { ...surface, id: "study-west-wing", bounds: { minX: -7, maxX: -1.5, minZ: 3, maxZ: 9 } },
      { ...surface, id: "study-east-wing", bounds: { minX: -.5, maxX: 7, minZ: 3, maxZ: 9 }, color: 0xe9e3ce },
      { id: "study-workshop-aisle", bounds: { minX: -1.5, maxX: -.5, minZ: 3, maxZ: 9 }, color: 0xc6b79c },
    ]);
    layout.overheads = [
      { id: "study-west-workshop-roof", bounds: { minX: -7, maxX: -1.5, minZ: 2.65, maxZ: 3.4 },
        bottom: 2.35, height: .2, color: 0x39413f },
      { id: "study-east-workshop-roof", bounds: { minX: -.5, maxX: 7, minZ: 2.65, maxZ: 3.4 },
        bottom: 2.7, height: .2, color: 0x76553b },
    ];
    engineering.label = "Engineering split workshop";
    const positions = new Map<number, [number, number]>([
      [5, [-4.9, 4.8]], [7, [-3, 5]], [9, [-4, 7.3]],
      [11, [1.1, 4.8]], [13, [3, 5]], [15, [1.8, 7.3]],
    ]);
    draft.desks = draft.desks.map(desk => {
      const position = positions.get(desk.slot);
      return position ? { ...desk, position: { x: position[0], z: position[1] } } : desk;
    });
  }
  draft.geometryPlacements = geometry;
  return draft;
}
