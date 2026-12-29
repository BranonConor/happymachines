import assert from "node:assert/strict";
import { test } from "node:test";
import { staticPathForRequest } from "../server/static-routes.js";

test("company activity workbench route serves the application shell", () => {
  assert.equal(staticPathForRequest("/workbench/activity"), "/index.html");
  assert.equal(staticPathForRequest("/workbench/activity/"), "/index.html");
});

test("existing app routes keep their shell and static assets keep their requested path", () => {
  for (const route of ["/", "/design", "/workbench", "/workbench/"]) {
    assert.equal(staticPathForRequest(route), "/index.html");
  }
  assert.equal(staticPathForRequest("/assets/office.js"), "/assets/office.js");
  assert.equal(staticPathForRequest("/brand/happymachines.svg"), "/brand/happymachines.svg");
});
