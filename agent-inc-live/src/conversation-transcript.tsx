import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import type { AgentPlanStep, AgentTask, AgentTaskEventType, AgentTraceStep, Message } from "../../server/types";
import { findOverlappingTasks } from "./task-conflicts";
import { agentPortrait, type CharacterAppearanceRef } from "../../agent-inc/game/sprite-art";
import { SafeMarkdown } from "./markdown";
import { AppButton, IconButton } from "./controls";
import { clearStreamedMessage, getStreamedMessage, subscribeToStreamedMessage } from "./streamed-message-store";
import { Trace, TraceLine, TraceIcon, TraceTitle, TraceDescription, TraceCollapsible, TraceCollapsibleTrigger, TraceCollapsibleContent } from "./components/ui/trace";
import { MessageGroup, Message as ShadcnMessage, MessageAvatar, MessageContent } from "./components/ui/message";
import { Bubble, BubbleContent } from "./components/ui/bubble";
import { MessageScrollerItem } from "./components/ui/message-scroller";
import { ActivityIcon, BookOpenIcon, CheckIcon, CircleAlertIcon, CircleHelpIcon, CircleStopIcon, LoaderCircleIcon, CopyIcon, DownloadIcon, FileDiffIcon, ListChecksIcon, PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon, UsersIcon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import { Textarea } from "./components/ui/textarea";
import { isShellTraceTool, normalizeTraceToolName } from "./trace-tools";

type Props = {
  sessionId: string;
  messages: readonly Message[];
  name: string;
  artId: CharacterAppearanceRef;
  trace?: readonly AgentTraceStep[];
  tasks?: readonly AgentTask[];
  relatedTasks?: readonly AgentTask[];
  relatedTaskNames?: ReadonlyMap<string, string>;
  showThinking: boolean;
  setActionError: Dispatch<SetStateAction<string>>;
  onRetryTask: (task: AgentTask, requestId: string, freshWorktree?: boolean) => Promise<boolean>;
  onReviewTask: (task: AgentTask) => void;
  onSaveTaskReview: (taskId: string, decision: "accepted" | "changes-requested", criteria: ("met" | "needs-work" | "not-checked")[], note: string, requestId: string) => Promise<boolean>;
  onStartTaskRevision: (taskId: string, requestId: string) => Promise<boolean>;
  canPlanTeam?: boolean;
  shouldSuggestTeam?: (request: string) => boolean;
  plannedTeamTaskIds?: ReadonlySet<string>;
  onPlanTeam?: (request: string, sourceTask?: AgentTask) => void;
  onDismissDelegationProposal?: (taskId: string, proposalId: string) => Promise<boolean>;
};

export const ConversationTranscript = memo(function ConversationTranscript({
  sessionId, messages, name, artId, trace = [], tasks = [], relatedTasks = tasks, relatedTaskNames, showThinking, setActionError, onRetryTask,
  onReviewTask, onSaveTaskReview, onStartTaskRevision,
  canPlanTeam = false, shouldSuggestTeam, plannedTeamTaskIds = new Set<string>(), onPlanTeam, onDismissDelegationProposal,
}: Props) {
  const subscribe = useCallback((listener: () => void) => subscribeToStreamedMessage(sessionId, listener), [sessionId]);
  const getSnapshot = useCallback(() => getStreamedMessage(sessionId), [sessionId]);
  const streamed = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [copiedId, setCopiedId] = useState("");
  const displayedMessages = useMemo(() => {
    if (!streamed) return messages;
    const index = messages.findIndex(message => message.id === streamed.message.id);
    if (index < 0) return [...messages, streamed.message];
    if (!messages[index].pending || messages[index].content.length >= streamed.message.content.length) return messages;
    return messages.map((message, messageIndex) => messageIndex === index ? streamed.message : message);
  }, [messages, streamed]);
  const conversationMessages = displayedMessages.filter(message =>
    !(message.role === "system" && message.content.trim() === "Turn stopped by user.") &&
    !message.content.startsWith("Trusted-local autonomy enabled") &&
    !message.content.startsWith("Trusted-local autoapproval:"));
  const latestUserMessageId = [...conversationMessages].reverse().find(message => message.role === "user")?.id;
  const detailedTrace = trace.filter(step => step.toolName || step.inputSummary || step.outputSummary ||
    step.title.startsWith("Turn stopped"));
  const stoppedTrace = detailedTrace.filter(step => step.title.startsWith("Turn stopped"));
  const visibleTrace = showThinking ? detailedTrace.slice(-4) : stoppedTrace.slice(-1);
  const messageRuns: { role: Message["role"]; messages: Message[]; task?: AgentTask }[] = [];
  for (const message of conversationMessages) {
    const previousRun = messageRuns.at(-1);
    if (previousRun?.role === message.role) previousRun.messages.push(message);
    else messageRuns.push({ role: message.role, messages: [message] });
  }
  const taskByUserMessage = new Map(tasks.map(task => [task.userMessageId, task]));
  const attemptsByWorkItem = new Map<string, number>();
  for (const task of tasks) {
    const workItemId = task.workItemId ?? task.runGroupId ?? task.id;
    attemptsByWorkItem.set(workItemId, (attemptsByWorkItem.get(workItemId) ?? 0) + 1);
  }
  let pendingTask: AgentTask | undefined;
  let pendingUserRun: typeof messageRuns[number] | undefined;
  for (const run of messageRuns) {
    if (run.role === "user") {
      pendingUserRun = run;
      pendingTask = taskByUserMessage.get(run.messages.at(-1)!.id);
    } else if (run.role === "assistant" && pendingTask) {
      run.task = pendingTask;
      pendingTask = undefined;
      pendingUserRun = undefined;
    }
  }
  if (pendingTask && pendingUserRun) pendingUserRun.task = pendingTask;
  const thinkingWithoutMessage = showThinking &&
    !conversationMessages.some(message => message.pending && message.role === "assistant") &&
    !detailedTrace.some(step => step.status === "running");

  useEffect(() => {
    if (streamed && messages.some(message => message.id === streamed.message.id && !message.pending)) {
      clearStreamedMessage(sessionId, streamed.message.id);
    }
  }, [messages, sessionId, streamed]);

  return <>
    {messageRuns.map(run => <MessageScrollerItem className="conversation-scroller-item" key={run.messages[0].id}
      messageId={run.messages[0].id} scrollAnchor={run.role === "user"}>
      <MessageGroup className="conversation-message-group">
      {run.messages.map((message, index) => {
        const continuesSpeaker = index > 0;
        const startsAssistantRun = run.role === "assistant" && !continuesSpeaker;
        return <ShadcnMessage align={run.role === "user" ? "end" : "start"}
          className={`conversation-message ${message.role}${continuesSpeaker ? " message-continuation" : ""} gap-2`} key={message.id}>
          {!continuesSpeaker && <div className={`conversation-message-author${message.role === "user" ? " is-user" : ""}`}>
            {startsAssistantRun && <MessageAvatar className={`message-avatar rounded-none bg-transparent${message.pending ? " message-avatar-entering" : ""}`}>
              <img src={agentPortrait(artId)} alt="" width="28" height="28" />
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
          {copiedId === message.id && <span className="sr-only" role="status">Message copied</span>}
          </MessageContent>
        </ShadcnMessage>;
      })}
      {canPlanTeam && onPlanTeam && run.role === "user" && run.messages.some(message => message.id === latestUserMessageId) && (() => {
        const request = run.messages.find(message => message.id === latestUserMessageId)?.content;
        return request?.trim() && !taskByUserMessage.has(latestUserMessageId!) && (!shouldSuggestTeam || shouldSuggestTeam(request)) ? <div className="conversation-team-plan-action">
          <AppButton type="button" variant="outline" size="sm" onClick={() => onPlanTeam(request)}>
            <ListChecksIcon aria-hidden="true" /> Plan this request with a team
          </AppButton>
        </div> : null;
      })()}
      </MessageGroup>
      {run.task && <TaskProgress task={run.task} agentName={name}
        attemptCount={attemptsByWorkItem.get(run.task.workItemId ?? run.task.runGroupId ?? run.task.id) ?? 1}
        relatedTasks={relatedTasks} relatedTaskNames={relatedTaskNames}
        canPlanTeam={canPlanTeam && !plannedTeamTaskIds.has(run.task.id) && (!shouldSuggestTeam || shouldSuggestTeam(run.task.goal))}
        onPlanTeam={onPlanTeam}
        onDismissDelegationProposal={onDismissDelegationProposal}
        onRetry={onRetryTask} onReview={onReviewTask} onSaveReview={onSaveTaskReview} onStartRevision={onStartTaskRevision} />}
    </MessageScrollerItem>)}
    {visibleTrace.length > 0 && <Trace className="conversation-trace conversation-live-activity" aria-label="Recent agent activity">
      {visibleTrace.map(step => {
        const summary = traceActionSummary(step);
        const title = summary ? traceActionTitle(step, summary) : traceStepTitle(step);
        const statusLabel = step.verification ? `Agent-run check · ${step.verification}` :
          step.status === "running" ? traceProgressLabel(step.progressToolName) ?? "Running" : step.status === "error" ? "Failed" :
            step.status === "cancelled" ? "Stopped" : step.status === "unknown" ? "Result unavailable" : "Done";
        return <TraceLine key={step.id} status={step.status === "running" ? "running" :
          step.status === "error" || step.status === "unknown" ? "error" : step.status === "cancelled" ? "pending" : undefined}>
          <TraceIcon>{step.status === "running" ? <LoaderCircleIcon className="animate-spin" /> :
            step.status === "error" ? <CircleAlertIcon /> : step.status === "cancelled" ? <CircleStopIcon /> :
              step.status === "unknown" ? <CircleHelpIcon /> : <CheckIcon />}</TraceIcon>
          <TraceTitle title={title}>{title}</TraceTitle>
          <TraceDescription>{statusLabel}</TraceDescription>
        </TraceLine>;
      })}
    </Trace>}
    {thinkingWithoutMessage && <Trace className="conversation-trace" aria-label="Agent progress">
      <TraceLine className="conversation-thinking-trace" status="running">
        <TraceIcon><LoaderCircleIcon className="animate-spin" /></TraceIcon>
        <TraceTitle>Thinking through the next step</TraceTitle>
        <TraceDescription>Working</TraceDescription>
      </TraceLine>
    </Trace>}
  </>;
});

function TaskProgress({ task, agentName, attemptCount, relatedTasks, relatedTaskNames, canPlanTeam, onPlanTeam, onDismissDelegationProposal, onRetry, onReview, onSaveReview, onStartRevision }: {
  task: AgentTask;
  agentName: string;
  attemptCount: number;
  relatedTasks: readonly AgentTask[];
  relatedTaskNames?: ReadonlyMap<string, string>;
  canPlanTeam: boolean;
  onPlanTeam?: (request: string, sourceTask?: AgentTask) => void;
  onDismissDelegationProposal?: (taskId: string, proposalId: string) => Promise<boolean>;
  onRetry: (task: AgentTask, requestId: string, freshWorktree?: boolean) => Promise<boolean>;
  onReview: (task: AgentTask) => void;
  onSaveReview: (taskId: string, decision: "accepted" | "changes-requested", criteria: ("met" | "needs-work" | "not-checked")[], note: string, requestId: string) => Promise<boolean>;
  onStartRevision: (taskId: string, requestId: string) => Promise<boolean>;
}) {
  const [retrying, setRetrying] = useState(false);
  const [retryStarted, setRetryStarted] = useState(false);
  const [freshRetryStarted, setFreshRetryStarted] = useState(false);
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [reviewCriteria, setReviewCriteria] = useState<("met" | "needs-work" | "not-checked")[]>([]);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewStatus, setReviewStatus] = useState("");
  const [activityOpen, setActivityOpen] = useState(task.status === "running");
  const reviewRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const [revisionStarting, setRevisionStarting] = useState(false);
  const [revisionStarted, setRevisionStarted] = useState(false);
  const reviewSyncKey = JSON.stringify(task.humanReview ?? null);
  const retryRequestId = useRef("");
  const freshRetryRequestId = useRef("");
  const revisionRequestId = useRef("");
  const activityListRef = useRef<HTMLDivElement>(null);
  const saveReview = async (decision: "accepted" | "changes-requested") => {
    const fingerprint = JSON.stringify({ taskId: task.id, decision, criteria: reviewCriteria, note: reviewNote.trim() });
    if (reviewRequest.current?.fingerprint !== fingerprint) {
      reviewRequest.current = { fingerprint, id: crypto.randomUUID() };
    }
    setReviewSaving(true);
    const ok = await onSaveReview(task.id, decision, reviewCriteria, reviewNote, reviewRequest.current.id);
    if (ok) reviewRequest.current = null;
    setReviewStatus(ok ? (decision === "accepted" ? "Result accepted" : "Changes requested") : "Review could not be saved");
    setReviewSaving(false);
  };
  useEffect(() => {
    revisionRequestId.current = "";
    setRevisionStarting(false);
    setRevisionStarted(false);
    setReviewCriteria(task.reviewCriteria?.map((_, index) => task.humanReview?.criteria[index] ?? "not-checked") ?? []);
    setReviewNote(task.humanReview?.note ?? "");
    setReviewStatus(task.humanReview ? task.humanReview.decision === "accepted" ? "Result accepted" : "Changes requested" : "");
  }, [task.id, reviewSyncKey]);
  const taskTrace = task.trace;
  const traceById = new Map(taskTrace.map(step => [step.id, step]));
  const eventTraceIds = [...new Set((task.events ?? []).filter(event => event.traceStepId)
    .sort((left, right) => left.sequence - right.sequence).map(event => event.traceStepId!))];
  const taskEvents = [...(task.events ?? [])].sort((left, right) => left.sequence - right.sequence);
  const reviewIsStale = task.humanReview?.decision === "accepted" && Boolean(task.repository && task.branch &&
    ((task.humanReview.contentFingerprint && (!task.diffSnapshot?.contentFingerprint ||
      task.humanReview.contentFingerprint !== task.diffSnapshot.contentFingerprint)) ||
     (!task.humanReview.contentFingerprint && task.diffSnapshot?.contentFingerprint)));
  useEffect(() => {
    setReplayIndex(null);
    setReplayPlaying(false);
  }, [task.id]);
  useEffect(() => {
    setActivityOpen(task.status === "running");
  }, [task.id]);
  useEffect(() => {
    // Keep the actual, provider-neutral activity timeline visible as work is
    // happening. Once complete, the user can collapse it to keep the chat tidy.
    if (task.status === "running") setActivityOpen(true);
  }, [task.status]);
  useEffect(() => {
    if (!replayPlaying || !taskEvents.length) return;
    const currentIndex = replayIndex ?? -1;
    if (currentIndex >= taskEvents.length - 1) {
      setReplayPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setReplayIndex(currentIndex + 1), 900);
    return () => window.clearTimeout(timer);
  }, [replayIndex, replayPlaying, taskEvents.length]);
  useEffect(() => {
    if (replayIndex === null) return;
    const activeEvent = activityListRef.current?.querySelector<HTMLElement>(`[data-event-index="${replayIndex}"]`);
    activeEvent?.scrollIntoView({ block: "nearest", behavior: replayPlaying ? "smooth" : "instant" });
  }, [replayIndex, replayPlaying]);
  const workItemId = task.workItemId ?? task.runGroupId ?? task.id;
  const attempts = relatedTasks.filter(candidate => (candidate.workItemId ?? candidate.runGroupId ?? candidate.id) === workItemId)
    .sort((left, right) => (left.attempt ?? 1) - (right.attempt ?? 1));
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
            truncated: missingEarlierEvents, events: events.map(({ id, sequence, type, occurredAt, summary, traceStepId, relatedTaskId, paths }) => ({
              id, sequence, type, occurredAt: new Date(occurredAt).toISOString(), summary, ...(traceStepId ? { traceStepId } : {}),
              ...(relatedTaskId ? { relatedTaskId } : {}), ...(paths?.length ? { paths } : {}),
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
  const orderedTrace = [...eventTraceIds.map(id => traceById.get(id)).filter((step): step is AgentTraceStep => !!step),
    ...taskTrace.filter(step => !eventTraceIds.includes(step.id))];
  if (!taskTrace.length && !task.branch && !task.plan && !task.publishedPlan && !task.reviewCriteria?.length && !task.contextSources?.length && !task.omittedContextSources?.length &&
    !taskEvents.length &&
    task.status !== "failed" && task.status !== "interrupted" && task.status !== "cancelled" &&
    !(task.status === "completed" && canPlanTeam && onPlanTeam)) return null;
  const statusText = task.status === "running" ? "In progress" : task.status === "completed" ? "Complete" :
    task.status === "cancelled" ? "Stopped" : task.status === "interrupted" ? "Interrupted" : "Needs attention";
  const statusIcon = task.status === "running" ? <LoaderCircleIcon className="animate-spin" /> :
    task.status === "failed" || task.status === "interrupted" ? <CircleAlertIcon /> : <CheckIcon />;
  const statusKind = task.status === "running" ? "running" : task.status === "failed" || task.status === "interrupted" ? "error" : undefined;
  const subtitle = [task.repository, task.branch].filter(Boolean).join(" · ");
  const diffFiles = task.diffSnapshot?.files ?? [];
  const diffAdditions = diffFiles.reduce((total, file) => total + file.additions, 0);
  const diffDeletions = diffFiles.reduce((total, file) => total + file.deletions, 0);
  const overlappingTasks = findOverlappingTasks(task, relatedTasks, relatedTaskNames);
  const revisionAttempt = relatedTasks.find(candidate => candidate.retryOfTaskId === task.id);
  return <Trace className="conversation-trace conversation-task-trace" aria-label={`Task progress: ${task.goal}`}>
    <TraceLine status={statusKind}>
      <TraceIcon>{statusIcon}</TraceIcon>
      <TraceTitle title={task.goal}>{task.goal.length > 96 ? `${task.goal.slice(0, 93)}…` : task.goal}</TraceTitle>
      <TraceDescription>{attemptCount > 1 ? `Attempt ${task.attempt ?? 1} of ${attemptCount} · ` :
        task.attempt && task.attempt > 1 ? `Attempt ${task.attempt} · ` : ""}{statusText}</TraceDescription>
    </TraceLine>
    {taskEvents.length > 0 && <TraceCollapsible open={activityOpen} onOpenChange={setActivityOpen}
      className="conversation-trace-step conversation-task-activity">
      <TraceCollapsibleTrigger aria-label={`Show ${taskEvents.length} recorded activity events`}>
        <TraceLine>
          <TraceIcon><ActivityIcon /></TraceIcon>
          <TraceTitle>Activity history</TraceTitle>
          <TraceDescription>{taskEvents.length} {taskEvents.length === 1 ? "event" : "events"}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail conversation-task-activity-detail">
        {(task.eventSequence ?? taskEvents.at(-1)?.sequence ?? 0) > (taskEvents.at(-1)?.sequence ?? 0) ||
          (taskEvents[0]?.sequence ?? 0) > 1 ?
          <p className="conversation-task-activity-note">Earlier activity isn’t retained in this task snapshot.</p> : null}
        <div className="conversation-task-replay-controls" aria-label="Activity replay controls">
          <AppButton type="button" variant="outline" size="sm" disabled={!taskEvents.length}
            onClick={() => {
              if (replayPlaying) setReplayPlaying(false);
              else {
                if (replayIndex === null || replayIndex >= taskEvents.length - 1) setReplayIndex(0);
                setReplayPlaying(true);
              }
            }}>
            {replayPlaying ? <PauseIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
            {replayPlaying ? "Pause" : "Replay"}
          </AppButton>
          <AppButton type="button" variant="ghost" size="icon-sm" aria-label="Previous activity event"
            disabled={replayIndex === null || replayIndex <= 0}
            onClick={() => { setReplayPlaying(false); setReplayIndex(index => index === null ? 0 : Math.max(0, index - 1)); }}>
            <SkipBackIcon aria-hidden="true" />
          </AppButton>
          <AppButton type="button" variant="ghost" size="icon-sm" aria-label="Next activity event"
            disabled={replayIndex === null || replayIndex >= taskEvents.length - 1}
            onClick={() => { setReplayPlaying(false); setReplayIndex(index => index === null ? 0 : Math.min(taskEvents.length - 1, index + 1)); }}>
            <SkipForwardIcon aria-hidden="true" />
          </AppButton>
          <span className="conversation-task-replay-position" aria-live="polite">
            {replayIndex === null ? "Select replay to step through" : `Event ${replayIndex + 1} of ${taskEvents.length}`}
          </span>
        </div>
        <div className="conversation-task-activity-list" ref={activityListRef}>
          {taskEvents.map((event, index) => {
            const eventPresentation = taskEventPresentation(event.type);
            const step = event.traceStepId ? traceById.get(event.traceStepId) : undefined;
            const actionSummary = step ? traceActionSummary(step) : undefined;
            const actionTitle = step ? actionSummary ? traceActionTitle(step, actionSummary) : traceStepTitle(step) : undefined;
            const checkSource = event.source === "harness" ? "HappyMachines check" : "Agent-run check";
            const eventStatus = event.type === "tool.started" || event.type === "workspace.started" || event.type === "verification.started" ? "In progress" :
              event.type === "verification.passed" ? `${checkSource} · passed` :
                event.type === "verification.failed" ? `${checkSource} · failed` :
                  event.type === "verification.blocked" ? `${checkSource} · blocked` :
              event.type === "tool.failed" ? "Needs attention" :
                event.type === "tool.cancelled" || event.type === "task.cancelled" ? "Stopped" :
                  event.type === "tool.unknown" ? "No result received" :
                  event.type === "tool.completed" || event.type === "workspace.ready" ? "Done" : undefined;
            const eventTitle = actionTitle ?? event.summary;
            return <TraceLine key={event.id} status={eventPresentation.status}
              className={`conversation-task-activity-event${replayIndex === index ? " is-replay-current" : ""}`}
              data-event-id={event.id} data-event-index={index} aria-current={replayIndex === index ? "step" : undefined}>
              <TraceIcon>{eventPresentation.icon === "alert" ? <CircleAlertIcon /> : eventPresentation.icon === "stop" ? <CircleStopIcon /> :
                eventPresentation.icon === "help" ? <CircleHelpIcon /> : eventPresentation.icon === "team" ? <UsersIcon /> :
                  eventPresentation.icon === "file" ? <FileDiffIcon /> : eventPresentation.icon === "activity" ? <ActivityIcon /> :
                  eventPresentation.status === "running" ? <LoaderCircleIcon className="animate-spin" /> : <CheckIcon />}</TraceIcon>
              <TraceTitle title={eventTitle}>{eventTitle}</TraceTitle>
              <TraceDescription title={`Event ${event.sequence}`}>{eventStatus ?? eventPresentation.label} · #{event.sequence} · {new Date(event.occurredAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</TraceDescription>
            </TraceLine>;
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
          <TraceDescription>{task.contextSources?.reduce((total, source) => total + source.references.length, 0) ?? 0} included sources</TraceDescription>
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
      <TraceCollapsibleTrigger aria-label="Show the suggested team follow-up">
        <TraceLine>
          <TraceIcon><UsersIcon /></TraceIcon>
          <TraceTitle>Team follow-up suggested</TraceTitle>
          <TraceDescription>{proposal.tasks.length} {proposal.tasks.length === 1 ? "task" : "tasks"} · {proposal.status === "pending" ? "needs review" : proposal.status === "dismissed" ? "dismissed" : "sent to team plan"}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail">
        <p>{proposal.rationale}</p>
        <ul>{proposal.tasks.map((item, index) => <li key={`${proposal.id}-${index}`}>
          {item.brief}{item.suggestedAgentId ? ` · suggested owner: ${relatedTaskNames?.get(item.suggestedAgentId) ?? "team member"}` : ""}
        </li>)}</ul>
        {proposal.status === "pending" && task.status === "completed" && canPlanTeam && <AppButton type="button" variant="outline" size="sm"
          onClick={() => onPlanTeam?.(
            `${proposal.rationale}\n\nSuggested follow-up tasks:\n${proposal.tasks.map(item =>
              `- ${item.brief}${item.suggestedAgentId ? ` (suggested owner: ${relatedTaskNames?.get(item.suggestedAgentId) ?? "team member"})` : ""}`
            ).join("\n")}`, task)}>
          Review with team
        </AppButton>}
        {proposal.status === "pending" && onDismissDelegationProposal && <AppButton type="button" variant="ghost" size="sm"
          onClick={() => void onDismissDelegationProposal(task.id, proposal.id)}>Dismiss suggestion</AppButton>}
        <p>{proposal.status === "dismissed" ? "Dismissed. No work was assigned or started." :
          proposal.status === "accepted" ? "Added to team planning. Work still needs your approval before it starts." :
            "This suggestion does not assign or start work. Review it through the team handoff before anything runs."}</p>
      </TraceCollapsibleContent>
    </TraceCollapsible>)}
    {task.status === "completed" && <TraceCollapsible className="conversation-trace-step conversation-human-review">
      <TraceCollapsibleTrigger aria-label="Review the finished task">
        <TraceLine>
          <TraceIcon>{task.humanReview?.decision === "accepted" ? <CheckIcon /> : task.humanReview?.decision === "changes-requested" ? <CircleAlertIcon /> : <ListChecksIcon />}</TraceIcon>
          <TraceTitle>Human review</TraceTitle>
          <TraceDescription>{reviewIsStale ? "New code needs review" : task.humanReview?.decision === "accepted" ? "Accepted" : task.humanReview?.decision === "changes-requested" ? "Changes requested" : "Awaiting your review"}</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="conversation-trace-detail conversation-human-review-detail">
        {reviewIsStale && <p role="status">This branch changed after the last review. Review the latest version before integrating it.</p>}
        {task.reviewCriteria?.length ? <div className="grid gap-3">
          {task.reviewCriteria.map((criterion, index) => <label className="grid gap-1.5" key={`${index}-${criterion}`}>
            <span>{criterion}</span>
            <Select value={reviewCriteria[index] ?? "not-checked"} onValueChange={value => {
              if (value === "met" || value === "needs-work" || value === "not-checked") {
                setReviewCriteria(current => current.map((status, statusIndex) => statusIndex === index ? value : status));
                setReviewStatus("");
              }
            }}>
              <SelectTrigger size="sm" aria-label={`Review check ${index + 1}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="not-checked">Not reviewed</SelectItem>
                <SelectItem value="met">Met</SelectItem>
                <SelectItem value="needs-work">Needs work</SelectItem>
              </SelectContent>
            </Select>
          </label>)}
        </div> : <p>This task did not include a separate checklist. Review the result and add a note if changes are needed.</p>}
        <label className="mt-3 grid gap-1.5">
          <span>Review note</span>
          <Textarea value={reviewNote} maxLength={2000} rows={3} placeholder="What should change? (required when requesting changes)"
            onChange={event => { setReviewNote(event.target.value); setReviewStatus(""); }} />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <AppButton type="button" variant="default" disabled={reviewSaving || reviewCriteria.some(status => status !== "met")}
            onClick={() => { void saveReview("accepted"); }}>{reviewSaving ? "Saving…" : "Accept result"}</AppButton>
          <AppButton type="button" variant="outline" disabled={reviewSaving || !reviewNote.trim()}
            onClick={() => { void saveReview("changes-requested"); }}>{reviewSaving ? "Saving…" : "Request changes"}</AppButton>
          {reviewStatus && <span role="status">{reviewStatus}</span>}
        </div>
        {task.humanReview?.decision === "changes-requested" && <div className="mt-3 grid gap-1.5">
          {revisionAttempt ? <span role="status">Revision attempt {revisionAttempt.attempt ?? (task.attempt ?? 1) + 1} is linked to this result.</span> : <>
            <AppButton type="button" variant="outline" disabled={revisionStarting || revisionStarted}
              onClick={() => {
                revisionRequestId.current ||= crypto.randomUUID();
                setRevisionStarting(true);
                void onStartRevision(task.id, revisionRequestId.current).then(ok => setRevisionStarted(ok))
                  .finally(() => setRevisionStarting(false));
              }}>{revisionStarting ? "Starting revision…" : revisionStarted ? "Revision started" : `Start revision · Attempt ${(task.attempt ?? 1) + 1}`}</AppButton>
            <span>The agent will get a new attempt linked to this result, with your checklist and note.</span>
          </>}
        </div>}
      </TraceCollapsibleContent>
    </TraceCollapsible>}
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
      const codeChangedAfterCheck = (task.events?.some(event => event.type === "task.diff.updated" && event.sequence > record.sequence) ?? false) ||
        (task.diffSnapshot?.updatedAt ?? 0) > record.occurredAt ||
        Boolean(record.codeFingerprint && task.diffSnapshot?.contentFingerprint &&
          record.codeFingerprint !== task.diffSnapshot.contentFingerprint);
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
    {task.status === "completed" && canPlanTeam && onPlanTeam && <div className="conversation-team-plan-action">
      <AppButton type="button" variant="outline" size="sm" onClick={() => onPlanTeam(task.goal, task)}>
        <ListChecksIcon aria-hidden="true" /> Continue with a team
      </AppButton>
    </div>}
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
    {task.repository && task.branch && <div className="conversation-task-recovery mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <AppButton type="button" className="conversation-task-review" variant="outline" onClick={() => onReview(task)}>
        Open task branch
      </AppButton>
    </div>}
    {task.error && <TraceLine status="error" className="conversation-task-error">
      <TraceIcon><CircleAlertIcon /></TraceIcon><TraceTitle>{task.error}</TraceTitle>
    </TraceLine>}
    {task.status === "failed" || task.status === "interrupted" || task.status === "cancelled" ?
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
    {orderedTrace.map(step => {
      const stepEvents = (task.events ?? []).filter(event => event.traceStepId === step.id);
      const startedEvent = stepEvents.find(event => event.type === "tool.started" || event.type === "workspace.started");
      const completedEvent = [...stepEvents].reverse().find(event => event.type === "tool.completed" || event.type === "tool.failed" || event.type === "tool.unknown" || event.type === "tool.cancelled" ||
        event.type === "workspace.ready");
      const elapsedMs = startedEvent && completedEvent ? completedEvent.occurredAt - startedEvent.occurredAt :
        step.completedAt ? step.completedAt - step.startedAt : undefined;
      const elapsed = elapsedMs !== undefined && Number.isFinite(elapsedMs) && elapsedMs >= 0 ?
        elapsedMs < 1000 ? `${Math.round(elapsedMs)} ms` : `${(elapsedMs / 1000).toFixed(1)} s` : undefined;
      const actionSummary = traceActionSummary(step);
      const traceTitle = traceStepTitle(step);
      const actionTitle = actionSummary ? traceActionTitle(step, actionSummary) : traceTitle;
      return <TraceCollapsible key={step.id} className="conversation-trace-step">
        <TraceCollapsibleTrigger aria-label={`${traceTitle}: ${step.status === "running" ? "In progress" : step.status === "error" ? "Needs attention" : step.status === "unknown" ? "No result received" : step.status === "cancelled" ? "Stopped" : "Completed"}`}>
          <TraceLine status={step.status === "done" || step.status === "cancelled" ? undefined : step.status === "error" ? "error" : step.status === "running" ? "running" : undefined}>
            <TraceIcon>{step.status === "done" ? <CheckIcon /> : step.status === "error" ? <CircleAlertIcon /> : step.status === "unknown" ? <CircleHelpIcon /> : step.status === "cancelled" ? <CircleStopIcon /> : <LoaderCircleIcon className="animate-spin" />}</TraceIcon>
            <TraceTitle>{actionTitle}</TraceTitle>
            <TraceDescription>{step.status === "running" && step.progressToolName ? `Using ${step.progressToolName}` :
              step.title.startsWith("Turn stopped") ? "Stopped" :
              step.verification ? `Check reported${elapsed ? ` · ${elapsed}` : ""}` :
              step.status === "running" ? "In progress" : step.status === "error" ? "Needs attention" : step.status === "unknown" ? "No result received" : step.status === "cancelled" ? `Stopped${elapsed ? ` · ${elapsed}` : ""}` : `Done${elapsed ? ` · ${elapsed}` : ""}`}</TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="conversation-trace-detail">
          {step.toolName && <div><strong>Tool</strong><code>{step.toolName}</code></div>}
          {step.inputSummary && <div><strong>Input</strong><code>{step.inputSummary}</code></div>}
          {step.progressToolName && <div><strong>Last tool</strong><code>{step.progressToolName}</code></div>}
          {step.outputSummary && <div><strong>{step.status === "error" ? "Error" : "Output"}</strong><code>{step.outputSummary}</code></div>}
          {!step.toolName && !step.inputSummary && !step.outputSummary &&
            (step.status === "running" ? "The agent is working on this step." : step.status === "error" ? "This step needs attention." : step.status === "unknown" ? "The turn ended before a result was received." : step.status === "cancelled" ? "This step was stopped." : "This step is complete.")}
        </TraceCollapsibleContent>
      </TraceCollapsible>;
    })}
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
    case "task.diff.updated": return { label: "Code changes updated", icon: "file" };
    case "task.overlap.detected": return { label: "Files edited in parallel", icon: "file", status: "error" };
    case "task.scope.expanded": return { label: "Scope heads-up", icon: "alert" };
    case "task.delegated": return { label: "Team handoff", icon: "team" };
    case "delegation.proposed": return { label: "Team follow-up suggested", icon: "team" };
    case "delegation.dismissed": return { label: "Team suggestion dismissed", icon: "team" };
    case "task.completed": return { label: "Task completed" };
    case "task.cancelled": return { label: "Task stopped", icon: "stop" };
    case "task.failed": return { label: "Task failed", icon: "alert", status: "error" };
    case "task.interrupted": return { label: "Task interrupted", icon: "alert", status: "error" };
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
