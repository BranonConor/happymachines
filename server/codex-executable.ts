import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export async function codexExecutable({
  configuredPath = process.env.HAPPYMACHINES_CODEX_PATH,
  bundledPath = fileURLToPath(new URL("../node_modules/.bin/codex", import.meta.url)),
}: { configuredPath?: string; bundledPath?: string } = {}): Promise<string> {
  const selected = configuredPath || bundledPath;
  try {
    await access(selected, constants.X_OK);
  } catch {
    if (configuredPath) throw new Error("The Codex CLI path in HAPPYMACHINES_CODEX_PATH is not executable.");
    throw new Error("The packaged Codex CLI is unavailable. Restore HappyMachines dependencies, including optional platform packages, or configure HAPPYMACHINES_CODEX_PATH with Codex 0.138.0.");
  }
  return selected;
}
