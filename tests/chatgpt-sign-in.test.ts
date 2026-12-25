import assert from "node:assert/strict";
import { test } from "node:test";
import { ChatGPTSignInSession, type SignInView } from "../agent-inc-live/src/chatgpt-sign-in.js";

function popup() {
  return { closed: false, location: { href: "" } as Location, close() { this.closed = true; } };
}
const json = (value: object) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });

test("timeout cancels the attempt, surfaces uncertain failures, and permits retry after confirmation", async t => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 0 });
  const views: SignInView[] = [];
  let cancels = 0;
  let starts = 0;
  const request: typeof fetch = async input => {
    if (input === "/api/connections/chatgpt/start") {
      starts++;
      return json({ attemptId: `attempt-${starts}`, authorizeUrl: "https://example.test/authorize" });
    }
    cancels++;
    if (cancels === 1) throw new Error("offline");
    return json({ status: "cancelled" });
  };
  const session = new ChatGPTSignInSession("browser", request, view => views.push(view), async () => {});
  const first = popup();
  await session.start(first);
  assert.equal(first.location.href, "https://example.test/authorize");
  t.mock.timers.tick(120_000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(first.closed, true);
  assert.match(views.at(-1)!.message, /Could not confirm cancellation/);
  assert.equal(views.at(-1)!.busy, true);
  await assert.rejects(session.start(popup()), /Finish cancelling/);
  await session.cancel();
  assert.match(views.at(-1)!.message, /cancelled/);
  assert.equal(views.at(-1)!.busy, false);
  const second = popup();
  await session.start(second);
  await session.cancel();
  assert.equal(cancels, 3);
  session.dispose();
});

test("unmount during startup cancels once the server returns its attempt handle", async () => {
  let release!: (response: Response) => void;
  const started = new Promise<Response>(resolve => { release = resolve; });
  const calls: string[] = [];
  const request: typeof fetch = async input => {
    calls.push(String(input));
    return input === "/api/connections/chatgpt/start" ? started : json({ status: "cancelled" });
  };
  const views: SignInView[] = [];
  const session = new ChatGPTSignInSession("browser", request, view => views.push(view), async () => {});
  const window = popup();
  const pending = session.start(window);
  session.dispose();
  const before = views.length;
  release(json({ attemptId: "attempt", authorizeUrl: "https://example.test/authorize" }));
  await pending;
  assert.equal(window.closed, true);
  assert.equal(window.location.href, "");
  assert.equal(views.length, before);
  assert.deepEqual(calls, ["/api/connections/chatgpt/start", "/api/connections/chatgpt/cancel"]);
});

test("popup closure reports an already completed sign-in and refreshes accounts", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const views: SignInView[] = [];
  let refreshed = 0;
  const request: typeof fetch = async input => input === "/api/connections/chatgpt/start"
    ? json({ attemptId: "attempt", authorizeUrl: "https://example.test/authorize" })
    : json({ status: "completed" });
  const session = new ChatGPTSignInSession("browser", request, view => views.push(view), async () => { refreshed++; });
  const window = popup();
  await session.start(window);
  window.close();
  t.mock.timers.tick(1000);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(views.at(-1)!.message, /already completed/);
  assert.equal(refreshed, 1);
  assert.equal(views.at(-1)!.busy, false);
  session.dispose();
});

test("only a clean popup completion reports its verified account for automatic entry", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let outcome: { status: string; connectionId: string; error?: string } = { status: "completed", connectionId: "verified" };
  const completed: string[] = [];
  const request: typeof fetch = async input => input === "/api/connections/chatgpt/start"
    ? json({ attemptId: "attempt", authorizeUrl: "https://example.test/authorize" }) : json(outcome);
  const session = new ChatGPTSignInSession("browser", request, () => {}, async () => {}, Date.now, 120_000,
    { save() {}, clear() {} }, id => completed.push(id));
  const first = popup();
  await session.start(first);
  first.close();
  t.mock.timers.tick(1000);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(completed, ["verified"]);
  await session.recover("attempt");
  await session.start(popup());
  await session.cancel();
  outcome = { status: "completed", connectionId: "verified", error: "Durability unconfirmed" };
  const last = popup();
  await session.start(last);
  last.close();
  t.mock.timers.tick(1000);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(completed, ["verified"]);
  session.dispose();
});

