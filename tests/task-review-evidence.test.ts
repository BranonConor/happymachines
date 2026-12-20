import assert from "node:assert/strict";
import { test } from "node:test";
import { taskReviewVerificationEvidence, taskVerificationSequence } from "../server/task-review-evidence.js";

test("review context distinguishes current, stale, unknown, and agent-reported checks", () => {
  const evidence = taskReviewVerificationEvidence({ verifications: [
    { id: "old", sequence: 1, occurredAt: 1, result: "failed", summary: "Old failure", source: "harness", codeFingerprint: "0".repeat(64) },
    { id: "current", sequence: 2, occurredAt: 2, result: "passed", summary: "Checks passed", source: "harness", codeFingerprint: "a".repeat(64),
      output: "ok", checkProfile: { id: "ci", version: 2, label: "CI", fingerprint: "b".repeat(64) } },
    { id: "stale", sequence: 3, occurredAt: 3, result: "passed", summary: "Earlier code", source: "harness", codeFingerprint: "c".repeat(64) },
    { id: "unknown", sequence: 4, occurredAt: 4, result: "running", summary: "Check started", source: "harness" },
    { id: "reported", sequence: 5, occurredAt: 5, result: "passed", summary: "Agent says tests passed", source: "agent",
      output: "untrusted output" },
  ] }, "a".repeat(64));

  assert.deepEqual(evidence.map(item => item.freshness), [
    "current", "stale", "unknown", "reported, not independently verified",
  ]);
  assert.equal(evidence.length, 4, "only the latest four checks should enter a review prompt");
  assert.equal(evidence[0]?.checkProfile?.label, "CI");
  assert.equal(evidence[0]?.output, "ok");
  assert.equal("output" in evidence[3]!, false, "agent output must not be presented as harness evidence");
});

test("review context bounds harness command output", () => {
  const evidence = taskReviewVerificationEvidence({ verifications: [
    { id: "large", sequence: 1, occurredAt: 1, result: "failed", summary: "Check failed", source: "harness", output: "x".repeat(3_000) },
  ] }, "a".repeat(64));
  assert.equal(evidence[0]?.output?.length, 1_800);
});

test("verification sequence advances as new check evidence arrives", () => {
  assert.equal(taskVerificationSequence({ verifications: [] }), 0);
  assert.equal(taskVerificationSequence({ verifications: [
    { id: "check-1", sequence: 6, occurredAt: 1, result: "running", summary: "Started" },
    { id: "check-2", sequence: 9, occurredAt: 2, result: "passed", summary: "Finished" },
  ] }), 9);
});
