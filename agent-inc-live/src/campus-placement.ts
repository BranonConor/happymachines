import { companyHomeDepartment, inferredOrganizationProfile, isDepartmentId, type CompanyCapability, type DepartmentId } from "../../shared/company-organization";
import type { WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";

export const COMPANY_CAMPUS_ID = "happymachines.company-campus";
export const LIVING_COMPANY_ID = "happymachines.living-company";

export function isCompanyCampus(id: string): boolean {
  return id === COMPANY_CAMPUS_ID || id === LIVING_COMPANY_ID;
}

/** Presentation destinations, not saved desk assignments or execution permissions. */
export type CampusSeat = {
  id: string;
  departmentId?: DepartmentId;
  ceoOnly?: boolean;
};

export type CampusResident = {
  id: string;
  sessionId: string;
  logicalSlot: number;
  homeDepartmentId?: DepartmentId;
};

export type CampusPlacement = {
  agentId: string;
  sessionId: string;
  logicalSlot: number;
  seatId: string;
  reason: "ceo" | "home" | "overflow";
};

export type CampusRoomSnapshot = {
  ceoAgentId?: string;
  agents: readonly { id: string; sessionId: string; personaId?: string; deskIndex: number | null; archived: boolean }[];
  personas?: readonly { id: string; homeDepartmentId?: DepartmentId; capabilities?: CompanyCapability[];
    profile: { specialties: readonly string[] } }[];
};

/** Legacy application-managed coworkers remain in room history, not the native workforce. */
export function livingCompanyManagedAgents<T extends { id: string }>(
  agents: readonly T[], ceoAgentId: string | undefined,
): T[] {
  return ceoAgentId ? agents.filter(agent => agent.id === ceoAgentId) : [];
}

/** Project actual agent and persona records without treating capability as department ownership. */
export function campusResidentsFromRoom(room: CampusRoomSnapshot, livingCompany = false): CampusResident[] {
  const personas = new Map((room.personas ?? []).map(persona => [persona.id, persona]));
  return room.agents.flatMap(agent => {
    if (agent.archived || agent.deskIndex === null) return [];
    const persona = agent.personaId ? personas.get(agent.personaId) : undefined;
    return [{
      id: agent.id, sessionId: agent.sessionId, logicalSlot: agent.deskIndex,
      homeDepartmentId: persona ? livingCompany ? companyHomeDepartment(persona) : inferredOrganizationProfile(persona).departmentId : undefined,
    }];
  });
}

/** Translate durable agent slots to physical scene slots for this campus only. */
export function companyCampusSlots(
  room: CampusRoomSnapshot,
  environment: WorldEnvironmentDefinition,
  previousSlots: ReadonlyMap<string, number> = new Map(),
): Map<string, number> {
  if (!isCompanyCampus(environment.id) || !environment.campus) {
    throw new Error("Company campus seat mapping requires the company campus environment.");
  }
  const zoneByDesk = new Map(environment.campus.zones.flatMap(zone =>
    zone.workstationIds.map(id => [id, zone] as const)));
  const seats: CampusSeat[] = environment.desks.map(desk => {
    const zone = zoneByDesk.get(desk.id);
    if (!zone) throw new Error(`Campus desk ${desk.id} has no zone.`);
    return { id: desk.id, ceoOnly: zone.id === "ceo-office",
      departmentId: zone.id === "ceo-office" ? undefined : zone.departmentIds[0] };
  });
  const residents = campusResidentsFromRoom(room, environment.id === LIVING_COMPANY_ID);
  const seatBySlot = new Map(environment.desks.map(desk => [desk.slot, desk.id]));
  const previous = residents.flatMap(resident => {
    const slot = previousSlots.get(resident.id);
    const seatId = slot === undefined ? undefined : seatBySlot.get(slot);
    return seatId === undefined ? [] : [{
      agentId: resident.id, sessionId: resident.sessionId, logicalSlot: resident.logicalSlot,
      seatId, reason: "overflow" as const,
    }];
  });
  const result = placeCampusResidents(residents, seats, room.ceoAgentId, previous);
  if (result.unplaced.length) throw new Error(`Company campus has no seat for ${result.unplaced.length} active agent(s).`);
  const slotBySeat = new Map(environment.desks.map(desk => [desk.id, desk.slot]));
  return new Map(result.placed.map(item => {
    const slot = slotBySeat.get(item.seatId);
    if (slot === undefined) throw new Error(`Campus seat ${item.seatId} has no scene slot.`);
    return [item.agentId, slot];
  }));
}

/**
 * Assign presentation seats without mutating saved desk slots.
 * Seat shortage is explicit; an unplaced resident is never dropped silently.
 */
export function placeCampusResidents(
  residents: readonly CampusResident[],
  seats: readonly CampusSeat[],
  ceoAgentId: string | undefined,
  previous: readonly CampusPlacement[] = [],
): { placed: CampusPlacement[]; unplaced: CampusResident[] } {
  if (new Set(seats.map(seat => seat.id)).size !== seats.length ||
      seats.some(seat => !seat.id || (seat.departmentId !== undefined && !isDepartmentId(seat.departmentId)))) {
    throw new Error("Campus seats require unique IDs and valid departments.");
  }
  if (new Set(residents.map(resident => resident.id)).size !== residents.length ||
      new Set(residents.map(resident => resident.sessionId)).size !== residents.length ||
      new Set(residents.map(resident => resident.logicalSlot)).size !== residents.length ||
      residents.some(resident => !resident.id || !resident.sessionId ||
        !Number.isSafeInteger(resident.logicalSlot) || resident.logicalSlot < 0 ||
        (resident.homeDepartmentId !== undefined && !isDepartmentId(resident.homeDepartmentId)))) {
    throw new Error("Campus residents require unique identities, sessions, valid departments and logical slots.");
  }
  if (seats.filter(seat => seat.ceoOnly).length > 1) throw new Error("Only one CEO seat may be reserved.");
  const compareIds = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
  const sortedResidents = [...residents].sort((a, b) => compareIds(a.id, b.id));
  const sortedSeats = [...seats].sort((a, b) => compareIds(a.id, b.id));
  const free = new Map(sortedSeats.map(seat => [seat.id, seat]));
  const previousById = new Map(previous.map(item => [item.agentId, item.seatId]));
  const placed: CampusPlacement[] = [];
  const remaining = new Map(sortedResidents.map(resident => [resident.id, resident]));
  const assign = (resident: CampusResident, seat: CampusSeat, reason: CampusPlacement["reason"]) => {
    placed.push({ agentId: resident.id, sessionId: resident.sessionId, logicalSlot: resident.logicalSlot, seatId: seat.id, reason });
    remaining.delete(resident.id);
    free.delete(seat.id);
  };
  const ceo = ceoAgentId ? remaining.get(ceoAgentId) : undefined;
  const ceoSeat = sortedSeats.find(seat => seat.ceoOnly);
  if (ceo && ceoSeat) assign(ceo, ceoSeat, "ceo");
  // Give all matching homes priority over overflow, retaining compatible
  // previous seats to avoid visual reshuffling on reordered snapshots.
  for (const retain of [true, false]) {
    for (const resident of sortedResidents) {
      if (!remaining.has(resident.id) || !resident.homeDepartmentId) continue;
      const compatible = (seat: CampusSeat) => !seat.ceoOnly && seat.departmentId === resident.homeDepartmentId;
      const old = free.get(previousById.get(resident.id) ?? "");
      const seat = retain ? (old && compatible(old) ? old : undefined) : [...free.values()].find(compatible);
      if (seat) assign(resident, seat, "home");
    }
  }
  for (const retain of [true, false]) {
    for (const resident of sortedResidents) {
      if (!remaining.has(resident.id)) continue;
      const old = free.get(previousById.get(resident.id) ?? "");
      const seat = retain ? (old && !old.ceoOnly ? old : undefined) : [...free.values()].find(candidate => !candidate.ceoOnly);
      if (seat) assign(resident, seat, "overflow");
    }
  }
  return { placed: placed.sort((a, b) => a.logicalSlot - b.logicalSlot), unplaced: [...remaining.values()] };
}
