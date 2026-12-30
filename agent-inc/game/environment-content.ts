import liveOfficeContent from "./environments/happymachines.office.json";
import worldObjectCatalog from "./objects/catalog.json";
import type { Point } from "./geometry";
import { characterDefinitionById, hasCharacterDefinition } from "./character-definition-catalog";
import { hasCharacterAppearance } from "./character-appearance-content";
import { segmentShellWall } from "./shell-segmentation";
import type { CharacterPose, Facing, LiveNoticeActivity } from "./sprite-art";
import { isDepartmentId, type DepartmentId } from "../../shared/company-organization";
import { DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS, type WorkstationActivityKeywords,
  type WorkstationTaskActivity } from "../../shared/world-activity.js";
export { DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS, type WorkstationActivityKeywords, type WorkstationTaskActivity }
  from "../../shared/world-activity.js";

/** Stable, renderer-independent description of authored room content. */
export type EnvironmentPoint = Point;
/** Per-room camera controls; the renderer owns the camera math, while content owns its tuning. */
export type EnvironmentCameraInteraction = {
  zoom: { minimum: number; maximum: number; focused: number };
  pan: { sensitivity: readonly [number, number]; bounds: readonly [number, number] };
  focus: { horizontalOffset: number; panBounds: readonly [number, number] };
};
type EnvironmentCamera = {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  fieldOfView: number;
  /** Bounds the live-room directional shadow camera without changing its projection math. */
  shadowExtent: number;
  interaction: EnvironmentCameraInteraction;
  /** Optional, pixel-safe focus treatment used while following a coworker in the live room. */
  backgroundFocus?: { range: number; falloff: number; maxBlurPixels: number };
};
/** Presentation-only settings for the classic game scene. */
export type EnvironmentGameScene = {
  room: { halfWidth: number; back: number; front: number; windowY: number };
  /** Colors for structural details unique to the standalone game presentation. */
  surfaces: { floorBase: number; floorBoards: readonly number[]; floorEdge: number; trim: number };
  /** Optional standalone title-sign placement; omitted rooms can use their own identity. */
  titleSign?: { position: readonly [number, number, number]; size: readonly [number, number] } | null;
  /** Optional standalone-game focal prop. The renderer supplies its shared pixel-art form. */
  core?: { assetId: string; source?: "procedural" | "catalog"; variant?: number;
    position: EnvironmentPoint; label: string; glowColor: number; scale: number;
    form: {
      body: { offset: readonly [number, number, number]; size: readonly [number, number] };
      backing: { offset: readonly [number, number, number]; size: readonly [number, number]; tint: number };
      rug: { radius: number; thickness: number; centerYMultiplier: number; segments: number; color: number };
      glow: { intensity: number; distance: number; decay: number; height: number };
      labelOffset: readonly [number, number, number];
      contactShadow: { size: readonly [number, number]; y: number };
      specks: { count: number; start: readonly [number, number, number]; spacing: number; rowDepth: number; alternateHeight: number; size: number; color: number };
    } };
  /** Standalone counter geometry; the shared renderer uses this instead of scene-specific dimensions. */
  coffeeCounter?: { assetId: string; source?: "procedural" | "catalog"; variant?: number;
    position: EnvironmentPoint; width: number; height: number; y: number;
    contact: { width: number; depth: number };
    glow: { color: number; intensity: number; nightBoost: number; distance: number; decay: number;
      offset: readonly [number, number, number] } };
  /** Gradient colors for the standalone sky; lighting animation remains shared renderer behavior. */
  skyPalette: {
    upperNight: number; upperDay: number; horizonNight: number; horizonDay: number;
    coronaNight: number; coronaDay: number; warmth: number;
  };
  camera: EnvironmentCamera & { shadowExtent: number };
  floor: FloorSurfaceRecipe;
  wall: { windowCenters: readonly number[]; structuralSeams: readonly number[]; sconceCenters: readonly number[];
    /** Complete game-scene wall bookcases; when omitted, legacy room packs reposition live wall bookcases. */
    bookcases?: readonly WallBookcaseDefinition[];
    /** Legacy two-column positions retained for existing room packs. */
    bookcaseX?: readonly number[] };
  /** Standalone-game set dressing, separate from the live office's plant placements. */
  plants: readonly PlantPlacementDefinition[];
  /** Standalone-game sprite props, separate from the live office's authored placements. */
  spritePlacements: readonly EnvironmentSpritePlacement[];
  /** Simple composed geometry for props that do not need bespoke renderer behavior. */
  geometryPlacements: readonly EnvironmentGeometryPlacement[];
  /** Reusable room recipes can be shared by both live and standalone scene placements. */
  geometryRecipes?: readonly EnvironmentGeometryRecipe[];
};
/** The optional game-mode context station, authored independently from its simulation target. */
export type EnvironmentContextStation = {
  platform: { position: readonly [number, number, number]; size: readonly [number, number, number]; color: number };
  console: {
    assetId: string;
    source?: "procedural" | "catalog";
    variant?: number;
    position: readonly [number, number, number]; size: readonly [number, number];
    contact: { position: EnvironmentPoint; size: readonly [number, number]; y: number; opacity: number };
  };
  materials: readonly { assetId: string; variant?: number; position: readonly [number, number, number]; size: readonly [number, number];
    contact: { position: EnvironmentPoint; size: readonly [number, number]; y: number; opacity: number } }[];
  labelPosition: readonly [number, number, number];
  lockedLabelPosition: readonly [number, number, number];
};

/** A validation failure with a stable JSON path for authoring tools. */
export class EnvironmentContentValidationError extends RangeError {
  constructor(readonly path: string, message: string) {
    super(message);
    this.name = "EnvironmentContentValidationError";
  }
}

function invalidEnvironmentContent(path: string, message: string): never {
  throw new EnvironmentContentValidationError(path, message);
}

const finiteCameraNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function validSpriteContact(contact: EnvironmentSpritePlacement["contact"]): boolean {
  return contact === undefined || (!!contact && Array.isArray(contact.size) && contact.size.length === 2 &&
    contact.size.every(value => typeof value === "number" && Number.isFinite(value) && value > 0) &&
    typeof contact.y === "number" && Number.isFinite(contact.y) &&
    typeof contact.opacity === "number" && Number.isFinite(contact.opacity) && contact.opacity >= 0 && contact.opacity <= 1);
}

function validCameraInteraction(value: EnvironmentCameraInteraction | undefined): value is EnvironmentCameraInteraction {
  return !!value && !!value.zoom && [value.zoom.minimum, value.zoom.maximum, value.zoom.focused].every(finiteCameraNumber) &&
    value.zoom.minimum > 0 && value.zoom.maximum >= value.zoom.minimum &&
    value.zoom.focused >= value.zoom.minimum && value.zoom.focused <= value.zoom.maximum &&
    !!value.pan && Array.isArray(value.pan.sensitivity) && value.pan.sensitivity.length === 2 &&
    value.pan.sensitivity.every(item => finiteCameraNumber(item) && item > 0) && Array.isArray(value.pan.bounds) &&
    value.pan.bounds.length === 2 && value.pan.bounds.every(item => finiteCameraNumber(item) && item > 0) &&
    !!value.focus && finiteCameraNumber(value.focus.horizontalOffset) && Array.isArray(value.focus.panBounds) &&
    value.focus.panBounds.length === 2 && value.focus.panBounds.every(item => finiteCameraNumber(item) && item > 0);
}
/** Authored lighting over one normalized office day. Colors use Three.js hex values. */
export type EnvironmentDaylightKeyframe = {
  time: number;
  sun: number;
  ambient: number;
  lamp: number;
  warmth: number;
  sunColor: number;
  skyColor: number;
  bounceColor: number;
};
/** Environment-owned timing and motion for the shared day/night lighting sampler. */
export type EnvironmentDaylightMotion = {
  clockOffset: number;
  night: { morning: number; evening: number; transition: number; moonIntensity: number };
  sun: { phase: number; radius: number; baseY: number; arcStart: number; arcSpan: number; arcHeight: number };
};
/** Environment-owned surface colors; geometry and texture recipes stay shared. */
export type EnvironmentSurfacePalette = {
  floorBase: number;
  floorBoards: readonly number[];
  floorEdge: number;
  wall: number;
  wallEmissive: number;
  wallEmissiveIntensity: number;
  trim: number;
  wallCap: number;
  /** Optional woven lounge-rug colors. Older packs inherit the established office palette. */
  loungeRug?: EnvironmentLoungeRugPalette;
  /** Wall material overrides used by the app's global light and dark themes. */
  themes: {
    light: { wall: number; wallEmissive: number; wallEmissiveIntensity: number };
    dark: { wall: number; wallEmissive: number; wallEmissiveIntensity: number };
  };
};
export type EnvironmentLoungeRugPalette = { base: number; border: number; field: number; weaveLight: number; weaveDark: number };
/** Night and warmth colors layered over each room's authored daylight keys. */
export type EnvironmentLightingPalette = {
  moonDirect: number;
  moonAmbient: number;
  moonBounce: number;
  warmAmbient: number;
  nightFoliage: number;
  groundBounce: number;
  /** Accent used by the focus ring beneath the currently selected agent. */
  agentFocusHalo: number;
};
/** Static room light rig. The renderer animates these lights; each environment owns their look and placement. */
export type EnvironmentLightingRig = {
  ambient: { tint: number; intensityScale: number };
  hemisphere: { skyTint: number; groundTint: number; intensityScale: number };
  sun: { tint: number; intensityScale: number; position: readonly [number, number, number];
    nightPosition: readonly [number, number, number] };
  workstationFill: { color: number; intensityScale: number; distance: number; decay: number;
    position: readonly [number, number, number] };
};
/** Reusable, room-authored point lights; the shared renderer applies their night boost. */
export type EnvironmentPointLight = {
  id: string;
  groundOwnerId?: string;
  position: readonly [number, number, number];
  color: number;
  intensity: number;
  distance: number;
  decay: number;
  nightBoost?: number;
};
/** Room-authored response strengths used by the shared day/night renderer. */
export type EnvironmentLightingResponse = {
  directSunScale: number;
  directMoonScale: number;
  moonStrengthReference: number;
  nightSunReference: number;
  shadowSunReference: number;
  plantDaylightReference: number;
  sunSideReference: number;
  moonWindowBlend: number;
  moonAmbientBlend: number;
  foliageNightBlend: number;
  ambientIntensityScale: number;
  hemisphereIntensityScale: number;
  warmthBase: number;
  warmthNightReduction: number;
  sunShaftBlend: number;
  moonShaftBlend: number;
  sunPoolBlend: number;
  moonPoolBlend: number;
};
/** Parameters for the renderer's reusable wood-plank floor texture recipe. */
export type FloorSurfaceRecipe = {
  /** Shared renderer recipe selected by room content; omitted older packs keep the wood floor. */
  pattern?: "wood-plank" | "square-tile";
  /** Tile dimensions and grout spacing for the square-tile recipe. */
  tileSize?: readonly [number, number];
  groutWidth?: number;
  textureSize: readonly [number, number];
  rowHeight: number;
  rowStartOffsets: readonly [number, number];
  plankWidthMin: number;
  plankWidthVariation: number;
  planeInset: number;
  edgeHeight: number;
  /** Vertical placement of the visible floor surface above its structural base. */
  planeY: number;
  /** Height of the shared soft contact shade drawn over the floor. */
  shadeY: number;
  /** Default height for sprite contact shadows above the floor plane. */
  contactY: number;
};
export const DEFAULT_FLOOR_SHADE_Y = 0.047;
export const DEFAULT_FLOOR_PLANE_Y = 0.028;
export const DEFAULT_FLOOR_CONTACT_Y = 0.065;
export const DEFAULT_LOUNGE_RUG_PALETTE: EnvironmentLoungeRugPalette = {
  base: 0x615968,
  border: 0xe1c39c,
  field: 0x899d91,
  weaveLight: 0xacc0a5,
  weaveDark: 0x708a86,
} as const;
/** Rendered horizontal width of a standalone-scene plant per authored size unit. */
export const GAME_SCENE_PLANT_WIDTH_PER_SIZE = 1.44 * (109 / 117);
/** Stable link from placed room content to the shared sprite catalog. */
export type EnvironmentAssetReference = { assetId: string; variant: number };
/** Small optional idle motion shared by decorative sprites and characters. */
export type EnvironmentIdleMotion = { bobAmplitude: number; swayAmplitude: number; speed: number; phase?: number };
/** A reusable sprite placement for authored set dressing using a registered pixel asset. */
export type EnvironmentSpritePlacement = {
  id: string;
  assetId: string;
  /** Catalog sprites use the reviewed PNG catalog; omitted keeps the procedural renderer path. */
  source?: "procedural" | "catalog";
  variant?: number;
  position: readonly [number, number, number];
  size: readonly [number, number];
  flipX?: boolean;
  castsShadow?: boolean;
  contact?: { size: readonly [number, number]; y: number; opacity: number };
  /** Optional subtle motion; omitted keeps props perfectly still. */
  idleMotion?: EnvironmentIdleMotion;
  /** Optional, allowlisted action surface. Content can link to a desk or show safe descriptive text. */
  interaction?: SpriteInteractionDefinition;
};
/** A small, composed low-poly object built from colored box pieces. */
export type EnvironmentGeometryPlacement = {
  id: string;
  /** Explicit rear-transition ground owner for fixtures entirely outside the room. */
  groundOwnerId?: string;
  /** Optional reusable room recipe reference in authored content. */
  recipeId?: string;
  /** Center point of the composed object in room coordinates. */
  position: readonly [number, number, number];
  /** Clockwise quarter turns around the room's vertical axis; omitted keeps the authored default. */
  rotationDegrees?: 0 | 90 | 180 | 270;
  /** Optional safe, descriptive click target for composed props such as kiosks or exhibits. */
  interaction?: Extract<SpriteInteractionDefinition, { affordance: "inspect" }>;
  pieces: readonly {
    offset: readonly [number, number, number];
    size: readonly [number, number, number];
    color: number;
    emissive?: number;
    intensity?: number;
  }[];
};
/** Named, reusable box geometry authored once and referenced by any room placement. */
export type EnvironmentGeometryRecipe = {
  id: string;
  pieces: EnvironmentGeometryPlacement["pieces"];
};
/** World-space floor bounds for a composed fixture, including its quarter-turn rotation. */
export function rotateGeometryOffset(
  offset: readonly [number, number, number],
  rotationDegrees: 0 | 90 | 180 | 270 = 0,
): [number, number, number] {
  const radians = rotationDegrees * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const [x, y, z] = offset;
  return [x * cosine + z * sine, y, -x * sine + z * cosine];
}

export function geometryPlacementBounds(placement: EnvironmentGeometryPlacement) {
  const radians = (placement.rotationDegrees ?? 0) * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const corners = placement.pieces.flatMap(piece => {
    const halfWidth = piece.size[0] / 2;
    const halfDepth = piece.size[2] / 2;
    const [offsetX, , offsetZ] = rotateGeometryOffset(piece.offset, placement.rotationDegrees);
    const localCorners: readonly (readonly [number, number])[] = [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [halfWidth, halfDepth], [-halfWidth, halfDepth]];
    return localCorners
      .map(([x, z]) => ({
        x: placement.position[0] + offsetX + x * cosine + z * sine,
        z: placement.position[2] + offsetZ - x * sine + z * cosine,
      }));
  });
  return { minX: Math.min(...corners.map(point => point.x)), maxX: Math.max(...corners.map(point => point.x)),
    minZ: Math.min(...corners.map(point => point.z)), maxZ: Math.max(...corners.map(point => point.z)) };
}

export type EnvironmentFloorBounds = { minX: number; maxX: number; minZ: number; maxZ: number };
/** An owned ground extension and full-height opening in the legacy rear shell. */
export type EnvironmentRearTransition = {
  id: string;
  ownerZoneId: string;
  opening: { minX: number; maxX: number };
  ground: EnvironmentFloorBounds;
  groundColor: number;
};

/** Extend the rendered slab to overlap the legacy floor plane without a seam. */
export function rearTransitionGroundBounds(environment: WorldEnvironmentDefinition,
  transition: EnvironmentRearTransition): EnvironmentFloorBounds {
  const floorBack = -(environment.room.front - environment.room.back - environment.floor.planeInset) / 2;
  return { ...transition.ground, maxZ: Math.max(transition.ground.maxZ, floorBack + .001) };
}

/** The actual ground-level solids left on the existing rear boundary. */
export function rearShellSolidBounds(environment: WorldEnvironmentDefinition): EnvironmentFloorBounds[] {
  const transitions = environment.rearTransitions;
  if (!transitions?.length) return [];
  const { room } = environment;
  const halfDepth = Math.max(...environment.wall.sections
    .filter(section => section.centerY - section.height / 2 <= 0.1)
    .map(section => section.depth / 2), 0.1);
  return segmentShellWall({
    ownerId: "rear-shell",
    bounds: { minX: -room.halfWidth, maxX: room.halfWidth, minZ: room.back - halfDepth, maxZ: room.back + halfDepth,
      bottom: 0, top: 1 },
    openings: transitions.map(({ id, opening }) => ({ id, ...opening, bottom: 0, top: 1 })),
  }).map(({ minX, maxX, minZ, maxZ }) => ({ minX, maxX, minZ, maxZ }));
}
/** Optional outdoor ground and independent, walkable architectural surfaces. */
export type EnvironmentSpatialLayout = {
  groundColor: number;
  surfaces: readonly { id: string; bounds: EnvironmentFloorBounds; color: number; material?: "wood" }[];
  walls: readonly { id: string; bounds: EnvironmentFloorBounds; height: number; color: number;
    window?: { width: number; height: number; sill: number } }[];
  overheads?: readonly { id: string; bounds: EnvironmentFloorBounds; bottom: number; height: number; color: number }[];
};
export type EnvironmentCampusAffordanceKind =
  | "workstation" | "research-desk" | "design-table" | "review-station"
  | "meeting-table" | "handoff-point" | "lounge" | "arrival" | "standing";
export type EnvironmentCampusAction = "idle" | "work" | "read" | "talk" | "review" | "wait" | "cheer" | "handoff";
export type EnvironmentCampusAffordance = {
  id: string;
  kind: EnvironmentCampusAffordanceKind;
  workstationIds: readonly string[];
  approach: EnvironmentPoint;
  capacity: number;
  supportedActions: readonly EnvironmentCampusAction[];
};
export type EnvironmentCampusZone = {
  id: string;
  label: string;
  departmentIds: readonly DepartmentId[];
  bounds: EnvironmentFloorBounds;
  workstationIds: readonly string[];
  affordances: readonly EnvironmentCampusAffordance[];
};
export type EnvironmentCampusConnector = {
  id: string;
  fromZoneId: string;
  toZoneId: string;
  from: EnvironmentPoint;
  to: EnvironmentPoint;
};
export type EnvironmentCampus = {
  zones: readonly EnvironmentCampusZone[];
  connectors: readonly EnvironmentCampusConnector[];
};

/** Floor-space occupied by the coffee station's authored character-contact area. */
export function coffeeCounterFootprintBounds(coffee: NonNullable<WorldEnvironmentDefinition["coffee"]>): EnvironmentFloorBounds {
  const [width, depth] = coffee.contact.size;
  return {
    minX: coffee.position.x - width / 2,
    maxX: coffee.position.x + width / 2,
    minZ: coffee.position.z - depth / 2,
    maxZ: coffee.position.z + depth / 2,
  };
}

/**
 * Return the authored floor-space occupied by room content. Both the live
 * character router and the room editor use this list so placed objects are
 * treated consistently when agents move and when new content is positioned.
 */
export function environmentFloorObstacleBounds(environment: WorldEnvironmentDefinition): EnvironmentFloorBounds[] {
  return [
    ...environment.desks.map(workstationFootprintBounds),
    ...environment.plants.map(plantFootprintBounds),
    ...(environment.coffee ? [coffeeCounterFootprintBounds(environment.coffee)] : []),
    ...environment.floorLamps.map(({ position }) => ({
      minX: position.x - environment.floorLamp.base.size[0] / 2,
      maxX: position.x + environment.floorLamp.base.size[0] / 2,
      minZ: position.z - environment.floorLamp.base.size[2] / 2,
      maxZ: position.z + environment.floorLamp.base.size[2] / 2,
    })),
    ...(environment.lounge?.sofas ?? []).map(sofa => {
      const [offsetX, offsetZ] = sofa.groundingShadow.offset;
      const [width, depth] = sofa.groundingShadow.size;
      const x = sofa.position.x + offsetX;
      const z = sofa.position.z + offsetZ;
      return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
    }),
    ...environment.navigationObstacles.map(obstacle => {
      const [width, depth] = obstacle.size;
      return { minX: obstacle.position.x - width / 2, maxX: obstacle.position.x + width / 2,
        minZ: obstacle.position.z - depth / 2, maxZ: obstacle.position.z + depth / 2 };
    }),
    ...environment.geometryPlacements.map(geometryPlacementBounds),
    ...rearShellSolidBounds(environment),
    ...(environment.spatialLayout?.walls.map(wall => wall.bounds) ?? []),
    ...environment.spritePlacements.flatMap(({ position, contact }) => contact ? [{
      minX: position[0] - contact.size[0] / 2, maxX: position[0] + contact.size[0] / 2,
      minZ: position[2] - contact.size[1] / 2, maxZ: position[2] + contact.size[1] / 2,
    }] : []),
    ...environment.characterPlacements.map(({ position, scale }) => {
      const radius = 0.32 * (scale ?? 1);
      return { minX: position[0] - radius, maxX: position[0] + radius,
        minZ: position[2] - radius, maxZ: position[2] + radius };
    }),
  ];
}
/** A non-agent character placed as room dressing; it never participates in harness state. */
export type EnvironmentCharacterPlacement = {
  id: string;
  appearanceId: string;
  characterDefinitionId: string;
  position: readonly [number, number, number];
  facing?: Facing;
  pose?: CharacterPose;
  scale?: number;
  castsShadow?: boolean;
  /** Optional local idle motion for decorative characters; omitted means a still pose. */
  idleMotion?: EnvironmentIdleMotion;
};
export type SpriteInteractionHitArea = {
  /** Local [x, y, z] offset from this sprite's placement origin. */
  offset: readonly [number, number, number];
  /** World-space width and height of the clickable surface. */
  size: readonly [number, number];
};
export type SpriteInteractionDefinition =
  | { affordance: WorkstationAffordance; deskId: string; hitArea: SpriteInteractionHitArea }
  | { affordance: "inspect"; title: string; description: string; action?: "open-team-update"; hitArea: SpriteInteractionHitArea };
/** A wall-mounted bookcase with stable placement, approved art, and authored mounting frame. */
export type WallBookcaseDefinition = {
  id: string;
  position: readonly [number, number, number];
  size: readonly [number, number];
  /** Frame proportions and finish around the cutout; omitted by older room packs. */
  frame?: { offset: readonly [number, number, number]; padding: readonly [number, number]; depth: number; color: number };
} & EnvironmentAssetReference;
export type WorldEnvironmentDefinition = {
  id: string;
  version: 1;
  name: string;
  room: { halfWidth: number; back: number; front: number; windowY: number };
  gameScene: EnvironmentGameScene;
  surfaces: EnvironmentSurfacePalette;
  lightingPalette: EnvironmentLightingPalette;
  lightingRig: EnvironmentLightingRig;
  /** Optional local light sources; omitted by existing rooms for exact visual compatibility. */
  localLights: readonly EnvironmentPointLight[];
  lightingResponse: EnvironmentLightingResponse;
  floor: FloorSurfaceRecipe;
  /** Shared namespaced floor material recipe. */
  floorRecipeId?: string;
  daylight: readonly EnvironmentDaylightKeyframe[];
  daylightMotion: EnvironmentDaylightMotion;
  camera: EnvironmentCamera;
  wall: {
    windowCenters: readonly number[];
    structuralSeams: readonly number[];
    sconceCenters: readonly number[];
    window: WallWindowDefinition;
    seam: WallSeamDefinition;
    sconce: WallSconceDefinition;
    /** Structural wall recipe: panels fill the full span or the gaps between windows. */
    sections: readonly WallSectionDefinition[];
    cap: { centerY: number; zOffset: number; height: number; depth: number };
    /** Bottom trim pieces use an inset so their width follows the room. */
    trim: readonly WallTrimDefinition[];
    /** Optional room-authored solid details, composed from the shared block renderer. */
    structuralBlocks?: readonly WallStructuralBlockDefinition[];
    bookcases: readonly WallBookcaseDefinition[];
    posters: readonly ({ id: string; position: readonly [number, number, number]; size: readonly [number, number];
      interaction?: Extract<SpriteInteractionDefinition, { affordance: "inspect" }> } & EnvironmentAssetReference)[];
  };
  /** Optional branded/environment title sign. Rooms without one keep the wall clean. */
  sign?: EnvironmentSignDefinition;
  defaultDeskCount: number;
  /** Optional scene point used by contextual requests in the small simulation. */
  contextPoint: EnvironmentPoint;
  /** Optional presentation recipe for the context station in the standalone game scene. */
  contextStation?: EnvironmentContextStation;
  desks: readonly WorkstationPlacementDefinition[];
  /** Shared namespaced recipe used when the room does not inline legacy workstation content. */
  workstationRecipeId?: string;
  workstation: WorkstationDefinition;
  /** Shared wall-mounted light recipe; the room still owns its placement and theme palette. */
  wallSconceRecipeId?: string;
  /** Shared trim profile; the room still owns its window, seam and sconce layout. */
  wallTrimRecipeId?: string;
  /** Additional workstation recipes used by desks with a different workstationId. */
  workstations?: readonly WorkstationDefinition[];
  plants: readonly PlantPlacementDefinition[];
  /** Optional generic sprite placements; older environment packs default to none. */
  spritePlacements: readonly EnvironmentSpritePlacement[];
  /** Optional box-composed props for the live room. */
  geometryPlacements: readonly EnvironmentGeometryPlacement[];
  /** Reusable box recipes shared by live and standalone scene placements. */
  geometryRecipes?: readonly EnvironmentGeometryRecipe[];
  /** Optional authored ambient characters, kept separate from live agent actors. */
  characterPlacements: readonly EnvironmentCharacterPlacement[];
  /** Explicit walk blockers for non-workstation room props. */
  navigationObstacles: readonly EnvironmentNavigationObstacle[];
  /** Tuning for presentation-only actor movement around authored floor geometry. */
  navigation?: EnvironmentNavigationTuning;
  floorLamps: readonly FloorLampPlacementDefinition[];
  /** Shared namespaced lamp recipe; authored positions stay room-specific. */
  floorLampRecipeId?: string;
  floorLamp: FloorLampStructureDefinition;
  loungeRugs: readonly RugPlacementDefinition[];
  /** Optional themed break station. Omit it in packs that don't use one. */
  coffee?: {
    position: EnvironmentPoint;
    counter: { width: number; height: number; y: number };
    glow: { color: number; intensity: number; nightBoost: number; distance: number; decay: number; offset: readonly [number, number, number] };
    contact: { size: readonly [number, number]; y: number };
    /** Authored pause locations around this environment's coffee counter. */
    breakSpots: readonly EnvironmentPoint[];
    /** Cup anchors use the authored 96×56 source-art pixel grid. */
    cups: readonly { id: string; anchor: readonly [number, number]; steamSize: readonly [number, number] }[];
  };
  /** Optional partition recipe; worlds without partitions can omit it. */
  divider?: {
    x: number; startZ: number; endZ: number; aisleZ: number;
    structure: {
      base: { centerY: number; size: readonly [number, number]; color: number };
      cap: { centerY: number; size: readonly [number, number]; color: number };
      glass: { centerY: number; height: number; endInset: number; color: number; opacity: number };
      rail: { centerY: number; size: readonly [number, number]; color: number };
      posts: { centerY: number; size: readonly [number, number, number]; locations: readonly ("start" | "middle" | "end")[]; color: number };
    };
  };
  /** Optional rest area. Seat groups are presentation zones; idle agents simply stay at work when omitted. */
  lounge?: { seatGroups: readonly { id: string; seats: readonly EnvironmentPoint[] }[]; sofas: readonly LoungeSofaDefinition[] };
  /** Optional semantic campus map; it only describes existing room geometry and workstations. */
  campus?: EnvironmentCampus;
  /** Opt-in rear-shell openings and adjoining exterior ground. */
  rearTransitions?: readonly EnvironmentRearTransition[];
  /** Replaces the legacy full-width live wall with bounded surfaces and wall segments. */
  spatialLayout?: EnvironmentSpatialLayout;
  /** Shared namespaced layout for reusable lounge furniture and seating zones. */
  loungeRecipeId?: string;
  upgrades?: EnvironmentDecorativeUpgrades;
};

