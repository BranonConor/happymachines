import assert from "node:assert/strict";
import test from "node:test";
import { isSafeAutomaticDelegationRetry } from "../server/delegation-retry.js";

test("automatic delegated retry is limited to transient failures before tool use", () => {
  for (const error of ["EAI_AGAIN", "connect ECONNREFUSED", "HTTP 429 rate limit"]) {
    assert.equal(isSafeAutomaticDelegationRetry(error, 0), true, error);
  }
  for (const [error, traces] of [["EACCES: operation not permitted", 0], ["invalid API key", 0],
    ["ECONNRESET", 0], ["ETIMEDOUT", 0], ["HTTP 503", 0], ["ECONNREFUSED", 1],
    ["task failed", 0], [undefined, 0]] as const) {
    assert.equal(isSafeAutomaticDelegationRetry(error, traces), false, String(error));
  }
  assert.equal(isSafeAutomaticDelegationRetry("HTTP 429 rate limit", 0, true), false,
    "do not replay a task after any assistant output was already shown");
  assert.equal(isSafeAutomaticDelegationRetry("connect ECONNREFUSED", 0, false, ["tool.started"]), false,
    "do not replay when saved harness events show execution but the trace is missing");
  assert.equal(isSafeAutomaticDelegationRetry("connect ECONNREFUSED", 0, false, ["workspace.ready"]), true,
    "workspace readiness is only setup and does not indicate agent execution");
});
