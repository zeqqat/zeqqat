import { expect, test, type Page } from "@playwright/test";
import { BUSY_STATE } from "./constants";

// Loops on every page that isn't a loop's own: the lists with search and
// filters, the public directory, both overviews, and laps in Activity. The
// account is made in tests/e2e/busy.ts.

test.use({ storageState: BUSY_STATE });

let base = "";
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  base = "/" + new URL(page.url()).pathname.split("/")[1];
});

async function fits(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
}

async function shot(page: Page, name: string) {
  if (!process.env.LOOP_SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/shots/${name}.jpg`, type: "jpeg", quality: 60, fullPage: true });
}

// The same page wide, on a phone and in the dark.
async function looks(page: Page, name: string) {
  await shot(page, name);
  await page.emulateMedia({ colorScheme: "dark" });
  await shot(page, `${name}-dark`);
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 380, height: 800 });
  await fits(page);
  await shot(page, `${name}-phone`);
  await page.setViewportSize({ width: 1280, height: 900 });
}

const card = (page: Page, name: string) => page.locator(".zq-lp-card", { hasText: name });

test("the account's loops say which workspace they belong to; a workspace lists its own", async ({ page }) => {
  await page.goto(`${base}/loops`);
  await expect(page.locator(".zq-lp-card")).toHaveCount(3);
  const mine = card(page, "Inbox under control");
  await expect(mine.locator(".zq-lp-tags")).toContainText("Growth");
  await expect(page.getByText("What is this?", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /^What is this/ }).click();
  await expect(page.locator(".zq-bubble")).toContainText("a lap");
  await shot(page, "org-loops-info");
  await page.keyboard.press("Escape");
  await looks(page, "org-loops");
  await mine.getByRole("link", { name: "Growth" }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/growth/loops$`));
  await expect(page.locator(".zq-lp-card")).toHaveCount(1);
  await expect(page.locator(".zq-lp-tag.is-ws")).toHaveCount(0);
});

test("search and filters, kept in the address", async ({ page }) => {
  await page.goto(`${base}/loops`);
  const search = page.getByRole("searchbox", { name: "Search loops" });
  await search.fill("rolls back");
  await expect(page.locator(".zq-lp-card")).toHaveCount(1);
  await expect(page.locator(".zq-lp-card")).toContainText("Error rate guard");
  await search.fill("nothing like this");
  await expect(page.getByText("No loop matches.")).toBeVisible();
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(page.locator(".zq-lp-card")).toHaveCount(3);

  await page.getByRole("button", { name: "Filter" }).click();
  const box = page.getByRole("dialog", { name: "Filter" });
  await box.getByRole("button", { name: "Support" }).click();
  await expect(page.locator(".zq-lp-card")).toHaveCount(1);
  await box.getByRole("button", { name: "Growth", exact: true }).click();
  await expect(page.locator(".zq-lp-card")).toHaveCount(2);
  await box.getByRole("button", { name: "Public" }).click();
  await expect(page.locator(".zq-lp-card")).toHaveCount(1);
  await shot(page, "org-loops-filter");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator(".zq-lp-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Remove Public" }).click();
  await expect(page.locator(".zq-lp-card")).toHaveCount(2);
});

test("the whole card opens the loop; its own buttons and links keep their clicks", async ({ page }) => {
  await page.goto(`${base}/loops`);
  const c = card(page, "Inbox under control");
  await c.getByRole("button", { name: /KPI/ }).click();
  await expect(c.getByRole("button", { name: /KPI/ })).toHaveAttribute("aria-expanded", "true");
  await c.getByRole("button", { name: /^Apps:/ }).click();
  await expect(page).toHaveURL(/\/loops$/);
  await c.locator(".zq-lp-desc").click({ force: true });
  await expect(page).toHaveURL(new RegExp(`${base}/loops/inbox_under_control$`));
  await page.goBack();
  await card(page, "Inbox under control").locator(".zq-lp-by a").click();
  await expect(page).toHaveURL(new RegExp(`${base}$`));
  await page.goBack();
  await card(page, "Inbox under control").locator(".zq-lp-avl").click();
  await expect(page).toHaveURL(new RegExp(`${base}$`));
});

test("tags never push By down: after the name, or to the right of By", async ({ page }) => {
  const at = async (name: string) => {
    const head = card(page, name).locator(".zq-lp-head");
    const box = async (s: string) => (await head.locator(s).boundingBox())!;
    return { name: await box(".zq-lp-name"), by: await box(".zq-lp-by"), tags: await box(".zq-lp-tags") };
  };
  await page.goto(`${base}/loops`);
  const wide = await at("Error rate guard");
  expect(wide.tags.y + wide.tags.height).toBeLessThanOrEqual(wide.by.y + 2);
  expect(wide.tags.x).toBeGreaterThan(wide.name.x + wide.name.width);
  await page.setViewportSize({ width: 380, height: 800 });
  await expect(card(page, "Close stale tickets").locator(".zq-lp-head")).toHaveAttribute("data-tags", "by");
  for (const n of ["Close stale tickets", "Inbox under control"]) {
    const p = await at(n);
    expect(p.by.y - (p.name.y + p.name.height)).toBeLessThan(6);
    expect(p.tags.x).toBeGreaterThan(p.by.x + p.by.width);
    expect(Math.abs(p.tags.y - p.by.y)).toBeLessThan(4);
  }
});

