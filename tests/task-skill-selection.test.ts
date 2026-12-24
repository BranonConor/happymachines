import assert from "node:assert/strict";
import { test } from "node:test";
import { selectedTaskSkills } from "../server/room.js";

test("UI skill selection does not impose shadcn styling and prioritizes visual and accessibility guidance", () => {
  const skills = selectedTaskSkills("Redesign the chat panel for accessibility and keyboard interaction");
  assert.deepEqual(skills, [
    "happymachines-engineering",
    "verification-before-completion",
    "frontend-design",
    "web-design-guidelines",
  ]);
  assert.ok(!selectedTaskSkills("Style the button in agent-inc-live/src/office.tsx").includes("shadcn"));
  assert.ok(selectedTaskSkills("Style the button in agent-inc-live/src/office.tsx").includes("vercel-react-best-practices"));
});

test("skill selection retains bounded debugging and pixel-art guidance", () => {
  assert.deepEqual(selectedTaskSkills("Fix a broken pixel art sprite"), [
    "happymachines-engineering",
    "verification-before-completion",
    "systematic-debugging",
    "happymachines-pixel-art",
  ]);
});
