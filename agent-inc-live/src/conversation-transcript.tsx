import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { AgentPlanStep, AgentTask, AgentTaskEventType, AgentTraceStep, Meeting, Message } from "../../server/types";
import type { ModelProfile } from "../../server/providers";
import { taskHasReviewableChanges, taskReviewHasLaterCodeChanges, taskVerificationSequence, verificationHasLaterCodeChanges } from "../../server/task-review-evidence";
import { findOverlappingTasks } from "./task-conflicts";
import type { CharacterAppearanceRef } from "../../agent-inc/game/character-canvas";
import { ResidentSprite } from "./resident-sprite";
import { SafeMarkdown } from "./markdown";
import { AppButton, IconButton } from "./controls";
import { clearStreamedMessage, getStreamedMessage, subscribeToStreamedMessage } from "./streamed-message-store";
import { Trace, TraceLine, TraceIcon, TraceTitle, TraceDescription, TraceCollapsible, TraceCollapsibleTrigger, TraceCollapsibleContent } from "./components/ui/trace";
import { MessageGroup, Message as ShadcnMessage, MessageAvatar, MessageContent } from "./components/ui/message";
import { Bubble, BubbleContent } from "./components/ui/bubble";
import { MessageScrollerItem } from "./components/ui/message-scroller";
import { ActivityIcon, BookOpenIcon, CheckIcon, CircleAlertIcon, CircleHelpIcon, CircleStopIcon, LoaderCircleIcon, CopyIcon, DownloadIcon, FileDiffIcon, ListChecksIcon, UsersIcon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import { TaskHumanReview } from "./task-human-review";
import { isShellTraceTool, normalizeTraceToolName } from "./trace-tools";
import { TEAM_FOLLOWUP_PROMPT } from "../../shared/team-recap.js";
import { visibleConversationMessages } from "./visible-conversation-messages";

const REVIEWER_PROFILE_KEY = "happymachines:reviewer-profile:v1:";

function readReviewerProfilePreference(agentId: string): string | undefined {
  try {
    return localStorage.getItem(`${REVIEWER_PROFILE_KEY}${agentId}`) || undefined;
  } catch {
    return undefined;
  }
}

function saveReviewerProfilePreference(agentId: string, profileId: string): void {
  try {
    localStorage.setItem(`${REVIEWER_PROFILE_KEY}${agentId}`, profileId);
  } catch {
    // Keep the selection usable when browser storage is unavailable.
  }
}

type Props = {
  sessionId: string;
  messages: readonly Message[];
  name: string;
  artId: CharacterAppearanceRef;
  characterId?: string;
  trace?: readonly AgentTraceStep[];
  tasks?: readonly AgentTask[];
  relatedTasks?: readonly AgentTask[];
  relatedMeetings?: readonly Meeting[];
  relatedTaskNames?: ReadonlyMap<string, string>;
  reviewProfiles?: readonly ModelProfile[];
  reviewAssignments?: readonly { id: string; modelProfileId?: string }[];
  showThinking: boolean;
  setActionError: Dispatch<SetStateAction<string>>;
  onMessageSeen?: (sessionId: string, messageId: string) => void;
  chatVisible?: boolean;
  onRetryTask?: (task: AgentTask, requestId: string, freshWorktree?: boolean) => Promise<boolean>;
  onReviewTask: (task: AgentTask, showChecklist?: boolean) => void;
  onRunAutomatedReview: (taskId: string, reviewerProfileId: string) => Promise<boolean>;
  onSaveTaskReview: (taskId: string, decision: "accepted" | "changes-requested", criteria: ("met" | "needs-work" | "not-checked")[], note: string, requestId: string) => Promise<boolean>;
  onStartTaskRevision?: (taskId: string, requestId: string) => Promise<boolean>;
  onDismissDelegationProposal?: (taskId: string, proposalId: string) => Promise<boolean>;
  onOpenTeammate?: (agentId: string, task?: AgentTask) => void;
  messageActions?: ReadonlyMap<string, ReactNode>;
};

export const ConversationTranscript = memo(function ConversationTranscript({
  sessionId, messages, name, artId, characterId, trace = [], tasks = [], relatedTasks = tasks, relatedMeetings = [], relatedTaskNames, reviewProfiles = [], reviewAssignments = [], showThinking, setActionError, onRetryTask,
  onReviewTask, onRunAutomatedReview, onSaveTaskReview, onStartTaskRevision,
  onDismissDelegationProposal, onOpenTeammate, onMessageSeen, chatVisible,
  messageActions,
}: Props) {
  const subscribe = useCallback((listener: () => void) => subscribeToStreamedMessage(sessionId, listener), [sessionId]);
  const getSnapshot = useCallback(() => getStreamedMessage(sessionId), [sessionId]);
  const streamed = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [copiedId, setCopiedId] = useState("");
  const streamSettled = !!streamed && (
    messages.some(message => message.id === streamed.message.id && !message.pending) ||
    tasks.some(task => task.id === streamed.message.taskId && task.status !== "running")
  );
  useEffect(() => {
    if (streamed && streamSettled) clearStreamedMessage(sessionId, streamed.message.id);
  }, [sessionId, streamed, streamSettled]);

  const displayedMessages = useMemo(() => {
    if (!streamed || streamSettled) return messages;
    const index = messages.findIndex(message => message.id === streamed.message.id);
    if (index < 0) return [...messages, streamed.message];
    if (!messages[index].pending || messages[index].content.length >= streamed.message.content.length) return messages;
    return messages.map((message, messageIndex) => messageIndex === index ? streamed.message : message);
  }, [messages, streamed, streamSettled]);
  const conversationMessages = visibleConversationMessages(displayedMessages);
  const latestUserMessageId = [...conversationMessages].reverse().find(message => message.role === "user")?.id;
  const liveTask = [...tasks].reverse().find(task => task.status === "running");
  const latestRequestTask = tasks.filter(task => task.userMessageId === latestUserMessageId)
    .sort((left, right) => (right.attempt ?? 1) - (left.attempt ?? 1) || right.updatedAt - left.updatedAt)[0];
  const focusedTraceIds = liveTask ? new Set(liveTask.traceIds) :
    latestRequestTask?.status === "cancelled" ? new Set(latestRequestTask.traceIds) : undefined;
  const detailedTrace = trace.filter(step =>
    (!focusedTraceIds || focusedTraceIds.has(step.id)) &&
    (step.toolName || step.inputSummary || step.outputSummary || step.title.startsWith("Turn stopped")));
  const recordedTraceIds = new Set(tasks.flatMap(task => task.traceIds));
  const legacyStoppedTrace = detailedTrace.filter(step =>
    step.title.startsWith("Turn stopped") && !recordedTraceIds.has(step.id));
  // A current action takes precedence over an earlier tool failure while the
  // agent is still working. Saved details retain the outcome of that call.
  const activeTraceStep = showThinking
    ? [...detailedTrace].reverse().find(step => step.status === "running")
    : undefined;
  const stoppedRequestTrace = latestRequestTask?.status === "cancelled"
    ? detailedTrace.filter(step => step.title.startsWith("Turn stopped")) : [];
  const latestIssueTrace = [...(showThinking ? detailedTrace : latestRequestTask ? stoppedRequestTrace : legacyStoppedTrace)].reverse().find(step =>
    step.status === "error" || step.status === "unknown" || step.status === "cancelled" ||
    step.title.startsWith("Turn stopped"));
  const visibleTrace = activeTraceStep ?? latestIssueTrace;
  const taskByPrompt = new Map(tasks.map(task => [task.userMessageId, task]));
  const messageRuns: { role: Message["role"]; messages: Message[]; task?: AgentTask }[] = [];
  for (const message of conversationMessages) {
    const previousRun = messageRuns.at(-1);
    const isTaskRequest = message.role !== "assistant" && taskByPrompt.has(message.id);
    const isAction = !!message.githubAction;
    const previousRunHasTaskRequest = previousRun?.task !== undefined;
    const changedAssistantTask = message.role === "assistant" && previousRun?.role === "assistant" &&
      previousRun.messages.at(-1)?.taskId !== message.taskId;
    if (previousRun?.role === message.role && !isTaskRequest && !previousRunHasTaskRequest && !changedAssistantTask &&
      !isAction && !previousRun.messages.at(-1)?.githubAction) previousRun.messages.push(message);
    else messageRuns.push({ role: message.role, messages: [message],
      task: isTaskRequest ? taskByPrompt.get(message.id) : undefined });
  }
  const attemptsByWorkItem = new Map<string, number>();
  for (const task of tasks) {
    const workItemId = task.workItemId ?? task.runGroupId ?? task.id;
    attemptsByWorkItem.set(workItemId, (attemptsByWorkItem.get(workItemId) ?? 0) + 1);
  }
  // Keep each trace with its prompt so status updates never reorder replies.
  const latestUserRun = [...messageRuns].reverse().find(run => run.role === "user");
  // Keep the live activity beside the request that caused it. Falling back to
  // the end of the transcript made old trace rows appear newer than the reply.
  const traceAnchorRun = (liveTask && messageRuns.find(run => run.task?.id === liveTask.id)) ?? latestUserRun;
  const thinkingWithoutMessage = showThinking &&
    !conversationMessages.some(message => message.pending && message.role === "assistant") &&
    !visibleTrace;
  const taskMessageAnchors = new Set<string>();

  return <>
    {messageRuns.map((run, runIndex) => <MessageScrollerItem className="conversation-scroller-item" key={run.messages[0].id}
      messageId={run.messages[0].id} scrollAnchor={run.role === "user"}>
      <MessageGroup className="conversation-message-group">
      {run.messages.map((message, index) => {
        if (message.githubAction && message.githubAction.status !== "pending") return <div key={message.id}
          className="conversation-action-history" data-action-id={message.githubAction.id}>
          <Trace className="conversation-trace" aria-label="Action result">
            <TraceLine status={message.githubAction.status === "failed" ? "error" : undefined}>
              <TraceIcon>{message.githubAction.status === "completed" ? <CheckIcon /> :
                message.githubAction.status === "failed" ? <CircleAlertIcon /> : <CircleStopIcon />}</TraceIcon>
              <TraceTitle>{message.content}</TraceTitle>
            </TraceLine>
          </Trace>
          {onMessageSeen && <SeenMessage sessionId={sessionId} messageId={message.id} visible={!!chatVisible} onSeen={onMessageSeen} />}
          {messageActions?.get(message.id)}
        </div>;
        const isTaskAnchor = !!message.taskId && !taskMessageAnchors.has(message.taskId);
        if (isTaskAnchor) taskMessageAnchors.add(message.taskId!);
        const continuesSpeaker = index > 0 || run.role === "assistant" && messageRuns[runIndex - 1]?.role === "assistant";
        const startsAssistantRun = run.role === "assistant" && !continuesSpeaker;
        return <ShadcnMessage align={run.role === "user" ? "end" : "start"}
          id={isTaskAnchor ? `task-message-${message.taskId}` : undefined}
          tabIndex={isTaskAnchor ? -1 : undefined}
          className={`conversation-message ${message.role}${continuesSpeaker ? " message-continuation" : ""} gap-2`} key={message.id}>
          {!continuesSpeaker && <div className={`conversation-message-author${message.role === "user" ? " is-user" : ""}`}>
            {startsAssistantRun && <MessageAvatar className={`message-avatar rounded-none bg-transparent${message.pending ? " message-avatar-entering" : ""}`}>
              <ResidentSprite appearance={artId} characterId={characterId} front head className="message-headshot" />
            </MessageAvatar>}
            <span>{message.role === "user" ? "You" : message.role === "system" ? "Office" : name}{message.pending ? " · Streaming" : ""}</span>
          </div>}
          <MessageContent className={`conversation-message-content gap-1${message.role === "user" ? " items-end" : ""}`}>
          <Bubble variant={message.role === "user" ? "default" : message.role === "system" ? "muted" : "secondary"}
            align={message.role === "user" ? "end" : "start"}
            className={`message-bubble${message.role === "assistant" && message.pending ? " assistant-reply-entering" : ""}`}>
            <BubbleContent className="message-markdown">
            <IconButton type="button" className="copy-message" aria-label={`${copiedId === message.id ? "Copied" : "Copy"} ${message.role} message as Markdown`}
              title={copiedId === message.id ? "Copied" : "Copy Markdown"}
              onClick={() => void navigator.clipboard.writeText(message.content).then(() => setCopiedId(message.id))
                .catch(error => setActionError(`Could not copy message: ${error instanceof Error ? error.message : String(error)}`))}>
              <CopyIcon aria-hidden="true" />
            </IconButton>
            <SafeMarkdown content={message.content} />
            </BubbleContent>
          </Bubble>
          {onMessageSeen && message.role === "assistant" && !message.pending && message.content.trim() !== "" &&
            <SeenMessage sessionId={sessionId} messageId={message.id} visible={!!chatVisible} onSeen={onMessageSeen} />}
          {copiedId === message.id && <span className="sr-only" role="status">Message copied</span>}
          {messageActions?.get(message.id)}
          </MessageContent>
        </ShadcnMessage>;
      })}
      </MessageGroup>
      {run.task && <TaskProgress task={run.task} agentName={name} onRunAutomatedReview={onRunAutomatedReview}
        hasLiveActivity={run === traceAnchorRun && (!!visibleTrace || thinkingWithoutMessage)}
        reviewProfiles={reviewProfiles}
        defaultReviewerProfileId={reviewAssignments.find(assignment => assignment.id === run.task!.assignmentId)?.modelProfileId ?? reviewProfiles[0]?.id ?? "copilot"}
        attemptCount={attemptsByWorkItem.get(run.task.workItemId ?? run.task.runGroupId ?? run.task.id) ?? 1}
        relatedTasks={relatedTasks} relatedMeetings={relatedMeetings} relatedTaskNames={relatedTaskNames}
        onOpenTeammate={onOpenTeammate}
        onDismissDelegationProposal={onDismissDelegationProposal}
        onRetry={onRetryTask} onReview={onReviewTask} onSaveReview={onSaveTaskReview} onStartRevision={onStartTaskRevision} />}
      {run === traceAnchorRun && visibleTrace && <LiveActivityTrace step={visibleTrace} />}
      {run === traceAnchorRun && thinkingWithoutMessage && <Trace className="conversation-trace" aria-label="Agent progress">
        <TraceLine className="conversation-thinking-trace" status="running">
          <TraceIcon><LoaderCircleIcon className="animate-spin" /></TraceIcon>
          <TraceTitle>Thinking through the next step</TraceTitle>
          <TraceDescription>Working</TraceDescription>
        </TraceLine>
      </Trace>}
    </MessageScrollerItem>)}
    {!latestUserRun && visibleTrace && <LiveActivityTrace step={visibleTrace} />}
    {!latestUserRun && thinkingWithoutMessage && <Trace className="conversation-trace" aria-label="Agent progress">
      <TraceLine className="conversation-thinking-trace" status="running">
        <TraceIcon><LoaderCircleIcon className="animate-spin" /></TraceIcon>
        <TraceTitle>Thinking through the next step</TraceTitle>
        <TraceDescription>Working</TraceDescription>
      </TraceLine>
    </Trace>}
  </>;
});

function SeenMessage({ sessionId, messageId, visible, onSeen }: {
  sessionId: string; messageId: string; visible: boolean; onSeen: (sessionId: string, messageId: string) => void;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!visible || !marker.current) return;
    let intersecting = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const mark = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      if (intersecting && document.visibilityState === "visible" && document.hasFocus()) {
        timer = setTimeout(() => {
          if (intersecting && document.visibilityState === "visible" && document.hasFocus()) onSeen(sessionId, messageId);
        }, 350);
      }
    };
    const observer = new IntersectionObserver(entries => {
      intersecting = entries.some(entry => entry.isIntersecting);
      mark();
    });
    observer.observe(marker.current);
    window.addEventListener("focus", mark);
    window.addEventListener("blur", mark);
    document.addEventListener("visibilitychange", mark);
    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("focus", mark);
      window.removeEventListener("blur", mark);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [sessionId, messageId, visible, onSeen]);
  return <span aria-hidden="true" style={{ display: "block", width: 1, height: 1 }} ref={marker} />;
}

