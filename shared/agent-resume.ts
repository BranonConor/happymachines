import { organizationRoles, type OrganizationRole } from "./organization-roles";

export type ResumeRoleChange = { at: number; from: OrganizationRole | null; to: OrganizationRole | null };
export type ResumeCompletion = { workId: string; taskId: string; at: number; role: OrganizationRole | null };
export type AgentResume = {
  personaId: string;
  creationOrdinal: number | null;
  roleChanges: ResumeRoleChange[];
  completions: ResumeCompletion[];
};
export type ResumeLedger = { nextOrdinal: number | null; agents: AgentResume[] };

export function newResumeLedger(existingIds: readonly string[], completeHistory: boolean): ResumeLedger {
  return { nextOrdinal: completeHistory ? 1 : null, agents: existingIds.map(personaId =>
    ({ personaId, creationOrdinal: null, roleChanges: [], completions: [] })) };
}

export function resumeLevel(resume: AgentResume): number {
  const xp = resume.completions.reduce((total, item) => total + 10 + (item.role ? 2 : 0), 0);
  return Math.min(99, Math.floor(xp / 100));
}

export function resumeRoles(agents: readonly { personaId?: string; id: string; archived?: boolean }[],
  personas: readonly { id: string; teamMemberIds?: string[] }[]): Map<string, OrganizationRole | undefined> {
  const active = new Set(agents.filter(agent => !agent.archived).map(agent => agent.personaId ?? agent.id));
  return organizationRoles(personas.filter(persona => active.has(persona.id)).map(persona =>
    ({ id: persona.id, memberIds: persona.teamMemberIds })));
}

export function recordRoleChanges(ledger: ResumeLedger, before: ReadonlyMap<string, OrganizationRole | undefined>,
  after: ReadonlyMap<string, OrganizationRole | undefined>, at: number): void {
  for (const resume of ledger.agents) {
    if (!before.has(resume.personaId) || !after.has(resume.personaId)) continue;
    const from = before.get(resume.personaId) ?? null, to = after.get(resume.personaId) ?? null;
    if (from !== to) resume.roleChanges.push({ at, from, to });
  }
}

export function validateResumeLedger(ledger: ResumeLedger, personaIds: readonly string[]): void {
  const roles = new Set([null, "Manager", "Director", "VP", "Chief Executive Orchestrator (C.E.O.)"]);
  const ids = new Set<string>(), ordinals = new Set<number>(), work = new Set<string>();
  const validTime = (at: number) => Number.isSafeInteger(at) && at > 0 && at <= Date.now();
  if (!ledger || !Array.isArray(ledger.agents) ||
    ledger.nextOrdinal !== null && (!Number.isSafeInteger(ledger.nextOrdinal) || ledger.nextOrdinal < 1)) {
    throw new Error("Saved resume ledger is invalid; state was not changed.");
  }
  for (const resume of ledger.agents) {
    if (!resume || typeof resume.personaId !== "string" || ids.has(resume.personaId) || !personaIds.includes(resume.personaId) ||
      !Array.isArray(resume.roleChanges) || !Array.isArray(resume.completions) ||
      resume.creationOrdinal !== null && (!Number.isSafeInteger(resume.creationOrdinal) || resume.creationOrdinal < 1 ||
        ledger.nextOrdinal === null || resume.creationOrdinal >= ledger.nextOrdinal || ordinals.has(resume.creationOrdinal))) {
      throw new Error("Saved resume identity is invalid; state was not changed.");
    }
    ids.add(resume.personaId);
    if (resume.creationOrdinal !== null) ordinals.add(resume.creationOrdinal);
    for (const change of resume.roleChanges) if (!change || !validTime(change.at) ||
      !roles.has(change.from) || !roles.has(change.to) || change.from === change.to) {
      throw new Error("Saved resume role history is invalid; state was not changed.");
    }
    for (const completion of resume.completions) {
      if (!completion || !validTime(completion.at) || typeof completion.workId !== "string" || !completion.workId ||
        typeof completion.taskId !== "string" || !completion.taskId || !roles.has(completion.role) || work.has(completion.workId)) {
        throw new Error("Saved resume work history is invalid; state was not changed.");
      }
      work.add(completion.workId);
    }
  }
  if (ids.size !== personaIds.length || ledger.nextOrdinal !== null && ordinals.size !== ledger.nextOrdinal - 1) {
    throw new Error("Saved resume ledger is incomplete; state was not changed.");
  }
}
