import { useEffect, useRef } from "react";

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
    <path className="provider-entry-face-eye" d="M60 108.238V102.313L76.3893 95.9652V95.2727L60 88.9248V83L80.0827 91.0023V100.236L60 108.238Z" />
    <path d="M87.0537 116.548V111.008H110.753V116.548H87.0537Z" />
    <path className="provider-entry-face-star" d="M132.036 107.007L127.073 98.5044L127.765 95.8498L130.497 96.0037L137.076 103.352L132.036 107.007ZM123.495 107.007L118.455 103.352L125.034 96.0037L127.765 95.8498L128.458 98.5044L123.495 107.007ZM125.495 97.3503L115.8 95.2343L117.762 89.3095L126.765 93.3106L127.765 95.8498L125.495 97.3503ZM127.765 95.8498L125.649 94.1186L124.649 84.3081H130.881L129.881 94.1186L127.765 95.8498ZM130.035 97.3503L127.765 95.8498L128.765 93.3106L137.768 89.3095L139.73 95.2343L130.035 97.3503Z" />
  </svg>;
}
