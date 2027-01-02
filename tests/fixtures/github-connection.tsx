import { createRoot } from "react-dom/client";
import { useState } from "react";
import { GitHubConnection, GitHubTaskActions } from "../../agent-inc-live/src/github-connection";
import type { AgentTask } from "../../server/types";
import "../../agent-inc-live/src/shadcn.css";
import "../../agent-inc-live/design-system.css";
import "../../agent-inc-live/overview.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root.");
function Fixture() {
  const params = new URLSearchParams(location.search);
  const [task, setTask] = useState<AgentTask>({ id: "fixture-task", agentId: "ceo", assignmentId: "fixture-assignment",
    userMessageId: "fixture-message", goal: "Create the requested repository", status: "running", startedAt: 0, updatedAt: 0,
    trace: [], traceIds: [], ...(params.has("adopt") ? { githubCreatedRepository: {
      fullName: "fixture/app", url: "https://github.com/fixture/app", visibility: "private" as const },
      ...(params.has("multi") ? { githubCreatedRepositories: [
        { fullName: "fixture/first", url: "https://github.com/fixture/first", visibility: "private" as const },
        { fullName: "fixture/app", url: "https://github.com/fixture/app", visibility: "private" as const },
      ] } : {}) } : {}) });
  return <div className="live-shell" style={{ width: "100%", minHeight: "100vh", padding: 16 }}>
  <div style={{ maxWidth: 440, margin: "0 auto" }}>
    {params.has("actions") || params.has("adopt") ? <GitHubTaskActions task={task} onIntent={async input => {
      await fetch("/api/connections/github/intent", { method: "POST", body: JSON.stringify({ agentId: "ceo", taskId: task.id, input }) });
      setTask(current => ({ ...current, githubCreateIntent: { input, login: "fixture", consumed: params.has("consume") },
        ...(params.has("consume") ? { githubCreatedRepository: {
          fullName: `${input.owner}/${input.name}`, url: `https://github.com/${input.owner}/${input.name}`, visibility: input.visibility } } : {}) }));
      return true;
    }} onAdopt={async (access, fullName) => {
      await fetch("/api/connections/github/adopt", { method: "POST", body: JSON.stringify({ agentId: "ceo", taskId: task.id, access, fullName }) });
      return true;
    }} /> : <GitHubConnection requested fetcher={fetch} recoveryRequired={params.has("recovery")} requestStatus={params.has("recovery") ? "connected" : undefined}
      onRecover={() => { void fetch("/api/connections/github/recover", { method: "POST", body: "{}" }); }} onDismiss={() => {
      void fetch("/api/connections/github/dismiss", { method: "POST", body: "{}" });
    }} />}
  </div>
  </div>;
}
createRoot(root).render(<Fixture />);
