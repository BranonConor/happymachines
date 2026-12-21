import type { AgentTask, AgentTraceStep } from "../../server/types";

export type Contractor = { id: string; status: AgentTraceStep["status"]; startedAt: number };

/** Provider-native delegation has a durable tool trace, independent of office personas. */
export function contractorsFor(tasks: readonly AgentTask[], agentId: string): Contractor[] {
  const relevant = tasks.filter(task => task.agentId === agentId && task.trace.some(step => step.toolName?.toLowerCase() === "task"));
  // Include current work and the most recent contractor-bearing turn for context.
  const recent = relevant.filter(task => task.status === "running" || task === relevant.at(-1));
  const result = new Map<string, Contractor>();
  for (const task of recent) {
    for (const step of task.trace) {
      if (step.toolName?.toLowerCase() !== "task") continue;
      const id = `${task.id}:${step.toolCallId ?? step.id}`;
      result.set(id, {
        id, startedAt: step.startedAt,
        status: task.status !== "running" && step.status === "running" ? "unknown" : step.status,
      });
    }
  }
  return [...result.values()];
}

const statusLabel: Record<Contractor["status"], string> = {
  running: "Working", done: "Finished", error: "Failed", cancelled: "Stopped", unknown: "Unconfirmed",
};

export function ContractorList({ contractors }: { contractors: readonly Contractor[] }) {
  if (!contractors.length) return null;
  const active = contractors.filter(contractor => contractor.status === "running").length;
  return <details className="org-contractors">
    <summary><span>Contractors</span><small>{active ? `${active} working · ${contractors.length} total` : `${contractors.length} recent`}</small></summary>
    <ul>
      {contractors.map((contractor, index) => <li key={contractor.id}>
        <span className="contractor-indicator" data-status={contractor.status} aria-hidden="true" />
        <span>Contractor {index + 1}</span><small>{statusLabel[contractor.status]}</small>
      </li>)}
    </ul>
  </details>;
}