/** Backward-compatible window palette for room packs authored before exterior colors were configurable. */
export const DEFAULT_WINDOW_EXTERIOR = {
  foliagePalette: ["#426e6b", "#5c8971", "#83a77a", "#b6c490", "#365e63"] as const,
  glassColor: 0xd4e9ed,
  skyBaseColor: 0xffe5ba,
} as const;

export const DEFAULT_WALL_BOOKCASE_FRAME = {
  offset: [0, -0.01, -0.17] as const,
  padding: [0.055, 0.06] as const,
  depth: 0.3,
  color: 0x614e60,
};

export const DEFAULT_CONTEXT_STATION: EnvironmentContextStation = {
  platform: { position: [3, 0.08, -1.8], size: [3.05, 0.12, 2.85], color: 0xbba6eb },
  console: { assetId: "context-console", position: [3, 0.76, -2.5], size: [1.45, 1.42],
    contact: { position: { x: 3, z: -2.5 }, size: [1.25, 0.65], y: 0.153, opacity: 0.54 } },
  materials: [0, 1, 2].map(index => ({
    assetId: "book-stack", variant: index % 2,
    position: [2.1 + index * 0.78, 0.48, -1.18] as const, size: [0.66, 0.87] as const,
    contact: { position: { x: 2.1 + index * 0.78, z: -1.18 }, size: [0.54, 0.42] as const, y: 0.153, opacity: 0.55 },
  })),
  labelPosition: [3, 2.28, -2.1],
  lockedLabelPosition: [3, 1.34, -1.8],
};

const DEFAULT_GAME_CORE: NonNullable<EnvironmentGameScene["core"]> = {
  assetId: "core-body", position: { x: -3.8, z: -2.2 }, label: "AI CORE", glowColor: 0x8af6d8, scale: 1,
  form: {
    body: { offset: [0, 0.95, 0], size: [1.35, 1.86] },
    backing: { offset: [0.1, 0.96, -0.14], size: [1.39, 1.9], tint: 0x79788e },
    rug: { radius: 0.92, thickness: 0.04, centerYMultiplier: 1.25, segments: 12, color: 0xae8e86 },
    glow: { intensity: 1.5, distance: 5, decay: 2, height: 1.55 },
    labelOffset: [0, 2.38, 0], contactShadow: { size: [1.05, 0.85], y: 0.076 },
    specks: { count: 9, start: [-0.32, 2.2, -0.33], spacing: 0.32, rowDepth: 0.31, alternateHeight: 0.2, size: 0.08, color: 0xffe2ad },
  },
};

const DEFAULT_GAME_SCENE: EnvironmentGameScene = {
  room: { halfWidth: 7.7, back: -5.2, front: 5.8, windowY: 1.72 },
  // Preserve the established classic office look while allowing other worlds
  // to author these renderer-independent finishes in their content pack.
  surfaces: { floorBase: 0x785a51,
    floorBoards: [0xd8af83, 0xcba076, 0xdfb78c, 0xd2a77b, 0xc59a72, 0xdbb287],
    floorEdge: 0x5e5263, trim: 0xffe2ad },
  titleSign: { position: [0, 3.24, 0.2], size: [3.35, 0.82] },
  core: DEFAULT_GAME_CORE,
  coffeeCounter: { assetId: "coffee-counter-game", position: { x: 0, z: 3.55 }, width: 4.6, height: 1.25, y: 0.68,
    contact: { width: 3.85, depth: 0.62 },
    glow: { color: 0xffae7b, intensity: 0.25, nightBoost: 1.4, distance: 4, decay: 2, offset: [0, 1.35, 0.1] } },
  skyPalette: { upperNight: 0x140e29, upperDay: 0x24a3a3, horizonNight: 0x36173d,
    horizonDay: 0xe37a5e, coronaNight: 0x1f2638, coronaDay: 0xa6693d, warmth: 0x0f0400 },
  camera: { position: [0, 15, 20], target: [0, 0.4, 0], fieldOfView: 28, shadowExtent: 11,
    interaction: { zoom: { minimum: 0.74, maximum: 1.65, focused: 1.3 },
      pan: { sensitivity: [0.012, 0.014], bounds: [2.5, 2] },
      focus: { horizontalOffset: 1.15, panBounds: [5.5, 3.5] } } },
  floor: { pattern: "wood-plank", textureSize: [1024, 768], rowHeight: 64, rowStartOffsets: [-20, -116],
    plankWidthMin: 188, plankWidthVariation: 53, planeInset: 0.18, edgeHeight: 0.55,
    planeY: DEFAULT_FLOOR_PLANE_Y, shadeY: DEFAULT_FLOOR_SHADE_Y, contactY: DEFAULT_FLOOR_CONTACT_Y },
  wall: { windowCenters: [-5.7, -2.05, 2.05, 5.7], structuralSeams: [-6.8, -4.1, -1, 1, 4.1, 6.8],
    sconceCenters: [-4.1, 4.1], bookcases: [
      { id: "default-game-bookcase-west", assetId: "bookcase", variant: 0,
        position: [-6.55, 1.13, -5.91], size: [1.27, 2.12], frame: DEFAULT_WALL_BOOKCASE_FRAME },
      { id: "default-game-bookcase-east", assetId: "bookcase", variant: 1,
        position: [6.55, 1.13, -5.91], size: [1.27, 2.12], frame: DEFAULT_WALL_BOOKCASE_FRAME },
    ] },
  plants: [
    { id: "game-plant-left", assetId: "plant-floor", variant: 0, position: { x: -4.37, z: 2.99 }, size: 0.92, flipX: false },
    { id: "game-plant-right", assetId: "plant-floor", variant: 0, position: { x: 5.8, z: 3.35 }, size: 0.78, flipX: true },
  ],
  spritePlacements: [],
  geometryPlacements: [],
};
const DEFAULT_GAME_COFFEE_COUNTER = DEFAULT_GAME_SCENE.coffeeCounter!;

export const DEFAULT_ENVIRONMENT_DAYLIGHT_MOTION: EnvironmentDaylightMotion = {
  clockOffset: 0.35,
  night: { morning: 0.19, evening: 0.79, transition: 0.12, moonIntensity: 0.45 },
  sun: { phase: 0.47, radius: 6, baseY: 4.2, arcStart: 0.19, arcSpan: 0.6, arcHeight: 5.2 },
};

export const DEFAULT_ENVIRONMENT_LIGHTING_PALETTE: EnvironmentLightingPalette = {
  moonDirect: 0xa9c9ff,
  moonAmbient: 0xb8cbea,
  moonBounce: 0xb4ccf4,
  warmAmbient: 0xffdac1,
  nightFoliage: 0x728baa,
  groundBounce: 0xb47976,
  agentFocusHalo: 0xffcf89,
};

export const DEFAULT_ENVIRONMENT_LIGHTING_RESPONSE: EnvironmentLightingResponse = {
  directSunScale: 1.46,
  directMoonScale: 0.72,
  moonStrengthReference: 0.45,
  nightSunReference: 2,
  shadowSunReference: 3.2,
  plantDaylightReference: 2.8,
  sunSideReference: 6,
  moonWindowBlend: 0.35,
  moonAmbientBlend: 0.32,
  foliageNightBlend: 0.7,
  ambientIntensityScale: 0.76,
  hemisphereIntensityScale: 0.7,
  warmthBase: 0.28,
  warmthNightReduction: 0.1,
  sunShaftBlend: 0.4,
  moonShaftBlend: 0.04,
  sunPoolBlend: 0.22,
  moonPoolBlend: 0.12,
};

export const DEFAULT_ENVIRONMENT_LIGHTING_RIG: EnvironmentLightingRig = {
  ambient: { tint: 0xffffff, intensityScale: 1 },
  hemisphere: { skyTint: 0xffffff, groundTint: 0xffffff, intensityScale: 1 },
  sun: { tint: 0xffffff, intensityScale: 1, position: [2, 9, -24], nightPosition: [-3.4, 6.6, -24] },
  workstationFill: { color: 0xffb577, intensityScale: 1, distance: 8, decay: 2, position: [0.3, 2.4, 0.55] },
};

/** Convert the first internal rig shape to the current tint-and-scale contract. */
export function normalizeEnvironmentLightingRig(value: unknown): EnvironmentLightingRig {
  if (!value || typeof value !== "object" || Array.isArray(value)) return DEFAULT_ENVIRONMENT_LIGHTING_RIG;
  const legacy = value as {
    ambient?: { color?: unknown; intensity?: unknown };
    hemisphere?: { skyColor?: unknown; groundColor?: unknown; intensity?: unknown };
    sun?: { color?: unknown; intensity?: unknown; position?: unknown };
    workstationFill?: { color?: unknown; intensity?: unknown; distance?: unknown; decay?: unknown; position?: unknown };
  };
  const isColor = (candidate: unknown): candidate is number => Number.isInteger(candidate) &&
    (candidate as number) >= 0 && (candidate as number) <= 0xffffff;
  const isPosition = (candidate: unknown): candidate is [number, number, number] => Array.isArray(candidate) &&
    candidate.length === 3 && candidate.every(item => typeof item === "number" && Number.isFinite(item));
  if (legacy.ambient && "color" in legacy.ambient || legacy.hemisphere && "skyColor" in legacy.hemisphere ||
      legacy.sun && "intensity" in legacy.sun) {
    const fill = legacy.workstationFill;
    return {
      ...DEFAULT_ENVIRONMENT_LIGHTING_RIG,
      sun: { ...DEFAULT_ENVIRONMENT_LIGHTING_RIG.sun,
        ...(isPosition(legacy.sun?.position) ? { position: legacy.sun.position } : {}) },
      workstationFill: {
        ...DEFAULT_ENVIRONMENT_LIGHTING_RIG.workstationFill,
        ...(isColor(fill?.color) ? { color: fill.color } : {}),
        ...(typeof fill?.distance === "number" && Number.isFinite(fill.distance) ? { distance: fill.distance } : {}),
        ...(typeof fill?.decay === "number" && Number.isFinite(fill.decay) ? { decay: fill.decay } : {}),
        ...(isPosition(fill?.position) ? { position: fill.position } : {}),
      },
    };
  }
  return value as EnvironmentLightingRig;
}

const DEFAULT_LIVE_CAMERA_INTERACTION: EnvironmentCameraInteraction = {
  zoom: { minimum: 0.74, maximum: 1.95, focused: 1.45 },
  pan: { sensitivity: [0.012, 0.014], bounds: [7.8, 4.8] },
  focus: { horizontalOffset: 1.15, panBounds: [7.8, 4.8] },
};
const DEFAULT_LIVE_CAMERA_SHADOW_EXTENT = 14;

const DEFAULT_LIVE_COFFEE = {
  glow: { color: 0xffae7b, intensity: 0.25, nightBoost: 1.4, distance: 4, decay: 2, offset: [0, 1.35, 0.1] as const },
  contact: { size: [2.65, 0.62] as const, y: 0.065 },
};

function resolveGeometryPlacements(
  value: unknown,
  recipes: readonly EnvironmentGeometryRecipe[],
  path: string,
): readonly EnvironmentGeometryPlacement[] {
  if (!Array.isArray(value)) return value as readonly EnvironmentGeometryPlacement[];
  const validPiece = (piece: EnvironmentGeometryPlacement["pieces"][number] | null | undefined) => {
    const tuple = (value: unknown, length: number) => Array.isArray(value) && value.length === length &&
      value.every((item) => typeof item === "number" && Number.isFinite(item));
    const color = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 0xffffff;
    return !!piece && tuple(piece.offset, 3) && tuple(piece.size, 3) && piece.size.every((item) => item > 0) &&
      color(piece.color) && (piece.emissive === undefined || color(piece.emissive)) &&
      (piece.intensity === undefined || (Number.isFinite(piece.intensity) && piece.intensity >= 0 && piece.intensity <= 8));
  };
  if (!Array.isArray(recipes) || recipes.length > 64 || recipes.some((recipe) => !recipe ||
      typeof recipe.id !== "string" || !recipe.id.trim() || !Array.isArray(recipe.pieces) ||
      recipe.pieces.length < 1 || recipe.pieces.length > 64 ||
      recipe.pieces.some((piece: EnvironmentGeometryPlacement["pieces"][number]) => !validPiece(piece))) ||
      new Set(recipes.map((recipe) => recipe?.id)).size !== recipes.length) {
    invalidEnvironmentContent("geometryRecipes[]", "Geometry recipes need unique IDs and 1–64 box pieces each.");
  }
  const recipeById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return value.map((candidate, index) => {
    const placement = candidate as EnvironmentGeometryPlacement | null;
    if (!placement || typeof placement !== "object" || !placement.recipeId) return candidate as EnvironmentGeometryPlacement;
    const recipe = recipeById.get(placement.recipeId);
    if (!recipe) {
      invalidEnvironmentContent(`${path}[${placement.id ?? index}].recipeId`,
        `Unknown geometry recipe '${placement.recipeId}'.`);
    }
    // The recipe is the source of truth while the placement remains linked.
    // Runtime consumers receive ready-to-render pieces, and editors retain the
    // reference so they can update or detach it deliberately.
    return { ...placement, pieces: recipe.pieces } as EnvironmentGeometryPlacement;
  });
}

function resolveWallStructuralBlocks(
  blocks: readonly WallStructuralBlockDefinition[] | undefined,
  recipes: readonly EnvironmentGeometryRecipe[],
): readonly WallStructuralBlockDefinition[] | undefined {
  if (!blocks) return blocks;
  const recipesById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return blocks.map((block) => {
    if (!block.recipeId) return block;
    const recipe = recipesById.get(block.recipeId);
    if (!recipe) {
      invalidEnvironmentContent(`wall.structuralBlocks[${block.id}].recipeId`,
        `Unknown geometry recipe '${block.recipeId}'.`);
    }
    // Preserve the source reference for authoring while giving the renderer its
    // existing local-part representation.
    return { ...block, shape: "custom", parts: recipe.pieces };
  });
}

