import { useCallback, useEffect, useRef, useState } from "react";
import { AppButton, Disclosure, SelectField } from "./controls";
import { Banner } from "./components/ui/banner";
import { Input } from "./components/ui/input";
import type { AgentTask, Review, Agent } from "../../server/types";
import type { GitHubStatus } from "../../server/github-actions";
import { canSetGitHubIntent } from "./github-task-actions";

export function GitHubTaskMessage({ task, request, review, fetcher, onDismiss, onRecover, onDecision, onIntent, onAdopt }: {
  task: AgentTask; request?: Agent["githubConnectionRequest"]; review?: Review; fetcher: typeof fetch;
  onDismiss: () => void; onRecover: () => void; onDecision: (allow: boolean) => void;
  onIntent: (input: { owner: string; name: string; description: string; visibility: "private" | "public" }) => Promise<boolean>;
  onAdopt: (access: "read" | "edit", fullName?: string) => Promise<boolean>;
}) {
  return <>
    {request?.taskId === task.id && <GitHubConnection requested fetcher={fetcher} requestStatus={request.status}
      recoveryRequired={request.recoveryRequired} onDismiss={onDismiss}
      onRecover={task.status === "interrupted" ? onRecover : undefined} />}
    {review && <section className="github-connection" aria-label="GitHub action approval">
      <h3>Allow this GitHub action?</h3>
      <pre>{review.detail}</pre>
      <AppButton type="button" variant="outline" onClick={() => onDecision(false)}>Deny</AppButton>
      <AppButton type="button" onClick={() => onDecision(true)}>Allow once</AppButton>
    </section>}
    {(canSetGitHubIntent(task) || task.githubCreateIntent || task.githubCreatedRepository || task.githubCreatedRepositories?.length) &&
      <GitHubTaskActions task={task} onIntent={onIntent} onAdopt={onAdopt} />}
  </>;
}

