import { existsSync } from "node:fs";
import { chromium, type LaunchOptions } from "playwright-core";

const executablePath = process.env.HM_TEST_BROWSER_EXECUTABLE;

// Let Playwright report a missing default shell with its installation instructions.
export const isTestBrowserAvailable = !executablePath || existsSync(executablePath);

export function launchTestBrowser(options: Omit<LaunchOptions, "executablePath" | "headless"> = {}) {
  return chromium.launch({
    ...options,
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
}
