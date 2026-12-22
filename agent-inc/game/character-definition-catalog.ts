import { CHARACTER_DEFINITION_PACK_CONTENTS } from "./character-packs.generated";

const defaultDefinitionPackId = "happymachines.coworker";
export type CharacterDefinitionSummary = {
  id: string;
  render: { width: number; height: number; y: number; z: number };
  poses: readonly string[];
  staticFallback: boolean;
};

type RawCharacterDefinitionSummary = Omit<CharacterDefinitionSummary, "staticFallback"> & {
  spriteArt?: { staticFallback?: unknown };
};

function isCharacterDefinitionSummary(value: unknown): value is RawCharacterDefinitionSummary {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const character = value as Partial<RawCharacterDefinitionSummary>;
  const render = character.render;
  return typeof character.id === "string" && /^happymachines\.[a-z0-9.-]+$/.test(character.id) &&
    !!render && Number.isFinite(render.width) && render.width > 0 &&
    Number.isFinite(render.height) && render.height > 0 &&
    Number.isFinite(render.y) && Number.isFinite(render.z) &&
    Array.isArray(character.poses) && character.poses.length > 0 &&
    character.poses.every(pose => typeof pose === "string" &&
      ["idle", "stepA", "stepB", "working", "coffee", "sitting"].includes(pose)) &&
    (!character.spriteArt || character.spriteArt.staticFallback === undefined ||
      character.spriteArt.staticFallback === "standing");
}

const definitions: CharacterDefinitionSummary[] = [];
const ids = new Set<string>();
for (const entry of CHARACTER_DEFINITION_PACK_CONTENTS) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new RangeError("Generated character definition pack must be an object.");
  }
  const pack = entry as { id?: unknown; reviewOnly?: unknown; characters?: unknown };
  if (typeof pack.id !== "string" || !/^happymachines\.[a-z0-9.-]+$/.test(pack.id) || !Array.isArray(pack.characters)) {
    throw new RangeError("Generated character definition pack needs a namespaced ID and character list.");
  }
  if (pack.reviewOnly === true) continue;
  for (const character of pack.characters) {
    if (!isCharacterDefinitionSummary(character) || ids.has(character.id)) {
      throw new RangeError(`Generated character definition in ${pack.id} has invalid renderer data or a duplicate ID.`);
    }
    ids.add(character.id);
    definitions.push({ id: character.id, render: character.render, poses: character.poses,
      staticFallback: character.spriteArt?.staticFallback === "standing" });
  }
}
definitions.sort((left, right) => left.id.localeCompare(right.id));

export const CHARACTER_DEFINITIONS: readonly CharacterDefinitionSummary[] = definitions;
export const DEFAULT_CHARACTER_DEFINITION_ID = definitions.find((character) => character.id === defaultDefinitionPackId)?.id ??
  (() => { throw new RangeError(`Missing required character definition ${defaultDefinitionPackId}.`); })();

const byId = new Map(definitions.map((definition) => [definition.id, definition]));
export function hasCharacterDefinition(id: string): boolean { return byId.has(id); }
export function characterDefinitionById(id: string): CharacterDefinitionSummary {
  const definition = byId.get(id);
  if (!definition) throw new RangeError(`Unknown character definition: ${id}`);
  return definition;
}
