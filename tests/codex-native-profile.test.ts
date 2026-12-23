import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CodexAppServerSession } from "../server/codex.js";

// Opt in only with a trusted, independently verified Codex 0.138.0 executable.
const binary = process.env.HAPPYMACHINES_TEST_CODEX_PATH;

test("native Codex loads the production read and edit profiles", { skip: !binary, timeout: 60_000 }, async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-native-profile-")));
  const workspace = join(root, "workspace");
  const codexHome = join(root, "home = é😀 \"\\\t\n\u0001\u007f");
  const credentialDirectory = join(root, "credentials = é😀 \"\\\t\n\u0001\u007f");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  await Promise.all([mkdir(workspace), mkdir(credentialDirectory)]);
  process.env.HAPPYMACHINES_CODEX_PATH = binary;
  try {
    for (const access of ["read", "edit"] as const) {
      const session = await CodexAppServerSession.start({
        cwd: workspace, codexHome, credentialDirectory, access, model: "gpt-5.4",
        token: "synthetic-invalid-token", getToken: async () => "synthetic-invalid-token",
        permission: async () => ({ kind: "reject", feedback: "Synthetic test." }),
      });
      try {
        assert.ok(session.sessionId);
      } finally {
        await session.disconnect();
      }
    }
  } finally {
    if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
    else process.env.HAPPYMACHINES_CODEX_PATH = original;
    await rm(root, { recursive: true, force: true });
  }
});
