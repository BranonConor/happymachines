export const TEAM_RECAP_PROMPT =
  "Give me a short team standup from the saved handoffs. Use up to three bullets: outcomes, work still moving, and anything needing my attention or decision. Focus on useful results and blockers; skip a person-by-person play-by-play. Keep unresolved failures distinct from successful follow-ups; a recovery result only clears the failure it actually addresses. Do not treat completed work as reviewed or delivered without evidence, and do not start or delegate more work.";

/** Hard per-request ceiling for sequential manager follow-up handoffs. */
export const MAX_AUTONOMOUS_TEAM_FOLLOWUPS = 3;
/** Keep each autonomous round focused while letting independent gaps move together. */
export const MAX_AUTONOMOUS_TEAM_FOLLOWUP_TASKS = 3;

export const TEAM_FOLLOWUP_PROMPT =
  "Review the saved outcomes for the original user request. If concrete, important gaps remain that teammates can safely close, delegate up to three focused follow-up tasks in this round and state what done means for each. Keep independent work parallel; add dependencies only when one task needs another's result. Do not repeat completed work, expand the request, or delegate speculatively. A later manager check may consider new results. If no useful follow-up is needed, give the user a concise standup with outcomes and any remaining blockers. Work outside the original request must wait for the user.";

export const TEAM_RECOVERY_PROMPT =
  "Review the saved team handoffs and their outcomes. If one important piece of work failed or was interrupted, decide whether one small, safe follow-up can recover it. If so, delegate exactly one focused task to the best eligible teammate and explain what failed, what was already done, and what remains. When several tasks failed, choose one to recover now and keep every other failure visible as unresolved; a successful follow-up does not clear sibling failures. Do not repeat work that may already have taken effect. Do not recover user-cancelled work, access or credential failures, or work with unsafe partial results; surface those blockers instead. If no safe recovery is useful, give a short standup with outcomes and blockers. Preserve the original failed attempt and branch. Do not make code changes yourself.";
