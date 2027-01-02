import { useCallback, useEffect, useState } from "react";
import { AppButton } from "./controls";
import { Banner } from "./components/ui/banner";
import type { GitHubStatus } from "../../server/github-actions";

export function GitHubConnection({ fetcher, requested = false, requestStatus, onDismiss }: {
  fetcher: typeof fetch; requested?: boolean; requestStatus?: string; onDismiss?: () => void;
}) {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const read = useCallback(async (path: string, method = "GET") => {
    const response = await fetcher(path, method === "GET" ? { cache: "no-store" } : {
      method, headers: { "content-type": "application/json" }, body: "{}" });
    const value = await response.json() as GitHubStatus & { error?: string };
    if (!response.ok || typeof value.status !== "string" || typeof value.message !== "string") {
      throw new Error(value.error ?? "Could not load GitHub connection status.");
    }
    return value;
  }, [fetcher]);
  useEffect(() => {
    let active = true;
    void read("/api/connections/github/status").then(value => { if (active) setStatus(value); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "GitHub status failed."); });
    return () => { active = false; };
  }, [read, requestStatus]);
  const check = async () => {
    setBusy(true); setError("");
    try {
      const value = await read("/api/connections/github/check", "POST");
      setStatus(value); setShowLogin(value.status !== "connected");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not connect GitHub."); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    setBusy(true); setError("");
    try { setStatus(await read("/api/connections/github/disconnect", "POST")); setShowLogin(false); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not disconnect GitHub."); }
    finally { setBusy(false); }
  };
  return <section className="agent-setup-card panel-section github-connection" aria-label={requested ? "CEO GitHub connection request" : "GitHub integration"}>
    <h3>GitHub{status?.login ? ` · ${status.login}` : ""}</h3>
    <p>{requested ? "Connect your account so your CEO can continue the original task with authorized repositories and pull requests." :
      "Independent of your CEO's model provider. Existing repository permissions still apply."}</p>
    <p role="status">{busy ? "Checking secure GitHub CLI authorization..." : status?.message ?? "Loading GitHub status..."}</p>
    {status?.status === "connected" ? <AppButton type="button" variant="outline" disabled={busy}
      onClick={() => void disconnect()}>Disconnect GitHub</AppButton> :
      <AppButton type="button" disabled={busy || requestStatus === "cancelled"} onClick={() => void check()}>
        {showLogin ? "Check authorization and resume" : "Connect GitHub"}
      </AppButton>}
    {showLogin && <div className="github-connected-account">
      <p>This runtime cannot guarantee that gh login will avoid plaintext fallback. Sign in from the server's terminal with the OS keyring enabled, then check authorization here:</p>
      <code>gh auth login --hostname github.com --git-protocol https --web --skip-ssh-key</code>
      <p>Only a verified keyring-backed account is accepted. HappyMachines never reads or copies the token. It cannot automatically open this terminal or complete login.</p>
    </div>}
    <a href="https://cli.github.com/manual/gh_auth_login" target="_blank" rel="noopener noreferrer">GitHub CLI sign-in and secure storage</a>
    {requested && onDismiss && requestStatus !== "connected" && requestStatus !== "cancelled" &&
      <AppButton type="button" variant="ghost" disabled={busy} onClick={onDismiss}>Cancel GitHub request</AppButton>}
    {requestStatus === "cancelled" && <Banner variant="info">Authorization request cancelled. The blocked operation will not run.</Banner>}
    {error && <Banner variant="error" actions={<AppButton type="button" variant="outline" disabled={busy} onClick={() => void check()}>Retry connection check</AppButton>}>{error}</Banner>}
  </section>;
}
