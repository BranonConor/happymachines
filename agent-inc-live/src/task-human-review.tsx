import { useEffect, useRef, useState } from "react";
import type { AgentTask, AgentTaskReview, AgentTaskReviewVersion } from "../../server/types";
import { sameTaskReviewVersion, taskReviewHasLaterCodeChanges, verificationHasLaterCodeChanges } from "../../server/task-review-evidence";
import { AppButton } from "./controls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import { Textarea } from "./components/ui/textarea";

type Props = {
  task: AgentTask;
  revisionAttempt?: AgentTask;
  diffVersion?: AgentTaskReviewVersion | null;
  onSaveReview: (taskId: string, decision: AgentTaskReview["decision"], criteria: AgentTaskReview["criteria"],
    note: string, requestId: string, version?: AgentTaskReviewVersion) => Promise<boolean>;
  onStartRevision?: (taskId: string, requestId: string) => Promise<boolean>;
};

export function TaskHumanReview({ task, revisionAttempt, diffVersion, onSaveReview, onStartRevision }: Props) {
  const reviewIsStale = taskReviewHasLaterCodeChanges(task);
  const initialCriteria = (): AgentTaskReview["criteria"] => task.reviewCriteria?.map((_, index) =>
    reviewIsStale && diffVersion !== undefined ? "not-checked" : task.humanReview?.criteria[index] ?? "not-checked") ?? [];
  const [reviewCriteria, setReviewCriteria] = useState<AgentTaskReview["criteria"]>(() =>
    initialCriteria());
  const [reviewNote, setReviewNote] = useState(task.humanReview?.note ?? "");
  const [reviewSaving, setReviewSaving] = useState(false);
  const [reviewStatus, setReviewStatus] = useState("");
  const [revisionStarting, setRevisionStarting] = useState(false);
  const [revisionStarted, setRevisionStarted] = useState(false);
  const reviewRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const reviewSyncKey = JSON.stringify(task.humanReview ?? null);
  const revisionRequestId = useRef("");
  const [reviewVersion, setReviewVersion] = useState(diffVersion ?? undefined);
  useEffect(() => {
    if (diffVersion) setReviewVersion(current => current ?? diffVersion);
  }, [diffVersion]);
  const versionChanged = !!(diffVersion && reviewVersion && !sameTaskReviewVersion(reviewVersion, diffVersion));
  const canSubmit = diffVersion === undefined || !!diffVersion && !!reviewVersion && !versionChanged;
  const saveReview = async (decision: "accepted" | "changes-requested") => {
    if (!canSubmit) return;
    const fingerprint = JSON.stringify({ taskId: task.id, decision, criteria: reviewCriteria, note: reviewNote.trim(), reviewVersion });
    if (reviewRequest.current?.fingerprint !== fingerprint) {
      reviewRequest.current = { fingerprint, id: crypto.randomUUID() };
    }
    setReviewSaving(true);
    const ok = await onSaveReview(task.id, decision, reviewCriteria, reviewNote, reviewRequest.current.id, reviewVersion);
    if (ok) reviewRequest.current = null;
    setReviewStatus(ok ? (decision === "accepted" ? "Result accepted" : "Changes requested") : "Review could not be saved");
    setReviewSaving(false);
  };
  useEffect(() => {
    revisionRequestId.current = "";
    setRevisionStarting(false);
    setRevisionStarted(false);
    setReviewCriteria(initialCriteria());
    setReviewNote(task.humanReview?.note ?? "");
    setReviewStatus(task.humanReview ? task.humanReview.decision === "accepted" ? "Result accepted" : "Changes requested" : "");
  }, [task.id, reviewSyncKey]);
  const latestHarnessCheck = task.verifications?.filter(record => record.source === "harness")
    .reduce<NonNullable<AgentTask["verifications"]>[number] | undefined>((latest, record) =>
      !latest || record.sequence > latest.sequence ? record : latest, undefined);
  const latestAgentCheck = task.verifications?.filter(record => record.source !== "harness")
    .reduce<NonNullable<AgentTask["verifications"]>[number] | undefined>((latest, record) =>
      !latest || record.sequence > latest.sequence ? record : latest, undefined);
  const latestHarnessCheckIsStale = latestHarnessCheck ? verificationHasLaterCodeChanges(task, latestHarnessCheck) : false;
  return <>
    {versionChanged && <div className="grid gap-2 rounded-md border bg-muted/50 p-3 text-sm">
      <p role="status">The branch changed while this review was open. Check the latest diff before saving.</p>
      <AppButton type="button" variant="outline" size="sm" className="justify-self-start" disabled={reviewSaving}
        onClick={() => {
          setReviewVersion(diffVersion ?? undefined);
          setReviewCriteria(task.reviewCriteria?.map(() => "not-checked") ?? []);
          setReviewStatus("");
        }}>Review latest version</AppButton>
    </div>}
    {reviewIsStale && <p role="status">This branch changed after the last review. Review the latest version before integrating it.</p>}
    {task.repository && task.branch && <div className="rounded-md border bg-muted/50 p-3 text-sm" role="status">
      <strong>Check evidence · </strong>
      {!latestHarnessCheck ? <span>No independent check was run by HappyMachines.
        {latestAgentCheck ? ` The agent reported ${latestAgentCheck.result}: ${latestAgentCheck.summary}` : " No checks were recorded."}</span> :
        <span>{latestHarnessCheckIsStale
          ? `The latest HappyMachines check (${latestHarnessCheck.result}) predates the current code. Run it again before relying on that result.`
          : latestHarnessCheck.result === "passed" ? "The latest HappyMachines check passed for the current code."
            : latestHarnessCheck.result === "running" ? "A HappyMachines check is still running; its result is not available yet."
              : `The latest HappyMachines check ${latestHarnessCheck.result}: ${latestHarnessCheck.summary}`}</span>}
      <p className="mb-0 mt-1 text-muted-foreground">Checks are evidence, not a substitute for reviewing the changes.</p>
    </div>}
    {task.reviewCriteria?.length ? <div className="grid gap-3 rounded-lg border p-3">
      {task.reviewCriteria.map((criterion, index) => <label className="grid gap-1.5" key={`${index}-${criterion}`}>
        <span>{criterion}</span>
        <Select value={reviewCriteria[index] ?? "not-checked"} onValueChange={value => {
          if (value === "met" || value === "needs-work" || value === "not-checked") {
            setReviewCriteria(current => current.map((status, statusIndex) => statusIndex === index ? value : status));
            setReviewStatus("");
          }
        }}>
          <SelectTrigger size="sm" className="w-full" aria-label={`Review check ${index + 1}`}><SelectValue /></SelectTrigger>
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
      <AppButton type="button" variant="default" disabled={!canSubmit || reviewSaving || reviewCriteria.some(status => status !== "met")}
        onClick={() => { void saveReview("accepted"); }}>{reviewSaving ? "Saving…" : "Accept result"}</AppButton>
      <AppButton type="button" variant="outline" disabled={!canSubmit || reviewSaving || !reviewNote.trim()}
        onClick={() => { void saveReview("changes-requested"); }}>{reviewSaving ? "Saving…" : "Request changes"}</AppButton>
      {reviewStatus && <span role={reviewStatus === "Review could not be saved" ? "alert" : "status"}
        className={reviewStatus === "Review could not be saved" ? "text-destructive" : "text-muted-foreground"}>{reviewStatus}</span>}
    </div>
    {task.humanReview?.decision === "changes-requested" && <div className="mt-3 grid gap-1.5">
      {revisionAttempt ? <span role="status">Revision attempt {revisionAttempt.attempt ?? (task.attempt ?? 1) + 1} is linked to this result.</span> :
        task.humanReview.revisionRequestId ? <span role="status">Your feedback is saved. This teammate will start a linked revision when ready.</span> : <>
        {onStartRevision ? <><AppButton type="button" variant="outline" disabled={!canSubmit || revisionStarting || revisionStarted}
          onClick={() => {
            revisionRequestId.current ||= crypto.randomUUID();
            setRevisionStarting(true);
            void onStartRevision(task.id, revisionRequestId.current).then(ok => setRevisionStarted(ok))
              .finally(() => setRevisionStarting(false));
          }}>{revisionStarting ? "Starting revision…" : revisionStarted ? "Revision started" : `Start revision · Attempt ${(task.attempt ?? 1) + 1}`}</AppButton>
        <span>The agent will get a new attempt linked to this result, with your checklist and note.</span></> :
          <span>Ask your CEO to follow up on this feedback.</span>}
      </>}
    </div>}
  </>;
}