function LiveActivityTrace({ step }: { step: AgentTraceStep }) {
  const summary = traceActionSummary(step);
  const title = summary ? traceActionTitle(step, summary) : traceStepTitle(step);
  const statusLabel = step.verification ? `Agent-run check · ${step.verification}` :
    step.status === "running" ? traceProgressLabel(step.progressToolName) ?? "Running" : step.status === "error" ? "Failed" :
      step.status === "cancelled" ? "Stopped" : step.status === "unknown" ? "Result unavailable" : "Done";
  return <Trace className="conversation-trace conversation-live-activity" aria-label="Recent agent activity">
    <TraceLine status={step.status === "running" ? "running" :
      step.status === "error" || step.status === "unknown" ? "error" : step.status === "cancelled" ? "pending" : undefined}>
      <TraceIcon>{step.status === "running" ? <LoaderCircleIcon className="animate-spin" /> :
        step.status === "error" ? <CircleAlertIcon /> : step.status === "cancelled" ? <CircleStopIcon /> :
          step.status === "unknown" ? <CircleHelpIcon /> : <CheckIcon />}</TraceIcon>
      <TraceTitle title={title}>{title}</TraceTitle>
      <TraceDescription>{statusLabel}</TraceDescription>
    </TraceLine>
  </Trace>;
}

