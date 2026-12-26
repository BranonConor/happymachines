import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import type { OrganizationMember } from "./organization";

type Point = { x: number; y: number };
type NodePoint = Point & { width: number; height: number };

export function OrganizationCanvas({ members, onConnect, disabled, drafts, open }: {
  members: OrganizationMember[];
  onConnect: (source: string, target: string) => void;
  disabled: boolean;
  drafts: Record<string, unknown>;
  open: (sessionId: string) => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ source: string; start: Point; moved: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const [points, setPoints] = useState<Record<string, NodePoint>>({});
  const [pending, setPending] = useState<{ source: string; point: Point } | null>(null);
  const [source, setSource] = useState<string | null>(null);

  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root) return;
    const measure = () => {
      const bounds = root.getBoundingClientRect();
      const next: Record<string, NodePoint> = {};
      root.querySelectorAll<HTMLElement>("[data-org-node]").forEach(node => {
        const rect = node.getBoundingClientRect();
        next[node.dataset.orgNode!] = { x: rect.left - bounds.left + rect.width / 2,
          y: rect.top - bounds.top + rect.height / 2, width: rect.width, height: rect.height };
      });
      setPoints(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [members]);

  const pointFor = (event: PointerEvent): Point => {
    const rect = canvas.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const start = (event: PointerEvent<HTMLButtonElement>, id: string) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { source: id, start: pointFor(event), moved: false };
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return;
    const point = pointFor(event);
    if (Math.hypot(point.x - drag.current.start.x, point.y - drag.current.start.y) > 5) drag.current.moved = true;
    if (drag.current.moved) setPending({ source: drag.current.source, point });
  };
  const end = (event: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    drag.current = null;
    setPending(null);
    if (!active?.moved) return;
    ignoreClick.current = true;
    window.setTimeout(() => { ignoreClick.current = false; }, 0);
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-org-node]")?.dataset.orgNode;
    if (target && target !== active.source && members.find(member => member.id === target)?.editable) onConnect(active.source, target);
  };

  return <div className="org-graph" ref={canvas} aria-label="Delegation canvas">
    <svg className="org-graph-lines" aria-hidden="true">
      <defs><marker id="org-graph-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 0 L 8 4 L 0 8 z" />
      </marker></defs>
      {members.flatMap(member => (member.memberIds ?? []).flatMap(id => {
        const a = points[member.id], b = points[id];
        if (!a || !b) return [];
        const dx = a.x - b.x, dy = a.y - b.y;
        const boundary = Math.min(Math.abs((b.width / 2 + 5) / dx), Math.abs((b.height / 2 + 5) / dy));
        const reciprocal = members.find(other => other.id === id)?.memberIds?.includes(member.id);
        const length = Math.hypot(dx, dy);
        const offsetX = reciprocal ? -dy / length * 4 : 0;
        const offsetY = reciprocal ? dx / length * 4 : 0;
        return [<line className={drafts[member.id] ? "org-graph-preview" : undefined}
          key={`${member.id}:${id}`} x1={a.x + offsetX} y1={a.y + offsetY}
          x2={b.x + dx * boundary + offsetX} y2={b.y + dy * boundary + offsetY}
          markerEnd="url(#org-graph-arrow)" />];
      }))}
      {pending && points[pending.source] && <line className="org-graph-preview" x1={points[pending.source].x}
        y1={points[pending.source].y} x2={pending.point.x} y2={pending.point.y} />}
    </svg>
    <div className="org-graph-nodes">
      {members.map(member => <div className="org-graph-node" data-org-node={member.id} key={member.id}>
        <button className="org-graph-person" type="button" onClick={() => open(member.sessionId)}
          aria-label={`Open ${member.name}'s conversation`}>
          <img src={member.portrait} alt="" width="32" height="32" />
          <span><strong>{member.name}</strong><small>{!member.editable ? "Profile unavailable" : member.memberIds === undefined ? "Office-wide" :
            `${member.memberIds.length} selected`}</small></span>
        </button>
        <button type="button" className="org-graph-port" disabled={disabled || !member.editable}
          aria-label={source && source !== member.id
            ? `${members.find(item => item.id === source)?.memberIds?.includes(member.id) ? "Remove connection to" : "Connect to"} ${member.name}`
            : `Connect from ${member.name}`}
          aria-pressed={source === member.id}
          onPointerDown={event => start(event, member.id)} onPointerMove={move}
          onPointerUp={end} onPointerCancel={() => { drag.current = null; setPending(null); }}
          onClick={() => {
            if (ignoreClick.current) { ignoreClick.current = false; return; }
            if (source && source !== member.id) { onConnect(source, member.id); setSource(null); }
            else setSource(source === member.id ? null : member.id);
          }}>{source && source !== member.id && members.find(item => item.id === source)?.memberIds?.includes(member.id) ? "−" : "+"}</button>
      </div>)}
    </div>
    <p className="org-graph-instruction" role="status">{source
      ? `Choose a coworker to connect from ${members.find(member => member.id === source)?.name}.`
      : "Drag + to a coworker, or select + on each node. Repeat to remove a connection."}</p>
  </div>;
}
