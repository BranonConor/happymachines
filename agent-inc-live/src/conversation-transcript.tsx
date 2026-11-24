import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import type { AgentTask, AgentTraceStep, Message } from "../../server/types";
import { agentPortrait } from "../../agent-inc/game/sprite-art";
import { SafeMarkdown } from "./markdown";
import { AppButton, IconButton } from "./controls";
import { clearStreamedMessage, getStreamedMessage, subscribeToStreamedMessage } from "./streamed-message-store";
import { Trace, TraceLine, TraceIcon, TraceTitle, TraceDescription, TraceCollapsible, TraceCollapsibleTrigger, TraceCollapsibleContent } from "./components/ui/trace";
import { MessageGroup, Message as ShadcnMessage, MessageAvatar, MessageContent } from "./components/ui/message";
import { Bubble, BubbleContent } from "./components/ui/bubble";
import { MessageScrollerItem } from "./components/ui/message-scroller";
import { CheckIcon, CircleAlertIcon, LoaderCircleIcon, CopyIcon, FileDiffIcon } from "lucide-react";

type Props = {
  sessionId: string;
  messages: readonly Message[];
  name: string;
  artId: number;
  trace?: readonly AgentTraceStep[];
  tasks?: readonly AgentTask[];
  showThinking: boolean;
  setActionError: Dispatch<SetStateAction<string>>;
  onRetryTask: (task: AgentTask, requestId: string) => Promise<boolean>;
  onReviewTask: (task: AgentTask) => void;
};

export const ConversationTranscript = memo(function ConversationTranscript({
  sessionId, messages, name, artId, trace = [], tasks = [], showThinking, setActionError, onRetryTask,
  onReviewTask,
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
  const detailedTrace = trace.filter(step => step.toolName || step.inputSummary || step.outputSummary ||
    step.title.startsWith("Turn stopped"));
  const messageRuns: { role: Message["role"]; messages: Message[]; task?: AgentTask }[] = [];
  for (const message of conversationMessages) {
    const previousRun = messageRuns.at(-1);
    if (previousRun?.role === message.role) previousRun.messages.push(message);
    else messageRuns.push({ role: message.role, messages: [message] });
  }
  const taskByUserMessage = new Map(tasks.map(task => [task.userMessageId, task]));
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
      </MessageGroup>
      {run.task && <TaskProgress task={run.task} onRetry={onRetryTask} onReview={onReviewTask} />}
    </MessageScrollerItem>)}
    {thinkingWithoutMessage && <Trace className="conversation-trace" aria-label="Agent progress">
      <TraceLine className="conversation-thinking-trace" status="running">
        <TraceIcon><LoaderCircleIcon className="animate-spin" /></TraceIcon>
        <TraceTitle>Thinking through the next step</TraceTitle>
        <TraceDescription>Working</TraceDescription>
      </TraceLine>
    </Trace>}
  </>;
});

