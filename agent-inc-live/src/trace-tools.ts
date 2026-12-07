/** Normalize provider tool names before the UI interprets their meaning. */
export function normalizeTraceToolName(toolName: string | undefined): string {
  return toolName?.toLowerCase().replace(/[\s_-]+/g, "") ?? "";
}

export function isShellTraceTool(toolName: string | undefined): boolean {
  return ["bash", "shell", "commandexecution"].includes(normalizeTraceToolName(toolName));
}
