import { createRoot } from "react-dom/client";
import { useCallback, useRef, useState } from "react";
import { GitHubEventMessage } from "../../agent-inc-live/src/github-connection";
import type { AgentTask, Message } from "../../server/types";
import { ConversationTranscript } from "../../agent-inc-live/src/conversation-transcript";
import { selectGitHubActionMessages } from "../../agent-inc-live/src/github-task-actions";
import { MessageScroller, MessageScrollerContent, MessageScrollerProvider, MessageScrollerViewport } from "../../agent-inc-live/src/components/ui/message-scroller";
import "../../agent-inc-live/src/shadcn.css";
import "../../agent-inc-live/design-system.css";
import "../../agent-inc-live/overview.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing fixture root.");
function Fixture() {
  const params = new URLSearchParams(location.search);
  const task: AgentTask = { id: "fixture-task", agentId: "ceo", assignmentId: "fixture-assignment",
    userMessageId: "fixture-message", goal: "Create the requested repository", status: "running", startedAt: 0, updatedAt: 0,
    trace: [], traceIds: [], ...(params.has("adopt") ? { githubCreatedRepositories: [
      { fullName: "fixture/first", url: "https://github.com/fixture/first", visibility: "private" },
      { fullName: "fixture/app", url: "https://github.com/fixture/app", visibility: "private" },
    ] } : {}) };
  const [messages, setMessages] = useState<Message[]>([
    ...Array.from({ length: 20 }, (_, index) => ({ id: `prior-${index}`, role: "system" as const,
      content: `Earlier conversation ${index + 1}: the team discussed the product.` })),
    { id: "fixture-message", role: params.has("system") ? "system" : "user",
      content: params.has("system") ? "Objective · attempt 2" : "Create the requested repository" },
    { id: "before", role: "assistant", content: "I checked the request." },
    { id: "event-message", role: "assistant", taskId: task.id,
      content: params.has("adopt") ? "Created fixture/app." : params.has("approval") ? "May I create this repository?" :
        "I need you to connect GitHub before I can continue.",
      githubAction: { id: "fixture-event", kind: params.has("adopt") ? "repository" : params.has("approval") ? "approval" : "connection",
        status: params.has("adopt") ? "completed" : "pending",
        ...(params.has("adopt") ? { repository: task.githubCreatedRepositories![1] } : {}) } },
    { id: "after", role: "assistant", content: "Later context stays after the action." },
  ]);
  const [connectionEventId, setConnectionEventId] = useState("fixture-event");
  const activeAttempt = useRef("");
  const update = useCallback((status: NonNullable<Message["githubAction"]>["status"], content: string, detail?: string) =>
    setMessages(current => current.map(message => message.githubAction?.id === connectionEventId ?
      { ...message, content, githubAction: { ...message.githubAction!, status, detail } } : message)), [connectionEventId]);
  const finishAttempt = useCallback((id: string, status: NonNullable<Message["githubAction"]>["status"],
    content: string, detail?: string) => {
    if (activeAttempt.current === id) activeAttempt.current = "";
    setMessages(current => {
      const next = current.map(message => message.id === "event-message" && message.githubAction?.status === "pending" ?
        { ...message, content: "GitHub connection requested.", githubAction: { ...message.githubAction, status: "completed" as const } } : message);
      const event: Message = { id: `message-${id}`, role: "assistant", taskId: "fixture-task", content,
        githubAction: { id, kind: "connection", status, detail } };
      const index = next.findIndex(message => message.githubAction?.id === id);
      if (index >= 0) next[index] = event;
      else next.push(event);
      return next;
    });
    setConnectionEventId(id);
  }, []);
  const fetcher: typeof fetch = useCallback(async (...args: Parameters<typeof fetch>) => {
    const path = String(args[0]);
    const body = args[1]?.body ? JSON.parse(String(args[1].body)) : {};
    if (path.endsWith("/start")) activeAttempt.current = body.attemptId;
    const response = await fetch(...args);
    if (path.endsWith("/poll") || path.endsWith("/start") || path.endsWith("/cancel")) {
      const result = await response.clone().json();
      if (result.status === "completed") setTimeout(() => finishAttempt(body.attemptId, "completed", "GitHub connected. Continuing your task."), 0);
      if (result.status === "cancelled" && activeAttempt.current === body.attemptId)
        setTimeout(() => finishAttempt(body.attemptId, "cancelled", "Sign-in cancelled."), 0);
      if (!response.ok || result.status === "failed") setTimeout(() => finishAttempt(body.attemptId, "failed", "Couldn’t connect. Try again.", result.error), 0);
    }
    return response;
  }, [finishAttempt]);
  const event = messages.find(message => message.githubAction?.id === connectionEventId)!;
  const terminal = event.githubAction?.status;
  return <div className="live-shell" style={{ width: "100%", height: "100vh", padding: 16 }}>
    <div style={{ maxWidth: 440, margin: "0 auto", height: "100%", display: "flex", flexDirection: "column" }}>
      <MessageScrollerProvider><MessageScroller style={{ flex: 1, minHeight: 0 }}>
        <MessageScrollerViewport style={{ height: "100%" }}><MessageScrollerContent>
          <ConversationTranscript sessionId="fixture-session" name="CEO" artId={0} messages={messages}
            tasks={[task]} messageActions={new Map(selectGitHubActionMessages(messages, [task],
              { id: "ceo", assignmentId: "fixture-assignment" }).map(({ message, task: owned }) => [message.id,
              <GitHubEventMessage key={message.id} message={message} task={owned} fetcher={fetcher}
                request={{ id: "fixture-event", integration: "github", taskId: task.id, sessionId: "fixture-session",
                  eventId: connectionEventId,
                  status: terminal === "completed" ? "connected" : terminal === "cancelled" ?
                    event.content === "Sign-in cancelled." ? "required" : "cancelled" :
                    terminal === "failed" ? "failed" : "required", explanation: "" }}
                review={params.has("approval") && terminal === "pending" ? { id: "fixture-event", kind: "GitHub action",
                  tool: "create_github_repository", detail: "Account: fixture\nOwner/repository: fixture/app\nVisibility: private" } : undefined}
                onDismiss={() => {
                  void fetch("/api/connections/github/dismiss", { method: "POST", body: "{}" });
                  update("cancelled", "Connection cancelled.");
                }} onRecover={() => {}} onDecision={allow => {
                  void fetch("/api/decision", { method: "POST", body: JSON.stringify({ allow, id: "fixture-event" }) });
                  update(allow ? "completed" : "cancelled", allow ? "GitHub action approved once." : "GitHub action denied or cancelled.");
                }} onAdopt={async (access, fullName) => {
                  await fetch("/api/connections/github/adopt", { method: "POST", body: JSON.stringify({ access, fullName }) });
                  return true;
                }} />,
            ]))} showThinking={false} setActionError={() => {}} onReviewTask={() => {}}
            onRunAutomatedReview={async () => false} onSaveTaskReview={async () => false} />
        </MessageScrollerContent></MessageScrollerViewport>
      </MessageScroller></MessageScrollerProvider>
      <form onSubmit={event => event.preventDefault()}><label>Message CEO<input aria-label="Message CEO" /></label></form>
    </div>
  </div>;
}
createRoot(root).render(<Fixture />);
