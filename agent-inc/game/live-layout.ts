import type { Point } from "./simulation";
import { LIVE_OFFICE_ENVIRONMENT } from "./environment-content";

const environment = LIVE_OFFICE_ENVIRONMENT;
export const LIVE_ROOM = environment.room;
export const LIVE_COFFEE_Z = environment.coffee.z;
export const LIVE_COFFEE_COUNTER = environment.coffee.counter;
export const LIVE_DIVIDER_X = environment.divider.x;
export const LIVE_DIVIDER_START_Z = environment.divider.startZ;
export const LIVE_DIVIDER_END_Z = environment.divider.endZ;
export const LIVE_AISLE_Z = environment.divider.aisleZ;
export const LIVE_DIVIDER_PLANTS = environment.divider.plants.map((point) => ({ ...point, size: 1.1 }));

export const EXTRA_DESKS: readonly Point[] = environment.desks.slice(environment.defaultDeskCount);

export const MIN_LIVE_DESKS = environment.defaultDeskCount;
export const MIN_VISIBLE_LIVE_DESKS = MIN_LIVE_DESKS + 4;
export const MAX_LIVE_DESKS = MIN_LIVE_DESKS + EXTRA_DESKS.length;
export const LIVE_RUG_X = environment.lounge.rugX;
export const LIVE_LOUNGE_Z = environment.lounge.z;
export const LIVE_LOUNGE_SOFA_X = environment.lounge.sofaX;
export const LIVE_LOUNGE_SEATS_PER_WING = environment.lounge.seatsPerWing;
export const LOUNGE_SPOTS: readonly Point[] = environment.lounge.seats;

export function assignLoungeSpots(idle: readonly boolean[]): (Point | null)[] {
  const occupied = [0, 0];
  return idle.map((isIdle, index) => {
    if (!isIdle) return null;
    const side = index % 2;
    const spot = LOUNGE_SPOTS[occupied[side]++ * 2 + side];
    if (!spot) throw new RangeError(`No lounge spot for wing worker ${index}`);
    return spot;
  });
}

export function isLoungeSeat(point: Point): boolean {
  return LOUNGE_SPOTS.some((seat, index) =>
    index < LIVE_LOUNGE_SEATS_PER_WING * 2 && seat.x === point.x && seat.z === point.z);
}

const DESK_PROPS = ["plant", "mug", "lamp", "books", "notes", "headphones"] as const;
export type DeskProp = typeof DESK_PROPS[number];

export function deskPropsFor(index: number): readonly [DeskProp, DeskProp] {
  const seed = (Math.imul(index + 19, 0x9e3779b1) ^ Math.imul(index + 7, 0x85ebca6b)) >>> 0;
  const first = seed % DESK_PROPS.length;
  const second = (first + 1 + ((seed >>> 8) % (DESK_PROPS.length - 1))) % DESK_PROPS.length;
  return [DESK_PROPS[first], DESK_PROPS[second]];
}

export function liveDeskCount(workers: number): number {
  return Math.max(MIN_VISIBLE_LIVE_DESKS, Math.min(MAX_LIVE_DESKS, workers));
}

// Cross between desk sections through the open aisle, not through a divider.
export function routeAroundDividers(from: Point, to: Point): Point[] {
  const section = (x: number) => x < -LIVE_DIVIDER_X ? -1 : x > LIVE_DIVIDER_X ? 1 : 0;
  if (section(from.x) === section(to.x)) return [];
  return [
    { x: from.x, z: LIVE_AISLE_Z },
    { x: to.x, z: LIVE_AISLE_Z },
  ];
}
