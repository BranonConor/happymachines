import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConversationTranscript } from "../agent-inc-live/src/conversation-transcript";
import { TaskHumanReview } from "../agent-inc-live/src/task-human-review";
import { MessageScroller, MessageScrollerProvider } from "../agent-inc-live/src/components/ui/message-scroller";
import type { AgentTask, Meeting, Message } from "../server/types";
import { TEAM_FOLLOWUP_PROMPT } from "../shared/team-recap";

test("work details appear before the single visible reply for a completed turn", t => {
  // The portrait renderer only needs a canvas stub for a static transcript.
  const context = { fillRect() {}, drawImage() {}, beginPath() {}, roundRect() {}, fill() {} };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context, toDataURL: () => "data:image/png;base64," }) },
  });
  t.after(() => { Reflect.deleteProperty(globalThis, "document"); });
  const messages: Message[] = [
    { id: "request", role: "user", content: "Please check the project." },
    { id: "response", taskId: "task", role: "assistant", content: "I found a missing check." },
    { id: "duplicate", taskId: "task", role: "assistant", content: "I found a missing check." },
    { id: "followup", role: "user", content: "What would you do next?" },
    { id: "latest-reply", taskId: "followup-task", role: "assistant", content: "I would add a project check." },
  ];
  const task: AgentTask = {
    id: "task", agentId: "agent", assignmentId: "assignment", userMessageId: "request",
    goal: "Check the project", status: "completed", startedAt: 1, updatedAt: 2, completedAt: 2,
    traceIds: [], trace: [], events: [{ id: "failure", type: "tool.failed", sequence: 1, occurredAt: 1, summary: "A check failed" }],
  };
  const followup: AgentTask = {
    ...task, id: "followup-task", userMessageId: "followup", goal: "Suggest a next step",
    startedAt: 3, updatedAt: 4, completedAt: 4, events: [],
    reviewCriteria: ["Give a recommendation"],
    plan: { version: 1, items: [{ id: "implementation", title: "Make the requested changes", status: "completed" }], updatedAt: 4 },
  };
  const html = renderToStaticMarkup(<MessageScrollerProvider>
    <MessageScroller>
      <ConversationTranscript sessionId="session" messages={messages} name="Agent" artId={0} tasks={[task, followup]}
        showThinking={false} setActionError={() => {}} onRetryTask={async () => false} onReviewTask={() => {}}
        onRunAutomatedReview={async () => false} onSaveTaskReview={async () => false} onStartTaskRevision={async () => false} />
    </MessageScroller>
  </MessageScrollerProvider>);
  const [request, trace, response] = ["Please check the project.", "Work details", "I found a missing check."].map(label => html.indexOf(label));
  assert.ok(request >= 0 && request < trace && trace < response);
  assert.equal(html.match(/I found a missing check\./g)?.length, 1);
  assert.match(html, /<canvas[^>]*class="message-headshot"/);
  assert.ok(response < html.indexOf("What would you do next?"));
  assert.match(html, /I would add a project check\.<\/p>(?:<\/div>)*$/);
  assert.doesNotMatch(html, /Make the requested changes|Awaiting your review/);
});

test("a user-stopped turn is shown as task progress, not an Office message", () => {
  const task: AgentTask = {
    id: "stopped-task", agentId: "agent", assignmentId: "assignment", userMessageId: "request",
    goal: "Update the project", status: "cancelled", startedAt: 1, updatedAt: 2, completedAt: 2,
    traceIds: ["stopped"], trace: [{ id: "stopped", title: "Turn stopped by user.", status: "cancelled", startedAt: 2 }],
  };
  const html = renderToStaticMarkup(<MessageScrollerProvider><MessageScroller>
    <ConversationTranscript sessionId="session" messages={[
      { id: "request", role: "user", content: "Update the project" },
      { id: "stopped-message", taskId: task.id, role: "system", content: "Turn stopped by user." },
    ]} name="Agent" artId={0} tasks={[task]} showThinking={false} setActionError={() => {}}
      onRetryTask={async () => false} onReviewTask={() => {}} onRunAutomatedReview={async () => false}
      onSaveTaskReview={async () => false} onStartTaskRevision={async () => false} />
  </MessageScroller></MessageScrollerProvider>);

  assert.equal(html.match(/Turn stopped by user\./g)?.length, 1);
  assert.match(html, /aria-label="Task progress: Update the project"/);
  assert.match(html, /id="task-progress-stopped-task"/);
  assert.doesNotMatch(html, /Office|message-bubble system/);
});

