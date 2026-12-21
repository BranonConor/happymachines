export const roundLimit = 6;
export const goalCommand = "/goal ";
export const isGoal = (text: string) => /^\/goal\s+\S/.test(text);
export const outcome = (summary?: string) => summary?.trim().split("\n").at(-1)?.match(/^(Goal reached|Goal paused|Another round needed)$/)?.[1];

export function goalInstructions(round: number) {
  return [
    `HappyMachines hackathon • round ${round} of ${roundLimit}. Work toward the user's /goal and verify the result.`,
    "Summarize progress, files or deliverables and verification in under 1800 characters. End with one status line.",
    "Use Goal reached only with evidence. Use Goal paused if blocked, waiting for teammates, awaiting approval or no progress.",
    round < roundLimit ? "Use Another round needed only after concrete progress with a safe next step in scope." : "This is the final round. Pause if unfinished.",
  ].join("\n");
}