export function loadEnvironmentDefinition(content: unknown): WorldEnvironmentDefinition {
  if (!content || typeof content !== "object" || Array.isArray(content)) {
    throw new TypeError("Environment content must be a JSON object.");
  }
  const raw = content as Omit<WorldEnvironmentDefinition, "coffee" | "gameScene" | "lounge" | "workstation" | "floorLamp" | "wall" | "floor"> & {
    floor?: FloorSurfaceRecipe;
    floorRecipeId?: string;
    wall: Omit<WorldEnvironmentDefinition["wall"], "sconce" | "trim"> & {
      sconce?: WallSconceDefinition; trim?: readonly WallTrimDefinition[];
    };
    workstation?: WorkstationDefinition;
    workstationRecipeId?: string;
    wallSconceRecipeId?: string;
    wallTrimRecipeId?: string;
    floorLamp?: FloorLampStructureDefinition;
    floorLampRecipeId?: string;
    loungeRecipeId?: string;
    /** Legacy packs grouped seats implicitly into two wings. */
    lounge?: { seatGroups?: readonly { id: string; seats: readonly EnvironmentPoint[] }[];
      seatsPerWing?: number; seats?: readonly EnvironmentPoint[]; sofas: readonly LoungeSofaDefinition[] };
    coffee?: Omit<NonNullable<WorldEnvironmentDefinition["coffee"]>, "position" | "glow" | "contact"> & {
      position?: EnvironmentPoint; z?: number;
      glow?: Partial<NonNullable<WorldEnvironmentDefinition["coffee"]>["glow"]>;
      contact?: Partial<NonNullable<WorldEnvironmentDefinition["coffee"]>["contact"]>;
    } | null;
    gameScene: Omit<EnvironmentGameScene, "coffeeCounter" | "core" | "titleSign"> & {
      core?: NonNullable<EnvironmentGameScene["core"]> | null;
      titleSign?: EnvironmentGameScene["titleSign"] | null;
      coffeeCounter?: Omit<NonNullable<EnvironmentGameScene["coffeeCounter"]>, "position" | "contact" | "glow"> & {
        position?: EnvironmentPoint;
        contact?: Partial<NonNullable<EnvironmentGameScene["coffeeCounter"]>["contact"]>;
        glow?: Partial<NonNullable<EnvironmentGameScene["coffeeCounter"]>["glow"]>;
      } | null;
    };
  };
  const workstationRecipes = worldObjectCatalog.workstations as unknown as WorkstationDefinition[];
  const sharedMatches = typeof raw.workstationRecipeId === "string"
    ? workstationRecipes.filter(workstation => workstation.id === raw.workstationRecipeId)
    : [];
  if (raw.workstationRecipeId && raw.workstation && raw.workstation.id !== raw.workstationRecipeId) {
    invalidEnvironmentContent("workstationRecipeId", "Inline workstation ID does not match the shared recipe ID.");
  }
  if (sharedMatches.length > 1) {
    invalidEnvironmentContent("workstationRecipeId", `Shared workstation recipe '${raw.workstationRecipeId}' is duplicated.`);
  }
  const sharedWorkstation = sharedMatches[0];
  const authoredWorkstation = raw.workstation ?? sharedWorkstation;
  if (!authoredWorkstation) {
    invalidEnvironmentContent("workstationRecipeId", raw.workstationRecipeId
      ? `Unknown shared workstation recipe '${raw.workstationRecipeId}'.`
      : "Room needs a workstation definition or shared recipe ID.");
  }
  const floorLampRecipes = worldObjectCatalog.floorLamps as unknown as {
    id: string; structure: FloorLampStructureDefinition;
  }[];
  const floorLampMatches = typeof raw.floorLampRecipeId === "string"
    ? floorLampRecipes.filter(recipe => recipe.id === raw.floorLampRecipeId)
    : [];
  if (raw.floorLampRecipeId && raw.floorLamp && !floorLampMatches.length) {
    invalidEnvironmentContent("floorLampRecipeId", `Unknown shared floor-lamp recipe '${raw.floorLampRecipeId}'.`);
  }
  if (floorLampMatches.length > 1) {
    invalidEnvironmentContent("floorLampRecipeId", `Shared floor-lamp recipe '${raw.floorLampRecipeId}' is duplicated.`);
  }
  const authoredFloorLamp = raw.floorLamp ?? floorLampMatches[0]?.structure;
  if (!authoredFloorLamp) {
    invalidEnvironmentContent("floorLampRecipeId", raw.floorLampRecipeId
      ? `Unknown shared floor-lamp recipe '${raw.floorLampRecipeId}'.`
      : "Room needs a floor-lamp definition or shared recipe ID.");
  }
  const wallSconceRecipes = worldObjectCatalog.wallSconces as unknown as {
    id: string; definition: WallSconceDefinition;
  }[];
  const wallSconceMatches = typeof raw.wallSconceRecipeId === "string"
    ? wallSconceRecipes.filter(recipe => recipe.id === raw.wallSconceRecipeId)
    : [];
  if (raw.wallSconceRecipeId && raw.wall.sconce && !wallSconceMatches.length) {
    invalidEnvironmentContent("wallSconceRecipeId", `Unknown shared wall-sconce recipe '${raw.wallSconceRecipeId}'.`);
  }
  if (wallSconceMatches.length > 1) {
    invalidEnvironmentContent("wallSconceRecipeId", `Shared wall-sconce recipe '${raw.wallSconceRecipeId}' is duplicated.`);
  }
  const authoredWallSconce = raw.wall.sconce ?? wallSconceMatches[0]?.definition;
  if (!authoredWallSconce) {
    invalidEnvironmentContent("wallSconceRecipeId", raw.wallSconceRecipeId
      ? `Unknown shared wall-sconce recipe '${raw.wallSconceRecipeId}'.`
      : "Room needs a wall-sconce definition or shared recipe ID.");
  }
  const wallTrimRecipes = worldObjectCatalog.wallTrims as unknown as {
    id: string; definition: readonly WallTrimDefinition[];
  }[];
  const wallTrimMatches = typeof raw.wallTrimRecipeId === "string"
    ? wallTrimRecipes.filter(recipe => recipe.id === raw.wallTrimRecipeId)
    : [];
  if (raw.wallTrimRecipeId && raw.wall.trim && !wallTrimMatches.length) {
    invalidEnvironmentContent("wallTrimRecipeId", `Unknown shared wall-trim recipe '${raw.wallTrimRecipeId}'.`);
  }
  if (wallTrimMatches.length > 1) {
    invalidEnvironmentContent("wallTrimRecipeId", `Shared wall-trim recipe '${raw.wallTrimRecipeId}' is duplicated.`);
  }
  const authoredWallTrim = raw.wall.trim ?? wallTrimMatches[0]?.definition;
  if (!authoredWallTrim) {
    invalidEnvironmentContent("wallTrimRecipeId", raw.wallTrimRecipeId
      ? `Unknown shared wall-trim recipe '${raw.wallTrimRecipeId}'.`
      : "Room needs a wall-trim definition or shared recipe ID.");
  }
  const floorRecipes = worldObjectCatalog.floors as unknown as {
    id: string; definition: FloorSurfaceRecipe;
  }[];
  const floorMatches = typeof raw.floorRecipeId === "string"
    ? floorRecipes.filter(recipe => recipe.id === raw.floorRecipeId)
    : [];
  if (raw.floorRecipeId && raw.floor && !floorMatches.length) {
    invalidEnvironmentContent("floorRecipeId", `Unknown shared floor recipe '${raw.floorRecipeId}'.`);
  }
  if (floorMatches.length > 1) {
    invalidEnvironmentContent("floorRecipeId", `Shared floor recipe '${raw.floorRecipeId}' is duplicated.`);
  }
  const authoredFloor = raw.floor ?? floorMatches[0]?.definition;
  if (!authoredFloor) {
    invalidEnvironmentContent("floorRecipeId", raw.floorRecipeId
      ? `Unknown shared floor recipe '${raw.floorRecipeId}'.`
      : "Room needs a floor definition or shared recipe ID.");
  }
  type LoungeContentInput = NonNullable<WorldEnvironmentDefinition["lounge"]> | {
    seatGroups?: readonly { id: string; seats: readonly EnvironmentPoint[] }[];
    seatsPerWing?: number; seats?: readonly EnvironmentPoint[]; sofas: readonly LoungeSofaDefinition[];
  };
  const loungeRecipes = worldObjectCatalog.lounges as unknown as {
    id: string; definition: LoungeContentInput;
  }[];
  const loungeMatches = typeof raw.loungeRecipeId === "string"
    ? loungeRecipes.filter(recipe => recipe.id === raw.loungeRecipeId)
    : [];
  if (raw.loungeRecipeId && raw.lounge && !loungeMatches.length) {
    invalidEnvironmentContent("loungeRecipeId", `Unknown shared lounge recipe '${raw.loungeRecipeId}'.`);
  }
  if (loungeMatches.length > 1) {
    invalidEnvironmentContent("loungeRecipeId", `Shared lounge recipe '${raw.loungeRecipeId}' is duplicated.`);
  }
  const authoredLounge = raw.lounge ?? loungeMatches[0]?.definition;
  if (raw.loungeRecipeId && !authoredLounge) {
    invalidEnvironmentContent("loungeRecipeId", `Unknown shared lounge recipe '${raw.loungeRecipeId}'.`);
  }
  const geometryRecipes = raw.geometryRecipes ?? [];
  const resolveGeometry = (value: unknown, path: string) => resolveGeometryPlacements(value, geometryRecipes, path);
  const normalizeCoffee = (): WorldEnvironmentDefinition["coffee"] => raw.coffee == null ? undefined : ({
    ...raw.coffee,
    position: raw.coffee?.position ?? { x: 0, z: raw.coffee?.z ?? -4.75 },
    glow: { ...DEFAULT_LIVE_COFFEE.glow, ...(raw.coffee?.glow ?? {}),
      offset: raw.coffee?.glow?.offset ?? DEFAULT_LIVE_COFFEE.glow.offset },
    contact: { ...DEFAULT_LIVE_COFFEE.contact, ...(raw.coffee?.contact ?? {}),
      size: raw.coffee?.contact?.size ?? DEFAULT_LIVE_COFFEE.contact.size },
  });
  const normalizeUpgrades = (upgrades: WorldEnvironmentDefinition["upgrades"]): WorldEnvironmentDefinition["upgrades"] =>
    upgrades ? { ...upgrades,
      rug: upgrades.rug ? { ...upgrades.rug, y: upgrades.rug.y ?? DEFAULT_DECORATIVE_RUG_Y } : undefined,
    } : undefined;
  const normalizeLegacyGameScene = (): EnvironmentGameScene => ({
    ...raw.gameScene,
    geometryPlacements: resolveGeometry(raw.gameScene?.geometryPlacements ?? DEFAULT_GAME_SCENE.geometryPlacements,
      "gameScene.geometryPlacements[]"),
    floor: { ...DEFAULT_GAME_SCENE.floor, ...(raw.gameScene?.floor ?? {}),
      planeY: raw.gameScene?.floor?.planeY ?? DEFAULT_FLOOR_PLANE_Y,
      shadeY: raw.gameScene?.floor?.shadeY ?? DEFAULT_FLOOR_SHADE_Y,
      contactY: raw.gameScene?.floor?.contactY ?? DEFAULT_FLOOR_CONTACT_Y },
    coffeeCounter: raw.gameScene.coffeeCounter ?? undefined,
  } as EnvironmentGameScene);
  // Keep existing authored room packs readable while making seat identity
  // explicit in every normalized definition.
  const desksWithSlots = Array.isArray(raw.desks)
    ? raw.desks.map((desk, index) => ({ ...desk, slot: Number.isInteger(desk.slot) ? desk.slot : index }))
    : raw.desks;
  const loungeRugsWithSurface = Array.isArray(raw.loungeRugs)
    ? raw.loungeRugs.map(rug => ({ ...rug, surfaceY: rug.surfaceY ?? DEFAULT_LOUNGE_RUG_SURFACE_Y }))
    : raw.loungeRugs;
  const normalizeLounge = (): WorldEnvironmentDefinition["lounge"] => {
    if (!authoredLounge) return undefined;
    if (authoredLounge.seatGroups) return authoredLounge as NonNullable<WorldEnvironmentDefinition["lounge"]>;
    const legacyLounge = authoredLounge as { seatsPerWing?: number; seats?: readonly EnvironmentPoint[];
      sofas: readonly LoungeSofaDefinition[] };
    const seats = legacyLounge.seats ?? [];
    const legacyGroupSize = legacyLounge.seatsPerWing ?? Math.ceil(seats.length / 2);
    return {
      seatGroups: [
        { id: "left", seats: seats.slice(0, legacyGroupSize) },
        { id: "right", seats: seats.slice(legacyGroupSize) },
      ].filter(group => group.seats.length),
      sofas: legacyLounge.sofas,
    };
  };
  const definition = raw.wall?.window ? {
    ...raw,
    surfaces: { ...raw.surfaces,
      loungeRug: { ...DEFAULT_LOUNGE_RUG_PALETTE, ...(raw.surfaces?.loungeRug ?? {}) } },
    floor: { ...authoredFloor, planeY: authoredFloor.planeY ?? DEFAULT_FLOOR_PLANE_Y,
    shadeY: authoredFloor.shadeY ?? DEFAULT_FLOOR_SHADE_Y,
    contactY: authoredFloor.contactY ?? DEFAULT_FLOOR_CONTACT_Y },
    desks: desksWithSlots,
    workstation: authoredWorkstation,
    workstationRecipeId: raw.workstationRecipeId,
    floorRecipeId: raw.floorRecipeId,
    wallSconceRecipeId: raw.wallSconceRecipeId,
    wallTrimRecipeId: raw.wallTrimRecipeId,
    floorLamp: authoredFloorLamp,
    floorLampRecipeId: raw.floorLampRecipeId,
    loungeRecipeId: raw.loungeRecipeId,
    lounge: normalizeLounge(),
    loungeRugs: loungeRugsWithSurface,
    spritePlacements: raw.spritePlacements ?? [],
    geometryPlacements: resolveGeometry(raw.geometryPlacements ?? [], "geometryPlacements[]"),
    geometryRecipes,
    characterPlacements: raw.characterPlacements ?? [],
    navigationObstacles: raw.navigationObstacles ?? [],
    navigation: { ...DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, ...(raw.navigation ?? {}) },
    upgrades: normalizeUpgrades(raw.upgrades),
    daylightMotion: raw.daylightMotion ?? DEFAULT_ENVIRONMENT_DAYLIGHT_MOTION,
    lightingPalette: { ...DEFAULT_ENVIRONMENT_LIGHTING_PALETTE, ...(raw.lightingPalette ?? {}) },
    lightingRig: normalizeEnvironmentLightingRig(raw.lightingRig),
    localLights: raw.localLights ?? [],
    lightingResponse: raw.lightingResponse ?? DEFAULT_ENVIRONMENT_LIGHTING_RESPONSE,
    gameScene: { ...DEFAULT_GAME_SCENE, ...(raw.gameScene ?? {}),
      surfaces: { ...DEFAULT_GAME_SCENE.surfaces, ...(raw.gameScene?.surfaces ?? {}) },
      core: raw.gameScene?.core === null ? undefined : { ...DEFAULT_GAME_CORE, ...(raw.gameScene?.core ?? {}),
        form: { ...DEFAULT_GAME_CORE.form, ...(raw.gameScene?.core?.form ?? {}),
          body: { ...DEFAULT_GAME_CORE.form.body, ...(raw.gameScene?.core?.form?.body ?? {}) },
          backing: { ...DEFAULT_GAME_CORE.form.backing, ...(raw.gameScene?.core?.form?.backing ?? {}) },
          rug: { ...DEFAULT_GAME_CORE.form.rug, ...(raw.gameScene?.core?.form?.rug ?? {}) },
          glow: { ...DEFAULT_GAME_CORE.form.glow, ...(raw.gameScene?.core?.form?.glow ?? {}) },
          contactShadow: { ...DEFAULT_GAME_CORE.form.contactShadow, ...(raw.gameScene?.core?.form?.contactShadow ?? {}) },
          specks: { ...DEFAULT_GAME_CORE.form.specks, ...(raw.gameScene?.core?.form?.specks ?? {}) } },
      },
      titleSign: raw.gameScene?.titleSign === null ? null : raw.gameScene?.titleSign === undefined
        ? DEFAULT_GAME_SCENE.titleSign : { ...DEFAULT_GAME_SCENE.titleSign, ...raw.gameScene.titleSign },
      coffeeCounter: raw.gameScene?.coffeeCounter === null ? undefined : {
        ...DEFAULT_GAME_COFFEE_COUNTER, ...(raw.gameScene?.coffeeCounter ?? {}),
        position: { ...DEFAULT_GAME_COFFEE_COUNTER.position, ...(raw.gameScene?.coffeeCounter?.position ?? {}) },
        contact: { ...DEFAULT_GAME_COFFEE_COUNTER.contact, ...(raw.gameScene?.coffeeCounter?.contact ?? {}) },
        glow: { ...DEFAULT_GAME_COFFEE_COUNTER.glow, ...(raw.gameScene?.coffeeCounter?.glow ?? {}),
          offset: raw.gameScene?.coffeeCounter?.glow?.offset ?? DEFAULT_GAME_COFFEE_COUNTER.glow.offset } },
      skyPalette: { ...DEFAULT_GAME_SCENE.skyPalette, ...(raw.gameScene?.skyPalette ?? {}) },
      camera: { ...DEFAULT_GAME_SCENE.camera, ...(raw.gameScene?.camera ?? {}),
        interaction: raw.gameScene?.camera?.interaction ?? DEFAULT_GAME_SCENE.camera.interaction },
      floor: { ...DEFAULT_GAME_SCENE.floor, ...(raw.gameScene?.floor ?? {}),
        planeY: raw.gameScene?.floor?.planeY ?? DEFAULT_FLOOR_PLANE_Y,
        shadeY: raw.gameScene?.floor?.shadeY ?? DEFAULT_FLOOR_SHADE_Y,
        contactY: raw.gameScene?.floor?.contactY ?? DEFAULT_FLOOR_CONTACT_Y },
      plants: raw.gameScene?.plants ?? DEFAULT_GAME_SCENE.plants,
      spritePlacements: raw.gameScene?.spritePlacements ?? DEFAULT_GAME_SCENE.spritePlacements,
      geometryPlacements: resolveGeometry(raw.gameScene?.geometryPlacements ?? DEFAULT_GAME_SCENE.geometryPlacements,
        "gameScene.geometryPlacements[]") },
    camera: { ...raw.camera, shadowExtent: raw.camera?.shadowExtent ?? DEFAULT_LIVE_CAMERA_SHADOW_EXTENT,
      interaction: raw.camera?.interaction ?? DEFAULT_LIVE_CAMERA_INTERACTION },
    coffee: normalizeCoffee(),
    // Older room packs inherit the same central context spot as the original office.
    contextPoint: raw.contextPoint ?? { x: 3, z: -1.8 },
    contextStation: raw.contextStation === null ? undefined : raw.contextStation ? { ...DEFAULT_CONTEXT_STATION, ...raw.contextStation,
      console: { ...DEFAULT_CONTEXT_STATION.console, ...raw.contextStation.console },
      materials: (raw.contextStation.materials ?? DEFAULT_CONTEXT_STATION.materials).map((material, index) => ({
        ...DEFAULT_CONTEXT_STATION.materials[index % DEFAULT_CONTEXT_STATION.materials.length], ...material,
      })) } : DEFAULT_CONTEXT_STATION,
    wall: { ...raw.wall, sconce: authoredWallSconce, trim: authoredWallTrim,
      structuralBlocks: resolveWallStructuralBlocks(raw.wall.structuralBlocks, geometryRecipes),
      window: { ...raw.wall.window, exterior: raw.wall.window.exterior ?? DEFAULT_WINDOW_EXTERIOR,
        sunlight: { ...DEFAULT_WINDOW_SUNLIGHT, ...(raw.wall.window.sunlight ?? {}),
          poolSize: raw.wall.window.sunlight?.poolSize ?? DEFAULT_WINDOW_SUNLIGHT.poolSize } },
      bookcases: raw.wall.bookcases?.map(bookcase => ({
        ...bookcase, frame: bookcase.frame ?? DEFAULT_WALL_BOOKCASE_FRAME,
      })) },
    sign: raw.sign ? {
      ...raw.sign,
      ...(raw.sign.animation ? { animation: {
        ...DEFAULT_SIGN_MASCOT_ANIMATION,
        ...raw.sign.animation,
        // Older authored animation data had no discriminator. Its only
        // supported behavior was the HappyMachines mascot, so keep it valid.
        kind: raw.sign.animation.kind ?? "happymachines-mascot",
    } } : {}),
    } : raw.sign,
  } : { ...raw,
    wall: raw.wall ? { ...raw.wall, sconce: authoredWallSconce, trim: authoredWallTrim,
      structuralBlocks: resolveWallStructuralBlocks(raw.wall.structuralBlocks, geometryRecipes) } : raw.wall,
    surfaces: { ...raw.surfaces,
      loungeRug: { ...DEFAULT_LOUNGE_RUG_PALETTE, ...(raw.surfaces?.loungeRug ?? {}) } },
    floor: { ...authoredFloor, planeY: authoredFloor.planeY ?? DEFAULT_FLOOR_PLANE_Y,
    shadeY: authoredFloor.shadeY ?? DEFAULT_FLOOR_SHADE_Y,
    contactY: authoredFloor.contactY ?? DEFAULT_FLOOR_CONTACT_Y },
    coffee: normalizeCoffee(), gameScene: normalizeLegacyGameScene(), spritePlacements: raw.spritePlacements ?? [],
    geometryPlacements: resolveGeometry(raw.geometryPlacements ?? [], "geometryPlacements[]"), geometryRecipes,
    characterPlacements: raw.characterPlacements ?? [],
    workstation: authoredWorkstation,
    workstationRecipeId: raw.workstationRecipeId,
    floorRecipeId: raw.floorRecipeId,
    wallSconceRecipeId: raw.wallSconceRecipeId,
    wallTrimRecipeId: raw.wallTrimRecipeId,
    floorLamp: authoredFloorLamp,
    floorLampRecipeId: raw.floorLampRecipeId,
    loungeRecipeId: raw.loungeRecipeId,
    lounge: normalizeLounge(), loungeRugs: loungeRugsWithSurface,
    desks: desksWithSlots, navigationObstacles: raw.navigationObstacles ?? [],
    navigation: { ...DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, ...(raw.navigation ?? {}) },
    localLights: raw.localLights ?? [],
    upgrades: normalizeUpgrades(raw.upgrades) };
  definition.lightingPalette = { ...DEFAULT_ENVIRONMENT_LIGHTING_PALETTE, ...(definition.lightingPalette ?? {}) };
  const normalizeWorkstation = (workstation: WorkstationDefinition): WorkstationDefinition => ({ ...workstation,
    activityPalette: {
      activity: { ...DEFAULT_WORKSTATION_ACTIVITY_PALETTE.activity,
        ...(workstation.activityPalette?.activity ?? {}) },
      recovery: { ...DEFAULT_WORKSTATION_ACTIVITY_PALETTE.recovery,
        ...(workstation.activityPalette?.recovery ?? {}) },
    },
    activityKeywords: {
      checks: [...(workstation.activityKeywords?.checks ?? DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.checks)],
      terminal: [...(workstation.activityKeywords?.terminal ?? DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.terminal)],
      editing: [...(workstation.activityKeywords?.editing ?? DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.editing)],
      research: [...(workstation.activityKeywords?.research ?? DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.research)],
      delegating: [...(workstation.activityKeywords?.delegating ?? DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.delegating)],
    },
    presentation: {
      activityHalo: { ...DEFAULT_WORKSTATION_PRESENTATION.activityHalo, ...workstation.presentation?.activityHalo },
      screenGlow: { ...DEFAULT_WORKSTATION_PRESENTATION.screenGlow, ...workstation.presentation?.screenGlow },
      statusLight: { ...DEFAULT_WORKSTATION_PRESENTATION.statusLight, ...workstation.presentation?.statusLight },
      notice: { ...DEFAULT_WORKSTATION_PRESENTATION.notice, ...workstation.presentation?.notice },
    },
    objects: workstation.objects.map((object) => {
    // New content declares its renderer capability directly. Keep the old
    // identity check only as a migration path for room files authored before
    // capabilities were part of the workstation-object contract.
    const sceneBehavior = object.sceneBehavior ??
      (object.id === "computer" && object.assetId === "monitor-live" ? "live-monitor" : undefined);
    if (sceneBehavior !== "live-monitor") return object;
    return { ...object,
      sceneBehavior,
      ...(object.screen === undefined ? { screen: DEFAULT_LIVE_MONITOR_SCREEN } : {}),
      ...(object.replacementSprite === undefined ? { replacementSprite: {
        assetId: "catalog:modern-sleek-monitor-01",
        anchorOffset: [0, -object.size[1] / 2 + 0.02, 0.18] as const,
        height: object.size[1],
      } } : {}),
    };
  }),
  });
  definition.workstation = normalizeWorkstation(authoredWorkstation);
  if (definition.workstations) definition.workstations = definition.workstations.map(normalizeWorkstation);
  validateEnvironmentDefinition(definition);
  return definition;
}

export type WallSectionDefinition = {
  id: string;
  region: "full-width" | "window-gaps";
  centerY: number;
  height: number;
  depth: number;
};
export type WallTrimDefinition = {
  id: string;
  centerY: number;
  zOffset: number;
  widthInset: number;
  height: number;
  depth: number;
  color: number;
};
/** A reusable, renderer-independent cuboid detail attached to an environment wall. */
export type WallStructuralBlockDefinition = {
  id: string;
  /** Optional room geometry recipe, resolved to `parts` when the environment loads. */
  recipeId?: string;
  position: readonly [number, number, number];
  size: readonly [number, number, number];
  color: number;
  /** Optional reusable shape recipe. Omitted values keep the original single-cuboid rendering. */
  shape?: WallStructuralShape;
  /** Explicit local cuboids let room packs make new wall details without renderer changes. */
  parts?: readonly WallStructuralPart[];
};
export type WallStructuralShape = "cuboid" | "frame" | "trimmed-panel" | "doorway" | "pillar" | "custom";
/** Keep authored compound wall details bounded for predictable preview and render cost. */
export const MAX_WALL_STRUCTURAL_PARTS = 32;
export type WallStructuralPart = {
  offset: readonly [number, number, number];
  size: readonly [number, number, number];
  color?: number;
  /** Optional emissive finish retained when a shared geometry recipe is placed on a wall. */
  emissive?: number;
  intensity?: number;
};

/** Geometry recipes shared by every environment pack and the authoring workbench. */
export const WALL_STRUCTURAL_SHAPES: readonly { id: WallStructuralShape; label: string }[] = [
  { id: "cuboid", label: "Solid block" },
  { id: "frame", label: "Wall frame" },
  { id: "trimmed-panel", label: "Trimmed panel" },
  { id: "doorway", label: "Open doorway" },
  { id: "pillar", label: "Capped column" },
  { id: "custom", label: "Custom pieces" },
];

/** Resolve a structural shape into local cuboids, keeping authored placement data renderer-independent. */
export function wallStructuralParts(
  shape: WallStructuralShape | undefined,
  size: readonly [number, number, number],
  authoredParts?: readonly WallStructuralPart[],
): readonly WallStructuralPart[] {
  if (authoredParts?.length) return authoredParts;
  const [width, height, depth] = size;
  const rail = Math.min(width / 2, height / 2, Math.max(0.001, Math.min(width, height) * 0.1));
  if (shape === "frame") {
    const parts: WallStructuralPart[] = [
      { offset: [0, -height / 2 + rail / 2, 0], size: [width, rail, depth] },
      { offset: [0, height / 2 - rail / 2, 0], size: [width, rail, depth] },
      { offset: [-width / 2 + rail / 2, 0, 0], size: [rail, height - rail * 2, depth] },
      { offset: [width / 2 - rail / 2, 0, 0], size: [rail, height - rail * 2, depth] },
    ];
    return parts.filter((part) => part.size.every((dimension) => dimension > 0));
  }
  if (shape === "trimmed-panel") {
    const trimDepth = depth * 0.24;
    return [
      { offset: [0, 0, -depth * 0.36], size: [width, height, depth * 0.28] },
      { offset: [0, -height / 2 + rail / 2, depth * 0.22], size: [width, rail, trimDepth] },
      { offset: [0, height / 2 - rail / 2, depth * 0.22], size: [width, rail, trimDepth] },
      { offset: [-width / 2 + rail / 2, 0, depth * 0.22], size: [rail, height - rail * 2, trimDepth] },
      { offset: [width / 2 - rail / 2, 0, depth * 0.22], size: [rail, height - rail * 2, trimDepth] },
    ];
  }
  if (shape === "doorway") {
    const jamb = Math.min(width / 3, height / 3, Math.max(0.025, Math.min(width * 0.12, height * 0.1)));
    return [
      { offset: [-width / 2 + jamb / 2, 0, 0], size: [jamb, height, depth] },
      { offset: [width / 2 - jamb / 2, 0, 0], size: [jamb, height, depth] },
      { offset: [0, height / 2 - jamb / 2, 0], size: [width, jamb, depth] },
    ];
  }
  if (shape === "pillar") {
    const capWidth = width * 1.22;
    const capHeight = Math.min(height * 0.2, Math.max(0.025, Math.min(width, height) * 0.12));
    const capDepth = depth * 1.16;
    return [
      { offset: [0, 0, 0], size: [width, height - capHeight * 2, depth] },
      { offset: [0, -height / 2 + capHeight / 2, 0], size: [capWidth, capHeight, capDepth] },
      { offset: [0, height / 2 - capHeight / 2, 0], size: [capWidth, capHeight, capDepth] },
    ];
  }
  return [{ offset: [0, 0, 0], size }];
}
export type EnvironmentSignDefinition = {
  /** Registered procedural asset ID, or an approved catalog ID when source is `catalog`. */
  assetId: string;
  source?: "procedural" | "catalog";
  variant?: number;
  position: readonly [number, number, number];
  size: readonly [number, number];
  frame: readonly { offset: readonly [number, number, number]; size: readonly [number, number, number]; color: number }[];
  halo: { size: readonly [number, number]; offset: readonly [number, number, number]; color: number; opacity: number };
  light: { offset: readonly [number, number, number]; color: number; distance: number; decay: number };
  /** Optional sign motion. Rooms opt in explicitly; omitted animation means a static sign. */
  animation?: SignMascotAnimationDefinition;
};
export type SignMascotAnimationDefinition = {
  /** Presentation behavior is content-selected; it is not inferred from the sign asset name. */
  kind: "happymachines-mascot";
  frameRate: number;
  lookInterval: readonly [number, number];
  lookDuration: number;
  returnDuration: number;
  returnPause: readonly [number, number];
  smileChance: number;
  smileDuration: number;
  gestures: readonly { x: number; y: number; rotation: number; skewX: number; skewY: number }[];
  anticipationRatio: number;
  overshootRatio: number;
  reboundRatio: number;
  keyframes: readonly { offset: number; scale: readonly [number, number]; easing: "ease-out" | "anticipation" }[];
  blinkInterval: readonly [number, number];
  blinkDuration: number;
  blinkCloseFraction: number;
  blinkClosedScale: number;
  doubleBlinkChance: number;
  doubleBlinkDelay: number;
  starInterval: readonly [number, number];
  starDuration: number;
  starTurns: number;
};
export const DEFAULT_SIGN_MASCOT_ANIMATION: SignMascotAnimationDefinition = {
  kind: "happymachines-mascot",
  frameRate: 30,
  lookInterval: [2.8, 4.6],
  lookDuration: 0.76,
  returnDuration: 0.48,
  returnPause: [0.4, 1.3],
  smileChance: 0.38,
  smileDuration: 0.48,
  gestures: [
    { x: -15, y: 0, rotation: -7, skewX: -5, skewY: 1 }, { x: 15, y: 0, rotation: 7, skewX: 5, skewY: -1 },
    { x: -4, y: -13, rotation: -3, skewX: -2, skewY: -4 }, { x: 5, y: 13, rotation: 4, skewX: 2, skewY: 4 },
    { x: -11, y: -9, rotation: -8, skewX: -4, skewY: -2 }, { x: 11, y: 9, rotation: 8, skewX: 4, skewY: 2 },
  ],
  anticipationRatio: 0.13,
  overshootRatio: 0.12,
  reboundRatio: 0.025,
  keyframes: [
    { offset: 0, scale: [1, 1], easing: "ease-out" },
    { offset: 0.14, scale: [0.97, 1.015], easing: "anticipation" },
    { offset: 0.67, scale: [1.025, 0.985], easing: "ease-out" },
    { offset: 0.86, scale: [1, 1], easing: "ease-out" },
    { offset: 1, scale: [1, 1], easing: "ease-out" },
  ],
  blinkInterval: [2.7, 5],
  blinkDuration: 0.175,
  blinkCloseFraction: 0.48,
  blinkClosedScale: 0.06,
  doubleBlinkChance: 0.22,
  doubleBlinkDelay: 0.335,
  starInterval: [3.6, 6.5],
  starDuration: 0.59,
  starTurns: 1,
};

