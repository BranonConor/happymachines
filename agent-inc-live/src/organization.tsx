import { ContractorList, type Contractor } from "./contractors";
import type { Agent, Meeting } from "../../server/types";
import { teamRapport } from "../../shared/team-rapport";
import { Button } from "./components/ui/button";
import { ArrowDownRightIcon, ArrowUpRightIcon, Settings2Icon, UsersIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import "./organization.css";

export type OrganizationMember = {
  id: string; sessionId: string; name: string; title: string; portrait: string;
  phase: Agent["phase"]; memberIds?: string[]; contractors: Contractor[];
};

export function Organization({ members, meetings, open, renderEditor }: {
  members: OrganizationMember[]; meetings: readonly Meeting[];
  open: (sessionId: string) => void; renderEditor: (memberId: string) => ReactNode;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const byId = new Map(members.map(member => [member.id, member]));
  const teams = members.filter(member => member.memberIds !== undefined);
  const officeWide = members.filter(member => member.memberIds === undefined);

  function editButton(member: OrganizationMember, location: string, primary = false) {
    const expanded = editing === location;
    return <Button size={primary ? "sm" : "icon-sm"} variant={primary ? "outline" : "ghost"}
      className="org-edit-team" onClick={() => setEditing(expanded ? null : location)}
      aria-expanded={expanded}
      aria-label={`${primary ? "Edit" : "Configure"} ${member.name}'s team`}>
      <Settings2Icon />{primary && " Edit"}
    </Button>;
  }
  function editor(member: OrganizationMember, location: string) {
    return editing === location && <div className="org-inline-editor">
      {renderEditor(member.id)}
    </div>;
  }
  function person(member: OrganizationMember, description?: string) {
    return <button className="org-person" type="button" onClick={() => open(member.sessionId)}
      aria-label={`Open ${member.name}'s conversation`}>
      <img src={member.portrait} alt="" width="40" height="40" />
      <span><strong>{member.name}</strong><small>{description || member.title || "Agent"}</small></span>
      <span className="org-status" data-phase={member.phase}>{member.phase}</span>
      <ArrowUpRightIcon className="org-person-arrow" aria-hidden="true" size={14} />
    </button>;
  }

  return <section className="org-chart" aria-label="Organization chart">
    <div className="org-intro">
      <div><h3>How work moves</h3>
        <p>Map who each agent can delegate to. Choose a node to open a conversation or edit its team.</p></div>
      <span>{members.length} {members.length === 1 ? "agent" : "agents"}</span>
    </div>
    <div className="org-canvas">
    <div className="org-ceo"><span className="org-office-icon"><UsersIcon aria-hidden="true" size={18} /></span>
      <span><strong>Your office</strong><small>Delegation map</small></span>
      <span className="org-office-count">{members.length}</span>
    </div>
    {teams.map(manager => <article className="org-team" key={manager.id}>
      <div className="org-team-label"><span>Selected teammates</span><span>{manager.memberIds?.length}</span></div>
      <div className="org-manager">{person(manager)}
        {editButton(manager, `team:${manager.id}`, true)}
      </div>
      {editor(manager, `team:${manager.id}`)}
      <ContractorList contractors={manager.contractors} />
      {manager.memberIds?.length === 0 && <p className="org-notice">
        No teammates selected. New automatic assignments are paused.
      </p>}
      {!!manager.memberIds?.some(id => !byId.has(id)) && <p className="org-notice">
        Some saved teammates are no longer active. Edit this team to review them.
      </p>}
      {!!manager.memberIds?.length && <div className="org-edge-label"><ArrowDownRightIcon size={13} aria-hidden="true" /> Can delegate to</div>}
      <ul className="org-reports" aria-label={`${manager.name}'s selected teammates`}>
        {(manager.memberIds ?? []).flatMap(id => {
          const teammate = byId.get(id);
          if (!teammate) return [];
          const rapport = teamRapport(meetings, manager.id, id);
          return [<li key={id}><div className="org-manager">{person(teammate)}
            {editButton(teammate, `report:${manager.id}:${teammate.id}`)}
          </div>
            {editor(teammate, `report:${manager.id}:${teammate.id}`)}
            {rapport.completedHandoffs > 0 && <div className="org-rapport" title={`${rapport.acceptedReviews} accepted reviews`}>
              {rapport.completedHandoffs} completed {rapport.completedHandoffs === 1 ? "handoff" : "handoffs"}
              {rapport.acceptedReviews > 0 && ` · ${rapport.acceptedReviews} accepted`}
            </div>}
            <ContractorList contractors={teammate.contractors} />
          </li>];
        })}
      </ul>
    </article>)}
    {!!officeWide.length && <div className="org-independent">
      <div className="org-team-label"><span>Office-wide delegation</span><span>{officeWide.length}</span></div>
      <p>These agents can delegate to eligible coworkers across the office.</p>
      {officeWide.map(member => <div key={member.id}>
        <div className="org-manager">{person(member)}
          {editButton(member, `office:${member.id}`)}
        </div>
        {editor(member, `office:${member.id}`)}
        <ContractorList contractors={member.contractors} />
      </div>)}
    </div>}
    <p className="org-canvas-caption">Connections show delegation scope, not reporting lines. Repository access is checked separately.</p>
    </div>
  </section>;
}