function TaskProgress({ task, agentName, attemptCount, relatedTasks, relatedMeetings, relatedTaskNames, reviewProfiles, defaultReviewerProfileId, hasLiveActivity, onDismissDelegationProposal, onOpenTeammate, onRetry, onReview, onRunAutomatedReview, onSaveReview, onStartRevision }: {
  task: AgentTask;
  agentName: string;
  attemptCount: number;
  relatedTasks: readonly AgentTask[];
  relatedMeetings: readonly Meeting[];
  relatedTaskNames?: ReadonlyMap<string, string>;
  reviewProfiles: readonly ModelProfile[];
  defaultReviewerProfileId: string;
  hasLiveActivity: boolean;
  onDismissDelegationProposal?: (taskId: string, proposalId: string) => Promise<boolean>;
  onOpenTeammate?: (agentId: string, task?: AgentTask) => void;
  onRetry?: (task: AgentTask, requestId: string, freshWorktree?: boolean) => Promise<boolean>;
  onReview: (task: AgentTask, showChecklist?: boolean) => void;
  onRunAutomatedReview: (taskId: string, reviewerProfileId: string) => Promise<boolean>;
  onSaveReview: (taskId: string, decision: "accepted" | "changes-requested", criteria: ("met" | "needs-work" | "not-checked")[], note: string, requestId: string) => Promise<boolean>;
  onStartRevision?: (taskId: string, requestId: string) => Promise<boolean>;
}) {
  const isManagerFollowup = task.goal === TEAM_FOLLOWUP_PROMPT;
  const [retrying, setRetrying] = useState(false);
  const [retryStarted, setRetryStarted] = useState(false);
  const [freshRetryStarted, setFreshRetryStarted] = useState(false);
  const [automatedReviewRunning, setAutomatedReviewRunning] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [reviewerProfileId, setReviewerProfileId] = useState(defaultReviewerProfileId);
  const [activityOpen, setActivityOpen] = useState(false);
  const previousTaskState = useRef({ id: task.id, status: task.status });
  const automatedReview = task.automatedReview;
  const reviewerProfile = reviewProfiles.find(profile => profile.id === reviewerProfileId);
  const workerProfile = reviewProfiles.find(profile => profile.id === defaultReviewerProfileId);
  const reviewerIsIndependent = !!reviewerProfile && !!workerProfile &&
    ((reviewerProfile.engine ?? reviewerProfile.kind) !== (workerProfile.engine ?? workerProfile.kind) ||
      reviewerProfile.model !== workerProfile.model);
  const codeChangedSinceAutomatedReview = !!automatedReview && (!task.diffSnapshot?.contentFingerprint ||
    automatedReview.codeFingerprint !== task.diffSnapshot.contentFingerprint);
  const latestVerificationSequence = taskVerificationSequence(task);
  const verificationEvidenceChangedSinceReview = !!automatedReview &&
    (automatedReview.verificationSequence ?? (latestVerificationSequence ? -1 : 0)) !== latestVerificationSequence;
  const automatedReviewStale = codeChangedSinceAutomatedReview || verificationEvidenceChangedSinceReview;
  const noReviewableChanges = !!task.diffSnapshot && task.diffSnapshot.files.length === 0 &&
    !task.diffSnapshot.truncated && !task.diffSnapshot.fileListTruncated;
  const retryRequestId = useRef("");
  const freshRetryRequestId = useRef("");
  const runAutomatedReview = async () => {
    setAutomatedReviewRunning(true);
    try { await onRunAutomatedReview(task.id, reviewerProfileId); }
    finally { setAutomatedReviewRunning(false); }
  };
  const availableReviewerProfiles = reviewProfiles.map(profile => profile.id).join("\u0000");
  useEffect(() => {
    const savedProfileId = readReviewerProfilePreference(task.agentId);
    const defaultProfileId = reviewProfiles.some(profile => profile.id === defaultReviewerProfileId)
      ? defaultReviewerProfileId
      : reviewProfiles[0]?.id ?? defaultReviewerProfileId;
    setReviewerProfileId(savedProfileId && reviewProfiles.some(profile => profile.id === savedProfileId)
      ? savedProfileId
      : defaultProfileId);
  }, [task.agentId, task.id, defaultReviewerProfileId, availableReviewerProfiles]);
  const traceById = new Map(task.trace.map(step => [step.id, step]));
  const taskEvents = [...(task.events ?? [])].sort((left, right) => left.sequence - right.sequence);
  // The transcript is for decision-making, not a console log. Routine steps
  // (workspace ready, successful tools, every diff refresh, and check starts)
  // are already represented by the summary, diff, or review controls below.
  // Keep only updates that change what the user may need to do or know.
  const activityEvents = taskEvents.filter(event => [
    "tool.failed", "tool.unknown", "tool.cancelled", "verification.failed", "verification.blocked",
    "task.overlap.detected", "task.scope.expanded", "task.delegated", "task.delivery.updated",
    "task.cancelled", "task.failed", "task.interrupted", "review.changes-requested",
  ].includes(event.type));
  const reviewIsStale = taskReviewHasLaterCodeChanges(task);
  const latestHarnessCheck = task.verifications?.filter(record => record.source === "harness")
    .reduce<NonNullable<AgentTask["verifications"]>[number] | undefined>((latest, record) =>
      !latest || record.sequence > latest.sequence ? record : latest, undefined);
  const latestAgentCheck = task.verifications?.filter(record => record.source !== "harness")
    .reduce<NonNullable<AgentTask["verifications"]>[number] | undefined>((latest, record) =>
      !latest || record.sequence > latest.sequence ? record : latest, undefined);
  const latestHarnessCheckIsStale = latestHarnessCheck ? verificationHasLaterCodeChanges(task, latestHarnessCheck) : false;
  useEffect(() => {
    setActivityOpen(false);
    setDetailsOpen(false);
  }, [task.id]);
  useEffect(() => {
    const previous = previousTaskState.current;
    if (previous.id === task.id && previous.status === "running" && task.status !== "running") {
      // Keep the completed reply as the newest focal point. The full record is
      // still one click away in Work details after the run settles.
      setActivityOpen(false);
      setDetailsOpen(false);
    }
    previousTaskState.current = { id: task.id, status: task.status };
  }, [task.id, task.status]);
  const workItemId = task.workItemId ?? task.runGroupId ?? task.id;
  const attempts = relatedTasks.filter(candidate => (candidate.workItemId ?? candidate.runGroupId ?? candidate.id) === workItemId)
    .sort((left, right) => (left.attempt ?? 1) - (right.attempt ?? 1));
  const latestAttemptId = attempts.at(-1)?.id ?? task.id;
  const downloadActivityReport = () => {
    const report = {
      format: "happymachines-task-activity",
      version: 1,
      exportedAt: new Date().toISOString(),
      workItem: { id: workItemId, agent: relatedTaskNames?.get(task.agentId) ?? agentName, goal: task.goal },
      attempts: attempts.map(attempt => {
        const events = [...(attempt.events ?? [])].sort((left, right) => left.sequence - right.sequence);
        const lastSequence = attempt.eventSequence ?? events.at(-1)?.sequence ?? 0;
        const missingEarlierEvents = (events[0]?.sequence ?? lastSequence + 1) > 1;
        return {
          id: attempt.id,
          attempt: attempt.attempt ?? 1,
          status: attempt.status,
          startedAt: new Date(attempt.startedAt).toISOString(),
          ...(attempt.completedAt ? { completedAt: new Date(attempt.completedAt).toISOString() } : {}),
          repository: attempt.repository,
          branch: attempt.branch,
          contextSources: attempt.contextSources ?? [],
          omittedContextSources: attempt.omittedContextSources ?? [],
          checkpoint: attempt.checkpoint,
          diff: attempt.diffSnapshot,
          verifications: attempt.verifications ?? [],
          humanReview: attempt.humanReview,
            eventHistory: { retainedFromSequence: events[0]?.sequence ?? null, latestSequence: lastSequence,
            truncated: missingEarlierEvents, events: events.map(({ id, sequence, type, occurredAt, summary, traceStepId, relatedTaskId, paths, planSteps }) => ({
              id, sequence, type, occurredAt: new Date(occurredAt).toISOString(), summary, ...(traceStepId ? { traceStepId } : {}),
              ...(relatedTaskId ? { relatedTaskId } : {}), ...(paths?.length ? { paths } : {}),
              ...(planSteps?.length ? { planSteps } : {}),
            })) },
        };
      }),
      note: "This report contains recorded work events and evidence, not private model reasoning or full message transcripts.",
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `happymachines-run-${task.id}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };
  const statusText = task.status === "running" ? "Working" : task.status === "completed" ? "Complete" :
    task.status === "cancelled" ? task.trace.filter(step => step.title.startsWith("Turn stopped")).at(-1)?.title ?? "Turn stopped" :
      task.status === "interrupted" ? "Interrupted" : "Needs attention";
  const statusIcon = task.status === "running" ? <LoaderCircleIcon className="animate-spin" /> :
    task.status === "failed" || task.status === "interrupted" ? <CircleAlertIcon /> :
      task.status === "cancelled" ? <CircleStopIcon /> : <CheckIcon />;
  const statusKind = task.status === "running" ? "running" : task.status === "failed" || task.status === "interrupted" ? "error" : undefined;
  const subtitle = [task.repository, task.branch].filter(Boolean).join(" · ");
  const diffFiles = task.diffSnapshot?.files ?? [];
  const diffAdditions = diffFiles.reduce((total, file) => total + file.additions, 0);
  const diffDeletions = diffFiles.reduce((total, file) => total + file.deletions, 0);
  const overlappingTasks = findOverlappingTasks(task, relatedTasks, relatedTaskNames);
  const revisionAttempt = relatedTasks.find(candidate => candidate.retryOfTaskId === task.id);
  const teamOwners = relatedMeetings.filter(meeting => meeting.sourceTaskId === task.id && meeting.status !== "cancelled")
    .flatMap(meeting => meeting.owners.map(owner => {
      const childTask = owner.taskId ? relatedTasks.find(candidate => candidate.id === owner.taskId) : undefined;
      const review = childTask?.humanReview ?? owner.outcome?.review;
      const stale = childTask ? taskReviewHasLaterCodeChanges(childTask) : owner.outcome?.review?.stale;
      const needsReview = !!stale || !review && (childTask
        ? taskHasReviewableChanges(childTask) : !!owner.outcome?.diff?.files.length);
      return { meeting, owner, childTask, review, stale, needsReview };
    }));
  const pendingTeamDelegations = (task.delegationProposals ?? []).filter(proposal => proposal.status === "pending");
  const teamProgressSummary = (() => {
    const counts = new Map<string, number>();
    for (const { owner, review, needsReview } of teamOwners) {
      const status = owner.status === "running" ? "working" : owner.status === "completed"
        ? review?.decision === "changes-requested" ? "with changes requested" : needsReview ? "ready to review" : "done" :
        owner.status === "failed" || owner.status === "interrupted" ? "needs attention" :
          owner.status === "cancelled" ? "stopped" : owner.waitingReason ? "waiting" : "queued";
      counts.set(status, (counts.get(status) ?? 0) + 1);
    }
    const summary = [...counts].map(([status, count]) => `${count} ${status}`).join(" · ");
    const automaticHandoffs = teamOwners.filter(({ meeting }) => meeting.automaticDelegation).length;
    return automaticHandoffs
      ? `${summary} · ${automaticHandoffs === teamOwners.length ? "delegated automatically" : "includes automatic delegation"}`
      : summary;
  })();
  const managerFollowupPhase = (() => {
    if (teamOwners.some(({ owner }) => owner.status === "failed" || owner.status === "interrupted")) {
      return "team needs attention";
    }
    if (teamOwners.some(({ owner }) => owner.waitingReason || owner.status === "queued")) {
      return "waiting for teammate";
    }
    if (teamOwners.some(({ owner }) => owner.status === "running")) return "teammate work in progress";
    if (teamOwners.some(({ owner }) => owner.status === "cancelled")) return "team work stopped";
    if (teamOwners.length) return "reviewing team results";
    if (pendingTeamDelegations.length) return "delegating follow-up work";
    return "follow-up complete";
  })();
  const hasBranch = !!task.repository && !!task.branch;
  const canReviewResult = !!(task.humanReview || task.automatedReview || taskHasReviewableChanges(task) ||
    hasBranch && task.repositoryAccess !== "read" && !noReviewableChanges);
  const hasWorkDetails = !!(teamOwners.length || activityEvents.length || task.contextSources?.length ||
    task.omittedContextSources?.length || task.delegationProposals?.length || task.publishedPlan ||
    task.verifications?.length || task.diffSnapshot || overlappingTasks.length || task.error ||
    canReviewResult);
  const showStatus = task.status === "running" ? !hasLiveActivity : task.status !== "completed" || attemptCount > 1;
  const hasOutcome = diffFiles.length > 0 || !!latestHarnessCheck || !!latestAgentCheck ||
    teamOwners.length > 0 || pendingTeamDelegations.length > 0;
  const attemptLabel = attemptCount > 1 ? `Attempt ${task.attempt ?? 1} of ${attemptCount}` :
    task.attempt && task.attempt > 1 ? `Attempt ${task.attempt}` : "";
  if (!showStatus && !hasOutcome && !hasWorkDetails && !hasBranch) return null;
  return <Trace id={`task-progress-${task.id}`} tabIndex={-1}
    className="conversation-trace conversation-task-trace" aria-label={`Task progress: ${task.goal}`}>
    {showStatus && <TraceLine status={statusKind}>
      <TraceIcon>{statusIcon}</TraceIcon>
      <TraceTitle title={task.error}>{statusText}</TraceTitle>
      {attemptLabel && <TraceDescription>{attemptLabel}</TraceDescription>}
    </TraceLine>}
    {hasOutcome && <TraceLine
      status={latestHarnessCheck?.result === "failed" ? "error" : undefined}
      className="conversation-task-outcome">
      <TraceIcon>{latestHarnessCheck?.result === "failed" ? <CircleAlertIcon /> :
        teamOwners.length > 0 || pendingTeamDelegations.length > 0 ? <UsersIcon /> :
          latestHarnessCheck?.result === "passed" ? <CheckIcon /> : <FileDiffIcon />}</TraceIcon>
      <TraceTitle>{isManagerFollowup ? "Manager follow-up" : teamOwners.length > 0 || pendingTeamDelegations.length > 0 ? "Team progress" :
        diffFiles.length ? `Changed ${diffFiles.length} ${diffFiles.length === 1 ? "file" : "files"}` : "Work summary"}</TraceTitle>
      <TraceDescription>{[
        diffFiles.length ? `+${diffAdditions} −${diffDeletions}` : "",
        latestHarnessCheck ? latestHarnessCheckIsStale ? "Checks need a rerun" : `Checks ${latestHarnessCheck.result}` :
          latestAgentCheck ? `Agent reported checks ${latestAgentCheck.result}` : "",
        isManagerFollowup ? [teamProgressSummary, managerFollowupPhase].filter(Boolean).join(" · ") :
          teamProgressSummary || (pendingTeamDelegations.length ? pendingTeamDelegations.some(proposal => proposal.waitingReason)
          ? "Waiting for an eligible teammate" : task.status === "running" ? "Teammates will be assigned when this turn finishes"
            : "Assigning teammates automatically" : ""),
        reviewIsStale ? "New code needs review" :
          task.status === "completed" && !task.humanReview && taskHasReviewableChanges(task) ? "Ready for your review" : "",
      ].filter(Boolean).join(" · ")}</TraceDescription>
    </TraceLine>}
    {hasWorkDetails &&
      <TraceCollapsible open={detailsOpen} onOpenChange={setDetailsOpen} className="conversation-trace-step conversation-task-details">
        <TraceCollapsibleTrigger aria-label={detailsOpen ? "Hide work details" : "Show work details"}>
          <TraceLine>
            <TraceIcon><ActivityIcon /></TraceIcon>
            <TraceTitle>Work details</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="conversation-trace-detail conversation-task-details-content">
    {task.error && <p className="text-destructive">{task.error}</p>}
    {teamOwners.length > 0 && <section className="conversation-team-rollup" aria-label="Delegated team work">
      <div className="conversation-team-rollup-heading">
        <span>Team</span>
        <span className="text-muted-foreground">{teamOwners.length} {teamOwners.length === 1 ? "teammate" : "teammates"}</span>
      </div>
      {teamOwners.map(({ meeting, owner, childTask, review, stale, needsReview }) => {
        const teammateName = relatedTaskNames?.get(owner.agentId) ?? "Teammate";
        const status = owner.status ?? "queued";
        const statusLabel = status === "running" ? "Working" : status === "completed"
          ? stale ? "New code needs review" : review?.decision === "accepted" ? childTask ? "Accepted" : "Previously accepted" :
            review?.decision === "changes-requested" ? "Changes requested" : needsReview ? "Ready to review" : "Finished"
          : status === "queued" ? owner.waitingReason ? "Waiting" : "Queued" :
              status === "failed" ? "Needs attention" : status === "cancelled" ? "Cancelled" : "Interrupted";
        const update = owner.outcome?.finalSummary ?? owner.outcome?.checkpoint ?? childTask?.checkpoint?.summary;
        const reviewTask = needsReview && childTask?.branch ? childTask : undefined;
        return <div key={`${meeting.id}:${owner.agentId}`} className="conversation-team-rollup-item">
          <span className={`conversation-team-rollup-dot is-${status}`} aria-hidden="true" />
          <span className="conversation-team-rollup-person">{teammateName}</span>
          <span className="conversation-team-rollup-status">{statusLabel}</span>
          {(owner.waitingReason || update) && <span className="conversation-team-rollup-update" title={owner.waitingReason ?? update}>
            {owner.waitingReason ?? (update!.length > 140 ? `${update!.slice(0, 137)}…` : update)}
          </span>}
          {onOpenTeammate && reviewTask && <AppButton type="button" variant="ghost" size="xs"
            aria-label={`Review ${teammateName}'s changes`}
            onClick={() => onOpenTeammate(owner.agentId, reviewTask)}>Review</AppButton>}
        </div>;
      })}
    </section>}
    {activityEvents.length > 0 && <TraceCollapsible open={activityOpen} onOpenChange={setActivityOpen}
      className="conversation-trace-step conversation-task-activity">
      <TraceCollapsibleTrigger aria-label={`Show ${activityEvents.length} key work updates`}>
        <TraceLine>
          <TraceIcon><ActivityIcon /></TraceIcon>
          <TraceTitle>Important updates</TraceTitle>
          <TraceDescription>{activityEvents.length} {activityEvents.length === 1 ? "update" : "updates"}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail conversation-task-activity-detail">
        {(task.eventSequence ?? taskEvents.at(-1)?.sequence ?? 0) > (taskEvents.at(-1)?.sequence ?? 0) ||
          (taskEvents[0]?.sequence ?? 0) > 1 ?
          <p className="conversation-task-activity-note">Earlier activity isn’t retained in this task snapshot.</p> : null}
        <div className="conversation-task-activity-list">
          {activityEvents.map(event => {
            const eventPresentation = taskEventPresentation(event.type);
            const step = event.traceStepId ? traceById.get(event.traceStepId) : undefined;
            const actionSummary = step ? traceActionSummary(step) : undefined;
            const actionTitle = step ? actionSummary ? traceActionTitle(step, actionSummary) : traceStepTitle(step) : undefined;
            const checkSource = event.source === "harness" ? "HappyMachines check" : "Agent-run check";
            const eventStatus = event.relatedTaskId ? "Team update" :
              event.type === "tool.started" || event.type === "workspace.started" || event.type === "verification.started" ? "In progress" :
              event.type === "verification.passed" ? `${checkSource} · passed` :
                event.type === "verification.failed" ? `${checkSource} · failed` :
                  event.type === "verification.blocked" ? `${checkSource} · blocked` :
              event.type === "tool.failed" ? "Needs attention" :
                event.type === "tool.cancelled" || event.type === "task.cancelled" ? "Stopped" :
                  event.type === "tool.unknown" ? "No result received" :
                  event.type === "tool.completed" || event.type === "workspace.ready" ? "Done" : undefined;
            const eventTitle = actionTitle ?? event.summary;
            const eventLine = <TraceLine status={eventPresentation.status}
              className="conversation-task-activity-event" data-event-id={event.id}>
              <TraceIcon>{eventPresentation.icon === "alert" ? <CircleAlertIcon /> : eventPresentation.icon === "stop" ? <CircleStopIcon /> :
                eventPresentation.icon === "help" ? <CircleHelpIcon /> : eventPresentation.icon === "team" ? <UsersIcon /> :
                  eventPresentation.icon === "file" ? <FileDiffIcon /> : eventPresentation.icon === "activity" ? <ActivityIcon /> :
                  eventPresentation.status === "running" ? <LoaderCircleIcon className="animate-spin" /> : <CheckIcon />}</TraceIcon>
              <TraceTitle title={eventTitle}>{eventTitle}</TraceTitle>
              <TraceDescription>{eventStatus ?? eventPresentation.label}</TraceDescription>
            </TraceLine>;
            if (event.planSteps?.length) return <TraceCollapsible key={event.id} className="conversation-trace-step conversation-plan-history-event">
              <TraceCollapsibleTrigger aria-label={`Show plan from event ${event.sequence}`}>
                {eventLine}
              </TraceCollapsibleTrigger>
              <TraceCollapsibleContent className="conversation-trace-detail conversation-plan-history-detail">
                {event.planSteps.map(planStep => <TraceLine key={planStep.id} status={planStep.status === "running" ? "running" : undefined}>
                  <TraceIcon>{planStep.status === "completed" ? <CheckIcon /> : planStep.status === "running" ?
                    <LoaderCircleIcon className="animate-spin" /> : <span aria-hidden="true">○</span>}</TraceIcon>
                  <TraceTitle>{planStep.title}</TraceTitle>
                  <TraceDescription>{planStep.status === "completed" ? "Done" : planStep.status === "running" ? "In progress" : "Queued"}</TraceDescription>
                </TraceLine>)}
              </TraceCollapsibleContent>
            </TraceCollapsible>;
            return <Fragment key={event.id}>{eventLine}</Fragment>;
          })}
        </div>
        <AppButton type="button" variant="outline" size="sm" className="conversation-task-activity-export"
          onClick={downloadActivityReport}><DownloadIcon aria-hidden="true" /> Download activity report</AppButton>
      </TraceCollapsibleContent>
    </TraceCollapsible>}
    {task.reviewCriteria?.length ? <TraceCollapsible className="conversation-trace-step conversation-review-criteria">
      <TraceCollapsibleTrigger aria-label={`Review against ${task.reviewCriteria.length} request criteria`}>
        <TraceLine>
          <TraceIcon><ListChecksIcon /></TraceIcon>
          <TraceTitle>Review against request</TraceTitle>
          <TraceDescription>{task.reviewCriteria.length} {task.reviewCriteria.length === 1 ? "point" : "points"}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail conversation-review-criteria-detail">
        <ul>{task.reviewCriteria.map((criterion, index) => <li key={`${index}-${criterion}`}>{criterion}</li>)}</ul>
      </TraceCollapsibleContent>
    </TraceCollapsible> : null}
    {task.contextSources?.length || task.omittedContextSources?.length ? <TraceCollapsible className="conversation-trace-step conversation-task-context-sources">
      <TraceCollapsibleTrigger aria-label="Show the context used for this task">
        <TraceLine>
          <TraceIcon><BookOpenIcon /></TraceIcon>
          <TraceTitle>Context used</TraceTitle>
          <TraceDescription>{task.contextSources?.reduce((total, source) => total + source.references.length, 0) ?? 0} context references</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail">
        {task.contextSources?.length ? <ul>{task.contextSources.map(source => <li key={source.label}>
          <strong>{source.label}</strong>: {source.references.join(" · ")}
        </li>)}</ul> : null}
        {task.omittedContextSources?.length ? <p>Not included because the task context limit was reached: {task.omittedContextSources.join(" · ")}.</p> : null}
        <p>These are saved project and task references included by HappyMachines. Private model reasoning is not shown.</p>
      </TraceCollapsibleContent>
    </TraceCollapsible> : null}
    {(task.events ?? []).filter(event => event.type === "task.delegated").map(event => <TraceCollapsible key={event.id}
      className="conversation-trace-step conversation-task-delegation">
      <TraceCollapsibleTrigger aria-label="Show team handoff context">
        <TraceLine>
          <TraceIcon><UsersIcon /></TraceIcon>
          <TraceTitle>Assigned from team handoff</TraceTitle>
          <TraceDescription>Manager context</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail">
        <div><strong>Team handoff</strong><code>{event.summary}</code></div>
      </TraceCollapsibleContent>
    </TraceCollapsible>)}
    {(task.delegationProposals ?? []).map(proposal => <TraceCollapsible key={proposal.id}
      className="conversation-trace-step conversation-task-delegation-proposal">
      <TraceCollapsibleTrigger aria-label={proposal.status === "accepted" ? "Show automatically delegated team work" :
        proposal.status === "dismissed" ? "Show dismissed team follow-up" : "Show planned team follow-up"}>
        <TraceLine>
          <TraceIcon><UsersIcon /></TraceIcon>
          <TraceTitle>{proposal.status === "accepted" ? isManagerFollowup ? "Manager follow-up delegated" : "Delegated to team" :
            proposal.status === "dismissed" ? "Team follow-up dismissed" : "Team follow-up planned"}</TraceTitle>
          <TraceDescription>{isManagerFollowup ? `${proposal.tasks.length} focused ${proposal.tasks.length === 1 ? "follow-up task" : "follow-up tasks"}` :
            `${proposal.tasks.length} ${proposal.tasks.length === 1 ? "task" : "tasks"}`} · {proposal.status === "pending"
            ? proposal.waitingReason ? "waiting for a teammate" : task.status === "running" ? "after this turn" : "queueing automatically"
            : proposal.status === "dismissed" ? "dismissed" : "delegated automatically"}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail">
        <p>{proposal.rationale}</p>
        <ul>{proposal.tasks.map((item, index) => <li key={`${proposal.id}-${index}`}>
          {proposal.tasks.some(candidate => candidate.dependsOn?.length) && <strong>Task {index + 1} </strong>}
          {item.brief}
          {!!item.dependsOn?.length && ` · After ${item.dependsOn.map(position => `task ${position}`).join(" and ")}`}
          {item.suggestedAgentId ? ` · suggested owner: ${relatedTaskNames?.get(item.suggestedAgentId) ?? "team member"}` : ""}
        </li>)}</ul>
        {proposal.status === "pending" && onDismissDelegationProposal && <AppButton type="button" variant="ghost" size="sm"
          onClick={() => void onDismissDelegationProposal(task.id, proposal.id)}>Dismiss suggestion</AppButton>}
        <p>{proposal.status === "dismissed" ? "Dismissed before delegation; no teammate was assigned." :
          proposal.status === "accepted" ? isManagerFollowup
            ? `The manager assigned ${proposal.tasks.length} focused ${proposal.tasks.length === 1 ? "follow-up task" : "follow-up tasks"} based on the team’s results. They stay within the original request.`
            : "Delegated automatically. The work is queued for teammates and will start when they are ready and safe scheduling allows." :
            proposal.waitingReason ?? "HappyMachines will assign this work automatically when your current turn finishes. Teammates keep their own repository access."}</p>
      </TraceCollapsibleContent>
    </TraceCollapsible>)}
    {task.status === "completed" && canReviewResult && hasBranch && <TraceCollapsible className="conversation-trace-step conversation-automated-review">
      <TraceCollapsibleTrigger aria-label="Show advisory automated review">
        <TraceLine status={automatedReviewStale ? "pending" : automatedReview?.outcome === "needs-attention" ? "error" : undefined}>
          <TraceIcon>{automatedReview?.outcome === "ready" && !automatedReviewStale ? <CheckIcon /> : <ActivityIcon />}</TraceIcon>
          <TraceTitle>Automated review · advisory</TraceTitle>
          <TraceDescription>{codeChangedSinceAutomatedReview ? "Code changed since review" : verificationEvidenceChangedSinceReview ? "Check evidence changed since review" : noReviewableChanges ? "No code changes" :
            automatedReview?.outcome === "ready" ? "No issue found" : automatedReview?.outcome === "needs-attention" ? "Findings" :
              automatedReview?.outcome === "inconclusive" ? "Partial review" : "Not run"}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail">
        {noReviewableChanges ? <p>No code changes were found on this branch, so there is nothing to review yet.</p> : automatedReview ? <>
          <p>{automatedReview.summary}</p>
          <p className="text-muted-foreground">{automatedReview.reviewer === "HappyMachines · no changed files"
            ? "No model review ran because this branch has no visible changes. Add code changes before requesting a review."
            : <>Reviewed by {automatedReview.reviewer}. This is a suggestion from a separate, tool-free session. You still decide whether to accept the work.</>}</p>
          {codeChangedSinceAutomatedReview && <p role="status">The branch changed after this review. Run it again to assess the latest diff.</p>}
          {verificationEvidenceChangedSinceReview && <p role="status">Check results changed after this review. Run it again to include the latest evidence.</p>}
          <ul>{automatedReview.criteria.map((item, index) => <li key={`${index}-${item.status}`}>
            <strong>{item.status === "met" ? "Looks met" : item.status === "needs-work" ? "Needs work" : "Unclear"}</strong>
            {task.reviewCriteria?.[index] ? ` · ${task.reviewCriteria[index]}` : ""}{item.note ? ` — ${item.note}` : ""}
          </li>)}</ul>
          {automatedReview.findings.length > 0 && <ul>{automatedReview.findings.map((item, index) => <li key={`${index}-${item.title}`}>
            <strong>{item.severity === "blocking" ? "Potential blocker" : item.severity === "warning" ? "Check this" : "Note"}</strong>
            {item.path ? ` · ${item.path}${item.line ? `:${item.line}` : ""}` : ""} — {item.title}: {item.detail}
          </li>)}</ul>}
        </> : <p>Checks the saved code diff against the original request and acceptance points. It cannot change or approve the work.</p>}
        {!noReviewableChanges && <>
          <label className="conversation-review-model-label" htmlFor={`review-model-${task.id}`}>Reviewer model</label>
          <Select value={reviewerProfileId} onValueChange={value => {
            if (!value) return;
            setReviewerProfileId(value);
            saveReviewerProfilePreference(task.agentId, value);
          }}>
            <SelectTrigger id={`review-model-${task.id}`} size="sm" aria-label="Reviewer model">
              <SelectValue placeholder="Choose a model" />
            </SelectTrigger>
            <SelectContent>
              {reviewProfiles.map(profile => <SelectItem key={profile.id} value={profile.id}>
                {profile.id} · {profile.engine === "chatgpt-plan" ? "Codex" : profile.engine === "claude-code" ? "Claude Code" : profile.kind} · {profile.model}
                {profile.id === defaultReviewerProfileId ? " · worker model" :
                  workerProfile && (profile.engine ?? profile.kind) === (workerProfile.engine ?? workerProfile.kind) && profile.model === workerProfile.model
                    ? " · same model" : ""}
              </SelectItem>)}
            </SelectContent>
          </Select>
          {reviewProfiles.length > 0 ? <p className="text-muted-foreground">
            {reviewerIsIndependent ? "A different provider or model will provide a separate second opinion." : "This uses the worker’s provider and model in a fresh session. Choose a different provider or model for a separate opinion."}
          </p> : <p className="text-muted-foreground">Add a saved model profile before running an automated review.</p>}
          <AppButton type="button" variant="outline" size="sm" disabled={automatedReviewRunning || reviewProfiles.length === 0} onClick={() => void runAutomatedReview()}>
            {automatedReviewRunning ? "Reviewing…" : automatedReview ? "Review latest code" : "Run automated review"}
          </AppButton>
        </>}
      </TraceCollapsibleContent>
    </TraceCollapsible>}
    {task.status === "completed" && canReviewResult && <TraceCollapsible className="conversation-trace-step conversation-human-review">
      <TraceCollapsibleTrigger aria-label="Review the finished task">
        <TraceLine>
          <TraceIcon>{task.humanReview?.decision === "accepted" ? <CheckIcon /> : task.humanReview?.decision === "changes-requested" ? <CircleAlertIcon /> : <ListChecksIcon />}</TraceIcon>
          <TraceTitle>Human review</TraceTitle>
          <TraceDescription>{reviewIsStale ? "New code needs review" : task.humanReview?.decision === "accepted" ? "Accepted" : task.humanReview?.decision === "changes-requested" ? "Changes requested" : "Awaiting your review"}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail conversation-human-review-detail" keepMounted>
        {hasBranch ? <AppButton type="button" variant="outline" size="sm" onClick={() => onReview(task, true)}>
          Open result for review
        </AppButton> : <TaskHumanReview task={task} revisionAttempt={revisionAttempt} onSaveReview={onSaveReview} onStartRevision={onStartRevision} />}
      </TraceCollapsibleContent>
    </TraceCollapsible>}
    {detailsOpen && <>
    {task.plan?.items.map(step => <TaskPlanLine key={step.id} step={step} />)}
    {task.publishedPlan && <TraceCollapsible className="conversation-trace-step conversation-published-plan">
      <TraceCollapsibleTrigger aria-label={`Agent plan: ${task.publishedPlan.steps.length} steps`}>
        <TraceLine status={task.status === "running" && task.publishedPlan.steps.some(step => step.status === "running") ? "running" : undefined}>
          <TraceIcon><FileDiffIcon /></TraceIcon>
          <TraceTitle>Agent plan</TraceTitle>
          <TraceDescription>{task.publishedPlan.steps.filter(step => step.status === "completed").length} of {task.publishedPlan.steps.length} steps complete</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail conversation-plan-detail">
        {task.publishedPlan.steps.map(step => <TraceLine key={step.id}
          status={step.status === "running" ? "running" : undefined}>
          <TraceIcon>{step.status === "completed" ? <CheckIcon /> : step.status === "running" ?
            <LoaderCircleIcon className="animate-spin" /> : <span aria-hidden="true">○</span>}</TraceIcon>
          <TraceTitle>{step.title}</TraceTitle>
          <TraceDescription>{step.status === "completed" ? "Complete" : step.status === "running" ? "In progress" : "Up next"}</TraceDescription>
        </TraceLine>)}
      </TraceCollapsibleContent>
    </TraceCollapsible>}
    {task.checkpoint && <TraceLine className="conversation-task-checkpoint" status={task.checkpoint.kind === "tool-failed" ? "error" : undefined}>
      <TraceIcon>{task.checkpoint.kind === "tool-failed" ? <CircleAlertIcon /> : task.checkpoint.kind === "progress" ? <ActivityIcon /> : <CheckIcon />}</TraceIcon>
      <TraceTitle title={task.checkpoint.summary}>{task.checkpoint.source === "agent-reported" || task.checkpoint.kind === "progress"
        ? "Agent-reported progress" : "Harness-observed checkpoint"}</TraceTitle>
      <TraceDescription>{task.checkpoint.summary.length > 140 ? `${task.checkpoint.summary.slice(0, 137)}…` : task.checkpoint.summary}</TraceDescription>
    </TraceLine>}
    {task.verifications?.map(record => {
      const codeChangedAfterCheck = verificationHasLaterCodeChanges(task, record);
      const checkKind = record.source === "harness" ? "HappyMachines check" : "Agent-run check";
      const title = `${checkKind} · ${record.result === "running" ? "running" : record.result}`;
      return <TraceCollapsible key={record.id} className="conversation-trace-step conversation-verification-record">
        <TraceCollapsibleTrigger aria-label={`${title}${codeChangedAfterCheck ? "; code changed afterward" : ""}: ${record.summary}`}>
          <TraceLine status={record.result === "running" ? "running" : record.result === "failed" || record.result === "blocked" ? "error" : undefined}>
            <TraceIcon>{record.result === "running" ? <LoaderCircleIcon className="animate-spin" /> : record.result === "passed" ? <CheckIcon /> : <CircleAlertIcon />}</TraceIcon>
            <TraceTitle>{title}</TraceTitle>
            <TraceDescription>{codeChangedAfterCheck ? "Code changed afterward · " : ""}{record.summary.length > 110 ? `${record.summary.slice(0, 107)}…` : record.summary}</TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="conversation-trace-detail">
          <div><strong>{record.source === "harness" ? "Harness-run check" : "Agent-reported check"}</strong><code>{record.summary}</code></div>
          {record.result === "running" && <p>This check is running. Its result will be saved when it finishes.</p>}
          {record.output && <pre className="conversation-check-output">{record.output}</pre>}
          {codeChangedAfterCheck && <p>This check was run against an earlier version of the code. Run it again to confirm the latest changes.</p>}
        </TraceCollapsibleContent>
      </TraceCollapsible>;
    })}
    {subtitle && <TraceLine className="conversation-task-context"><TraceIcon /><TraceTitle>{subtitle}</TraceTitle></TraceLine>}
    {task.diffSnapshot && <TraceLine className="conversation-task-diff" aria-label="Latest saved code changes">
      <TraceIcon><FileDiffIcon /></TraceIcon>
      <TraceTitle>{diffFiles.length ? `${diffFiles.length} ${diffFiles.length === 1 ? "file" : "files"} changed` : "No file changes yet"}</TraceTitle>
      <TraceDescription>+{diffAdditions} / −{diffDeletions}{task.diffSnapshot.fileListTruncated ? " · some files omitted" :
        task.diffSnapshot.truncated ? " · preview shortened" : ""}</TraceDescription>
    </TraceLine>}
    {(task.events ?? []).filter(event => event.type === "task.scope.expanded").map(event => <TraceLine
      key={event.id} className="conversation-task-scope-note" aria-label="Changed files outside the named scope">
      <TraceIcon><CircleAlertIcon /></TraceIcon>
      <TraceTitle title={event.summary}>Scope heads-up</TraceTitle>
      <TraceDescription title={event.paths?.join(", ")}>{event.paths?.slice(0, 3).join(", ") || "Additional files changed"}
        {(event.paths?.length ?? 0) > 3 ? ` +${event.paths!.length - 3} more` : ""}</TraceDescription>
    </TraceLine>)}
    {overlappingTasks.map(overlap => <TraceLine key={`${overlap.taskId}:${overlap.files.join("|")}`} className="conversation-task-conflict"
      aria-label={overlap.scopeUnknown
        ? `Possible repository overlap with ${overlap.agentName ?? (overlap.status === "running" ? "another active task" : overlap.status === "partial" ? "a partial task" : "another task")}`
        : `Files also changed by ${overlap.agentName ?? (overlap.status === "running" ? "another active task" : overlap.status === "partial" ? "another interrupted task" : "another completed task")}`}>
      <TraceIcon>{overlap.status !== "completed" ? <CircleAlertIcon /> : <FileDiffIcon />}</TraceIcon>
      <TraceTitle>{overlap.scopeUnknown
        ? `Potential repository overlap with ${overlap.agentName ?? (overlap.status === "running" ? "another active task" : overlap.status === "partial" ? "a partial task" : "another task")}`
        : overlap.agentName
        ? `${overlap.status === "running" ? "Shared changes with" : overlap.status === "partial" ? "Partial changes from" : "Also changed by"} ${overlap.agentName}`
        : overlap.status === "running" ? "Files also changing in another active task" : overlap.status === "partial" ? "Files also changed in a partial task" : "Files also changed in another task"}</TraceTitle>
      <TraceDescription title={overlap.scopeUnknown ? "The full file scope is unavailable or incomplete" : overlap.files.join(", ")}>
        {overlap.scopeUnknown ? "Full file scope unavailable or incomplete" : `${overlap.files.slice(0, 3).join(", ")}${overlap.files.length > 3 ? ` +${overlap.files.length - 3} more` : ""}`}
        {overlap.branch ? ` · ${overlap.branch}` : ""}
      </TraceDescription>
    </TraceLine>)}
    </>}
        </TraceCollapsibleContent>
      </TraceCollapsible>}
    {hasBranch && <div className="conversation-task-recovery mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <AppButton type="button" className="conversation-task-review" variant="outline" onClick={() => onReview(task)}>
        Open task branch
      </AppButton>
    </div>}
    {onRetry && task.id === latestAttemptId && (task.status === "failed" || task.status === "interrupted" || task.status === "cancelled") ?
      <div className="conversation-task-recovery mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <AppButton type="button" className="conversation-task-retry" variant="outline" disabled={retrying || retryStarted}
          onClick={() => {
            retryRequestId.current ||= crypto.randomUUID();
            setRetrying(true);
            void onRetry(task, retryRequestId.current).then(ok => setRetryStarted(ok)).finally(() => setRetrying(false));
          }}>
          {retrying ? "Starting…" : retryStarted ? "New attempt started" : `Try again · Attempt ${(task.attempt ?? 1) + 1}`}
        </AppButton>
        {!retryStarted && <span>This starts a new attempt and keeps this one in the history.</span>}
        {task.recoveryAction === "fresh-worktree" &&
          <AppButton type="button" className="conversation-task-retry-fresh" variant="outline" disabled={retrying || freshRetryStarted}
            title="Starts from the repository's current default branch. Files from the old workspace are not copied."
            onClick={() => {
              freshRetryRequestId.current ||= crypto.randomUUID();
              setRetrying(true);
              void onRetry(task, freshRetryRequestId.current, true).then(ok => setFreshRetryStarted(ok)).finally(() => setRetrying(false));
            }}>
            {retrying ? "Starting…" : freshRetryStarted ? "Fresh attempt started" : "Start fresh from default branch"}
          </AppButton>}
        {task.recoveryAction === "fresh-worktree" && !freshRetryStarted &&
          <span>Uses the repository's default branch. The previous attempt remains in chat history.</span>}
      </div> : null}
  </Trace>;
}

