import { useEffect, useRef, useState } from "react";
import { AppButton } from "./controls";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./components/ui/dialog";
import { Banner, BannerStack } from "./components/ui/banner";
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "lucide-react";

type DeviceAttempt = {
  attemptId: string; userCode: string; verificationUri: string; expiresAt: number;
  intervalSeconds: number; retryAfterMs?: number;
};
type Outcome = { status?: "pending" | "completed" | "cancelled" | "failed" | "unknown";
  retryAfterMs?: number; connectionId?: string; error?: string };

const browserKey = "happymachines.copilot.browser";
const attemptKey = "happymachines.copilot.attempt";
const connectedMessage = "GitHub account connected.";
const signInError = (message: string | undefined, fallback: string) =>
  message && /device flow|HAPPYMACHINES_GITHUB_OAUTH|offline_access|read:user|oauth|scope|client.?id|client.?secret/i.test(message)
    ? "GitHub sign-in could not be completed. Try again or contact your server administrator."
    : message ?? fallback;

async function request(fetcher: typeof fetch, path: string, body?: Record<string, unknown>, keepalive = false): Promise<Response> {
  return fetcher(path, body ? { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), keepalive } : { cache: "no-store" });
}

export function CopilotSignIn({ fetcher, onConnected, onStart, onCancel, onPendingChange, onExit, disabled = false, entry = false, autoStart = false }: {
  fetcher: typeof fetch;
  onConnected: (id?: string, freshAttemptId?: string) => void | Promise<void>;
  onStart?: (attemptId: string) => void;
  onCancel?: () => void;
  onPendingChange?: (pending: boolean) => void;
  onExit?: () => void;
  disabled?: boolean;
  entry?: boolean;
  autoStart?: boolean;
}) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [statusError, setStatusError] = useState("");
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [browserId, setBrowserId] = useState("");
  const [attempt, setAttempt] = useState<DeviceAttempt | null>(null);
  const [attemptId, setAttemptId] = useState("");
  const [busy, setBusy] = useState(false);
  const [unknownReviewed, setUnknownReviewed] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copyButton = useRef<HTMLButtonElement | null>(null);
  const onConnectedRef = useRef(onConnected);
  const mounted = useRef(false);
  const ownerRef = useRef("");
  const attemptRef = useRef("");
  const cancelling = useRef(false);
  const cancelRef = useRef<(keepalive?: boolean) => Promise<void>>(async () => {});
  const autoStartHandled = useRef(false);

  useEffect(() => { onConnectedRef.current = onConnected; }, [onConnected]);
  useEffect(() => {
    onPendingChange?.(busy || !!attemptId || configured === null);
  }, [busy, attemptId, configured, onPendingChange]);
  useEffect(() => () => { onPendingChange?.(false); }, [onPendingChange]);

  const clearReference = () => {
    if (sessionStorage.getItem(attemptKey) === attemptRef.current) sessionStorage.removeItem(attemptKey);
    attemptRef.current = "";
    if (mounted.current) {
      setAttempt(null);
      setAttemptId("");
      setUnknownReviewed(false);
    }
  };

  const cancel = async (keepalive = false) => {
    const id = attemptRef.current;
    if (!id || !ownerRef.current || cancelling.current) return;
    onCancel?.();
    cancelling.current = true;
    if (mounted.current) { setBusy(true); setError(""); }
    try {
      const response = await request(fetcher, "/api/connections/copilot/cancel",
        { browserId: ownerRef.current, attemptId: id }, keepalive);
      const result = await response.json() as Outcome;
      if (!response.ok || !result.status || !["cancelled", "completed", "failed", "unknown"].includes(result.status)) {
        throw new Error(result.error ?? "Could not confirm the GitHub sign-in outcome.");
      }
      if (result.status === "unknown") {
        if (!mounted.current) return;
        await onConnectedRef.current();
        if (!mounted.current) return;
        setAttempt(null);
        setUnknownReviewed(true);
        setMessage("The sign-in outcome is unknown because the server no longer has this attempt. Review Connected accounts, then acknowledge the unknown outcome to clear only the local reference.");
        return;
      }
      clearReference();
      if (!mounted.current) return;
      if (result.status === "completed") {
        setMessage(`${connectedMessage}${result.error ? ` ${signInError(result.error, "")}` : ""}`);
        if (result.error) setError(signInError(result.error, "GitHub sign-in could not be confirmed."));
        try { await onConnectedRef.current(result.connectionId); }
        catch (reason) {
          if (mounted.current) setError(`GitHub account connected.${result.error ? ` ${signInError(result.error, "")}` : ""} The account list could not be refreshed: ${reason instanceof Error ? reason.message : String(reason)}`);
        }
      } else if (result.status === "failed") {
        setError(signInError(result.error, "GitHub sign-in failed. Start a new sign-in."));
      } else setMessage("GitHub sign-in was cancelled.");
    } catch (reason) {
      if (mounted.current) setError(`Could not confirm the GitHub sign-in outcome: ${signInError(reason instanceof Error ? reason.message : String(reason), "Try again.")} Check the outcome before starting again.`);
      else console.error("Could not confirm GitHub sign-in cancellation; the saved reference will be checked on return.");
    } finally {
      cancelling.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  cancelRef.current = cancel;

  useEffect(() => {
    mounted.current = true;
    try {
      const saved = sessionStorage.getItem(browserKey);
      const id = saved && /^[a-f0-9-]{36}$/i.test(saved) ? saved : crypto.randomUUID();
      sessionStorage.setItem(browserKey, id);
      const previous = sessionStorage.getItem(attemptKey);
      if (previous && !/^[a-f0-9-]{36}$/i.test(previous)) throw new Error("The saved sign-in reference is invalid.");
      ownerRef.current = id;
      setBrowserId(id);
      if (previous) {
        autoStartHandled.current = true;
        attemptRef.current = previous;
        setAttemptId(previous);
        void cancelRef.current();
      }
    } catch (reason) {
      setError(`Browser storage is unavailable or invalid; GitHub sign-in is disabled. ${reason instanceof Error ? reason.message : ""}`);
    }
    const onPageHide = () => { void cancelRef.current(true); };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      mounted.current = false;
      void cancelRef.current(true);
    };
  }, [fetcher]);

  useEffect(() => {
    let active = true;
    void request(fetcher, "/api/connections/copilot/status").then(async response => {
      const result = await response.json() as { configured?: boolean; error?: string };
      if (!response.ok || typeof result.configured !== "boolean") {
        throw new Error(result.error ?? "Could not check GitHub Copilot sign-in setup.");
      }
      if (active) setConfigured(result.configured);
    }).catch(reason => {
      if (active) setStatusError(signInError(reason instanceof Error ? reason.message : undefined, "Could not check GitHub sign-in. Try again or contact your server administrator."));
    });
    return () => { active = false; };
  }, [fetcher, statusAttempt]);

  useEffect(() => {
    if (!attempt || !browserId) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await request(fetcher, "/api/connections/copilot/poll",
            { browserId, attemptId: attempt.attemptId });
          const result = await response.json() as Outcome;
          if (!response.ok) throw new Error(result.error ?? "Could not check GitHub sign-in.");
          if (!active || cancelling.current || attemptRef.current !== attempt.attemptId) return;
          if (result.status === "pending") {
            setAttempt({ ...attempt, retryAfterMs: Math.max(1000, result.retryAfterMs ?? attempt.intervalSeconds * 1000) });
            setMessage("Waiting for you to approve sign-in with GitHub.");
          } else if (result.status === "completed" && result.connectionId) {
            clearReference();
            setMessage(`${connectedMessage}${result.error ? ` ${signInError(result.error, "")}` : ""}`);
            if (result.error) setError(`${connectedMessage} ${signInError(result.error, "")}`);
            try { await onConnectedRef.current(result.connectionId, result.error ? undefined : attempt.attemptId); }
            catch (reason) {
              if (active) setError(`GitHub account connected.${result.error ? ` ${signInError(result.error, "")}` : ""} The account list could not be refreshed: ${reason instanceof Error ? reason.message : String(reason)}`);
            }
          } else if (result.status === "failed" || result.status === "cancelled") {
            clearReference();
            if (result.status === "failed") setError(signInError(result.error, "GitHub sign-in could not be completed."));
            else setMessage("GitHub sign-in was cancelled.");
          } else throw new Error("GitHub sign-in returned an unknown outcome.");
        } catch (reason) {
          if (active && !cancelling.current) {
            setAttempt(null);
            setError(`${signInError(reason instanceof Error ? reason.message : undefined, "Could not check GitHub sign-in.")} Check the outcome before starting again.`);
          }
        }
      })();
    }, attempt.retryAfterMs ?? attempt.intervalSeconds * 1000);
    return () => { active = false; window.clearTimeout(timer); };
  }, [attempt, browserId, fetcher]);

  const start = async () => {
    if (attemptRef.current || !browserId || disabled || configured !== true) return;
    setError("");
    setMessage("");
    setCopyStatus("idle");
    setBusy(true);
    let id = "";
    let retained = false;
    try {
      id = crypto.randomUUID();
      sessionStorage.setItem(attemptKey, id);
      attemptRef.current = id;
      retained = true;
      setAttemptId(id);
      onStart?.(id);
      const response = await request(fetcher, "/api/connections/copilot/start", { browserId, attemptId: id });
      const result = await response.json() as DeviceAttempt & { error?: string };
      if (!response.ok || result.attemptId !== id || !result.userCode || !result.verificationUri ||
        typeof result.expiresAt !== "number" || typeof result.intervalSeconds !== "number") {
        throw new Error(signInError(result.error, "Could not start GitHub sign-in."));
      }
      if (!mounted.current || cancelling.current || attemptRef.current !== id) return;
      setAttempt(result);
      setMessage("Enter this one-time code on GitHub. HappyMachines will check for approval.");
    } catch (reason) {
      if (!retained || attemptRef.current === id) {
        const startError = reason instanceof Error ? reason.message : "Could not start GitHub sign-in.";
        if (attemptRef.current === id) await cancelRef.current(!mounted.current);
        if (mounted.current) setError(current => current ? `${startError} ${current}` : startError);
      }
    } finally { if (mounted.current && (!attemptRef.current || attemptRef.current === id)) setBusy(false); }
  };

  useEffect(() => {
    if (!autoStart || autoStartHandled.current || configured !== true || !browserId || disabled || attemptRef.current) return;
    autoStartHandled.current = true;
    void start();
  }, [autoStart, configured, browserId, disabled]);

  const acknowledgeUnknown = () => {
    if (!unknownReviewed) return;
    try {
      clearReference();
      setError("");
      setMessage("The previous sign-in outcome remains unknown. Its local reference was cleared; connected accounts were not changed.");
    } catch (reason) {
      setError(`Could not clear the local sign-in reference: ${reason instanceof Error ? reason.message : String(reason)}`);
    }
  };

  const outcomeNotice = error || (unknownReviewed || message.includes("cancelled") ? message : "");
  if (entry) return <section className="copilot-device-signin" aria-label="GitHub Copilot account sign-in">
    <Dialog open={!!attempt} onOpenChange={(open, details) => {
      if (!open) {
        if (busy || disabled) { details.cancel(); return; }
        void cancel();
      }
    }}>
      <DialogContent initialFocus={copyButton} finalFocus={() =>
        document.querySelector<HTMLButtonElement>('[aria-label="Sign in with GitHub Copilot"]')} showCloseButton={false}
        className="copilot-entry-dialog motion-reduce:animate-none">
        <DialogTitle>Sign in to GitHub</DialogTitle>
        <DialogDescription>Copy this one-time code, then enter it on GitHub.</DialogDescription>
        {attempt && <>
          <div className="copilot-entry-code-control">
            <code className="copilot-entry-code" tabIndex={0} aria-label="GitHub one-time code">{attempt.userCode}</code>
            <AppButton ref={copyButton} type="button" variant="outline" onClick={() => {
              void (async () => {
                try {
                  await navigator.clipboard.writeText(attempt.userCode);
                  if (mounted.current && attemptRef.current === attempt.attemptId) setCopyStatus("copied");
                } catch {
                  if (mounted.current && attemptRef.current === attempt.attemptId) setCopyStatus("failed");
                }
              })();
            }}>{copyStatus === "copied" ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
              {copyStatus === "copied" ? "Copied" : "Copy code"}</AppButton>
          </div>
          {copyStatus === "failed" && <Banner variant="error">Could not copy. Select the code and copy it manually.</Banner>}
          {copyStatus === "copied" && <span className="sr-only" role="status">Code copied.</span>}
          <a className="copilot-entry-open" href={attempt.verificationUri} target="_blank" rel="noopener noreferrer">
            Open GitHub <ArrowUpRightIcon aria-hidden="true" />
          </a>
          <AppButton type="button" variant="ghost" disabled={busy || disabled} onClick={() => void cancel()}>Cancel sign-in</AppButton>
        </>}
      </DialogContent>
    </Dialog>
    {statusError && <Banner className="provider-entry-banner" variant="error" actions={
      <AppButton type="button" variant="outline" onClick={() => {
        setStatusError(""); setConfigured(null); setStatusAttempt(value => value + 1);
      }}>Retry GitHub sign-in check</AppButton>}>{statusError}</Banner>}
    {(outcomeNotice || configured === false) && <Banner className="provider-entry-banner" variant={error || configured === false ? "error" : "info"} actions={<>
      {attemptId ? <AppButton type="button" variant="outline" disabled={busy || disabled}
          onClick={() => unknownReviewed ? acknowledgeUnknown() : void cancel()}>
          {unknownReviewed ? "Acknowledge unknown outcome" : "Check sign-in outcome"}</AppButton> :
          <AppButton type="button" variant="outline" disabled={configured !== true || busy || disabled || !browserId}
            onClick={() => void start()}>Continue with GitHub</AppButton>}
      <button type="button" className="provider-entry-back" disabled={disabled} onClick={onExit}>Back to providers</button>
    </>}>{outcomeNotice || "GitHub sign-in is unavailable. Try again or contact your server administrator."}</Banner>}
  </section>;
  return <section className="copilot-device-signin" aria-label="GitHub Copilot account sign-in">
    {configured === false && !attemptId ? <>
      <Banner variant="error">GitHub sign-in is unavailable. Try again or contact your server administrator.</Banner>
      {entry && <AppButton type="button" size="lg" className="min-h-11 px-5" disabled aria-describedby="copilot-setup-reason">Continue with GitHub</AppButton>}
    </> : <>
      {!entry && <p>Sign in with a one-time GitHub code. This reads your account identity and keeps the connection active; repository access is separate.</p>}
      {entry && configured === null && !statusError && <p role="status">Checking GitHub sign-in setup…</p>}
      {attempt && <div className="copilot-device-code">
        <strong>{attempt.userCode}</strong>
        <a href={attempt.verificationUri} target="_blank" rel="noopener noreferrer">Open GitHub to enter the code</a>
        <small>Code expires {new Date(attempt.expiresAt).toLocaleTimeString()}.</small>
      </div>}
      {attemptId ? <>
        {!unknownReviewed && <AppButton type="button" variant="outline" disabled={busy || disabled}
          onClick={() => void cancel()}>{attempt ? "Cancel sign-in" : "Check sign-in outcome"}</AppButton>}
        {unknownReviewed && <AppButton type="button" variant="outline" disabled={busy}
          onClick={acknowledgeUnknown}>Acknowledge unknown outcome</AppButton>}
      </> : <>
        <AppButton type="button" size={entry ? "lg" : undefined} className={entry ? "min-h-11 px-5" : "overview-primary"} disabled={configured !== true || busy || disabled || !browserId}
          onClick={() => void start()}>Continue with GitHub</AppButton>
      </>}
    </>}
    {(statusError || message || error) && <BannerStack>
    {statusError && <Banner variant="error" actions={
      <AppButton type="button" variant="outline" onClick={() => {
        setStatusError("");
        setConfigured(null);
        setStatusAttempt(value => value + 1);
      }}>Retry GitHub sign-in check</AppButton>}>{statusError}</Banner>}
    {(message || error) && <Banner variant={error ? "error" : message === connectedMessage ? "success" : "info"}>{error || message}</Banner>}
    </BannerStack>}
  </section>;
}
