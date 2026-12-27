import { ContractorList, type Contractor } from "./contractors";
import { MAX_AGENTS, type Agent, type Meeting } from "../../server/types";
import { teamRapport } from "../../shared/team-rapport";
import { Button } from "./components/ui/button";
import { XIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { OrganizationCanvas } from "./organization-canvas";
import type { CharacterAppearanceRef } from "../../agent-inc/game/character-canvas";
import "./organization.css";

export type OrganizationMember = {
  id: string; agentId: string; sessionId: string; name: string; title: string; portrait: string;
  phase: Agent["phase"]; memberIds?: string[]; contractors: Contractor[]; editable: boolean;
  appearance: CharacterAppearanceRef; characterId: string;
};

export function Organization({ members, meetings, open, renderEditor, drafts, onConnect, graphDisabled, onAdd, canAdd, immersive = false }: {
  members: OrganizationMember[]; meetings: readonly Meeting[];
  open: (sessionId: string) => void; renderEditor: (memberId: string) => ReactNode;
  drafts: Record<string, { scope: "office" | "team"; memberIds: string[]; base: string }>;
  onConnect: (source: string, target: string) => void;
  graphDisabled: boolean; onAdd: () => void; canAdd: boolean;
  immersive?: boolean;
}) {
  const root = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [canvasNotice, setCanvasNotice] = useState("");
  const byId = new Map(members.map(member => [member.id, member]));
  const graphMembers = members.map(member => ({ ...member, memberIds: drafts[member.id]
    ? drafts[member.id].scope === "office" ? undefined : drafts[member.id].memberIds
    : member.memberIds }));
  const selected = editing ? byId.get(editing) : undefined;
  useLayoutEffect(() => {
    if (editing) root.current?.querySelector<HTMLElement>(".org-inspector-header h3")?.focus({ preventScroll: true });
  }, [editing]);
  const closeEditor = () => {
    if (graphDisabled) return;
    const button = root.current?.querySelector<HTMLButtonElement>(`[data-org-edit="${CSS.escape(editing ?? "")}"]`);
    setEditing(null);
    button?.focus({ preventScroll: true });
  };

  return <section ref={root} className={`org-chart ${immersive ? "org-chart-immersive" : ""}`} aria-label="Organization chart">
    <OrganizationCanvas members={graphMembers} drafts={drafts} disabled={graphDisabled} open={immersive ? session => {
      const member = members.find(item => item.sessionId === session);
      if (member?.editable) setEditing(member.id);
    } : open} immersive={immersive}
      selected={selected?.id} onEdit={id => { setEditing(id); setCanvasNotice(""); }}
      onAdd={onAdd} canAdd={canAdd} onConnect={(source, target) => {
        const manager = byId.get(source);
        const effective = graphMembers.find(member => member.id === source);
        if (!manager?.editable || !byId.get(target)?.editable || !effective || graphDisabled) return;
        setEditing(source);
        if (effective.memberIds === undefined) {
          setCanvasNotice(`Choose selected teammates in ${manager.name}'s team settings before changing individual connections.`);
          return;
        }
        if (drafts[source] && drafts[source].base !== JSON.stringify(manager.memberIds ?? null)) {
          setCanvasNotice(`${manager.name}'s team changed elsewhere. Discard the draft before connecting.`);
          return;
        }
        if (!effective.memberIds.includes(target) && effective.memberIds.length >= MAX_AGENTS - 1) {
          setCanvasNotice(`${manager.name}'s team is full. Remove a teammate before adding another.`);
          return;
        }
        setCanvasNotice("");
        onConnect(source, target);
      }}>
      {selected && <aside className="org-inspector" aria-label={`${selected.name}'s team controls`}
        onKeyDown={event => {
          if (event.key === "Escape" && event.target instanceof HTMLElement &&
            !event.target.closest('[role="combobox"]')) { event.stopPropagation(); closeEditor(); }
        }}>
        <div className="org-inspector-header">
          <h3 tabIndex={-1}>{selected.name}</h3>
          <Button size="icon-sm" variant="ghost" aria-label="Close team controls" disabled={graphDisabled}
            onClick={closeEditor}><XIcon /></Button>
        </div>
        <div className="org-inspector-content" inert={graphDisabled}>
          {canvasNotice && <p className="org-notice" role="status">{canvasNotice}</p>}
          {renderEditor(selected.id)}
          <ContractorList contractors={selected.contractors} />
          {!!selected.memberIds?.some(id => !byId.has(id)) && <p className="org-notice">
            Some saved teammates are no longer active. Review them in Teammates.
          </p>}
          {!!selected.memberIds?.length && <details className="org-handoff-history">
            <summary>Team handoffs</summary>
            <ul>{selected.memberIds.flatMap(id => {
              const teammate = byId.get(id);
              if (!teammate) return [];
              const rapport = teamRapport(meetings, selected.agentId, teammate.agentId);
              return [<li key={id}>{teammate.name}: {rapport.completedHandoffs} completed
                {rapport.acceptedReviews > 0 && ` · ${rapport.acceptedReviews} accepted`}</li>];
            })}</ul>
          </details>}
        </div>
      </aside>}
    </OrganizationCanvas>
  </section>;
}
