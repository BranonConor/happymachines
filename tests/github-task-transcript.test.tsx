import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConversationTranscript } from "../agent-inc-live/src/conversation-transcript";
import { selectGitHubActionMessages } from "../agent-inc-live/src/github-task-actions";
import { MessageScroller, MessageScrollerProvider } from "../agent-inc-live/src/components/ui/message-scroller";
import { visibleConversationMessages } from "../agent-inc-live/src/visible-conversation-messages";
import type { AgentTask, Message } from "../server/types";

const task: AgentTask = { id: "task", agentId: "ceo", assignmentId: "assignment", userMessageId: "prompt",
  goal: "Create the requested repository", status: "running", startedAt: 1, updatedAt: 1, trace: [], traceIds: [] };
const agent = { id: "ceo", assignmentId: "assignment" };

test("production selection retains event history but does not give stale tasks controls", () => {
  const message: Message = { id: "event", role: "assistant", content: "Connect.", taskId: task.id,
    githubAction: { id: "action", kind: "connection", status: "pending" } };
  assert.equal(selectGitHubActionMessages([message], [task], agent)[0]?.task, task);
  assert.equal(selectGitHubActionMessages([message], [{ ...task, assignmentId: "older" }], agent)[0]?.task, undefined);
  assert.equal(selectGitHubActionMessages([message], [{ ...task, agentId: "employee" }], agent)[0]?.task, undefined);
  assert.equal(selectGitHubActionMessages([message], [], agent)[0]?.message, message);
});

for (const role of ["user", "system"] as const) {
  test(`${role} task actions stay at their event position after terminal updates and restart`, () => {
    const messages: Message[] = [{ id: "prompt", role, content: "Original task" },
      { id: "before", role: "assistant", content: "Before action" },
      { id: "event", role: "assistant", content: "Connection completed", taskId: task.id,
        githubAction: { id: "action", kind: "connection", status: "completed" } },
      { id: "after", role: "assistant", content: "After action" }];
    const html = renderToStaticMarkup(<MessageScrollerProvider><MessageScroller>
      <ConversationTranscript sessionId="session" name="CEO" artId={0} messages={structuredClone(messages)}
        tasks={[task]} messageActions={new Map([["event", <button>Event control</button>]])}
        showThinking={false} setActionError={() => {}} onReviewTask={() => {}}
        onRunAutomatedReview={async () => false} onSaveTaskReview={async () => false} />
    </MessageScroller></MessageScrollerProvider>);
    assert.ok(html.indexOf("Before action") < html.indexOf("Connection completed"));
    assert.ok(html.indexOf("Connection completed") < html.indexOf("Event control"));
    assert.ok(html.indexOf("Event control") < html.indexOf("After action"));
    assert.match(html, /data-slot="trace-line"/);
    assert.doesNotMatch(html, /role="dialog"/);
  });
}

test("identical terminal feedback from distinct actions remains in history", () => {
  const messages: Message[] = ["one", "two"].map(id => ({ id, role: "assistant", content: "GitHub action approved once.",
    taskId: task.id, githubAction: { id, kind: "approval", status: "completed" } }));
  assert.deepEqual(visibleConversationMessages(messages).map(message => message.id), ["one", "two"]);
});
