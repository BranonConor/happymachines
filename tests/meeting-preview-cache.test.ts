import assert from "node:assert/strict";
import test from "node:test";
import { currentMeetingPreview, meetingPreviewTaskRevision } from "../agent-inc-live/src/meeting-preview-cache.js";
import type { AgentTask, Meeting } from "../server/types.js";
import { meetingIntegrationReadyForPublish, meetingIntegrationReviewProgress } from "../agent-inc-live/src/meeting-preview-cache.js";

test("a team branch preview is hidden when the saved handoff changes", () => {
  const meeting = { id: "handoff", updatedAt: 10, owners: [] } as unknown as Meeting;
  const cached = { meetingId: "handoff", meetingUpdatedAt: 10,
    taskRevision: meetingPreviewTaskRevision(meeting, []), preview: { integrationReady: false } };

  assert.deepEqual(currentMeetingPreview(cached, meeting, []), { integrationReady: false });
  assert.equal(currentMeetingPreview(cached, { ...meeting, updatedAt: 11 }, []), undefined);
  assert.equal(currentMeetingPreview(cached, { ...meeting, id: "another-handoff" }, []), undefined);
  assert.equal(currentMeetingPreview(cached, undefined, []), undefined);
});

test("a branch preview is hidden when an owner's task changes without a handoff timestamp change", () => {
  const task = { id: "task-a", agentId: "writer", sourceMeetingId: "handoff", status: "completed",
    repository: "owner/project", repositoryAccess: "edit", branch: "agent/writer", updatedAt: 10,
    diffSnapshot: { updatedAt: 10, headCommit: "a".repeat(40), contentFingerprint: "f".repeat(64), files: [] },
  } as unknown as AgentTask;
  const meeting = { id: "handoff", updatedAt: 10,
    owners: [{ agentId: "writer", taskId: task.id, task: "Write the guide.", status: "completed", repositoryAccess: "edit" }] } as unknown as Meeting;
  const cached = { meetingId: meeting.id, meetingUpdatedAt: meeting.updatedAt,
    taskRevision: meetingPreviewTaskRevision(meeting, [task]), preview: { status: "clean" } };

  assert.deepEqual(currentMeetingPreview(cached, meeting, [task]), { status: "clean" });
  assert.equal(currentMeetingPreview(cached, meeting, [{ ...task, updatedAt: 11 } as AgentTask]), undefined);
  assert.equal(currentMeetingPreview(cached, meeting, [{ ...task, repositoryAccess: "read" } as AgentTask]), undefined);
  assert.equal(currentMeetingPreview(cached, meeting, [{ ...task, assignmentId: "new-assignment" } as AgentTask]), undefined);
  assert.equal(currentMeetingPreview(cached, meeting, [{ ...task,
    diffSnapshot: { ...task.diffSnapshot!, headCommit: "b".repeat(40) },
  } as AgentTask]), undefined);
});

test("a prepared team branch stays unpublished until each current code result is accepted", () => {
  const task = { id: "task-a", agentId: "writer", sourceMeetingId: "handoff", status: "completed",
    repository: "owner/project", repositoryAccess: "edit", branch: "agent/writer",
    updatedAt: 10, humanReview: { decision: "accepted", criteria: [], note: "", updatedAt: 11,
      reviewedCommit: "a".repeat(40), contentFingerprint: "f".repeat(64) },
    diffSnapshot: { updatedAt: 10, headCommit: "a".repeat(40), contentFingerprint: "f".repeat(64), files: [] },
  } as unknown as AgentTask;
  const meeting = { id: "handoff", owners: [{ agentId: "writer", taskId: task.id, task: "Write the guide.",
    status: "completed", repositoryAccess: "edit" }], integrationWorktree: { repository: "owner/project",
      branchCommits: [{ branch: "agent/writer", commit: "a".repeat(40) }] } } as unknown as Meeting;

  assert.equal(meetingIntegrationReadyForPublish(meeting, [task]), true);
  assert.deepEqual(meetingIntegrationReviewProgress(meeting, [task]), { accepted: 1, total: 1, ready: true });
  assert.equal(meetingIntegrationReadyForPublish({ ...meeting, owners: [{ ...meeting.owners[0]!, status: "queued" }] }, [task]), false);
  assert.equal(meetingIntegrationReadyForPublish({ ...meeting, integrationWorktree: { ...meeting.integrationWorktree!,
    branchCommits: [{ branch: "agent/writer", commit: "b".repeat(40) }] } }, [task]), false);
  assert.equal(meetingIntegrationReadyForPublish(meeting, [{ ...task, humanReview: undefined } as AgentTask]), false);
  assert.deepEqual(meetingIntegrationReviewProgress(meeting, [{ ...task, humanReview: undefined } as AgentTask]),
    { accepted: 0, total: 1, ready: false });
  assert.deepEqual(meetingIntegrationReviewProgress({ ...meeting, owners: [
    { ...meeting.owners[0]!, repositoryAccess: "read" },
  ] }, [task]), { accepted: 0, total: 1, ready: false },
  "conflicting saved access records must block publication instead of treating code as read-only");
  assert.deepEqual(meetingIntegrationReviewProgress({ ...meeting, owners: [
    ...meeting.owners,
    { agentId: "reviewer", taskId: "read-task", task: "Review the guide.", status: "completed", repositoryAccess: "read" },
  ] }, [task, { ...task, id: "read-task", agentId: "reviewer", repositoryAccess: "read", sourceMeetingId: "handoff" } as AgentTask]),
  { accepted: 1, total: 1, ready: true }, "a completed read-only review must not add a code approval requirement");
  assert.deepEqual(meetingIntegrationReviewProgress({ ...meeting, owners: [
    ...meeting.owners,
    { agentId: "reviewer", taskId: "read-task", task: "Review the guide.", status: "running", repositoryAccess: "read" },
  ] }, [task, { ...task, id: "read-task", agentId: "reviewer", repositoryAccess: "read", sourceMeetingId: "handoff" } as AgentTask]),
  { accepted: 1, total: 1, ready: false }, "publishing must wait for every read-only teammate to finish");
  assert.deepEqual(meetingIntegrationReviewProgress(meeting, [{ ...task,
    diffSnapshot: { ...task.diffSnapshot!, headCommit: "b".repeat(40), contentFingerprint: "e".repeat(64), updatedAt: 12 },
  } as AgentTask]), { accepted: 0, total: 1, ready: false }, "later code changes invalidate approval for the previous commit");
});