test("a short task reply keeps a conversation target when it has no trace row", () => {
  const task: AgentTask = {
    id: "short-task", agentId: "agent", assignmentId: "assignment", userMessageId: "request",
    goal: "Say hello", status: "completed", startedAt: 1, updatedAt: 2, completedAt: 2,
    traceIds: [], trace: [],
  };
  const html = renderToStaticMarkup(<MessageScrollerProvider><MessageScroller>
    <ConversationTranscript sessionId="session" messages={[
      { id: "request", role: "user", content: "Say hello" },
      { id: "reply", taskId: task.id, role: "assistant", content: "Hello!" },
    ]} name="Agent" artId={0} tasks={[task]} showThinking={false} setActionError={() => {}}
      onRetryTask={async () => false} onReviewTask={() => {}} onRunAutomatedReview={async () => false}
      onSaveTaskReview={async () => false} onStartTaskRevision={async () => false} />
  </MessageScroller></MessageScrollerProvider>);

  assert.match(html, /id="task-message-short-task"/);
  assert.doesNotMatch(html, /task-progress-short-task/);
});

test("manager handoff is visible in chat as automatic and names the delegated work", t => {
  const context = { fillRect() {}, drawImage() {}, beginPath() {}, roundRect() {}, fill() {} };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context, toDataURL: () => "data:image/png;base64," }) },
  });
  t.after(() => { Reflect.deleteProperty(globalThis, "document"); });
  const task: AgentTask = {
    id: "manager-task", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "request",
    goal: "Prepare an onboarding recommendation", status: "completed", startedAt: 1, updatedAt: 3, completedAt: 3,
    traceIds: [], trace: [], events: [{ id: "delegated", type: "task.delegated", sequence: 1,
      occurredAt: 3, summary: "Automatically delegated follow-up work to Researcher." }],
    delegationProposals: [{ id: "proposal", sourceTaskId: "manager-task", rationale: "Collect findings first.",
      tasks: [{ brief: "Find the onboarding checklist." }], status: "accepted", createdAt: 2, updatedAt: 3,
      meetingId: "handoff" }],
  };
  const handoff: Meeting = { id: "handoff", kind: "meeting", status: "completed", sourceTaskId: "manager-task",
    sourceAgentId: "manager", automaticDelegation: true, agenda: "Prepare an onboarding recommendation",
    participantIds: ["manager", "researcher"], sharedText: "Find the onboarding checklist.", maxTurns: 1,
    nextIndex: 0, turns: [], summary: "Collect findings first.", createdAt: 2, updatedAt: 3,
    owners: [{ agentId: "researcher", assignmentId: "researcher-assignment", task: "Find the onboarding checklist.",
      startApproved: true, status: "queued", queuedAt: 3 }] };
  const html = renderToStaticMarkup(<MessageScrollerProvider>
    <MessageScroller>
      <ConversationTranscript sessionId="manager-session" name="Manager" artId={0}
        messages={[{ id: "request", role: "user", content: "Prepare an onboarding recommendation." },
          { id: "reply", taskId: "manager-task", role: "assistant", content: "I asked a teammate to gather findings." }]}
        tasks={[task]} relatedMeetings={[handoff]} relatedTaskNames={new Map([["researcher", "Researcher"]])}
        onOpenTeammate={() => {}} showThinking={false} setActionError={() => {}} onRetryTask={async () => false}
        onReviewTask={() => {}} onRunAutomatedReview={async () => false} onSaveTaskReview={async () => false}
        onStartTaskRevision={async () => false} />
    </MessageScroller>
  </MessageScrollerProvider>);

  assert.match(html, /Team progress/);
  assert.match(html, /1 queued · delegated automatically/);
  assert.match(html, /Work details/);
  assert.match(html, /aria-label="Show work details"/);
  assert.doesNotMatch(html, /aria-label="Open Researcher conversation"/);
  assert.doesNotMatch(html, /Approve delegation/);
});

