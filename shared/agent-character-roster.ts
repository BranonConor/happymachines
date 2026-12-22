import { CHARACTER_DEFINITIONS, DEFAULT_CHARACTER_DEFINITION_ID } from "../agent-inc/game/character-definition-catalog.js";

export const SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS = [
  "happymachines.studio-copper",
  "happymachines.studio-mint",
  "happymachines.studio-lilac",
  "happymachines.studio-rose",
  "happymachines.studio-gold",
  "happymachines.studio-blue",
  "happymachines.studio-aqua",
  "happymachines.studio-plum",
  "happymachines.studio-blush",
  "happymachines.studio-indigo",
  "happymachines.studio-cedar",
  "happymachines.studio-saffron",
  "happymachines.studio-seafoam",
  "happymachines.studio-violet",
  "happymachines.studio-terracotta",
  "happymachines.studio-olive",
] as const;

const selectableIds = new Set<string>(SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS);
const definitionsById = new Map(CHARACTER_DEFINITIONS.map(definition => [definition.id, definition]));

export const SELECTABLE_AGENT_CHARACTER_DEFINITIONS = SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS.map(id => {
  const definition = definitionsById.get(id);
  if (!definition || id === DEFAULT_CHARACTER_DEFINITION_ID) {
    throw new RangeError(`Selectable agent character ${id} is not a registered authored identity.`);
  }
  return definition;
});

if (SELECTABLE_AGENT_CHARACTER_DEFINITIONS.length !== 16 ||
    SELECTABLE_AGENT_CHARACTER_DEFINITIONS.filter(definition => definition.staticFallback).length !== 13) {
  throw new RangeError("The selectable agent character roster must contain three animated and thirteen standing-only identities.");
}

export function effectiveAgentCharacterDefinitionId(persona: {
  appearanceId?: string;
  characterDefinitionId?: string;
}): string {
  const configured = persona.characterDefinitionId ?? DEFAULT_CHARACTER_DEFINITION_ID;
  return configured === DEFAULT_CHARACTER_DEFINITION_ID && persona.appearanceId === "happymachines.coworker.copper"
    ? "happymachines.studio-copper" : configured;
}

export function isSelectableAgentCharacterDefinition(id: string): boolean {
  return selectableIds.has(id);
}

export function reservedAgentCharacterDefinitionIds(
  personas: readonly { appearanceId?: string; characterDefinitionId?: string }[],
): Set<string> {
  return new Set(personas.map(effectiveAgentCharacterDefinitionId)
    .filter(isSelectableAgentCharacterDefinition));
}

export function chooseAvailableAgentCharacterDefinitionId(
  personas: readonly { appearanceId?: string; characterDefinitionId?: string }[],
  random: () => number = Math.random,
): string {
  const reserved = reservedAgentCharacterDefinitionIds(personas);
  const available = SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS.filter(id => !reserved.has(id));
  if (!available.length) {
    throw new Error("No authored character identities remain. To release one, change an existing agent to the Coworker style with a non-Copper appearance before creating another agent.");
  }
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new RangeError("Character identity selection requires a random value from 0 up to, but not including, 1.");
  }
  return available[Math.floor(value * available.length)]!;
}
