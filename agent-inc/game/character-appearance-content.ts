import { CHARACTER_APPEARANCE_PACK_CONTENTS } from "./character-packs.generated";

export type CharacterPalette = {
  coat: string; shade: string; deep: string; hair: string; hairLight: string;
  skin: string; skinLight: string; accent: string;
};

/** Authored appearance data; renderers consume these colors without owning character identity. */
export type CharacterAppearanceDefinition = {
  id: string;
  version: 1;
  silhouette: "short" | "long" | "curly" | "headband";
  palette: CharacterPalette;
};

export type CharacterAppearancePack = { id: string; version: 1; appearances: readonly CharacterAppearanceDefinition[] };

const defaultAppearancePackId = "happymachines.coworker-appearances";
export const CHARACTER_APPEARANCE_PACKS: readonly CharacterAppearancePack[] = CHARACTER_APPEARANCE_PACK_CONTENTS
  .map(loadCharacterAppearancePack).sort((left, right) => left.id === defaultAppearancePackId ? -1 :
    right.id === defaultAppearancePackId ? 1 : left.id.localeCompare(right.id));
if (new Set(CHARACTER_APPEARANCE_PACKS.map(pack => pack.id)).size !== CHARACTER_APPEARANCE_PACKS.length) {
  throw new RangeError("Character appearance pack IDs must be unique.");
}
/** Keep the original saved-person order stable, then append new authored packs by ID. */
export const COWORKER_APPEARANCE_PACK = CHARACTER_APPEARANCE_PACKS.find(pack => pack.id === defaultAppearancePackId);
if (!COWORKER_APPEARANCE_PACK) throw new RangeError(`Missing required appearance pack ${defaultAppearancePackId}.`);
export const COWORKER_APPEARANCES: readonly CharacterAppearanceDefinition[] = CHARACTER_APPEARANCE_PACKS
  .flatMap(pack => pack.appearances);

export function characterAppearanceFor(index: number): CharacterAppearanceDefinition {
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0;
  const normalizedIndex = ((safeIndex % COWORKER_APPEARANCES.length) + COWORKER_APPEARANCES.length) % COWORKER_APPEARANCES.length;
  return COWORKER_APPEARANCES[normalizedIndex];
}

export function characterAppearanceById(id: string): CharacterAppearanceDefinition {
  const appearance = COWORKER_APPEARANCES.find((candidate) => candidate.id === id);
  if (!appearance) throw new RangeError(`Unknown character appearance: ${id}`);
  return appearance;
}

export function characterAppearanceIndexById(id: string): number {
  const index = COWORKER_APPEARANCES.findIndex((candidate) => candidate.id === id);
  if (index < 0) throw new RangeError(`Unknown character appearance: ${id}`);
  return index;
}

export function hasCharacterAppearance(id: string): boolean {
  return COWORKER_APPEARANCES.some((candidate) => candidate.id === id);
}

export function validateCharacterAppearances(appearances: readonly CharacterAppearanceDefinition[]): void {
  if (!Array.isArray(appearances) || appearances.length === 0) {
    throw new RangeError("At least one character appearance is required.");
  }
  const ids = new Set<string>();
  for (const candidate of appearances as readonly unknown[]) {
    const appearance = candidate && typeof candidate === "object" ? candidate as Partial<CharacterAppearanceDefinition> : {};
    const id = typeof appearance.id === "string" ? appearance.id : "";
    const palette = appearance.palette && typeof appearance.palette === "object" ? appearance.palette as Partial<CharacterPalette> : {};
    const paletteKeys: (keyof CharacterPalette)[] = ["coat", "shade", "deep", "hair", "hairLight", "skin", "skinLight", "accent"];
    if (!id.trim() || ids.has(id) || appearance.version !== 1 ||
        !["short", "long", "curly", "headband"].includes(appearance.silhouette ?? "") ||
        paletteKeys.some((key) => typeof palette[key] !== "string" || !/^#[\da-f]{6}$/i.test(palette[key]!))) {
      throw new RangeError(`Character appearance ${id || "(unnamed)"} has an invalid id, version, silhouette, or palette.`);
    }
    ids.add(id);
  }
}

export function loadCharacterAppearancePack(content: unknown): CharacterAppearancePack {
  const pack = content && typeof content === "object" && !Array.isArray(content)
    ? content as Partial<CharacterAppearancePack> : {};
  if (pack.version !== 1 || typeof pack.id !== "string" || !/^happymachines\.[a-z0-9.-]+$/.test(pack.id) ||
      !Array.isArray(pack.appearances)) {
    throw new RangeError("Character appearance pack must have a namespaced ID, version 1, and an appearances list.");
  }
  validateCharacterAppearances(pack.appearances);
  if (pack.appearances.some(appearance => !appearance.id.startsWith("happymachines."))) {
    throw new RangeError(`Character appearance pack ${pack.id} contains an appearance without a namespaced ID.`);
  }
  return pack as CharacterAppearancePack;
}
