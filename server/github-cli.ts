import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { delimiter, join } from "node:path";

export function githubCliSearchPath(path: string): string {
  return [...new Set([...path.split(delimiter).filter(Boolean), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"])].join(delimiter);
}
export async function githubCliExecutable(path = process.env.PATH ?? ""): Promise<string> {
  for (const directory of githubCliSearchPath(path).split(delimiter)) {
    const file = join(directory, process.platform === "win32" ? "gh.exe" : "gh");
    try { await access(file, constants.X_OK); return file; }
    catch (error) {
      if (!["ENOENT", "EACCES", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
    }
  }
  throw new Error("GitHub CLI is unavailable in this server runtime.");
}