/** Allowlisted scene actions and their stable semantic destinations. Room data can select these IDs but cannot run code. */
export const WORKSTATION_ACTIONS = {
  "open-agent-computer": { label: "Open agent computer", target: "computer", behavior: "open-agent-computer" },
  "assign-desk": { label: "Assign desk", target: "chair", behavior: "assign-desk" },
} as const;
export type WorkstationAffordance = keyof typeof WORKSTATION_ACTIONS;
export type WorkstationTargetKind = typeof WORKSTATION_ACTIONS[WorkstationAffordance]["target"];
export function isWorkstationAffordance(value: unknown): value is WorkstationAffordance {
  return typeof value === "string" && Object.hasOwn(WORKSTATION_ACTIONS, value);
}
function validSpriteInteraction(value: EnvironmentSpritePlacement["interaction"]): boolean {
  if (value === undefined) return true;
  if (!value || !value.hitArea || !Array.isArray(value.hitArea.offset) || value.hitArea.offset.length !== 3 ||
      !value.hitArea.offset.every(Number.isFinite) || !Array.isArray(value.hitArea.size) || value.hitArea.size.length !== 2 ||
      !value.hitArea.size.every((dimension) => Number.isFinite(dimension) && dimension > 0)) return false;
  // Accept the retired action in older custom packs, but scene inspection no longer executes it.
  if (value.affordance === "inspect") return (value.action === undefined || value.action === "open-team-update") &&
    typeof value.title === "string" && !!value.title.trim() && value.title.length <= 80 &&
    typeof value.description === "string" && !!value.description.trim() && value.description.length <= 500;
  return isWorkstationAffordance(value.affordance) &&
    typeof value.deskId === "string" && !!value.deskId.trim();
}
function validIdleMotion(value: EnvironmentIdleMotion | undefined): boolean {
  return value === undefined || (!!value &&
    Number.isFinite(value.bobAmplitude) && value.bobAmplitude >= 0 && value.bobAmplitude <= 0.08 &&
    Number.isFinite(value.swayAmplitude) && value.swayAmplitude >= 0 && value.swayAmplitude <= 0.12 &&
    Number.isFinite(value.speed) && value.speed > 0 && value.speed <= 8 &&
    (value.phase === undefined || Number.isFinite(value.phase)));
}
function spriteInteractionWithinRoom(
  position: readonly [number, number, number],
  interaction: SpriteInteractionDefinition | undefined,
  room: { halfWidth: number; back: number; front: number },
  depthBias = 0,
  rotationDegrees: 0 | 90 | 180 | 270 = 0,
): boolean {
  if (!interaction) return true;
  const [offsetX, , offsetZ] = interaction.hitArea.offset;
  const [width] = interaction.hitArea.size;
  const [centerOffsetX, , centerOffsetZ] = rotateGeometryOffset([offsetX, 0, offsetZ + depthBias], rotationDegrees);
  const [halfWidthX, , halfWidthZ] = rotateGeometryOffset([width / 2, 0, 0], rotationDegrees);
  const centerX = position[0] + centerOffsetX;
  const centerZ = position[2] + centerOffsetZ;
  return centerX - Math.abs(halfWidthX) >= -room.halfWidth && centerX + Math.abs(halfWidthX) <= room.halfWidth &&
    centerZ - Math.abs(halfWidthZ) >= room.back && centerZ + Math.abs(halfWidthZ) <= room.front;
}
/** Validate the shared sprite-placement contract used by both live rooms and showcase scenes. */
function validateSpritePlacements(
  value: unknown,
  room: { halfWidth: number; back: number; front: number },
  path: string,
  sceneLabel: string,
  allowInspectDepthBias = false,
): void {
  if (!Array.isArray(value) || value.some((placement: EnvironmentSpritePlacement | null | undefined) => !placement ||
      typeof placement.id !== "string" || !placement.id.trim() || typeof placement.assetId !== "string" || !placement.assetId.trim() ||
      (placement.source !== undefined && placement.source !== "procedural" && placement.source !== "catalog") ||
      (placement.variant !== undefined && (!Number.isInteger(placement.variant) || placement.variant < 0)) ||
      !Array.isArray(placement.position) || placement.position.length !== 3 || !placement.position.every((coordinate: unknown) =>
        typeof coordinate === "number" && Number.isFinite(coordinate)) ||
      !Array.isArray(placement.size) || placement.size.length !== 2 || !placement.size.every((dimension: unknown) =>
        typeof dimension === "number" && Number.isFinite(dimension) && dimension > 0) ||
      (placement.flipX !== undefined && typeof placement.flipX !== "boolean") ||
      (placement.castsShadow !== undefined && typeof placement.castsShadow !== "boolean") ||
      !validSpriteContact(placement.contact) || !validSpriteInteraction(placement.interaction) ||
      !validIdleMotion(placement.idleMotion)) ||
      new Set((value as EnvironmentSpritePlacement[]).map(placement => placement?.id)).size !== value.length) {
    invalidEnvironmentContent(path, `Environment sprite placements for ${sceneLabel} are invalid.`);
  }

  const placements = value as EnvironmentSpritePlacement[];
  const outOfBounds = placements.find(placement =>
    Math.abs(placement.position[0]) + placement.size[0] / 2 > room.halfWidth ||
    placement.position[2] < room.back || placement.position[2] > room.front);
  if (outOfBounds) {
    invalidEnvironmentContent(`${path}[${outOfBounds.id}].size`,
      `Environment sprite ${outOfBounds.id} for ${sceneLabel} extends beyond the room bounds.`);
  }
  const contactOutOfBounds = placements.find(placement => placement.contact && (
    placement.position[0] - placement.contact.size[0] / 2 < -room.halfWidth ||
    placement.position[0] + placement.contact.size[0] / 2 > room.halfWidth ||
    placement.position[2] - placement.contact.size[1] / 2 < room.back ||
    placement.position[2] + placement.contact.size[1] / 2 > room.front));
  if (contactOutOfBounds) {
    invalidEnvironmentContent(`${path}[${contactOutOfBounds.id}].contact.size`,
      `Environment sprite ${contactOutOfBounds.id} floor contact extends beyond the room bounds.`);
  }
  if (placements.some(placement => !spriteInteractionWithinRoom(placement.position, placement.interaction, room,
      allowInspectDepthBias && placement.interaction?.affordance === "inspect" ? 0.02 : 0))) {
    invalidEnvironmentContent(`${path}[].interaction.hitArea`,
      `Environment sprite click target for ${sceneLabel} extends beyond the room bounds.`);
  }
}
function validateGeometryPlacements(
  value: unknown,
  room: { halfWidth: number; back: number; front: number },
  path: string,
  transitions: readonly EnvironmentRearTransition[] = [],
): void {
  const validTuple = (tuple: unknown, length: number, positive = false): tuple is number[] =>
    Array.isArray(tuple) && tuple.length === length && tuple.every((coordinate: unknown) =>
      typeof coordinate === "number" && Number.isFinite(coordinate) && (!positive || coordinate > 0));
  const validColor = (color: unknown) => Number.isInteger(color) && (color as number) >= 0 && (color as number) <= 0xffffff;
  if (!Array.isArray(value) || value.length > 256 || value.some((placement: EnvironmentGeometryPlacement | null | undefined) =>
      !placement || typeof placement.id !== "string" || !placement.id.trim() ||
      (placement.groundOwnerId !== undefined && (typeof placement.groundOwnerId !== "string" || !placement.groundOwnerId.trim())) ||
      !validTuple(placement.position, 3) ||
      (placement.rotationDegrees !== undefined && !([0, 90, 180, 270] as const).includes(placement.rotationDegrees)) ||
      (placement.interaction !== undefined && (placement.interaction.affordance !== "inspect" ||
        !validSpriteInteraction(placement.interaction))) ||
      !Array.isArray(placement.pieces) || placement.pieces.length < 1 || placement.pieces.length > 64 ||
      placement.pieces.some(piece => !piece || !validTuple(piece.offset, 3) || !validTuple(piece.size, 3, true) ||
        !validColor(piece.color) || (piece.emissive !== undefined && !validColor(piece.emissive)) ||
        (piece.intensity !== undefined && (!Number.isFinite(piece.intensity) || piece.intensity < 0 || piece.intensity > 8))))) {
    invalidEnvironmentContent(path, "Geometry placements must contain valid room positions and 1–64 finite, colored box pieces.");
  }
  const placements = value as EnvironmentGeometryPlacement[];
  const duplicateIds = new Set<string>();
  for (const placement of placements) {
    if (duplicateIds.has(placement.id)) invalidEnvironmentContent(`${path}[${placement.id}].id`, "Geometry placement IDs must be unique.");
    duplicateIds.add(placement.id);
    const bounds = geometryPlacementBounds(placement);
    if (placement.groundOwnerId !== undefined) {
      const owner = transitions.find(transition => transition.id === placement.groundOwnerId);
      if (!owner || placement.interaction || bounds.minX < owner.ground.minX || bounds.maxX > owner.ground.maxX ||
          bounds.minZ < owner.ground.minZ || bounds.maxZ > owner.ground.maxZ) {
        invalidEnvironmentContent(`${path}[${placement.id}].pieces`, "Geometry fixture must fit its owned exterior ground and cannot have an exterior click target.");
      }
    } else if (bounds.minX < -room.halfWidth || bounds.maxX > room.halfWidth || bounds.minZ < room.back || bounds.maxZ > room.front) {
      invalidEnvironmentContent(`${path}[${placement.id}].pieces`, "Geometry fixture extends beyond the room bounds after rotation.");
    }
    if (placement.interaction && !spriteInteractionWithinRoom(placement.position, placement.interaction, room, 0.02,
        placement.rotationDegrees ?? 0)) {
      invalidEnvironmentContent(`${path}[${placement.id}].interaction.hitArea`, "Geometry fixture click target extends beyond the room bounds.");
    }
  }
}
function workstationInteractionWithinRoom(
  placement: WorkstationPlacementDefinition,
  interaction: NonNullable<WorkstationObjectDefinition["interaction"]>,
  room: { halfWidth: number; back: number; front: number },
): boolean {
  const [offsetX, , offsetZ] = interaction.hitArea.offset;
  const [width] = interaction.hitArea.size;
  const [centerOffsetX, centerOffsetZ] = rotateWorkstationOffset(placement, [offsetX, offsetZ]);
  const [halfWidthX, halfWidthZ] = rotateWorkstationOffset(placement, [width / 2, 0]);
  const centerX = placement.position.x + centerOffsetX;
  const centerZ = placement.position.z + centerOffsetZ;
  return centerX - Math.abs(halfWidthX) >= -room.halfWidth && centerX + Math.abs(halfWidthX) <= room.halfWidth &&
    centerZ - Math.abs(halfWidthZ) >= room.back && centerZ + Math.abs(halfWidthZ) <= room.front;
}
export type WorkstationInteractionDefinition = {
  /** Semantic action offered by this surface; it is independent of rendering. */
  affordance: WorkstationAffordance;
  /** Invisible clickable area, authored separately from the sprite silhouette. */
  hitArea: {
    /** Local [x, y, z] offset from the workstation origin. */
    offset: readonly [number, number, number];
    /** World-space width and height of the clickable surface. */
    size: readonly [number, number];
  };
};
export type WorkstationGroundingShadow = {
  /** Local [x, z] offset from the workstation origin. */
  offset: readonly [number, number];
  /** World-space [width, depth] for the existing soft contact shadow. */
  size: readonly [number, number];
  y?: number;
  opacity?: number;
};
export type WorkstationDecorationKind = "plant" | "mug" | "lamp" | "books" | "notes" | "headphones";
/** Optional desk-top details authored relative to the workstation origin. */
export type WorkstationDecorationDefinition = {
  offset: readonly [number, number, number];
  size: readonly [number, number];
};
export type WorkstationDecorationEffect = { steam: { offset: readonly [number, number, number]; size: readonly [number, number] } };
export type WorkstationRecoveryCue = "interrupted" | "error" | "disconnected";
/** Room-authored colors that let the scene communicate real harness activity. */
export type WorkstationActivityPalette = {
  activity: Record<LiveNoticeActivity, number>;
  recovery: Record<WorkstationRecoveryCue, number>;
};
/** Safe words in normalized tool labels used only to choose a workstation cue. */
/** Fallback colors preserve the original office until a room authors its own palette. */
export const DEFAULT_WORKSTATION_ACTIVITY_PALETTE: WorkstationActivityPalette = {
  activity: {
    idle: 0xa6c9be,
    thinking: 0xdeb77f,
    terminal: 0x8bbde0,
    checks: 0x79bc9d,
    research: 0xa6c993,
    editing: 0xe4a182,
    delegating: 0xb6a0d4,
    working: 0x79c8ba,
    complete: 0x63c792,
    review: 0x9b8bd1,
    blocked: 0xd9858b,
  },
  recovery: { interrupted: 0xe0b36f, error: 0xd9858b, disconnected: 0x8a98aa },
};
export type WorkstationIdleContent = "brand-mark" | "off" | { assetId: string; source: "catalog" };
export type WorkstationObjectDefinition = {
  id: "desk" | WorkstationTargetKind;
  /** Any approved low-level sprite; the semantic id controls interaction behavior. */
  assetId: string;
  /** Optional renderer capability for objects that display live harness activity. */
  sceneBehavior?: "live-monitor";
  /** Optional fixed sprite variant. When omitted, eligible assets vary deterministically by desk. */
  variant?: number;
  target?: WorkstationTargetKind;
  interaction?: WorkstationInteractionDefinition;
  groundingShadow?: WorkstationGroundingShadow;
  /** Local [x, y, z] offset from the authored workstation position. */
  offset: readonly [number, number, number];
  /** World-space width and height used by the current cutout renderer. */
  size: readonly [number, number];
  /** Optional live-screen rectangle relative to this object's authored offset. */
  screen?: { offset: readonly [number, number, number]; size: readonly [number, number];
    /** What a computer shows when idle. Older packs keep the HappyMachines mark. */
    idleContent?: WorkstationIdleContent } | null;
  /** Optional approved catalog sprite layered over the fallback computer cutout. */
  replacementSprite?: { assetId: string; anchorOffset: readonly [number, number, number]; height: number } | null;
  castsShadow?: boolean;
};
export type WorkstationPresentationDefinition = {
  /** Local positions and sizes for activity cues around the rendered computer. */
  activityHalo: { offset: readonly [number, number, number]; size: readonly [number, number] };
  screenGlow: { offset: readonly [number, number, number]; distance: number; decay: number };
  statusLight: { offset: readonly [number, number, number]; size: readonly [number, number];
    idleColor: number; workingColor: number; unavailableColor: number };
  notice: { offset: readonly [number, number, number]; size: readonly [number, number]; liveSize?: readonly [number, number] };
};
/** Former shared renderer placements, used when a room pack omits presentation tuning. */
export const DEFAULT_WORKSTATION_PRESENTATION: WorkstationPresentationDefinition = {
  activityHalo: { offset: [-0.1, 1.08, -0.72], size: [1.47, 1.33] },
  screenGlow: { offset: [0, 1.35, -0.54], distance: 3.1, decay: 2 },
  statusLight: { offset: [0.43, 0.82, -0.55], size: [0.18, 0.27],
    idleColor: 0xa6c9be, workingColor: 0xffffff, unavailableColor: 0x5e5263 },
  notice: { offset: [0, 2.06, -0.57], size: [0.58, 0.58], liveSize: [0.7, 0.7] },
};
/** Original workstation screen, retained when older room packs omit this authored detail. */
export const DEFAULT_LIVE_MONITOR_SCREEN = { offset: [0, 0.002, 0.192] as const, size: [0.7333333333, 0.385] as const };
export type WorkstationDefinition = {
  id: string;
  /** Human-readable name for room authors; older packs can continue using the stable ID. */
  name?: string;
  objects: readonly WorkstationObjectDefinition[];
  /** Activity and recovery colors used by the shared monitor/halo renderer. */
  activityPalette?: WorkstationActivityPalette;
  /** Workstation-local layout for live activity lights, halo, status and placard. */
  presentation?: WorkstationPresentationDefinition;
  /** Room-authored, presentation-only classification for provider-neutral tool labels. */
  activityKeywords?: WorkstationActivityKeywords;
  /** Props the workstation may place in its authored slots, in deterministic variation order. */
  decorationKinds: readonly WorkstationDecorationKind[];
  decorationSlots: readonly WorkstationDecorationDefinition[];
  decorationEffects: Partial<Record<WorkstationDecorationKind, WorkstationDecorationEffect>>;
};

/** Resolve a desk's authored workstation recipe while keeping older room packs compatible. */
export function workstationDefinitionFor(
  environment: Pick<WorldEnvironmentDefinition, "workstation" | "workstations">,
  workstationId: string,
): WorkstationDefinition {
  if (environment.workstation.id === workstationId) return environment.workstation;
  const workstation = environment.workstations?.find((item) => item.id === workstationId);
  // Pack validation rejects missing recipe references at authoring and load
  // boundaries. Keep a live scene usable if stale runtime content nevertheless
  // reaches the renderer (for example during a hot reload): render the room's
  // standard station instead of taking down the whole 3D surface.
  return workstation ?? environment.workstation;
}
/** A stable, semantic desk slot placed in an environment. */
export type WorkstationPlacementDefinition = {
  id: string;
  /** Stable logical seat number used to bind saved agents to this room layout. */
  slot: number;
  workstationId: string;
  position: EnvironmentPoint;
  /** Clockwise quarter-turn around the vertical axis; zero preserves the current room layout. */
  rotationDegrees?: 0 | 90 | 180 | 270;
  /** Floor-space reserved by this workstation, relative to its authored position. */
  footprint: { offset: readonly [number, number]; size: readonly [number, number] };
  /** Local [x, z] point where the assigned agent waits or sits at this desk. */
  approachOffset: readonly [number, number];
};
/** A stable decorative plant placement with authored scale and facing. */
export type PlantPlacementDefinition = { id: string; position: EnvironmentPoint; size: number; flipX: boolean } & EnvironmentAssetReference;
/** Stable authored position for a floor lamp assembly in an environment. */
export type FloorLampPlacementDefinition = { id: string; position: EnvironmentPoint };
/** Authored floor-space blocker for props whose rendered bounds are not a reliable floor footprint. */
export type EnvironmentNavigationObstacle = { id: string; position: EnvironmentPoint; size: readonly [number, number] };
/** Small, presentation-only clearances used when routing agents around room furniture. */
export type EnvironmentNavigationTuning = {
  /** Extra space around furniture so walking sprites do not visibly clip it. */
  characterClearance: number;
  /** Extra inset used to keep route waypoints just outside obstacle corners. */
  waypointInset: number;
};
export const DEFAULT_ENVIRONMENT_NAVIGATION_TUNING: EnvironmentNavigationTuning = {
  characterClearance: 0.18,
  waypointInset: 0.015,
};
/** Reusable floor-lamp geometry, glow pools, and point-light anchors. */
export type FloorLampStructureDefinition = {
  base: { centerY: number; size: readonly [number, number, number]; color: number };
  pole: { centerY: number; size: readonly [number, number, number]; color: number };
  shade: { centerY: number; size: readonly [number, number, number]; color: number; emissive: number; intensity: number };
  shadeCap: { centerY: number; size: readonly [number, number, number]; color: number };
  pool: { size: readonly [number, number]; y: number; zOffset: number; color: number };
  halo: { size: readonly [number, number]; y: number; zOffset: number; color: number };
  light: { y: number; zOffset: number; color: number; distance: number; decay: number };
};
/** Stable authored position and footprint for an environment rug. */
export type RugPlacementDefinition = { id: string; position: EnvironmentPoint; size: readonly [number, number]; surfaceY?: number;
  palette?: EnvironmentLoungeRugPalette };
/** Previous shared rug height, retained when loading older room packs. */
export const DEFAULT_LOUNGE_RUG_SURFACE_Y = 0.053;
/** Lounge furniture is authored as placed sprite layers and a ground shadow. */
export type LoungeSofaDefinition = {
  id: string;
  position: EnvironmentPoint;
  body: EnvironmentAssetReference & { offset: readonly [number, number, number]; centerY: number; size: readonly [number, number] };
  front: EnvironmentAssetReference & { offset: readonly [number, number, number]; centerY: number; size: readonly [number, number] };
  groundingShadow: { offset: readonly [number, number]; size: readonly [number, number]; y: number; opacity: number };
};
/** Optional progression decor is placed by room data and drawn by the shared renderer. */
export type EnvironmentDecorativeUpgrades = {
  garden?: {
    plants: readonly ({ id: string; position: EnvironmentPoint; height: number; flipX: boolean } & EnvironmentAssetReference)[];
  };
  rug?: { position: EnvironmentPoint; radius: number; y: number; color: number };
  lamp?: {
    fixtures: readonly { id: string; position: EnvironmentPoint; centerY: number; size: readonly [number, number, number]; color: number; emissive: number; intensity: number }[];
  };
};
const DEFAULT_DECORATIVE_RUG_Y = 0.07;
/** Authored window opening and frame dimensions for an environment wall. */
export type WallWindowDefinition = {
  openingHalfWidth: number; openingHeight: number;
  skySize: readonly [number, number]; foliageSize: readonly [number, number]; glassSize: readonly [number, number];
  /** Tint used for authored outdoor foliage and the glass layer. Optional for older room packs. */
  exterior: { foliagePalette: readonly [string, string, string, string, string]; glassColor: number; skyBaseColor: number };
  glassZOffset: number;
  sill: { y: number; zOffset: number; size: readonly [number, number, number] };
  header: { y: number; zOffset: number; size: readonly [number, number, number] };
  mullions: { offsets: readonly number[]; zOffset: number; size: readonly [number, number, number] };
  /** Footprint of the shared sun/moon shaft and floor pool drawn from each window. */
  sunlight: { sourceWidth: number; floorWidth: number; sourceHeightOffset: number; sourceZOffset: number;
    floorY: number; poolSize: readonly [number, number]; poolY: number };
};
/** Keeps legacy rooms visually identical while letting new rooms tune window light geometry. */
const DEFAULT_WINDOW_SUNLIGHT: WallWindowDefinition["sunlight"] = {
  sourceWidth: 1.64, floorWidth: 2.3, sourceHeightOffset: 0.06, sourceZOffset: 0.2,
  floorY: 0.08, poolSize: [2.05, 2.2], poolY: 0.067,
};
export type WallSeamDefinition = { centerY: number; zOffset: number; size: readonly [number, number, number]; color: number };
export type WallSconceDefinition = {
  wash: { size: readonly [number, number]; position: readonly [number, number] };
  mount: { y: number; zOffset: number; size: readonly [number, number, number]; color: number };
  bulb: { y: number; zOffset: number; size: readonly [number, number, number]; color: number; emissive: number; intensity: number };
  light: { y: number; zOffset: number; color: number; distance: number; decay: number };
};

const baseDeskPositions = [
  { x: -1, z: 0.15 }, { x: 0.85, z: 0.15 },
  { x: -2.35, z: 1.75 }, { x: 2.25, z: 1.75 },
] as const;

const extraDeskPositions = [
  { x: -4.7, z: -0.35 }, { x: 4.7, z: -0.35 },
  { x: -6.8, z: -0.35 }, { x: 6.8, z: -0.35 },
  { x: -4.7, z: 1.65 }, { x: 4.7, z: 1.65 },
  { x: -6.8, z: 1.65 }, { x: 6.8, z: 1.65 },
  { x: -4.7, z: 3.65 }, { x: 4.7, z: 3.65 },
  { x: -6.8, z: 3.65 }, { x: 6.8, z: 3.65 },
] as const;
const workstationId = "happymachines.standard-workstation";
/** Bound authored seat IDs so malformed room packs cannot allocate huge actor arrays. */
export const MAX_WORKSTATION_SLOT = 127;
const deskPlacements: readonly WorkstationPlacementDefinition[] = [...baseDeskPositions, ...extraDeskPositions]
  .map((position, index) => ({
    id: `office-desk-${String(index + 1).padStart(2, "0")}`,
    slot: index,
    workstationId,
    position,
    rotationDegrees: 0 as const,
    // This is a walkability footprint, not the sprite's transparent cutout bounds.
    // Keeping the chair approach outside it gives future navigation a reliable
    // destination without changing the current renderer or actor positions.
    footprint: { offset: [0, -0.56] as const, size: [1.55, 0.95] as const },
    // Keep today's actor placement unchanged while making it an authored
    // destination that a differently arranged workstation can adjust.
    approachOffset: [0, 0] as const,
  }));

/** Canonical live room, authored in the same versioned JSON format as room packs. */
export const LIVE_OFFICE_ENVIRONMENT: WorldEnvironmentDefinition = loadEnvironmentDefinition(liveOfficeContent);
/** Compatibility export for renderer callers that use the live room schedule as a fallback. */
export const LIVE_OFFICE_DAYLIGHT: readonly EnvironmentDaylightKeyframe[] = LIVE_OFFICE_ENVIRONMENT.daylight;

/** Create a minimal room-editing scaffold from shared room recipes, with no inherited set dressing. */
export function createBlankEnvironmentDefinition(id: string, name: string): WorldEnvironmentDefinition {
  const source = LIVE_OFFICE_ENVIRONMENT;
  const firstDesk = source.desks[0];
  if (!firstDesk) throw new Error("The shared room template needs one workstation for a valid room scaffold.");
  const definition = loadEnvironmentDefinition({
    ...source,
    id,
    name,
    defaultDeskCount: 1,
    desks: [{ ...firstDesk, id: `${id}.desk-1`, slot: 0 }],
    divider: undefined,
    lounge: undefined,
    coffee: undefined,
    plants: [],
    spritePlacements: [],
    geometryPlacements: [],
    geometryRecipes: [],
    characterPlacements: [],
    navigationObstacles: [],
    localLights: [],
    floorLamps: [],
    loungeRugs: [],
    upgrades: undefined,
    sign: undefined,
    wall: { ...source.wall, structuralBlocks: [], bookcases: [], posters: [] },
    gameScene: {
      ...source.gameScene,
      core: undefined,
      coffeeCounter: undefined,
      titleSign: null,
      plants: [],
      spritePlacements: [],
      geometryPlacements: [],
      geometryRecipes: [],
      wall: { ...source.gameScene.wall, bookcases: [], bookcaseX: [] },
    },
  });
  validateEnvironmentDefinition(definition);
  return definition;
}

/** Wall-only fixture used by the original game scene; live rooms use their own wall data. */
export type EnvironmentWallProfile = WorldEnvironmentDefinition["wall"] & { surfaces: EnvironmentSurfacePalette };
/** Compose the game scene's authored wall layout with shared wall construction recipes. */
export function gameSceneWallProfile(environment: WorldEnvironmentDefinition): EnvironmentWallProfile {
  const layout = environment.gameScene.wall;
  const legacyBookcaseX = layout.bookcaseX ?? [];
  return { ...environment.wall,
    windowCenters: [...layout.windowCenters],
    structuralSeams: [...layout.structuralSeams],
    sconceCenters: [...layout.sconceCenters],
    bookcases: layout.bookcases
      ? layout.bookcases.map(bookcase => ({ ...bookcase, frame: bookcase.frame ?? DEFAULT_WALL_BOOKCASE_FRAME }))
      : environment.wall.bookcases.slice(0, legacyBookcaseX.length).map((bookcase, index) => ({ ...bookcase,
        position: [legacyBookcaseX[index], bookcase.position[1], bookcase.position[2]],
      })),
    surfaces: environment.surfaces,
  };
}

/** Validate the shared decorative wall recipe against the game room without coupling it to live agent data. */
export function validateEnvironmentWallProfile(
  profile: EnvironmentWallProfile,
  room: WorldEnvironmentDefinition["room"],
  availableAssets: readonly { id: string; variants: number }[],
): void {
  const finite = (value: number) => Number.isFinite(value);
  const color = (value: number) => Number.isInteger(value) && value >= 0 && value <= 0xffffff;
  const validParts = (parts: readonly WallStructuralPart[] | undefined, bounds: readonly [number, number, number]) => parts === undefined ||
    Array.isArray(parts) && parts.length > 0 && parts.length <= MAX_WALL_STRUCTURAL_PARTS && parts.every((part) =>
      Array.isArray(part.offset) && part.offset.length === 3 && part.offset.every(finite) &&
      Array.isArray(part.size) && part.size.length === 3 && part.size.every((value: number) => finite(value) && value > 0) &&
      part.offset.every((offset: number, axis: number) => Math.abs(offset) + part.size[axis] / 2 <= bounds[axis] / 2) &&
      (part.color === undefined || color(part.color)));
  const centers = [...profile.windowCenters, ...profile.structuralSeams, ...profile.sconceCenters];
  if (centers.some((x) => !finite(x) || Math.abs(x) > room.halfWidth)) {
    invalidEnvironmentContent("wall.centers", "Showcase wall has a fixture outside the room bounds.");
  }
  if (!profile.sections.length || profile.sections.some((section) => !finite(section.centerY) ||
      !finite(section.height) || section.height <= 0 || !finite(section.depth) || section.depth <= 0) ||
      !finite(profile.cap.centerY) || !finite(profile.cap.zOffset) || profile.cap.height <= 0 || profile.cap.depth <= 0 ||
      profile.trim.some((piece) => !finite(piece.centerY) || !finite(piece.zOffset) || piece.widthInset < 0 ||
        piece.widthInset >= room.halfWidth * 2 || piece.height <= 0 || piece.depth <= 0 || !color(piece.color)) ||
      (profile.structuralBlocks ?? []).some((piece) => !piece || !piece.id ||
        !Array.isArray(piece.position) || piece.position.length !== 3 || piece.position.some((value) => !finite(value)) ||
        !Array.isArray(piece.size) || piece.size.length !== 3 || piece.size.some((value) => !finite(value) || value <= 0) ||
        Math.abs(piece.position[0]) + piece.size[0] / 2 > room.halfWidth ||
        piece.position[2] - piece.size[2] / 2 < -0.75 || piece.position[2] + piece.size[2] / 2 > 0.75 ||
        !color(piece.color) || (piece.shape !== undefined && !WALL_STRUCTURAL_SHAPES.some((shape) => shape.id === piece.shape)) ||
        !validParts(piece.parts, piece.size))) {
    invalidEnvironmentContent("wall.sections | wall.structuralBlocks | wall.cap | wall.trim", "Showcase wall profile has invalid wall geometry.");
  }
  for (const placement of [...profile.posters, ...profile.bookcases]) {
    const asset = availableAssets.find(({ id }) => id === placement.assetId);
    if (!asset || placement.variant >= asset.variants) {
      invalidEnvironmentContent(`wall[${placement.id}].assetId`, `Showcase wall placement ${placement.id} references an unknown asset or variant.`);
    }
    const backMountAllowance = "frame" in placement && placement.frame ? 1 : 0;
    if (placement.position.length !== 3 || placement.position.some((value) => !finite(value)) ||
        Math.abs(placement.position[0]) > room.halfWidth || placement.position[2] < room.back - backMountAllowance || placement.position[2] > room.front ||
        placement.size.some((value) => !finite(value) || value <= 0)) {
      invalidEnvironmentContent(`wall[${placement.id}]`, `Showcase wall placement ${placement.id} is outside the room or has invalid dimensions.`);
    }
    if ("interaction" in placement && placement.interaction && !validSpriteInteraction(placement.interaction)) {
      invalidEnvironmentContent(`wall.posters[${placement.id}].interaction`, `Showcase poster ${placement.id} has an invalid inspect card.`);
    }
  }
}

/** Non-production fixture that exercises rotated workstation layout and bounds. */
export const WORKSTATION_ROTATION_FIXTURE: WorldEnvironmentDefinition = {
  ...LIVE_OFFICE_ENVIRONMENT,
  id: "happymachines.workstation-rotation-fixture",
  name: "Workstation rotation fixture",
  desks: LIVE_OFFICE_ENVIRONMENT.desks.map((desk, index) => ({
    ...desk,
    ...(index === 0 ? { position: { x: 0, z: -3 } } : {}),
    rotationDegrees: index === 0 ? 90 : 0,
  })),
};

