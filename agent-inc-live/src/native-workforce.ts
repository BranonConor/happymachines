import type { AgentTask, Assignment } from "../../server/types";
import { agentName } from "./room";
import type { WorkstationActorProjection } from "./world-projection";

export type ObservedEmployee = {
  id: string;
  name: string;
  startedAt: number;
};

/**
 * Codex's adapter gives observed worker threads a distinct trace ID. Other
 * task-shaped tool calls do not establish an individual worker identity.
 */
export function observedCodexEmployees(
  ceo: { id: string; sessionId: string; assignmentId?: string } | undefined,
  assignments: readonly Assignment[],
  tasks: readonly AgentTask[],
): ObservedEmployee[] {
  if (!ceo?.assignmentId) return [];
  const assignment = assignments.find(item => item.id === ceo.assignmentId && item.sessionId === ceo.sessionId);
  if (assignment?.modelProfile?.engine !== "chatgpt-plan") return [];
  const employees = new Map<string, ObservedEmployee>();
  for (const task of tasks) {
    if (task.agentId !== ceo.id || task.assignmentId !== ceo.assignmentId || task.status !== "running") continue;
    for (const step of task.trace) {
      if (step.status !== "running" || step.toolName !== "task" || !step.toolCallId?.startsWith("codex-contractor:")) continue;
      const threadId = step.toolCallId.slice("codex-contractor:".length);
      if (!/^[\w-]{1,100}$/.test(threadId)) continue;
      const id = `codex:${ceo.sessionId}:${threadId}`;
      const existing = employees.get(id);
      if (!existing || step.startedAt < existing.startedAt) {
        employees.set(id, { id, name: agentName(id), startedAt: step.startedAt });
      }
    }
  }
  return [...employees.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** Place observed workers in unused seats without modifying harness records. */
export function projectObservedEmployees(
  workstations: readonly WorkstationActorProjection[],
  employees: readonly ObservedEmployee[],
  previousSlots: ReadonlyMap<string, number>,
): { workstations: WorkstationActorProjection[]; slots: Map<string, number>; unplaced: number } {
  const available = new Set(workstations.filter(station => !station.actor).map(station => station.slot));
  const slots = new Map<string, number>();
  for (const employee of employees) {
    const previous = previousSlots.get(employee.id);
    if (previous !== undefined && available.delete(previous)) slots.set(employee.id, previous);
  }
  for (const employee of employees) {
    if (slots.has(employee.id)) continue;
    const slot = [...available].sort((a, b) => a - b)[0];
    if (slot === undefined) break;
    available.delete(slot);
    slots.set(employee.id, slot);
  }
  const bySlot = new Map(employees.flatMap(employee => {
    const slot = slots.get(employee.id);
    return slot === undefined ? [] : [[slot, employee] as const];
  }));
  return {
    workstations: workstations.map(station => {
      const employee = bySlot.get(station.slot);
      return employee ? { ...station, actor: { key: employee.id, name: employee.name,
        sessionTitle: "Native subagent", status: "tool", activity: "Delegated work",
        helper: true, updatedAt: employee.startedAt } } : station;
    }),
    slots,
    unplaced: employees.length - slots.size,
  };
}