function taskEventPresentation(type: AgentTaskEventType): {
  label: string;
  icon?: "alert" | "stop" | "help" | "team" | "file" | "activity";
  status?: "running" | "error";
} {
  switch (type) {
    case "task.started": return { label: "Task started", icon: "activity" };
    case "workspace.started": return { label: "Workspace starting", status: "running" };
    case "workspace.ready": return { label: "Workspace ready" };
    case "tool.started": return { label: "Tool started", status: "running" };
    case "tool.completed": return { label: "Tool completed" };
    case "tool.failed": return { label: "Tool failed", status: "error" };
    case "tool.unknown": return { label: "Tool result unavailable", icon: "help", status: "error" };
    case "tool.cancelled": return { label: "Tool stopped", icon: "stop" };
    case "verification.started": return { label: "Check running", status: "running" };
    case "verification.passed": return { label: "Check passed" };
    case "verification.failed": return { label: "Check failed", icon: "alert", status: "error" };
    case "verification.blocked": return { label: "Check blocked", icon: "alert", status: "error" };
    case "task.progress": return { label: "Progress", icon: "activity" };
    case "task.plan.updated": return { label: "Plan updated", icon: "activity" };
    case "task.diff.updated": return { label: "Code changes updated", icon: "file" };
    case "task.delivery.updated": return { label: "Delivery status", icon: "activity" };
    case "task.overlap.detected": return { label: "Files edited in parallel", icon: "file", status: "error" };
    case "task.scope.expanded": return { label: "Scope heads-up", icon: "alert" };
    case "task.delegated": return { label: "Team handoff", icon: "team" };
    case "delegation.proposed": return { label: "Team follow-up suggested", icon: "team" };
    case "delegation.dismissed": return { label: "Team suggestion dismissed", icon: "team" };
    case "task.completed": return { label: "Task completed" };
    case "task.cancelled": return { label: "Task stopped", icon: "stop" };
    case "task.failed": return { label: "Task failed", icon: "alert", status: "error" };
    case "task.interrupted": return { label: "Task interrupted", icon: "alert", status: "error" };
    case "review.automated": return { label: "Advisory code review", icon: "activity" };
    case "review.accepted": return { label: "Result accepted" };
    case "review.changes-requested": return { label: "Changes requested", icon: "alert", status: "error" };
  }
}

