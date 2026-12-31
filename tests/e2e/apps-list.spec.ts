import { expect, test, type Page } from "@playwright/test";
import { TIDY_STATE } from "./constants";
import { openFirstWorkspace } from "./workspace";

// Finding an app by search and tags, on the Add page and among the connected
// ones, then disconnecting one: it leaves the list, its history stays.

test.use({ storageState: TIDY_STATE });
test.describe.configure({ mode: "serial" });

const wsOf = async (page: Page) => {
  await openFirstWorkspace(page);
  return new URL(page.url()).pathname;
};
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/shots/${name}-${w}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
};
const noSidewaysScroll = async (page: Page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 900 });
};

test("the Add page is searched and filtered by tag", async ({ page }) => {
  await page.goto(`${await wsOf(page)}/apps/add`);
  const app = (name: string) => page.locator(".zq-add-row", { hasText: name });
  await page.getByRole("searchbox", { name: "Search apps" }).fill("coolify");
  await expect(app("Coolify")).toBeVisible();
  await expect(app("Umami")).toHaveCount(0);
  await expect(app("Another app")).toHaveCount(2);

  await page.getByRole("searchbox", { name: "Search apps" }).fill("nothing like it");
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(app("Umami")).toBeVisible();

  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("button", { name: "DevOps" }).click();
  await shot(page, "add-filter-open");
  await page.keyboard.press("Escape");
  await expect(app("Dokploy")).toBeVisible();
  await expect(app("Umami")).toHaveCount(0);
  await expect(page).toHaveURL(/tag=DevOps/);
  await noSidewaysScroll(page);
  await page.reload();
  await expect(app("Umami")).toHaveCount(0);
  await page.getByRole("button", { name: "Remove DevOps" }).click();
  await expect(app("Umami")).toBeVisible();
});

test("each connection says which account it is", async ({ page }) => {
  const base = await wsOf(page);
  await page.goto(`${base}/apps?connected=my-coolify`);
  await expect(page.getByRole("status").first()).toHaveText(/Connected Ann's team on coolify\.invalid as my-coolify\./);
  const card = page.locator(".zq-di-card", { hasText: "Coolify" });
  await expect(card).toContainText("Ann's team on coolify.invalid");
  await shot(page, "accounts-list");
  // Every account of an app before it is opened, one to a line, and a button
  // for the rest where there are many.
  await expect(card.locator(".zq-di-acct")).toHaveText(["Ann's team on coolify.invalid", "Shop team on coolify.invalid"]);
  const many = page.locator(".zq-di-card", { hasText: "Monid" });
  await expect(many.locator(".zq-di-acct")).toHaveCount(5);
  await many.getByRole("button", { name: "4 more" }).click();
  await expect(many.locator(".zq-di-acct")).toHaveCount(9);
  await expect(page).toHaveURL(/connected=my-coolify/);
  await noSidewaysScroll(page);
  await card.click();
  await page.locator(".zq-di-card", { hasText: "my-coolify" }).click();
  await page.waitForURL(/\/apps\/[0-9a-f-]{36}/);
  await expect(page.locator(".zq-di-card")).toContainText("Ann's team on coolify.invalid");
  await shot(page, "accounts-page");
});

test("the connected apps are searched and filtered the same way", async ({ page }) => {
  await page.goto(`${await wsOf(page)}/apps`);
  const card = (name: string) => page.locator(".zq-di-card", { hasText: name });
  await expect(page.locator(".zq-di-card")).toHaveCount(3);
  await page.getByRole("button", { name: "Filter" }).click();
  // Only tags of the connected apps.
  await expect(page.getByRole("button", { name: "Analytics" })).toHaveCount(0);
  await page.getByRole("button", { name: "Social" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".zq-di-card")).toHaveCount(1);
  await expect(card("Monid")).toBeVisible();
  await shot(page, "apps-social");
  await page.getByRole("button", { name: "Remove Social" }).click();
  await page.getByRole("searchbox", { name: "Search apps" }).fill("my-coolify");
  await expect(page.locator(".zq-di-card")).toHaveCount(1);
  await expect(card("Coolify")).toBeVisible();
  await noSidewaysScroll(page);
});

test("a disconnected app leaves the list, and its history stays with both dates", async ({ page }) => {
  const ws = await wsOf(page);
  await page.goto(`${ws}/apps?app=dokploy`);
  await page.locator(".zq-di-card:not(.is-static)").first().click();
  await page.waitForURL(/\/apps\/[0-9a-f-]{36}/);
  const its = new URL(page.url()).pathname;
  await page.goto(`${its}?tab=manage`);
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await page.getByPlaceholder("Type my-dokploy to confirm").fill("my-dokploy");
  await page.getByRole("button", { name: "Disconnect my-dokploy" }).click();
  await page.waitForURL(/disconnected=my-dokploy/);

  // Off the list, and nothing left of its warning.
  await expect(page.locator(".zq-di-card")).toHaveCount(2);
  await expect(page.locator(".zq-di-card", { hasText: "Dokploy" })).toHaveCount(0);
  await expect(page.locator(".zq-di-badge")).toHaveCount(0);
  await shot(page, "apps-after");
  await page.goto(`/${ws.split("/")[1]}`);
  await expect(page.getByRole("main")).not.toContainText("Dokploy isn");

  // Activity still has what it was used for, and when it came and went.
  await page.goto(`${ws}/activity`);
  const cards = page.locator(".zq-rc");
  await expect(cards.filter({ hasText: "Redeploy My App" })).toHaveCount(1);
  await expect(cards.filter({ hasText: /Connected Dokploy on .*2 Nov 2026/ })).toHaveCount(1);
  await expect(cards.filter({ hasText: "Disconnected Dokploy on" })).toHaveCount(1);
  await shot(page, "activity");
  await noSidewaysScroll(page);

  await cards.filter({ hasText: "Disconnected Dokploy on" }).getByRole("link", { name: "my-dokploy" }).click();
  await expect(page).toHaveURL(new RegExp(its));
  await expect(page.getByRole("main")).toContainText("Connected on");
  await expect(page.getByRole("main")).toContainText("Disconnected on");
  await expect(cards.filter({ hasText: "Redeploy My App" })).toHaveCount(1);
  await shot(page, "disconnected-page");
  await noSidewaysScroll(page);
});
