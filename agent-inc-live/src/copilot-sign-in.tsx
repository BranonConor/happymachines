import { useEffect, useRef, useState } from "react";
import { AppButton } from "./controls";

type DeviceAttempt = {
  attemptId: string; userCode: string; verificationUri: string; expiresAt: number;
  intervalSeconds: number; retryAfterMs?: number;
};
type Outcome = { status?: "pending" | "completed" | "cancelled" | "failed" | "unknown";
  retryAfterMs?: number; connectionId?: string; error?: string };

const browserKey = "happymachines.copilot.browser";
const attemptKey = "happymachines.copilot.attempt";
const connectedMessage = "GitHub account connected. Copilot account runtime use remains disabled pending token-isolation verification.";

async function request(fetcher: typeof fetch, path: string, body?: Record<string, unknown>, keepalive = false): Promise<Response> {
  return fetcher(path, body ? { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), keepalive } : { cache: "no-store" });
}

export function CopilotSignIn({ fetcher, onConnected, disabled = false, entry = false }: {
  fetcher: typeof fetch;
  onConnected: (id?: string) => void | Promise<void>;
  disabled?: boolean;
  entry?: boolean;
}) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [runtimeMessage, setRuntimeMessage] = useState("");
  const [browserId, setBrowserId] = useState("");
  const [storageConsent, setStorageConsent] = useState(false);
  const [attempt, setAttempt] = useState<DeviceAttempt | null>(null);
  const [attemptId, setAttemptId] = useState("");
  const [busy, setBusy] = useState(false);
  const [unknownReviewed, setUnknownReviewed] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const onConnectedRef = useRef(onConnected);
  const mounted = useRef(false);
  const ownerRef = useRef("");
  const attemptRef = useRef("");
  const cancelling = useRef(false);
  const cancelRef = useRef<(keepalive?: boolean) => Promise<void>>(async () => {});

  useEffect(() => { onConnectedRef.current = onConnected; }, [onConnected]);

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
        setMessage(`${connectedMessage}${result.error ? ` ${result.error}` : ""}`);
        try { await onConnectedRef.current(result.connectionId); }
        catch (reason) {
          if (mounted.current) setError(`GitHub account connected.${result.error ? ` ${result.error}` : ""} The account list could not be refreshed: ${reason instanceof Error ? reason.message : String(reason)}`);
        }
      } else if (result.status === "failed") {
        setError(result.error ?? "GitHub sign-in failed. Start a new sign-in.");
      } else setMessage("GitHub sign-in was cancelled.");
    } catch (reason) {
      if (mounted.current) setError(`Could not confirm the GitHub sign-in outcome: ${reason instanceof Error ? reason.message : String(reason)}. Check the outcome before starting again.`);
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
        attemptRef.current = previous;
        setAttemptId(previous);
        void cancelRef.current();
      }
    } catch (reason) {
      setError(`Browser storage is unavailable or invalid; GitHub sign-in is disabled. ${reason instanceof Error ? reason.message : ""}`);
    }
    void request(fetcher, "/api/connections/copilot/status").then(async response => {
      const result = await response.json() as { configured?: boolean; accountRuntimeMessage?: string; error?: string };
      if (!response.ok || typeof result.configured !== "boolean") {
        throw new Error(result.error ?? "Could not check GitHub Copilot sign-in setup.");
      }
      if (mounted.current) {
        setConfigured(result.configured);
        setRuntimeMessage(result.accountRuntimeMessage ??
          "GitHub Copilot account runtime use is disabled pending token-isolation verification.");
      }
    }).catch(reason => {
      if (mounted.current) setError(reason instanceof Error ? reason.message : "Could not check GitHub Copilot sign-in setup.");
    });
    const onPageHide = () => { void cancelRef.current(true); };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      mounted.current = false;
      void cancelRef.current(true);
    };
  }, [fetcher]);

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
            setMessage(`${connectedMessage}${result.error ? ` ${result.error}` : ""}`);
            try { await onConnectedRef.current(result.connectionId); }
            catch (reason) {
              if (active) setError(`GitHub account connected.${result.error ? ` ${result.error}` : ""} The account list could not be refreshed: ${reason instanceof Error ? reason.message : String(reason)}`);
            }
          } else if (result.status === "failed" || result.status === "cancelled") {
            clearReference();
            if (result.status === "failed") setError(result.error ?? "GitHub sign-in could not be completed.");
            else setMessage("GitHub sign-in was cancelled.");
          } else throw new Error("GitHub sign-in returned an unknown outcome.");
        } catch (reason) {
          if (active && !cancelling.current) {
            setAttempt(null);
            setError(`${reason instanceof Error ? reason.message : "Could not check GitHub sign-in."} Check the outcome before starting again.`);
          }
        }
      })();
    }, attempt.retryAfterMs ?? attempt.intervalSeconds * 1000);
    return () => { active = false; window.clearTimeout(timer); };
  }, [attempt, browserId, fetcher]);

  const start = async () => {
    if (attemptRef.current || !browserId) return;
    setError("");
    setMessage("");
    setBusy(true);
    let id = "";
    let retained = false;
    try {
      id = crypto.randomUUID();
      sessionStorage.setItem(attemptKey, id);
      attemptRef.current = id;
      retained = true;
      setAttemptId(id);
      const response = await request(fetcher, "/api/connections/copilot/start", { browserId, attemptId: id, storageConsent });
      const result = await response.json() as DeviceAttempt & { error?: string };
      if (!response.ok || result.attemptId !== id || !result.userCode || !result.verificationUri ||
        typeof result.expiresAt !== "number" || typeof result.intervalSeconds !== "number") {
        throw new Error(result.error ?? "Could not start GitHub sign-in.");
      }
      if (!mounted.current || cancelling.current || attemptRef.current !== id) return;
      setAttempt(result);
      setStorageConsent(false);
      setMessage("Enter this one-time code on GitHub. HappyMachines will check for approval.");
    } catch (reason) {
      if (!retained || attemptRef.current === id) {
        const startError = reason instanceof Error ? reason.message : "Could not start GitHub sign-in.";
        if (attemptRef.current === id) await cancelRef.current(!mounted.current);
        if (mounted.current) setError(current => current ? `${startError} ${current}` : startError);
      }
    } finally { if (mounted.current && (!attemptRef.current || attemptRef.current === id)) setBusy(false); }
  };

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

  const serverSetup = <p>Server owner setup: register a GitHub OAuth App, enable device flow, then set
    {" "}HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID in the server environment. A client secret is not needed for device-flow sign-in or refresh;
    optionally set HAPPYMACHINES_GITHUB_OAUTH_CLIENT_SECRET if disconnect should also revoke the grant on GitHub.
    The sign-in requests only read:user and offline_access; Copilot access still depends on GitHub account entitlement.</p>;

  return <section className="copilot-device-signin" aria-label="GitHub Copilot account sign-in">
    {runtimeMessage && !entry && <p role="status">{runtimeMessage}</p>}
    {configured === false && !attemptId ? <>
      <p id={entry ? "copilot-setup-reason" : undefined}>GitHub Copilot sign-in is not configured for this server.</p>
      {entry && <AppButton type="button" size="lg" className="min-h-11 px-5" disabled aria-describedby="copilot-setup-reason">Continue with GitHub</AppButton>}
      {entry ? <details className="provider-entry-details"><summary>Server owner setup</summary>{serverSetup}</details> : serverSetup}
    </> : <>
      {!entry && <p>Sign in with a one-time GitHub code. This reads your account identity and keeps the connection active; repository access is separate.</p>}
      {!entry && <p>HappyMachines stores the account’s access and refresh tokens as plaintext on this computer.</p>}
      {entry && configured === null && <p role="status">Checking GitHub sign-in setup…</p>}
      {entry && configured === true && !attemptId && <p className="provider-entry-risk">Access and refresh tokens are stored unencrypted in a local plaintext file. Other processes running as your user, administrators, and backups can access them.</p>}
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
        <label className="overview-storage-consent">
          <input type="checkbox" checked={storageConsent} disabled={busy}
            onChange={event => setStorageConsent(event.target.checked)} />
          I agree to plaintext storage of this GitHub account’s access and refresh tokens on this computer.
        </label>
        <AppButton type="button" size={entry ? "lg" : undefined} className={entry ? "min-h-11 px-5" : "overview-primary"} disabled={configured !== true || busy || disabled || !browserId || !storageConsent}
          onClick={() => void start()}>Continue with GitHub</AppButton>
      </>}
    </>}
    {entry && runtimeMessage && <details className="provider-entry-details">
      <summary>Why is office entry unavailable?</summary><p>{runtimeMessage}</p>
    </details>}
    {(message || error) && <p role={error ? "alert" : "status"}>{error || message}</p>}
  </section>;
}
