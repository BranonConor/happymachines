import assert from "node:assert/strict";
import { test } from "node:test";
import { newResumeLedger, recordRoleChanges, resumeLevel, validateResumeLedger } from "../shared/agent-resume.js";

test("resume levels use recorded work and cap at 99", () => {
  const resume = { personaId: "a", creationOrdinal: 1, roleChanges: [], completions: Array.from({ length: 10 }, (_, index) =>
    ({ taskId: `t${index}`, workId: `w${index}`, at: 1, role: null })) };
  assert.equal(resumeLevel(resume), 1);
  assert.equal(resumeLevel({ ...resume, completions: Array.from({ length: 1000 }, (_, index) =>
    ({ taskId: `t${index}`, workId: `w${index}`, at: 1, role: "Manager" as const })) }), 99);
});

test("resume history only records changes for members active on both sides", () => {
  const ledger = newResumeLedger(["a", "b"], false);
  recordRoleChanges(ledger, new Map([["a", undefined], ["b", undefined]]),
    new Map([["a", "Manager"]]), Date.now());
  assert.deepEqual(ledger.agents[0].roleChanges.map(({ from, to }) => [from, to]), [[null, "Manager"]]);
  assert.deepEqual(ledger.agents[1].roleChanges, []);
  validateResumeLedger(ledger, ["a", "b"]);
  ledger.agents[0].completions.push({ taskId: "task", workId: "work", at: Date.now(), role: null });
  ledger.agents[1].completions.push({ taskId: "task2", workId: "work", at: Date.now(), role: null });
  assert.throws(() => validateResumeLedger(ledger, ["a", "b"]), /work history/);
});
