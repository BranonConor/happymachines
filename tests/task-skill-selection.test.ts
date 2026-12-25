import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { taskSkillCandidates, selectedTaskSkillSections } from "../server/room.js";

test("UI tasks prioritize design guidance, including when debugging", () => {
  for (const prompt of [
    "Polish the chat panel",
    "Fix a broken accordion",
    "Update the settings screen",
    "Improve agent-inc-live/src/office.tsx",
    "Redesign the application",
  ]) {
    const skills = taskSkillCandidates(prompt);
    assert.ok(skills.includes("frontend-design"), prompt);
    assert.ok(skills.indexOf("frontend-design") < 5, prompt);
    assert.ok(!skills.includes("shadcn"), prompt);
  }
  assert.ok(taskSkillCandidates("Fix a broken accordion").includes("systematic-debugging"));
});

test("unrelated and pixel-art tasks retain focused skill selection", () => {
  for (const prompt of ["Polish the provider documentation", "Polish the pixel art sprite"]) {
    assert.ok(!taskSkillCandidates(prompt).includes("frontend-design"), prompt);
  }
  assert.ok(taskSkillCandidates("Fix a broken pixel art sprite").includes("happymachines-pixel-art"));
});

test("only available skill excerpts consume the bounded context slots", async () => {
  const prompt = "Fix a broken accessible accordion";
  const read = (available: string[]) => async (name: string, limit: number) =>
    available.includes(name) ? `${name}:${"x".repeat(limit)}` : undefined;
  const base = ["happymachines-engineering", "verification-before-completion", "systematic-debugging", "frontend-design"];
  const withoutOptional = await selectedTaskSkillSections(prompt, read([...base, "web-design-guidelines"]));
  assert.equal(withoutOptional.length, 5);
  assert.ok(withoutOptional[3].startsWith("frontend-design:"));
  assert.ok(withoutOptional[4].startsWith("web-design-guidelines:"));
  const withOptional = await selectedTaskSkillSections(prompt, read([...base, "impeccable", "web-design-guidelines"]));
  assert.equal(withOptional.length, 5);
  assert.ok(withOptional[4].startsWith("impeccable:"));
  assert.ok(withOptional.join("").length <= 8_000);
});

test("installed frontend design and brand guidance fit in UI task context", async () => {
  const sections = await selectedTaskSkillSections("Fix a broken accordion", async (name, limit) => {
    try {
      return (await readFile(new URL(`../.agents/skills/${name}/SKILL.md`, import.meta.url), "utf8")).slice(0, limit);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  });
  assert.ok(sections.some(section => section.includes("# Frontend Design")));
  assert.ok(sections.some(section => section.includes("approved system colors and typography")));
});
