import { useState } from "react";
import type { Agent } from "../../server/types";
import { AppButton, SelectField } from "./controls";
import { Input } from "./components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "./components/ui/popover";
import { Button } from "./components/ui/button";

type Props = {
  agent: Agent;
  name: string;
  act: (path: string, body: Record<string, unknown>) => Promise<boolean>;
};

/** Decisions stay attached to their original agent and request, never the CEO. */
export function WorkerAttention({ agent, name, act }: Props) {
  const request = agent.accessRequest;
  const [hint, setHint] = useState(request?.repoHint ?? "");
  const [repository, setRepository] = useState("");
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingHint, setEditingHint] = useState(false);
  const candidates = request?.candidates ?? [];
  const selected = candidates.find(item => item.fullName === repository) ??
    (candidates.length === 1 ? candidates[0] : undefined);
  const run = async (path: string, body: Record<string, unknown>) => {
    setBusy(true);
    try { await act(path, body); } finally { setBusy(false); }
  };
  return <section className="worker-attention" aria-label={`${name} needs attention`}>
    <strong>{name} needs your attention</strong>
    {agent.review && <div role="group" aria-label={`Tool permission request from ${name}`}>
      <p>{agent.review.kind} · {agent.review.tool}</p>
      <pre>{agent.review.detail}</pre>
      <div className="access-actions">
        <AppButton type="button" disabled={busy} onClick={() => void run("decision",
          { agentId: agent.id, id: agent.review!.id, allow: false })}>Deny</AppButton>
        <AppButton type="button" disabled={busy} onClick={() => void run("decision",
          { agentId: agent.id, id: agent.review!.id, allow: true })}>Allow once</AppButton>
      </div>
      <small>Expires in 90 seconds. Inspect the complete request before allowing it; worktrees are not sandboxes.</small>
    </div>}
    {request && <div role="group" aria-label={`Repository access request from ${name}`}>
      <p>{name} requests {request.scope} access: {request.purpose}</p>
      {!request.configuredProject && <form className="access-lookup" onSubmit={event => {
        event.preventDefault();
        setBusy(true);
        void act("access-lookup", { agentId: agent.id, id: request.id, hint: hint.trim() })
          .then(ok => { if (ok) setRepository(""); })
          .finally(() => setBusy(false));
      }}>
        <label className="sr-only" htmlFor={`worker-repo-${agent.id}`}>Repository name or owner/repo for {name}</label>
        <Input id={`worker-repo-${agent.id}`} value={hint} maxLength={150}
          onChange={event => { setHint(event.target.value); setEditingHint(true); }} placeholder="owner/repo" />
        <AppButton type="submit" disabled={busy || !hint.trim() || ["resolving", "cloning"].includes(request.status ?? "")}>Look up</AppButton>
      </form>}
      {candidates.length > 1 && <SelectField id={`worker-candidate-${agent.id}`} label="Repository"
        value={repository} onValueChange={setRepository}
        options={[{ value: "", label: "Select owner/repo…" }, ...candidates.map(item =>
          ({ value: item.fullName, label: `${item.fullName} · ${item.privacy}` }))]} />}
      {selected && <p>{selected.fullName} · {selected.privacy} · {selected.defaultBranch} · {selected.sizeKiB.toLocaleString()} KiB</p>}
      {selected && !request.configuredProject && <label><input type="checkbox" checked={fresh}
        onChange={event => setFresh(event.target.checked)} /> Fetch fresh snapshot</label>}
      {request.progress && <p role="status">{request.progress}</p>}
      {request.error && <p role="alert">{request.error}</p>}
      <div className="access-actions">
        <AppButton type="button" disabled={busy || request.status === "cloning"}
          onClick={() => void run("access-decision", { agentId: agent.id, id: request.id, choice: "deny" })}>Deny</AppButton>
        {([...(request.scope === "read" ? [["persona", "Read for persona"]] : []),
          ...(!request.configuredProject ? [["task", "Read this task"], ["session", "Read this session"]] : []),
          ...(request.scope === "read" ? [["office", "Read for office"]] : [["edit", "Edit access"]])] as const)
          .map(([choice, label]) => <AppButton key={choice} type="button"
            disabled={busy || (editingHint && hint.trim() !== request.repoHint) ||
              !selected || selected.sizeKiB > 100_000 || request.status !== "review"}
            onClick={() => void run("access-decision", { agentId: agent.id, id: request.id, choice,
              repository: selected!.fullName, fresh })}>{label}</AppButton>)}
      </div>
      {selected && <p><small>{selected.url} · {selected.sizeKiB.toLocaleString()} KiB.
        A shallow clone starts only after approval; cached snapshots may be reused for up to 6 hours.
        Remote snapshots exclude local unpushed changes.</small></p>}
      {selected && selected.sizeKiB > 100_000 && <p role="alert">Repository too large to clone (100 MB limit).</p>}
      <p><small>Task and session grants apply only to this coworker. Persona and office grants persist; office read is shared.
        Edit permits routine changes in the assigned branch. Requests expire after 90 seconds; grants do not.
        Worktrees are not sandboxes.</small></p>
    </div>}
    {!request && !agent.review && (agent.phase === "error" || agent.sessionConnection === "paused") && <>
      <p>{agent.activity}</p>
      <Popover>
        <PopoverTrigger render={<Button type="button" size="sm" variant="outline" disabled={busy} />}>Reconnect {name}</PopoverTrigger>
        <PopoverContent side="top" align="start">
          <PopoverTitle>Reconnect {name}?</PopoverTitle>
          <p>Reconnecting may send queued messages and resume eligible team work.</p>
          <AppButton type="button" disabled={busy} onClick={() => void run("retry", { agentId: agent.id })}>Reconnect now</AppButton>
        </PopoverContent>
      </Popover>
    </>}
  </section>;
}
