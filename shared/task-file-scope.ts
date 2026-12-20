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
  const pattern = /(?:^|[\s("'`])((?:\.\.?\/)?(?:[A-Za-z0-9_.@-]+\/)*[A-Za-z0-9_.@-]+\.[A-Za-z0-9_-]{1,12})(?=$|[\s)'",.:;!?])/g;
  for (const match of text.replaceAll("\\", "/").matchAll(pattern)) {
    const path = normalizeTaskFilePath(match[1]);
    if (path) paths.add(path);
  }

  // Extensionless files are common in project roots (Dockerfile, Makefile,
  // LICENSE), and nested paths often omit extensions too. Recognize slash-
  // separated paths and a small set of conventional filenames. Requiring an
  // explicit path shape keeps ordinary words in task prose out of the scope.
  const pathPattern = /(?:^|[\s("'`])((?:\.\.?\/)?(?:[A-Za-z0-9_.@-]+\/)+[A-Za-z0-9_.@-]+)(?=$|[\s)'",.:;!?])/g;
  for (const match of text.replaceAll("\\", "/").matchAll(pathPattern)) {
    if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(match[1])) continue;
    const path = normalizeTaskFilePath(match[1]);
    if (path) paths.add(path);
  }
  const conventionalFiles = /(?:^|[\s("'`])((?:Dockerfile|Containerfile|Makefile|GNUmakefile|Justfile|Procfile|Gemfile|Rakefile|Vagrantfile|Brewfile|CODEOWNERS|LICENSE|NOTICE|AUTHORS|\.gitignore|\.dockerignore|\.editorconfig|\.npmrc|\.nvmrc|\.env)(?:\.[A-Za-z0-9_-]+)?)(?=$|[\s)'",.:;!?])/gi;
  for (const match of text.matchAll(conventionalFiles)) {
    const path = normalizeTaskFilePath(match[1]);
    if (path) paths.add(path);
  }
  return [...paths];
}

/** Directory scopes are recognized only when a task explicitly writes a trailing slash. */
function explicitTaskDirectoryPaths(text: string): Set<string> {
  const paths = new Set<string>();
  const pattern = /(?:^|[\s("'`])((?:\.\.?\/)?(?:[A-Za-z0-9_.@-]+\/)+)(?=$|[\s)'",.:;!?])/g;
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

const FILE_ACTIVITY_EVENTS = new Set(["tool.started", "tool.completed", "tool.failed", "tool.unknown", "tool.cancelled"]);

/** Latest provider tool activity that could have changed the task's workspace. */
export function latestTaskFileActivitySequence(events: readonly { sequence: number; type: string }[] = []): number {
  return events.reduce((latest, event) => FILE_ACTIVITY_EVENTS.has(event.type)
    ? Math.max(latest, event.sequence) : latest, 0);
}

/** A file snapshot is stale until it records all tool activity that came before its capture. */
export function taskFileActivityIsUnobserved(activitySequence: number, observedSequence?: number): boolean {
  return activitySequence > (observedSequence ?? 0);
}

/** Scope evidence is unsafe while a tool runs or newer tool events await a diff capture. */
export function taskFileScopeIsUnbounded(input: {
  declaredPaths: ReadonlySet<string>;
  snapshot?: { files: readonly { path: string }[]; truncated: boolean; fileListTruncated?: boolean;
    observedScopeActivitySequence?: number };
  events?: readonly { sequence: number; type: string }[];
  trace?: readonly { status: string; toolName?: string }[];
}): boolean {
  if (!input.declaredPaths.size || (input.snapshot?.fileListTruncated ?? input.snapshot?.truncated) === true) return true;
  const activitySequence = latestTaskFileActivitySequence(input.events);
  if (taskFileActivityIsUnobserved(activitySequence, input.snapshot?.observedScopeActivitySequence) ||
    input.trace?.some(step => step.status === "running" && step.toolName !== "workspace.setup")) return true;
  return (input.snapshot?.files ?? []).some(file => {
    const path = normalizeTaskFilePath(file.path);
    return !path || ![...input.declaredPaths].some(declaredPath => taskPathsOverlap(path, declaredPath));
  });
}
