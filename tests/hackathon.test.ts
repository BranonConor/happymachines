import assert from "node:assert/strict";
import { test } from "node:test";
import { newObjective, validObjective } from "../shared/hackathon.js";

test("objective explicit limits are validated, bounded, and never silently defaulted", () => {
  for (const prompt of [
    "/goal [turns=0 minutes=30] Work", "/goal [turns=1001 minutes=30] Work",
    "/goal [turns=10 minutes=0] Work", "/goal [turns=10 minutes=1441] Work",
    "/goal [turns=-1 minutes=30] Work", "/goal [turns=1.5 minutes=30] Work",
    "/goal [turns=ten minutes=30] Work", "/goal [minutes=30] Work",
    "/goal [turns=10 minutes=30]", "/goal [turns=999999999999999999999 minutes=30] Work",
  ]) assert.throws(() => newObjective(prompt, Date.now()), /limits|Use \/goal/);
  assert.equal(newObjective("/goal [turns=1 minutes=1] Work", Date.now()).maxTurns, 1);
  assert.equal(newObjective("/goal [turns=1000 minutes=1440] Work", Date.now()).maxDurationMs, 86_400_000);
  assert.equal(validObjective(newObjective("/goal Work", Date.now())), true);
});

test("objective saved budgets and completion evidence fail validation when damaged", () => {
  const objective = newObjective("/goal Work", Date.now());
  for (const damaged of [
    { ...objective, maxTurns: Infinity }, { ...objective, turnsUsed: -1 },
    { ...objective, elapsedMs: -1 }, { ...objective, elapsedMs: objective.maxDurationMs + 1 },
    { ...objective, noProgress: 3 }, { ...objective, accountedAt: NaN },
    { ...objective, progressFingerprints: ["f".repeat(64)] },
    { ...objective, status: "completed" as const },
  ]) assert.equal(validObjective(damaged), false);
});
