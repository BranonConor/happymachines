import type { WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";

export type EnvironmentWindowScope = "live" | "classic";

function windowLayout(environment: WorldEnvironmentDefinition, scope: EnvironmentWindowScope) {
  return scope === "live"
    ? { centers: environment.wall.windowCenters, halfWidth: environment.room.halfWidth,
      openingHalfWidth: environment.wall.window.openingHalfWidth }
    : { centers: environment.gameScene.wall.windowCenters, halfWidth: environment.gameScene.room.halfWidth,
      openingHalfWidth: environment.wall.window.openingHalfWidth };
}

function withWindowCenters(environment: WorldEnvironmentDefinition, scope: EnvironmentWindowScope,
  centers: readonly number[]): WorldEnvironmentDefinition {
  return scope === "live"
    ? { ...environment, wall: { ...environment.wall, windowCenters: centers } }
    : { ...environment, gameScene: { ...environment.gameScene,
      wall: { ...environment.gameScene.wall, windowCenters: centers } } };
}

/** Move one authored window along its wall without crossing another opening or room edge. */
export function moveEnvironmentWindow(environment: WorldEnvironmentDefinition, scope: EnvironmentWindowScope,
  index: number, requestedCenter: number): WorldEnvironmentDefinition {
  const layout = windowLayout(environment, scope);
  if (!Number.isInteger(index) || index < 0 || index >= layout.centers.length || !Number.isFinite(requestedCenter)) return environment;
  const center = Math.max(-layout.halfWidth + layout.openingHalfWidth,
    Math.min(layout.halfWidth - layout.openingHalfWidth, requestedCenter));
  const clearance = layout.openingHalfWidth * 2 + 0.2;
  if (layout.centers.some((other, otherIndex) => otherIndex !== index && Math.abs(other - center) < clearance)) return environment;
  const centers = [...layout.centers];
  centers[index] = center;
  return withWindowCenters(environment, scope, centers);
}

/** Add an opening at the nearest clear wall position. Return the original draft when full. */
export function addEnvironmentWindow(environment: WorldEnvironmentDefinition,
  scope: EnvironmentWindowScope): WorldEnvironmentDefinition {
  const layout = windowLayout(environment, scope);
  const clearance = layout.openingHalfWidth * 2 + 0.2;
  const edge = layout.openingHalfWidth;
  const steps = Math.floor((layout.halfWidth - edge) / 0.25);
  const candidates = Array.from({ length: steps * 2 + 1 }, (_, index) => {
    const offset = index === 0 ? 0 : Math.ceil(index / 2) * (index % 2 ? -0.25 : 0.25);
    return Math.max(-layout.halfWidth + edge, Math.min(layout.halfWidth - edge, offset));
  }).sort((a, b) => Math.abs(a) - Math.abs(b));
  const center = candidates.find(candidate => layout.centers.every(existing => Math.abs(existing - candidate) >= clearance));
  return center === undefined ? environment : withWindowCenters(environment, scope, [...layout.centers, center]);
}

/** Remove one authored opening while preserving every other room value. */
export function removeEnvironmentWindow(environment: WorldEnvironmentDefinition, scope: EnvironmentWindowScope,
  index: number): WorldEnvironmentDefinition {
  const layout = windowLayout(environment, scope);
  if (!Number.isInteger(index) || index < 0 || index >= layout.centers.length) return environment;
  return withWindowCenters(environment, scope, layout.centers.filter((_center, current) => current !== index));
}

/** Return an environment draft with one window-light floor-pool dimension changed. */
export function withWindowLightPoolDimension(environment: WorldEnvironmentDefinition,
  axis: 0 | 1, value: number): WorldEnvironmentDefinition {
  if (!Number.isFinite(value) || value <= 0) return environment;
  const poolSize: [number, number] = [...environment.wall.window.sunlight.poolSize];
  poolSize[axis] = value;
  return { ...environment, wall: { ...environment.wall, window: { ...environment.wall.window,
    sunlight: { ...environment.wall.window.sunlight, poolSize } } } };
}
