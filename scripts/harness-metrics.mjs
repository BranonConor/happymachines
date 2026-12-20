#!/usr/bin/env node
import { readFile } from "node:fs/promises";

function usage() {
  console.log("Usage: npm run metrics -- --state <path-to-HappyMachines-state.json>");
  console.log("Prints local aggregate task-quality metrics. No prompts, names, paths, or IDs are shown.");
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function percent(numerator, denominator) {
  return denominator ? `${(numerator / denominator * 100).toFixed(0)}% (${numerator}/${denominator})` : "not enough recorded data";
}

function minutes(value) {
  return value === null ? "not enough recorded data" : `${(value / 60_000).toFixed(1)} min`;
}

function validTimestamp(value) {
  return Number.isFinite(value) && value >= 0;
}

function isTerminal(status) {
  return ["completed", "failed", "interrupted", "cancelled"].includes(status);
}

function summarize(room) {
  if (!Array.isArray(room.workItems) || !Array.isArray(room.tasks)) {
    throw new Error("The saved state does not contain supported work-item and task history.");
  }
  if (room.workItems.length === 0 && room.tasks.length === 0) {
    console.log("HappyMachines local quality report");
    console.log("No task history is recorded in this state file yet.");
    console.log("Run this report again after agents have completed work and the history is saved.");
    return;
  }
  const tasksByWorkItem = new Map();
  for (const task of room.tasks) {
    if (!task || typeof task !== "object" || typeof task.workItemId !== "string") continue;
    const attempts = tasksByWorkItem.get(task.workItemId) ?? [];
    attempts.push(task);
    tasksByWorkItem.set(task.workItemId, attempts);
  }

  const terminalItems = room.workItems.filter(item => item && isTerminal(item.status));
  const completedItems = terminalItems.filter(item => item.status === "completed");
  const checkedTeamReviews = (Array.isArray(room.meetings) ? room.meetings : [])
    .filter(meeting => validTimestamp(meeting?.integrationPreviewObservedAt));
  const conflictingTeamReviews = checkedTeamReviews.filter(meeting =>
    validTimestamp(meeting.integrationConflictObservedAt));
  const reviewTimes = [];
  const reviewableCompletionTimes = [];
  const reviewedTasks = [];
  let recoveredItems = 0;
  let recoverableItems = 0;
  let overlappingItems = 0;
  let verificationPassed = 0;
  let verificationTotal = 0;

  for (const item of room.workItems) {
    const attempts = (tasksByWorkItem.get(item.id) ?? []).sort((a, b) =>
      (a.attempt ?? 1) - (b.attempt ?? 1) || (a.startedAt ?? 0) - (b.startedAt ?? 0));
    const latest = attempts.at(-1);
    if (latest?.humanReview) reviewedTasks.push(latest);
    if (latest?.completedAt && latest?.humanReview && validTimestamp(latest.completedAt) &&
      validTimestamp(latest.humanReview.updatedAt) && latest.humanReview.updatedAt >= latest.completedAt) {
      reviewTimes.push(latest.humanReview.updatedAt - latest.completedAt);
    }
    if (latest?.status === "completed" && validTimestamp(latest.startedAt) && validTimestamp(latest.completedAt) &&
      latest.completedAt >= latest.startedAt && latest.diffSnapshot) {
      reviewableCompletionTimes.push(latest.completedAt - latest.startedAt);
    }
    const hadRecoverableAttempt = attempts.some(task => task.status === "failed" || task.status === "interrupted");
    if (hadRecoverableAttempt && latest?.status === "completed") recoveredItems++;
    if (hadRecoverableAttempt) recoverableItems++;
    if (item.status === "completed" && attempts.some(task =>
      (task.events ?? []).some(event => event?.type === "task.overlap.detected"))) overlappingItems++;
  }

  for (const task of room.tasks) {
    for (const check of task?.verifications ?? []) {
      if (!check || !["passed", "failed", "blocked"].includes(check.result)) continue;
      verificationTotal++;
      if (check.result === "passed") verificationPassed++;
    }
  }

  const changesRequested = reviewedTasks.filter(task => task.humanReview.decision === "changes-requested").length;
  console.log("HappyMachines local quality report");
  console.log(`Work items completed: ${percent(completedItems.length, terminalItems.length)} of terminal items`);
  console.log(`Median request-to-reviewable-result time: ${minutes(median(reviewableCompletionTimes))}`);
  console.log(`Tasks recovered after failure/interruption: ${percent(recoveredItems, recoverableItems)}`);
  console.log(`Reported verification pass rate: ${percent(verificationPassed, verificationTotal)}`);
  console.log(`Work items with an observed parallel-edit overlap: ${percent(overlappingItems, completedItems.length)} of completed items`);
  console.log(`Team reviews with an observed merge conflict: ${percent(conflictingTeamReviews.length, checkedTeamReviews.length)} of checked team reviews`);
  console.log(`Median wait for human review: ${minutes(median(reviewTimes))}`);
  console.log(`Reviewed latest results that requested changes: ${percent(changesRequested, reviewedTasks.length)}`);
  console.log("\nThis summarizes retained local records only. Missing/aged-out history is not inferred, and reported checks are not independently verified by this report.");
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  usage();
  process.exit(0);
}
const stateIndex = args.indexOf("--state");
if (stateIndex < 0 || !args[stateIndex + 1] || args.some((arg, index) => arg.startsWith("--") && arg !== "--state")) {
  usage();
  process.exit(2);
}

try {
  const room = JSON.parse(await readFile(args[stateIndex + 1], "utf8"));
  summarize(room);
} catch (error) {
  const message = error instanceof Error ? error.message : "Unknown error";
  console.error(`Could not read HappyMachines task history: ${message}`);
  process.exitCode = 1;
}
