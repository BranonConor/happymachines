import { createRoot } from "react-dom/client";
import { useState } from "react";
import { GitHubConnection, GitHubTaskActions, GitHubTaskMessage } from "../../agent-inc-live/src/github-connection";
import type { AgentTask } from "../../server/types";
import { ConversationTranscript } from "../../agent-inc-live/src/conversation-transcript";
import { selectGitHubActionTasks } from "../../agent-inc-live/src/github-task-actions";
import { MessageScroller, MessageScrollerContent, MessageScrollerProvider, MessageScrollerViewport } from "../../agent-inc-live/src/components/ui/message-scroller";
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
  const actions = params.has("first") ? <GitHubTaskMessage task={task} fetcher={fetch}
    onDismiss={() => {}} onRecover={() => {}} onDecision={() => {}}
    onIntent={async input => {
      await fetch("/api/connections/github/intent", { method: "POST", body: JSON.stringify({ input }) });
      setTask(current => ({ ...current, githubCreateIntent: { input, login: "fixture", consumed: false } }));
      return true;
    }} onAdopt={async () => false} /> : params.has("approval") ? <GitHubTaskMessage task={task} fetcher={fetch}
    review={{ id: "fixture-review", kind: "GitHub action", tool: "create_github_repository",
      detail: "Create GitHub repository\nAccount: fixture\nOwner/repository: fixture/app\nVisibility: private\nNo project access is granted." }}
    onDismiss={() => {}} onRecover={() => {}} onIntent={async () => false} onAdopt={async () => false}
    onDecision={allow => { void fetch("/api/decision", { method: "POST", body: JSON.stringify({ allow, id: "fixture-review" }) }); }} /> :
    params.has("actions") || params.has("adopt") ? <GitHubTaskActions task={task} onIntent={async input => {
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
    }} />;
  return <div className="live-shell" style={{ width: "100%", height: "100vh", padding: 16 }}>
  <div style={{ maxWidth: 440, margin: "0 auto", height: "100%", display: "flex", flexDirection: "column" }}>
    <MessageScrollerProvider><MessageScroller style={{ flex: 1, minHeight: 0 }}>
      <MessageScrollerViewport style={{ height: "100%" }}><MessageScrollerContent>
        <ConversationTranscript sessionId="fixture-session" name="CEO" artId={0}
          messages={[...Array.from({ length: 20 }, (_, index) => ({ id: `prior-${index}`, role: "system" as const,
            content: `Earlier conversation ${index + 1}: the team discussed the product.` })),
            { id: "fixture-message", role: params.has("system") ? "system" : "user",
              content: params.has("system") ? "Objective · attempt 2" : "Create the requested repository" }]}
          tasks={[task]} taskActions={new Map((params.has("first") ?
            selectGitHubActionTasks([task], { id: "ceo", assignmentId: "fixture-assignment" }, "ceo") : [task])
            .map(item => [item.id, actions]))} showThinking={false} setActionError={() => {}}
          onReviewTask={() => {}} onRunAutomatedReview={async () => false} onSaveTaskReview={async () => false} />
      </MessageScrollerContent></MessageScrollerViewport>
    </MessageScroller></MessageScrollerProvider>
    <form onSubmit={event => event.preventDefault()}><label>Message CEO<input aria-label="Message CEO" /></label></form>
  </div>
  </div>;
}
createRoot(root).render(<Fixture />);
