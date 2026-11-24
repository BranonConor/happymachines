import { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import type { AgentTraceStep, Message } from "../../server/types";
import { agentPortrait } from "../../agent-inc/game/sprite-art";
import { SafeMarkdown } from "./markdown";
import { IconButton } from "./controls";
import { clearStreamedMessage, getStreamedMessage, subscribeToStreamedMessage } from "./streamed-message-store";
import { Trace, TraceLine, TraceIcon, TraceTitle, TraceDescription, TraceCollapsible, TraceCollapsibleTrigger, TraceCollapsibleContent } from "./components/ui/trace";
import { MessageGroup, Message as ShadcnMessage, MessageAvatar, MessageContent } from "./components/ui/message";
import { Bubble, BubbleContent } from "./components/ui/bubble";
import { MessageScrollerItem } from "./components/ui/message-scroller";
import { CheckIcon, CircleAlertIcon, LoaderCircleIcon, CopyIcon } from "lucide-react";

type Props = {
  sessionId: string;
  messages: readonly Message[];
  name: string;
  artId: number;
  trace?: readonly AgentTraceStep[];
  showThinking: boolean;
  setActionError: Dispatch<SetStateAction<string>>;
};

export const ConversationTranscript = memo(function ConversationTranscript({
  sessionId, messages, name, artId, trace = [], showThinking, setActionError,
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
  const stoppedMessages = displayedMessages.filter(message =>
    message.role === "system" && message.content.trim() === "Turn stopped by user.");
  const conversationMessages = displayedMessages.filter(message =>
    !(message.role === "system" && message.content.trim() === "Turn stopped by user.") &&
    !message.content.startsWith("Trusted-local autonomy enabled") &&
    !message.content.startsWith("Trusted-local autoapproval:"));
  const detailedTrace = trace.filter(step => step.toolName || step.inputSummary || step.outputSummary ||
    step.title.startsWith("Turn stopped"));
  const messageRuns: { role: Message["role"]; messages: Message[] }[] = [];
  for (const message of conversationMessages) {
    const previousRun = messageRuns.at(-1);
    if (previousRun?.role === message.role) previousRun.messages.push(message);
    else messageRuns.push({ role: message.role, messages: [message] });
  }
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
    </MessageScrollerItem>)}
    {(!!detailedTrace.length || !!stoppedMessages.length || thinkingWithoutMessage) && <Trace className="conversation-trace" aria-label="Agent progress">
      {stoppedMessages.map(message => <TraceLine key={message.id} className="conversation-stop-trace">
        <TraceIcon><CheckIcon /></TraceIcon>
        <TraceTitle>Turn stopped by user</TraceTitle>
        <TraceDescription>Stopped</TraceDescription>
      </TraceLine>)}
      {detailedTrace.slice(-4).map(step => <TraceCollapsible key={step.id} className="conversation-trace-step">
        <TraceCollapsibleTrigger aria-label={`${step.title}: ${step.status === "running" ? "In progress" : step.status === "error" ? "Needs attention" : "Done"}`}>
          <TraceLine status={step.status === "done" ? undefined : step.status === "error" ? "error" : "running"}>
            <TraceIcon>{step.status === "done" ? <CheckIcon /> : step.status === "error" ? <CircleAlertIcon /> : <LoaderCircleIcon className="animate-spin" />}</TraceIcon>
            <TraceTitle>{step.inputSummary ? `${step.title} · ${step.inputSummary.slice(0, 88)}` : step.title}</TraceTitle>
            <TraceDescription>{step.title.startsWith("Turn stopped") ? "Stopped" :
              step.status === "running" ? "In progress" : step.status === "error" ? "Needs attention" : "Done"}</TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="conversation-trace-detail">
          {step.toolName && <div><strong>Tool</strong><code>{step.toolName}</code></div>}
          {step.inputSummary && <div><strong>Input</strong><code>{step.inputSummary}</code></div>}
          {step.outputSummary && <div><strong>{step.status === "error" ? "Error" : "Output"}</strong><code>{step.outputSummary}</code></div>}
          {!step.toolName && !step.inputSummary && !step.outputSummary &&
            (step.status === "running" ? "The agent is working on this step." : step.status === "error" ? "This step needs attention." : "This step is complete.")}
        </TraceCollapsibleContent>
      </TraceCollapsible>)}
      {thinkingWithoutMessage && <TraceLine className="conversation-thinking-trace" status="running">
        <TraceIcon><LoaderCircleIcon className="animate-spin" /></TraceIcon>
        <TraceTitle>Thinking through the next step</TraceTitle>
        <TraceDescription>Working</TraceDescription>
      </TraceLine>}
    </Trace>}
  </>;
});
