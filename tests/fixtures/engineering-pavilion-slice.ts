import { campusSpatialProposal } from "./campus-spatial-proposals";
import type { WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";

/** Unapproved isolated CAMP-2 study; never loaded by a selectable environment. */
export function engineeringPavilionSlice(): WorldEnvironmentDefinition {
  const draft = campusSpatialProposal("lantern-court");
  draft.spatialLayout!.overheads = [
    { id: "slice-west-return-eave", bounds: { minX: -7, maxX: -6.75, minZ: 3.2, maxZ: 7.2 },
      bottom: 2.35, height: .2, color: 0x39413f },
    { id: "slice-east-return-eave", bounds: { minX: 6.75, maxX: 7, minZ: 3.2, maxZ: 7.2 },
      bottom: 2.7, height: .2, color: 0x76553b },
  ];
  draft.geometryPlacements = draft.geometryPlacements.filter(item =>
    (item.id !== "study-court-beacon" && !item.id.startsWith("engineering-")) || item.id === "engineering-shared-table");
  draft.plants = draft.plants.map((plant, index) => index === 0 ? { ...plant, position: { x: -1.5, z: -.2 } } : plant);
  draft.geometryPlacements = [...draft.geometryPlacements,
    {
      id: "slice-courtyard-garden", position: [-1.5, 0, -.2],
      pieces: [
        { offset: [0, .18, 0], size: [3.4, .36, 1.5], color: 0xb5a991 },
        { offset: [0, .4, 0], size: [3.1, .08, 1.2], color: 0x607a70 },
        { offset: [-1.55, 1.52, -.55], size: [.16, 2.25, .16], color: 0x76553b },
        { offset: [1.55, 1.52, -.55], size: [.16, 2.25, .16], color: 0x76553b },
        { offset: [0, 2.7, -.55], size: [3.25, .15, .2], color: 0x76553b },
        { offset: [0, 2.88, -.55], size: [2.4, .13, .32], color: 0xa57e58 },
        { offset: [0, 2.48, -.55], size: [.4, .35, .3], color: 0xe9c995 },
      ],
    },
    ...[-6.65, -1.65, -.35, 6.65].map((x, index) => ({
      id: `slice-workshop-post-${index}`, position: [x, 0, 3.12] as [number, number, number],
      pieces: [
        { offset: [0, 1.12, 0] as [number, number, number], size: [.16, 2.24, .18] as [number, number, number], color: 0x39413f },
        { offset: [0, .14, 0] as [number, number, number], size: [.32, .28, .32] as [number, number, number], color: 0xb5a991 },
      ],
    })),
    ...[-5.7, 5.7].map((x, index) => ({
      id: `slice-wall-lantern-${index}`, position: [x, 0, 3.35] as [number, number, number],
      pieces: [
        { offset: [0, 1.72, 0] as [number, number, number], size: [.27, .42, .2] as [number, number, number], color: 0x76553b },
        { offset: [0, 1.72, .12] as [number, number, number], size: [.19, .3, .04] as [number, number, number], color: 0xe9c995 },
      ],
    })),
  ];
  draft.localLights = [...draft.localLights.filter(light => light.id !== "courtyard-lantern-light"),
    { id: "slice-courtyard-lantern", position: [-1.5, 2.4, -.4], color: 0xffc782,
      intensity: .65, distance: 4, decay: 2, nightBoost: 2 },
    ...[-5.7, 5.7].map((x, index) => ({
      id: `slice-workshop-light-${index}`, position: [x, 1.72, 3.6] as [number, number, number],
      color: 0xffc782, intensity: .55, distance: 4, decay: 2, nightBoost: 2,
    })),
  ];
  return draft;
}
