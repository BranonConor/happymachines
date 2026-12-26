import { ContractorList, type Contractor } from "./contractors";
import { MAX_AGENTS, type Agent, type Meeting } from "../../server/types";
import { teamRapport } from "../../shared/team-rapport";
import { Button } from "./components/ui/button";
import { ArrowDownRightIcon, ArrowUpRightIcon, Settings2Icon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { OrganizationCanvas } from "./organization-canvas";
import "./organization.css";

export type OrganizationMember = {
  id: string; agentId: string; sessionId: string; name: string; title: string; portrait: string;
  phase: Agent["phase"]; memberIds?: string[]; contractors: Contractor[]; editable: boolean;
};

export function Organization({ members, meetings, open, renderEditor, drafts, onConnect, graphDisabled }: {
  members: OrganizationMember[]; meetings: readonly Meeting[];
  open: (sessionId: string) => void; renderEditor: (memberId: string) => ReactNode;
  drafts: Record<string, { scope: "office" | "team"; memberIds: string[]; base: string }>;
  onConnect: (source: string, target: string) => void;
  graphDisabled: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [canvasNotice, setCanvasNotice] = useState("");
  const byId = new Map(members.map(member => [member.id, member]));
  const teams = members.filter(member => member.editable && member.memberIds !== undefined);
  const officeWide = members.filter(member => member.editable && member.memberIds === undefined);
  const unavailable = members.filter(member => !member.editable);
  const graphMembers = members.map(member => ({ ...member, memberIds: drafts[member.id]
    ? drafts[member.id].scope === "office" ? undefined : drafts[member.id].memberIds
    : member.memberIds }));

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
        <p>Map who each agent can delegate to. Open a node to chat, or use its port to change a connection.</p></div>
      <span>{members.length} {members.length === 1 ? "agent" : "agents"}</span>
    </div>
    <OrganizationCanvas members={graphMembers} drafts={drafts} disabled={graphDisabled} open={open} onConnect={(source, target) => {
      const manager = byId.get(source);
      if (!manager) return;
      setEditing(`${manager.memberIds === undefined ? "office" : "team"}:${source}`);
      const effective = graphMembers.find(member => member.id === source);
      if (effective?.memberIds === undefined) {
        setCanvasNotice(`Choose selected teammates in ${manager.name}'s team settings before changing individual connections.`);
        return;
      }
      if (drafts[source] && drafts[source].base !== JSON.stringify(manager.memberIds ?? null)) {
        setCanvasNotice(`${manager.name}'s team changed elsewhere. Review the draft below before connecting.`);
        return;
      }
      if (!effective.memberIds.includes(target) && effective.memberIds.length >= MAX_AGENTS - 1) {
        setCanvasNotice(`${manager.name}'s team is full. Remove a teammate before adding another.`);
        return;
      }
      setCanvasNotice("");
      onConnect(source, target);
    }} />
    {canvasNotice && <p className="org-notice" role="status">{canvasNotice}</p>}
    <p className="org-canvas-caption">Lines are selected teammates. Office-wide agents can delegate to eligible coworkers without drawn lines.
      Dashed lines are drafts until saved below; repository access is checked separately.</p>
    <div className="org-canvas">
    <h3 className="org-settings-heading">Team settings</h3>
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
          const rapport = teamRapport(meetings, manager.agentId, teammate.agentId);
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
    {!!unavailable.length && <div className="org-independent">
      <div className="org-team-label"><span>Profile unavailable</span><span>{unavailable.length}</span></div>
      <p>These agents' delegation settings are unavailable. Reconnect to edit their teams.</p>
      {unavailable.map(member => <div key={member.id}>{person(member)}<ContractorList contractors={member.contractors} /></div>)}
    </div>}
    <p className="org-canvas-caption">Connections show delegation scope, not reporting lines. Repository access is checked separately.</p>
    </div>
  </section>;
}
