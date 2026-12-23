import assert from "node:assert/strict";
import { test } from "node:test";
import { CredentialOutputRedactor, INCOMPLETE_CREDENTIAL, OUTPUT_REDACTION_UNAVAILABLE } from "../server/output-redaction.js";
import { providerCredentialLiterals, safeProviderError } from "../server/providers.js";

test("exact literals are longest-first, marker-safe, case-sensitive and private", () => {
  const redactor = new CredentialOutputRedactor();
  redactor.register(["", undefined, "token", "token-long", "redacted", "x.y[$]"]);
  assert.equal(redactor.redact("token-long token token TOKEN x.y[$] redacted"),
    "[redacted] [redacted] [redacted] TOKEN [redacted] [redacted]");
  assert.equal(redactor.redact("ordinary safe answer"), "ordinary safe answer");
  assert.equal(JSON.stringify(redactor), "{}");
  assert.deepEqual(Object.keys(redactor), []);
  redactor.register(["new-token"]);
  assert.equal(redactor.redact("token-long/new-token"), "[redacted]/[redacted]");
});

test("delta-only completion masks stored and configured-env prefixes without cutting matched tokens", () => {
  const redactor = new CredentialOutputRedactor();
  const env = { CUSTOM_MODEL: "environment-canary", HARMLESS: "not-a-secret", ACCESS_TOKEN: "env-access" };
  const extras = providerCredentialLiterals(env, ["CUSTOM_MODEL"]);
  redactor.register(["stored-canary", "aaa", "aaa-long", "abc", "bcdef"]);
  for (const secret of ["stored-canary", ...extras]) {
    for (let split = 1; split < secret.length; split++) {
      assert.equal(redactor.finish(`answer: ${secret.slice(0, split)}`, extras),
        `answer: ${INCOMPLETE_CREDENTIAL}`);
    }
    assert.equal(redactor.finish(`answer: ${secret}`, extras), "answer: [redacted]");
  }
  assert.equal(redactor.finish("abcde"), INCOMPLETE_CREDENTIAL);
  assert.equal(redactor.finish("aaa"), "[redacted]");
  assert.equal(redactor.finish("aaa-long"), "[redacted]");
  assert.equal(redactor.finish("complete safe answer."), "complete safe answer.");
  const overlap = new CredentialOutputRedactor();
  overlap.register(["abcdef", "bc"]);
  assert.equal(overlap.finish("abc"), INCOMPLETE_CREDENTIAL);
  assert.equal(redactor.redact("not-a-secret"), "not-a-secret");
  assert.equal(safeProviderError(new Error("environment-canary/env-access"), env, ["CUSTOM_MODEL"]),
    "[redacted]/[redacted]");
});

test("registry limits accept exact boundaries and fail closed without evicting or exposing candidates", () => {
  const count = new CredentialOutputRedactor();
  count.register(Array.from({ length: 4096 }, (_, index) => `canary-${index}`));
  assert.equal(count.redact("canary-4095"), "[redacted]");
  count.register(["canary-0", "canary-4095"]);
  assert.throws(() => count.register(["overflow-canary"]), { message: OUTPUT_REDACTION_UNAVAILABLE });
  assert.equal(count.unavailable, true);
  assert.equal(count.redact("overflow-canary"), OUTPUT_REDACTION_UNAVAILABLE);
  assert.equal(count.finish("prefix"), OUTPUT_REDACTION_UNAVAILABLE);
  assert.throws(() => count.register([]), { message: OUTPUT_REDACTION_UNAVAILABLE });

  const length = new CredentialOutputRedactor();
  const max = "x".repeat(64 * 1024);
  length.register([max]);
  assert.equal(length.redact(max), "[redacted]");
  assert.throws(() => length.register([max + "y"]), { message: OUTPUT_REDACTION_UNAVAILABLE });

  const total = new CredentialOutputRedactor();
  total.register(Array.from({ length: 64 }, (_, index) =>
    String(index).padStart(3, "0") + "z".repeat(64 * 1024 - 3)));
  assert.equal(total.unavailable, false);
  assert.throws(() => total.register(["one-more"]), { message: OUTPUT_REDACTION_UNAVAILABLE });
  assert.equal(total.redact("one-more"), OUTPUT_REDACTION_UNAVAILABLE);
});

test("typical registry protects an 8 Ki-character answer without changing safe text", t => {
  const redactor = new CredentialOutputRedactor();
  const literals = Array.from({ length: 12 }, (_, index) => `synthetic-account-${index}-credential-value`);
  redactor.register(literals);
  const answer = ("Routine safe progress. " + literals.join("; ") + ". ").repeat(20).slice(0, 8192);
  const durations: number[] = [];
  for (let sample = 0; sample < 50; sample++) {
    const started = performance.now();
    const safe = redactor.finish(answer);
    durations.push(performance.now() - started);
    for (const literal of literals) assert.ok(!safe.includes(literal));
    assert.ok(safe.startsWith("Routine safe progress. [redacted]"));
  }
  assert.equal(redactor.finish("A complete safe answer."), "A complete safe answer.");
  durations.sort((a, b) => a - b);
  t.diagnostic(`Synthetic 12-literal / 8 Ki-character idle finish: median ${durations[25]!.toFixed(3)} ms, p95 ${durations[47]!.toFixed(3)} ms (50 samples; not a latency guarantee).`);
});