/** Fail early for malformed authored content while keeping the renderer fallback-free. */
export function validateEnvironmentDefinition(environment: WorldEnvironmentDefinition): void {
  const stableId = typeof environment?.id === "string" && /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(environment.id);
  if (!environment || environment.version !== 1 || !stableId ||
      typeof environment.name !== "string" || !environment.name.trim()) {
    invalidEnvironmentContent("version | id | name", "Environment version, namespaced id, and name are required (for example, happymachines.night-studio).");
  }
  const { room, desks, divider, lounge, wall } = environment;
  const finite = (value: number) => Number.isFinite(value);
  const positiveDimensions = (values: readonly number[]) => Array.isArray(values) && values.length > 0 &&
    values.every(value => finite(value) && value > 0);
  const pointListIsValid = (points: readonly EnvironmentPoint[]) => Array.isArray(points) &&
    points.every((point) => point && finite(point.x) && finite(point.z));
  const pointIsInsideRoom = (point: EnvironmentPoint) => Math.abs(point.x) <= room.halfWidth &&
    point.z >= room.back && point.z <= room.front;
  if (!room || !finite(room.halfWidth) || !(room.halfWidth > 0) || !finite(room.back) || !finite(room.front) ||
      !(room.front > room.back) || !finite(room.windowY)) {
    invalidEnvironmentContent("room", `Environment ${environment.id} has invalid room bounds.`);
  }
  const surfaces = environment.surfaces;
  const isColor = (color: number) => Number.isInteger(color) && color >= 0 && color <= 0xffffff;
  if (!surfaces || !isColor(surfaces.floorBase) || !Array.isArray(surfaces.floorBoards) ||
      surfaces.floorBoards.length !== 6 || surfaces.floorBoards.some(color => !isColor(color)) ||
      ![surfaces.floorEdge, surfaces.wall, surfaces.wallEmissive, surfaces.trim, surfaces.wallCap].every(isColor) ||
      (surfaces.loungeRug !== undefined && !Object.values(surfaces.loungeRug).every(isColor)) ||
      !finite(surfaces.wallEmissiveIntensity) || surfaces.wallEmissiveIntensity < 0 ||
      !surfaces.themes || ![surfaces.themes.light, surfaces.themes.dark].every(theme => theme &&
        isColor(theme.wall) && isColor(theme.wallEmissive) && finite(theme.wallEmissiveIntensity) &&
        theme.wallEmissiveIntensity >= 0)) {
    invalidEnvironmentContent("surfaces", `Environment ${environment.id} has an invalid surface palette.`);
  }
  const lightingPalette = environment.lightingPalette;
  if (!lightingPalette || ![lightingPalette.moonDirect, lightingPalette.moonAmbient,
    lightingPalette.moonBounce, lightingPalette.warmAmbient, lightingPalette.nightFoliage,
    lightingPalette.groundBounce, lightingPalette.agentFocusHalo].every(isColor)) {
    invalidEnvironmentContent("lightingPalette", `Environment ${environment.id} has an invalid lighting palette.`);
  }
  const lightingRig = environment.lightingRig;
  const validTintedLight = (light: { tint: number; intensityScale: number } | undefined) => !!light &&
    isColor(light.tint) && finite(light.intensityScale) && light.intensityScale >= 0;
  const validLightPosition = (position: readonly number[] | undefined) => Array.isArray(position) &&
    position.length === 3 && position.every(finite);
  if (!lightingRig || !validTintedLight(lightingRig.ambient) || !lightingRig.hemisphere ||
      !isColor(lightingRig.hemisphere.skyTint) || !isColor(lightingRig.hemisphere.groundTint) ||
      !finite(lightingRig.hemisphere.intensityScale) || lightingRig.hemisphere.intensityScale < 0 ||
      !validTintedLight(lightingRig.sun) || !validLightPosition(lightingRig.sun.position) ||
      !validLightPosition(lightingRig.sun.nightPosition) ||
      !lightingRig.workstationFill || !isColor(lightingRig.workstationFill.color) ||
      ![lightingRig.workstationFill.intensityScale, lightingRig.workstationFill.distance, lightingRig.workstationFill.decay]
        .every(value => finite(value) && value >= 0) || !validLightPosition(lightingRig.workstationFill.position)) {
    invalidEnvironmentContent("lightingRig", `Environment ${environment.id} has an invalid static lighting rig.`);
  }
  const localLights = environment.localLights;
  const validLocalLightGround = (light: EnvironmentPointLight) => {
    const [x, , z] = light.position;
    if (light.groundOwnerId === undefined) {
      return Math.abs(x) <= environment.room.halfWidth && z >= environment.room.back && z <= environment.room.front;
    }
    if (typeof light.groundOwnerId !== "string" || !light.groundOwnerId.trim() ||
        !Array.isArray(environment.rearTransitions)) return false;
    const owner = environment.rearTransitions.find(transition => transition?.id === light.groundOwnerId);
    return !!owner?.ground && x >= owner.ground.minX && x <= owner.ground.maxX &&
      z >= owner.ground.minZ && z <= owner.ground.maxZ;
  };
  if (!Array.isArray(localLights) || localLights.length > 32 ||
      localLights.some(light => !light || typeof light.id !== "string" || !light.id.trim() || light.id.length > 100 ||
        !validLightPosition(light.position) || !validLocalLightGround(light) ||
        light.position[1] < 0 || light.position[1] > 30 || !isColor(light.color) ||
        !finite(light.intensity) || light.intensity < 0 || light.intensity > 20 ||
        !finite(light.distance) || light.distance <= 0 || light.distance > 80 ||
        !finite(light.decay) || light.decay <= 0 || light.decay > 8 ||
        light.nightBoost !== undefined && (!finite(light.nightBoost) || light.nightBoost < 0 || light.nightBoost > 8)) ||
      new Set(localLights.map(light => light.id)).size !== localLights.length) {
    invalidEnvironmentContent("localLights[]", `Environment ${environment.id} has invalid local point-light definitions.`);
  }
  const lightingResponse = environment.lightingResponse;
  const lightingScales = lightingResponse && [lightingResponse.directSunScale, lightingResponse.directMoonScale,
    lightingResponse.moonStrengthReference, lightingResponse.nightSunReference, lightingResponse.shadowSunReference,
    lightingResponse.plantDaylightReference, lightingResponse.sunSideReference, lightingResponse.ambientIntensityScale,
    lightingResponse.hemisphereIntensityScale];
  const lightingBlends = lightingResponse && [lightingResponse.moonWindowBlend, lightingResponse.moonAmbientBlend,
    lightingResponse.foliageNightBlend, lightingResponse.warmthBase, lightingResponse.warmthNightReduction,
    lightingResponse.sunShaftBlend, lightingResponse.moonShaftBlend, lightingResponse.sunPoolBlend,
    lightingResponse.moonPoolBlend];
  if (!lightingResponse || !lightingScales?.every(value => finite(value) && value > 0) ||
      !lightingBlends?.every(value => finite(value) && value >= 0 && value <= 1)) {
    invalidEnvironmentContent("lightingResponse", `Environment ${environment.id} has invalid lighting response settings.`);
  }
  const validFloorRecipe = (floor: FloorSurfaceRecipe | undefined) => !!floor &&
      (floor.pattern === undefined || floor.pattern === "wood-plank" || floor.pattern === "square-tile") &&
      (floor.tileSize === undefined || (Array.isArray(floor.tileSize) && floor.tileSize.length === 2 &&
        floor.tileSize.every(value => Number.isInteger(value) && value >= 16 && value <= 512))) &&
      (floor.groutWidth === undefined || (Number.isInteger(floor.groutWidth) && floor.groutWidth >= 1 && floor.groutWidth <= 24)) &&
      (floor.pattern !== "square-tile" || ((floor.tileSize ?? [96, 96]).every(value => value > (floor.groutWidth ?? 5) * 2))) &&
      Array.isArray(floor.textureSize) && floor.textureSize.length === 2 &&
      !floor.textureSize.some((dimension) => !Number.isInteger(dimension) || dimension <= 0) &&
      Number.isInteger(floor.rowHeight) && floor.rowHeight >= 18 &&
      Array.isArray(floor.rowStartOffsets) && floor.rowStartOffsets.length === 2 &&
      !floor.rowStartOffsets.some((offset) => !finite(offset)) &&
      Number.isInteger(floor.plankWidthMin) && floor.plankWidthMin > 0 &&
      Number.isInteger(floor.plankWidthVariation) && floor.plankWidthVariation > 0 &&
      finite(floor.planeInset) && floor.planeInset >= 0 && floor.planeInset < Math.min(room.halfWidth * 2, room.front - room.back) &&
      finite(floor.edgeHeight) && floor.edgeHeight > 0 && finite(floor.planeY) &&
      finite(floor.shadeY) && floor.shadeY >= 0 && finite(floor.contactY) && floor.contactY >= 0;
  const floor = environment.floor;
  if (!validFloorRecipe(floor)) {
    invalidEnvironmentContent("floor", `Environment ${environment.id} has an invalid floor recipe.`);
  }
  if (!environment.camera || !Array.isArray(environment.camera.position) || environment.camera.position.length !== 3 ||
      environment.camera.position.some((coordinate) => !finite(coordinate)) ||
      !Array.isArray(environment.camera.target) || environment.camera.target.length !== 3 ||
      environment.camera.target.some((coordinate) => !finite(coordinate)) ||
      !finite(environment.camera.fieldOfView) || environment.camera.fieldOfView <= 0 || environment.camera.fieldOfView >= 180 ||
      !finite(environment.camera.shadowExtent) || environment.camera.shadowExtent <= 0 || environment.camera.shadowExtent > 1000 ||
      !validCameraInteraction(environment.camera.interaction) ||
      (environment.camera.backgroundFocus !== undefined && (!finite(environment.camera.backgroundFocus.range) ||
        environment.camera.backgroundFocus.range < 0 || !finite(environment.camera.backgroundFocus.falloff) ||
        environment.camera.backgroundFocus.falloff <= 0 || !finite(environment.camera.backgroundFocus.maxBlurPixels) ||
        environment.camera.backgroundFocus.maxBlurPixels <= 0 || environment.camera.backgroundFocus.maxBlurPixels > 2))) {
    invalidEnvironmentContent("camera", `Environment ${environment.id} has an invalid camera definition.`);
  }
  const gameScene = environment.gameScene;
  const gameCore = gameScene?.core;
  const gameCoffeeCounter = gameScene?.coffeeCounter;
  const invalidGameCoffeeCounter = !!gameCoffeeCounter && (!gameCoffeeCounter.assetId ||
    (gameCoffeeCounter.source !== undefined && gameCoffeeCounter.source !== "procedural" && gameCoffeeCounter.source !== "catalog") ||
    (gameCoffeeCounter.variant !== undefined && (!Number.isInteger(gameCoffeeCounter.variant) || gameCoffeeCounter.variant < 0)) ||
    !gameCoffeeCounter.position || !finite(gameCoffeeCounter.position.x) ||
    Math.abs(gameCoffeeCounter.position.x) > gameScene.room.halfWidth || !finite(gameCoffeeCounter.position.z) ||
    gameCoffeeCounter.position.z < gameScene.room.back || gameCoffeeCounter.position.z > gameScene.room.front ||
    !finite(gameCoffeeCounter.width) || gameCoffeeCounter.width <= 0 || gameCoffeeCounter.width > gameScene.room.halfWidth * 2 ||
    Math.abs(gameCoffeeCounter.position.x) + gameCoffeeCounter.width / 2 > gameScene.room.halfWidth ||
    !finite(gameCoffeeCounter.height) || gameCoffeeCounter.height <= 0 || !finite(gameCoffeeCounter.y) ||
    !gameCoffeeCounter.contact || !finite(gameCoffeeCounter.contact.width) || gameCoffeeCounter.contact.width <= 0 ||
    !finite(gameCoffeeCounter.contact.depth) || gameCoffeeCounter.contact.depth <= 0 ||
    !gameCoffeeCounter.glow || !isColor(gameCoffeeCounter.glow.color) ||
    !finite(gameCoffeeCounter.glow.intensity) || gameCoffeeCounter.glow.intensity < 0 ||
    !finite(gameCoffeeCounter.glow.nightBoost) || gameCoffeeCounter.glow.nightBoost < 0 ||
    !finite(gameCoffeeCounter.glow.distance) || gameCoffeeCounter.glow.distance <= 0 ||
    !finite(gameCoffeeCounter.glow.decay) || gameCoffeeCounter.glow.decay <= 0 ||
    !Array.isArray(gameCoffeeCounter.glow.offset) || gameCoffeeCounter.glow.offset.length !== 3 ||
    gameCoffeeCounter.glow.offset.some((value: number) => !finite(value)) ||
    Math.abs(gameCoffeeCounter.position.x + gameCoffeeCounter.glow.offset[0]) > gameScene.room.halfWidth ||
    gameCoffeeCounter.position.z + gameCoffeeCounter.glow.offset[2] < gameScene.room.back ||
    gameCoffeeCounter.position.z + gameCoffeeCounter.glow.offset[2] > gameScene.room.front);
  if (!gameScene) invalidEnvironmentContent("gameScene", `Environment ${environment.id} has no classic-scene definition.`);
  if (!gameScene.surfaces || !isColor(gameScene.surfaces.floorBase) || !Array.isArray(gameScene.surfaces.floorBoards) ||
      gameScene.surfaces.floorBoards.length !== 6 || !gameScene.surfaces.floorBoards.every(isColor) ||
      ![gameScene.surfaces.floorEdge, gameScene.surfaces.trim].every(isColor)) {
    invalidEnvironmentContent("gameScene.surfaces", `Environment ${environment.id} has an invalid classic-scene surface palette.`);
  }
  if (!gameScene.room || !finite(gameScene.room.halfWidth) || gameScene.room.halfWidth <= 0 ||
      !finite(gameScene.room.back) || !finite(gameScene.room.front) || gameScene.room.front <= gameScene.room.back ||
      !finite(gameScene.room.windowY) ||
      (gameScene.titleSign !== undefined && gameScene.titleSign !== null && (!Array.isArray(gameScene.titleSign.position) || gameScene.titleSign.position.length !== 3 ||
      !gameScene.titleSign.position.every(finite) || !Array.isArray(gameScene.titleSign.size) ||
      gameScene.titleSign.size.length !== 2 || !gameScene.titleSign.size.every((value: number) => finite(value) && value > 0) ||
      Math.abs(gameScene.titleSign.position[0]) + gameScene.titleSign.size[0] / 2 > gameScene.room.halfWidth)) ||
      invalidGameCoffeeCounter || !gameScene.camera ||
      ![gameScene.camera.position, gameScene.camera.target].every(position => Array.isArray(position) &&
        position.length === 3 && position.every(finite)) || !finite(gameScene.camera.fieldOfView) ||
      gameScene.camera.fieldOfView <= 0 || gameScene.camera.fieldOfView >= 180 ||
      !validCameraInteraction(gameScene.camera.interaction) || !finite(gameScene.camera.shadowExtent) ||
      gameScene.camera.shadowExtent <= 0 || !validFloorRecipe(gameScene.floor) || !gameScene.wall ||
      !gameScene.skyPalette || Object.values(gameScene.skyPalette).some(color =>
        !Number.isInteger(color) || color < 0 || color > 0xffffff) ||
      ![gameScene.wall.windowCenters, gameScene.wall.structuralSeams, gameScene.wall.sconceCenters].every(Array.isArray) ||
      [...gameScene.wall.windowCenters, ...gameScene.wall.structuralSeams, ...gameScene.wall.sconceCenters]
        .some((x: number) => !finite(x) || Math.abs(x) > gameScene.room.halfWidth) ||
      (gameScene.wall.bookcases !== undefined
        ? !Array.isArray(gameScene.wall.bookcases) || gameScene.wall.bookcases.some(bookcase => !bookcase ||
          typeof bookcase.id !== "string" || !bookcase.id.trim() || typeof bookcase.assetId !== "string" || !bookcase.assetId.trim() ||
          !Number.isInteger(bookcase.variant) || bookcase.variant < 0 ||
          !Array.isArray(bookcase.position) || bookcase.position.length !== 3 || !bookcase.position.every(finite) ||
          Math.abs(bookcase.position[0]) + (bookcase.size?.[0] ?? Infinity) / 2 > gameScene.room.halfWidth ||
          bookcase.position[2] < gameScene.room.back - 1 || bookcase.position[2] > gameScene.room.front ||
          !Array.isArray(bookcase.size) || bookcase.size.length !== 2 || !bookcase.size.every((value: number) => finite(value) && value > 0) ||
          bookcase.frame !== undefined && (!Array.isArray(bookcase.frame.offset) || bookcase.frame.offset.length !== 3 ||
            !bookcase.frame.offset.every(finite) || !Array.isArray(bookcase.frame.padding) || bookcase.frame.padding.length !== 2 ||
            !bookcase.frame.padding.every((value: number) => finite(value) && value >= 0) || !finite(bookcase.frame.depth) ||
            bookcase.frame.depth <= 0 || !isColor(bookcase.frame.color))) ||
          new Set(gameScene.wall.bookcases.map(bookcase => bookcase.id)).size !== gameScene.wall.bookcases.length
        : !Array.isArray(gameScene.wall.bookcaseX) || gameScene.wall.bookcaseX.length !== 2 ||
          gameScene.wall.bookcaseX.some((x: number) => !finite(x) || Math.abs(x) > gameScene.room.halfWidth))) {
    invalidEnvironmentContent("gameScene", `Environment ${environment.id} has an invalid game-scene layout, focal prop, or camera.`);
  }
  if (gameCore && (typeof gameCore.assetId !== "string" || !gameCore.assetId.trim() ||
      (gameCore.source !== undefined && gameCore.source !== "procedural" && gameCore.source !== "catalog") ||
      (gameCore.variant !== undefined && (!Number.isInteger(gameCore.variant) || gameCore.variant < 0)) ||
      !gameCore.position || !finite(gameCore.position.x) || !finite(gameCore.position.z) ||
      Math.abs(gameCore.position.x) > gameScene.room.halfWidth || gameCore.position.z < gameScene.room.back ||
      gameCore.position.z > gameScene.room.front || typeof gameCore.label !== "string" || !gameCore.label.trim() ||
      !isColor(gameCore.glowColor) || !finite(gameCore.scale) || gameCore.scale < 0.5 || gameCore.scale > 2 ||
      !gameCore.form || !Array.isArray(gameCore.form.body?.offset) || gameCore.form.body.offset.length !== 3 ||
      !gameCore.form.body.offset.every(finite) || !positiveDimensions(gameCore.form.body.size) || gameCore.form.body.size.length !== 2 ||
      !Array.isArray(gameCore.form.backing?.offset) || gameCore.form.backing.offset.length !== 3 ||
      !gameCore.form.backing.offset.every(finite) || !positiveDimensions(gameCore.form.backing.size) || gameCore.form.backing.size.length !== 2 ||
      !isColor(gameCore.form.backing.tint) || !finite(gameCore.form.rug?.radius) || gameCore.form.rug.radius <= 0 ||
      !finite(gameCore.form.rug.thickness) || gameCore.form.rug.thickness <= 0 ||
      !finite(gameCore.form.rug.centerYMultiplier) || gameCore.form.rug.centerYMultiplier <= 0 ||
      !Number.isInteger(gameCore.form.rug.segments) || gameCore.form.rug.segments < 3 ||
      !isColor(gameCore.form.rug.color) || !finite(gameCore.form.glow?.intensity) || gameCore.form.glow.intensity <= 0 ||
      !finite(gameCore.form.glow.distance) || gameCore.form.glow.distance <= 0 ||
      !finite(gameCore.form.glow.decay) || gameCore.form.glow.decay <= 0 ||
      !finite(gameCore.form.glow.height) || gameCore.form.glow.height < 0 ||
      !Array.isArray(gameCore.form.labelOffset) || gameCore.form.labelOffset.length !== 3 ||
      !gameCore.form.labelOffset.every(finite) || !positiveDimensions(gameCore.form.contactShadow?.size) ||
      gameCore.form.contactShadow.size.length !== 2 || !finite(gameCore.form.contactShadow.y) ||
      !gameCore.form.specks || !Number.isInteger(gameCore.form.specks.count) || gameCore.form.specks.count < 0 ||
      gameCore.form.specks.count > 100 || !Array.isArray(gameCore.form.specks.start) || gameCore.form.specks.start.length !== 3 ||
      !gameCore.form.specks.start.every(finite) || !finite(gameCore.form.specks.spacing) || gameCore.form.specks.spacing <= 0 ||
      !finite(gameCore.form.specks.rowDepth) || gameCore.form.specks.rowDepth <= 0 ||
      !finite(gameCore.form.specks.alternateHeight) || gameCore.form.specks.alternateHeight < 0 ||
      !finite(gameCore.form.specks.size) || gameCore.form.specks.size <= 0 || !isColor(gameCore.form.specks.color))) {
    invalidEnvironmentContent("gameScene.core", `Environment ${environment.id} has an invalid optional AI Core definition.`);
  }
  if (gameCore) {
    const coreForm = gameCore.form;
    const coreHalfWidth = Math.max(coreForm.rug.radius,
      Math.abs(coreForm.body.offset[0]) + coreForm.body.size[0] / 2,
      Math.abs(coreForm.backing.offset[0]) + coreForm.backing.size[0] / 2,
      coreForm.contactShadow.size[0] / 2) * gameCore.scale;
    const coreHalfDepth = Math.max(coreForm.rug.radius,
      Math.abs(coreForm.body.offset[2]), Math.abs(coreForm.backing.offset[2]),
      coreForm.contactShadow.size[1] / 2) * gameCore.scale;
    if (Math.abs(gameCore.position.x) + coreHalfWidth > gameScene.room.halfWidth ||
        gameCore.position.z - coreHalfDepth < gameScene.room.back ||
        gameCore.position.z + coreHalfDepth > gameScene.room.front) {
      invalidEnvironmentContent("gameScene.core.form", `Environment ${environment.id} has a core shape extending beyond its game-scene room bounds.`);
    }
  }
  if (!Array.isArray(gameScene.plants) || gameScene.plants.some(plant => !plant ||
      typeof plant.id !== "string" || !plant.id.trim() || typeof plant.assetId !== "string" || !plant.assetId.trim() ||
      !Number.isInteger(plant.variant) || plant.variant < 0 || typeof plant.flipX !== "boolean" || !plant.position ||
      !finite(plant.position.x) || !finite(plant.position.z) || !finite(plant.size) || plant.size <= 0) ||
      new Set(gameScene.plants.map(plant => plant.id)).size !== gameScene.plants.length) {
    invalidEnvironmentContent("gameScene.plants[]", `Environment ${environment.id} has invalid game-scene plant placements.`);
  }
  const outOfBoundsPlant = gameScene.plants.find(plant =>
    Math.abs(plant.position.x) + (GAME_SCENE_PLANT_WIDTH_PER_SIZE * plant.size) / 2 > gameScene.room.halfWidth ||
    plant.position.z < gameScene.room.back || plant.position.z > gameScene.room.front);
  if (outOfBoundsPlant) {
    invalidEnvironmentContent(`gameScene.plants[${outOfBoundsPlant.id}].size`,
      `Environment ${environment.id} has a game-scene plant whose visible width extends beyond the room bounds.`);
  }
  validateSpritePlacements(gameScene.spritePlacements, gameScene.room, "gameScene.spritePlacements[]",
    `${environment.id} game scene`, true);
  validateGeometryPlacements(gameScene.geometryPlacements, gameScene.room, "gameScene.geometryPlacements[]");
  const daylight = environment.daylight;
  if (!Array.isArray(daylight) || daylight.length < 2 || daylight[0]?.time !== 0 || daylight.at(-1)?.time !== 1 ||
      daylight.some((key, index) => !key || !finite(key.time) || key.time < 0 || key.time > 1 ||
        (index > 0 && key.time <= daylight[index - 1].time) ||
        ![key.sun, key.ambient, key.lamp, key.warmth].every(finite) ||
        key.sun < 0 || key.ambient < 0 || key.lamp < 0 || key.warmth < 0 || key.warmth > 1 ||
        ![key.sunColor, key.skyColor, key.bounceColor].every(color => Number.isInteger(color) && color >= 0 && color <= 0xffffff))) {
    invalidEnvironmentContent("daylight", `Environment ${environment.id} has an invalid daylight schedule.`);
  }
  const daylightMotion = environment.daylightMotion;
  if (!daylightMotion || !finite(daylightMotion.clockOffset) || !daylightMotion.night ||
      !finite(daylightMotion.night.morning) || daylightMotion.night.morning < 0 || daylightMotion.night.morning > 1 ||
      !finite(daylightMotion.night.evening) || daylightMotion.night.evening < 0 || daylightMotion.night.evening > 1 ||
      daylightMotion.night.evening <= daylightMotion.night.morning ||
      !finite(daylightMotion.night.transition) || daylightMotion.night.transition <= 0 || daylightMotion.night.transition > 0.5 ||
      !finite(daylightMotion.night.moonIntensity) || daylightMotion.night.moonIntensity < 0 ||
      !daylightMotion.sun || !finite(daylightMotion.sun.phase) || daylightMotion.sun.phase < 0 || daylightMotion.sun.phase > 1 ||
      !finite(daylightMotion.sun.radius) || daylightMotion.sun.radius < 0 ||
      !finite(daylightMotion.sun.baseY) || !finite(daylightMotion.sun.arcStart) || daylightMotion.sun.arcStart < 0 || daylightMotion.sun.arcStart > 1 ||
      !finite(daylightMotion.sun.arcSpan) || daylightMotion.sun.arcSpan <= 0 || daylightMotion.sun.arcSpan > 1 ||
      !finite(daylightMotion.sun.arcHeight) || daylightMotion.sun.arcHeight < 0) {
    invalidEnvironmentContent("daylightMotion", `Environment ${environment.id} has invalid daylight motion settings.`);
  }
  if (!Array.isArray(desks) || !desks.length || desks.some((desk) => !desk || typeof desk.id !== "string" ||
      !desk.id.trim() || !desk.position || !finite(desk.position.x) || !finite(desk.position.z) ||
      !desk.footprint || !Array.isArray(desk.footprint.offset) || desk.footprint.offset.length !== 2 ||
      desk.footprint.offset.some((coordinate: number) => !finite(coordinate)) ||
      !Array.isArray(desk.footprint.size) || desk.footprint.size.length !== 2 ||
      desk.footprint.size.some((dimension: number) => !finite(dimension) || dimension <= 0) ||
      !Array.isArray(desk.approachOffset) || desk.approachOffset.length !== 2 || desk.approachOffset.some((coordinate: number) => !finite(coordinate)) ||
      typeof desk.workstationId !== "string" || !desk.workstationId.trim()) ||
      !Number.isInteger(environment.defaultDeskCount) ||
      environment.defaultDeskCount < 1 || environment.defaultDeskCount > desks.length) {
    invalidEnvironmentContent("desks[]", `Environment ${environment.id} must define finite workstation positions.`);
  }
  const duplicateDeskId = desks.find((desk, index) => desks.some((other, otherIndex) => otherIndex !== index && other.id === desk.id));
  if (duplicateDeskId) invalidEnvironmentContent(`desks[${duplicateDeskId.id}].id`, `Environment ${environment.id} has duplicate desk IDs.`);
  const invalidDeskSlot = desks.find((desk, index) => !Number.isInteger(desk.slot) || desk.slot < 0 || desk.slot > MAX_WORKSTATION_SLOT ||
      desks.some((other, otherIndex) => otherIndex !== index && other.slot === desk.slot));
  if (invalidDeskSlot) {
    invalidEnvironmentContent(`desks[${invalidDeskSlot.id}].slot`, `Environment ${environment.id} must assign each workstation a unique stable slot from 0 to ${MAX_WORKSTATION_SLOT}. Gaps are allowed so removing a desk does not renumber the remaining seats.`);
  }
  const duplicateDeskPosition = desks.find((desk, index) => desks.some((other, otherIndex) => otherIndex !== index &&
    other.position.x === desk.position.x && other.position.z === desk.position.z));
  if (duplicateDeskPosition) invalidEnvironmentContent(`desks[${duplicateDeskPosition.id}].position`, `Environment ${environment.id} has duplicate workstation positions.`);
  const deskIds = new Set(desks.map(({ id }) => id));
  if (environment.campus !== undefined) {
    const campus = environment.campus;
    const zones = campus?.zones;
    const connectors = campus?.connectors;
    if (!campus || !Array.isArray(zones) || zones.length < 3 || zones.length > 12 ||
        !Array.isArray(connectors) || connectors.length < 2 || connectors.length > 32) {
      invalidEnvironmentContent("campus", `Environment ${environment.id} campus needs 3–12 zones and 2–32 connectors.`);
    }
    const zoneIds = new Set<string>();
    const assignedDesks = new Set<string>();
    const affordanceIds = new Set<string>();
    const validBounds = (bounds: EnvironmentFloorBounds) => !!bounds &&
      [bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ].every(finite) &&
      bounds.minX < bounds.maxX && bounds.minZ < bounds.maxZ &&
      bounds.minX >= -room.halfWidth && bounds.maxX <= room.halfWidth &&
      bounds.minZ >= room.back && bounds.maxZ <= room.front;
    const inside = (point: EnvironmentPoint, bounds: EnvironmentFloorBounds) =>
      point && finite(point.x) && finite(point.z) &&
      point.x >= bounds.minX && point.x <= bounds.maxX && point.z >= bounds.minZ && point.z <= bounds.maxZ;
    const affordanceKinds = new Set<EnvironmentCampusAffordanceKind>([
      "workstation", "research-desk", "design-table", "review-station",
      "meeting-table", "handoff-point", "lounge", "arrival", "standing",
    ]);
    const campusActions = new Set<string>(["idle", "work", "read", "talk", "review", "wait", "cheer", "handoff"]);
    for (const [index, zone] of zones.entries()) {
      const path = `campus.zones[${index}]`;
      if (!zone || !/^[a-z][a-z0-9-]*$/.test(zone.id) || zoneIds.has(zone.id) ||
          typeof zone.label !== "string" || !zone.label.trim() || zone.label.length > 80 ||
          !validBounds(zone.bounds) || !Array.isArray(zone.departmentIds) || !zone.departmentIds.length ||
          zone.departmentIds.some((id: unknown) => !isDepartmentId(id)) || new Set(zone.departmentIds).size !== zone.departmentIds.length ||
          !Array.isArray(zone.workstationIds) || !zone.workstationIds.length ||
          zone.workstationIds.some((id: unknown) => typeof id !== "string" || !deskIds.has(id) || assignedDesks.has(id)) ||
          !Array.isArray(zone.affordances) || !zone.affordances.length) {
        invalidEnvironmentContent(path, `Environment ${environment.id} has an invalid or duplicate campus zone.`);
      }
      zoneIds.add(zone.id);
      for (const deskId of zone.workstationIds) assignedDesks.add(deskId);
      const zoneDeskIds = new Set(zone.workstationIds);
      const coveredDeskIds = new Set<string>();
      for (const [affordanceIndex, affordance] of zone.affordances.entries()) {
        const affordancePath = `${path}.affordances[${affordanceIndex}]`;
        if (!affordance || !/^[a-z][a-z0-9-]*$/.test(affordance.id) || affordanceIds.has(affordance.id) ||
            !affordanceKinds.has(affordance.kind) || !inside(affordance.approach, zone.bounds) ||
            !Number.isInteger(affordance.capacity) || affordance.capacity < 1 ||
            !Array.isArray(affordance.workstationIds) || !affordance.workstationIds.length ||
            affordance.capacity > affordance.workstationIds.length ||
            affordance.workstationIds.some((id: unknown) => typeof id !== "string" || !zoneDeskIds.has(id) || coveredDeskIds.has(id)) ||
            !Array.isArray(affordance.supportedActions) || !affordance.supportedActions.length ||
            affordance.supportedActions.some((action: unknown) => typeof action !== "string" || !campusActions.has(action)) ||
            new Set(affordance.supportedActions).size !== affordance.supportedActions.length ||
            (affordance.kind === "handoff-point"
              ? affordance.capacity !== 2 || !affordance.supportedActions.includes("handoff")
              : affordance.supportedActions.includes("handoff"))) {
          invalidEnvironmentContent(affordancePath, `Environment ${environment.id} has an invalid or duplicate campus affordance.`);
        }
        affordanceIds.add(affordance.id);
        for (const deskId of affordance.workstationIds) coveredDeskIds.add(deskId);
      }
      if (coveredDeskIds.size !== zoneDeskIds.size) {
        invalidEnvironmentContent(`${path}.affordances`, `Environment ${environment.id} campus affordances must cover each zone workstation exactly once.`);
      }
    }
    if (assignedDesks.size !== desks.length) {
      invalidEnvironmentContent("campus.zones[].workstationIds",
        `Environment ${environment.id} campus zones must assign every workstation exactly once.`);
    }
    for (let left = 0; left < zones.length; left++) {
      for (let right = left + 1; right < zones.length; right++) {
        const a = zones[left]!.bounds;
        const b = zones[right]!.bounds;
        if (Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > 1e-6 &&
            Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > 1e-6) {
          invalidEnvironmentContent(`campus.zones[${right}].bounds`, `Environment ${environment.id} campus zones must not overlap.`);
        }
      }
    }
    const connectorIds = new Set<string>();
    for (const [index, connector] of connectors.entries()) {
      const path = `campus.connectors[${index}]`;
      const from = zones.find(zone => zone.id === connector?.fromZoneId);
      const to = zones.find(zone => zone.id === connector?.toZoneId);
      if (!connector || !/^[a-z][a-z0-9-]*$/.test(connector.id) || connectorIds.has(connector.id) ||
          !from || !to || from.id === to.id ||
          !inside(connector.from, from.bounds) || !inside(connector.to, to.bounds)) {
        invalidEnvironmentContent(path, `Environment ${environment.id} has an invalid or duplicate campus connector.`);
      }
      connectorIds.add(connector.id);
    }
  }
  const gameDeskIds = new Set([...desks].sort((left, right) => left.slot - right.slot)
    .slice(0, environment.defaultDeskCount).map(({ id }) => id));
  const liveSpritePlacements: readonly EnvironmentSpritePlacement[] =
    Array.isArray(environment.spritePlacements) ? environment.spritePlacements : [];
  const gameSpritePlacements: readonly EnvironmentSpritePlacement[] =
    Array.isArray(gameScene.spritePlacements) ? gameScene.spritePlacements : [];
  const invalidLiveSpriteDeskLink = liveSpritePlacements.find((placement) => placement.interaction && placement.interaction.affordance !== "inspect" &&
    !deskIds.has(placement.interaction.deskId));
  if (invalidLiveSpriteDeskLink) {
    invalidEnvironmentContent(`spritePlacements[${invalidLiveSpriteDeskLink.id}].interaction.deskId`, `Environment ${environment.id} has a live sprite interaction linked to an unknown desk.`);
  }
  const invalidGameSpriteDeskLink = gameSpritePlacements.find((placement) => placement.interaction && placement.interaction.affordance !== "inspect" &&
    !gameDeskIds.has(placement.interaction.deskId));
  if (invalidGameSpriteDeskLink) {
    invalidEnvironmentContent(`gameScene.spritePlacements[${invalidGameSpriteDeskLink.id}].interaction.deskId`, `Environment ${environment.id} has a game-scene sprite interaction linked to an inactive desk.`);
  }
  const deskBounds = desks.map((desk) => {
    const bounds = workstationFootprintBounds(desk);
    const approach = workstationApproachPoint(desk);
    return {
      id: desk.id,
      ...bounds,
      approach,
    };
  });
  const validateFixtureDeskClearance = (
    label: string,
    path: string,
    bounds: EnvironmentFloorBounds,
  ) => {
    const overlappingDesk = deskBounds.find(desk => bounds.minX < desk.maxX && bounds.maxX > desk.minX &&
      bounds.minZ < desk.maxZ && bounds.maxZ > desk.minZ);
    if (overlappingDesk) {
      invalidEnvironmentContent(`${path} | desks[${overlappingDesk.id}].footprint`,
        `Environment ${environment.id} ${label} overlaps workstation ${overlappingDesk.id}.`);
    }
    const blockedApproach = deskBounds.find(desk => desk.approach.x > bounds.minX && desk.approach.x < bounds.maxX &&
      desk.approach.z > bounds.minZ && desk.approach.z < bounds.maxZ);
    if (blockedApproach) {
      invalidEnvironmentContent(`${path} | desks[${blockedApproach.id}].approachPoint`,
        `Environment ${environment.id} ${label} blocks the approach point for workstation ${blockedApproach.id}.`);
    }
  };
  if (environment.spatialLayout !== undefined) {
    const layout = environment.spatialLayout;
    const validColor = (color: number) => Number.isInteger(color) && color >= 0 && color <= 0xffffff;
    const validBounds = (bounds: EnvironmentFloorBounds) => !!bounds &&
      [bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ].every(finite) &&
      bounds.minX < bounds.maxX && bounds.minZ < bounds.maxZ &&
      bounds.minX >= -room.halfWidth && bounds.maxX <= room.halfWidth &&
      bounds.minZ >= room.back && bounds.maxZ <= room.front;
    if (!layout || !validColor(layout.groundColor) || !Array.isArray(layout.surfaces) ||
        layout.surfaces.length > 32 || !Array.isArray(layout.walls) || layout.walls.length > 64 ||
        (layout.overheads !== undefined && (!Array.isArray(layout.overheads) || layout.overheads.length > 32))) {
      invalidEnvironmentContent("spatialLayout", `Environment ${environment.id} has an invalid spatial layout.`);
    }
    const ids = new Set<string>();
    for (const [kind, items] of [["surfaces", layout.surfaces], ["walls", layout.walls]] as const) {
      for (const [index, item] of items.entries()) {
        const path = `spatialLayout.${kind}[${index}]`;
        if (!item || !/^[a-z][a-z0-9-]*$/.test(item.id) || ids.has(item.id) ||
            !validBounds(item.bounds) || !validColor(item.color) ||
            (kind === "surfaces" && "material" in item && item.material !== undefined && item.material !== "wood") ||
            (kind === "walls" && (!("height" in item) || !finite(item.height) || item.height <= 0 || item.height > 4))) {
          invalidEnvironmentContent(path, `Environment ${environment.id} has an invalid spatial layout item.`);
        }
        if ("window" in item && item.window !== undefined) {
          const window = item.window;
          if (kind !== "walls" || !window || !("height" in item) || ![window.width, window.height, window.sill].every(finite) ||
              window.width <= 0 || window.width >= item.bounds.maxX - item.bounds.minX ||
              window.height <= 0 || window.sill <= 0 || window.sill + window.height >= item.height) {
            invalidEnvironmentContent(`${path}.window`, `Environment ${environment.id} has an invalid wall window.`);
          }
        }
        ids.add(item.id);
        if (kind === "walls") validateFixtureDeskClearance(`wall ${item.id}`, path, item.bounds);
      }
    }
    for (const [index, item] of (layout.overheads ?? []).entries()) {
      const path = `spatialLayout.overheads[${index}]`;
      if (!item || !/^[a-z][a-z0-9-]*$/.test(item.id) || ids.has(item.id) ||
          !validBounds(item.bounds) || !validColor(item.color) || !finite(item.bottom) ||
          !finite(item.height) || item.bottom < 2 || item.height <= 0 || item.bottom + item.height > 4) {
        invalidEnvironmentContent(path, `Environment ${environment.id} has an invalid overhead structure.`);
      }
      ids.add(item.id);
    }
  }
  const invalidDeskPlacement = desks.find(desk => !pointIsInsideRoom(desk.position) ||
    !([undefined, 0, 90, 180, 270] as const).includes(desk.rotationDegrees) ||
    !pointIsInsideRoom(workstationApproachPoint(desk)));
  if (invalidDeskPlacement) {
    invalidEnvironmentContent(`desks[${invalidDeskPlacement.id}].position | desks[${invalidDeskPlacement.id}].approachPoint`, `Environment ${environment.id} has a workstation footprint or approach point outside its room bounds.`);
  }
  const outOfBoundsDesk = deskBounds.find(bounds => bounds.minX < -room.halfWidth || bounds.maxX > room.halfWidth ||
    bounds.minZ < room.back || bounds.maxZ > room.front);
  if (outOfBoundsDesk) {
    invalidEnvironmentContent(`desks[${outOfBoundsDesk.id}].footprint`, `Environment ${environment.id} workstation ${outOfBoundsDesk.id} has a footprint outside its room bounds.`);
  }
  for (let leftIndex = 0; leftIndex < deskBounds.length; leftIndex++) {
    const left = deskBounds[leftIndex];
    if (!left) continue;
    const approachInside = left.approach.x > left.minX && left.approach.x < left.maxX &&
      left.approach.z > left.minZ && left.approach.z < left.maxZ;
    if (approachInside) {
      invalidEnvironmentContent(`desks[${left.id}].approachPoint`, `Environment ${environment.id} desk ${left.id} places its approach point inside the workstation footprint.`);
    }
    for (let rightIndex = leftIndex + 1; rightIndex < deskBounds.length; rightIndex++) {
      const right = deskBounds[rightIndex];
      if (right && left.minX < right.maxX && left.maxX > right.minX &&
          left.minZ < right.maxZ && left.maxZ > right.minZ) {
        invalidEnvironmentContent(`desks[${left.id}].footprint | desks[${right.id}].footprint`, `Environment ${environment.id} workstation footprints overlap: ${left.id} and ${right.id}.`);
      }
    }
  }
  const wallGroups = wall && [wall.windowCenters, wall.structuralSeams, wall.sconceCenters];
  if (!wallGroups || wallGroups.some((centers) => !Array.isArray(centers) || centers.some((x) => !finite(x)))) {
    invalidEnvironmentContent("wall.windowCenters | wall.structuralSeams | wall.sconceCenters", `Environment ${environment.id} has invalid wall fixture coordinates.`);
  }
  const wallCenters = wallGroups.flat();
  if (wallCenters.some(x => Math.abs(x) > room.halfWidth)) {
    invalidEnvironmentContent("wall.windowCenters | wall.structuralSeams | wall.sconceCenters", `Environment ${environment.id} has wall fixtures outside its room bounds.`);
  }
  const uniqueIds = (items: readonly { id: string }[]) =>
    items.every((item) => item && typeof item.id === "string" && item.id.trim()) &&
    new Set(items.map((item) => item.id)).size === items.length;
  const validWallParts = (parts: readonly WallStructuralPart[] | undefined, bounds: readonly [number, number, number]) => parts === undefined ||
    Array.isArray(parts) && parts.length > 0 && parts.length <= MAX_WALL_STRUCTURAL_PARTS && parts.every((part) =>
      Array.isArray(part.offset) && part.offset.length === 3 && part.offset.every(finite) &&
      Array.isArray(part.size) && part.size.length === 3 && part.size.every((value: number) => finite(value) && value > 0) &&
      part.offset.every((offset: number, axis: number) => Math.abs(offset) + part.size[axis] / 2 <= bounds[axis] / 2) &&
      (part.color === undefined || isColor(part.color)) &&
      (part.emissive === undefined || isColor(part.emissive)) &&
      (part.intensity === undefined || finite(part.intensity) && part.intensity >= 0 && part.intensity <= 8));
  if (!Array.isArray(wall.sections) || !wall.sections.length || !uniqueIds(wall.sections) ||
      wall.sections.some((section) => !["full-width", "window-gaps"].includes(section.region) ||
        !finite(section.centerY) || !finite(section.height) || section.height <= 0 ||
        !finite(section.depth) || section.depth <= 0) ||
      (wall.structuralBlocks !== undefined && (!Array.isArray(wall.structuralBlocks) ||
        !uniqueIds(wall.structuralBlocks) || wall.structuralBlocks.some((piece) => !piece ||
          (piece.recipeId !== undefined && (typeof piece.recipeId !== "string" || !environment.geometryRecipes?.some((recipe) => recipe.id === piece.recipeId))) ||
          !Array.isArray(piece.position) || piece.position.length !== 3 || piece.position.some((value: number) => !finite(value)) ||
          !Array.isArray(piece.size) || piece.size.length !== 3 || piece.size.some((value: number) => !finite(value) || value <= 0) ||
          !isColor(piece.color) || Math.abs(piece.position[0]) + piece.size[0] / 2 > room.halfWidth ||
          piece.position[2] - piece.size[2] / 2 < -0.75 || piece.position[2] + piece.size[2] / 2 > 0.75 ||
          (piece.shape !== undefined && !WALL_STRUCTURAL_SHAPES.some((shape) => shape.id === piece.shape)) ||
          !validWallParts(piece.parts, piece.size)))) ||
      !wall.cap || ![wall.cap.centerY, wall.cap.zOffset].every(finite) ||
      ![wall.cap.height, wall.cap.depth].every((dimension) => finite(dimension) && dimension > 0) ||
      !Array.isArray(wall.trim) || !uniqueIds(wall.trim) || wall.trim.some((piece) =>
        ![piece.centerY, piece.zOffset, piece.widthInset, piece.height, piece.depth].every(finite) ||
        piece.widthInset < 0 || piece.widthInset >= room.halfWidth * 2 || piece.height <= 0 || piece.depth <= 0 ||
        !isColor(piece.color))) {
    invalidEnvironmentContent("wall.sections | wall.structuralBlocks | wall.cap | wall.trim", `Environment ${environment.id} has invalid wall section, structural block, cap, or trim content.`);
  }
  const sign = environment.sign;
  const signAnimation = sign?.animation;
  const validInterval = (value: readonly [number, number]) => Array.isArray(value) && value.length === 2 &&
    value.every(finite) && value[0] >= 0 && value[1] > value[0];
  const validSignAnimation = !signAnimation || signAnimation.kind === "happymachines-mascot" &&
    finite(signAnimation.frameRate) && signAnimation.frameRate > 0 &&
    validInterval(signAnimation.lookInterval) && finite(signAnimation.lookDuration) && signAnimation.lookDuration > 0 &&
    finite(signAnimation.returnDuration) && signAnimation.returnDuration > 0 &&
    validInterval(signAnimation.returnPause) && finite(signAnimation.smileChance) && signAnimation.smileChance >= 0 && signAnimation.smileChance <= 1 &&
    finite(signAnimation.smileDuration) && signAnimation.smileDuration >= 0 && Array.isArray(signAnimation.gestures) &&
    signAnimation.gestures.length > 0 && signAnimation.gestures.every((gesture) => gesture &&
      [gesture.x, gesture.y, gesture.rotation, gesture.skewX, gesture.skewY].every(finite)) &&
    [signAnimation.anticipationRatio, signAnimation.overshootRatio, signAnimation.reboundRatio].every((ratio) => finite(ratio) && ratio >= 0) &&
    Array.isArray(signAnimation.keyframes) && signAnimation.keyframes.length === 5 &&
    signAnimation.keyframes[0]?.offset === 0 && signAnimation.keyframes.at(-1)?.offset === 1 &&
    signAnimation.keyframes.every((frame, index) => frame && finite(frame.offset) && frame.offset >= 0 && frame.offset <= 1 &&
      (index === 0 || frame.offset > signAnimation.keyframes[index - 1].offset) &&
      positiveDimensions(frame.scale) && frame.scale.length === 2 && ["ease-out", "anticipation"].includes(frame.easing)) &&
    validInterval(signAnimation.blinkInterval) && finite(signAnimation.blinkDuration) && signAnimation.blinkDuration > 0 &&
    finite(signAnimation.blinkCloseFraction) && signAnimation.blinkCloseFraction > 0 && signAnimation.blinkCloseFraction < 1 &&
    finite(signAnimation.blinkClosedScale) && signAnimation.blinkClosedScale >= 0 && signAnimation.blinkClosedScale <= 1 &&
    finite(signAnimation.doubleBlinkChance) && signAnimation.doubleBlinkChance >= 0 && signAnimation.doubleBlinkChance <= 1 &&
    finite(signAnimation.doubleBlinkDelay) && signAnimation.doubleBlinkDelay >= 0 &&
    validInterval(signAnimation.starInterval) && finite(signAnimation.starDuration) && signAnimation.starDuration > 0 &&
    finite(signAnimation.starTurns) && signAnimation.starTurns >= 0;
  if (sign && (typeof sign.assetId !== "string" || !sign.assetId.trim() ||
      (sign.source !== undefined && !["procedural", "catalog"].includes(sign.source)) ||
      sign.assetId.startsWith("catalog:") ||
      (sign.variant !== undefined && (!Number.isInteger(sign.variant) || sign.variant < 0)) ||
      (sign.source === "catalog" && sign.animation !== undefined) ||
      !Array.isArray(sign.position) || sign.position.length !== 3 ||
      sign.position.some((coordinate) => !finite(coordinate)) || !positiveDimensions(sign.size) || sign.size.length !== 2 ||
      !Array.isArray(sign.frame) || !sign.frame.length || sign.frame.some((piece) => !piece ||
        !Array.isArray(piece.offset) || piece.offset.length !== 3 || piece.offset.some((coordinate: number) => !finite(coordinate)) ||
        !Array.isArray(piece.size) || piece.size.length !== 3 || piece.size.some((dimension: number) => !finite(dimension) || dimension <= 0) ||
        !isColor(piece.color) || Math.abs(sign.position[0] + piece.offset[0]) + piece.size[0] / 2 > room.halfWidth) ||
      !sign.halo || !positiveDimensions(sign.halo.size) || sign.halo.size.length !== 2 ||
      !Array.isArray(sign.halo.offset) || sign.halo.offset.length !== 3 || sign.halo.offset.some((coordinate) => !finite(coordinate)) ||
      !isColor(sign.halo.color) || !finite(sign.halo.opacity) || sign.halo.opacity < 0 || sign.halo.opacity > 1 ||
      !sign.light || !Array.isArray(sign.light.offset) || sign.light.offset.length !== 3 ||
      sign.light.offset.some((coordinate) => !finite(coordinate)) || !isColor(sign.light.color) ||
      !finite(sign.light.distance) || sign.light.distance <= 0 || !finite(sign.light.decay) || sign.light.decay < 0 ||
      !validSignAnimation)) {
    invalidEnvironmentContent("sign", `Environment ${environment.id} has an invalid central sign definition.`);
  }
  const window = wall.window;
  const seam = wall.seam;
  const sconce = wall.sconce;
  if (!window || !finite(window.openingHalfWidth) || window.openingHalfWidth <= 0 ||
      !finite(window.openingHeight) || window.openingHeight <= 0 ||
      !positiveDimensions(window.skySize) || !positiveDimensions(window.foliageSize) || !positiveDimensions(window.glassSize) ||
      !window.exterior || !Array.isArray(window.exterior.foliagePalette) || window.exterior.foliagePalette.length !== 5 ||
      window.exterior.foliagePalette.some(color => typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) ||
      !isColor(window.exterior.glassColor) || !isColor(window.exterior.skyBaseColor) ||
      !finite(window.glassZOffset) || !window.sill || !finite(window.sill.y) || !finite(window.sill.zOffset) ||
      !positiveDimensions(window.sill.size) || !window.header || !finite(window.header.y) || !finite(window.header.zOffset) ||
      !positiveDimensions(window.header.size) || !window.mullions || !Array.isArray(window.mullions.offsets) ||
      !window.mullions.offsets.length || window.mullions.offsets.some(offset => !finite(offset)) ||
      !finite(window.mullions.zOffset) || !positiveDimensions(window.mullions.size) ||
      !window.sunlight || !finite(window.sunlight.sourceWidth) || window.sunlight.sourceWidth <= 0 ||
      window.sunlight.sourceWidth > window.openingHalfWidth * 2 ||
      !finite(window.sunlight.floorWidth) || window.sunlight.floorWidth <= 0 ||
      !finite(window.sunlight.sourceHeightOffset) || !finite(window.sunlight.sourceZOffset) ||
      !finite(window.sunlight.floorY) || !positiveDimensions(window.sunlight.poolSize) || !finite(window.sunlight.poolY)) {
    invalidEnvironmentContent("wall.window", `Environment ${environment.id} has invalid window frame geometry.`);
  }
  if (wall.windowCenters.some(x => Math.abs(x) + window.openingHalfWidth > room.halfWidth ||
      Math.abs(x) + window.sill.size[0] / 2 > room.halfWidth ||
      Math.abs(x) + window.header.size[0] / 2 > room.halfWidth ||
      window.mullions.offsets.some(offset => Math.abs(x + offset) + window.mullions.size[0] / 2 > room.halfWidth))) {
    invalidEnvironmentContent("wall.windowCenters | wall.window", `Environment ${environment.id} has window frames outside its room bounds.`);
  }
  if (!seam || !finite(seam.centerY) || !finite(seam.zOffset) || !positiveDimensions(seam.size) || !isColor(seam.color)) {
    invalidEnvironmentContent("wall.seam", `Environment ${environment.id} has invalid wall seam geometry.`);
  }
  if (!sconce || !sconce.wash || !positiveDimensions(sconce.wash.size) ||
      !Array.isArray(sconce.wash.position) || sconce.wash.position.length !== 2 || sconce.wash.position.some(value => !finite(value)) ||
      !sconce.mount || !finite(sconce.mount.y) || !finite(sconce.mount.zOffset) ||
      !positiveDimensions(sconce.mount.size) || !isColor(sconce.mount.color) ||
      !sconce.bulb || !finite(sconce.bulb.y) || !finite(sconce.bulb.zOffset) || !positiveDimensions(sconce.bulb.size) ||
      !isColor(sconce.bulb.color) || !isColor(sconce.bulb.emissive) || !finite(sconce.bulb.intensity) || sconce.bulb.intensity < 0 ||
      !sconce.light || !finite(sconce.light.y) || !finite(sconce.light.zOffset) || !isColor(sconce.light.color) ||
      !finite(sconce.light.distance) || sconce.light.distance <= 0 || !finite(sconce.light.decay) || sconce.light.decay < 0) {
    invalidEnvironmentContent("wall.sconce", `Environment ${environment.id} has invalid wall sconce geometry.`);
  }
  if (wall.sconceCenters.some(x => Math.abs(x) + Math.max(sconce.wash.size[0] / 2, sconce.mount.size[0] / 2,
    sconce.bulb.size[0] / 2) > room.halfWidth)) {
    invalidEnvironmentContent("wall.sconceCenters | wall.sconce", `Environment ${environment.id} has sconces outside its room bounds.`);
  }
  if (!Array.isArray(wall.posters) || wall.posters.some(poster => !poster || typeof poster.id !== "string" ||
      !poster.id.trim() || typeof poster.assetId !== "string" || !poster.assetId.trim() ||
      !Number.isInteger(poster.variant) || poster.variant < 0 ||
      !Array.isArray(poster.position) || poster.position.length !== 3 || poster.position.some((coordinate: number) => !finite(coordinate)) ||
      Math.abs(poster.position[0]) > room.halfWidth || poster.position[2] < room.back || poster.position[2] > room.front ||
      !Array.isArray(poster.size) || poster.size.length !== 2 || poster.size.some((dimension: number) => !finite(dimension) || dimension <= 0) ||
      poster.interaction !== undefined && (poster.interaction.affordance !== "inspect" || !validSpriteInteraction(poster.interaction))) ||
      new Set(wall.posters.map(poster => poster.id)).size !== wall.posters.length) {
    invalidEnvironmentContent("wall.posters[]", `Environment ${environment.id} has invalid wall poster placements.`);
  }
  if (wall.posters.some(poster => poster.interaction &&
      !spriteInteractionWithinRoom(poster.position, poster.interaction, room, 0.02))) {
    invalidEnvironmentContent("wall.posters[].interaction.hitArea", `Environment ${environment.id} has a poster click target outside its room bounds.`);
  }
  if (!Array.isArray(wall.bookcases) || wall.bookcases.some(bookcase => !bookcase ||
      typeof bookcase.id !== "string" || !bookcase.id.trim() || typeof bookcase.assetId !== "string" || !bookcase.assetId.trim() ||
      !Number.isInteger(bookcase.variant) || bookcase.variant < 0 ||
      !Array.isArray(bookcase.position) || bookcase.position.length !== 3 ||
      bookcase.position.some((coordinate: number) => !finite(coordinate)) ||
      !Array.isArray(bookcase.size) || bookcase.size.length !== 2 ||
      bookcase.size.some((dimension: number) => !finite(dimension) || dimension <= 0) ||
      !bookcase.frame || !Array.isArray(bookcase.frame.offset) || bookcase.frame.offset.length !== 3 ||
      bookcase.frame.offset.some((coordinate: number) => !finite(coordinate)) ||
      !Array.isArray(bookcase.frame.padding) || bookcase.frame.padding.length !== 2 ||
      bookcase.frame.padding.some((dimension: number) => !finite(dimension) || dimension < 0) ||
      !finite(bookcase.frame.depth) || bookcase.frame.depth <= 0 || !isColor(bookcase.frame.color) ||
      Math.abs(bookcase.position[0]) + bookcase.size[0] / 2 > room.halfWidth ||
      bookcase.position[2] < room.back || bookcase.position[2] > room.front) ||
      new Set(wall.bookcases.map(bookcase => bookcase.id)).size !== wall.bookcases.length) {
    invalidEnvironmentContent("wall.bookcases[]", `Environment ${environment.id} has invalid wall bookcase placements.`);
  }
  if (environment.rearTransitions !== undefined) {
    const transitions = environment.rearTransitions;
    if (environment.spatialLayout || !Array.isArray(transitions) || !transitions.length || transitions.length > 8 ||
        !wall.sections.some(section => section.region === "full-width" &&
          section.centerY - section.height / 2 <= .1 && section.centerY + section.height / 2 >= .8)) {
      invalidEnvironmentContent("rearTransitions", `Environment ${environment.id} has invalid rear transitions.`);
    }
    const ids = new Set<string>();
    for (const transition of transitions) {
      const { opening, ground } = transition ?? {};
      const owner = environment.campus?.zones.find(zone => zone.id === transition?.ownerZoneId);
      const clearance = environment.navigation?.characterClearance ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.characterClearance;
      if (!transition || !/^[a-z][a-z0-9-]*$/.test(transition.id) || ids.has(transition.id) || !owner ||
          !opening || !ground ||
          ![opening.minX, opening.maxX, ground.minX, ground.maxX, ground.minZ, ground.maxZ].every(finite) ||
          opening.minX < owner.bounds.minX || opening.maxX > owner.bounds.maxX ||
          opening.maxX - opening.minX <= clearance * 2 || opening.minX < -room.halfWidth || opening.maxX > room.halfWidth ||
          ground.minX < -room.halfWidth || ground.maxX > room.halfWidth ||
          // Reserve only the owner's unshared rearward corridor; stacked zones
          // need an explicit physical ownership model before extending there.
          ground.minX < owner.bounds.minX || ground.maxX > owner.bounds.maxX ||
          environment.campus!.zones.some(zone => zone.id !== owner.id &&
            ground.minX < zone.bounds.maxX && ground.maxX > zone.bounds.minX) ||
          ground.minX > opening.minX || ground.maxX < opening.maxX ||
          ground.maxZ !== room.back || ground.minZ >= room.back - clearance * 2 || ground.minZ < room.back - 10 ||
          !isColor(transition.groundColor)) {
        invalidEnvironmentContent("rearTransitions", `Environment ${environment.id} has an invalid rear transition.`);
      }
      ids.add(transition.id);
      const intersects = (min: number, max: number) => min < opening.maxX && max > opening.minX;
      const windowHalfWidth = Math.max(window.openingHalfWidth, window.sill.size[0] / 2,
        window.header.size[0] / 2, window.skySize[0] / 2, window.foliageSize[0] / 2,
        window.glassSize[0] / 2, ...window.mullions.offsets.map(offset => Math.abs(offset) + window.mullions.size[0] / 2));
      if (wall.windowCenters.some(x => intersects(x - windowHalfWidth, x + windowHalfWidth))) {
        invalidEnvironmentContent("rearTransitions", `Environment ${environment.id} rear transition conflicts with a window.`);
      }
      if (wall.structuralSeams.some(x => intersects(x - seam.size[0] / 2, x + seam.size[0] / 2)) ||
          wall.sconceCenters.some(x => intersects(x - Math.max(sconce.wash.size[0], sconce.mount.size[0], sconce.bulb.size[0]) / 2,
            x + Math.max(sconce.wash.size[0], sconce.mount.size[0], sconce.bulb.size[0]) / 2)) ||
          (wall.structuralBlocks ?? []).some(item => intersects(item.position[0] - item.size[0] / 2, item.position[0] + item.size[0] / 2)) ||
          wall.posters.some(item => intersects(item.position[0] - item.size[0] / 2, item.position[0] + item.size[0] / 2)) ||
          wall.bookcases.some(item => intersects(item.position[0] - item.size[0] / 2, item.position[0] + item.size[0] / 2) ||
            intersects(item.position[0] + item.frame!.offset[0] - item.size[0] / 2 - item.frame!.padding[0],
            item.position[0] + item.frame!.offset[0] + item.size[0] / 2 + item.frame!.padding[0])) ||
          (sign && (intersects(sign.position[0] - sign.size[0] / 2, sign.position[0] + sign.size[0] / 2) ||
            intersects(sign.position[0] + sign.halo.offset[0] - sign.halo.size[0] / 2,
              sign.position[0] + sign.halo.offset[0] + sign.halo.size[0] / 2) ||
            (sign.position[0] + sign.light.offset[0] > opening.minX &&
              sign.position[0] + sign.light.offset[0] < opening.maxX) ||
            sign.frame.some(piece => intersects(sign.position[0] + piece.offset[0] - piece.size[0] / 2,
              sign.position[0] + piece.offset[0] + piece.size[0] / 2))))) {
        invalidEnvironmentContent("rearTransitions", `Environment ${environment.id} rear transition conflicts with a wall detail.`);
      }
    }
    for (let i = 0; i < transitions.length; i++) for (let j = i + 1; j < transitions.length; j++) {
      const a = transitions[i]!, b = transitions[j]!;
      if (a.ground.minX < b.ground.maxX && b.ground.minX < a.ground.maxX ||
          a.opening.minX < b.opening.maxX && b.opening.minX < a.opening.maxX) {
        invalidEnvironmentContent("rearTransitions", `Environment ${environment.id} has overlapping rear transitions.`);
      }
    }
  }
  if (environment.coffee && (!environment.coffee.position || !pointListIsValid([environment.coffee.position]) ||
      !environment.coffee.counter ||
      !finite(environment.coffee.counter.width) || environment.coffee.counter.width <= 0 ||
      !finite(environment.coffee.counter.height) || environment.coffee.counter.height <= 0 ||
      !finite(environment.coffee.counter.y) || !environment.coffee.glow || !isColor(environment.coffee.glow.color) ||
      !finite(environment.coffee.glow.intensity) || environment.coffee.glow.intensity < 0 ||
      !finite(environment.coffee.glow.nightBoost) || environment.coffee.glow.nightBoost < 0 ||
      !finite(environment.coffee.glow.distance) || environment.coffee.glow.distance <= 0 ||
      !finite(environment.coffee.glow.decay) || environment.coffee.glow.decay <= 0 ||
      !Array.isArray(environment.coffee.glow.offset) || environment.coffee.glow.offset.length !== 3 ||
      environment.coffee.glow.offset.some((coordinate: number) => !finite(coordinate)) ||
      !environment.coffee.contact || !Array.isArray(environment.coffee.contact.size) ||
      environment.coffee.contact.size.length !== 2 || environment.coffee.contact.size.some((dimension: number) => !finite(dimension) || dimension <= 0) ||
      !finite(environment.coffee.contact.y) || environment.coffee.contact.y < 0 ||
      !pointListIsValid(environment.coffee.breakSpots) ||
      environment.coffee.breakSpots.length < environment.defaultDeskCount ||
      environment.coffee.breakSpots.some((point) => !pointIsInsideRoom(point)) ||
      !Array.isArray(environment.coffee.cups) ||
      environment.coffee.cups.some((cup) => !cup || typeof cup.id !== "string" || !cup.id.trim() ||
        !Array.isArray(cup.anchor) || cup.anchor.length !== 2 || cup.anchor.some((coordinate: number) => !finite(coordinate)) ||
        cup.anchor[0] < 0 || cup.anchor[0] > 96 || cup.anchor[1] < 0 || cup.anchor[1] > 56 ||
        !Array.isArray(cup.steamSize) || cup.steamSize.length !== 2 ||
        cup.steamSize.some((dimension: number) => !finite(dimension) || dimension <= 0)) ||
      new Set(environment.coffee.cups.map((cup) => cup.id)).size !== environment.coffee.cups.length)) {
    invalidEnvironmentContent("coffee", `Environment ${environment.id} has invalid coffee counter geometry.`);
  }
  if (environment.coffee) {
    const counterBounds = coffeeCounterFootprintBounds(environment.coffee);
    validateFixtureDeskClearance("coffee counter", "coffee.contact.size", counterBounds);
    if (environment.coffee.breakSpots.some(point => point.x > counterBounds.minX && point.x < counterBounds.maxX &&
        point.z > counterBounds.minZ && point.z < counterBounds.maxZ)) {
      invalidEnvironmentContent("coffee.contact.size | coffee.breakSpots", `Environment ${environment.id} has a coffee break spot inside the counter footprint.`);
    }
  }
  if (!environment.contextPoint || !pointIsInsideRoom(environment.contextPoint)) {
    invalidEnvironmentContent("contextPoint", `Environment ${environment.id} has a context point outside its room bounds.`);
  }
  const contextStation = environment.contextStation;
  const validPosition3 = (position: readonly number[]) => Array.isArray(position) && position.length === 3 && position.every(finite);
  const validSize = (size: readonly number[], length: number) => Array.isArray(size) && size.length === length &&
    size.every(dimension => finite(dimension) && dimension > 0);
  const validContact = (contact: EnvironmentContextStation["console"]["contact"]) => contact &&
    pointListIsValid([contact.position]) && pointIsInsideRoom(contact.position) && validSize(contact.size, 2) &&
    finite(contact.y) && contact.y >= 0 && finite(contact.opacity) && contact.opacity >= 0 && contact.opacity <= 1;
  const stationPlacements = [contextStation?.platform?.position, contextStation?.console?.position,
    ...(contextStation?.materials ?? []).map(material => material.position)];
  if (contextStation && (!contextStation.platform || !validPosition3(contextStation.platform.position) ||
      !validSize(contextStation.platform.size, 3) || !isColor(contextStation.platform.color) ||
      !contextStation.console || typeof contextStation.console.assetId !== "string" || !contextStation.console.assetId.trim() ||
      (contextStation.console.source !== undefined && contextStation.console.source !== "procedural" && contextStation.console.source !== "catalog") ||
      (contextStation.console.variant !== undefined && (!Number.isInteger(contextStation.console.variant) || contextStation.console.variant < 0)) ||
      !validPosition3(contextStation.console.position) ||
      !validSize(contextStation.console.size, 2) || !validContact(contextStation.console.contact) ||
      !Array.isArray(contextStation.materials) || contextStation.materials.some(material => !material ||
        typeof material.assetId !== "string" || !material.assetId.trim() ||
        (material.variant !== undefined && (!Number.isInteger(material.variant) || material.variant < 0)) ||
        !validPosition3(material.position) || !validSize(material.size, 2) || !validContact(material.contact)) ||
      !validPosition3(contextStation.labelPosition) || !validPosition3(contextStation.lockedLabelPosition) ||
      stationPlacements.some(position => !position || Math.abs(position[0]) > room.halfWidth ||
        position[2] < room.back || position[2] > room.front) ||
      [contextStation.labelPosition, contextStation.lockedLabelPosition].some(position =>
        Math.abs(position[0]) > room.halfWidth || position[2] < room.back || position[2] > room.front))) {
    invalidEnvironmentContent("contextStation", `Environment ${environment.id} has invalid context-station geometry.`);
  }
  if (environment.coffee && (environment.coffee.position.z < room.back || environment.coffee.position.z > room.front ||
      environment.coffee.counter.width > room.halfWidth * 2 ||
      Math.abs(environment.coffee.position.x) + Math.max(environment.coffee.counter.width, environment.coffee.contact.size[0]) / 2 > room.halfWidth ||
      environment.coffee.position.z - environment.coffee.contact.size[1] / 2 < room.back ||
      environment.coffee.position.z + environment.coffee.contact.size[1] / 2 > room.front ||
      Math.abs(environment.coffee.position.x + environment.coffee.glow.offset[0]) > room.halfWidth ||
      environment.coffee.position.z + environment.coffee.glow.offset[2] < room.back ||
      environment.coffee.position.z + environment.coffee.glow.offset[2] > room.front)) {
    invalidEnvironmentContent("coffee.position | coffee.counter.width", `Environment ${environment.id} has a coffee counter outside its room bounds.`);
  }
  if (divider) {
    if (![divider.x, divider.startZ, divider.endZ, divider.aisleZ].every(finite) ||
        !(divider.endZ > divider.startZ)) {
      invalidEnvironmentContent("divider", `Environment ${environment.id} has invalid divider geometry.`);
    }
    if (divider.x <= 0 || divider.x >= room.halfWidth || divider.startZ < room.back ||
        divider.endZ > room.front || divider.aisleZ < room.back || divider.aisleZ > room.front) {
      invalidEnvironmentContent("divider", `Environment ${environment.id} has divider content outside its room bounds.`);
    }
    const dividerStyle = divider.structure;
    const validDividerPart = (part: { centerY: number; size: readonly number[]; color: number }) =>
      part && finite(part.centerY) && positiveDimensions(part.size) && isColor(part.color);
    if (!dividerStyle || !validDividerPart(dividerStyle.base) || !validDividerPart(dividerStyle.cap) ||
        !validDividerPart(dividerStyle.rail) || !dividerStyle.glass || !finite(dividerStyle.glass.centerY) ||
        !finite(dividerStyle.glass.height) || dividerStyle.glass.height <= 0 ||
        !finite(dividerStyle.glass.endInset) || dividerStyle.glass.endInset < 0 ||
        dividerStyle.glass.endInset >= divider.endZ - divider.startZ || !isColor(dividerStyle.glass.color) ||
        !finite(dividerStyle.glass.opacity) || dividerStyle.glass.opacity < 0 || dividerStyle.glass.opacity > 1 ||
        !dividerStyle.posts || !finite(dividerStyle.posts.centerY) || !positiveDimensions(dividerStyle.posts.size) ||
        dividerStyle.posts.size.length !== 3 || !isColor(dividerStyle.posts.color) ||
        !Array.isArray(dividerStyle.posts.locations) || !dividerStyle.posts.locations.length ||
        dividerStyle.posts.locations.some((location) => !["start", "middle", "end"].includes(location)) ||
        new Set(dividerStyle.posts.locations).size !== dividerStyle.posts.locations.length) {
      invalidEnvironmentContent("divider.structure", `Environment ${environment.id} has an invalid divider structure recipe.`);
    }
  }
  if (!Array.isArray(environment.plants) || environment.plants.some((plant) => !plant ||
      typeof plant.id !== "string" || !plant.id.trim() || typeof plant.assetId !== "string" || !plant.assetId.trim() ||
      !Number.isInteger(plant.variant) || plant.variant < 0 || typeof plant.flipX !== "boolean" || !plant.position ||
      !finite(plant.position.x) || !finite(plant.position.z) || !finite(plant.size) || plant.size <= 0) ||
      new Set(environment.plants.map((plant) => plant.id)).size !== environment.plants.length) {
    invalidEnvironmentContent("plants[]", `Environment ${environment.id} has invalid plant placements.`);
  }
  const plantBounds = environment.plants.map(plant => ({ plant, ...plantFootprintBounds(plant) }));
  const outOfBoundsLivePlant = plantBounds.find(({ minX, maxX, minZ, maxZ }) => minX < -room.halfWidth || maxX > room.halfWidth ||
    minZ < room.back || maxZ > room.front);
  if (outOfBoundsLivePlant) {
    invalidEnvironmentContent(`plants[${outOfBoundsLivePlant.plant.id}].position | plants[${outOfBoundsLivePlant.plant.id}].size`, `Environment ${environment.id} plant ${outOfBoundsLivePlant.plant.id} has a footprint outside its room bounds.`);
  }
  for (const plant of plantBounds) {
    validateFixtureDeskClearance(`plant ${plant.plant.id}`, `plants[${plant.plant.id}].footprint`, plant);
  }
  validateSpritePlacements(environment.spritePlacements, room, "spritePlacements[]", `${environment.id} live room`, true);
  validateGeometryPlacements(environment.geometryPlacements, room, "geometryPlacements[]", environment.rearTransitions);
  for (const placement of environment.spritePlacements) {
    if (!placement.contact) continue;
    const [width, depth] = placement.contact.size;
    validateFixtureDeskClearance(`sprite ${placement.id}`, `spritePlacements[${placement.id}].contact`, {
      minX: placement.position[0] - width / 2, maxX: placement.position[0] + width / 2,
      minZ: placement.position[2] - depth / 2, maxZ: placement.position[2] + depth / 2,
    });
  }
  for (const placement of environment.geometryPlacements) {
    validateFixtureDeskClearance(`fixture ${placement.id}`, `geometryPlacements[${placement.id}]`,
      geometryPlacementBounds(placement));
  }
  if (!Array.isArray(environment.characterPlacements) || environment.characterPlacements.length > 32 ||
      environment.characterPlacements.some(placement => !placement || typeof placement.id !== "string" || !placement.id.trim() ||
        typeof placement.appearanceId !== "string" || !hasCharacterAppearance(placement.appearanceId) ||
        typeof placement.characterDefinitionId !== "string" || !hasCharacterDefinition(placement.characterDefinitionId) ||
        !Array.isArray(placement.position) || placement.position.length !== 3 || placement.position.some((value: number) => !finite(value)) ||
        placement.position[2] < room.back || placement.position[2] > room.front ||
        (placement.facing !== undefined && !["left", "right", "away"].includes(placement.facing)) ||
        (placement.pose !== undefined && !["idle", "stepA", "stepB", "working", "coffee", "sitting"].includes(placement.pose)) ||
        (placement.scale !== undefined && (!finite(placement.scale) || placement.scale < 0.5 || placement.scale > 2)) ||
        (placement.castsShadow !== undefined && typeof placement.castsShadow !== "boolean") ||
        !validIdleMotion(placement.idleMotion)) ||
      new Set(environment.characterPlacements.map(placement => placement?.id)).size !== environment.characterPlacements.length) {
    invalidEnvironmentContent("characterPlacements[]", `Environment ${environment.id} has invalid ambient character placements.`);
  }
  for (const placement of environment.characterPlacements) {
    const character = characterDefinitionById(placement.characterDefinitionId);
    const scale = placement.scale ?? 1;
    if (Math.abs(placement.position[0]) + character.render.width * scale / 2 > room.halfWidth) {
      invalidEnvironmentContent(`characterPlacements[${placement.id}].position`,
        `Character ${placement.id} extends beyond environment ${environment.id}'s room bounds.`);
    }
    const pose = placement.pose ?? "idle";
    if (!character.poses.includes(pose)) {
      invalidEnvironmentContent(`characterPlacements[${placement.id}].pose`,
        `Character ${character.id} does not support the ${pose} pose.`);
    }
    const radius = 0.32 * scale;
    validateFixtureDeskClearance(`character ${placement.id}`, `characterPlacements[${placement.id}].position`, {
      minX: placement.position[0] - radius, maxX: placement.position[0] + radius,
      minZ: placement.position[2] - radius, maxZ: placement.position[2] + radius,
    });
  }
  const validatePlacements = (placements: readonly { id: string; position: EnvironmentPoint }[], label: string, path: string) => {
    if (!Array.isArray(placements) || placements.some((placement) => !placement ||
        typeof placement.id !== "string" || !placement.id.trim() || !placement.position ||
        !finite(placement.position.x) || !finite(placement.position.z)) ||
        new Set(placements.map((placement) => placement.id)).size !== placements.length) {
      invalidEnvironmentContent(`${path}[]`, `Environment ${environment.id} has invalid ${label} placements.`);
    }
    if (placements.some((placement) => !pointIsInsideRoom(placement.position))) {
      invalidEnvironmentContent(`${path}[${placements.find(placement => !pointIsInsideRoom(placement.position))?.id ?? ""}].position`, `Environment ${environment.id} has a ${label} outside its room bounds.`);
    }
  };
  validatePlacements(environment.floorLamps, "floor lamp", "floorLamps");
  if (!Array.isArray(environment.navigationObstacles) || environment.navigationObstacles.some(obstacle => !obstacle ||
      typeof obstacle.id !== "string" || !obstacle.id.trim() || !obstacle.position ||
      !finite(obstacle.position.x) || !finite(obstacle.position.z) || !positiveDimensions(obstacle.size) || obstacle.size.length !== 2) ||
      new Set(environment.navigationObstacles.map(obstacle => obstacle?.id)).size !== environment.navigationObstacles.length) {
    invalidEnvironmentContent("navigationObstacles[]", `Environment ${environment.id} has invalid navigation obstacles.`);
  }
  const outOfBoundsObstacle = environment.navigationObstacles.find(obstacle => {
    const [width, depth] = obstacle.size;
    return obstacle.position.x - width / 2 < -room.halfWidth || obstacle.position.x + width / 2 > room.halfWidth ||
      obstacle.position.z - depth / 2 < room.back || obstacle.position.z + depth / 2 > room.front;
  });
  if (outOfBoundsObstacle) {
    invalidEnvironmentContent(`navigationObstacles[${outOfBoundsObstacle.id}].position | navigationObstacles[${outOfBoundsObstacle.id}].size`,
      `Environment ${environment.id} navigation obstacle ${outOfBoundsObstacle.id} is outside its room bounds.`);
  }
  for (const obstacle of environment.navigationObstacles) {
    const [width, depth] = obstacle.size;
    const bounds = { minX: obstacle.position.x - width / 2, maxX: obstacle.position.x + width / 2,
      minZ: obstacle.position.z - depth / 2, maxZ: obstacle.position.z + depth / 2 };
    validateFixtureDeskClearance(`navigation obstacle ${obstacle.id}`, `navigationObstacles[${obstacle.id}].position`, bounds);
  }
  const navigation = environment.navigation ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING;
  if (!finite(navigation.characterClearance) || navigation.characterClearance < 0 || navigation.characterClearance > 2 ||
      !finite(navigation.waypointInset) || navigation.waypointInset < 0 || navigation.waypointInset > 0.5) {
    invalidEnvironmentContent("navigation", `Environment ${environment.id} has invalid actor route clearances.`);
  }
  const lamp = environment.floorLamp;
  const validLampPart = (part: { centerY: number; size: readonly number[]; color: number }) =>
    part && finite(part.centerY) && positiveDimensions(part.size) && isColor(part.color);
  if (!lamp || !validLampPart(lamp.base) || !validLampPart(lamp.pole) ||
      !lamp.shade || !finite(lamp.shade.centerY) || !positiveDimensions(lamp.shade.size) ||
      !isColor(lamp.shade.color) || !isColor(lamp.shade.emissive) || !finite(lamp.shade.intensity) || lamp.shade.intensity < 0 ||
      !validLampPart(lamp.shadeCap) || !lamp.pool || !positiveDimensions(lamp.pool.size) ||
      !finite(lamp.pool.y) || !finite(lamp.pool.zOffset) || !isColor(lamp.pool.color) ||
      !lamp.halo || !positiveDimensions(lamp.halo.size) || !finite(lamp.halo.y) ||
      !finite(lamp.halo.zOffset) || !isColor(lamp.halo.color) || !lamp.light ||
      !finite(lamp.light.y) || !finite(lamp.light.zOffset) || !isColor(lamp.light.color) ||
      !finite(lamp.light.distance) || lamp.light.distance <= 0 || !finite(lamp.light.decay) || lamp.light.decay < 0) {
    invalidEnvironmentContent("floorLamp", `Environment ${environment.id} has an invalid floor lamp structure recipe.`);
  }
  for (const lampPlacement of environment.floorLamps) {
    const halfWidth = environment.floorLamp.base.size[0] / 2;
    const halfDepth = environment.floorLamp.base.size[2] / 2;
    validateFixtureDeskClearance(`floor lamp ${lampPlacement.id}`, `floorLamps[${lampPlacement.id}]`, {
      minX: lampPlacement.position.x - halfWidth, maxX: lampPlacement.position.x + halfWidth,
      minZ: lampPlacement.position.z - halfDepth, maxZ: lampPlacement.position.z + halfDepth,
    });
  }
  validatePlacements(environment.loungeRugs, "lounge rug", "loungeRugs");
  if (environment.loungeRugs.some((rug) => !Array.isArray(rug.size) || rug.size.length !== 2 ||
      rug.size.some((dimension) => !finite(dimension) || dimension <= 0) ||
      (rug.surfaceY !== undefined && !finite(rug.surfaceY)) ||
      (rug.palette !== undefined && (!rug.palette || !["base", "border", "field", "weaveLight", "weaveDark"]
        .every(key => isColor(rug.palette![key as keyof EnvironmentLoungeRugPalette])))) ||
      Math.abs(rug.position.x) + rug.size[0] / 2 > room.halfWidth ||
      rug.position.z + rug.size[1] / 2 > room.front || rug.position.z - rug.size[1] / 2 < room.back)) {
    invalidEnvironmentContent("loungeRugs[]", `Environment ${environment.id} has a lounge rug outside its room bounds or with invalid dimensions.`);
  }
  if (lounge && (!Array.isArray(lounge.seatGroups) || !lounge.seatGroups.length ||
      lounge.seatGroups.some(group => !group || typeof group.id !== "string" || !group.id.trim() ||
        !pointListIsValid(group.seats) || !group.seats.length) ||
      new Set(lounge.seatGroups.map(group => group.id)).size !== lounge.seatGroups.length ||
      !Array.isArray(lounge.sofas) || lounge.sofas.some((sofa) => !sofa || typeof sofa.id !== "string" || !sofa.id.trim() ||
        !sofa.position || !finite(sofa.position.x) || !finite(sofa.position.z) ||
        !sofa.body || typeof sofa.body.assetId !== "string" || !Number.isInteger(sofa.body.variant) ||
        !Array.isArray(sofa.body.offset) || sofa.body.offset.length !== 3 || sofa.body.offset.some((value: number) => !finite(value)) ||
        !finite(sofa.body.centerY) || !Array.isArray(sofa.body.size) || sofa.body.size.length !== 2 ||
        sofa.body.size.some((value: number) => !finite(value) || value <= 0) ||
        !sofa.front || typeof sofa.front.assetId !== "string" || !Number.isInteger(sofa.front.variant) ||
        !Array.isArray(sofa.front.offset) || sofa.front.offset.length !== 3 || sofa.front.offset.some((value: number) => !finite(value)) ||
        !finite(sofa.front.centerY) || !Array.isArray(sofa.front.size) || sofa.front.size.length !== 2 ||
        sofa.front.size.some((value: number) => !finite(value) || value <= 0) ||
        !sofa.groundingShadow || !Array.isArray(sofa.groundingShadow.offset) || sofa.groundingShadow.offset.length !== 2 ||
        sofa.groundingShadow.offset.some((value: number) => !finite(value)) || !Array.isArray(sofa.groundingShadow.size) ||
        sofa.groundingShadow.size.length !== 2 || sofa.groundingShadow.size.some((value: number) => !finite(value) || value <= 0) ||
        !finite(sofa.groundingShadow.y) || !finite(sofa.groundingShadow.opacity) ||
        sofa.groundingShadow.opacity < 0 || sofa.groundingShadow.opacity > 1))) {
    invalidEnvironmentContent("lounge", `Environment ${environment.id} has invalid lounge geometry or seat positions.`);
  }
  if (lounge && (lounge.seatGroups.some(group => group.seats.some(point => !pointIsInsideRoom(point))) || lounge.sofas.some((sofa) => {
    const bodyLeft = sofa.position.x + sofa.body.offset[0] - sofa.body.size[0] / 2;
    const bodyRight = sofa.position.x + sofa.body.offset[0] + sofa.body.size[0] / 2;
    const bodyBack = sofa.position.z + sofa.body.offset[2] - sofa.body.size[1] / 2;
    const bodyFront = sofa.position.z + sofa.body.offset[2] + sofa.body.size[1] / 2;
    return bodyLeft < -room.halfWidth || bodyRight > room.halfWidth || bodyBack < room.back || bodyFront > room.front;
  }))) {
    invalidEnvironmentContent("lounge.seatGroups[].seats | lounge.sofas", `Environment ${environment.id} has lounge content outside its room bounds.`);
  }
  for (const sofa of lounge?.sofas ?? []) {
    const [offsetX, offsetZ] = sofa.groundingShadow.offset;
    const [width, depth] = sofa.groundingShadow.size;
    const x = sofa.position.x + offsetX;
    const z = sofa.position.z + offsetZ;
    validateFixtureDeskClearance(`lounge sofa ${sofa.id}`, `lounge.sofas[${sofa.id}].groundingShadow`, {
      minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2,
    });
  }
  const upgrades = environment.upgrades;
  if (upgrades?.garden && (!Array.isArray(upgrades.garden.plants) || !upgrades.garden.plants.length ||
      upgrades.garden.plants.some((plant) => !plant || typeof plant.id !== "string" || !plant.id.trim() ||
        typeof plant.assetId !== "string" || !plant.assetId.trim() || !Number.isInteger(plant.variant) || plant.variant < 0 ||
        !plant.position || !pointIsInsideRoom(plant.position) || !finite(plant.height) || plant.height <= 0 || typeof plant.flipX !== "boolean"))) {
    invalidEnvironmentContent("upgrades.garden.plants", `Environment ${environment.id} has invalid garden upgrade placements.`);
  }
  if (upgrades?.rug && (!upgrades.rug.position || !pointIsInsideRoom(upgrades.rug.position) ||
      !finite(upgrades.rug.radius) || upgrades.rug.radius <= 0 || !finite(upgrades.rug.y) || !isColor(upgrades.rug.color))) {
    invalidEnvironmentContent("upgrades.rug", `Environment ${environment.id} has an invalid rug upgrade placement.`);
  }
  if (upgrades?.lamp && (!Array.isArray(upgrades.lamp.fixtures) || !upgrades.lamp.fixtures.length ||
      upgrades.lamp.fixtures.some((fixture) => !fixture || typeof fixture.id !== "string" || !fixture.id.trim() ||
        !fixture.position || !pointIsInsideRoom(fixture.position) || !finite(fixture.centerY) ||
        !positiveDimensions(fixture.size) || fixture.size.length !== 3 ||
        !isColor(fixture.color) || !isColor(fixture.emissive) || !finite(fixture.intensity) || fixture.intensity < 0))) {
    invalidEnvironmentContent("upgrades.lamp.fixtures", `Environment ${environment.id} has invalid lamp upgrade placements.`);
  }
  const placementIds = [
    ...desks.map((item) => item.id),
    ...wall.posters.map((item) => item.id),
    ...wall.bookcases.map((item) => item.id),
    ...environment.plants.map((item) => item.id),
    ...gameScene.plants.map((item) => item.id),
    ...gameScene.spritePlacements.map((item) => item.id),
    ...gameScene.geometryPlacements.map((item) => item.id),
    ...environment.spritePlacements.map((item) => item.id),
    ...environment.geometryPlacements.map((item) => item.id),
    ...environment.characterPlacements.map((item) => item.id),
    ...environment.floorLamps.map((item) => item.id),
    ...environment.loungeRugs.map((item) => item.id),
    ...(lounge?.sofas ?? []).map((item) => item.id),
    ...(environment.coffee?.cups ?? []).map((item) => item.id),
    ...(upgrades?.garden?.plants ?? []).map((item) => item.id),
    ...(upgrades?.lamp?.fixtures ?? []).map((item) => item.id),
  ];
  if (new Set(placementIds).size !== placementIds.length) {
    invalidEnvironmentContent("placements[].id", `Environment ${environment.id} has duplicate placed-content IDs.`);
  }
  if (!environment.workstation || !Array.isArray(environment.workstation.objects)) {
    invalidEnvironmentContent("workstation", `Environment ${environment.id} is missing its workstation definition.`);
  }
  const workstationDefinitions = [environment.workstation, ...(environment.workstations ?? [])];
  if (workstationDefinitions.some((workstation) => !workstation || !Array.isArray(workstation.objects)) ||
      new Set(workstationDefinitions.map((workstation) => workstation.id)).size !== workstationDefinitions.length ||
      desks.some((desk) => !workstationDefinitions.some((workstation) => workstation.id === desk.workstationId))) {
    invalidEnvironmentContent("workstations", `Environment ${environment.id} has duplicate or unreferenced workstation definitions.`);
  }
  const taskActivities: readonly WorkstationTaskActivity[] = ["checks", "terminal", "editing", "research", "delegating"];
  const activityNames: readonly LiveNoticeActivity[] = ["idle", "thinking", "terminal", "checks", "research", "editing", "delegating", "working", "complete", "review", "blocked"];
  const recoveryNames: readonly WorkstationRecoveryCue[] = ["interrupted", "error", "disconnected"];
  for (const workstation of workstationDefinitions) {
  const decorationSlots = workstation.decorationSlots;
  const decorationKinds = workstation.decorationKinds;
  const decorationEffects = workstation.decorationEffects;
  const activityPalette = workstation.activityPalette;
  const activityKeywords = workstation.activityKeywords;
  const presentation = workstation.presentation;
  if (!Array.isArray(decorationKinds) || decorationKinds.length < 2 || new Set(decorationKinds).size !== decorationKinds.length ||
      decorationKinds.some((kind) => !["plant", "mug", "lamp", "books", "notes", "headphones"].includes(kind)) ||
      !Array.isArray(decorationSlots) || decorationSlots.length < 2 || decorationSlots.some((decoration) => !decoration ||
      !Array.isArray(decoration.offset) || decoration.offset.length !== 3 || decoration.offset.some((value: number) => !finite(value)) ||
      !Array.isArray(decoration.size) || decoration.size.length !== 2 || decoration.size.some((value: number) => !finite(value) || value <= 0)) ||
      !decorationEffects || Object.entries(decorationEffects).some(([kind, effect]) =>
        !["plant", "mug", "lamp", "books", "notes", "headphones"].includes(kind) || !effect ||
        !Array.isArray(effect.steam?.offset) || effect.steam.offset.length !== 3 || effect.steam.offset.some((value: number) => !finite(value)) ||
        !Array.isArray(effect.steam?.size) || effect.steam.size.length !== 2 || effect.steam.size.some((value: number) => !finite(value) || value <= 0))) {
    invalidEnvironmentContent("workstation.decorationKinds | workstation.decorationSlots | workstation.decorationEffects", `Environment ${environment.id} has invalid workstation decoration placements.`);
  }
  if (!activityPalette || activityNames.some((name) => !isColor(activityPalette.activity?.[name])) ||
      recoveryNames.some((name) => !isColor(activityPalette.recovery?.[name]))) {
    invalidEnvironmentContent("workstation.activityPalette", `Environment ${environment.id} has invalid workstation activity colors.`);
  }
  if (!activityKeywords || taskActivities.some((activity) => !Array.isArray(activityKeywords[activity]) ||
      activityKeywords[activity].length > 20 || activityKeywords[activity].some((word) => typeof word !== "string" ||
        !word.trim() || word.length > 40 || word !== word.trim().toLowerCase()) ||
      new Set(activityKeywords[activity]).size !== activityKeywords[activity].length)) {
    invalidEnvironmentContent("workstation.activityKeywords", `Environment ${environment.id} has invalid workstation activity keywords.`);
  }
  // Workstation cue coordinates are local to the desk, so values outside this
  // range almost always indicate a mistaken world-space coordinate in a pack.
  const validPosition = (value: unknown) => Array.isArray(value) && value.length === 3 &&
    value.every((coordinate: number) => finite(coordinate) && Math.abs(coordinate) <= 8);
  const validSize = (value: unknown) => Array.isArray(value) && value.length === 2 &&
    value.every((dimension: number) => finite(dimension) && dimension > 0 && dimension <= 8);
  if (!presentation || !validPosition(presentation.activityHalo?.offset) || !validSize(presentation.activityHalo?.size) ||
      !validPosition(presentation.screenGlow?.offset) || !finite(presentation.screenGlow?.distance) ||
      presentation.screenGlow.distance <= 0 || presentation.screenGlow.distance > 20 ||
      !finite(presentation.screenGlow?.decay) || presentation.screenGlow.decay <= 0 || presentation.screenGlow.decay > 8 ||
      !validPosition(presentation.statusLight?.offset) || !validSize(presentation.statusLight?.size) ||
      ![presentation.statusLight?.idleColor, presentation.statusLight?.workingColor,
        presentation.statusLight?.unavailableColor].every(isColor) ||
      !validPosition(presentation.notice?.offset) || !validSize(presentation.notice?.size) ||
      presentation.notice.liveSize !== undefined && !validSize(presentation.notice.liveSize)) {
    invalidEnvironmentContent("workstation.presentation", `Environment ${environment.id} has invalid workstation presentation cues.`);
  }
  const workstationObjects = new Set(workstation.objects.map((object) => object?.id));
  if (typeof workstation.id !== "string" || !workstation.id.trim() ||
      !workstationObjects.has("desk") || !workstationObjects.has("chair") ||
      !workstationObjects.has("computer") ||
      workstationObjects.size !== workstation.objects.length ||
      workstation.objects.some((object) => !object || typeof object.assetId !== "string" || !object.assetId.trim() ||
        (object.sceneBehavior !== undefined && (object.sceneBehavior !== "live-monitor" || object.id !== "computer")) ||
        (object.variant !== undefined && (!Number.isInteger(object.variant) || object.variant < 0)) ||
        (object.screen != null && (!Array.isArray(object.screen.offset) || object.screen.offset.length !== 3 ||
          !object.screen.offset.every(finite) || !Array.isArray(object.screen.size) || object.screen.size.length !== 2 ||
          !object.screen.size.every((dimension: number) => finite(dimension) && dimension > 0) ||
          (object.screen.idleContent !== undefined && typeof object.screen.idleContent !== "string" &&
            (!object.screen.idleContent || typeof object.screen.idleContent.assetId !== "string" ||
              !object.screen.idleContent.assetId.trim() ||
              object.screen.idleContent.source !== "catalog")) ||
          (typeof object.screen.idleContent === "string" && !["brand-mark", "off"].includes(object.screen.idleContent)))) ||
        (object.replacementSprite != null && (!Array.isArray(object.replacementSprite.anchorOffset) ||
          object.replacementSprite.anchorOffset.length !== 3 || !object.replacementSprite.anchorOffset.every(finite) ||
          !finite(object.replacementSprite.height) || object.replacementSprite.height <= 0)) ||
        (object.target !== undefined && object.id !== object.target) ||
        (object.target === undefined && object.interaction !== undefined) ||
        (object.target !== undefined && (!object.interaction || !isWorkstationAffordance(object.interaction.affordance) ||
          WORKSTATION_ACTIONS[object.interaction.affordance].target !== object.target)) ||
        (object.target !== undefined && (!object.interaction?.hitArea ||
          !Array.isArray(object.interaction.hitArea.offset) || object.interaction.hitArea.offset.length !== 3 ||
          object.interaction.hitArea.offset.some((coordinate: number) => !finite(coordinate)) ||
          !Array.isArray(object.interaction.hitArea.size) || object.interaction.hitArea.size.length !== 2 ||
          object.interaction.hitArea.size.some((dimension: number) => !finite(dimension) || dimension <= 0))) ||
        (object.groundingShadow !== undefined &&
          (!object.groundingShadow ||
          (!Array.isArray(object.groundingShadow.offset) || object.groundingShadow.offset.length !== 2 ||
            object.groundingShadow.offset.some((coordinate: number) => !finite(coordinate)) ||
            !Array.isArray(object.groundingShadow.size) || object.groundingShadow.size.length !== 2 ||
            object.groundingShadow.size.some((dimension: number) => !finite(dimension) || dimension <= 0) ||
            (object.groundingShadow.y !== undefined && !Number.isFinite(object.groundingShadow.y)) ||
            (object.groundingShadow.opacity !== undefined &&
              (!Number.isFinite(object.groundingShadow.opacity) || object.groundingShadow.opacity < 0 || object.groundingShadow.opacity > 1))))) ||
        !Array.isArray(object.offset) || object.offset.length !== 3 || object.offset.some((coordinate: number) => !finite(coordinate)) ||
        !Array.isArray(object.size) || object.size.length !== 2 || object.size.some((dimension: number) => !finite(dimension) || dimension <= 0))) {
    invalidEnvironmentContent("workstation.objects", `Environment ${environment.id} has an incomplete or invalid workstation definition.`);
  }
  const interactiveWorkstationObjects = workstation.objects.filter((object) => object.interaction);
  if (desks.filter((desk) => desk.workstationId === workstation.id).some((desk) => interactiveWorkstationObjects.some((object) =>
      !workstationInteractionWithinRoom(desk, object.interaction!, room)))) {
    invalidEnvironmentContent("workstation.objects[].interaction.hitArea", `Environment ${environment.id} has a workstation click target outside its room bounds.`);
  }
  }
}

