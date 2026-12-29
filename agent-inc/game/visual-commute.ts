/**
 * Presentation-only commute progress. Identities prevent a replacement actor
 * in the same desk slot from inheriting its predecessor's animation.
 */
export type VisualResident = { slot: number; identity: string; eligible: boolean };
export type VisualCommute = { identity: string; progress: number; pause?: number };
const QUEUE_POINT = 1 / 3;
const TRAVEL_SECONDS = 3.6;
const DEPARTURE_PAUSE_SECONDS = .45;

export function visualCommuteEffects(previous: VisualCommute | undefined, current: VisualCommute | undefined,
  reducedMotion: boolean): { delta: number; wire: boolean; spark: boolean } {
  const delta = previous && current && previous.identity === current.identity ? current.progress - previous.progress : 0;
  const moving = !reducedMotion && delta !== 0;
  return { delta, wire: !!current && moving && current.progress > QUEUE_POINT && current.progress < 1, spark: moving };
}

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
  const elapsed = Math.max(0, Math.min(deltaSeconds, 0.2));
  const step = elapsed / TRAVEL_SECONDS;
  const ordered = [...residents].sort((a, b) => a.slot - b.slot);
  const targets = new Map<number, number>();
  for (const resident of ordered) {
    const target = nighttime && resident.eligible ? 1 : 0;
    targets.set(resident.slot, target);
    const existing = previous.get(resident.slot);
    const current = existing?.identity === resident.identity ? existing.progress : target;
    next.set(resident.slot, { identity: resident.identity, progress: reducedMotion ? target : current });
  }
  if (reducedMotion || !next.size) return next;

  // Walking to and from the office queue can happen concurrently. Only the
  // shared route from the queue to the apartments is occupied exclusively.
  for (const [slot, state] of next) {
    const target = targets.get(slot)!;
    if (state.progress < QUEUE_POINT || !target && state.progress === QUEUE_POINT) {
      state.progress = target ? Math.min(QUEUE_POINT, state.progress + step) : Math.max(0, state.progress - step);
    }
  }
  const validPrevious = ordered.flatMap(resident => {
    const entry = previous.get(resident.slot);
    return entry?.identity === resident.identity ? [entry] : [];
  });
  let pause = Math.max(0, ...validPrevious.map(entry => entry.pause ?? 0)) - elapsed;
  const inFlight = ordered.find(resident => {
    const progress = next.get(resident.slot)!.progress;
    return progress > QUEUE_POINT && progress < 1;
  });
  const waiting = ordered.find(resident => {
    const progress = next.get(resident.slot)!.progress;
    return targets.get(resident.slot) === 1 ? progress === QUEUE_POINT : progress === 1;
  });
  const active = inFlight ?? (pause <= 0 ? waiting : undefined);
  if (active) {
    const state = next.get(active.slot)!;
    const target = targets.get(active.slot)!;
    state.progress = target ? Math.min(1, state.progress + step) : Math.max(QUEUE_POINT, state.progress - step);
    if (state.progress === target || !target && state.progress === QUEUE_POINT) pause = DEPARTURE_PAUSE_SECONDS;
  }
  if (pause > 0) for (const state of next.values()) state.pause = pause;
  return next;
}
