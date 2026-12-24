import { useEffect, useRef, type CSSProperties } from "react";

const glyphs = ".:+*/\\><_=#01";
const noise = (index: number, seed: number) => {
  const value = Math.sin((index + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  return value - Math.floor(value);
};

const particles = Array.from({ length: 60 }, (_, index) => ({
  glyph: glyphs[Math.floor(noise(index, 43) * glyphs.length)],
  x: 4 + noise(index, 3) * 92,
  y: 4 + noise(index, 13) * 92,
  phase: noise(index, 23) * Math.PI * 2,
}));

export function ProviderEntryDither() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
    const elements = Array.from(root.querySelectorAll<HTMLElement>(".provider-entry-glyph"));
    const states = particles.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
    let pointer: { x: number; y: number } | null = null;
    let frame = 0;
    let previous = 0;
    let bounds = root.getBoundingClientRect();
    const resize = () => { bounds = root.getBoundingClientRect(); };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "mouse") {
        resize();
        pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      }
    };
    const leave = () => { pointer = null; };
    const tick = (time: number) => {
      const step = previous ? Math.min((time - previous) / 16.67, 2) : 1;
      previous = time;
      const t = time / 1000;
      elements.forEach((element, index) => {
        const particle = particles[index];
        const state = states[index];
        const driftX = Math.sin(t * .22 + particle.phase) * 5;
        const driftY = Math.cos(t * .17 + particle.phase * 1.3) * 5;
        let ax = (driftX - state.x) * .003;
        let ay = (driftY - state.y) * .003;
        if (pointer) {
          const dx = bounds.width * particle.x / 100 + state.x - pointer.x;
          const dy = bounds.height * particle.y / 100 + state.y - pointer.y;
          const distance = Math.hypot(dx, dy);
          if (distance > 0 && distance < 110) {
            const force = (1 - distance / 110) * .13;
            ax += dx / distance * force;
            ay += dy / distance * force;
          }
        }
        const friction = Math.pow(.96, step);
        state.vx = (state.vx + ax * step) * friction;
        state.vy = (state.vy + ay * step) * friction;
        state.x = Math.max(-35, Math.min(35, state.x + state.vx * step));
        state.y = Math.max(-35, Math.min(35, state.y + state.vy * step));
        element.style.transform = `translate(${state.x.toFixed(1)}px, ${state.y.toFixed(1)}px)`;
      });
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("resize", resize);
      document.removeEventListener("pointerleave", leave);
      if (frame) cancelAnimationFrame(frame);
      frame = 0; previous = 0; pointer = null;
      states.forEach((state, index) => {
        state.x = state.y = state.vx = state.vy = 0;
        elements[index].style.transform = "";
      });
    };
    const sync = () => {
      stop();
      if (reduced.matches || document.visibilityState !== "visible") return;
      resize();
      window.addEventListener("resize", resize, { passive: true });
      if (finePointer.matches) {
        window.addEventListener("pointermove", move, { passive: true });
        document.addEventListener("pointerleave", leave);
      }
      frame = requestAnimationFrame(tick);
    };
    reduced.addEventListener("change", sync); finePointer.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => { stop(); reduced.removeEventListener("change", sync); finePointer.removeEventListener("change", sync); document.removeEventListener("visibilitychange", sync); };
  }, []);
  return <div ref={ref} className="provider-entry-texture" aria-hidden="true">
    {particles.map((particle, index) => <span className="provider-entry-glyph" key={index}
      style={{ left: `${particle.x}%`, top: `${particle.y}%` } as CSSProperties}>{particle.glyph}</span>)}
  </div>;
}
