import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { environmentFloorObstacleBounds } from "../agent-inc/game/environment-content";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs";
import { createLiveWorldScene } from "../agent-inc-live/src/live-world-simulation";
import { advanceCeoStroll, createCeoStroll, livingCompanyStrollEnvironment, livingCompanyStrollRoute } from "../agent-inc-live/src/ceo-stroll";

const island = loadEnvironmentPacks([{
  fileName: "happymachines.living-company.json",
  content: await readFile(new URL("../agent-inc/game/environments/happymachines.living-company.json", import.meta.url), "utf8"),
}])[0]!;
const home = { x: 6.4, z: 5.25 };
const stops = [{ x: 5.9, z: 1.6 }, { x: 0, z: -3.6 }, { x: -5.9, z: 1.2 }, home];

test("CEO stroll routes stay within the island and clear visible buildings and vegetation", () => {
  const nav = livingCompanyStrollEnvironment(island);
  const obstacles = environmentFloorObstacleBounds(nav);
  const clearance = nav.navigation!.characterClearance!;
  for (const [index, from] of [home, ...stops.slice(0, -1)].entries()) {
    const to = stops[index]!;
    const route = livingCompanyStrollRoute(from, to, island);
    assert.ok(route, `safe route to stop ${index}`);
    const points = [from, ...route];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      assert.ok(a.x === b.x || a.z === b.z, "segments remain orthogonal");
      for (let step = 0; step <= 100; step++) {
        const x = a.x + (b.x - a.x) * step / 100, z = a.z + (b.z - a.z) * step / 100;
        assert.ok(Math.abs(x) <= 9.5 && z >= -7.4 && z <= 7.4);
        assert.ok(obstacles.every(rect => x <= rect.minX - clearance + 1e-8 ||
          x >= rect.maxX + clearance - 1e-8 || z <= rect.minZ - clearance + 1e-8 ||
          z >= rect.maxZ + clearance - 1e-8), `route ${index} crosses an obstacle at ${x}, ${z}`);
      }
    }
  }
  assert.equal(livingCompanyStrollRoute(home, { x: 0, z: -6 }, island), null);
  assert.equal(livingCompanyStrollRoute(home, { x: 10, z: 0 }, island), null);
});

test("CEO stroll pauses, visits departments, returns home, and freezes when disallowed", () => {
  const agent = createLiveWorldScene(island).agents[0]!;
  Object.assign(agent, home, { target: { ...home } });
  const stroll = createCeoStroll("ceo");
  const tick = (allowed = true, idle = true) => advanceCeoStroll(stroll, agent, island, .05, { allowed, idle });
  for (let i = 0; i < 80; i++) tick();
  assert.deepEqual({ x: agent.x, z: agent.z }, home);
  while (!stroll.route.length) tick();
  for (let i = 0; i < 15; i++) tick();
  const frozen = { x: agent.x, z: agent.z };
  for (let i = 0; i < 100; i++) tick(false);
  assert.deepEqual({ x: agent.x, z: agent.z }, frozen);
  assert.equal(agent.state, "idle");
  const visited: number[] = [];
  let previous = stroll.nextDestination;
  for (let i = 0; i < 4000 && visited.length < 4; i++) {
    tick();
    if (stroll.nextDestination !== previous) {
      visited.push(previous);
      assert.deepEqual({ x: agent.x, z: agent.z }, stops[previous]);
      previous = stroll.nextDestination;
    }
  }
  assert.deepEqual(visited, [0, 1, 2, 3]);
  assert.deepEqual({ x: agent.x, z: agent.z }, home);
  agent.taskId = 1;
  assert.equal(tick(true, false), true);
  assert.deepEqual({ x: agent.x, z: agent.z }, home);
  assert.equal(agent.state, "working");
  assert.equal(advanceCeoStroll(createCeoStroll("new"), agent, island, .05, { allowed: true, idle: false }), false,
    "normal work presentation retains control when no stroll has started");
});