/** Keep useful, low-risk context visible in the collapsed trace without dumping raw tool payloads. */
function traceActionSummary(step: AgentTraceStep): string | undefined {
  if (!step.inputSummary) return undefined;
  let payload: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(step.inputSummary);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    payload = parsed as Record<string, unknown>;
  } catch {
    return undefined;
  }

  const tool = normalizeTraceToolName(step.toolName);
  if (isShellTraceTool(step.toolName)) {
    const command = typeof payload.command === "string" ? payload.command.trim() : "";
    // Show the package script that actually ran, but never echo extra shell
    // arguments: those can contain paths, prompts, or other private input.
    const packageRun = command.match(/^(npm|pnpm|yarn|bun)\s+run\s+([a-z0-9:_-]+)(?:\s+.*)?$/i);
    if (packageRun) return `${packageRun[1]} run ${packageRun[2]}`.slice(0, 88);
    const packageTest = command.match(/^(npm|pnpm|yarn|bun)\s+test(?:\s+.*)?$/i);
    if (packageTest) return `${packageTest[1]} test`;
    // Show a few routine Git commands verbatim; for arbitrary commands, show
    // only the executable name so secrets and shell arguments stay hidden.
    const safeRoutineCommand = command.match(/^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:build|test|typecheck|check|lint|world:validate)(?:\s+--[\w-]+)*$/i)?.[0] ??
      command.match(/^git\s+(?:status(?:\s+--short)?|diff\s+--stat|branch\s+--show-current)$/i)?.[0];
    if (safeRoutineCommand) return safeRoutineCommand.slice(0, 88);
    const executable = command.match(/^(?:\s*(?:[A-Za-z_][\w]*=[^\s]+\s+)*)([\w./-]+)/)?.[1];
    return executable ? `${executable} …` : undefined;
  }

  if (["view", "read", "cat", "open", "readfile"].includes(tool ?? "")) {
    const path = [payload.file_path, payload.path].find((value): value is string => typeof value === "string");
    return path ? (path.split(/[\\/]/).filter(Boolean).at(-1) ?? "file").slice(0, 88) : undefined;
  }
  if (["rg", "grep", "glob"].includes(tool ?? "")) {
    const pattern = [payload.pattern, payload.query, payload.glob].find((value): value is string => typeof value === "string");
    return pattern ? pattern.slice(0, 88) : undefined;
  }
  if (["applypatch", "edit", "write", "filechange"].includes(tool ?? "")) {
    const safeFiles = Array.isArray(payload.files) ? payload.files.filter((file): file is string => typeof file === "string") : [];
    if (safeFiles.length) return `${safeFiles.slice(0, 2).join(", ")}${safeFiles.length > 2 ? ` +${safeFiles.length - 2}` : ""}`.slice(0, 88);
    const changes = Array.isArray(payload.changes) ? payload.changes : [];
    const paths = changes.flatMap(change => {
      if (!change || typeof change !== "object") return [];
      const path = (change as Record<string, unknown>).path;
      return typeof path === "string" ? [path.split(/[\\/]/).filter(Boolean).at(-1) ?? "file"] : [];
    });
    if (paths.length) {
      const names = paths.slice(0, 2).join(", ");
      return `${names}${paths.length > 2 ? ` +${paths.length - 2}` : ""}`.slice(0, 88);
    }
    const path = [payload.fileName, payload.file_path, payload.path].find((value): value is string => typeof value === "string");
    return path ? (path.split(/[\\/]/).filter(Boolean).at(-1) ?? "file").slice(0, 88) : undefined;
  }
  return undefined;
}

