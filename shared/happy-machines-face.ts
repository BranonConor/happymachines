export const HAPPY_MACHINES_FACE = {
  eye: "M60 108.238V102.313L76.3893 95.9652V95.2727L60 88.9248V83L80.0827 91.0023V100.236L60 108.238Z",
  mouth: "M87.0537 116.548V111.008H110.753V116.548H87.0537Z",
  star: "M132.036 107.007L127.073 98.5044L127.765 95.8498L130.497 96.0037L137.076 103.352L132.036 107.007ZM123.495 107.007L118.455 103.352L125.034 96.0037L127.765 95.8498L128.458 98.5044L123.495 107.007ZM125.495 97.3503L115.8 95.2343L117.762 89.3095L126.765 93.3106L127.765 95.8498L125.495 97.3503ZM127.765 95.8498L125.649 94.1186L124.649 84.3081H130.881L129.881 94.1186L127.765 95.8498ZM130.035 97.3503L127.765 95.8498L128.765 93.3106L137.768 89.3095L139.73 95.2343L130.035 97.3503Z",
} as const;

// CSS cubic-bezier(.65, 0, .35, 1), including the x-to-time inversion.
function faceEase(x: number): number {
  let low = 0, high = 1;
  for (let i = 0; i < 16; i++) {
    const t = (low + high) / 2;
    const curveX = 3 * (1 - t) ** 2 * t * .65 + 3 * (1 - t) * t ** 2 * .35 + t ** 3;
    if (curveX < x) low = t; else high = t;
  }
  const t = (low + high) / 2;
  return 3 * (1 - t) * t * t + t ** 3;
}

export function happyMachinesFacePose(seconds: number, reducedMotion: boolean): { eyeScale: number; starRotation: number } {
  if (reducedMotion) return { eyeScale: 1, starRotation: 0 };
  const blink = (seconds % 3.8) / 3.8;
  const spin = (seconds % 6.8) / 6.8;
  const eyeScale = blink >= .71 && blink < .725 ? 1 - .88 * faceEase((blink - .71) / .015) :
    blink >= .725 && blink < .74 ? .12 + .88 * faceEase((blink - .725) / .015) : 1;
  const starRotation = spin >= .24 && spin < .35 ? 2 * Math.PI * faceEase((spin - .24) / .11) :
    spin >= .35 && spin < .38 ? 2 * Math.PI * (1 - faceEase((spin - .35) / .03)) : 0;
  return { eyeScale, starRotation };
}
