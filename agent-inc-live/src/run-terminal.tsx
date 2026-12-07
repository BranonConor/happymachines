import { memo } from "react";
import { Badge } from "./components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "./components/ui/empty";
import { TerminalIcon, CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, LoaderCircleIcon } from "lucide-react";
import type { AgentTask } from "../../server/types";
import { isShellTraceTool } from "./trace-tools";

function commandFromSummary(value: string | undefined): string {
  if (!value) return "Command details unavailable";
  try {
    const summary = JSON.parse(value) as { command?: unknown };
    if (typeof summary.command === "string") return summary.command;
  } catch { /* Older traces can contain a plain-text summary. */ }
  return value;
}

function commandResult(value: string | undefined): { label: string; failed: boolean; filesChanged?: number } | undefined {
  if (!value) return undefined;
  try {
    const result = JSON.parse(value) as { exitCode?: unknown; success?: unknown; status?: unknown; filesChanged?: unknown };
    const filesChanged = typeof result.filesChanged === "number" && Number.isSafeInteger(result.filesChanged) && result.filesChanged >= 0
      ? result.filesChanged : undefined;
    if (typeof result.exitCode === "number" && Number.isSafeInteger(result.exitCode)) {
      return { label: `Exit code ${result.exitCode}`, failed: result.exitCode !== 0, filesChanged };
    }
    if (result.success === true || result.status === "success" || result.status === "completed") {
      return { label: "Completed", failed: false, filesChanged };
    }
    if (result.success === false || result.status === "failed" || result.status === "error") {
      return { label: "Failed", failed: true, filesChanged };
    }
  } catch { /* Older traces may contain a plain-text summary. */ }
  return undefined;
}

function commandDuration(startedAt: number, completedAt: number | undefined, status: string): string | undefined {
  if (!Number.isFinite(startedAt)) return undefined;
  const end = status === "running" ? Date.now() : completedAt;
  if (end === undefined || !Number.isFinite(end) || end < startedAt) return undefined;
  const seconds = Math.floor((end - startedAt) / 1_000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

const statusIcon = {
  running: LoaderCircleIcon,
  done: CircleCheckIcon,
  error: CircleAlertIcon,
  unknown: CircleDashedIcon,
  cancelled: CircleDashedIcon,
} as const;

/** Read-only view of shell calls already observed and saved by the harness. */
export const RunTerminal = memo(function RunTerminal({ task }: { task: AgentTask | null }) {
  const commands = (task?.trace ?? []).filter(step => isShellTraceTool(step.toolName));

  if (!task) return <Empty className="canvas-run-empty" role="status">
    <EmptyHeader><EmptyMedia variant="icon"><TerminalIcon aria-hidden="true" /></EmptyMedia>
      <EmptyTitle>No run selected</EmptyTitle>
      <EmptyDescription>Choose a branch with recorded work to see its command history.</EmptyDescription>
    </EmptyHeader>
  </Empty>;

  if (!commands.length) return <Empty className="canvas-run-empty" role="status">
    <EmptyHeader><EmptyMedia variant="icon"><TerminalIcon aria-hidden="true" /></EmptyMedia>
      <EmptyTitle>No commands recorded</EmptyTitle>
      <EmptyDescription>This run has not recorded any shell commands.</EmptyDescription>
    </EmptyHeader>
  </Empty>;

  return <section className="canvas-run-terminal" aria-label="Recorded command history">
    <header className="canvas-run-heading">
      <div><h3>Command history</h3>
        <p>{task.branch} · {commands.length} {commands.length === 1 ? "command" : "commands"} · raw output stays private</p>
      </div>
      <Badge variant="secondary">Read only</Badge>
    </header>
    <ol className="canvas-run-list">
      {commands.map((step, index) => {
        const StatusIcon = statusIcon[step.status];
        const result = commandResult(step.outputSummary);
        const duration = commandDuration(step.startedAt, step.completedAt, step.status);
        const startedAt = Number.isFinite(step.startedAt) ? new Date(step.startedAt) : undefined;
        const validStartedAt = startedAt && Number.isFinite(startedAt.getTime()) ? startedAt : undefined;
        return <li className="canvas-run-entry" key={step.id}>
          <div className="canvas-run-entry-heading">
            <span className="canvas-run-entry-title"><StatusIcon aria-hidden="true" className={step.status === "running" ? "animate-spin" : undefined} />
              {step.title || `Command ${index + 1}`}</span>
            <span className="canvas-run-entry-meta">
              {result && <Badge variant={result.failed ? "destructive" : "secondary"}>{result.label}</Badge>}
              {result?.filesChanged !== undefined && <Badge variant="outline">{result.filesChanged} {result.filesChanged === 1 ? "file" : "files"} changed</Badge>}
              {step.verification && <Badge variant={step.verification === "passed" ? "secondary" : "destructive"}>
                Verification {step.verification}
              </Badge>}
              {duration && <Badge variant="outline" aria-label={`${step.status === "running" ? "Running for" : "Duration"} ${duration}`}>
                {duration}
              </Badge>}
              {validStartedAt && <time dateTime={validStartedAt.toISOString()}>
                {validStartedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              </time>}
            </span>
          </div>
          <pre className="canvas-run-code"><code>{commandFromSummary(step.inputSummary)}</code></pre>
        </li>;
      })}
    </ol>
  </section>;
});
