import assert from "node:assert/strict";
import { test } from "node:test";
import { taskFileScopeIsUnbounded } from "../shared/task-file-scope.js";

test("active tool work keeps edit reservations broad until a newer diff capture", () => {
  const declaredPaths = new Set(["readme.md"]);
  const events = [
    { sequence: 1, type: "tool.started" },
    { sequence: 2, type: "tool.completed" },
  ];
  const files = [{ path: "README.md" }];
  const snapshot = { files, truncated: false, observedScopeActivitySequence: 1 };

  assert.equal(taskFileScopeIsUnbounded({ declaredPaths, snapshot, events,
    trace: [{ status: "running", toolName: "write_file" }] }), true,
  "a running tool may expand its edit scope after the previous snapshot");
  assert.equal(taskFileScopeIsUnbounded({ declaredPaths, snapshot, events, trace: [] }), true,
    "a completed tool still needs a fresh diff capture");
  assert.equal(taskFileScopeIsUnbounded({ declaredPaths,
    snapshot: { ...snapshot, observedScopeActivitySequence: 2 }, events, trace: [] }), false,
  "a fresh capture restores parallel scheduling when all observed changes stay in scope");
});

test("legacy snapshots fail closed after tool activity until refreshed", () => {
  assert.equal(taskFileScopeIsUnbounded({ declaredPaths: new Set(["readme.md"]),
    snapshot: { files: [{ path: "README.md" }], truncated: false },
    events: [{ sequence: 1, type: "tool.started" }], trace: [] }), true);
});
