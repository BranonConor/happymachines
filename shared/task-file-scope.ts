/** Normalize repository identity consistently across the scheduler and UI. */
export function normalizeTaskRepository(repository?: string): string | undefined {
  return repository?.trim().toLowerCase() || undefined;
}

/** Normalize paths for conservative cross-worktree collision checks. */
export function normalizeTaskFilePath(path: string): string {
  const slashPath = path.trim().replaceAll("\\", "/");
  if (!slashPath || slashPath.startsWith("/") || /^[a-z]:\//i.test(slashPath) || slashPath.includes("\0")) return "";
  const directory = slashPath.endsWith("/");
  const parts = slashPath.split("/").filter(part => part && part !== ".");
  // A task may mention files outside its checkout. They must not reserve paths
  // inside the repository's scheduler namespace.
  if (parts.some(part => part === "..")) return "";
  const normalized = parts.join("/").toLowerCase();
  return normalized && directory ? `${normalized}/` : normalized;
}

/** Extract only explicitly named file paths; ordinary prose stays unclassified. */
export function explicitTaskFilePathValues(text: string): string[] {
  const paths = new Set<string>();
  const pattern = /(?:^|[\s("'`])((?:\.\.?\/)?(?:[A-Za-z0-9_.@-]+\/)*[A-Za-z0-9_.@-]+\.[A-Za-z0-9_-]{1,12})(?=$|[\s)'",:;!?])/g;
  for (const match of text.replaceAll("\\", "/").matchAll(pattern)) {
    const path = normalizeTaskFilePath(match[1]);
    if (path) paths.add(path);
  }

  // Extensionless files are common in project roots (Dockerfile, Makefile,
  // LICENSE), and nested paths often omit extensions too. Recognize slash-
  // separated paths and a small set of conventional filenames. Requiring an
  // explicit path shape keeps ordinary words in task prose out of the scope.
  const pathPattern = /(?:^|[\s("'`])((?:\.\.?\/)?(?:[A-Za-z0-9_.@-]+\/)+[A-Za-z0-9_.@-]+)(?=$|[\s)'",:;!?])/g;
  for (const match of text.replaceAll("\\", "/").matchAll(pathPattern)) {
    if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(match[1])) continue;
    const path = normalizeTaskFilePath(match[1]);
    if (path) paths.add(path);
  }
  const conventionalFiles = /(?:^|[\s("'`])((?:Dockerfile|Containerfile|Makefile|GNUmakefile|Justfile|Procfile|Gemfile|Rakefile|Vagrantfile|Brewfile|CODEOWNERS|LICENSE|NOTICE|AUTHORS|\.gitignore|\.dockerignore|\.editorconfig|\.npmrc|\.nvmrc|\.env)(?:\.[A-Za-z0-9_-]+)?)(?=$|[\s)'",:;!?])/gi;
  for (const match of text.matchAll(conventionalFiles)) {
    const path = normalizeTaskFilePath(match[1]);
    if (path) paths.add(path);
  }
  return [...paths];
}

/** Directory scopes are recognized only when a task explicitly writes a trailing slash. */
function explicitTaskDirectoryPaths(text: string): Set<string> {
  const paths = new Set<string>();
  const pattern = /(?:^|[\s("'`])((?:\.\.?\/)?(?:[A-Za-z0-9_.@-]+\/)+)(?=$|[\s)'",:;!?])/g;
  for (const match of text.replaceAll("\\", "/").matchAll(pattern)) {
    const path = normalizeTaskFilePath(match[1]);
    if (path) paths.add(`${path.replace(/\/+$/, "")}/`);
  }
  return paths;
}

/** Explicit file/folder scopes named by a task, normalized for collision checks. */
export function explicitTaskScopePaths(text: string): Set<string> {
  return new Set([
    ...explicitTaskFilePathValues(text),
    ...explicitTaskDirectoryPaths(text),
  ]);
}

export function taskPathsOverlap(first: string, second: string): boolean {
  const left = normalizeTaskFilePath(first);
  const right = normalizeTaskFilePath(second);
  if (!left || !right) return false;
  if (left === right) return true;
  return (left.endsWith("/") && right.startsWith(left)) ||
    (right.endsWith("/") && left.startsWith(right));
}
