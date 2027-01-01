import { expect, test, type Page } from "@playwright/test";
import { TWO_STATE } from "./constants";
import { flowOutput } from "./run-flow";

// Deleting a workspace: its activity stays for 90 days, in Activity of the
// account's other workspaces, and the delete screen says so.

test.use({ storageState: TWO_STATE });

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  for (const [w, h] of [[1280, 800], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/shots/${name}-${w}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
};

test("a deleted workspace's activity can still be seen", async ({ page }) => {
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  const account = `/${new URL(page.url()).pathname.split("/")[1]}`;
  await page.goto(`${account}/marketing/settings?tab=delete`);
  await expect(page.getByText("You can still see what it did in Activity for 90 days. After that, its activity is deleted for good.")).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByPlaceholder("Type marketing to confirm").fill("marketing");
  await shot(page, "delete-screen");
  await page.getByRole("button", { name: "Delete workspace" }).click();

  await page.waitForURL(/\/production\/settings\?deleted=/);
  await expect(page.getByRole("status").first()).toHaveText(/Workspace deleted\. You can still see what it did in Activity for 90 days\./);
  await shot(page, "deleted-message");
  expect((await page.goto(`${account}/marketing`))?.status()).toBe(404);

  // Everything together, with a card for the deletion.
  await page.goto(`${account}/production/activity`);
  const cards = page.locator(".zq-rc");
  await expect(cards.filter({ hasText: "Restart My App" })).toHaveCount(1);
  await expect(cards.filter({ hasText: "Count last week's visitors" })).toHaveCount(1);
  const gone = cards.filter({ hasText: /Deleted the workspace Marketing\. Its activity stays here until .*\d{4}/ });
  await expect(gone).toHaveCount(1);
  await shot(page, "activity-after");

  // Only what it did, from the card and from the filter.
  await gone.getByRole("link", { name: "See its activity" }).click();
  await expect(page).toHaveURL(/workspace=/);
  await expect(cards.filter({ hasText: "Count last week's visitors" })).toHaveCount(1);
  await expect(cards.filter({ hasText: "Restart My App" })).toHaveCount(0);
  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("button", { name: "Deleted workspaces" }).click();
  await expect(page.getByRole("button", { name: "Marketing" })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "activity-filter");
  await page.keyboard.press("Escape");

  // Its MCP URL is still named, and no longer a link.
  const was = cards.filter({ hasText: "Count last week's visitors" });
  await expect(was).toContainText("campaigns/mk01");
  await expect(was.getByRole("link", { name: "campaigns/mk01" })).toHaveCount(0);
  await was.getByRole("link", { name: /^Open:/ }).click();
  await expect(page.getByRole("main")).toContainText("Count last week's visitors");
});

test("after 90 days it is gone, and nothing else is", async () => {
  test.setTimeout(180_000);
  expect(await flowOutput("deleted-workspace-flow")).toContain("deleted-workspace flow passed");
});
