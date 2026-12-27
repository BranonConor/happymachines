import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { GripVerticalIcon, PlusIcon, ScanIcon, Settings2Icon } from "lucide-react";
import { Button } from "./components/ui/button";
import type { OrganizationMember } from "./organization";
import { ResidentSprite } from "./homes";
import type { OrganizationRole } from "../../shared/organization-roles";

type Point = { x: number; y: number };
type Gesture = { kind: "pan" | "node" | "link"; id: string; start: Point; origin: Point; moved: boolean };
const NODE_WIDTH = 220;
const NODE_HEIGHT = 116;

function curve(a: Point, b: Point) {
  const bend = Math.max(48, Math.abs(b.y - a.y) * .5);
  const direction = b.y >= a.y ? 1 : -1;
  return `M ${a.x} ${a.y} C ${a.x} ${a.y + bend * direction}, ${b.x} ${b.y - bend * direction}, ${b.x} ${b.y}`;
}

export function OrganizationCanvas({ members, roles, onConnect, disabled, drafts, open, selected, onEdit, children, onAdd, canAdd, immersive = false }: {
  members: OrganizationMember[];
  roles: ReadonlyMap<string, OrganizationRole | undefined>;
  onConnect: (source: string, target: string) => void;
  disabled: boolean; drafts: Record<string, unknown>; open: (sessionId: string) => void;
  selected?: string; onEdit: (id: string) => void; children?: ReactNode;
  onAdd: () => void; canAdd: boolean;
  immersive?: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const ignoreClick = useRef(false);
  const frame = useRef<number | null>(null);
  const nodeHeight = immersive ? 176 : NODE_HEIGHT;
  const [width, setWidth] = useState(300);
  const [positions, setPositions] = useState<Record<string, Point>>({});
  const [pending, setPending] = useState<{ source: string; point: Point } | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const marker = useId().replace(/:/g, "");
  const byId = new Map(members.map(member => [member.id, member]));
  const columns = immersive ? Math.max(1, Math.floor((width - 48) / 260)) : width >= 500 ? 2 : 1;
  const adjacency = new Map(members.map(member => [member.id, new Set<string>()]));
  for (const member of members) for (const id of member.memberIds ?? []) {
    if (adjacency.has(id)) { adjacency.get(member.id)!.add(id); adjacency.get(id)!.add(member.id); }
  }
  const remaining = new Set(members.map(member => member.id));
  const groups: string[][] = [];
  for (const member of members) {
    if (!remaining.delete(member.id)) continue;
    const group = [member.id];
    for (let i = 0; i < group.length; i++) for (const next of adjacency.get(group[i]) ?? []) {
      if (remaining.delete(next)) group.push(next);
    }
    groups.push(group);
  }
  let row = 0;
  const defaultPoints = new Map<string, Point>();
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += columns) {
    const band = groups.slice(groupIndex, groupIndex + columns);
    band.forEach((group, column) => group.forEach((id, index) => defaultPoints.set(id, {
      x: (immersive ? 32 : 16) + column * 260,
      y: (immersive ? 120 : 24) + (row + index) * (immersive ? 210 : 172),
    })));
    row += Math.max(...band.map(group => group.length));
  }
  const points = new Map(members.map(member => [member.id, positions[member.id] ?? defaultPoints.get(member.id)!]));
  const worldWidth = Math.max(width + (immersive ? 260 : 0), ...[...points.values()].map(point => point.x + NODE_WIDTH + (immersive ? 260 : 24)));
  const worldHeight = Math.max(840, ...[...points.values()].map(point => point.y + nodeHeight + 48));

  useLayoutEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const observer = new ResizeObserver(() => setWidth(root.clientWidth));
    setWidth(root.clientWidth);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);
  useEffect(() => {
    const root = viewport.current;
    if (!root || !immersive) return;
    const pan = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      const factor = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? root.clientHeight : 1;
      root.scrollBy({ left: (event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX) * factor,
        top: (event.shiftKey && !event.deltaX ? 0 : event.deltaY) * factor, behavior: "instant" });
    };
    root.addEventListener("wheel", pan, { passive: false });
    return () => root.removeEventListener("wheel", pan);
  }, [immersive]);

  const pointFor = (event: PointerEvent): Point => {
    const root = viewport.current!;
    const bounds = root.getBoundingClientRect();
    return { x: event.clientX - bounds.left + root.scrollLeft, y: event.clientY - bounds.top + root.scrollTop };
  };
  const start = (event: PointerEvent<HTMLElement>, kind: Gesture["kind"], id = "") => {
    if (event.button !== 0 || kind === "link" && disabled) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { kind, id, start: { x: event.clientX, y: event.clientY },
      origin: kind === "pan" ? { x: viewport.current!.scrollLeft, y: viewport.current!.scrollTop } : points.get(id)!, moved: false };
  };
  const move = (event: PointerEvent) => {
    const active = gesture.current;
    if (!active) return;
    const dx = event.clientX - active.start.x, dy = event.clientY - active.start.y;
    if (Math.hypot(dx, dy) > 5) active.moved = true;
    if (!active.moved) return;
    const point = pointFor(event);
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (active.kind === "pan" && viewport.current) {
        viewport.current.scrollLeft = active.origin.x - dx;
        viewport.current.scrollTop = active.origin.y - dy;
      } else if (active.kind === "node") {
        setPositions(current => ({ ...current, [active.id]: {
          x: Math.max(12, active.origin.x + dx), y: Math.max(12, active.origin.y + dy),
        } }));
      } else setPending({ source: active.id, point });
    });
  };
  const end = (event: PointerEvent) => {
    const active = gesture.current;
    gesture.current = null;
    if (frame.current !== null) { cancelAnimationFrame(frame.current); frame.current = null; }
    setPending(null);
    if (!active?.moved) return;
    ignoreClick.current = active.kind !== "pan";
    if (active.kind === "link") {
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-org-node]")?.dataset.orgNode;
      if (target && target !== active.id && byId.get(target)?.editable && !disabled) onConnect(active.id, target);
    }
    if (active.kind === "node") setPositions(current => ({ ...current, [active.id]: {
      x: Math.max(12, active.origin.x + event.clientX - active.start.x),
      y: Math.max(12, active.origin.y + event.clientY - active.start.y),
    } }));
    if (active.kind === "pan" && viewport.current) {
      viewport.current.scrollLeft = active.origin.x - event.clientX + active.start.x;
      viewport.current.scrollTop = active.origin.y - event.clientY + active.start.y;
    }
  };
  const cancel = () => {
    gesture.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    setPending(null);
  };

  return <div className="org-graph" aria-label="Delegation canvas">
    <div className="org-graph-toolbar">
      <span>Delegation</span>
      <Button size="icon-sm" variant="ghost" title="Reset local layout and view" aria-label="Arrange nodes"
        onClick={() => { setPositions({}); viewport.current?.scrollTo({ top: 0, left: 0 }); }}>
        <ScanIcon />
      </Button>
      {!immersive && <Button size="icon-sm" variant="ghost" title={canAdd ? "Add agent" : "No open desks"} aria-label="Add agent to canvas"
        disabled={!canAdd} onClick={onAdd}><PlusIcon /></Button>
      }
    </div>
    <div className="org-graph-viewport" ref={viewport} tabIndex={0} role="region" aria-label="Pan delegation canvas"
      onPointerDown={event => {
        ignoreClick.current = false;
        if (event.target instanceof Element && !event.target.closest("[data-org-node]")) start(event, "pan");
      }} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}
      onKeyDown={event => {
        if (event.key === "Escape" && (source || gesture.current)) {
          event.preventDefault(); event.stopPropagation(); cancel(); setSource(null);
        }
      }}>
      <div className="org-graph-world" style={{ width: worldWidth, height: worldHeight }}>
        <svg className="org-graph-lines" aria-hidden="true">
          <defs><marker id={marker} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 0 L 8 4 L 0 8 z" />
          </marker></defs>
          {members.flatMap(member => (member.memberIds ?? []).flatMap(id => {
            const a = points.get(member.id), b = points.get(id);
            if (!a || !b) return [];
            const below = b.y >= a.y;
            const reciprocal = byId.get(id)?.memberIds?.includes(member.id);
            const offset = reciprocal ? 18 : 0;
            return [<path key={`${member.id}:${id}`} data-org-link={`${member.id}:${id}`}
              className={drafts[member.id] ? "org-graph-preview" : undefined}
              d={curve({ x: a.x + (immersive ? NODE_WIDTH / 2 : NODE_WIDTH - 28) + offset, y: a.y + (immersive || below ? nodeHeight : 0) },
                { x: b.x + NODE_WIDTH / 2 + offset, y: b.y + (immersive || below ? -5 : nodeHeight + 5) })}
              markerEnd={`url(#${marker})`} />];
          }))}
          {pending && points.has(pending.source) && <path className="org-graph-preview"
            d={curve({ x: points.get(pending.source)!.x + (immersive ? NODE_WIDTH / 2 : NODE_WIDTH - 28),
              y: points.get(pending.source)!.y + nodeHeight }, pending.point)} />}
        </svg>
        {members.map(member => {
          const point = points.get(member.id)!;
          const target = source && source !== member.id;
          const connected = target && byId.get(source)?.memberIds?.includes(member.id);
          if (immersive) return <div className="org-graph-node org-person-node" data-org-node={member.id}
            data-selected={selected === member.id} key={member.id}
            style={{ left: point.x, top: point.y, width: NODE_WIDTH, height: nodeHeight }}>
            <button type="button" className="org-node-input" disabled={!target || disabled || !member.editable}
              aria-label={target ? `${connected ? "Remove connection to" : "Connect to"} ${member.name}` : `Incoming connection for ${member.name}`}
              onClick={() => { if (source && target) { onConnect(source, member.id); setSource(null); } }} />
            <button type="button" className="org-person-card" data-org-edit={member.id}
              aria-label={`Move ${member.name}`} disabled={disabled || !member.editable}
              title="Drag to move, or use arrow keys. Layout is not saved."
              onPointerDown={event => { ignoreClick.current = false; start(event, "node", member.id); }}
              onKeyDown={event => {
                const delta = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key];
                if (!delta) return;
                event.preventDefault(); event.stopPropagation();
                setPositions(current => ({ ...current, [member.id]: {
                  x: Math.max(12, point.x + delta[0]), y: Math.max(12, point.y + delta[1]),
                } }));
              }}>
              <ResidentSprite front appearance={member.appearance} characterId={member.characterId} className="org-floating-sprite" />
              <strong>{member.name}</strong>
              {roles.get(member.id) && <span className="org-role" data-role={roles.get(member.id)}>{roles.get(member.id)}</span>}
            </button>
            <button type="button" className="org-node-output" disabled={disabled || !member.editable}
              aria-label={`Connect from ${member.name}`} aria-pressed={source === member.id}
              title="Drag to an agent, or select an incoming connector."
              onPointerDown={event => { ignoreClick.current = false; start(event, "link", member.id); }}
              onClick={event => {
                if (ignoreClick.current && event.detail !== 0) { ignoreClick.current = false; return; }
                ignoreClick.current = false; setSource(source === member.id ? null : member.id);
              }} />
          </div>;
          return <div className="org-graph-node" data-org-node={member.id} data-selected={selected === member.id}
            key={member.id} style={{ left: point.x, top: point.y, width: NODE_WIDTH, height: nodeHeight }}>
            <div className="org-node-heading">
              <button className="org-node-grip" type="button" aria-label={`Move ${member.name}'s node`}
                title="Drag to move; arrow keys move this node. Layout is not saved."
                onPointerDown={event => { ignoreClick.current = false; start(event, "node", member.id); }}
                onKeyDown={event => {
                  const delta = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key];
                  if (!delta) return;
                  event.preventDefault(); event.stopPropagation();
                  setPositions(current => ({ ...current, [member.id]: {
                    x: Math.max(12, point.x + delta[0]), y: Math.max(12, point.y + delta[1]),
                  } }));
                }}><GripVerticalIcon size={16} /></button>
              <button className="org-graph-person" type="button" onClick={() => open(member.sessionId)}
                aria-label={immersive ? `Edit ${member.name}'s delegation` : `Open ${member.name}'s conversation`}>
                {immersive ? <ResidentSprite front appearance={member.appearance} characterId={member.characterId} className="org-floating-sprite" /> :
                  <img src={member.portrait} alt="" width="32" height="32" />}
                <span><strong>{member.name}</strong><small>{[member.title, member.phase].filter(Boolean).join(" · ")}</small></span>
              </button>
            </div>
            <div className="org-node-actions">
              <span>{!member.editable ? "Profile unavailable" :
                member.memberIds?.some(id => byId.has(id))
                  ? `${member.memberIds.filter(id => byId.has(id)).length} selected` : "No connections"}
                {!!drafts[member.id] && <small> · Draft</small>}</span>
              <button type="button" className="org-node-settings" data-org-edit={member.id}
                disabled={disabled || !member.editable} aria-expanded={selected === member.id}
                title={member.editable ? "Team settings and grants" : "Reconnect to edit this profile"}
                aria-label={`Edit ${member.name}'s team`} onClick={() => onEdit(member.id)}><Settings2Icon size={16} /></button>
              <button type="button" className="org-graph-port" disabled={disabled || !member.editable}
                aria-label={target ? `${connected ? "Remove connection to" : "Connect to"} ${member.name}` : `Connect from ${member.name}`}
                aria-pressed={source === member.id} title="Drag to a coworker, or click two ports. Repeat to remove."
                onPointerDown={event => { ignoreClick.current = false; start(event, "link", member.id); }}
                onClick={event => {
                  if (ignoreClick.current && event.detail !== 0) { ignoreClick.current = false; return; }
                  ignoreClick.current = false;
                  if (target && source) { onConnect(source, member.id); setSource(null); }
                  else setSource(source === member.id ? null : member.id);
                }}>{connected ? "−" : "+"}</button>
            </div>
          </div>;
        })}
      </div>
    </div>
    {!immersive && <div className="org-graph-footer">
      <span role="status">{source ? `Choose a recipient for ${byId.get(source)?.name}. Esc cancels.` : "Drag cards to arrange · connect to delegate"}</span>
      <details><summary aria-label="Canvas help">?</summary>
        <p>Connections go from the sender below to the recipient above, and control delegation, not reporting lines.
          Repository grants are checked separately. Link changes are drafts until confirmed.
          Move cards by dragging or using arrow keys; layout is local to this view, not saved.
          Use Tab and the canvas arrow keys to reach offscreen nodes. Manage archived agents in People.</p>
      </details>
    </div>}
    {immersive && <span className="sr-only" role="status">{source ? `Choose a recipient for ${byId.get(source)?.name}. Escape cancels.` : ""}</span>}
    {children}
  </div>;
}
