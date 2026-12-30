/** Axis-aligned rear-wall geometry in world coordinates. */
export type ShellWallBounds = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bottom: number;
  top: number;
};

export type ShellWallOpening = {
  id: string;
  minX: number;
  maxX: number;
  bottom: number;
  top: number;
};

export type ShellWallSegmentation = {
  ownerId: string;
  bounds: ShellWallBounds;
  openings: readonly ShellWallOpening[];
};

/**
 * Subtract openings from a wall without turning the remaining structure into
 * one enclosing obstacle. The returned boxes partition the solid wall.
 */
export function segmentShellWall({ ownerId, bounds, openings }: ShellWallSegmentation): ShellWallBounds[] {
  const validId = (id: unknown): id is string => typeof id === "string" && /^[a-z][a-z0-9-]*$/.test(id);
  if (!validId(ownerId) || !bounds ||
      ![bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, bounds.bottom, bounds.top].every(Number.isFinite) ||
      bounds.minX >= bounds.maxX || bounds.minZ >= bounds.maxZ || bounds.bottom >= bounds.top ||
      !Array.isArray(openings) || openings.length > 16) {
    throw new RangeError("Invalid shell wall bounds or owner.");
  }
  const ids = new Set<string>();
  for (const opening of openings) {
    if (!opening || !validId(opening.id) || ids.has(opening.id) ||
        ![opening.minX, opening.maxX, opening.bottom, opening.top].every(Number.isFinite) ||
        opening.minX < bounds.minX || opening.maxX > bounds.maxX ||
        opening.bottom < bounds.bottom || opening.top > bounds.top ||
        opening.minX >= opening.maxX || opening.bottom >= opening.top) {
      throw new RangeError("Invalid shell wall opening.");
    }
    ids.add(opening.id);
  }
  for (let i = 0; i < openings.length; i++) {
    for (let j = i + 1; j < openings.length; j++) {
      const a = openings[i]!, b = openings[j]!;
      if (a.minX < b.maxX && b.minX < a.maxX && a.bottom < b.top && b.bottom < a.top) {
        throw new RangeError("Shell wall openings overlap.");
      }
    }
  }

  const xs = [...new Set([bounds.minX, bounds.maxX, ...openings.flatMap(item => [item.minX, item.maxX])])]
    .sort((a, b) => a - b);
  const ys = [...new Set([bounds.bottom, bounds.top, ...openings.flatMap(item => [item.bottom, item.top])])]
    .sort((a, b) => a - b);
  const solids: ShellWallBounds[] = [];
  for (let x = 0; x < xs.length - 1; x++) {
    for (let y = 0; y < ys.length - 1; y++) {
      const minX = xs[x]!, maxX = xs[x + 1]!, bottom = ys[y]!, top = ys[y + 1]!;
      if (openings.some(item => minX >= item.minX && maxX <= item.maxX &&
          bottom >= item.bottom && top <= item.top)) continue;
      solids.push({ minX, maxX, minZ: bounds.minZ, maxZ: bounds.maxZ, bottom, top });
    }
  }
  return solids;
}
