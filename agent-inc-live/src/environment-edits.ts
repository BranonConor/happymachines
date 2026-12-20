import type { WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";

/** Return an environment draft with one window-light floor-pool dimension changed. */
export function withWindowLightPoolDimension(environment: WorldEnvironmentDefinition,
  axis: 0 | 1, value: number): WorldEnvironmentDefinition {
  if (!Number.isFinite(value) || value <= 0) return environment;
  const poolSize: [number, number] = [...environment.wall.window.sunlight.poolSize];
  poolSize[axis] = value;
  return { ...environment, wall: { ...environment.wall, window: { ...environment.wall.window,
    sunlight: { ...environment.wall.window.sunlight, poolSize } } } };
}
