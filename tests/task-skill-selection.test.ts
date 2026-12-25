import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { composeTaskPrompt, taskContextSources, taskRepositoryGuidance, taskSkillCandidates, taskSkillContext,
  selectedTaskSkillSections } from "../server/room.js";
import { createResearchWorktree } from "../server/repository.js";

test("UI debugging retains creative, accessibility, verification and debugging skills", () => {
  const skills = taskSkillCandidates("Fix a broken accessible accordion");
  for (const name of ["impeccable", "web-design-guidelines", "systematic-debugging", "verification-before-completion"]) {
    assert.ok(skills.includes(name), name);
  }
  assert.ok(!skills.includes("frontend-design"));
  assert.ok(!skills.includes("happymachines-pixel-art"));
});

test("ordinary UI animation does not select pixel art", () => {
  assert.ok(taskSkillCandidates("Animate the settings panel").includes("impeccable"));
  assert.ok(!taskSkillCandidates("Animate the settings panel").includes("happymachines-pixel-art"));
  assert.ok(taskSkillCandidates("Fix a broken pixel art sprite").includes("happymachines-pixel-art"));
  assert.ok(!taskSkillCandidates("Polish provider documentation").includes("impeccable"));
});

test("skill selection skips unavailable and oversized sections without starving later skills", async () => {
  const sections = await selectedTaskSkillSections("Fix a broken accessible accordion", async name => {
    if (name === "impeccable") return "x".repeat(8_001);
    if (name === "systematic-debugging") return undefined;
    return name;
  });
  assert.ok(sections.includes("web-design-guidelines"));
  assert.ok(!sections.includes("systematic-debugging"));
  assert.ok(sections.join("").length <= 8_000);
});

test("portable impeccable adaptation includes the workflow and attribution", async () => {
  const content = await readFile(new URL("../.agents/skills/impeccable/SKILL.md", import.meta.url), "utf8");
  assert.match(content, /non-executing adaptation/);
  assert.match(content, /representative vertical slice/);
  assert.match(content, /isolated synthetic preview/);
  assert.match(content, /Apache-2\.0/);
});

test("owned edit worktree reads large guidance and exposes fallback skill references without symlink escapes", async () => {
  const temp = await realpath(await mkdtemp(join(tmpdir(), "hm-skill-test-")));
  const repo = join(temp, "repo");
  const worktrees = join(temp, "worktrees");
  try {
    await mkdir(repo);
    execFileSync("git", ["init", "-q", repo]);
    execFileSync("git", ["-C", repo, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", repo, "config", "user.name", "Test"]);
    await writeFile(join(repo, "AGENTS.md"), `${"a".repeat(7_500)}\nFINAL RULE`);
    await mkdir(join(repo, ".github/skills/impeccable"), { recursive: true });
    await writeFile(join(repo, ".github/skills/impeccable/SKILL.md"), "Fallback instructions");
    execFileSync("git", ["-C", repo, "add", "."]);
    execFileSync("git", ["-C", repo, "commit", "-qm", "fixture"]);
    const grant = await createResearchWorktree(worktrees, { path: repo, name: "test/repo" }, "agent");
    const guidance = await taskRepositoryGuidance(worktrees, grant, "agent", "Update the panel", text => text);
    assert.ok(guidance?.content.includes("Excerpt truncated"));
    assert.ok(guidance?.references.includes("AGENTS.md (truncated)"));
    assert.ok(!guidance?.content.includes("FINAL RULE"));
    const skills = await taskSkillContext(worktrees, grant, "agent", "Fix a broken accessible panel");
    assert.ok(skills?.includes(".github/skills/impeccable/SKILL.md"));
    assert.ok(skills?.includes("web-design-guidelines (unavailable project skill)"));
    const provenance = taskContextSources({ skills, repositoryGuidance: guidance?.references });
    assert.ok(provenance?.find(source => source.label === "Project skills")?.references.some(value => value.includes(".github/skills/impeccable")));
    assert.ok(!JSON.stringify(provenance).includes(temp));

    const agents = join(grant.worktree!.path, ".agents");
    await symlink(join(temp, "outside"), agents);
    const blocked = await taskSkillContext(worktrees, grant, "agent", "Update the panel");
    assert.ok(blocked?.includes(".github/skills/impeccable/SKILL.md"));
    assert.ok(!blocked?.includes(".agents/skills/impeccable/SKILL.md"));
    await assert.rejects(taskSkillContext(worktrees, grant, "different-agent", "Update the panel"));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test("budget omissions are explicit and leave user prompt intact", () => {
  const result = composeTaskPrompt("user request", [
    { label: "Project skills", content: "x".repeat(100) },
    { label: "Task handoff", content: "small" },
  ], 50);
  assert.equal(result.prompt, "user request\n\nsmall");
  assert.deepEqual(result.omittedContextSources, ["Project skills"]);
  const sources = taskContextSources({ skills: "--- .github/skills/impeccable/SKILL.md (selected project skill) ---", skillsOmitted: true });
  assert.ok(sources?.[0].references[0].includes("(omitted)"));
});
