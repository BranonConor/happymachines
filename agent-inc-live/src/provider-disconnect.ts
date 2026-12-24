export function claudeDisconnectMessage(planUsage: boolean): string {
  return planUsage
    ? "Disconnected locally. Revoke the Claude setup token in Claude account Settings → Claude Code."
    : "Disconnected locally. Revoke the API key in Anthropic Console if it is no longer needed.";
}
