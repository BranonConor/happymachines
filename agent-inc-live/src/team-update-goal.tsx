import type { ReactNode } from "react";

const COMPACT_GOAL_LIMIT = 140;

/** Keep ordinary requests compact while making long requests readable without hover. */
export function TeamUpdateGoal({ goal }: { goal: string }): ReactNode {
  if (goal.length <= COMPACT_GOAL_LIMIT) {
    return <p className="font-medium break-words">{goal}</p>;
  }

  return <details className="team-update-goal min-w-0 text-sm">
    <summary className="cursor-pointer break-words">
      <span className="line-clamp-2 font-medium">{goal}</span>
      <span className="text-xs text-muted-foreground">Full request</span>
    </summary>
    <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{goal}</p>
  </details>;
}
