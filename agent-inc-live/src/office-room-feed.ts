import type { AssistantStreamUpdate, Room } from "../../server/types";
import { publishStreamedMessage } from "./streamed-message-store";

export type OfficeFeedStatus =
  | { state: "connecting" | "live" }
  | { state: "interrupted"; message: string };

/** One room feed for the lifetime of the office UI, independent of scene loading. */
export function subscribeToOfficeRoom<Snapshot extends Room>(
  onSnapshot: (snapshot: Snapshot) => void,
  onStatus: (message: string) => void,
  onFeedStatus?: (status: OfficeFeedStatus) => void,
): () => void {
  let disposed = false;
  let feed: EventSource | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  const receiveSnapshot = (snapshot: Snapshot) => {
    if (!snapshot || !Number.isFinite(snapshot.revision) || typeof snapshot.workspace !== "string") {
      throw new Error("Invalid office snapshot");
    }
    onSnapshot(snapshot);
  };
  const scheduleReconnect = () => {
    if (!disposed && reconnectTimer === undefined) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = undefined;
        void connect();
      }, 1_500);
    }
  };
  const connect = async () => {
    let receivedStreamSnapshot = false;
    try {
      // Opening the page establishes the local session cookie. Repeat only
      // when a closed feed needs a new cookie, such as after a server restart.
      const page = await fetch("/", { cache: "no-store" });
      if (disposed) return;
      if (!page.ok) throw new Error(`Local server returned ${page.status}`);
      const stream = new EventSource("/api/events");
      feed = stream;
      stream.onmessage = event => {
        if (disposed || feed !== stream) return;
        try {
          receiveSnapshot(JSON.parse(event.data) as Snapshot);
          receivedStreamSnapshot = true;
          onFeedStatus?.({ state: "live" });
        } catch (error) {
          const message = `Office update failed: ${error instanceof Error ? error.message : String(error)}`;
          onStatus(message);
          onFeedStatus?.({ state: "interrupted", message });
        }
      };
      stream.addEventListener("stream-message", event => {
        if (disposed || feed !== stream) return;
        try {
          const update = JSON.parse((event as MessageEvent<string>).data) as AssistantStreamUpdate;
          if (!update || typeof update.sessionId !== "string") return;
          if ("discardedMessageId" in update) {
            if (typeof update.discardedMessageId === "string") publishStreamedMessage(update);
            return;
          }
          if (!update.message || typeof update.message.id !== "string" || update.message.role !== "assistant" ||
            typeof update.message.content !== "string" || update.message.pending !== true) return;
          publishStreamedMessage(update);
        } catch (error) { console.error("Invalid streamed message update:", error); }
      });
      stream.addEventListener("error", () => {
        if (disposed || feed !== stream) return;
        const message = "Connection interrupted; reconnecting to the local office…";
        onStatus(message);
        onFeedStatus?.({ state: "interrupted", message });
        // EventSource handles transient network drops itself. HTTP rejection
        // closes it permanently and needs a fresh page handshake.
        if (stream.readyState === EventSource.CLOSED) {
          feed = undefined;
          stream.close();
          scheduleReconnect();
        }
      });
      const response = await fetch("/api/state", { cache: "no-store" });
      if (!response.ok) throw new Error(`Local server returned ${response.status}`);
      const snapshot = await response.json() as Snapshot;
      if (!disposed && feed === stream) receiveSnapshot(snapshot);
    } catch (error) {
      if (disposed) return;
      const message = `Cannot load office data: ${error instanceof Error ? error.message : String(error)}`;
      if (!receivedStreamSnapshot) onFeedStatus?.({ state: "interrupted", message });
      if (feed) return; // The already-open stream can still deliver a snapshot.
      onStatus(`Cannot reach local SDK office: ${error instanceof Error ? error.message : String(error)}`);
      scheduleReconnect();
    }
  };
  void connect();
  return () => {
    disposed = true;
    if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
    feed?.close();
  };
}
