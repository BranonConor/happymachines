import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { test } from "node:test";
import { TeamUpdateGoal } from "../agent-inc-live/src/team-update-goal";

test("short team requests stay compact", () => {
  const html = renderToStaticMarkup(<TeamUpdateGoal goal="Review the setup guide." />);
  assert.match(html, /^<p class="font-medium break-words">Review the setup guide\.<\/p>$/);
  assert.doesNotMatch(html, /<details/);
});

test("long team requests have a native, keyboard-friendly full-text disclosure", () => {
  const goal = "Review the setup guide and explain the whole onboarding workflow. ".repeat(5);
  const html = renderToStaticMarkup(<TeamUpdateGoal goal={goal} />);
  assert.match(html, /^<details class="team-update-goal min-w-0 text-sm"><summary class="cursor-pointer break-words">/);
  assert.match(html, /Full request/);
  assert.ok(html.includes(`<p class="mt-1 whitespace-pre-wrap break-words text-muted-foreground">${goal}</p>`),
    "the complete request is present as readable expanded content");
});
