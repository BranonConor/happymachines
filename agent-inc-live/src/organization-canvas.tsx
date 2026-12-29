import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { GripVerticalIcon, MinusIcon, PlusIcon, ScanIcon, Settings2Icon, StarIcon } from "lucide-react";
import { Button } from "./components/ui/button";
import type { OrganizationMember } from "./organization";
import { ResidentSprite } from "./resident-sprite";
import type { OrganizationRole } from "../../shared/organization-roles";

type Point = { x: number; y: number };
type Gesture = { kind: "pan" | "node" | "link"; id: string; start: Point; origin: Point; moved: boolean; pointer: Point; viewOrigin: Point };
const NODE_WIDTH = 220;
const NODE_HEIGHT = 116;
const positionKey = (id: string) => `hm:org-position:v1:${encodeURIComponent(id)}`;

function readPosition(value: string | null): Point | null {
  if (!value) return null;
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== "object" || !("x" in parsed) || !("y" in parsed) ||
      typeof parsed.x !== "number" || typeof parsed.y !== "number" ||
      !Number.isFinite(parsed.x) || !Number.isFinite(parsed.y)) throw new Error("Invalid saved position");
  return { x: parsed.x, y: parsed.y };
}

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
  const autoPanFrame = useRef<number | null>(null);
  const zoomRef = useRef(1);
  const viewRef = useRef<Point>({ x: 0, y: 0 });
  const pendingZoomScroll = useRef<Point | null>(null);
  const didNavigate = useRef(false);
  const touches = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const suppressTouch = useRef(false);
  const layout = useRef<{ key: string; points: Map<string, Point> } | null>(null);
  const loadedPositions = useRef(new Set<string>());
  const nodeHeight = immersive ? 176 : NODE_HEIGHT;
  const [width, setWidth] = useState(300);
  const [height, setHeight] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<Point>({ x: 0, y: 0 });
  const [positions, setPositions] = useState<Record<string, Point>>({});
  const [storageError, setStorageError] = useState("");
  const [pending, setPending] = useState<{ source: string; point: Point } | null>(null);
  const [hoverTarget, setHoverTarget] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [portChoices, setPortChoices] = useState<{ ids: string[]; x: number; y: number } | null>(null);
  const choicePanel = useRef<HTMLDivElement>(null);
  const suppressChoiceClick = useRef(false);
  const setViewOffset = (point: Point) => { viewRef.current = point; setView(point); };
  const persistPosition = (id: string, point: Point) => {
    try { localStorage.setItem(positionKey(id), JSON.stringify(point)); setStorageError(""); }
    catch { setStorageError("Could not save the canvas layout. Changes remain visible until this view closes."); }
  };
  const memberKey = JSON.stringify(members.map(member => member.id));
  useLayoutEffect(() => {
    if (!immersive) return;
    try {
      const saved: Record<string, Point> = {};
      for (const id of JSON.parse(memberKey) as string[]) {
        if (loadedPositions.current.has(id)) continue;
        const point = readPosition(localStorage.getItem(positionKey(id)));
        if (point) saved[id] = point;
        loadedPositions.current.add(id);
      }
      setPositions(previous => ({ ...previous, ...saved }));
      setStorageError("");
    } catch { setStorageError("Could not read the saved canvas layout. Existing positions were not changed."); }
  }, [immersive, memberKey]);
  useEffect(() => {
    if (!immersive) return;
    const update = (event: StorageEvent) => {
      if (!event.key?.startsWith("hm:org-position:v1:")) return;
      try {
        const id = decodeURIComponent(event.key.slice("hm:org-position:v1:".length));
        if (gesture.current?.kind === "node" && gesture.current.id === id) return;
        const point = readPosition(event.newValue);
        setPositions(previous => {
          const next = { ...previous };
          if (point) next[id] = point; else delete next[id];
          return next;
        });
      } catch { setStorageError("Could not read an updated canvas position."); }
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [immersive]);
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
      const children = new Map(group.map(id => [id, [] as string[]]));
      const claimed = new Set(queue.map(({ id }) => id));
      for (let index = 0; index < queue.length || claimed.size < group.length; index++) {
        if (index === queue.length) {
          const id = group.find(candidate => !claimed.has(candidate))!;
          claimed.add(id);
          queue.push({ id, level: 0 });
        }
        const { id, level } = queue[index];
        depths.set(id, level);
        for (const next of byId.get(id)?.memberIds ?? []) if (membersInGroup.has(next) && !claimed.has(next)) {
          claimed.add(next);
          children.get(id)!.push(next);
          queue.push({ id: next, level: level + 1 });
        }
      }
      const spans = new Map<string, number>();
      for (let i = queue.length - 1; i >= 0; i--) {
        const id = queue[i].id;
        spans.set(id, Math.max(260, children.get(id)!.reduce((sum, child) => sum + spans.get(child)!, 0)));
      }
      const roots = queue.filter(({ level }) => level === 0);
      const groupWidth = roots.reduce((sum, { id }) => sum + spans.get(id)!, 0);
      const groupHeight = (Math.max(...depths.values()) + 1) * 210;
      if (left > 32 && left + groupWidth > 1072) {
        left = 32;
        top += bandHeight + 40;
        bandHeight = 0;
      }
      let rootLeft = left;
      const placement = roots.map(({ id, level }) => {
        const item = { id, level, x: rootLeft };
        rootLeft += spans.get(id)!;
        return item;
      });
      for (let i = 0; i < placement.length; i++) {
        const { id, level, x } = placement[i];
        calculatedPoints.set(id, { x: x + (spans.get(id)! - NODE_WIDTH) / 2, y: top + level * 210 });
        let childLeft = x;
        for (const child of children.get(id)!) {
          placement.push({ id: child, level: level + 1, x: childLeft });
          childLeft += spans.get(child)!;
        }
      }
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
    if (autoPanFrame.current !== null) cancelAnimationFrame(autoPanFrame.current);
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
    if (immersive) {
      const current = viewRef.current;
      setViewOffset({ x: x - (x - current.x) * next / before, y: y - (y - current.y) * next / before });
      zoomRef.current = next;
      setZoom(next);
      return;
    }
    const scroll = pendingZoomScroll.current ?? { x: root.scrollLeft, y: root.scrollTop };
    const left = (scroll.x + x) / before * next - x;
    const top = (scroll.y + y) / before * next - y;
    pendingZoomScroll.current = { x: Math.max(0, left), y: Math.max(0, top) };
    zoomRef.current = next;
    setZoom(next);
  };
  useLayoutEffect(() => {
    if (!immersive || didNavigate.current || !width || !height || !members.length) return;
    const minX = Math.min(...[...points.values()].map(point => point.x));
    const minY = Math.min(...[...points.values()].map(point => point.y));
    const maxX = Math.max(...[...points.values()].map(point => point.x + NODE_WIDTH));
    const maxY = Math.max(...[...points.values()].map(point => point.y + nodeHeight));
    const next = Math.max(.000001, Math.min(1, Math.max(1, width - 48) / (maxX - minX),
      Math.max(1, height - 128) / (maxY - minY)));
    zoomRef.current = next;
    setZoom(next);
    setViewOffset({ x: (width - (maxX + minX) * next) / 2, y: (height - (maxY + minY) * next) / 2 });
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
      setViewOffset({ x: viewRef.current.x - (event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX) * factor,
        y: viewRef.current.y - (event.shiftKey && !event.deltaX ? 0 : event.deltaY) * factor });
    };
    root.addEventListener("wheel", pan, { passive: false });
    return () => root.removeEventListener("wheel", pan);
  }, [immersive]);

  const pointFor = (event: PointerEvent): Point => {
    const root = viewport.current!;
    const bounds = root.getBoundingClientRect();
    return immersive ? { x: (event.clientX - bounds.left - viewRef.current.x) / zoomRef.current,
      y: (event.clientY - bounds.top - viewRef.current.y) / zoomRef.current } :
      { x: (event.clientX - bounds.left + root.scrollLeft) / zoomRef.current,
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
      origin: kind === "pan" ? { x: viewport.current!.scrollLeft, y: viewport.current!.scrollTop } : points.get(id)!,
      viewOrigin: viewRef.current, pointer: { x: event.clientX, y: event.clientY }, moved: false };
  };
  const move = (event: PointerEvent) => {
    const active = gesture.current;
    if (pinch.current) return;
    if (!active) return;
    active.pointer = { x: event.clientX, y: event.clientY };
    const dx = event.clientX - active.start.x, dy = event.clientY - active.start.y;
    if (Math.hypot(dx, dy) > 5) active.moved = true;
    if (!active.moved) return;
    if (immersive && active.kind === "node" && autoPanFrame.current === null) {
      const autoPan = () => {
        const current = gesture.current;
        const bounds = viewport.current?.getBoundingClientRect();
        if (!current || current.kind !== "node" || !bounds) { autoPanFrame.current = null; return; }
        const speed = (value: number, min: number, max: number) =>
          value < min + 40 ? Math.min(14, (min + 40 - value) * .3) :
            value > max - 40 ? -Math.min(14, (value - max + 40) * .3) : 0;
        const x = speed(current.pointer.x, bounds.left, bounds.right);
        const y = speed(current.pointer.y, bounds.top, bounds.bottom);
        if (x || y) {
          const next = { x: viewRef.current.x + x, y: viewRef.current.y + y };
          setViewOffset(next);
          setPositions(previous => ({ ...previous, [current.id]: {
            x: current.origin.x + (current.pointer.x - current.start.x - next.x + current.viewOrigin.x) / zoomRef.current,
            y: current.origin.y + (current.pointer.y - current.start.y - next.y + current.viewOrigin.y) / zoomRef.current,
          } }));
        }
        autoPanFrame.current = requestAnimationFrame(autoPan);
      };
      autoPanFrame.current = requestAnimationFrame(autoPan);
    }
    const point = pointFor(event);
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (active.kind === "pan" && viewport.current) {
        if (immersive) setViewOffset({ x: active.viewOrigin.x + dx, y: active.viewOrigin.y + dy });
        else { viewport.current.scrollLeft = active.origin.x - dx; viewport.current.scrollTop = active.origin.y - dy; }
      } else if (active.kind === "node") {
        setPositions(current => ({ ...current, [active.id]: {
          x: immersive ? active.origin.x + (dx - viewRef.current.x + active.viewOrigin.x) / zoomRef.current : Math.max(12, active.origin.x + dx / zoomRef.current),
          y: immersive ? active.origin.y + (dy - viewRef.current.y + active.viewOrigin.y) / zoomRef.current : Math.max(12, active.origin.y + dy / zoomRef.current),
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
    if (autoPanFrame.current !== null) cancelAnimationFrame(autoPanFrame.current);
    autoPanFrame.current = null;
    if (frame.current !== null) { cancelAnimationFrame(frame.current); frame.current = null; }
    setPending(null);
    setHoverTarget(null);
    if (!active?.moved) return;
    ignoreClick.current = active.kind !== "pan";
    if (active.kind === "link") {
      const target = linkTargetAt(event.clientX, event.clientY, active.id);
      if (target && !disabled) onConnect(active.id, target);
    }
    if (active.kind === "node") {
      const x = active.origin.x + (event.clientX - active.start.x - (immersive ? viewRef.current.x - active.viewOrigin.x : 0)) / zoomRef.current;
      const y = active.origin.y + (event.clientY - active.start.y - (immersive ? viewRef.current.y - active.viewOrigin.y : 0)) / zoomRef.current;
      const position = immersive ? { x, y } : { x: Math.max(12, x), y: Math.max(12, y) };
      setPositions(current => ({ ...current, [active.id]: position }));
      if (immersive) persistPosition(active.id, position);
    }
    if (active.kind === "pan" && viewport.current) {
      if (immersive) setViewOffset({ x: active.viewOrigin.x + event.clientX - active.start.x,
        y: active.viewOrigin.y + event.clientY - active.start.y });
      else { viewport.current.scrollLeft = active.origin.x - event.clientX + active.start.x;
        viewport.current.scrollTop = active.origin.y - event.clientY + active.start.y; }
    }
  };
  const cancel = () => {
    const active = gesture.current;
    gesture.current = null;
    if (autoPanFrame.current !== null) cancelAnimationFrame(autoPanFrame.current);
    autoPanFrame.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    if (active?.kind === "node" && active.moved) {
      setPositions(current => ({ ...current, [active.id]: active.origin }));
    }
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
        onClick={() => {
          if (immersive) {
            try { for (const member of members) localStorage.removeItem(positionKey(member.id)); setStorageError(""); }
            catch { setStorageError("Could not clear the saved canvas layout. Try again."); return; }
          }
          didNavigate.current = false; layout.current = null; setPositions({}); setZoom(1); zoomRef.current = 1;
          viewport.current?.scrollTo({ top: 0, left: 0 });
        }}>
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
      onFocusCapture={event => {
        if (!immersive || !(event.target instanceof HTMLElement) || !event.target.closest("[data-org-node]")) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const rect = event.target.getBoundingClientRect();
        const dx = rect.left < bounds.left ? bounds.left + 16 - rect.left :
          rect.right > bounds.right ? bounds.right - 16 - rect.right : 0;
        const dy = rect.top < bounds.top ? bounds.top + 16 - rect.top :
          rect.bottom > bounds.bottom ? bounds.bottom - 16 - rect.bottom : 0;
        if (dx || dy) { didNavigate.current = true; setViewOffset({ x: viewRef.current.x + dx, y: viewRef.current.y + dy }); }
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
        if (immersive && event.target === event.currentTarget) {
          const delta = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[event.key];
          if (delta) { event.preventDefault(); didNavigate.current = true;
            setViewOffset({ x: viewRef.current.x + delta[0], y: viewRef.current.y + delta[1] }); }
        }
      }}>
      <div style={{ width: worldWidth * (immersive ? zoom : 1), height: worldHeight * (immersive ? zoom : 1) }}>
      <div className="org-graph-world" style={{ width: worldWidth, height: worldHeight, transformOrigin: "0 0", transform: immersive ? `translate(${view.x}px, ${view.y}px) scale(${zoom})` : undefined }}>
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
              title="Drag or use arrow keys to move. Layout is saved on this device."
              onPointerDown={event => { ignoreClick.current = false; start(event, "node", member.id); }}
              onClick={() => {
                if (ignoreClick.current) { ignoreClick.current = false; return; }
                if (zoomRef.current >= .7) return;
                didNavigate.current = true;
                changeZoom(1, width / 2, height / 2);
                setViewOffset({ x: width / 2 - point.x - NODE_WIDTH / 2, y: height / 2 - point.y - nodeHeight / 2 });
              }}
              onKeyDown={event => {
                const delta = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key];
                if (!delta) return;
                event.preventDefault(); event.stopPropagation();
                didNavigate.current = true;
                const position = { x: point.x + delta[0], y: point.y + delta[1] };
                setPositions(current => ({ ...current, [member.id]: position }));
                persistPosition(member.id, position);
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
    {immersive && storageError && <p className="org-canvas-notice" role="alert">{storageError}</p>}
    {children}
  </div>;
}
