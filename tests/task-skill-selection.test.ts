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

test("visual polish on application surfaces selects frontend design", () => {
  for (const prompt of [
    "Polish the chat panel",
    "Make the workbench feel more modern",
    "Refresh the layout of the settings screen",
    "Improve the look and feel of agent-inc-live/src/office.tsx",
  ]) {
    assert.ok(selectedTaskSkills(prompt).includes("frontend-design"), prompt);
  }
});

test("unrelated and functional tasks do not select visual design", () => {
  for (const prompt of [
    "Polish the provider documentation",
    "Make the provider runtime more modern",
    "Fix broken chat message ordering in the panel",
    "Improve performance of the workbench",
    "Polish the pixel art sprite",
  ]) {
    assert.ok(!selectedTaskSkills(prompt).includes("frontend-design"), prompt);
  }
  assert.ok(selectedTaskSkills("Polish the pixel art sprite").includes("happymachines-pixel-art"));
  assert.ok(selectedTaskSkills("Fix broken chat message ordering in the panel").includes("systematic-debugging"));
});
