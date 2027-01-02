import type { AgentTask, NativeWorker } from "../../server/types";
import { agentName } from "./room";
import type { WorkstationActorProjection } from "./world-projection";

export type ObservedEmployee = {
  id: string;
  name: string;
  startedAt: number;
  updatedAt: number;
  status: "starting" | "working" | "completed" | "unknown" | "failed" | "interrupted" | "departing";
  departureEndsAt?: number;
  staleAt?: number;
};

export const DEPARTURE_PRESENTATION_MS = 3_000;
export const UNCONFIRMED_PRESENTATION_MS = 60_000;

/** Animate only a release observed while this scene was already displaying the worker. */
export function updateEmployeeDepartures(
  previous: readonly ObservedEmployee[], current: readonly ObservedEmployee[],
  departures: readonly ObservedEmployee[], workers: readonly NativeWorker[],
  visibleSlots: ReadonlyMap<string, number>, now: number, enabled: boolean,
): ObservedEmployee[] {
  if (!enabled) return [];
  const active = new Set(current.map(employee => employee.id));
  const released = new Set(workers.filter(worker => worker.status === "released").map(nativeEmployeeId));
  const retained = departures.filter(employee =>
    !active.has(employee.id) && released.has(employee.id) && (employee.departureEndsAt ?? 0) > now);
  const retainedIds = new Set(retained.map(employee => employee.id));
  for (const employee of previous) {
    if (!active.has(employee.id) && visibleSlots.has(employee.id) && released.has(employee.id) &&
      !retainedIds.has(employee.id)) {
      retained.push({ ...employee, status: "departing", departureEndsAt: now + DEPARTURE_PRESENTATION_MS });
    }
  }
  return retained;
}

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
  now = Date.now(),
  connected = true,
): ObservedEmployee[] {
  if (!ceo?.assignmentId) return [];
  const taskById = new Map(tasks.filter(task => task.agentId === ceo.id &&
    task.assignmentId === ceo.assignmentId).map(task => [task.id, task]));
  return workers.flatMap(worker => {
    if (worker.provider !== "codex" || worker.agentId !== ceo.id || worker.sessionId !== ceo.sessionId ||
      worker.status === "released") return [];
    const task = taskById.get(worker.taskId);
    if (!task) return [];
    const running = task.status === "running";
    const staleAt = running && connected ? undefined :
      Math.max(worker.updatedAt, running ? worker.updatedAt : task.updatedAt) + UNCONFIRMED_PRESENTATION_MS;
    if (staleAt !== undefined && now >= staleAt) return [];
    const status = (!connected || !running) && (worker.status === "working" || worker.status === "starting")
      ? "unknown" : worker.status;
    const id = nativeEmployeeId(worker);
    return [{ id, name: agentName(id), startedAt: worker.firstObservedAt, updatedAt: worker.updatedAt, status,
      ...(staleAt !== undefined ? { staleAt } : {}) }];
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
  for (const group of [employees.filter(employee => employee.status !== "departing"),
    employees.filter(employee => employee.status === "departing")]) {
    for (const employee of group) {
      const previous = previousSlots.get(employee.id);
      if (previous !== undefined && available.delete(previous)) slots.set(employee.id, previous);
    }
    for (const employee of group) {
      if (slots.has(employee.id)) continue;
      const slot = [...available].sort((a, b) => a - b)[0];
      if (slot === undefined) break;
      available.delete(slot);
      slots.set(employee.id, slot);
    }
  }
  const bySlot = new Map(employees.flatMap(employee => {
    const slot = slots.get(employee.id);
    return slot === undefined ? [] : [[slot, employee] as const];
  }));
  return {
    workstations: workstations.map(station => {
      const employee = bySlot.get(station.slot);
      return employee ? { ...station, actor: { key: employee.id, name: employee.name,
        sessionTitle: employee.status === "departing" ? "Native subagent · released" :
          employee.status !== "starting" && employee.status !== "working" ? "Native subagent · status unconfirmed" : "Native subagent",
        status: employee.status === "starting" ? "thinking" : employee.status === "working" ? "tool" : "idle",
        activity: employee.status === "starting" ? "Starting delegated work" :
          employee.status === "completed" ? "Assignment finished; availability unconfirmed" :
            employee.status === "departing" ? "Released by the runtime" :
              employee.status === "failed" ? "Work reported an error; availability unconfirmed" :
                employee.status === "interrupted" ? "Work interrupted; availability unconfirmed" :
                  employee.status === "unknown" ? "Status unconfirmed" : "Delegated work",
        ...(["completed", "failed", "interrupted", "unknown"].includes(employee.status)
          ? { idleSince: employee.updatedAt, availabilityUnconfirmed: true } : {}),
        ...(employee.status === "departing" ? { departing: true } : {}),
        helper: true, updatedAt: employee.startedAt } } : station;
    }),
    slots,
    unplaced: employees.filter(employee => employee.status !== "departing" && !slots.has(employee.id)).length,
  };
}