test("a remount reconciles a saved attempt before another sign-in", async () => {
  let saved: string | null = null;
  const storage = { save(id: string) { saved = id; }, clear() { saved = null; } };
  let fail = true;
  const request: typeof fetch = async input => {
    if (input === "/api/connections/chatgpt/start") return json({ attemptId: "attempt", authorizeUrl: "https://example.test/authorize" });
    if (fail) throw new Error("offline");
    return json({ status: "cancelled" });
  };
  const views: SignInView[] = [];
  const old = new ChatGPTSignInSession("browser", request, () => {}, async () => {}, Date.now, 120_000, storage);
  await old.start(popup());
  await old.cancel();
  assert.equal(saved, "attempt");
  const next = new ChatGPTSignInSession("browser", request, view => views.push(view), async () => {}, Date.now, 120_000, storage);
  await next.recover(saved!);
  assert.match(views.at(-1)!.message, /Could not confirm cancellation/);
  await assert.rejects(next.start(popup()), /Finish cancelling/);
  fail = false;
  await next.cancel();
  assert.equal(saved, null);
  assert.equal(views.at(-1)!.busy, false);
  old.dispose();
  next.dispose();
});

test("polling a verified completion enters without waiting for the provider window to close", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const views: SignInView[] = [];
  const completed: string[] = [];
  let checks = 0;
  const request: typeof fetch = async input => {
    if (input === "/api/connections/chatgpt/start") return json({ attemptId: "attempt", authorizeUrl: "https://example.test/authorize" });
    if (input === "/api/connections/chatgpt/poll" && checks++ === 0) return json({ status: "exchanging" });
    return json({ status: "completed", connectionId: "verified" });
  };
  const session = new ChatGPTSignInSession("browser", request, view => views.push(view), async () => {}, Date.now, 120_000,
    { save() {}, clear() {} }, id => completed.push(id));
  const window = popup();
  await session.start(window);
  t.mock.timers.tick(1000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(window.closed, false);
  assert.deepEqual(completed, []);
  t.mock.timers.tick(1000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(window.closed, true);
  assert.deepEqual(completed, ["verified"]);
  assert.equal(views.at(-1)?.busy, false);
  session.dispose();
});

test("late polling cannot auto-enter after the user cancels", async t => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let release!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { release = resolve; });
  const completed: string[] = [];
  const request: typeof fetch = async input => input === "/api/connections/chatgpt/start"
    ? json({ attemptId: "attempt", authorizeUrl: "https://example.test/authorize" })
    : input === "/api/connections/chatgpt/poll" ? pending : json({ status: "cancelled" });
  const session = new ChatGPTSignInSession("browser", request, () => {}, async () => {}, Date.now, 120_000,
    { save() {}, clear() {} }, id => completed.push(id));
  await session.start(popup());
  t.mock.timers.tick(1000);
  await session.cancel();
  release(json({ status: "completed", connectionId: "verified" }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(completed, []);
  session.dispose();
});

test("unknown server outcome requires explicit acknowledgment and account refresh before local recovery", async () => {
  let saved: string | null = "attempt";
  let refreshes = 0;
  const views: SignInView[] = [];
  const storage = { save(id: string) { saved = id; }, clear() { saved = null; } };
  const request: typeof fetch = async input => input === "/api/connections/chatgpt/cancel"
    ? json({ status: "unknown" }) : json({ attemptId: "new", authorizeUrl: "https://example.test/authorize" });
  const session = new ChatGPTSignInSession("browser", request, view => views.push(view), async () => { refreshes++; }, Date.now, 120_000, storage);
  await session.recover("attempt");
  assert.equal(views.at(-1)!.canAcknowledgeUnknown, true);
  assert.match(views.at(-1)!.message, /outcome.*unknown/i);
  assert.equal(saved, "attempt");
  assert.equal(refreshes, 1);
  await assert.rejects(session.start(popup()), /Finish/);
  await session.acknowledgeUnknown();
  assert.equal(refreshes, 1);
  assert.equal(saved, null);
  assert.equal(views.at(-1)!.busy, false);
  assert.match(views.at(-1)!.message, /outcome.*unknown/i);
  await session.start(popup());
  assert.equal(saved, "new");
  session.dispose();
});

test("unknown recovery cannot be acknowledged until the account list refreshes", async () => {
  let saved: string | null = "attempt";
  let available = false;
  const views: SignInView[] = [];
  const session = new ChatGPTSignInSession("browser", async () => json({ status: "unknown" }),
    view => views.push(view), async () => { if (!available) throw new Error("account list offline"); }, Date.now, 120_000,
    { save(id) { saved = id; }, clear() { saved = null; } });
  await session.recover("attempt");
  assert.match(views.at(-1)!.message, /account list offline/);
  assert.equal(views.at(-1)!.canAcknowledgeUnknown, undefined);
  session.acknowledgeUnknown();
  assert.equal(saved, "attempt");
  available = true;
  await session.cancel();
  assert.equal(views.at(-1)!.canAcknowledgeUnknown, true);
  session.acknowledgeUnknown();
  assert.equal(saved, null);
  session.dispose();
});