export function GitHubConnection({ fetcher, requested = false, requestStatus, onDismiss, recoveryRequired, onRecover }: {
  fetcher: typeof fetch; requested?: boolean; requestStatus?: string; onDismiss?: () => void;
  recoveryRequired?: boolean; onRecover?: () => void;
}) {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState<{ attemptId: string; userCode: string; verificationUri: string;
    expiresAt: number; intervalSeconds: number } | null>(null);
  const owner = useRef("");
  const pending = useRef("");
  const mounted = useRef(false);
  const generation = useRef(0);
  const read = useCallback(async (path: string, method = "GET") => {
    const response = await fetcher(path, method === "GET" ? { cache: "no-store" } : {
      method, headers: { "content-type": "application/json" }, body: "{}" });
    const value = await response.json() as GitHubStatus & { error?: string };
    if (!response.ok || typeof value.status !== "string" || typeof value.message !== "string") {
      throw new Error(value.error ?? "Could not load GitHub connection status.");
    }
    return value;
  }, [fetcher]);
  const deviceRequest = useCallback(async (path: string, id: string, keepalive = false) => {
    const response = await fetcher(`/api/connections/github/${path}`, {
      method: "POST", headers: { "content-type": "application/json" }, keepalive,
      body: JSON.stringify({ browserId: owner.current, attemptId: id, ...(path === "start" ? { repositoryConsent: true } : {}) })
    });
    const value = await response.json() as { error?: string; status?: string; retryAfterMs?: number;
      attemptId?: string; userCode?: string; verificationUri?: string; expiresAt?: number; intervalSeconds?: number };
    if (!response.ok) throw new Error(value.error ?? "Could not connect GitHub.");
    return value;
  }, [fetcher]);
  useEffect(() => {
    mounted.current = true;
    owner.current = crypto.randomUUID();
    const cancel = () => {
      if (pending.current) void deviceRequest("cancel", pending.current, true).catch(() => {
        console.error("GitHub sign-in cancellation could not be confirmed. The attempt will expire.");
      });
    };
    window.addEventListener("pagehide", cancel);
    return () => {
      mounted.current = false; generation.current++;
      window.removeEventListener("pagehide", cancel); cancel();
    };
  }, [deviceRequest]);
  useEffect(() => {
    let active = true;
    void read("/api/connections/github/status").then(value => { if (active) setStatus(value); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "GitHub status failed."); });
    return () => { active = false; };
  }, [read, requestStatus]);
  useEffect(() => {
    if (!attempt) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await deviceRequest("poll", attempt.attemptId);
        if (!active) return;
        if (result.status === "pending") {
          timer = setTimeout(() => void poll(), Math.max(1000, Math.min(60_000, result.retryAfterMs ?? 5000)));
          return;
        }
        if (result.status !== "completed" && result.status !== "cancelled" && result.status !== "failed") {
          throw new Error("GitHub sign-in could not be confirmed. Try again.");
        }
        pending.current = ""; setAttempt(null); setBusy(false);
        if (result.status === "completed") setStatus(await read("/api/connections/github/status"));
        else if (result.status === "failed" || result.error) setError(result.error ?? "Could not connect GitHub.");
      } catch (reason) {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : "Could not connect GitHub.");
        // Retain the reference until cancellation is confirmed; do not start competing attempts.
        setBusy(false);
      }
    };
    timer = setTimeout(() => void poll(), attempt.intervalSeconds * 1000);
    return () => { active = false; clearTimeout(timer); };
  }, [attempt, deviceRequest, read]);
  const connect = async () => {
    const current = ++generation.current;
    const id = crypto.randomUUID(); pending.current = id;
    setBusy(true); setError("");
    try {
      const value = await deviceRequest("start", id);
      if (!mounted.current || current !== generation.current) return;
      if (value.attemptId !== id || typeof value.userCode !== "string" || !/^[A-Za-z0-9-]{4,32}$/.test(value.userCode) ||
        value.verificationUri !== "https://github.com/login/device" ||
        typeof value.expiresAt !== "number" || typeof value.intervalSeconds !== "number") throw new Error("GitHub returned an invalid sign-in request.");
      setAttempt({ attemptId: id, userCode: value.userCode, verificationUri: value.verificationUri,
        expiresAt: value.expiresAt, intervalSeconds: value.intervalSeconds });
    } catch (reason) {
      if (mounted.current && current === generation.current) {
        setError(reason instanceof Error ? reason.message : "Could not connect GitHub.");
        try {
          const cancelled = await deviceRequest("cancel", id);
          if (cancelled.status === "cancelled" || cancelled.status === "failed") pending.current = "";
        } catch { setError("Could not confirm sign-in cancellation. Cancel sign-in before trying again."); }
        setBusy(false);
      }
    }
  };
  const cancelSignIn = async () => {
    generation.current++;
    setError("");
    try {
      const result = await deviceRequest("cancel", pending.current);
      if (result.status === "completed") setStatus(await read("/api/connections/github/status"));
      else if (result.status !== "cancelled") throw new Error(result.error ?? "Could not cancel GitHub sign-in.");
      if (result.error) setError(result.error);
      pending.current = ""; setAttempt(null); setBusy(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not cancel GitHub sign-in."); }
  };
  const check = async () => {
    setBusy(true); setError("");
    try {
      const value = await read("/api/connections/github/check", "POST");
      setStatus(value);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not connect GitHub."); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    setBusy(true); setError("");
    try { setStatus(await read("/api/connections/github/disconnect", "POST")); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not disconnect GitHub."); }
    finally { setBusy(false); }
  };
  return <section className={requested ? "github-connection" : "agent-setup-card panel-section github-connection"}
    aria-label={requested ? "CEO GitHub connection request" : "GitHub integration"}>
    <h3>GitHub{status?.login ? ` · ${status.login}` : ""}</h3>
    {status?.status !== "connected" && <p>GitHub will ask for access to your public and private repositories. Task approvals still apply.</p>}
    <p role="status">{attempt ? "Waiting for GitHub approval…" : busy ? "Connecting GitHub…" :
      status?.status === "connected" ? "GitHub connected." : status?.status === "disconnected" ? "GitHub disconnected." :
      status?.status === "expired" ? "GitHub access expired. Connect again." : "Connect GitHub to continue."}</p>
    {status?.status === "connected" ? <AppButton type="button" variant="outline" disabled={busy}
      onClick={() => void disconnect()}>Disconnect GitHub</AppButton> :
      !attempt && !pending.current && <AppButton type="button" disabled={busy || requestStatus === "cancelled"} onClick={() => void connect()}>Connect GitHub</AppButton>}
    {(attempt || pending.current) && <div className="github-connected-account">
      {attempt && <>
        <p>Enter code <strong>{attempt.userCode}</strong> on GitHub.</p>
        <a href={attempt.verificationUri} target="_blank" rel="noopener noreferrer">Open GitHub</a>
      </>}
      <AppButton type="button" variant="ghost" onClick={() => void cancelSignIn()}>Cancel sign-in</AppButton>
    </div>}
    {requested && onDismiss && !busy && !attempt && (requestStatus !== "connected" || recoveryRequired) && requestStatus !== "cancelled" &&
      <AppButton type="button" variant="ghost" disabled={busy} onClick={onDismiss}>Cancel GitHub request</AppButton>}
    {requestStatus === "cancelled" && <Banner variant="info">Cancelled. Your task will not continue.</Banner>}
    {recoveryRequired && <Banner variant="info">
      This task was interrupted. Review its progress before resuming.
      {status?.status === "connected" && onRecover && requestStatus !== "cancelled" &&
        <AppButton type="button" variant="outline" disabled={busy} onClick={onRecover}>Resume linked task</AppButton>}
    </Banner>}
    {error && <Banner variant="error" actions={!attempt && !pending.current && <AppButton type="button" variant="outline" disabled={busy}
      onClick={() => void connect()}>Try again</AppButton>}>{attempt || pending.current ?
        "Couldn’t connect GitHub. Cancel sign-in, then try again." : "Couldn’t connect GitHub. Try again."}
      <Disclosure.Root><Disclosure.Trigger>Details</Disclosure.Trigger><Disclosure.Panel>
        <p>{error}</p><a href="https://github.com/settings/applications" target="_blank" rel="noopener noreferrer">Manage GitHub access</a>
      </Disclosure.Panel></Disclosure.Root>
    </Banner>}
    {!attempt && !busy && <Disclosure.Root><Disclosure.Trigger>Connection details</Disclosure.Trigger><Disclosure.Panel>
      <p>{status?.message ?? "Browser consent connects GitHub independently of your model provider."}</p>
      <AppButton type="button" variant="outline" disabled={requestStatus === "cancelled"} onClick={() => void check()}>Check existing connection</AppButton>
      <a href="https://github.com/settings/applications" target="_blank" rel="noopener noreferrer">Manage GitHub access</a>
    </Disclosure.Panel></Disclosure.Root>}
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
  return <section className="github-connection" aria-label="GitHub task actions">
    {created && <>
      <h3>Repository created</h3>
      {outcomes.length > 1 && <SelectField label="Created repository" value={created.fullName}
        onValueChange={setSelected} options={outcomes.map(item => ({ value: item.fullName, label: item.fullName }))} />}
      <a href={created.url} target="_blank" rel="noopener noreferrer">{created.fullName}</a>
      <p>{created.visibility} · Not yet added as a project. Choose access for this CEO only.</p>
      <SelectField label="Created repository access" value={access} onValueChange={setAccess} disabled={busy}
        options={[{ value: "read", label: "Read" }, { value: "edit", label: "Edit" }]} />
      <AppButton type="button" variant="outline" disabled={busy} onClick={() => {
        setBusy(true); void onAdopt(access, created.fullName).finally(() => setBusy(false));
      }}>Add project with {access === "read" ? "Read" : "Edit"} access</AppButton>
    </>}
    {canSetGitHubIntent(task) && <Disclosure.Root>
      <Disclosure.Trigger>Repository creation intent</Disclosure.Trigger>
      <Disclosure.Panel>
        <p>Authorize these exact details for this task only. Saving does not create a repository or grant project access.</p>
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
