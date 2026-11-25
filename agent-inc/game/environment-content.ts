import type { Point } from "./simulation";

/** Stable, renderer-independent description of authored room content. */
export type WorldEnvironmentDefinition = {
  id: string;
  version: 1;
  name: string;
  room: { halfWidth: number; back: number; front: number; windowY: number };
  wall: {
    windowCenters: readonly number[];
    structuralSeams: readonly number[];
    sconceCenters: readonly number[];
    bookcaseCenters: readonly number[];
  };
  defaultDeskCount: number;
  desks: readonly Point[];
  workstation: WorkstationDefinition;
  coffee: { z: number; counter: { width: number; height: number; y: number } };
  divider: { x: number; startZ: number; endZ: number; aisleZ: number; plants: readonly Point[] };
  lounge: { rugX: number; z: number; sofaX: number; seatsPerWing: number; seats: readonly Point[] };
};

export type WorkstationTargetKind = "computer" | "chair";
export type WorkstationAffordance = "open-agent-computer" | "assign-desk";
export type WorkstationInteractionDefinition = {
  /** Semantic action offered by this surface; it is independent of rendering. */
  affordance: WorkstationAffordance;
};
export type WorkstationGroundingShadow = {
  /** Local [x, z] offset from the workstation origin. */
  offset: readonly [number, number];
  /** World-space [width, depth] for the existing soft contact shadow. */
  size: readonly [number, number];
  y?: number;
  opacity?: number;
};
export type WorkstationObjectDefinition = {
  id: "desk" | WorkstationTargetKind;
  assetId: "desk-full" | "chair-full" | "monitor-live";
  target?: WorkstationTargetKind;
  interaction?: WorkstationInteractionDefinition;
  groundingShadow?: WorkstationGroundingShadow;
  /** Local [x, y, z] offset from the authored workstation position. */
  offset: readonly [number, number, number];
  /** World-space width and height used by the current cutout renderer. */
  size: readonly [number, number];
  castsShadow?: boolean;
};
export type WorkstationDefinition = {
  id: string;
  objects: readonly WorkstationObjectDefinition[];
};

const baseDesks = [
  { x: -1, z: 0.15 }, { x: 0.85, z: 0.15 },
  { x: -2.35, z: 1.75 }, { x: 2.25, z: 1.75 },
] as const;

const extraDesks = [
  { x: -4.7, z: -0.35 }, { x: 4.7, z: -0.35 },
  { x: -6.8, z: -0.35 }, { x: 6.8, z: -0.35 },
  { x: -4.7, z: 1.65 }, { x: 4.7, z: 1.65 },
  { x: -6.8, z: 1.65 }, { x: 6.8, z: 1.65 },
  { x: -4.7, z: 3.65 }, { x: 4.7, z: 3.65 },
  { x: -6.8, z: 3.65 }, { x: 6.8, z: 3.65 },
] as const;

const rugX = 6.1;
const loungeZ = 5.65;
const seatsPerWing = 3;
const loungeSeats = [
  { x: -(rugX + 0.92), z: loungeZ }, { x: rugX + 0.92, z: loungeZ },
  { x: -rugX, z: loungeZ }, { x: rugX, z: loungeZ },
  { x: -(rugX - 0.92), z: loungeZ }, { x: rugX - 0.92, z: loungeZ },
  { x: -8.8, z: 5.95 }, { x: 8.8, z: 5.95 },
  { x: -4.18, z: 6.2 }, { x: 4.18, z: 6.2 },
  { x: -8.7, z: 4.1 }, { x: 8.7, z: 4.1 },
] as const;

/**
 * First content pack for the live office. Values intentionally match the
 * previous live-layout constants so adopting the definition does not change
 * the authored scene. Rendering, interaction, and agent work remain separate.
 */
export const LIVE_OFFICE_ENVIRONMENT: WorldEnvironmentDefinition = {
  id: "happymachines.office",
  version: 1,
  name: "HappyMachines Office",
  room: { halfWidth: 9.4, back: -6.4, front: 7.2, windowY: 1.72 },
  wall: {
    windowCenters: [-6.4, -2.05, 2.05, 6.4],
    structuralSeams: [-5.2, -3.2, -0.95, 0.95, 3.2, 5.2],
    sconceCenters: [-4.2, 4.2],
    bookcaseCenters: [-8.3, 8.3],
  },
  defaultDeskCount: baseDesks.length,
  desks: [...baseDesks, ...extraDesks],
  workstation: {
    id: "happymachines.standard-workstation",
    objects: [
      { id: "desk", assetId: "desk-full", offset: [0, 0.58, -0.56], size: [1.55, 1.23], castsShadow: true,
        groundingShadow: { offset: [0, -0.56], size: [1.24, 0.52] } },
      { id: "chair", assetId: "chair-full", target: "chair", interaction: { affordance: "assign-desk" },
        offset: [0.35, 0.49, 0.37], size: [0.66, 0.94], castsShadow: true,
        groundingShadow: { offset: [0.35, 0.37], size: [0.48, 0.32], opacity: 0.42 } },
      { id: "computer", assetId: "monitor-live", target: "computer", interaction: { affordance: "open-agent-computer" },
        offset: [-0.1, 1.14, -0.6], size: [0.88, 0.88] },
    ],
  },
  coffee: { z: -4.75, counter: { width: 3.12, height: 1.82, y: 0.92 } },
  divider: {
    x: 3.45, startZ: 0.25, endZ: 5.15, aisleZ: -1.05,
    plants: [{ x: -3, z: 5.55 }, { x: 3, z: 5.55 }],
  },
  lounge: { rugX, z: loungeZ, sofaX: rugX, seatsPerWing, seats: loungeSeats },
};

