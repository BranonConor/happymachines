import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConversationTranscript } from "../agent-inc-live/src/conversation-transcript";
import { selectGitHubActionTasks } from "../agent-inc-live/src/github-task-actions";
import { MessageScroller, MessageScrollerProvider } from "../agent-inc-live/src/components/ui/message-scroller";
import type { AgentTask } from "../server/types";

const task: AgentTask = { id: "objective-retry", agentId: "ceo", assignmentId: "assignment", userMessageId: "system-prompt",
  goal: "Create the requested repository", status: "running", startedAt: 1, updatedAt: 1, trace: [], traceIds: [] };
const agent = { id: "ceo", assignmentId: "assignment" };

test("production selector exposes first exact intent on an eligible CEO task before any result", () => {
  assert.deepEqual(selectGitHubActionTasks([task], agent, "ceo"), [task]);
  assert.deepEqual(selectGitHubActionTasks([task], agent, "another-ceo"), []);
  assert.deepEqual(selectGitHubActionTasks([{ ...task, repositoryAccess: "read" }], agent, "ceo"), []);
  assert.deepEqual(selectGitHubActionTasks([{ ...task, agentId: "employee" }], agent, "ceo"), []);
  assert.deepEqual(selectGitHubActionTasks([{ ...task, assignmentId: "older" }], agent, "ceo"), []);
  assert.deepEqual(selectGitHubActionTasks([task], { ...agent, archived: true }, "ceo"), []);
});

for (const content of ["Objective · attempt 2", "Checking whether focused team follow-ups can complete the request."]) {
  test(`system task prompt anchors production connection, approval and result actions: ${content}`, () => {
    const created = { fullName: "fixture/app", url: "https://github.com/fixture/app", visibility: "private" as const };
    const current = { ...task, githubCreatedRepository: created };
    const request = { id: "connect", integration: "github" as const, taskId: task.id, sessionId: "session",
      status: "interrupted" as const, explanation: "Connect GitHub.", recoveryRequired: true };
    const selected = selectGitHubActionTasks([current], { ...agent, githubConnectionRequest: request }, "ceo");
    const html = renderToStaticMarkup(<MessageScrollerProvider><MessageScroller>
      <ConversationTranscript sessionId="session" name="CEO" artId={0}
        messages={[{ id: "older", role: "user", content: "Original request" },
          { id: task.userMessageId, role: "system", content }, { id: "later", role: "system", content: "Later context" }]}
        tasks={[current]} taskActions={new Map(selected.map(item => [item.id,
          <section>CEO GitHub connection request · GitHub action approval · Repository created</section>]))}
        showThinking={false} setActionError={() => {}} onReviewTask={() => {}}
        onRunAutomatedReview={async () => false} onSaveTaskReview={async () => false} />
    </MessageScroller></MessageScrollerProvider>);
    const prompt = html.indexOf(content);
    const connect = html.indexOf("CEO GitHub connection request");
    const approval = html.indexOf("GitHub action approval");
    const result = html.indexOf("Repository created");
    assert.ok(prompt >= 0 && prompt < connect && connect < approval && approval < result && result < html.indexOf("Later context"));
    assert.match(html, /CEO task actions/);
    assert.doesNotMatch(html, /role="dialog"/);
  });
}
