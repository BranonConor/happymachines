import assert from "node:assert/strict";
import { test } from "node:test";
import { withDeadline } from "./fixtures/byom-canary-deadline.mjs";

test("canary deadlines return results and reject stalled operations", async () => {
  assert.equal(await withDeadline(Promise.resolve("ready"), "startup", 100), "ready");
  await assert.rejects(withDeadline(new Promise(() => {}), "MCP probe", 10), /MCP probe timed out/);
  await assert.rejects(withDeadline(Promise.resolve().then(() => { throw new Error("failed"); }), "startup", 100), /failed/);
  await assert.rejects(withDeadline(new Promise(() => {}), "startup", 100,
    Promise.reject(new Error("interrupted"))), /interrupted/);
});
