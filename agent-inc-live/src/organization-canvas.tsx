import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { GripVerticalIcon, MinusIcon, PlusIcon, ScanIcon, Settings2Icon, StarIcon } from "lucide-react";
import { Button } from "./components/ui/button";
import type { OrganizationMember } from "./organization";
import { ResidentSprite } from "./resident-sprite";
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
  const zoomRef = useRef(1);
  const pendingZoomScroll = useRef<Point | null>(null);
  const didNavigate = useRef(false);
  const touches = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const suppressTouch = useRef(false);
  const layout = useRef<{ key: string; points: Map<string, Point> } | null>(null);
  const nodeHeight = immersive ? 176 : NODE_HEIGHT;
  const [width, setWidth] = useState(300);
  const [height, setHeight] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [positions, setPositions] = useState<Record<string, Point>>({});
  const [pending, setPending] = useState<{ source: string; point: Point } | null>(null);
  const [hoverTarget, setHoverTarget] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [portChoices, setPortChoices] = useState<{ ids: string[]; x: number; y: number } | null>(null);
  const choicePanel = useRef<HTMLDivElement>(null);
  const suppressChoiceClick = useRef(false);
  useEffect(() => { if (portChoices) choicePanel.current?.querySelector<HTMLButtonElement>("button")?.focus(); }, [portChoices]);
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
  const calculatedPoints = new Map<string, Point>();
  if (immersive) {
    let left = 32;
    let top = 120;
    let bandHeight = 0;
    for (const group of groups) {
      const membersInGroup = new Set(group);
      const incoming = new Set(group.flatMap(id => (byId.get(id)?.memberIds ?? []).filter(target => membersInGroup.has(target))));
      const queue = group.filter(id => !incoming.has(id)).map(id => ({ id, level: 0 }));
      if (!queue.length) queue.push({ id: group[0], level: 0 });
      const depths = new Map<string, number>();
      for (let index = 0; index < queue.length; index++) {
        const { id, level } = queue[index];
        if (depths.has(id)) continue;
        depths.set(id, level);
        for (const next of byId.get(id)?.memberIds ?? []) if (membersInGroup.has(next) && !depths.has(next)) queue.push({ id: next, level: level + 1 });
      }
      for (const id of group) if (!depths.has(id)) depths.set(id, 0);
      const layers = new Map<number, string[]>();
      for (const id of group) {
        const level = depths.get(id)!;
        layers.set(level, [...layers.get(level) ?? [], id]);
      }
      const groupWidth = Math.max(...[...layers.values()].map(layer => layer.length)) * 260;
      const groupHeight = (Math.max(...layers.keys()) + 1) * 210;
      if (left > 32 && left + groupWidth > 1072) {
        left = 32;
        top += bandHeight + 40;
        bandHeight = 0;
      }
      for (const [level, layer] of layers) layer.forEach((id, index) => calculatedPoints.set(id, {
        x: left + (groupWidth - layer.length * 260) / 2 + index * 260,
        y: top + level * 210,
      }));
      bandHeight = Math.max(bandHeight, groupHeight);
      left += groupWidth + 40;
    }
  } else {
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex += columns) {
      const band = groups.slice(groupIndex, groupIndex + columns);
      band.forEach((group, column) => group.forEach((id, index) => calculatedPoints.set(id, {
        x: 16 + column * 260, y: 24 + (row + index) * 172,
      })));
      row += Math.max(...band.map(group => group.length));
    }
  }
  const layoutKey = `${immersive ? "immersive" : columns}:${JSON.stringify(members.map(member => member.id))}`;
  if (!layout.current || layout.current.key !== layoutKey) layout.current = { key: layoutKey, points: calculatedPoints };
  const defaultPoints = layout.current.points;
  const points = new Map(members.map(member => [member.id, positions[member.id] ?? defaultPoints.get(member.id)!]));
  const worldWidth = Math.max(width + (immersive ? 260 : 0), ...[...points.values()].map(point => point.x + NODE_WIDTH + (immersive ? 260 : 24)));
  const worldHeight = Math.max(840, ...[...points.values()].map(point => point.y + nodeHeight + 48));

  useLayoutEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const observer = new ResizeObserver(() => { setWidth(root.clientWidth); setHeight(root.clientHeight); });
    setWidth(root.clientWidth);
    setHeight(root.clientHeight);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);
  useLayoutEffect(() => {
    const scroll = pendingZoomScroll.current;
    if (!scroll) return;
    pendingZoomScroll.current = null;
    viewport.current?.scrollTo({ left: scroll.x, top: scroll.y, behavior: "instant" });
  }, [zoom]);
  const changeZoom = (value: number, x: number, y: number) => {
    const root = viewport.current;
    if (!root) return;
    const next = Math.max(.025, Math.min(2, value));
    const before = zoomRef.current;
    if (before === next) return;
    const scroll = pendingZoomScroll.current ?? { x: root.scrollLeft, y: root.scrollTop };
    const left = (scroll.x + x) / before * next - x;
    const top = (scroll.y + y) / before * next - y;
    pendingZoomScroll.current = { x: Math.max(0, left), y: Math.max(0, top) };
    zoomRef.current = next;
    setZoom(next);
  };
  useLayoutEffect(() => {
    if (!immersive || didNavigate.current || !width || !height || !members.length) return;
    const right = Math.max(...[...points.values()].map(point => point.x + NODE_WIDTH + 32));
    const bottom = Math.max(...[...points.values()].map(point => point.y + nodeHeight + 32));
    const next = Math.max(.025, Math.min(1, (width - 16) / right, (height - 16) / bottom));
    zoomRef.current = next;
    setZoom(next);
    viewport.current?.scrollTo({ left: 0, top: 0, behavior: "instant" });
  }, [immersive, width, height, members.length, positions]);
  useEffect(() => {
    const root = viewport.current;
    if (!root || !immersive) return;
    const pan = (event: WheelEvent) => {
      event.preventDefault();
      didNavigate.current = true;
      if (event.ctrlKey || event.metaKey) {
        const bounds = root.getBoundingClientRect();
        changeZoom(zoomRef.current * Math.exp(-event.deltaY * .01), event.clientX - bounds.left, event.clientY - bounds.top);
        return;
      }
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
    return { x: (event.clientX - bounds.left + root.scrollLeft) / zoomRef.current,
      y: (event.clientY - bounds.top + root.scrollTop) / zoomRef.current };
  };
  const linkTargetAt = (x: number, y: number, from: string) => {
    const root = viewport.current;
    if (!root) return null;
    const bounds = root.getBoundingClientRect();
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return null;
    const sourceNode = [...root.querySelectorAll<HTMLElement>("[data-org-node]")].find(node => node.dataset.orgNode === from);
    if (sourceNode) {
      const rect = sourceNode.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return null;
    }
    let best: { id: string; distance: number } | null = null;
    for (const node of root.querySelectorAll<HTMLElement>("[data-org-node]")) {
      const id = node.dataset.orgNode;
      if (!id || id === from || !byId.get(id)?.editable) continue;
      const rect = node.getBoundingClientRect();
      const dx = Math.max(rect.left - x, 0, x - rect.right);
      const dy = Math.max(rect.top - y, 0, y - rect.bottom);
      const distance = Math.hypot(dx, dy);
      if (distance <= 22 && (!best || distance < best.distance)) best = { id, distance };
    }
    return best?.id ?? null;
  };
  const start = (event: PointerEvent<HTMLElement>, kind: Gesture["kind"], id = "") => {
    if (event.button !== 0 || kind === "link" && disabled) return;
    if (pinch.current || suppressTouch.current && event.pointerType === "touch") return;
    didNavigate.current = true;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { kind, id, start: { x: event.clientX, y: event.clientY },
      origin: kind === "pan" ? { x: viewport.current!.scrollLeft, y: viewport.current!.scrollTop } : points.get(id)!, moved: false };
  };
  const move = (event: PointerEvent) => {
    const active = gesture.current;
    if (pinch.current) return;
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
          x: Math.max(12, active.origin.x + dx / zoomRef.current), y: Math.max(12, active.origin.y + dy / zoomRef.current),
        } }));
      } else {
        const target = linkTargetAt(event.clientX, event.clientY, active.id);
        setHoverTarget(target);
        setPending({ source: active.id, point });
      }
    });
  };
  const end = (event: PointerEvent) => {
    const active = gesture.current;
    gesture.current = null;
    if (frame.current !== null) { cancelAnimationFrame(frame.current); frame.current = null; }
    setPending(null);
    setHoverTarget(null);
    if (!active?.moved) return;
    ignoreClick.current = active.kind !== "pan";
    if (active.kind === "link") {
      const target = linkTargetAt(event.clientX, event.clientY, active.id);
      if (target && !disabled) onConnect(active.id, target);
    }
    if (active.kind === "node") setPositions(current => ({ ...current, [active.id]: {
      x: Math.max(12, active.origin.x + (event.clientX - active.start.x) / zoomRef.current),
      y: Math.max(12, active.origin.y + (event.clientY - active.start.y) / zoomRef.current),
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
    setHoverTarget(null);
  };

  return <div className="org-graph" aria-label="Delegation canvas">
    <div className="org-graph-toolbar">
      <span>Delegation</span>
      {immersive && <>
        <Button size="icon-sm" variant="ghost" aria-label="Zoom out" onClick={() => {
          didNavigate.current = true; changeZoom(zoomRef.current / 1.25, width / 2, height / 2);
        }}><MinusIcon /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Zoom in" onClick={() => {
          didNavigate.current = true; changeZoom(zoomRef.current * 1.25, width / 2, height / 2);
        }}><PlusIcon /></Button>
      </>}
      <Button size="icon-sm" variant="ghost" title="Reset local layout and view" aria-label="Arrange nodes"
        onClick={() => { didNavigate.current = false; layout.current = null; setPositions({}); setZoom(1); zoomRef.current = 1; viewport.current?.scrollTo({ top: 0, left: 0 }); }}>
        <ScanIcon />
      </Button>
      {!immersive && <Button size="icon-sm" variant="ghost" title={canAdd ? "Add agent" : "No open desks"} aria-label="Add agent to canvas"
        disabled={!canAdd} onClick={onAdd}><PlusIcon /></Button>
      }
    </div>
    <div className="org-graph-viewport" ref={viewport} tabIndex={0} role="region" aria-label="Pan delegation canvas"
      onPointerDownCapture={event => {
        if (!immersive) return;
        suppressChoiceClick.current = false;
        if (portChoices) {
          suppressChoiceClick.current = true;
          setPortChoices(null);
          event.preventDefault(); event.stopPropagation();
          return;
        }
        if (event.button === 0 && !pinch.current && !disabled) {
          const selector = source ? ".org-node-input:not(:disabled)" : ".org-node-output:not(:disabled)";
          const choices = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(selector)].flatMap(button => {
            const rect = button.getBoundingClientRect();
            const id = button.closest<HTMLElement>("[data-org-node]")?.dataset.orgNode;
            return id && Math.hypot(event.clientX - (rect.left + rect.width / 2),
              event.clientY - (rect.top + rect.height / 2)) <= 22 ? [id] : [];
          });
          if (choices.length > 1) {
            suppressChoiceClick.current = true;
            event.preventDefault(); event.stopPropagation();
            setPortChoices({ ids: choices, x: Math.max(8, Math.min(window.innerWidth - 220, event.clientX)),
              y: Math.max(8, Math.min(window.innerHeight - 200, Math.max(64, event.clientY + 12))) });
            return;
          }
        }
        if (event.pointerType !== "touch") return;
        touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (touches.current.size !== 2) return;
        const [a, b] = [...touches.current.values()];
        pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: zoomRef.current };
        suppressTouch.current = true;
        didNavigate.current = true;
        cancel();
        setSource(null);
        event.currentTarget.setPointerCapture(event.pointerId);
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerMoveCapture={event => {
        if (event.pointerType !== "touch" || !touches.current.has(event.pointerId)) return;
        touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (!pinch.current || touches.current.size < 2) return;
        const [a, b] = [...touches.current.values()];
        const bounds = event.currentTarget.getBoundingClientRect();
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.current.distance > 0) changeZoom(pinch.current.zoom * distance / pinch.current.distance,
          (a.x + b.x) / 2 - bounds.left, (a.y + b.y) / 2 - bounds.top);
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerUpCapture={event => {
        if (event.pointerType !== "touch") return;
        touches.current.delete(event.pointerId);
        if (!suppressTouch.current) return;
        pinch.current = null;
        if (!touches.current.size) suppressTouch.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerCancelCapture={event => {
        suppressChoiceClick.current = false;
        if (event.pointerType !== "touch") return;
        touches.current.delete(event.pointerId);
        pinch.current = null;
        if (!touches.current.size) suppressTouch.current = false;
        cancel();
      }}
      onClickCapture={event => {
        if (suppressChoiceClick.current || portChoices) {
          suppressChoiceClick.current = false;
          event.preventDefault(); event.stopPropagation();
        }
      }}
      onPointerDown={event => {
        ignoreClick.current = false;
        if (event.target instanceof Element && !event.target.closest("[data-org-node]")) start(event, "pan");
      }} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}
      onKeyDown={event => {
        if (event.key === "Escape" && (source || gesture.current)) {
          event.preventDefault(); event.stopPropagation(); cancel(); setSource(null);
        }
        if (immersive && event.target === event.currentTarget && (event.key === "+" || event.key === "=" || event.key === "-")) {
          event.preventDefault(); didNavigate.current = true;
          changeZoom(zoomRef.current * (event.key === "-" ? .8 : 1.25), width / 2, height / 2);
        }
      }}>
      <div style={{ width: worldWidth * (immersive ? zoom : 1), height: worldHeight * (immersive ? zoom : 1) }}>
      <div className="org-graph-world" style={{ width: worldWidth, height: worldHeight, transformOrigin: "0 0", transform: immersive ? `scale(${zoom})` : undefined }}>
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
              data-draft={!!drafts[member.id]}
              d={curve({ x: a.x + (immersive ? NODE_WIDTH / 2 : NODE_WIDTH - 28) + offset, y: a.y + (immersive || below ? nodeHeight : 0) },
                { x: b.x + NODE_WIDTH / 2 + offset, y: b.y + (immersive || below ? -5 : nodeHeight + 5) })}
              markerEnd={`url(#${marker})`} />];
          }))}
          {pending && points.has(pending.source) && <path className="org-graph-preview" data-valid={!!hoverTarget}
            d={curve({ x: points.get(pending.source)!.x + (immersive ? NODE_WIDTH / 2 : NODE_WIDTH - 28),
              y: points.get(pending.source)!.y + nodeHeight }, pending.point)} />}
        </svg>
        {members.map(member => {
          const point = points.get(member.id)!;
          const target = source && source !== member.id;
          const connected = target && byId.get(source)?.memberIds?.includes(member.id);
          if (immersive) return <div className="org-graph-node org-person-node" data-org-node={member.id}
            data-selected={selected === member.id} data-link-target={hoverTarget === member.id || !!target && member.editable} key={member.id}
            style={{ left: point.x, top: point.y, width: NODE_WIDTH, height: nodeHeight,
              "--org-port-hit-size": `${44 / zoom}px` } as CSSProperties}>
            <button type="button" className="org-node-input" disabled={!target || disabled || !member.editable}
              aria-label={target ? `${connected ? "Remove connection to" : "Connect to"} ${member.name}` : `Incoming connection for ${member.name}`}
              onClick={() => { if (source && target) { onConnect(source, member.id); setSource(null); } }}>
              {roles.get(member.id) === "Chief Executive Orchestrator (C.E.O.)" && <StarIcon aria-hidden="true" />}
            </button>
            <button type="button" className="org-person-card" data-org-edit={member.id}
              aria-label={`Move ${member.name}`} disabled={disabled || !member.editable}
              title="Drag to move, use arrow keys, or click to zoom in. Layout is not saved."
              onPointerDown={event => { ignoreClick.current = false; start(event, "node", member.id); }}
              onClick={() => {
                if (ignoreClick.current) { ignoreClick.current = false; return; }
                if (zoomRef.current >= .7) return;
                didNavigate.current = true;
                changeZoom(1, width / 2, height / 2);
                pendingZoomScroll.current = {
                  x: Math.max(0, point.x + NODE_WIDTH / 2 - width / 2),
                  y: Math.max(0, point.y + nodeHeight / 2 - height / 2),
                };
              }}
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
    </div>
    {portChoices && <div ref={choicePanel} className="org-port-choices" role="dialog"
      aria-label={source ? "Choose connection destination" : "Choose connection source"}
      style={{ left: portChoices.x, top: portChoices.y, maxHeight: Math.max(40, Math.min(280, window.innerHeight - portChoices.y - 8)) }}
      onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setPortChoices(null); viewport.current?.focus(); } }}>
      <strong>{source ? "Connect to" : "Connect from"}</strong>
      {portChoices.ids.filter(id => byId.get(id)?.editable).map(id => <button key={id} type="button" disabled={disabled} onClick={() => {
        if (disabled || !byId.get(id)?.editable) return;
        if (source) {
          if (!byId.get(source)?.editable || source === id) return;
          onConnect(source, id); setSource(null);
        } else setSource(id);
        setPortChoices(null);
      }}>{byId.get(id)?.name}</button>)}
      <button type="button" onClick={() => { setPortChoices(null); viewport.current?.focus(); }}>Cancel</button>
    </div>}
    {!immersive && <div className="org-graph-footer">
      <span role="status">{source ? `Choose a recipient for ${byId.get(source)?.name}. Esc cancels.` : "Drag cards to arrange · connect to delegate"}</span>
      <details><summary aria-label="Canvas help">?</summary>
        <p>Connections go from the sender below to the recipient above, and control delegation, not reporting lines.
          Repository grants are checked separately. Link changes are drafts until confirmed.
          Move cards by dragging or using arrow keys; layout is local to this view, not saved.
          Use Tab and the canvas arrow keys to reach offscreen nodes. Manage archived agents in People.</p>
      </details>
    </div>}
    {immersive && <span className="sr-only" role="status">
      {source ? `Choose a recipient for ${byId.get(source)?.name}. Escape cancels. ` : ""}
      {Object.keys(drafts).length ? `${Object.keys(drafts).length} agent teams have unsaved connection changes.` : ""}
    </span>}
    {children}
  </div>;
}
