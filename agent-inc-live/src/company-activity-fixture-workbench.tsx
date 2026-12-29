import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { AppButton } from "./controls";
import { COMPANY_ACTIVITY_FIXTURE } from "./company-activity-fixture";
import { resolveOfficeBehavior } from "./office-behavior";
import { projectWorldActivity } from "./world-activity";
import "../design-workbench.css";
import "../company-activity-fixture-workbench.css";

function ActivityFixtureWorkbench() {
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const step = COMPANY_ACTIVITY_FIXTURE[stepIndex]!;
  const projection = projectWorldActivity(step.actor, step.now, step.task);
  const behavior = resolveOfficeBehavior(projection, undefined, step.now);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setTimeout(() => {
      if (stepIndex >= COMPANY_ACTIVITY_FIXTURE.length - 1) {
        setIsPlaying(false);
      } else {
        setStepIndex(stepIndex + 1);
      }
    }, 1_000);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stepIndex]);

  const selectStep = (index: number) => {
    setIsPlaying(false);
    setStepIndex(index);
  };
  const currentAgents = [
    { id: "synthetic-coworker-a", actor: step.actor, task: step.task },
    ...(step.relatedAgents ?? []),
  ];
  const currentEvents = currentAgents.flatMap(agent => agent.task?.events ?? []);
  const fixtureEvents = [...new Map(COMPANY_ACTIVITY_FIXTURE.slice(0, stepIndex + 1)
    .flatMap(item => [
      ...(item.task?.events ?? []),
      ...(item.relatedAgents ?? []).flatMap(agent => agent.task?.events ?? []),
    ])
    .map(event => [event.id, event])).values()];

  return <main className="hm-design hm-company-activity" data-fixture="synthetic">
    <header className="hm-design-header">
      <a className="hm-brand" href="/" aria-label="Return to HappyMachines office">
        <img src="/brand/happymachines-face-light.svg" alt="" />
        <span>HAPPY<span className="hm-brand-star">&gt;_*</span>MACHINES</span>
      </a>
      <div className="hm-header-copy"><span className="hm-eyebrow">M3 · PRESENTATION ONLY</span><h1>Activity replay</h1></div>
      <div className="hm-build-badge"><i /> Synthetic fixture <span>no live events</span></div>
      <a className="hm-company-activity-link" href="/workbench">Asset workbench</a>
    </header>

    <div className="hm-company-activity-layout">
      <aside className="hm-company-activity-steps" aria-label="Synthetic replay steps">
        <div className="hm-company-activity-steps-heading">
          <span className="hm-eyebrow">CANONICAL SCENARIO</span>
          <h2>One task lifecycle</h2>
          <p>Each frame is a static, deterministic snapshot.</p>
        </div>
        <ol>
          {COMPANY_ACTIVITY_FIXTURE.map((item, index) => (
            <li key={item.id}>
              <button type="button" className="hm-company-activity-step"
                aria-current={index === stepIndex ? "step" : undefined}
                onClick={() => selectStep(index)}>
                <span className="hm-company-activity-step-count">{String(index + 1).padStart(2, "0")}</span>
                <span className="hm-company-activity-step-title">{item.title}</span>
                {index === stepIndex && <span className="hm-company-activity-step-marker">Current</span>}
              </button>
            </li>
          ))}
        </ol>
      </aside>

      <section className="hm-company-activity-main" aria-label="Replay inspector">
        <div className="hm-company-activity-toolbar">
          <div>
            <span className="hm-eyebrow">FIXTURE STEP {stepIndex + 1} / {COMPANY_ACTIVITY_FIXTURE.length}</span>
            <h2>{step.title}</h2>
          </div>
          <div className="hm-company-activity-controls" aria-label="Replay controls">
            <AppButton variant="outline" aria-label="Go to first step" title="Go to first step"
              onClick={() => selectStep(0)} disabled={stepIndex === 0}><SkipBack aria-hidden="true" /></AppButton>
            <AppButton variant="outline" aria-label={isPlaying ? "Pause replay" : "Play replay"}
              aria-pressed={isPlaying} onClick={() => {
                if (!isPlaying && stepIndex === COMPANY_ACTIVITY_FIXTURE.length - 1) setStepIndex(0);
                setIsPlaying(value => !value);
              }}>
              {isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              {isPlaying ? "Pause" : "Play"}
            </AppButton>
            <AppButton variant="outline" aria-label="Advance one step" title="Advance one step"
              onClick={() => selectStep(Math.min(stepIndex + 1, COMPANY_ACTIVITY_FIXTURE.length - 1))}
              disabled={stepIndex === COMPANY_ACTIVITY_FIXTURE.length - 1}><SkipForward aria-hidden="true" /></AppButton>
            <AppButton variant="ghost" aria-label="Reset replay" title="Reset replay" onClick={() => selectStep(0)}>
              <RotateCcw aria-hidden="true" />
            </AppButton>
          </div>
        </div>

        <article className="hm-company-activity-current" id={`snapshot-${step.id}`} aria-live="polite">
          <div className="hm-company-activity-current-heading">
            <div>
              <span className="hm-eyebrow">RESOLVED PRESENTATION</span>
              <h3>{projection.workstationNotice ? projection.workstationNotice.replaceAll("-", " ") : "No workstation cue"}</h3>
            </div>
            <span className={`hm-company-activity-status is-${projection.presence}`}>{projection.presence}</span>
          </div>
          <p>{step.description}</p>
          <div className="hm-company-activity-result-grid">
            <div><span>Actor snapshot</span><strong>{step.actor.status} · {step.actor.activity}</strong></div>
            <div><span>Task snapshot</span><strong>{step.task ? `${step.task.status} · ${step.task.id}` : "No active task"}</strong></div>
            <div><span>Resolved rule</span><strong>{behavior.ruleId} · {behavior.action}</strong></div>
            <div><span>Recovery</span><strong>{projection.recoveryCue ?? "None"}</strong></div>
            <div><span>Character cue</span><strong>{projection.characterCue ?? "None"}</strong></div>
          </div>
          <div className="hm-company-activity-rule-detail">
            <span>Priority {behavior.priority}</span>
            <span>Overlay {behavior.overlay ?? "none"}</span>
            <span>{behavior.fallbackUsed ? "Fallback used" : "Rule matched"}</span>
            {behavior.triggerOneShot && <span>One-shot triggered</span>}
          </div>
          {step.relatedAgents && <div className="hm-company-activity-roots">
            <strong>Independent roots in this room snapshot</strong>
            {step.relatedAgents.map(agent => {
              const intent = projectWorldActivity(agent.actor, step.now, agent.task);
              const resolved = resolveOfficeBehavior(intent, undefined, step.now);
              return <div key={agent.id}>
                <span>{agent.id}</span>
                <span>{agent.task?.id ?? "No active task"}</span>
                <span>{resolved.ruleId} · {resolved.action}</span>
              </div>;
            })}
          </div>}
          <div className="hm-company-activity-sources">
            <strong>Evidence links</strong>
            <a href={`#snapshot-${step.id}`}>Actor snapshot · {step.id}</a>
            {currentEvents.length === 0
              ? <span>No task event in this frame.</span>
              : currentEvents.slice(-3).map(event => (
                <a key={event.id} href={`#event-${event.id}`}>Event {event.id} · seq {event.sequence} · {event.type}</a>
              ))}
          </div>
        </article>

        <section className="hm-company-activity-ledger" aria-labelledby="hm-company-activity-ledger-heading">
          <div className="hm-company-activity-ledger-heading">
            <div>
              <span className="hm-eyebrow">BOUNDED, SAFE EVENT SUMMARIES</span>
              <h3 id="hm-company-activity-ledger-heading">Fixture event ledger</h3>
            </div>
            <span>{fixtureEvents.length} unique events</span>
          </div>
          <ol>
            {fixtureEvents.map(event => (
              <li key={event.id} id={`event-${event.id}`}>
                <code>#{event.sequence}</code>
                <span className="hm-company-activity-event-type">{event.type}</span>
                <span>{event.summary}</span>
              </li>
            ))}
          </ol>
        </section>
      </section>
    </div>
  </main>;
}

export function mountCompanyActivityFixtureWorkbench(root: HTMLElement) {
  document.documentElement.classList.add("hm-design-document");
  createRoot(root).render(<ActivityFixtureWorkbench />);
}
