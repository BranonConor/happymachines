import assert from "node:assert/strict";
import { link, mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { composeTaskPrompt, taskContextSources, taskRepositoryGuidance, taskSkillCandidates, taskSkillContext } from "../server/room.js";
import { createResearchWorktree, researchRepository } from "../server/repository.js";

test("task routing distinguishes ordinary fixes, UI animation and character clips", () => {
  const accordion = taskSkillCandidates("Fix an accessible accordion");
  assert.ok(accordion.includes("systematic-debugging"));
  assert.ok(accordion.includes("embedded-design-guidance"));
  assert.ok(accordion.includes("web-design-guidelines"));
  assert.ok(!accordion.includes("frontend-design"));
  assert.ok(!taskSkillCandidates("Fix a typo in the provider documentation").includes("systematic-debugging"));
  assert.ok(!taskSkillCandidates("Animate the settings panel").includes("happymachines-pixel-art"));
  assert.ok(!taskSkillCandidates("Animate the character settings panel").includes("happymachines-pixel-art"));
  assert.ok(taskSkillCandidates("Animate the agent character walk cycle").includes("happymachines-pixel-art"));
  assert.ok(taskSkillCandidates("Animate the agent character walk cycle in the workspace").includes("happymachines-pixel-art"));
  assert.ok(taskSkillCandidates("Animate the pixel-art character").includes("happymachines-pixel-art"));
  assert.ok(!taskSkillCandidates("Polish provider documentation").includes("embedded-design-guidance"));
});

test("adaptation and bundled skill discovery have separate names and retained attribution", async () => {
  const content = await readFile(new URL("../docs/embedded-design-guidance/README.md", import.meta.url), "utf8");
  const provenance = await readFile(new URL("../docs/embedded-design-guidance/PROVENANCE.md", import.meta.url), "utf8");
  assert.match(content, /non-executing adaptation/);
  assert.match(content, /representative vertical slice/);
  assert.match(provenance, /Apache-2\.0/);
  assert.match(provenance, /omitting executable/);
  await assert.rejects(readFile(new URL("../.agents/skills/impeccable/SKILL.md", import.meta.url)), { code: "ENOENT" });
  await assert.rejects(readFile(new URL("../.agents/skills/frontend-design/SKILL.md", import.meta.url)), { code: "ENOENT" });
  assert.ok((await readFile(new URL("../docs/embedded-design-guidance/LICENSE", import.meta.url), "utf8")).includes("Apache License"));
  assert.ok((await readFile(new URL("../docs/embedded-design-guidance/NOTICE.md", import.meta.url), "utf8")).includes("Third-Party"));
});

test("edit and read-only context deliver bounded material with honest provenance and access boundaries", async () => {
  const temp = await realpath(await mkdtemp(join(tmpdir(), "hm-skill-test-")));
  const repo = join(temp, "repo");
  const worktrees = join(temp, "worktrees");
  try {
    await mkdir(join(repo, ".agents/skills/happymachines-engineering"), { recursive: true });
    await mkdir(join(repo, "docs/embedded-design-guidance"), { recursive: true });
    await writeFile(join(repo, "AGENTS.md"), `${"a".repeat(7_500)}\nFINAL RULE`);
    await writeFile(join(repo, ".agents/skills/happymachines-engineering/SKILL.md"), `private-skill-content ${"x".repeat(2_000)}`);
    await writeFile(join(repo, "docs/embedded-agent-guidance.md"), "Public actionable fallback");
    await writeFile(join(repo, "docs/embedded-design-guidance/README.md"), "Public complete design instructions");
    execFileSync("git", ["init", "-q", repo]);
    execFileSync("git", ["-C", repo, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", repo, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", repo, "add", "."]);
    execFileSync("git", ["-C", repo, "commit", "-qm", "fixture"]);
    const grant = await createResearchWorktree(worktrees, { path: repo, name: "test/repo" }, "agent");
    const guidance = await taskRepositoryGuidance(worktrees, grant, "agent", "Update the panel", text => text);
    assert.ok(guidance?.references.includes("AGENTS.md (truncated)"));
    const skills = await taskSkillContext(worktrees, grant, "agent", "Fix an accessible accordion", value => value.replace("private-skill-content", "[redacted]"));
    assert.ok(skills?.includes("[redacted]"));
    assert.ok(!skills?.includes("private-skill-content"));
    assert.ok(skills?.includes("Public complete design instructions"));
    assert.ok(skills?.includes("web-design-guidelines (unavailable project skill)"));
    assert.ok(skills?.includes("read the complete file with authorized worktree tools"));
    const provenance = taskContextSources({ skills });
    assert.ok(provenance?.[0].references.some(value => value.includes("happymachines-engineering/SKILL.md (excerpt)")));
    assert.ok(provenance?.[0].references.some(value => value.includes("embedded-design-guidance/README.md (included)")));
    assert.ok(!JSON.stringify(provenance).includes(temp));
    await assert.rejects(taskSkillContext(worktrees, grant, "different-agent", "Update the panel"));

    const snapshot = { path: repo, name: "test/repo", scope: "session" as const,
      remote: { fullName: "test/repo", url: "https://github.com/test/repo.git", ref: "main", commit: "a".repeat(40), path: repo,
        privacy: "public" as const, fetchedAt: 0 } };
    const readonly = await taskSkillContext(worktrees, snapshot, "agent", "Fix an accessible accordion");
    assert.ok(readonly?.includes("Public actionable fallback"));
    assert.ok(readonly?.includes("Public complete design instructions"));
    assert.ok(readonly?.includes("happymachines-engineering (unavailable project skill)"));
    assert.ok(!readonly?.includes("private-skill-content"));
    await assert.rejects(researchRepository(snapshot, "read", ".agents/skills/happymachines-engineering/SKILL.md"), /Hidden/);
    assert.match(await researchRepository(snapshot, "read", "docs/embedded-design-guidance/README.md"), /Public complete design instructions/);
    assert.equal(await taskSkillContext(worktrees, { path: repo, name: "test/repo", scope: "session" }, "agent", "Update the panel"), undefined);

    await rm(join(grant.worktree!.path, "docs/embedded-design-guidance/README.md"));
    await symlink(join(temp, "outside"), join(grant.worktree!.path, "docs/embedded-design-guidance/README.md"));
    const blocked = await taskSkillContext(worktrees, grant, "agent", "Update the panel");
    assert.ok(blocked?.includes("embedded-design-guidance (unavailable project skill)"));
    assert.ok(!blocked?.includes("Public complete design instructions"));
    await rm(join(grant.worktree!.path, "docs/embedded-design-guidance/README.md"));
    await writeFile(join(temp, "outside"), "OUTSIDE SECRET");
    await link(join(temp, "outside"), join(grant.worktree!.path, "docs/embedded-design-guidance/README.md"));
    const hardlink = await taskSkillContext(worktrees, grant, "agent", "Update the panel");
    assert.ok(hardlink?.includes("embedded-design-guidance (unavailable project skill)"));
    assert.ok(!hardlink?.includes("OUTSIDE SECRET"));
    await assert.rejects(taskSkillContext(worktrees, grant, "agent", "Update the panel", () => { throw new Error("redactor unavailable"); }), /redactor unavailable/);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test("long user prompts reserve selected material while recording other omissions", () => {
  const user = `Fix an accessible accordion ${"x".repeat(16_000)}`;
  const skills = "--- docs/embedded-design-guidance/README.md (selected project guidance) ---\nDesign content";
  const result = composeTaskPrompt(user, [
    { label: "Task handoff", content: "handoff" },
    { label: "Project skills", content: skills, priority: true },
    { label: "Team handoff", content: "team" },
  ]);
  assert.equal(result.prompt, `${user}\n\n${skills}`);
  assert.deepEqual(result.omittedContextSources, ["Task handoff", "Team handoff"]);
  assert.deepEqual(taskContextSources({ skills })?.[0].references, ["docs/embedded-design-guidance/README.md (included)"]);
  assert.deepEqual(taskContextSources({ skills, skillsOmitted: true })?.[0].references, ["docs/embedded-design-guidance/README.md (omitted)"]);
});
