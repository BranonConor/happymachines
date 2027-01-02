export type GitHubCreationOutcome = { fullName: string; url: string; visibility: "private" | "public" };

export function validateGitHubOutcome(value: unknown): GitHubCreationOutcome {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Saved GitHub creation outcome is invalid.");
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(key => !["fullName", "url", "visibility"].includes(key)) ||
    typeof v.fullName !== "string" || v.fullName.length > 140 ||
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9])?$/.test(v.fullName) ||
    v.fullName.endsWith(".git") || typeof v.url !== "string" ||
    v.url.toLowerCase() !== `https://github.com/${v.fullName}`.toLowerCase() ||
    (v.visibility !== "private" && v.visibility !== "public")) throw new Error("Saved GitHub creation outcome is invalid.");
  return { fullName: v.fullName, url: v.url, visibility: v.visibility };
}

export function mergeGitHubOutcomes(...groups: unknown[]): GitHubCreationOutcome[] {
  const results = new Map<string, GitHubCreationOutcome>();
  for (const group of groups) {
    if (group === undefined) continue;
    if (!Array.isArray(group) || group.length > 1000) throw new Error("Saved GitHub creation collection is invalid.");
    for (const item of group) {
      const result = validateGitHubOutcome(item);
      results.delete(result.fullName.toLowerCase());
      results.set(result.fullName.toLowerCase(), result);
    }
  }
  if (results.size > 1000) throw new Error("Saved GitHub creation collection is too large.");
  return [...results.values()];
}
