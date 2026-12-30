import { validateEnvironmentDefinition, type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";
import { openCourtTrial } from "./open-court-trial";
import { candidateCourtLayout } from "./campus-review-layout";

/** Unapproved, non-selectable study of the real campus and its owned transition. */
export function engineeringCourtStudy(source: WorldEnvironmentDefinition, reviewFootprints = false): WorldEnvironmentDefinition {
  const environment = openCourtTrial(source);
  const transition = environment.rearTransitions![0]!;
  transition.ground.minZ = -10.4;
  transition.groundColor = 0xb9ae91;
  environment.geometryPlacements = environment.geometryPlacements.filter(item =>
    !item.id.startsWith("open-court-pier-") && item.id !== "open-court-lantern" &&
    !item.id.startsWith("engineering-courtyard-"));
  environment.localLights = environment.localLights.filter(item => item.id !== "open-court-lantern-light" &&
    !item.id.startsWith("engineering-courtyard-"));
  const deskPositions = new Map<number, [number, number]>([
    [5, [4.65, -.8]], [7, [6.45, -.25]], [9, [8.2, -.8]],
    [11, [4.65, 1.9]], [13, [6.45, 2.45]], [15, [8.2, 1.9]],
  ]);
  environment.desks = environment.desks.map(desk => {
    const position = deskPositions.get(desk.slot);
    return position ? { ...desk, position: { x: position[0], z: position[1] } } : desk;
  });
  environment.geometryPlacements = [...environment.geometryPlacements,
    ...[4.2, 8.4].map((x, index) => ({
      id: `court-study-side-${index}`, groundOwnerId: transition.id, position: [x, 0, -8.6] as const,
      pieces: [
        { offset: [0, .13, 0] as const, size: [.5, .26, 2.5] as const, color: 0xb6a78f },
        { offset: [0, .4, 0] as const, size: [.42, .3, 2.38] as const, color: 0x536d59 },
        ...(index === 0 ? [{ offset: [0, .88, -.95] as const, size: [.2, 1.7, .2] as const, color: 0x3e4945 }] : []),
        ...(index === 0 ? [
          { offset: [0, .88, .95] as const, size: [.2, 1.7, .2] as const, color: 0x3e4945 },
          { offset: [0, 1.78, 0] as const, size: [.34, .12, 2.1] as const, color: 0x57483c },
        ] : []),
      ],
    })),
    ...(!reviewFootprints ? [{
      id: "court-study-garden-seat", groundOwnerId: transition.id,
      pieces: [
        { offset: [0, .25, 0] as const, size: [2.4, .5, .62] as const, color: 0xa6977f },
        { offset: [0, .53, 0] as const, size: [2.48, .08, .68] as const, color: 0xd0bea0 },
        { offset: [0, .64, 0] as const, size: [1.9, .14, .4] as const, color: 0x718475 },
      ],
      position: [6.25, 0, -9.83] as const,
    }] : (["tree", "screen"] as const).map(kind => ({
      id: `review-${kind}-footprint`, groundOwnerId: transition.id,
      position: [candidateCourtLayout[kind].baseX, 0, candidateCourtLayout[kind].baseZ] as const,
      pieces: [
        { offset: [0, .16, 0] as const,
          size: [candidateCourtLayout[kind].width, .32, candidateCourtLayout[kind].depth] as const, color: 0x9b8e76 },
        { offset: [0, .33, 0] as const,
          size: [candidateCourtLayout[kind].width - .1, .06, candidateCourtLayout[kind].depth - .1] as const, color: 0x526d50 },
      ],
    }))),
    ...[4.75, 8.15].map((x, index) => ({
      id: `court-study-rear-light-${index}`, groundOwnerId: transition.id, position: [x, 0, -8.1] as const,
      pieces: [
        { offset: [0, .45, 0] as const, size: [.24, .9, .24] as const, color: 0x424943 },
        { offset: [0, 1.05, 0] as const, size: [.33, .3, .33] as const, color: 0xffc987, emissive: 0xffaa52, intensity: .65 },
        { offset: [0, 1.23, 0] as const, size: [.39, .08, .39] as const, color: 0x424943 },
      ],
    })),
    ...[4.65, 8].map((x, index) => ({
      id: `court-study-lamp-${index}`, position: [x, 0, -5.95] as const,
      pieces: [
        { offset: [0, .3, 0] as const, size: [.22, .6, .22] as const, color: 0x424943 },
        { offset: [0, .72, 0] as const, size: [.28, .3, .28] as const, color: 0xffc987, emissive: 0xffaa52, intensity: .5 },
        { offset: [0, .9, 0] as const, size: [.34, .08, .34] as const, color: 0x424943 },
      ],
    })),
  ];
  environment.localLights = [...environment.localLights, ...[4.65, 8].map((x, index) => ({
    id: `court-study-light-${index}`, position: [x, .78, -6.25] as const,
    color: 0xffc885, intensity: 1.4, distance: 6, decay: 2, nightBoost: 2,
  })), ...[4.75, 8.15].map((x, index) => ({
    id: `court-study-rear-glow-${index}`, groundOwnerId: transition.id, position: [x, 1.05, -8.1] as const,
    color: 0xffd49b, intensity: .65, distance: 5, decay: 2, nightBoost: 2,
  }))];
  validateEnvironmentDefinition(environment);
  return environment;
}
