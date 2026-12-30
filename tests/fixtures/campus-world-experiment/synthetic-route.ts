export type RoutePoint = { x: number; y: number; z: number };

// A fixed demonstration route, not collision detection or application navigation.
export const courtyardRoute: readonly RoutePoint[] = [
  { x: -2.7, y: .14, z: 6.55 },
  { x: -1.6, y: .14, z: 5.4 },
  { x: 0, y: .14, z: 4.0 },
  { x: 1.7, y: .14, z: 2.1 },
  { x: 2.9, y: .14, z: 1.3 },
  { x: 4.2, y: .14, z: .7 },
];

export function routePosition(route: readonly RoutePoint[], distance: number): RoutePoint {
  if (route.length < 2 || !Number.isFinite(distance)) throw new Error("Invalid synthetic route");
  const lengths = route.slice(1).map((point, index) => {
    const previous = route[index]!;
    const length = Math.hypot(point.x - previous.x, point.y - previous.y, point.z - previous.z);
    if (!Number.isFinite(length) || length === 0) throw new Error("Invalid synthetic route segment");
    return length;
  });
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const loop = ((distance % (total * 2)) + total * 2) % (total * 2);
  let remaining = loop > total ? total * 2 - loop : loop;
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i]!;
    if (remaining <= length) {
      const a = route[i]!, b = route[i + 1]!, t = remaining / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
    }
    remaining -= length;
  }
  return { ...route[route.length - 1]! };
}