/** Validate every shared world-object recipe, including entries no room currently uses. */
export function validateWorldObjectCatalog(catalog: unknown = worldObjectCatalog): void {
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) {
    invalidEnvironmentContent("$", "World object catalog must be a JSON object.");
  }
  const raw = catalog as Record<string, unknown>;
  if (raw.version !== 1) invalidEnvironmentContent("version", "World object catalog version must be 1.");
  const sections = ["workstations", "floorLamps", "lounges", "wallSconces", "wallTrims", "floors"] as const;
  const bySection = new Map<typeof sections[number], Record<string, unknown>[]>();
  for (const section of sections) {
    const entries = raw[section];
    if (!Array.isArray(entries)) invalidEnvironmentContent(section, `World object catalog ${section} must be an array.`);
    const seen = new Set<string>();
    const normalized: Record<string, unknown>[] = [];
    for (const [index, entry] of entries.entries()) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        invalidEnvironmentContent(`${section}[${index}]`, "World object recipes must be JSON objects.");
      }
      const recipe = entry as Record<string, unknown>;
      if (typeof recipe.id !== "string" || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(recipe.id)) {
        invalidEnvironmentContent(`${section}[${index}].id`, "World object recipe IDs must be stable, namespaced IDs.");
      }
      if (seen.has(recipe.id)) invalidEnvironmentContent(`${section}[${recipe.id}].id`, `Duplicate ${section} recipe ID '${recipe.id}'.`);
      seen.add(recipe.id);
      normalized.push(recipe);
    }
    bySection.set(section, normalized);
  }

  // Reuse the room validator as the single source of truth for each recipe's
  // geometry, semantic slots, activity cues, and placement constraints.
  const base = LIVE_OFFICE_ENVIRONMENT;
  const check = (section: string, id: string, definition: Partial<WorldEnvironmentDefinition>) => {
    try { validateEnvironmentDefinition({ ...base, ...definition }); }
    catch (error) {
      const path = error instanceof EnvironmentContentValidationError ? error.path : "definition";
      invalidEnvironmentContent(`${section}[${id}].${path}`, error instanceof Error ? error.message : "Invalid world object recipe.");
    }
  };
  for (const item of bySection.get("workstations")!) {
    const source = item as unknown as WorkstationDefinition;
    const workstation: WorkstationDefinition = { ...base.workstation, ...source,
      activityPalette: {
        activity: { ...base.workstation.activityPalette!.activity, ...(source.activityPalette?.activity ?? {}) },
        recovery: { ...base.workstation.activityPalette!.recovery, ...(source.activityPalette?.recovery ?? {}) },
      },
      activityKeywords: { ...base.workstation.activityKeywords!, ...(source.activityKeywords ?? {}) },
      presentation: {
        activityHalo: { ...base.workstation.presentation!.activityHalo, ...source.presentation?.activityHalo },
        screenGlow: { ...base.workstation.presentation!.screenGlow, ...source.presentation?.screenGlow },
        statusLight: { ...base.workstation.presentation!.statusLight, ...source.presentation?.statusLight },
        notice: { ...base.workstation.presentation!.notice, ...source.presentation?.notice },
      } };
    check("workstations", workstation.id, { workstation, workstations: [],
      desks: base.desks.map(desk => ({ ...desk, workstationId: workstation.id })) });
  }
  for (const item of bySection.get("floorLamps")!) {
    const recipe = item as { id: string; structure: FloorLampStructureDefinition };
    check("floorLamps", recipe.id, { floorLamp: recipe.structure });
  }
  for (const item of bySection.get("lounges")!) {
    const recipe = item as { id: string; definition: NonNullable<WorldEnvironmentDefinition["lounge"]> };
    check("lounges", recipe.id, { lounge: recipe.definition });
  }
  for (const item of bySection.get("wallSconces")!) {
    const recipe = item as { id: string; definition: WallSconceDefinition };
    check("wallSconces", recipe.id, { wall: { ...base.wall, sconce: recipe.definition } });
  }
  for (const item of bySection.get("wallTrims")!) {
    const recipe = item as { id: string; definition: readonly WallTrimDefinition[] };
    check("wallTrims", recipe.id, { wall: { ...base.wall, trim: recipe.definition } });
  }
  for (const item of bySection.get("floors")!) {
    const recipe = item as { id: string; definition: FloorSurfaceRecipe };
    check("floors", recipe.id, { floor: recipe.definition });
  }
}