/** Fail early for malformed authored content while keeping the renderer fallback-free. */
export function validateEnvironmentDefinition(environment: WorldEnvironmentDefinition): void {
  if (!environment.id.trim() || !environment.name.trim()) throw new Error("Environment id and name are required.");
  const { room, desks, divider, lounge, wall } = environment;
  if (!(room.halfWidth > 0) || !(room.front > room.back) || !Number.isFinite(room.windowY)) {
    throw new RangeError(`Environment ${environment.id} has invalid room bounds.`);
  }
  if (!Number.isInteger(environment.defaultDeskCount) || environment.defaultDeskCount < 1 || environment.defaultDeskCount > desks.length ||
      !desks.length || desks.some(({ x, z }) => !Number.isFinite(x) || !Number.isFinite(z))) {
    throw new RangeError(`Environment ${environment.id} must define finite workstation positions.`);
  }
  const uniqueDeskPositions = new Set(desks.map(({ x, z }) => `${x},${z}`));
  if (uniqueDeskPositions.size !== desks.length) throw new RangeError(`Environment ${environment.id} has duplicate workstation positions.`);
  const wallCenters = [...wall.windowCenters, ...wall.structuralSeams, ...wall.sconceCenters, ...wall.bookcaseCenters];
  if (wallCenters.some(x => !Number.isFinite(x) || Math.abs(x) > room.halfWidth)) {
    throw new RangeError(`Environment ${environment.id} has wall fixtures outside its room bounds.`);
  }
  const workstationObjects = new Set(environment.workstation.objects.map((object) => object.id));
  if (!environment.workstation.id.trim() || !workstationObjects.has("desk") || !workstationObjects.has("chair") ||
      !workstationObjects.has("computer") ||
      workstationObjects.size !== environment.workstation.objects.length ||
      environment.workstation.objects.some((object) => !object.assetId.trim() ||
        (object.target !== undefined && object.id !== object.target) ||
        (object.target === undefined && object.interaction !== undefined) ||
        (object.target === "chair" && object.interaction?.affordance !== "assign-desk") ||
        (object.target === "computer" && object.interaction?.affordance !== "open-agent-computer") ||
        (object.groundingShadow !== undefined &&
          (object.groundingShadow.offset.some(coordinate => !Number.isFinite(coordinate)) ||
            object.groundingShadow.size.some(dimension => !Number.isFinite(dimension) || dimension <= 0) ||
            (object.groundingShadow.y !== undefined && !Number.isFinite(object.groundingShadow.y)) ||
            (object.groundingShadow.opacity !== undefined &&
              (!Number.isFinite(object.groundingShadow.opacity) || object.groundingShadow.opacity < 0 || object.groundingShadow.opacity > 1)))) ||
        object.offset.some((coordinate) => !Number.isFinite(coordinate)) ||
        object.size.some((dimension) => !Number.isFinite(dimension) || dimension <= 0))) {
    throw new RangeError(`Environment ${environment.id} has an incomplete or invalid workstation definition.`);
  }
  if (!(divider.endZ > divider.startZ) || !(lounge.seatsPerWing > 0) || lounge.seats.length < lounge.seatsPerWing * 2) {
    throw new RangeError(`Environment ${environment.id} has invalid divider or lounge definitions.`);
  }
}

/** Validate higher-level content against the renderer's registered low-level assets. */
export function validateEnvironmentAssetReferences(
  environment: WorldEnvironmentDefinition,
  availableAssetIds: readonly string[],
): void {
  const available = new Set(availableAssetIds);
  for (const object of environment.workstation.objects) {
    if (!available.has(object.assetId)) {
      throw new RangeError(`Environment ${environment.id} workstation object ${object.id} references unknown pixel asset ${object.assetId}.`);
    }
  }
}

export function workstationObject(id: WorkstationObjectDefinition["id"], definition = LIVE_OFFICE_ENVIRONMENT.workstation): WorkstationObjectDefinition {
  const object = definition.objects.find((candidate) => candidate.id === id);
  if (!object) throw new RangeError(`Workstation ${definition.id} is missing its ${id} object.`);
  return object;
}

validateEnvironmentDefinition(LIVE_OFFICE_ENVIRONMENT);