test("a manager's bounded follow-up is labeled separately from normal team delegation", t => {
  const context = { fillRect() {}, drawImage() {}, beginPath() {}, roundRect() {}, fill() {} };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context, toDataURL: () => "data:image/png;base64," }) },
  });
  t.after(() => { Reflect.deleteProperty(globalThis, "document"); });
  const task: AgentTask = {
    id: "follow-up-task", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "request",
    goal: TEAM_FOLLOWUP_PROMPT, status: "completed", startedAt: 1, updatedAt: 3, completedAt: 3,
    traceIds: [], trace: [],
    delegationProposals: [{ id: "follow-up", sourceTaskId: "follow-up-task", rationale: "Close a gap in the result.",
      tasks: [{ brief: "Verify the missing project check." }], status: "accepted", createdAt: 2, updatedAt: 3,
      meetingId: "follow-up-handoff" }],
  };
  const renderFor = (status: NonNullable<Meeting["owners"][number]["status"]>, waitingReason?: string) => {
    const handoff: Meeting = { id: "follow-up-handoff", kind: "meeting", status: "completed",
      sourceTaskId: task.id, sourceAgentId: "manager", automaticDelegation: true,
      agenda: "Prepare a reliable project recommendation.", participantIds: ["manager", "researcher"],
      sharedText: "Verify the missing project check.", maxTurns: 1, nextIndex: 0, turns: [],
      summary: "Close a gap in the result.", createdAt: 2, updatedAt: 3,
      owners: [{ agentId: "researcher", assignmentId: "researcher-assignment", task: "Verify the missing project check.",
        startApproved: true, status, queuedAt: 2, completedAt: status === "completed" ? 3 : undefined,
        waitingReason, result: status === "completed" ? "The project check is present." : undefined,
        error: status === "failed" ? "The workspace check could not start." : undefined }] };
    return renderToStaticMarkup(<MessageScrollerProvider><MessageScroller>
      <ConversationTranscript sessionId="manager-session" name="Manager" artId={0}
        messages={[{ id: "request", role: "user", content: "Prepare a reliable project recommendation." },
          { id: "reply", taskId: task.id, role: "assistant", content: "I closed the remaining gap." }]}
        tasks={[task]} relatedMeetings={[handoff]} showThinking={false} setActionError={() => {}}
        onRetryTask={async () => false} onReviewTask={() => {}} onRunAutomatedReview={async () => false}
        onSaveTaskReview={async () => false} onStartTaskRevision={async () => false} />
    </MessageScroller></MessageScrollerProvider>);
  };

  const completed = renderFor("completed");
  assert.match(completed, /Manager follow-up/);
  assert.match(completed, /reviewing team results/);
  assert.match(renderFor("queued", "Waiting for the teammate's turn."), /waiting for teammate/);
  assert.match(renderFor("failed"), /team needs attention/);
});

test("only the latest attempt offers a retry in chat", () => {
  const earlier: AgentTask = {
    id: "earlier", workItemId: "work", agentId: "agent", assignmentId: "assignment", userMessageId: "first-request",
    goal: "Check the project", attempt: 1, status: "interrupted", startedAt: 1, updatedAt: 2,
    traceIds: [], trace: [],
  };
  const latest: AgentTask = { ...earlier, id: "latest", userMessageId: "latest-request",
    attempt: 2, retryOfTaskId: earlier.id, startedAt: 3, updatedAt: 4 };
  const messages: Message[] = [earlier, latest].map(task => ({
    id: task.userMessageId, role: "user", content: task.goal,
  }));
  const html = renderToStaticMarkup(<MessageScrollerProvider>
    <MessageScroller>
      <ConversationTranscript sessionId="session" messages={messages} name="Agent" artId={0} tasks={[earlier, latest]}
        showThinking={false} setActionError={() => {}} onRetryTask={async () => false} onReviewTask={() => {}}
        onRunAutomatedReview={async () => false} onSaveTaskReview={async () => false} onStartTaskRevision={async () => false} />
    </MessageScroller>
  </MessageScrollerProvider>);
  assert.doesNotMatch(html, /Try again · Attempt 2/);
  assert.match(html, /Try again · Attempt 3/);
});