/** Validate higher-level content against the renderer's registered low-level assets. */
export function validateEnvironmentAssetReferences(
  environment: WorldEnvironmentDefinition,
  availableAssets: readonly { id: string; variants: number; sceneBehavior?: string; sceneEligible?: boolean }[],
): void {
  const available = new Map(availableAssets.map((asset) => [asset.id, asset]));
  const references = [
    ...(environment.contextStation ? [{ label: "context-station console", path: "contextStation.console.assetId",
      assetId: environment.contextStation.console.source === "catalog"
        ? `catalog:${environment.contextStation.console.assetId}` : environment.contextStation.console.assetId,
      ...(environment.contextStation.console.variant !== undefined
        ? { variant: environment.contextStation.console.variant } : {}) },
    ...environment.contextStation.materials.map((material, index) => ({
      label: `context-station material ${index + 1}`, path: `contextStation.materials[${index}].assetId`, ...material,
    }))] : []),
    ...(environment.gameScene.coffeeCounter ? [{ label: "game-scene coffee counter", path: "gameScene.coffeeCounter.assetId",
      assetId: environment.gameScene.coffeeCounter.source === "catalog"
        ? `catalog:${environment.gameScene.coffeeCounter.assetId}` : environment.gameScene.coffeeCounter.assetId,
      ...(environment.gameScene.coffeeCounter.variant !== undefined
        ? { variant: environment.gameScene.coffeeCounter.variant } : {}) }] : []),
    ...(environment.gameScene.core ? [{ label: "game-scene core", path: "gameScene.core.assetId",
      assetId: environment.gameScene.core.source === "catalog"
        ? `catalog:${environment.gameScene.core.assetId}` : environment.gameScene.core.assetId,
      ...(environment.gameScene.core.variant !== undefined ? { variant: environment.gameScene.core.variant } : {}) }] : []),
    ...(environment.gameScene.wall.bookcases ?? []).map(bookcase => ({
      label: `game-scene bookcase ${bookcase.id}`, path: `gameScene.wall.bookcases[${bookcase.id}].assetId`, ...bookcase,
    })),
    ...(environment.sign ? [{ label: "central sign", path: "sign.assetId",
      assetId: environment.sign.source === "catalog" ? `catalog:${environment.sign.assetId}` : environment.sign.assetId,
      ...(environment.sign.variant !== undefined ? { variant: environment.sign.variant } : {}) }] : []),
    ...[environment.workstation, ...(environment.workstations ?? [])].flatMap((workstation) => workstation.objects.map((object) => ({
      label: `workstation ${workstation.id} object ${object.id}`, path: `workstations[${workstation.id}].objects[${object.id}].assetId`, ...object,
      ...(object.sceneBehavior ? { requiredSceneBehavior: object.sceneBehavior } : {}),
    }))),
    ...[environment.workstation, ...(environment.workstations ?? [])].flatMap((workstation) => workstation.objects
      .filter((object) => object.screen?.idleContent && typeof object.screen.idleContent === "object")
      .map((object) => {
        const idleContent = object.screen!.idleContent as { assetId: string; source: "catalog" };
        return { label: `workstation ${workstation.id} ${object.id} idle screen`,
          path: `workstations[${workstation.id}].objects[${object.id}].screen.idleContent.assetId`,
          assetId: idleContent.source === "catalog" ? `catalog:${idleContent.assetId}` : idleContent.assetId };
      })),
    ...[environment.workstation, ...(environment.workstations ?? [])].flatMap((workstation) => workstation.objects.filter((object) => object.replacementSprite).map((object) => ({
      label: `workstation ${workstation.id} ${object.id} replacement sprite`, path: `workstations[${workstation.id}].objects[${object.id}].replacementSprite.assetId`,
      assetId: object.replacementSprite!.assetId,
    }))),
    ...environment.wall.posters.map((poster) => ({ label: `poster ${poster.id}`, path: `wall.posters[${poster.id}].assetId`, ...poster })),
    ...environment.wall.bookcases.map((bookcase) => ({ label: `bookcase ${bookcase.id}`, path: `wall.bookcases[${bookcase.id}].assetId`, ...bookcase })),
    ...environment.plants.map((plant) => ({ label: `plant ${plant.id}`, path: `plants[${plant.id}].assetId`, ...plant,
      requiredSceneBehavior: "floor-plant" })),
    ...environment.gameScene.plants.map((plant) => ({ label: `game-scene plant ${plant.id}`,
      path: `gameScene.plants[${plant.id}].assetId`, ...plant, requiredSceneBehavior: "floor-plant" })),
    ...environment.gameScene.spritePlacements.map((placement) => ({ label: `game-scene sprite placement ${placement.id}`,
      path: `gameScene.spritePlacements[${placement.id}].assetId`, ...placement,
      assetId: placement.source === "catalog" ? `catalog:${placement.assetId}` : placement.assetId,
      genericSpritePlacement: true })),
    ...environment.spritePlacements.map((placement) => ({ label: `sprite placement ${placement.id}`, path: `spritePlacements[${placement.id}].assetId`,
      ...placement, assetId: placement.source === "catalog" ? `catalog:${placement.assetId}` : placement.assetId,
      genericSpritePlacement: true })),
    ...(environment.upgrades?.garden?.plants ?? []).map((plant) => ({
      label: `decorative upgrade garden plant ${plant.id}`, path: `upgrades.garden.plants[${plant.id}].assetId`, ...plant,
      requiredSceneBehavior: "floor-plant",
    })),
    ...(environment.lounge?.sofas ?? []).flatMap((sofa) => [
      { label: `lounge sofa ${sofa.id} body`, path: `lounge.sofas[${sofa.id}].body.assetId`, ...sofa.body },
      { label: `lounge sofa ${sofa.id} front`, path: `lounge.sofas[${sofa.id}].front.assetId`, ...sofa.front },
    ]),
  ];
  for (const reference of references) {
    const asset = available.get(reference.assetId);
    if (asset === undefined) {
      invalidEnvironmentContent(reference.path, `Environment ${environment.id} ${reference.label} references unknown pixel asset ${reference.assetId}.`);
    }
    if (reference.assetId.startsWith("catalog:") && asset.sceneEligible !== true) {
      invalidEnvironmentContent(reference.path, `Environment ${environment.id} ${reference.label} uses ${reference.assetId}, which is not approved for scene placement.`);
    }
    if ((reference as { genericSpritePlacement?: boolean }).genericSpritePlacement && asset.sceneBehavior) {
      invalidEnvironmentContent(reference.path,
        `Environment ${environment.id} ${reference.label} uses ${reference.assetId}, which requires ${asset.sceneBehavior} rendering; use a compatible typed placement.`);
    }
    const variant = (reference as { variant?: number }).variant;
    if (variant !== undefined &&
        (!Number.isInteger(variant) || variant < 0 || variant >= asset.variants)) {
      invalidEnvironmentContent(reference.path.replace(/\.assetId$/, ".variant"), `Environment ${environment.id} ${reference.label} references invalid variant ${variant} of ${reference.assetId}.`);
    }
    const requiredSceneBehavior = (reference as { requiredSceneBehavior?: string }).requiredSceneBehavior;
    if (requiredSceneBehavior && asset.sceneBehavior !== requiredSceneBehavior) {
      invalidEnvironmentContent(reference.path, `Environment ${environment.id} ${reference.label} uses ${reference.assetId}, which does not support ${requiredSceneBehavior} rendering.`);
    }
  }
}

