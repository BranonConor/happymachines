import assert from "node:assert/strict";
import { test } from "node:test";
import { officeSceneActivity, OFFICE_BEHAVIOR_FALLBACK, OFFICE_BEHAVIOR_RULES,
  resolveOfficeBehavior } from "../agent-inc-live/src/office-behavior.js";
import type { WorldActivityIntent } from "../agent-inc-live/src/world-activity-contract.js";

const waiting: WorldActivityIntent = {
  presence: "waiting",
  workstationNotice: null,
  recoveryCue: null,
};

test("behavior rules have unique stable IDs and deterministic priorities", () => {
  const ids = OFFICE_BEHAVIOR_RULES.map(rule => rule.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(OFFICE_BEHAVIOR_RULES.every(rule => rule.id.length > 0 && Number.isInteger(rule.priority)));
  assert.equal(OFFICE_BEHAVIOR_FALLBACK.id, "fallback.unknown");
});

test("attention rules outrank activity and one-shot outcomes", () => {
  const reviewAndCelebration: WorldActivityIntent = {
    presence: "waiting",
    workstationNotice: "review",
    recoveryCue: null,
    characterCue: "celebrating",
  };
  const resolved = resolveOfficeBehavior(reviewAndCelebration, undefined, 1_000);
  assert.equal(resolved.ruleId, "attention.review");
  assert.equal(resolved.action, "review");
  assert.equal(resolved.overlay, "approval");
  assert.equal(resolved.triggerOneShot, false);

  const offlineAndFailure: WorldActivityIntent = {
    presence: "away",
    workstationNotice: "blocked",
    recoveryCue: "disconnected",
  };
  assert.equal(resolveOfficeBehavior(offlineAndFailure, undefined, 1_000).ruleId, "presence.offline");
});

test("completion one-shot fires once, remains active for its fixture window, and respects cooldown", () => {
  const complete: WorldActivityIntent = {
    presence: "waiting",
    workstationNotice: "complete",
    recoveryCue: null,
    characterCue: "celebrating",
    refreshAt: 3_000,
  };
  const first = resolveOfficeBehavior(complete, undefined, 1_000);
  assert.equal(first.triggerOneShot, true);
  assert.equal(first.oneShotActive, true);

  const nextFrame = resolveOfficeBehavior(complete, first.memory, 1_500);
  assert.equal(nextFrame.triggerOneShot, false);
  assert.equal(nextFrame.oneShotActive, true);

  const afterCue = resolveOfficeBehavior(complete, nextFrame.memory, 3_000);
  assert.equal(afterCue.oneShotActive, false);

  const idle = resolveOfficeBehavior(waiting, afterCue.memory, 3_100);
  const quickRepeat = resolveOfficeBehavior(complete, idle.memory, 3_500);
  assert.equal(quickRepeat.triggerOneShot, false);
  assert.equal(quickRepeat.oneShotActive, false);

  const idleAfterCooldown = resolveOfficeBehavior(waiting, quickRepeat.memory, 7_000);
  const afterCooldown = resolveOfficeBehavior(complete, idleAfterCooldown.memory, 7_001);
  assert.equal(afterCooldown.triggerOneShot, true);
});

test("unknown runtime states resolve to the explicit visible fallback", () => {
  const futureIntent: WorldActivityIntent = { ...waiting };
  Object.defineProperty(futureIntent, "presence", { value: "teleporting" });
  const resolved = resolveOfficeBehavior(futureIntent, undefined, 1_000);
  assert.equal(resolved.ruleId, "fallback.unknown");
  assert.equal(resolved.action, "wait");
  assert.equal(resolved.fallbackUsed, true);
  assert.deepEqual(resolved.matchedRuleIds, []);
});

test("scene activity follows the resolved action while semantic labels stay immediate", () => {
  const research: WorldActivityIntent = {
    presence: "working",
    workstationNotice: "research",
    recoveryCue: null,
  };
  const researchBehavior = resolveOfficeBehavior(research, undefined, 1_000);
  assert.equal(officeSceneActivity(research, researchBehavior), "working");
  assert.equal(research.workstationNotice, "research");

  const review: WorldActivityIntent = {
    presence: "waiting",
    workstationNotice: "review",
    recoveryCue: null,
  };
  const reviewBehavior = resolveOfficeBehavior(review, undefined, 1_000);
  assert.equal(officeSceneActivity(review, reviewBehavior), undefined);
  assert.equal(review.workstationNotice, "review");

  const celebration: WorldActivityIntent = {
    presence: "waiting",
    workstationNotice: "complete",
    recoveryCue: null,
    characterCue: "celebrating",
    refreshAt: 2_000,
  };
  const celebrationBehavior = resolveOfficeBehavior(celebration, undefined, 1_000);
  assert.equal(officeSceneActivity(celebration, celebrationBehavior), "celebrating");
  assert.equal(officeSceneActivity(celebration, celebrationBehavior, true), undefined);
});

test("resolver rejects invalid clock values instead of hiding timing errors", () => {
  assert.throws(() => resolveOfficeBehavior(waiting, undefined, Number.NaN), /finite clock/);
});
