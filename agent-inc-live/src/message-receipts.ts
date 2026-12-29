import { useCallback, useEffect, useRef, useState } from "react";

const KEY = "happymachines:message-receipts:v1";
type Receipts = Record<string, string[]>;

function readReceipts(): Receipts {
  const raw = localStorage.getItem(KEY);
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid saved message receipts.");
  const result: Receipts = {};
  for (const [session, ids] of Object.entries(parsed)) {
    if (!Array.isArray(ids) || !ids.every(id => typeof id === "string")) throw new Error("Invalid saved message receipts.");
    result[session] = ids;
  }
  return result;
}

export function useMessageReceipts(onError: (message: string) => void) {
  const [receipts, setReceipts] = useState<Receipts>({});
  const receiptsRef = useRef(receipts);
  useEffect(() => {
    const load = () => {
      try { receiptsRef.current = readReceipts(); setReceipts(receiptsRef.current); }
      catch (error) { onError(`Could not read message status: ${error instanceof Error ? error.message : String(error)}`); }
    };
    load();
    const onStorage = (event: StorageEvent) => { if (event.key === KEY) load(); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [onError]);

  const markSeen = useCallback((session: string, id: string) => {
    const current = receiptsRef.current;
    if (current[session]?.includes(id)) return;
    let next: Receipts;
    try {
      const saved = readReceipts();
      next = { ...saved };
      for (const [key, ids] of Object.entries(current)) next[key] = [...new Set([...(next[key] ?? []), ...ids])];
      next[session] = [...new Set([...(next[session] ?? []), id])];
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch (error) {
      onError(`Could not save message status: ${error instanceof Error ? error.message : String(error)}`);
      next = { ...current, [session]: [...(current[session] ?? []), id] };
    }
    receiptsRef.current = next;
    setReceipts(next);
  }, [onError]);
  return { receipts, markSeen };
}
