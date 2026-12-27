/**
 * Presentation-only commute progress. Identities prevent a replacement actor
 * in the same desk slot from inheriting its predecessor's animation.
 */
export type VisualResident = { slot: number; identity: string; eligible: boolean };
export type VisualCommute = { identity: string; progress: number };

export function isVisualHomeTime(clock: number): boolean {
  const remainder = clock % 1;
  const normalized = remainder < 0 ? remainder + 1 : remainder;
  const seconds = normalized * 86400 + 1e-6;
  return seconds < 8 * 3600 || seconds >= 17 * 3600;
}

export function advanceVisualCommutes(
  previous: ReadonlyMap<number, VisualCommute>,
  residents: readonly VisualResident[],
  clock: number,
  deltaSeconds: number,
  reducedMotion: boolean,
): Map<number, VisualCommute> {
  const next = new Map<number, VisualCommute>();
  const nighttime = isVisualHomeTime(clock);
  const step = Math.max(0, Math.min(deltaSeconds, 0.2)) / 1.8;
  for (const resident of residents) {
    const target = nighttime && resident.eligible ? 1 : 0;
    const existing = previous.get(resident.slot);
    const current = existing?.identity === resident.identity ? existing.progress : target;
    const progress = reducedMotion ? target : current < target ? Math.min(target, current + step) : Math.max(target, current - step);
    next.set(resident.slot, { identity: resident.identity, progress });
  }
  return next;
}
