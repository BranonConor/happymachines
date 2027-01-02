import { useCallback, useEffect, useState } from "react";
import { AppButton, Disclosure, SelectField } from "./controls";
import { Banner } from "./components/ui/banner";
import { Input } from "./components/ui/input";
import type { AgentTask } from "../../server/types";
import type { GitHubStatus } from "../../server/github-actions";

export function GitHubConnection({ fetcher, requested = false, requestStatus, onDismiss, recoveryRequired, onRecover }: {
  fetcher: typeof fetch; requested?: boolean; requestStatus?: string; onDismiss?: () => void;
  recoveryRequired?: boolean; onRecover?: () => void;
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
    {requested && onDismiss && (requestStatus !== "connected" || recoveryRequired) && requestStatus !== "cancelled" &&
      <AppButton type="button" variant="ghost" disabled={busy} onClick={onDismiss}>Cancel GitHub request</AppButton>}
    {requestStatus === "cancelled" && <Banner variant="info">Authorization request cancelled. The blocked operation will not run.</Banner>}
    {recoveryRequired && <Banner variant="info">
      The server lost the pending tool. Review the original task's progress before starting a linked recovery attempt.
      No operation will be replayed automatically.
      {status?.status === "connected" && onRecover && requestStatus !== "cancelled" &&
        <AppButton type="button" variant="outline" disabled={busy} onClick={onRecover}>Resume linked task</AppButton>}
    </Banner>}
    {error && <Banner variant="error" actions={<AppButton type="button" variant="outline" disabled={busy} onClick={() => void check()}>Retry connection check</AppButton>}>{error}</Banner>}
  </section>;
}

export function GitHubTaskActions({ task, onIntent, onAdopt }: {
  task: AgentTask; onIntent: (input: { owner: string; name: string; description: string; visibility: "private" | "public" }) => Promise<boolean>;
  onAdopt: (access: "read" | "edit", fullName?: string) => Promise<boolean>;
}) {
  const [owner, setOwner] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [access, setAccess] = useState<"read" | "edit">("read");
  const [busy, setBusy] = useState(false);
  const outcomes = task.githubCreatedRepositories ?? (task.githubCreatedRepository ? [task.githubCreatedRepository] : []);
  const [selected, setSelected] = useState("");
  const created = outcomes.find(item => item.fullName === selected) ?? outcomes.at(-1);
  return <section className="agent-setup-card panel-section github-connection" aria-label="GitHub task actions">
    {created && <>
      <h3>Repository created</h3>
      {outcomes.length > 1 && <SelectField label="Created repository" value={created.fullName}
        onValueChange={setSelected} options={outcomes.map(item => ({ value: item.fullName, label: item.fullName }))} />}
      <a href={created.url} target="_blank" rel="noopener noreferrer">{created.fullName}</a>
      <p>{created.visibility} · Creation has not granted project access. Choose access for this CEO only; the current task's restrictions remain unchanged.</p>
      <SelectField label="Created repository access" value={access} onValueChange={setAccess} disabled={busy}
        options={[{ value: "read", label: "Read" }, { value: "edit", label: "Edit" }]} />
      <AppButton type="button" variant="outline" disabled={busy} onClick={() => {
        setBusy(true); void onAdopt(access, created.fullName).finally(() => setBusy(false));
      }}>Add project with {access === "read" ? "Read" : "Edit"} access</AppButton>
    </>}
    {task.status === "running" && task.repositoryAccess !== "read" && <Disclosure.Root>
      <Disclosure.Trigger>Repository creation intent</Disclosure.Trigger>
      <Disclosure.Panel>
        <p>Optionally authorize these exact details for this task and connected account. This does not create a repository or grant access. Private creation needs no repeat approval; public creation still requires higher-impact approval.</p>
        <form onSubmit={event => {
          event.preventDefault(); setBusy(true);
          void onIntent({ owner, name, description, visibility }).finally(() => setBusy(false));
        }}>
          <label>Owner<Input value={owner} onChange={event => setOwner(event.target.value)} required maxLength={39} disabled={busy} /></label>
          <label>Repository name<Input value={name} onChange={event => setName(event.target.value)} required maxLength={100} disabled={busy} /></label>
          <label>Description<Input value={description} onChange={event => setDescription(event.target.value)} maxLength={350} disabled={busy} /></label>
          <SelectField label="Repository visibility" value={visibility} onValueChange={setVisibility} disabled={busy}
            options={[{ value: "private", label: "Private" }, { value: "public", label: "Public" }]} />
          <AppButton type="submit" disabled={busy || !!task.githubCreateIntent?.consumed &&
            task.githubCreateIntent.input.owner.toLowerCase() === owner.toLowerCase() &&
            task.githubCreateIntent.input.name.toLowerCase() === name.toLowerCase()}>Save exact task intent</AppButton>
        </form>
        {task.githubCreateIntent && <p role="status">{task.githubCreateIntent.consumed ? "Intent consumed. Inspect GitHub before any retry." :
          `Authorized ${task.githubCreateIntent.input.owner}/${task.githubCreateIntent.input.name} (${task.githubCreateIntent.input.visibility}) as ${task.githubCreateIntent.login} for this task only.`}</p>}
      </Disclosure.Panel>
    </Disclosure.Root>}
  </section>;
}
