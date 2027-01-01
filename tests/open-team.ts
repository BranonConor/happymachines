import type { Locator, Page } from "playwright-core";

// Keyboard activation keeps these helpers independent of the partial stylesheet order some fixtures inject.
async function press(page: Page, target: Locator): Promise<void> {
  await target.focus();
  await page.keyboard.press("Enter");
}

/** Team management lives in the navigation drawer; the top-right HUD is only the CEO chat. */
export async function openNavigation(page: Page): Promise<void> {
  const toggle = page.locator(".navigation-toggle");
  await toggle.waitFor();
  if (await toggle.getAttribute("aria-expanded") !== "true") await press(page, toggle);
  const office = page.getByRole("tab", { name: "Office", exact: true });
  if (await office.getAttribute("aria-selected") !== "true") await press(page, office);
}

export async function openManageAgents(page: Page): Promise<void> {
  await openNavigation(page);
  await press(page, page.locator(".system-toggle"));
}
