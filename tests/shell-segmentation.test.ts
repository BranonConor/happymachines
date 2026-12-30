import assert from "node:assert/strict";
import { test } from "node:test";
import { segmentShellWall, type ShellWallSegmentation } from "../agent-inc/game/shell-segmentation.js";

const wall: ShellWallSegmentation = {
  ownerId: "engineering-transition",
  bounds: { minX: 0, maxX: 10, minZ: -2.1, maxZ: -1.9, bottom: 0, top: 3 },
  openings: [{ id: "entrance", minX: 4, maxX: 6, bottom: 0, top: 2 }],
};

test("shell segments preserve solid sides and the header around an opening", () => {
  const solids = segmentShellWall(wall);
  const contains = (x: number, y: number) => solids.some(part =>
    x > part.minX && x < part.maxX && y > part.bottom && y < part.top);
  assert.equal(contains(5, 1), false);
  assert.equal(contains(2, 1), true);
  assert.equal(contains(8, 1), true);
  assert.equal(contains(5, 2.5), true);
  const volume = solids.reduce((sum, part) => sum + (part.maxX - part.minX) *
    (part.maxZ - part.minZ) * (part.top - part.bottom), 0);
  assert.ok(Math.abs(volume - 5.2) < 1e-9);
  assert.deepEqual(segmentShellWall({ ...wall, openings: [] }), [wall.bounds]);
});

test("shell segmentation rejects invalid bounds, ownership and overlapping openings", () => {
  assert.throws(() => segmentShellWall({ ...wall, ownerId: "" }), /owner/);
  assert.throws(() => segmentShellWall({ ...wall, bounds: { ...wall.bounds, maxZ: wall.bounds.minZ } }), /bounds/);
  assert.throws(() => segmentShellWall({ ...wall, openings: [{ ...wall.openings[0]!, maxX: 11 }] }), /opening/);
  assert.throws(() => segmentShellWall({ ...wall, openings: [
    wall.openings[0]!, { id: "overlap", minX: 5, maxX: 7, bottom: 1, top: 3 },
  ] }), /overlap/);
  assert.throws(() => segmentShellWall({ ...wall, openings: [wall.openings[0]!, wall.openings[0]!] }), /opening/);
  assert.throws(() => segmentShellWall({ ...wall, openings: [{ ...wall.openings[0]!, bottom: Number.NaN }] }), /opening/);
  assert.throws(() => segmentShellWall({ ...wall, openings: Array.from({ length: 17 }, (_, index) =>
    ({ id: `open-${index}`, minX: 0, maxX: 1, bottom: 0, top: 1 })) }), /bounds/);
});

test("multiple disjoint openings partition the wall without gaps or overlaps", () => {
  const openings = [
    { id: "door", minX: 1, maxX: 3, bottom: 0, top: 2 },
    { id: "window", minX: 6, maxX: 9, bottom: 1, top: 2.5 },
  ];
  const solids = segmentShellWall({ ...wall, openings });
  for (let x = .125; x < 10; x += .25) for (let y = .125; y < 3; y += .25) {
    const open = openings.some(item => x > item.minX && x < item.maxX && y > item.bottom && y < item.top);
    const count = solids.filter(part => x > part.minX && x < part.maxX && y > part.bottom && y < part.top).length;
    assert.equal(count, open ? 0 : 1, `sample ${x}, ${y}`);
  }
});
