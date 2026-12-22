import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chooseAvailableAgentCharacterDefinitionId,
  effectiveAgentCharacterDefinitionId,
  reservedAgentCharacterDefinitionIds,
  SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS,
  SELECTABLE_AGENT_CHARACTER_DEFINITIONS,
} from "../shared/agent-character-roster.js";
import { COWORKER_APPEARANCES } from "../agent-inc/game/character-appearance-content.js";

test("the selectable roster is exactly the approved authored set with its animation distinction", () => {
  assert.deepEqual(SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS, [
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
  ]);
  assert.equal(SELECTABLE_AGENT_CHARACTER_DEFINITIONS.filter(definition => !definition.staticFallback).length, 3);
  assert.deepEqual(SELECTABLE_AGENT_CHARACTER_DEFINITIONS.filter(definition => !definition.staticFallback)
    .map(definition => definition.id), SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS.slice(0, 3));
  assert.equal(SELECTABLE_AGENT_CHARACTER_DEFINITIONS.filter(definition => definition.staticFallback).length, 13);
});

test("random selection samples only unreserved authored identities and reports exhaustion", () => {
  const first = chooseAvailableAgentCharacterDefinitionId([], () => 0);
  const middle = chooseAvailableAgentCharacterDefinitionId([], () => 0.5);
  assert.equal(first, SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS[0]);
  assert.equal(middle, SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS[8]);
  assert.notEqual(first, middle);

  const personas: { characterDefinitionId?: string }[] = [];
  for (let index = 0; index < SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS.length; index++) {
    const identity = chooseAvailableAgentCharacterDefinitionId(personas, () => 0);
    personas.push({ characterDefinitionId: identity });
  }
  assert.deepEqual(personas.map(persona => persona.characterDefinitionId), SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS);
  assert.throws(() => chooseAvailableAgentCharacterDefinitionId(personas, () => 0), /No authored character identities remain/);
  assert.throws(() => chooseAvailableAgentCharacterDefinitionId([], () => 1), /random value/);
});

test("legacy Copper appearance mapping reserves the authored Copper identity without changing saved IDs", () => {
  const legacyPersona = {
    appearanceId: "happymachines.coworker.copper",
    characterDefinitionId: "happymachines.coworker",
  };
  assert.equal(effectiveAgentCharacterDefinitionId(legacyPersona), SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS[0]);
  assert.deepEqual([...reservedAgentCharacterDefinitionIds([legacyPersona])], [SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS[0]]);
  assert.equal(chooseAvailableAgentCharacterDefinitionId([legacyPersona], () => 0),
    SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS[1]);
  assert.equal(legacyPersona.characterDefinitionId, "happymachines.coworker");
  assert.equal(legacyPersona.appearanceId, "happymachines.coworker.copper");
  for (const appearance of COWORKER_APPEARANCES) {
    const effective = effectiveAgentCharacterDefinitionId({ appearanceId: appearance.id });
    assert.equal(effective, appearance.id === legacyPersona.appearanceId
      ? SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS[0] : "happymachines.coworker");
  }
});
