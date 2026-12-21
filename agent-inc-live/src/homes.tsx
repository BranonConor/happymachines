import { useLayoutEffect, useRef } from "react";
import { drawAgent, type CharacterAppearanceRef } from "../../agent-inc/game/character-canvas";
import "./homes.css";

type Resident = { slot: number; name: string; session: string; appearance: CharacterAppearanceRef };
type Point = { x: number; y: number };
function HomeFurniture({ slot }: { slot: number }) {
  const props = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    let disposed = false;
    void import("../../agent-inc/game/sprite-art").then(({ monsteraArt, loungeSofaArt }) => {
      if (!props.current || disposed) return;
      const plant = monsteraArt(slot);
      const sofa = loungeSofaArt(slot % 2 ? "left" : "right");
      plant.image.className = "home-plant";
      sofa.image.className = "home-sofa";
      props.current.replaceChildren(plant.image, sofa.image);
      plant.dispose();
      sofa.dispose();
    }).catch(error => console.warn("Could not load home furniture", error));
    return () => { disposed = true; };
  }, [slot]);
  return <span ref={props} />;
}

function ResidentSprite({ appearance, small = false }: { appearance: CharacterAppearanceRef; small?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const context = ref.current?.getContext("2d");
    if (context) drawAgent(context, appearance, small ? "idle" : "coffee", small ? "left" : "right");
  }, [appearance, small]);
  return <canvas ref={ref} width={32} height={40} className={small ? "home-child" : "home-resident"} />;
}

function sendPacket(layer: SVGSVGElement, from: Point, to: Point) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const wire = document.createElementNS(layer.namespaceURI!, "path") as SVGPathElement;
  const bend = from.y + (to.y - from.y) * 0.52;
  wire.setAttribute("d", `M${from.x} ${from.y} V${bend} L${to.x} ${bend + (to.y - bend) * 0.45} V${to.y}`);
  wire.setAttribute("pathLength", "1");
  const packet = wire.cloneNode() as SVGPathElement;
  packet.setAttribute("class", "commute-pulse");
  layer.append(wire, packet);
  const flight = packet.animate([{ strokeDashoffset: "0.07" }, { strokeDashoffset: "-1" }],
    { duration: 550, easing: "ease-in-out" });
  const clear = () => { wire.remove(); packet.remove(); };
  flight.onfinish = flight.oncancel = clear;
}

export function Homes({ residents, project, select }: {
  residents: Resident[]; project: (slot: number) => Point | null; select: (session: string) => void;
}) {
  const layer = useRef<SVGSVGElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const last = useRef<Map<string, { slot: number; point: Point }> | null>(null);
  useLayoutEffect(() => {
    const svg = layer.current;
    const strip = row.current;
    if (!strip || !svg) return;
    const current = new Map<string, { slot: number; point: Point }>();
    function measure() {
      residents.forEach(({ session, slot }, i) => {
        const rect = strip!.children[i]?.getBoundingClientRect();
        if (rect) current.set(session, { slot, point: { x: rect.left + rect.width / 2, y: rect.top + 40 } });
      });
    }
    measure();
    const previous = last.current;
    if (previous) {
      for (const [key, home] of previous) {
        const desk = !current.has(key) && project(home.slot);
        if (desk) sendPacket(svg, home.point, desk);
      }
      for (const [key, home] of current) {
        const desk = !previous.has(key) && project(home.slot);
        if (desk) sendPacket(svg, desk, home.point);
      }
    }
    last.current = current;
    strip.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      strip.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [residents, project]);
  return <>
    <svg ref={layer} className="commute-wire" aria-hidden="true" />
    <div ref={row} className="home-row" hidden={!residents.length} role="group" aria-label="At home until 8 AM local time">
      {residents.map(({ session, name, appearance, slot }) =>
        <button key={session} type="button" className="agent-home" onClick={() => select(session)}
          title={`${name} · At home until 8 AM. Send a message to bring them back.`} aria-label={`Chat with ${name}, at home`}>
          <span aria-hidden="true">
            <HomeFurniture slot={slot} />
            <ResidentSprite appearance={appearance} /><ResidentSprite appearance={(slot + 3) % 8} small />
          </span>
          <strong>{name}</strong>
        </button>)}
    </div>
  </>;
}