function traceStepTitle(step: AgentTraceStep): string {
  // Preserve clear action language in the compact trace. Avoid collapsing
  // provider events to vague nouns such as “Command” or “Edit”.
  if (step.title === "Run command" || step.title === "Run a command") return "Run command";
  if (step.title === "Edit files") return "Edit files";
  if (step.title === "Edit file") return "Edit file";
  if (step.title === "Read file") return "Read file";
  if (step.title === "Search files") return "Search files";
  if (step.title === "Find files") return "Find files";
  return step.title;
}

/** Turn the provider's safe tool name into useful live progress without exposing tool input or model reasoning. */
function traceProgressLabel(toolName: string | undefined): string | undefined {
  if (!toolName) return undefined;
  const tool = normalizeTraceToolName(toolName);
  if (isShellTraceTool(toolName)) return "Running command";
  if (["applypatch", "edit", "write", "filechange"].some(name => tool.includes(name))) return "Editing files";
  if (["view", "read", "cat", "open"].some(name => tool.includes(name))) return "Reading files";
  if (["rg", "grep", "glob", "search"].some(name => tool.includes(name))) return "Searching files";
  if (tool === "task" || tool.includes("delegate")) return "Delegating work";

  // Provider and MCP tools vary. Keep a useful label while removing separators
  // and bounding the provider-supplied name before it reaches the UI.
  const readable = toolName.replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 48);
  return readable ? `Using ${readable}` : undefined;
}

