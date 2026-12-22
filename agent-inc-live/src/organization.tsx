import { ContractorList, type Contractor } from "./contractors";
import type { Agent, Meeting } from "../../server/types";
import { teamRapport } from "../../shared/team-rapport";
import { Button } from "./components/ui/button";
import { Settings2Icon, UsersIcon } from "lucide-react";
import "./organization.css";

export type OrganizationMember = {
  id: string; sessionId: string; name: string; title: string; portrait: string;
  phase: Agent["phase"]; memberIds?: string[]; contractors: Contractor[];
};

export function Organization({ members, meetings, open, manage }: {
  members: OrganizationMember[]; meetings: readonly Meeting[];
  open: (sessionId: string) => void; manage: (sessionId: string) => void;
}) {
  const byId = new Map(members.map(member => [member.id, member]));
  const teams = members.filter(member => member.memberIds !== undefined);
  const assigned = new Set(teams.flatMap(member => member.memberIds ?? []));
  const independent = members.filter(member => !assigned.has(member.id) && !teams.includes(member));

  function person(member: OrganizationMember, description?: string) {
    return <button className="org-person" type="button" onClick={() => open(member.sessionId)}
      aria-label={`Open ${member.name}'s conversation`}>
      <img src={member.portrait} alt="" width="32" height="32" />
      <span><strong>{member.name}</strong><small>{description || member.title || "Agent"}</small></span>
      <span className="org-status" data-phase={member.phase}>{member.phase}</span>
    </button>;
  }

  return <section className="org-chart" aria-label="Organization chart">
    <div className="org-ceo"><UsersIcon aria-hidden="true" size={18} />
      <span><strong>Your office</strong><small>{members.length} {members.length === 1 ? "agent" : "agents"} · {teams.length} {teams.length === 1 ? "team" : "teams"}</small></span>
    </div>
    {teams.map(manager => <article className="org-team" key={manager.id}>
      <div className="org-manager">{person(manager, manager.title || "Manager")}
        <Button size="icon-sm" variant="ghost" onClick={() => manage(manager.sessionId)}
          aria-label={`Edit ${manager.name}'s team`}><Settings2Icon /></Button>
      </div>
      <ContractorList contractors={manager.contractors} />
      {manager.memberIds?.length === 0 && <p className="org-notice">
        No teammates selected. New automatic assignments are paused.
      </p>}
      {!!manager.memberIds?.some(id => !byId.has(id)) && <p className="org-notice">
        Some saved teammates are no longer active. Edit this team to review them.
      </p>}
      <ul className="org-reports" aria-label={`${manager.name}'s direct reports`}>
        {(manager.memberIds ?? []).flatMap(id => {
          const teammate = byId.get(id);
          if (!teammate) return [];
          const rapport = teamRapport(meetings, manager.id, id);
          return [<li key={id}><div className="org-manager">{person(teammate)}
            <Button size="icon-sm" variant="ghost" onClick={() => manage(teammate.sessionId)}
              aria-label={`Configure ${teammate.name}'s team`}><Settings2Icon /></Button>
          </div>
            {rapport.completedHandoffs > 0 && <div className="org-rapport" title={`${rapport.acceptedReviews} accepted reviews`}>
              {rapport.completedHandoffs} completed {rapport.completedHandoffs === 1 ? "handoff" : "handoffs"}
              {rapport.acceptedReviews > 0 && ` · ${rapport.acceptedReviews} accepted`}
            </div>}
            <ContractorList contractors={teammate.contractors} />
          </li>];
        })}
      </ul>
    </article>)}
    {!!independent.length && <div className="org-independent">
      <h3>Independent agents</h3>
      {independent.map(member => <div key={member.id}>
        <div className="org-manager">{person(member)}
          <Button size="icon-sm" variant="ghost" onClick={() => manage(member.sessionId)}
            aria-label={`Configure ${member.name}'s team`}><Settings2Icon /></Button>
        </div>
        <ContractorList contractors={member.contractors} />
      </div>)}
    </div>}
    {members.some(member => member.memberIds === undefined) && <p className="org-notice">
      Agents with office-wide delegation can assign eligible coworkers across the office. Configure a team to limit that access.
    </p>}
  </section>;
}
