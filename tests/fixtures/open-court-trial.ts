import { validateEnvironmentDefinition, type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";

/** Unapproved isolated trial; content must pass the same validator as a room pack. */
export function openCourtTrial(source: WorldEnvironmentDefinition): WorldEnvironmentDefinition {
  const environment = structuredClone(source);
  const transition = environment.rearTransitions?.[0];
  if (!transition) throw new Error("Open court trial requires the engineering transition");
  transition.opening = { minX: 3.8, maxX: 8.8 };
  environment.wall.structuralSeams = environment.wall.structuralSeams.filter(x => x !== 5.2);
  environment.wall.sconceCenters = environment.wall.sconceCenters.filter(x => x !== 4.2);
  environment.wall.bookcases = environment.wall.bookcases.filter(item => item.id !== "office-bookcase-right");
  environment.geometryPlacements = [...environment.geometryPlacements,
    ...[4.4, 8.2].map((x, index) => ({
      id: `open-court-pier-${index}`, groundOwnerId: transition.id, position: [x, 0, -8.35] as const,
      pieces: [
        { offset: [0, .13, 0] as const, size: [.8, .26, .8] as const, color: 0x746e5f },
        { offset: [0, .82, 0] as const, size: [.38, 1.15, .38] as const, color: 0x765844 },
        { offset: [0, 1.47, 0] as const, size: [.58, .15, .58] as const, color: 0xb69b77 },
      ],
    })),
    {
      id: "open-court-lantern", position: [8.45, 0, -5.95] as const,
      pieces: [
        { offset: [0, .2, 0] as const, size: [.4, .4, .4] as const, color: 0x514b44 },
        { offset: [0, .66, 0] as const, size: [.14, .55, .14] as const, color: 0x6a5245 },
        { offset: [0, 1.04, 0] as const, size: [.35, .3, .35] as const, color: 0xffc878, emissive: 0xff9a42, intensity: .4 },
        { offset: [0, 1.24, 0] as const, size: [.44, .1, .44] as const, color: 0x514b44 },
      ],
    }];
  environment.localLights = [...environment.localLights, {
    id: "open-court-lantern-light", position: [8.45, 1.1, -6.25], color: 0xffc782,
    intensity: .65, distance: 4, decay: 2, nightBoost: 1.5,
  }];
  validateEnvironmentDefinition(environment);
  return environment;
}