function traceActionTitle(step: AgentTraceStep, summary: string): string {
  const tool = normalizeTraceToolName(step.toolName);
  if (isShellTraceTool(step.toolName)) return `Run ${summary}`;
  if (["applypatch", "edit", "write", "filechange"].includes(tool ?? "")) return `Edit ${summary}`;
  if (["view", "read", "readfile", "cat", "open"].includes(tool ?? "")) return `Read ${summary}`;
  if (["rg", "grep", "glob", "search"].includes(tool ?? "")) return `Search ${summary}`;
  return `${traceStepTitle(step)} · ${summary}`;
}

function TaskPlanLine({ step }: { step: AgentPlanStep }) {
  const running = step.status === "running";
  const blocked = step.status === "blocked";
  const label = running ? "In progress" : blocked ? "Needs attention" : step.status === "completed" ? "Done" :
    step.status === "cancelled" ? "Stopped" : step.status === "not_run" ? "Not run" : "Up next";
  return <TraceLine className="conversation-task-plan-step" status={running ? "running" : blocked ? "error" : undefined}>
    <TraceIcon>{running ? <LoaderCircleIcon className="animate-spin" /> : blocked ? <CircleAlertIcon /> :
      step.status === "completed" ? <CheckIcon /> : <span aria-hidden="true" />}</TraceIcon>
    <TraceTitle>{step.title}</TraceTitle>
    <TraceDescription title={step.evidence}>{label}</TraceDescription>
  </TraceLine>;
}
