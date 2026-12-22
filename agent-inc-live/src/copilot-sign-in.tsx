import { useEffect, useRef, useState } from "react";
import { AppButton } from "./controls";

type DeviceAttempt = {
  attemptId: string;
  userCode: string;
  verificationUri: string;
  expiresAt: number;
  intervalSeconds: number;
  retryAfterMs?: number;
};
type PollResponse = {
  status: "pending" | "completed" | "cancelled" | "failed";
  retryAfterMs?: number;
  connectionId?: string;
  error?: string;
};

async function request(fetcher: typeof fetch, path: string, body?: Record<string, unknown>): Promise<Response> {
  return fetcher(path, body ? { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body) } : { cache: "no-store" });
}

export function CopilotSignIn({ fetcher, onConnected, disabled = false }: {
  fetcher: typeof fetch;
  onConnected: (id?: string) => void | Promise<void>;
  disabled?: boolean;
}) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [runtimeMessage, setRuntimeMessage] = useState("");
  const [browserId, setBrowserId] = useState("");
  const [storageConsent, setStorageConsent] = useState(false);
  const [attempt, setAttempt] = useState<DeviceAttempt | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const onConnectedRef = useRef(onConnected);

  useEffect(() => { onConnectedRef.current = onConnected; }, [onConnected]);

  useEffect(() => {
    let active = true;
    try {
      const key = "happymachines.copilot.browser";
      const saved = sessionStorage.getItem(key);
      const id = saved && /^[a-f0-9-]{36}$/i.test(saved) ? saved : crypto.randomUUID();
      sessionStorage.setItem(key, id);
      setBrowserId(id);
    } catch {
      setError("Browser storage is unavailable; reload this page before starting GitHub sign-in.");
    }
    void request(fetcher, "/api/connections/copilot/status").then(async response => {
      const result = await response.json() as {
        configured?: boolean; accountRuntimeMessage?: string; error?: string
      };
      if (!response.ok || typeof result.configured !== "boolean") {
        throw new Error(result.error ?? "Could not check GitHub Copilot sign-in setup.");
      }
      if (active) {
        setConfigured(result.configured);
        setRuntimeMessage(result.accountRuntimeMessage ??
          "GitHub Copilot account runtime use is disabled pending token-isolation verification.");
      }
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not check GitHub Copilot sign-in setup.");
    });
    return () => { active = false; };
  }, [fetcher]);

  useEffect(() => {
    if (!attempt) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        setBusy(true);
        try {
          const response = await request(fetcher, "/api/connections/copilot/poll", {
            browserId, attemptId: attempt.attemptId
          });
          const result = await response.json() as PollResponse & { error?: string };
          if (!response.ok) throw new Error(result.error ?? "Could not check GitHub sign-in.");
          if (!active) return;
          if (result.status === "pending") {
            setAttempt({ ...attempt, retryAfterMs: Math.max(1000, result.retryAfterMs ?? attempt.intervalSeconds * 1000) });
            setMessage("Waiting for you to approve sign-in with GitHub.");
          } else if (result.status === "completed" && result.connectionId) {
            setAttempt(null);
            setMessage("GitHub account connected. Copilot account runtime use remains disabled pending token-isolation verification.");
            await onConnectedRef.current(result.connectionId);
          } else if (result.status === "failed") {
            setAttempt(null);
            setError(result.error ?? "GitHub sign-in could not be completed.");
          } else {
            setAttempt(null);
            setMessage(result.status === "cancelled" ? "GitHub sign-in was cancelled." : "GitHub sign-in ended.");
          }
        } catch (reason) {
          if (active) {
            setAttempt(null);
            setError(reason instanceof Error ? reason.message : "Could not check GitHub sign-in.");
          }
        } finally {
          if (active) setBusy(false);
        }
      })();
    }, attempt.retryAfterMs ?? attempt.intervalSeconds * 1000);
    return () => { active = false; window.clearTimeout(timer); };
  }, [attempt?.attemptId, attempt?.retryAfterMs, browserId, fetcher]);

  const start = async () => {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await request(fetcher, "/api/connections/copilot/start", {
        browserId, storageConsent
      });
      const result = await response.json() as DeviceAttempt & { error?: string };
      if (!response.ok || !result.attemptId || !result.userCode || !result.verificationUri ||
        typeof result.expiresAt !== "number" || typeof result.intervalSeconds !== "number") {
        throw new Error(result.error ?? "Could not start GitHub sign-in.");
      }
      setAttempt(result);
      setStorageConsent(false);
      setMessage("Enter this one-time code on GitHub. HappyMachines will check for approval.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start GitHub sign-in.");
    } finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      const response = await request(fetcher, "/api/connections/copilot/cancel", {
        browserId, attemptId: attempt.attemptId
      });
      const result = await response.json() as { status?: string; connectionId?: string; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not cancel GitHub sign-in.");
      setAttempt(null);
      setMessage(result.status === "completed"
        ? "GitHub account connected. Copilot account runtime use remains disabled pending token-isolation verification."
        : "GitHub sign-in was cancelled.");
      if (result.status === "completed") await onConnectedRef.current(result.connectionId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not cancel GitHub sign-in.");
    } finally { setBusy(false); }
  };

  return <section className="copilot-device-signin" aria-label="GitHub Copilot account sign-in">
    {runtimeMessage && <p role="status">{runtimeMessage}</p>}
    {configured === false ? <>
      <p>GitHub Copilot sign-in is not configured for this server.</p>
      <p>Server owner setup: register a GitHub OAuth App, enable device flow, then set
        {" "}HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID in the server environment. A client secret is not needed for device-flow sign-in or refresh;
        optionally set HAPPYMACHINES_GITHUB_OAUTH_CLIENT_SECRET if disconnect should also revoke the grant on GitHub.
        The sign-in requests only read:user and offline_access; Copilot access still depends on GitHub account entitlement.</p>
    </> : <>
      <p>Sign in with GitHub’s one-time device code. The request asks to read your account identity and keep this connection active; repository access remains a separate decision.</p>
      <p>HappyMachines stores the account’s access and refresh tokens as plaintext on this computer.</p>
      {attempt ? <div className="copilot-device-code">
        <strong>{attempt.userCode}</strong>
        <a href={attempt.verificationUri} target="_blank" rel="noopener noreferrer">Open GitHub to enter the code</a>
        <small>Code expires {new Date(attempt.expiresAt).toLocaleTimeString()}.</small>
        <AppButton type="button" variant="outline" disabled={busy || disabled} onClick={() => void cancel()}>Cancel sign-in</AppButton>
      </div> : <label className="overview-storage-consent">
        <input type="checkbox" checked={storageConsent} disabled={busy}
          onChange={event => setStorageConsent(event.target.checked)} />
        I agree to plaintext storage of this GitHub account’s access and refresh tokens on this computer.
      </label>}
      {!attempt && <AppButton type="button" className="overview-primary" disabled={configured !== true || busy || disabled || !browserId || !storageConsent}
        onClick={() => void start()}>Continue with GitHub</AppButton>}
      {(message || error) && <p role={error ? "alert" : "status"}>{error || message}</p>}
    </>}
  </section>;
}
