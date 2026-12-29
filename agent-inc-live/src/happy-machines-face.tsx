import { useEffect, useRef } from "react";
import { HAPPY_MACHINES_FACE } from "../../shared/happy-machines-face";

export function HappyMachinesFace() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const face = ref.current;
    if (!face) return;
    const observer = new IntersectionObserver(([entry]) => {
      face.dataset.idleActive = String(entry.isIntersecting);
    }, { threshold: 0.2 });
    observer.observe(face);
    const syncVisibility = () => { face.dataset.paused = String(document.visibilityState === "hidden"); };
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", syncVisibility); };
  }, []);
  return <svg ref={ref} className="provider-entry-face" viewBox="50 50 100 100" fill="none" aria-hidden="true" focusable="false">
    <path className="provider-entry-face-eye" d={HAPPY_MACHINES_FACE.eye} />
    <path d={HAPPY_MACHINES_FACE.mouth} />
    <path className="provider-entry-face-star" d={HAPPY_MACHINES_FACE.star} />
  </svg>;
}