export function workstationObject(id: WorkstationObjectDefinition["id"], definition: WorkstationDefinition): WorkstationObjectDefinition {
  const object = definition.objects.find((candidate) => candidate.id === id);
  if (!object) throw new RangeError(`Workstation ${definition.id} is missing its ${id} object.`);
  return object;
}

/** Resolve an agent's authored destination without coupling it to the furniture sprite. */
export function workstationApproachPoint(placement: WorkstationPlacementDefinition): EnvironmentPoint {
  const [x, z] = rotateWorkstationOffset(placement, placement.approachOffset);
  return {
    x: placement.position.x + x,
    z: placement.position.z + z,
  };
}

/** Rotate a point authored in a workstation's local [x, z] plane into the room. */
export function rotateWorkstationOffset(
  placement: Pick<WorkstationPlacementDefinition, "rotationDegrees">,
  offset: readonly [number, number],
): readonly [number, number] {
  const turns = (placement.rotationDegrees ?? 0) / 90;
  switch (turns) {
    case 0: return offset;
    case 1: return [offset[1], -offset[0]];
    case 2: return [-offset[0], -offset[1]];
    case 3: return [-offset[1], offset[0]];
    default: throw new RangeError(`Workstation rotation must be a quarter-turn, received ${placement.rotationDegrees}.`);
  }
}

/** Three.js yaw for the authored quarter-turn, matching rotateWorkstationOffset. */
export function workstationRotationRadians(placement: Pick<WorkstationPlacementDefinition, "rotationDegrees">): number {
  return ((placement.rotationDegrees ?? 0) * Math.PI) / 180;
}

/** Sprite direction for an agent seated at a workstation with this authored turn. */
export function workstationFacing(placement: Pick<WorkstationPlacementDefinition, "rotationDegrees">): Facing {
  switch (placement.rotationDegrees ?? 0) {
    case 0:
    case 180:
      // Character art has no front-facing frame; preserve the established away pose.
      return "away";
    case 90: return "left";
    case 270: return "right";
    default: return "away";
  }
}

/** Resolve a stable world-space floor rectangle for navigation or occupancy checks. */
export function workstationFootprintBounds(placement: WorkstationPlacementDefinition) {
  const [offsetX, offsetZ] = placement.footprint.offset;
  const [width, depth] = placement.footprint.size;
  const corners = [
    [offsetX - width / 2, offsetZ - depth / 2], [offsetX + width / 2, offsetZ - depth / 2],
    [offsetX + width / 2, offsetZ + depth / 2], [offsetX - width / 2, offsetZ + depth / 2],
  ] as const;
  const worldCorners = corners.map((corner) => {
    const [x, z] = rotateWorkstationOffset(placement, corner);
    return { x: placement.position.x + x, z: placement.position.z + z };
  });
  const xs = worldCorners.map(({ x }) => x);
  const zs = worldCorners.map(({ z }) => z);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };
}

/** Floor-space reservation for a placed plant, scaled from its authored display size. */
export function plantFootprintBounds(placement: PlantPlacementDefinition) {
  const [width, depth] = plantGroundingFootprintSize(placement.size);
  return {
    minX: placement.position.x - width / 2,
    maxX: placement.position.x + width / 2,
    minZ: placement.position.z - depth / 2,
    maxZ: placement.position.z + depth / 2,
  };
}

/** Shared floor-space proportions for the rendered plant pot contact and authoring validation. */
export function plantGroundingFootprintSize(size: number): readonly [number, number] {
  return [0.62 * size, 0.42 * size];
}

validateEnvironmentDefinition(LIVE_OFFICE_ENVIRONMENT);
