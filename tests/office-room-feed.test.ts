import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as yieldToEvents } from "node:timers/promises";
import { subscribeToOfficeRoom, type OfficeFeedStatus } from "../agent-inc-live/src/office-room-feed.js";
import { clearStreamedMessage, getStreamedMessage } from "../agent-inc-live/src/streamed-message-store.js";

test("a closed office feed refreshes its session once and resumes streaming", async (t) => {
  const streams: TestStream[] = [];
  class TestStream extends EventTarget {
    static CLOSED = 2;
    readyState = 1;
    onmessage: ((event: MessageEvent<string>) => void) | null = null;
    constructor(readonly url: string) {
      super();
      streams.push(this);
    }
    close() { this.readyState = TestStream.CLOSED; }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, "EventSource");
  Object.defineProperty(globalThis, "EventSource", { value: TestStream, configurable: true, writable: true });
  t.after(() => {
    clearStreamedMessage("worker-session", "reply");
    if (original) Object.defineProperty(globalThis, "EventSource", original);
    else Reflect.deleteProperty(globalThis, "EventSource");
  });

  t.mock.timers.enable({ apis: ["setTimeout"] });
  let handshakes = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === "/") {
      handshakes++;
      return new Response("");
    }
    assert.equal(url, "/api/state");
    return Response.json({ workspace: "fixture", revision: handshakes });
  });
  const revisions: number[] = [];
  const statuses: string[] = [];
  const unsubscribe = subscribeToOfficeRoom(snapshot => revisions.push(snapshot.revision), message => statuses.push(message));
  try {
    await yieldToEvents();
    assert.deepEqual(revisions, [1]);
    assert.equal(streams[0]?.url, "/api/events");
    const first = streams[0]!;
    first.readyState = 0; // Native EventSource is still reconnecting.
    first.dispatchEvent(new Event("error"));
    t.mock.timers.tick(1_500);
    assert.equal(handshakes, 1);

    first.close(); // The server issued a new cookie and rejected this feed.
    first.dispatchEvent(new Event("error"));
    first.dispatchEvent(new Event("error"));
    t.mock.timers.tick(1_500);
    await yieldToEvents();
    assert.equal(handshakes, 2);
    assert.deepEqual(revisions, [1, 2]);
    assert.ok(statuses.every(status => status.includes("reconnecting")));
    first.onmessage?.(new MessageEvent("message", { data: '{"workspace":"fixture","revision":99}' }));
    assert.deepEqual(revisions, [1, 2]);

    const current = streams[1]!;
    current.dispatchEvent(new MessageEvent("stream-message", { data: JSON.stringify({
      sessionId: "worker-session", message: { id: "reply", role: "assistant", content: "Continuing", pending: true },
    }) }));
    assert.equal(getStreamedMessage("worker-session")?.message.content, "Continuing");
    current.close();
    current.dispatchEvent(new Event("error"));
  } finally {
    unsubscribe();
  }
  t.mock.timers.tick(1_500);
  assert.equal(handshakes, 2);
});

test("feed reports initial failures and recovers only after a stream snapshot", async (t) => {
  const streams: TestStream[] = [];
  class TestStream extends EventTarget {
    static CLOSED = 2;
    readyState = 1;
    onmessage: ((event: MessageEvent<string>) => void) | null = null;
    constructor() { super(); streams.push(this); }
    close() { this.readyState = TestStream.CLOSED; }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, "EventSource");
  Object.defineProperty(globalThis, "EventSource", { value: TestStream, configurable: true, writable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "EventSource", original);
    else Reflect.deleteProperty(globalThis, "EventSource");
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let handshakes = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === "/") {
      handshakes++;
      return new Response("", { status: handshakes === 1 ? 503 : 200 });
    }
    return new Response("", { status: 503 });
  });
  const statuses: OfficeFeedStatus[] = [];
  const snapshots: number[] = [];
  const unsubscribe = subscribeToOfficeRoom(snapshot => snapshots.push(snapshot.revision), () => {}, status => statuses.push(status));
  try {
    await yieldToEvents();
    const handshakeFailure = statuses.at(-1);
    assert.equal(handshakeFailure?.state, "interrupted");
    if (handshakeFailure?.state === "interrupted") assert.match(handshakeFailure.message, /503/);
    assert.equal(streams.length, 0);
    t.mock.timers.tick(1_500);
    await yieldToEvents();
    assert.equal(handshakes, 2);
    const snapshotFailure = statuses.at(-1);
    assert.equal(snapshotFailure?.state, "interrupted");
    if (snapshotFailure?.state === "interrupted") assert.match(snapshotFailure.message, /503/);
    assert.equal(streams.length, 1);
    streams[0]!.onmessage?.(new MessageEvent("message", {
      data: JSON.stringify({ workspace: "fixture", revision: 1, connected: false }),
    }));
    assert.deepEqual(snapshots, [1]);
    assert.deepEqual(statuses.at(-1), { state: "live" });
    streams[0]!.dispatchEvent(new Event("error"));
    assert.equal(statuses.at(-1)?.state, "interrupted");
    streams[0]!.onmessage?.(new MessageEvent("message", {
      data: JSON.stringify({ workspace: "fixture", revision: 1, connected: false }),
    }));
    assert.deepEqual(statuses.at(-1), { state: "live" });
  } finally { unsubscribe(); }
});
