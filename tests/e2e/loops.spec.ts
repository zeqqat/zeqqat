import { expect, test, type Page } from "@playwright/test";
import { FRESH_STATE } from "./constants";

// The loop pages: the list, one loop's page with its tabs and menu, the
// form, and the public page a stranger sees. The seeded loop is made in
// tests/e2e/server.ts. How a loop runs is tests/e2e/loops-flow.ts.

test.describe.configure({ mode: "serial" });
test.use({ permissions: ["clipboard-read", "clipboard-write"] });

async function account(page: Page): Promise<string> {
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  return "/" + new URL(page.url()).pathname.split("/")[1];
}

async function shot(page: Page, name: string) {
  if (process.env.LOOP_SHOTS) await page.waitForTimeout(400);
  if (process.env.LOOP_SHOTS) await page.screenshot({ path: `test-results/shots/${name}.jpg`, type: "jpeg", quality: 60, fullPage: true });
}

// Nothing may stick out sideways, on a phone least of all.
async function fits(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
}

let base = "";
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  base = await account(page);
});

test("the menu has Loops, and the list shows the loop's card", async ({ page }) => {
  await page.goto(base);
  await page.getByRole("link", { name: "Loops", exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`${base}/loops$`));
  const card = page.locator(".zq-lp-card");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Growth loop");
  await expect(card).toContainText("3 laps");
  await expect(card).toContainText("4 steps");
  await expect(card.getByRole("button", { name: /KPI/ })).toContainText("1,064");
  await card.getByRole("button", { name: /KPI/ }).click();
  await expect(card.getByRole("button", { name: /KPI/ })).toContainText("down 4% since last lap");
  await expect(card.getByRole("button", { name: /^Apps:/ })).toContainText("+1 more");
  await shot(page, "list");
  await card.getByRole("button", { name: /^Apps:/ }).click();
  await expect(card.getByRole("button", { name: /^Apps:/ })).toContainText("Search Console");
  // The three dots end where the play icon does.
  const play = (await card.getByRole("button", { name: "Run this loop" }).locator("svg").boundingBox())!;
  const dots = (await card.getByRole("button", { name: "Loop options" }).locator("svg").boundingBox())!;
  expect(Math.abs(play.x + play.width - (dots.x + dots.width / 2 + 1.5))).toBeLessThan(6);
  await fits(page);
});

test("play copies the short prompt and shows it", async ({ page }) => {
  await page.goto(`${base}/loops/weekly_seo_loop`);
  await page.getByRole("button", { name: "Run this loop" }).click();
  const box = page.getByRole("dialog", { name: "Use this loop" });
  await expect(box).toContainText("Prompt copied");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toBe(`Run the Zeqqat loop "Weekly SEO loop": http://localhost:3100/loops${base}/weekly_seo_loop`);
  await expect(box).toContainText(text);
  await shot(page, "run");
  await box.getByRole("button", { name: "Done" }).click();
  await expect(box).toBeHidden();
});

test("a loop's page: the circle, laps, lessons and versions", async ({ page }) => {
  await page.goto(`${base}/loops/weekly_seo_loop`);
  await expect(page.locator(".zq-lp-ring .zq-lp-node")).toHaveCount(6);
  await expect(page.locator(".zq-lp-ring")).toBeVisible();
  await expect(page.locator(".zq-lp-ring")).toContainText("Lap 3");
  await expect(page.locator(".zq-lp-col")).toContainText("https://demo.example");
  await fits(page);
  await shot(page, "loop");
  const tabs = page.getByRole("navigation", { name: "Loop" }).getByRole("link");
  const widths = await tabs.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  expect(new Set(widths).size).toBe(1);

  const tops = await tabs.evaluateAll((els) => els.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getBoundingClientRect().top); }));
  expect(new Set(tops).size).toBe(1);

  await tabs.filter({ hasText: "Laps" }).click();
  await expect(page.locator(".zq-lp-box")).toHaveCount(3);
  await expect(page.locator(".zq-lp-box").first()).toContainText("isn't allowed to deploy");
  await expect(page.locator(".zq-lp-box").first()).toContainText("Stopped");
  // What a lap saved, where, and what came back; never a secret.
  const changed = page.locator(".zq-lp-changed");
  await expect(changed).toHaveCount(1);
  await expect(changed).toContainText("save_report in Demo Reports, demo");
  await expect(changed).toContainText("title: Top pages this week");
  await changed.getByText("What was sent and what came back").click();
  await expect(changed).toContainText("report_1");
  await expect(changed).not.toContainText("hunter2");
  await fits(page);
  await shot(page, "laps");
  await changed.getByRole("link", { name: "Open in Activity" }).click();
  await expect(page).toHaveURL(/\/production\/activity\/call\//);
  await expect(page.locator(".zq-act-page")).toContainText("save_report");
  await page.goBack();


  await tabs.filter({ hasText: "Lessons" }).click();
  const lesson = page.locator(".zq-lp-lesson");
  const before = (await lesson.boundingBox())!.height;
  await lesson.click();
  await expect(lesson).toHaveAttribute("aria-expanded", "true");
  expect((await lesson.boundingBox())!.height).toBeGreaterThan(before);
  await shot(page, "lessons");

  await tabs.filter({ hasText: "Versions" }).click();
  await expect(page.locator(".zq-lp-box").first()).toContainText("Claude");
  await expect(page.locator(".zq-lp-box").first()).toContainText("after lap 2");
  await expect(page.locator(".zq-lp-box").last()).toContainText("E2E User");
  await shot(page, "versions");
});