test("the public directory has a search bar", async ({ page, browser }) => {
  const stranger = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const other = await stranger.newPage();
  await other.goto("/loops");
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("Loops directory.");
  await other.getByRole("searchbox", { name: "Search loops" }).fill("newsletters");
  await expect(other.locator(".zq-lp-card")).toHaveCount(1);
  await expect(other.locator(".zq-lp-tag.is-ws")).toHaveCount(0);
  await looks(other, "directory");
  await other.locator(".zq-lp-desc").click({ force: true });
  await expect(other).toHaveURL(new RegExp(`/loops${base}/inbox_under_control$`));
  await stranger.close();
  await page.goto(`${base}/loops`);
  await page.getByRole("link", { name: "Loops directory" }).click();
  await expect(page).toHaveURL(/\/loops$/);
});

test("the account's overview: loops, laps, blocked and hidden calls, many workspaces", async ({ page }) => {
  await page.goto(base);
  const tiles = page.locator(".zq-kpis > *");
  await expect(tiles).toHaveCount(6);
  await expect(tiles.nth(0)).toContainText("1 blocked");
  await expect(tiles.nth(0)).toContainText("1 secret hidden");
  await expect(tiles.nth(2)).toContainText("Loops3");
  await expect(tiles.nth(2)).toContainText("3 laps");
  await expect(page.locator(".zq-kpis")).not.toContainText("Secrets hidden");
  const growth = page.locator(".zq-acc-card", { hasText: "Growth" });
  await expect(growth.locator(".r3")).toHaveText(/1 loop\s*2 laps/);
  // Counts and graph on one line, the apps under it, loops and laps last.
  const top = async (sel: string) => (await growth.locator(sel).boundingBox())!;
  const [counts, logos, last] = [await top(".r2"), await top(".zq-acc-apps"), await top(".r3")];
  expect(logos.y).toBeGreaterThanOrEqual(counts.y + counts.height);
  expect(last.y).toBeGreaterThanOrEqual(logos.y + logos.height);
  await expect(page.locator(".zq-acc-card")).toHaveCount(6);
  await expect(page.getByRole("link", { name: "All 8 workspaces" })).toBeVisible();
  const uses = page.locator(".zq-ov-use");
  await expect(uses.locator("li", { hasText: "Demo Mail" })).toContainText("All 8 workspaces");
  await expect(uses.locator("li", { hasText: "Demo Tickets" })).toContainText("Support");
  await looks(page, "org-overview");
  await uses.scrollIntoViewIfNeeded();
  await page.locator(".zq-ov-cols").scrollIntoViewIfNeeded();
  await uses.evaluate((e) => e.scrollIntoView({ block: "start" }));
  await looks(page, "org-overview-below");
  const lap = page.locator(".zq-rc.is-lap").first();
  await expect(lap).toContainText("Inbox under control");
  await expect(lap).toContainText("Lap 2");
  await expect(lap).toContainText("ChatGPT");
  expect((await lap.locator(".zq-lp-lapsum").boundingBox())!.height).toBeLessThan(64);
  await lap.locator(".zq-lp-lapsum").click({ force: true });
  await expect(page).toHaveURL(new RegExp(`${base}/loops/inbox_under_control\\?tab=laps#lap-2$`));
});

test("a workspace's overview and Activity show laps beside the requests", async ({ page }) => {
  await page.goto(`${base}/growth`);
  const tiles = page.locator(".zq-kpis > *");
  await expect(tiles).toHaveCount(6);
  await expect(tiles.nth(2)).toContainText("Loops1");
  await expect(tiles.nth(2)).toContainText("2 laps today");
  await expect(page.locator(".zq-rc.is-lap")).toHaveCount(3);
  await looks(page, "ws-overview");
  await page.goto(`${base}/growth/activity`);
  // Five requests, three laps, and the two apps with the day each was connected.
  const connected = page.locator(".zq-rc", { hasText: "Connected Demo" });
  await expect(connected).toHaveCount(2);
  await expect(page.locator(".zq-rc")).toHaveCount(10);
  await looks(page, "activity");
  await page.goto(`${base}/growth/activity?type=laps`);
  await expect(page.locator(".zq-rc")).toHaveCount(3);
  await page.goto(`${base}/growth/activity?type=calls`);
  await expect(page.locator(".zq-rc.is-lap")).toHaveCount(0);
  // What a tile opens is exactly what it counted.
  await page.goto(`${base}/growth/activity?when=today&show=blocked`);
  await expect(page.locator(".zq-rc")).toHaveCount(1);
});

test("a workspace moved into an organization takes its loops along", async ({ page }) => {
  await page.goto("/busy_team/loops");
  await expect(page.locator(".zq-lp-card")).toHaveCount(2);
  await page.goto("/busy_team/loops/moving_loop_2");
  await expect(page.locator(".zq-lp-tag.is-ws")).toContainText("Moving");
});

test("a loop can move to another workspace", async ({ page }) => {
  await page.goto(`${base}/loops/error_rate_guard/edit`);
  await expect(page.getByLabel("Workspace")).toContainText("Platform");
  await page.getByLabel("Workspace").selectOption({ label: "Design" });
  await page.getByLabel("What changed").fill("Moved.");
  await page.getByRole("button", { name: "Save as a new version" }).click();
  await expect(page.locator(".zq-lp-tag.is-ws")).toContainText("Design");
  await page.goto(`${base}/design/loops`);
  await expect(page.locator(".zq-lp-card")).toHaveCount(1);
});