test("near-capacity scans fail closed before monopolizing the event loop", async t => {
  const redactor = new CredentialOutputRedactor();
  const long = Array.from({ length: 64 }, (_, index) =>
    `large-${String(index).padStart(3, "0")}-` + "z".repeat(63 * 1024 - 10));
  const short = Array.from({ length: 4032 }, (_, index) => `small-${String(index).padStart(4, "0")}`);
  redactor.register([...long, ...short]);
  const cycle = short.map(value => `safe ${value}; `).join("");
  const answer = cycle.repeat(Math.ceil(1024 * 1024 / cycle.length)).slice(0, 1024 * 1024 - 6) + "small-";
  const started = performance.now();
  const responsive = new Promise<number>(resolve => setImmediate(() => resolve(performance.now() - started)));
  assert.equal(redactor.finish(answer), OUTPUT_REDACTION_UNAVAILABLE);
  const elapsed = await responsive;
  t.diagnostic(`Near-capacity scan: event-loop callback after ${elapsed.toFixed(1)} ms.`);
  assert.ok(elapsed < 500, "work ceiling must release the shared loop, not run the old multi-second scan");
  assert.equal(redactor.unavailable, true);
});

test("repetitive overlapping literals and arbitrary display lengths exhaust work safely", async t => {
  for (const finish of [false, true]) {
    const redactor = new CredentialOutputRedactor();
    redactor.register(Array.from({ length: 4096 }, (_, index) =>
      "a".repeat(index % 1000 + 1) + String(index)));
    const started = performance.now();
    const responsive = new Promise<number>(resolve => setImmediate(() => resolve(performance.now() - started)));
    const answer = "a".repeat(128 * 1024);
    assert.equal(finish ? redactor.finish(answer) : redactor.redact(answer), OUTPUT_REDACTION_UNAVAILABLE);
    const elapsed = await responsive;
    t.diagnostic(`Repetitive overlap ${finish ? "finish" : "redact"}: event-loop callback after ${elapsed.toFixed(1)} ms.`);
    assert.ok(elapsed < 500);
  }
  const large = new CredentialOutputRedactor();
  large.register(["synthetic"]);
  assert.equal(large.redact("x".repeat(8 * 1024 * 1024)), OUTPUT_REDACTION_UNAVAILABLE);
  assert.equal(large.finish("small safe retry"), OUTPUT_REDACTION_UNAVAILABLE);
  const registration = new CredentialOutputRedactor();
  assert.throws(() => registration.register(Array(100_000).fill("same")), { message: OUTPUT_REDACTION_UNAVAILABLE });
  const overlap = new CredentialOutputRedactor();
  overlap.register(["a", "aa", "aaa", "aaaa", "aaaaa"]);
  const started = performance.now();
  const responsive = new Promise<number>(resolve => setImmediate(() => resolve(performance.now() - started)));
  assert.equal(overlap.redact("a".repeat(128 * 1024)), OUTPUT_REDACTION_UNAVAILABLE);
  const elapsed = await responsive;
  t.diagnostic(`Repeated full-match/heap work: event-loop callback after ${elapsed.toFixed(1)} ms.`);
  assert.ok(elapsed < 500);
});

test("bounded matcher preserves earliest longest literal replacement across overlapping inputs", () => {
  let seed = 41;
  const next = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed; };
  for (let sample = 0; sample < 200; sample++) {
    const word = (length: number) => Array.from({ length }, () => "abc"[next() % 3]).join("");
    const literals = Array.from({ length: 8 }, () => word(next() % 8 + 1));
    const text = word(120);
    let expected = "";
    for (let index = 0; index < text.length;) {
      const literal = literals.filter(value => text.startsWith(value, index)).sort((a, b) => b.length - a.length)[0];
      expected += literal ? "[redacted]" : text[index];
      index += literal?.length ?? 1;
    }
    const redactor = new CredentialOutputRedactor();
    redactor.register(literals);
    assert.equal(redactor.redact(text), expected);
  }
});

test("registration admits the combined memory limits and bounds duplicate candidate work", async t => {
  const literals = Array.from({ length: 4096 }, (_, index) =>
    String(index).padStart(4, "0") + "z".repeat(1020));
  const redactor = new CredentialOutputRedactor();
  const started = performance.now();
  const responsive = new Promise<number>(resolve => setImmediate(() => resolve(performance.now() - started)));
  redactor.register(literals);
  assert.equal(redactor.redact(""), "");
  const elapsed = await responsive;
  assert.equal(redactor.unavailable, false);
  t.diagnostic(`Combined 4,096-literal / exact-4 Mi-character registration: event-loop callback after ${elapsed.toFixed(1)} ms.`);
  assert.ok(elapsed < 500);
  assert.throws(() => redactor.register(Array(100_000).fill("same")), { message: OUTPUT_REDACTION_UNAVAILABLE });
});
