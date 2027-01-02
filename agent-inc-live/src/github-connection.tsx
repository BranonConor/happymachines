import { useCallback, useEffect, useRef, useState } from "react";
import { AppButton, Disclosure, SelectField } from "./controls";
import { Banner } from "./components/ui/banner";
import type { AgentTask, Review, Agent, Message } from "../../server/types";
import type { GitHubStatus } from "../../server/github-actions";

export function GitHubEventMessage({ message, task, request, review, fetcher, onDismiss, onRecover, onDecision, onAdopt }: {
  message: Message; task?: AgentTask; request?: Agent["githubConnectionRequest"]; review?: Review; fetcher: typeof fetch;
  onDismiss: () => void; onRecover: () => void; onDecision: (allow: boolean) => void;
  onAdopt: (access: "read" | "edit", fullName?: string) => Promise<boolean>;
}) {
  const currentConnection = !!task && message.githubAction?.kind === "connection" &&
    (request?.eventId ?? request?.id) === message.githubAction.id && !!request &&
    request.taskId === task.id && request.status !== "cancelled" && (request.status !== "connected" || request.recoveryRequired);
  return <>
    {message.githubAction?.status === "failed" && !currentConnection && message.githubAction.detail &&
      <Disclosure.Root><Disclosure.Trigger>Details</Disclosure.Trigger><Disclosure.Panel>
        <p>{message.githubAction.detail}</p>
      </Disclosure.Panel></Disclosure.Root>}
    {currentConnection && request && task &&
      <GitHubConnection requested fetcher={fetcher} requestStatus={request.status}
      requestId={request.id}
      initialError={message.githubAction?.status === "failed" ? message.githubAction.detail : undefined}
      recoveryRequired={request.recoveryRequired} onDismiss={onDismiss}
      onRecover={task.status === "interrupted" ? onRecover : undefined} />}
    {task?.status === "running" && review && review.id === message.githubAction?.id && <section className="github-connection" aria-label="Action approval">
      <pre>{review.detail}</pre>
      <AppButton type="button" variant="outline" onClick={() => onDecision(false)}>Deny</AppButton>
      <AppButton type="button" onClick={() => onDecision(true)}>Allow once</AppButton>
    </section>}
    {task && message.githubAction?.kind === "repository" && message.githubAction.repository &&
      <GitHubTaskActions task={task} initialSelection={message.githubAction.repository.fullName} onAdopt={onAdopt} />}
    {!task && message.githubAction?.repository && <a href={message.githubAction.repository.url}
      target="_blank" rel="noreferrer">View repository</a>}
  </>;
}

export function GitHubConnection({ fetcher, requested = false, requestStatus, onDismiss, recoveryRequired, onRecover, initialError, requestId }: {
  fetcher: typeof fetch; requested?: boolean; requestStatus?: string; onDismiss?: () => void;
  recoveryRequired?: boolean; onRecover?: () => void;
  initialError?: string;
  requestId?: string;
}) {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError ?? "");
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
      body: JSON.stringify({ browserId: owner.current, attemptId: id, ...(path === "start" ?
        { repositoryConsent: true, ...(requestId ? { requestId } : {}) } : {}) })
    });
    const value = await response.json() as { error?: string; status?: string; retryAfterMs?: number;
      attemptId?: string; userCode?: string; verificationUri?: string; expiresAt?: number; intervalSeconds?: number };
    if (!response.ok) throw new Error(value.error ?? "Could not connect GitHub.");
    return value;
  }, [fetcher, requestId]);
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
    {!requested && <h3>GitHub{status?.login ? ` · ${status.login}` : ""}</h3>}
    {(!requested || busy || attempt) && <p role="status">{attempt ? "Waiting for GitHub approval…" : busy ? "Connecting…" :
      status?.status === "connected" ? "GitHub connected." : status?.status === "disconnected" ? "GitHub disconnected." :
      status?.status === "expired" ? "GitHub access expired. Connect again." : "Connect GitHub to continue."}</p>}
    {status?.status === "connected" ? <AppButton type="button" variant="outline" disabled={busy}
      onClick={() => void disconnect()}>Disconnect GitHub</AppButton> :
      !error && !attempt && !pending.current && <AppButton type="button" disabled={busy || requestStatus === "cancelled"} onClick={() => void connect()}>Connect GitHub</AppButton>}
    {(attempt || pending.current) && <div className="github-connected-account">
      {attempt && <>
        <p>Enter code <strong>{attempt.userCode}</strong> on GitHub.</p>
        <a href={attempt.verificationUri} target="_blank" rel="noopener noreferrer">Open GitHub</a>
      </>}
      <AppButton type="button" variant="ghost" onClick={() => void cancelSignIn()}>Cancel sign-in</AppButton>
    </div>}
    {requested && onDismiss && !busy && !attempt && (requestStatus !== "connected" || recoveryRequired) && requestStatus !== "cancelled" &&
      <AppButton type="button" variant="ghost" disabled={busy} onClick={onDismiss}>Cancel</AppButton>}
    {requestStatus === "cancelled" && <Banner variant="info">Cancelled. Your task will not continue.</Banner>}
    {recoveryRequired && <Banner variant="info">
      This task was interrupted. Review its progress before resuming.
      {status?.status === "connected" && onRecover && requestStatus !== "cancelled" &&
        <AppButton type="button" variant="outline" disabled={busy} onClick={onRecover}>Resume linked task</AppButton>}
    </Banner>}
    {error && <div role="alert" className="github-connection-error">
      {!requested && <p>{attempt || pending.current ? "Couldn’t connect. Cancel sign-in, then retry." : "Couldn’t connect. Try again."}</p>}
      {!attempt && !pending.current && <AppButton type="button" variant="outline" disabled={busy}
        onClick={() => void connect()}>Try again</AppButton>}
      <Disclosure.Root><Disclosure.Trigger>Details</Disclosure.Trigger><Disclosure.Panel>
        <p>{error}</p><a href="https://github.com/settings/applications" target="_blank" rel="noopener noreferrer">Manage GitHub access</a>
      </Disclosure.Panel></Disclosure.Root>
    </div>}
    {!requested && !attempt && !busy && <Disclosure.Root><Disclosure.Trigger>Connection details</Disclosure.Trigger><Disclosure.Panel>
      <p>{status?.message ?? "Browser consent connects GitHub independently of your model provider."}</p>
      <AppButton type="button" variant="outline" disabled={requestStatus === "cancelled"} onClick={() => void check()}>Check existing connection</AppButton>
      <a href="https://github.com/settings/applications" target="_blank" rel="noopener noreferrer">Manage GitHub access</a>
    </Disclosure.Panel></Disclosure.Root>}
  </section>;
}

export function GitHubTaskActions({ task, initialSelection = "", onAdopt }: {
  task: AgentTask; initialSelection?: string;
  onAdopt: (access: "read" | "edit", fullName?: string) => Promise<boolean>;
}) {
  const [access, setAccess] = useState<"read" | "edit">("read");
  const [busy, setBusy] = useState(false);
  const outcomes = task.githubCreatedRepositories ?? (task.githubCreatedRepository ? [task.githubCreatedRepository] : []);
  const [selected, setSelected] = useState(initialSelection);
  const created = outcomes.find(item => item.fullName === selected) ?? outcomes.at(-1);
  return <section className="github-connection" aria-label="GitHub task actions">
    {created && <>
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
  </section>;
}
