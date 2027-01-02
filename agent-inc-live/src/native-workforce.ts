import type { AgentTask, NativeWorker } from "../../server/types";
import { agentName } from "./room";
import type { WorkstationActorProjection } from "./world-projection";

export type ObservedEmployee = {
  id: string;
  name: string;
  startedAt: number;
  updatedAt: number;
  status: "starting" | "working" | "completed";
};

export function nativeEmployeeId(worker: Pick<NativeWorker, "provider" | "sessionId" | "workerId">): string {
  return `${worker.provider}:${worker.sessionId}:${worker.workerId}`;
}

/**
 * Only provider-normalized worker observations establish individual identity.
 */
export function observedCodexEmployees(
  ceo: { id: string; sessionId: string; assignmentId?: string } | undefined,
  workers: readonly NativeWorker[],
  tasks: readonly AgentTask[],
): ObservedEmployee[] {
  if (!ceo?.assignmentId) return [];
  const activeTaskIds = new Set(tasks.filter(task => task.agentId === ceo.id &&
    task.assignmentId === ceo.assignmentId && task.status === "running").map(task => task.id));
  return workers.flatMap(worker => {
    if (worker.provider !== "codex" || worker.agentId !== ceo.id || worker.sessionId !== ceo.sessionId ||
      (worker.status !== "working" && worker.status !== "starting" && worker.status !== "completed") ||
      !activeTaskIds.has(worker.taskId)) return [];
    const id = nativeEmployeeId(worker);
    return [{ id, name: agentName(id), startedAt: worker.firstObservedAt, updatedAt: worker.updatedAt, status: worker.status }];
  }).sort((a, b) => a.id.localeCompare(b.id));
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
        sessionTitle: employee.status === "completed" ? "Native subagent · availability unconfirmed" : "Native subagent",
        status: employee.status === "starting" ? "thinking" : employee.status === "completed" ? "idle" : "tool",
        activity: employee.status === "starting" ? "Starting delegated work" :
          employee.status === "completed" ? "Assignment finished; availability unconfirmed" : "Delegated work",
        ...(employee.status === "completed" ? { idleSince: employee.updatedAt, availabilityUnconfirmed: true } : {}),
        helper: true, updatedAt: employee.startedAt } } : station;
    }),
    slots,
    unplaced: employees.length - slots.size,
  };
}