test("worker history can be reviewed without direct retry or revision controls", () => {
  const task: AgentTask = {
    id: "worker-task", agentId: "worker", assignmentId: "worker-assignment", userMessageId: "request",
    goal: "Check the project", status: "failed", startedAt: 1, updatedAt: 2, traceIds: [], trace: [],
    humanReview: { decision: "changes-requested", criteria: [], note: "Please follow up.", updatedAt: 2 },
  };
  const transcript = renderToStaticMarkup(<MessageScrollerProvider><MessageScroller>
    <ConversationTranscript sessionId="worker-session" messages={[{ id: "request", role: "user", content: task.goal }]}
      name="Worker" artId={0} tasks={[task]} showThinking={false} setActionError={() => {}}
      onReviewTask={() => {}} onRunAutomatedReview={async () => false} onSaveTaskReview={async () => false} />
  </MessageScroller></MessageScrollerProvider>);
  assert.doesNotMatch(transcript, /Try again · Attempt/);
  const review = renderToStaticMarkup(<TaskHumanReview task={task} onSaveReview={async () => false} />);
  assert.doesNotMatch(review, /Start revision · Attempt/);
  assert.match(review, /Ask your CEO to follow up/);
});

test("a saved review carries its note and warns about newer code while the branch diff loads", () => {
  const task: AgentTask = {
    id: "task", agentId: "agent", assignmentId: "assignment", userMessageId: "request",
    goal: "Check the project", status: "completed", startedAt: 1, updatedAt: 4, completedAt: 2,
    repository: "fixture/project", branch: "work/check",
    traceIds: [], trace: [], reviewCriteria: ["Reports findings"],
    humanReview: { decision: "accepted", criteria: ["met"], note: "Reviewed the first version.",
      updatedAt: 3, contentFingerprint: "prior-code" },
    diffSnapshot: { repository: "fixture/project", branch: "work/check", updatedAt: 4,
      files: [], truncated: false, contentFingerprint: "current-code" },
  };
  const waiting = renderToStaticMarkup(<TaskHumanReview task={task} diffVersion={null}
    onSaveReview={async () => false} onStartRevision={async () => false} />);
  assert.match(waiting, /This branch changed after the last review/);
  assert.match(waiting, /Reviewed the first version/);
  assert.match(waiting, /<button[^>]* disabled=""[^>]*>Accept result<\/button>/);
  const currentVersion = { contentFingerprint: "c".repeat(64), headCommit: "b".repeat(40) };
  const ready = renderToStaticMarkup(<TaskHumanReview task={{ ...task,
    diffSnapshot: { ...task.diffSnapshot!, ...currentVersion },
    humanReview: { ...task.humanReview!, contentFingerprint: currentVersion.contentFingerprint },
  }} diffVersion={currentVersion} onSaveReview={async () => false} onStartRevision={async () => false} />);
  assert.match(ready, /<button(?:(?! disabled=)[^>])*>Accept result<\/button>/);
});

test("manager-owned requested changes show automatic teammate revision status", () => {
  const task: AgentTask = { id: "task", agentId: "agent", assignmentId: "assignment", userMessageId: "request",
    goal: "Check the project", status: "completed", startedAt: 1, updatedAt: 4, completedAt: 2,
    reviewCriteria: ["Reports findings"], humanReview: { decision: "changes-requested", criteria: ["needs-work"],
      note: "Add the missing finding.", updatedAt: 3, requestId: "11111111-1111-4111-8111-111111111111",
      requestFingerprint: "a".repeat(64), revisionRequestId: "22222222-2222-4222-8222-222222222222" } };
  const html = renderToStaticMarkup(<TaskHumanReview task={task} onSaveReview={async () => false}
    onStartRevision={async () => false} />);
  assert.match(html, /Your feedback is saved\. This teammate will start a linked revision when ready\./);
  assert.doesNotMatch(html, /Start revision/);
});