function TaskProgress({ task, onRetry, onReview }: {
  task: AgentTask;
  onRetry: (task: AgentTask, requestId: string) => Promise<boolean>;
  onReview: (task: AgentTask) => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const [retryStarted, setRetryStarted] = useState(false);
  const retryRequestId = useRef("");
  const taskTrace = task.trace;
  const traceById = new Map(taskTrace.map(step => [step.id, step]));
  const eventTraceIds = [...new Set((task.events ?? []).filter(event => event.traceStepId)
    .sort((left, right) => left.sequence - right.sequence).map(event => event.traceStepId!))];
  const orderedTrace = [...eventTraceIds.map(id => traceById.get(id)).filter((step): step is AgentTraceStep => !!step),
    ...taskTrace.filter(step => !eventTraceIds.includes(step.id))];
  if (!taskTrace.length && !task.branch && task.status !== "failed" && task.status !== "interrupted" && task.status !== "cancelled") return null;
  const statusText = task.status === "running" ? "In progress" : task.status === "completed" ? "Complete" :
    task.status === "cancelled" ? "Stopped" : task.status === "interrupted" ? "Interrupted" : "Needs attention";
  const statusIcon = task.status === "running" ? <LoaderCircleIcon className="animate-spin" /> :
    task.status === "failed" || task.status === "interrupted" ? <CircleAlertIcon /> : <CheckIcon />;
  const statusKind = task.status === "running" ? "running" : task.status === "failed" || task.status === "interrupted" ? "error" : undefined;
  const subtitle = [task.repository, task.branch].filter(Boolean).join(" · ");
  const diffFiles = task.diffSnapshot?.files ?? [];
  const diffAdditions = diffFiles.reduce((total, file) => total + file.additions, 0);
  const diffDeletions = diffFiles.reduce((total, file) => total + file.deletions, 0);
  return <Trace className="conversation-trace conversation-task-trace" aria-label={`Task progress: ${task.goal}`}>
    <TraceLine status={statusKind}>
      <TraceIcon>{statusIcon}</TraceIcon>
      <TraceTitle title={task.goal}>{task.goal.length > 96 ? `${task.goal.slice(0, 93)}…` : task.goal}</TraceTitle>
      <TraceDescription>{task.attempt && task.attempt > 1 ? `Attempt ${task.attempt} · ` : ""}{statusText}</TraceDescription>
    </TraceLine>
    {subtitle && <TraceLine className="conversation-task-context"><TraceIcon /><TraceTitle>{subtitle}</TraceTitle></TraceLine>}
    {task.diffSnapshot && <TraceLine className="conversation-task-diff" aria-label="Latest saved code changes">
      <TraceIcon><FileDiffIcon /></TraceIcon>
      <TraceTitle>{diffFiles.length ? `${diffFiles.length} ${diffFiles.length === 1 ? "file" : "files"} changed` : "No file changes yet"}</TraceTitle>
      <TraceDescription>+{diffAdditions} / −{diffDeletions}{task.diffSnapshot.truncated ? " · more files omitted" : ""}</TraceDescription>
    </TraceLine>}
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
      </div> : null}
    {orderedTrace.map(step => {
      const stepEvents = (task.events ?? []).filter(event => event.traceStepId === step.id);
      const startedEvent = stepEvents.find(event => event.type === "tool.started" || event.type === "workspace.started");
      const completedEvent = [...stepEvents].reverse().find(event => event.type === "tool.completed" || event.type === "tool.failed" ||
        event.type === "workspace.ready");
      const elapsedMs = startedEvent && completedEvent ? completedEvent.occurredAt - startedEvent.occurredAt :
        step.completedAt ? step.completedAt - step.startedAt : undefined;
      const elapsed = elapsedMs !== undefined && Number.isFinite(elapsedMs) && elapsedMs >= 0 ?
        elapsedMs < 1000 ? `${Math.round(elapsedMs)} ms` : `${(elapsedMs / 1000).toFixed(1)} s` : undefined;
      return <TraceCollapsible key={step.id} className="conversation-trace-step">
        <TraceCollapsibleTrigger aria-label={`${step.title}: ${step.status === "running" ? "In progress" : step.status === "error" ? "Needs attention" : "Done"}`}>
          <TraceLine status={step.status === "done" ? undefined : step.status === "error" ? "error" : "running"}>
            <TraceIcon>{step.status === "done" ? <CheckIcon /> : step.status === "error" ? <CircleAlertIcon /> : <LoaderCircleIcon className="animate-spin" />}</TraceIcon>
            <TraceTitle>{step.inputSummary ? `${step.title} · ${step.inputSummary.slice(0, 88)}` : step.title}</TraceTitle>
            <TraceDescription>{step.title.startsWith("Turn stopped") ? "Stopped" :
              step.verification === "passed" ? `Check passed${elapsed ? ` · ${elapsed}` : ""}` :
              step.verification === "failed" ? `Check failed${elapsed ? ` · ${elapsed}` : ""}` :
              step.verification === "blocked" ? "Check blocked" :
              step.status === "running" ? "In progress" : step.status === "error" ? "Needs attention" : `Done${elapsed ? ` · ${elapsed}` : ""}`}</TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="conversation-trace-detail">
          {step.toolName && <div><strong>Tool</strong><code>{step.toolName}</code></div>}
          {step.inputSummary && <div><strong>Input</strong><code>{step.inputSummary}</code></div>}
          {step.outputSummary && <div><strong>{step.status === "error" ? "Error" : "Output"}</strong><code>{step.outputSummary}</code></div>}
          {!step.toolName && !step.inputSummary && !step.outputSummary &&
            (step.status === "running" ? "The agent is working on this step." : step.status === "error" ? "This step needs attention." : "This step is complete.")}
        </TraceCollapsibleContent>
      </TraceCollapsible>;
    })}
  </Trace>;
}
