import { validateEnvironmentDefinition, type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";

/** Test-only alternative to an overhead: separate solid markers leave the path open. */
export function withGroundedTransitionMarkers(source: WorldEnvironmentDefinition): WorldEnvironmentDefinition {
  const environment = structuredClone(source);
  environment.geometryPlacements = [
    ...environment.geometryPlacements,
    ...[5.25, 7.85].map((x, index) => ({
      id: `test-transition-marker-${index}`,
      position: [x, 0, -5.25] as const,
      rotationDegrees: 90 as const,
      pieces: [
        { offset: [0, .6, 0] as const, size: [.35, 1.2, .35] as const, color: 0x826b55 },
        { offset: [0, 1.3, 0] as const, size: [.45, .2, .45] as const, color: 0xb69b77 },
      ],
    })),
  ];
  validateEnvironmentDefinition(environment);
  return environment;
}
