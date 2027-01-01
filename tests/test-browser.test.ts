import assert from "node:assert/strict";
import { test } from "node:test";
import { launchTestBrowser } from "./test-browser.js";

test("the shared browser launcher starts a headless browser", async () => {
  const browser = await launchTestBrowser();
  try {
    const page = await browser.newPage();
    assert.equal(await page.evaluate(() => 2 + 2), 4);
    assert.equal(await page.evaluate(() => navigator.webdriver), true);
  } finally {
    await browser.close();
  }
});

test("the headless browser exposes WebGL", async () => {
  const browser = await launchTestBrowser();
  try {
    const page = await browser.newPage();
    assert.equal(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl")), true);
  } finally {
    await browser.close();
  }
});
