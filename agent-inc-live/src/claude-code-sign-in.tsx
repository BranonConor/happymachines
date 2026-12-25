import { useEffect, useRef, useState } from "react";
import { AppButton } from "./controls";

type Status = { available: boolean; authenticated: boolean; connected: boolean; error?: string };
type ConnectResult = { state?: "connected" | "waiting" | "manual" | "unavailable"; message?: string; error?: string };

async function loadStatus(fetcher: typeof fetch): Promise<Status> {
  const response = await fetcher("/api/connections/claude/status", { cache: "no-store" });
  const status = await response.json() as Status & { error?: string };
  if (!response.ok || typeof status.available !== "boolean" ||
    typeof status.authenticated !== "boolean" || typeof status.connected !== "boolean") {
    throw new Error(status.error ?? "Could not check Claude Code status.");
  }
  return status;
}

export function ClaudeCodeSignIn({ fetcher, onConnected, disabled = false, autoStart = false, refreshToken = 0 }: {
  fetcher: typeof fetch;
  onConnected: () => void | Promise<void>;
  disabled?: boolean;
  autoStart?: boolean;
  refreshToken?: number;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const started = useRef(false);
  const notified = useRef(false);
  const mounted = useRef(false);
  const lifecycle = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const callback = useRef(onConnected);

  useEffect(() => { callback.current = onConnected; }, [onConnected]);

  const refresh = async (notify = false, generation = lifecycle.current): Promise<Status | undefined> => {
    try {
      const current = await loadStatus(fetcher);
      if (mounted.current && lifecycle.current === generation) {
        setStatus(current);
        setError(current.error ?? "");
        if (current.connected) setWaiting(false);
      }
      if (current.connected && notify && mounted.current && lifecycle.current === generation && !notified.current) {
        notified.current = true;
        await callback.current();
      }
      return current;
    } catch (reason) {
      if (mounted.current && lifecycle.current === generation) {
        setError(reason instanceof Error ? reason.message : "Could not check Claude Code status.");
      }
      return undefined;
    }
  };

  const start = async () => {
    if (started.current || disabled) return;
    const generation = lifecycle.current;
    started.current = true;
    notified.current = false;
    setBusy(true);
    setError("");
    try {
      const response = await fetcher("/api/connections/claude/connect", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: "{}" });
      const result = await response.json() as ConnectResult;
      if (!mounted.current || lifecycle.current !== generation) return;
      if (!response.ok || !result.state || !result.message) {
        throw new Error(result.error ?? "Could not connect the native Claude Code identity.");
      }
      setMessage(result.message);
      const current = await refresh(true, generation);
      if (!mounted.current || lifecycle.current !== generation) return;
      if (current?.connected) return;
      if (result.state === "waiting") {
        setWaiting(true);
        const deadline = Date.now() + 5 * 60_000;
        const check = async () => {
          if (!mounted.current || lifecycle.current !== generation || Date.now() >= deadline) {
            if (mounted.current && lifecycle.current === generation) {
              setWaiting(false);
              setMessage("Still waiting for Claude Code sign-in. Complete it in the provider's Terminal window, then refresh status.");
            }
            return;
          }
          timer.current = window.setTimeout(async () => {
            const next = await refresh(true, generation);
            if (next?.connected || !mounted.current || lifecycle.current !== generation) return;
            if (!next?.error) void check();
            else setWaiting(false);
          }, 1500);
        };
        void check();
      }
    } catch (reason) {
      if (mounted.current && lifecycle.current === generation) {
        started.current = false;
        setError(reason instanceof Error ? reason.message : "Could not connect the native Claude Code identity.");
      }
    } finally { if (mounted.current && lifecycle.current === generation) setBusy(false); }
  };

  useEffect(() => {
    mounted.current = true;
    const generation = ++lifecycle.current;
    void refresh(autoStart, generation);
    return () => {
      mounted.current = false;
      lifecycle.current++;
      if (timer.current !== undefined) window.clearTimeout(timer.current);
    };
  }, [fetcher, refreshToken]);

  useEffect(() => {
    if (!autoStart || !status || disabled) return;
    if (status.connected) {
      if (!notified.current) {
        notified.current = true;
        void callback.current();
      }
      return;
    }
    if (status.authenticated && started.current) started.current = false;
    if (!started.current) void start();
  }, [autoStart, disabled, status]);

  const refreshButton = <AppButton type="button" variant="outline" disabled={busy || disabled}
    onClick={() => { started.current = false; notified.current = false; setError(""); setMessage("Checking Claude Code status…"); void refresh(true); }}>
    Refresh status
  </AppButton>;

  return <section className="claude-code-signin" aria-label="Claude Code native identity">
    {status?.connected ? <p role="status">Claude Code reports a signed-in identity connected to HappyMachines. This is the single CLI identity shared with this machine.</p> :
      status?.authenticated ? <p role="status">Claude Code is already signed in on this machine. Connect it to use that same CLI identity.</p> :
      status && !status.available ? <p role="status">{status.error}</p> :
      status && <p role="status">Sign-in and authentication choices are handled in Claude Code's own terminal.</p>}
    {status?.connected ? refreshButton :
      <AppButton type="button" size="lg" className="min-h-11 px-5" disabled={busy || waiting || disabled}
        onClick={() => { started.current = false; void start(); }}>
        {waiting ? "Waiting for Claude Code…" : busy ? "Opening Claude Code…" :
          status?.authenticated ? "Use current Claude Code identity" : "Sign in with Claude Code"}
      </AppButton>}
    {!status?.connected && refreshButton}
    {(message || status?.error) && <p role="status">{message || status?.error}</p>}
    {error && <p role="alert">{error}</p>}
    {status && <small>Claude Code uses the machine's native identity; signing in may replace its current login. Disconnecting here does not sign out or revoke Claude Code.</small>}
  </section>;
}