test("on a phone the circle is a column and nothing sticks out", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  for (const [path, name] of [["", "phone-loop"], ["?tab=laps", "phone-laps"]] as const) {
    await page.goto(`${base}/loops/weekly_seo_loop${path}`);
    await fits(page);
    await shot(page, name);
  }
  await page.goto(`${base}/loops/weekly_seo_loop`);
  await expect(page.locator(".zq-lp-ring")).toBeHidden();
  await expect(page.locator(".zq-lp-stack .zq-lp-node")).toHaveCount(6);
  await page.goto(`${base}/loops`);
  await fits(page);
  await shot(page, "phone-list");
});

test("a dark theme reads too", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`${base}/loops/weekly_seo_loop`);
  await expect(page.locator(".zq-lp-card")).toBeVisible();
  await shot(page, "dark-loop");
});

test("pause and resume from the menu", async ({ page }) => {
  await page.goto(`${base}/loops/weekly_seo_loop`);
  await page.getByRole("button", { name: "Loop options" }).click();
  await shot(page, "menu");
  await page.getByRole("menuitem", { name: "Pause loop" }).click();
  await expect(page.locator(".zq-lp-card")).toContainText("Paused");
  await page.getByRole("button", { name: "Loop options" }).click();
  await page.getByRole("menuitem", { name: "Resume loop" }).click();
  await expect(page.locator(".zq-lp-needs")).toHaveCount(0);
});

test("editing saves a new version; a mistake is named and nothing is lost", async ({ page }) => {
  await page.goto(`${base}/loops/weekly_seo_loop/edit`);
  await shot(page, "edit");
  await page.getByLabel("What changed").fill("New name.");
  await page.getByLabel("Name", { exact: true }).fill("Weekly search loop");
  await page.getByLabel("The number it moves").fill("");
  await page.getByRole("button", { name: "Save as a new version" }).click();
  await expect(page.locator(".zq-form-err")).toContainText("kpi.name");
  await page.getByLabel("The number it moves").fill("Clicks from Google, last 28 days");
  await page.getByLabel("Name", { exact: true }).fill("Weekly search loop");
  await page.getByLabel("What changed").fill("New name.");
  await page.getByRole("button", { name: "Save as a new version" }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/loops/weekly_seo_loop$`));
  await expect(page.getByRole("heading", { level: 1, name: "Weekly search loop" })).toBeVisible();
  await expect(page.locator(".zq-lp-card")).toContainText("v3");
  // The parts the form doesn't touch are still there.
  await expect(page.locator(".zq-lp-col")).toContainText("search_console.searchanalytics.query");
});

test("a new loop by hand, then deleted", async ({ page }) => {
  await page.goto(`${base}/loops/new`);
  await expect(page.locator(".zq-lp-col")).toContainText("Make a Zeqqat loop with me");
  await shot(page, "new");
  await page.getByText("Write it yourself").click();
  await page.getByLabel("Name", { exact: true }).fill("Inbox zero");
  await page.getByLabel("Title").fill("Answer mail");
  await page.getByLabel("What the AI is told").fill("Answer what needs an answer.");
  await page.getByLabel("The number it moves").fill("Unread mail");
  await page.getByRole("button", { name: "Save loop" }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/loops/inbox_zero$`));
  await expect(page.locator(".zq-lp-kpi")).toContainText("Unread mail");
  await page.getByRole("button", { name: "Loop options" }).click();
  await page.getByRole("menuitem", { name: "Delete loop" }).click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/loops$`));
  await expect(page.locator(".zq-lp-card")).toHaveCount(1);
});

test("a private loop is nobody else's to see; a public one can be copied", async ({ page, browser }) => {
  const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const other = await stranger.newPage();
  const link = `/loops${base}/weekly_seo_loop`;
  expect((await other.goto(link))!.status()).toBe(404);
  await page.goto(link);
  await expect(page).toHaveURL(new RegExp(`${base}/loops/weekly_seo_loop$`));

  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Share this loop" })).toContainText("your laps, lessons, KPI numbers, values");
  await shot(page, "share");
  await page.getByRole("button", { name: "Make public" }).click();
  await expect(page.getByRole("dialog", { name: "Share this loop" })).toContainText(link);

  expect((await other.goto(link))!.status()).toBe(200);
  const seen = (await other.content()).replace(/<script[\s\S]*?<\/script>/g, "") + (await other.content());
  for (const secret of ["demo.example", "Titles with a price", "adding prices", "1,064", "1,107", "Top pages this week", "save_report", "isn't allowed to deploy", "3 laps"]) expect(seen, secret).not.toContain(secret);
  await expect(other.locator("main")).toContainText("Pick up to 5 pages");
  await expect(other.getByRole("link", { name: "Sign in to copy this loop" })).toBeVisible();
  await shot(other, "public");
  await other.setViewportSize({ width: 380, height: 800 });
  await fits(other);
  await shot(other, "phone-public");
  await other.goto("/loops");
  await expect(other.locator(".zq-lp-card", { hasText: "Weekly search loop" })).toHaveCount(1);
  await stranger.close();

  const fresh = await browser.newContext({ storageState: FRESH_STATE });
  const them = await fresh.newPage();
  await them.goto(link);
  await them.getByRole("button", { name: "Copy this loop" }).click();
  await them.waitForURL((u) => !u.pathname.startsWith("/loops"));
  await them.goto(link);
  await expect(them.getByRole("link", { name: "Open your copy" })).toBeVisible();
  await fresh.close();

  // Private again, so other tests start from the same place.
  await page.goto(`${base}/loops/weekly_seo_loop`);
  await page.getByRole("button", { name: "Loop options" }).click();
  await page.getByRole("menuitem", { name: "Make private" }).click();
  await expect(page.locator(".zq-lp-card")).toContainText("Private");
});

