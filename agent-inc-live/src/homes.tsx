import { useLayoutEffect, useRef } from "react";
import { drawAgent, type CharacterAppearanceRef } from "../../agent-inc/game/character-canvas";
import "./homes.css";

type Resident = { slot: number; name: string; session: string; appearance: CharacterAppearanceRef; characterId: string };
type Point = { x: number; y: number };
function HomeFurniture({ slot }: { slot: number }) {
  const props = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    let disposed = false;
    void import("../../agent-inc/game/asset-registry").then(({ approvedSpriteAssetById, approvedSpriteUrl }) => {
      if (!props.current || disposed) return;
      const ids = slot % 2
        ? ["studio-bookcase-review-01", "studio-lounge-sofa-review-01"]
        : ["office-monstera-01", "studio-lounge-sofa-review-01"];
      const images = ids.map((id, index) => {
        const asset = approvedSpriteAssetById(id);
        if (!asset?.sceneEligible) throw new Error(`Home furniture ${id} is not scene eligible.`);
        const image = new Image();
        image.src = approvedSpriteUrl(asset);
        image.alt = "";
        image.onerror = () => console.warn(`Could not load home furniture ${id}`);
        image.className = index ? "home-sofa" : slot % 2 ? "home-bookcase" : "home-plant";
        return image;
      });
      props.current.replaceChildren(...images);
    }).catch(error => console.warn("Could not load home furniture", error));
    return () => { disposed = true; };
  }, [slot]);
  return <span ref={props} />;
}

export function ResidentSprite({ appearance, characterId, className = "home-resident", front = false }: { appearance: CharacterAppearanceRef; characterId: string; className?: string; front?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let disposed = false;
    canvas.width = 32;
    canvas.height = 40;
    drawAgent(context, appearance, "idle", "right");
    void Promise.all([import("../../agent-inc/game/character-content"), import("../../agent-inc/game/authored-character-art")])
      .then(async ([{ characterDefinitionById }, { loadAuthoredCharacterArt }]) => {
        const definition = characterDefinitionById(characterId);
        if (!definition.spriteArt) {
          if (!disposed) drawAgent(context, appearance, "idle", "right");
          return;
        }
        const art = await loadAuthoredCharacterArt(definition.spriteArt);
        try {
          if (disposed) return;
          const image = (front && art.front ? art.front : art.idle.right).image as HTMLCanvasElement;
          canvas.width = image.width;
          canvas.height = image.height;
          context.drawImage(image, 0, 0);
        } finally { art.dispose(); }
      }).catch(error => console.warn("Could not load home resident art", error));
    return () => { disposed = true; };
  }, [appearance, characterId, front]);
  return <canvas ref={ref} width={32} height={40} className={className} aria-hidden="true" />;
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

export function Homes({ residents, project, select, commuteEffects }: {
  residents: Resident[]; project: (slot: number) => Point | null; select: (session: string) => void; commuteEffects: boolean;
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
    if (previous && commuteEffects) {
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
  }, [residents, project, commuteEffects]);
  useLayoutEffect(() => {
    const svg = layer.current;
    if (!svg) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const clear = () => {
      svg.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
      svg.replaceChildren();
    };
    const onPreference = () => { if (preference.matches) clear(); };
    if (!commuteEffects || preference.matches) clear();
    preference.addEventListener("change", onPreference);
    return () => { preference.removeEventListener("change", onPreference); clear(); };
  }, [commuteEffects]);
  return <>
    <svg ref={layer} className="commute-wire" aria-hidden="true" />
    <div ref={row} className="home-row" hidden={!residents.length} role="group" aria-label="At home until 8 AM local time">
      {residents.map(({ session, name, appearance, characterId, slot }) =>
        <button key={session} type="button" className="agent-home" onClick={() => select(session)}
          title={`${name} · At home until 8 AM. Send a message to bring them back.`} aria-label={`Chat with ${name}, at home`}>
          <span aria-hidden="true">
            <HomeFurniture slot={slot} />
            <ResidentSprite appearance={appearance} characterId={characterId} />
          </span>
          <strong>{name}</strong>
        </button>)}
    </div>
  </>;
}
