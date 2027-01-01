import { expect, test } from "@playwright/test";
import { openFirstWorkspace } from "./workspace";

// The top bar's path: a name opens its page, only the arrow beside it opens
// the list. Then the two ways into settings that came with it: the gear on a
// workspace's card, and Members as a tab in Settings.

for (const [device, width, height] of [["computer", 1280, 800], ["phone", 390, 800]] as const) {
  test.describe(`on a ${device}`, () => {
    test.use({ viewport: { width, height }, hasTouch: device === "phone" });

    test("a name opens its page and only the arrow opens the list", async ({ page }) => {
      const ws = await openFirstWorkspace(page);
      const account = `/${ws.split("/")[1]}`;
      const path = page.getByRole("navigation", { name: "You are here" });
      const list = page.getByRole("menu");

      await page.goto(`${ws}/apps`);
      await path.getByRole("button", { name: "Switch workspace" }).click();
      await expect(list).toContainText("Workspaces in");
      await expect(page).toHaveURL(`${ws}/apps`);
      await page.keyboard.press("Escape");
      await expect(list).toHaveCount(0);
      await expect(path.getByRole("button", { name: "Switch workspace" })).toBeFocused();
      await path.getByRole("link", { name: ws.split("/")[2], exact: true }).click();
      await expect(page).toHaveURL(ws);
      await expect(list).toHaveCount(0);

      await path.getByRole("button", { name: "Switch account" }).click();
      await expect(list).toContainText("New organization");
      await expect(page).toHaveURL(ws);
      await page.keyboard.press("Escape");
      await path.getByRole("link", { name: `@${account.slice(1)}` }).click();
      await expect(page).toHaveURL(account);
      await expect(list).toHaveCount(0);

      // Room for a finger, and nothing cut off by the bar.
      const arrow = (await path.getByRole("button", { name: "Switch account" }).boundingBox())!;
      const bar = (await path.boundingBox())!;
      expect(arrow.height).toBeGreaterThanOrEqual(device === "phone" ? 40 : 20);
      expect(arrow.width).toBeGreaterThanOrEqual(device === "phone" ? 36 : 24);
      expect(bar.y).toBeLessThanOrEqual(arrow.y);
      expect(bar.y + bar.height).toBeGreaterThanOrEqual(arrow.y + arrow.height);
    });

    test("the gear on a workspace's card opens its settings", async ({ page }) => {
      const ws = await openFirstWorkspace(page);
      await page.goto(`/${ws.split("/")[1]}/workspaces`);
      await page.getByRole("link", { name: /^Settings of / }).first().click();
      await expect(page).toHaveURL(new RegExp("/settings$"));
      await expect(page.getByRole("main")).toContainText("Workspace name");
    });

    test("Members is a tab in Settings, for the account and the workspace", async ({ page }) => {
      const ws = await openFirstWorkspace(page);
      for (const base of [`/${ws.split("/")[1]}`, ws]) {
        await page.goto(`${base}/settings`);
        const tabs = page.getByRole("navigation", { name: "Settings" });
        await expect(tabs).not.toContainText("Self-host");
        await tabs.getByRole("link", { name: "Members" }).click();
        await expect(page).toHaveURL(`${base}/members`);
        await expect(tabs.getByRole("link", { name: "Members" })).toHaveAttribute("aria-current", "page");
        const path = page.getByRole("navigation", { name: "You are here" });
        await expect(path).toContainText("Settings/Members");
        await page.locator("a.zq-mb-row").first().click();
        await expect(page).toHaveURL(new RegExp(`${base}/members/[^/]+$`));
        await path.getByRole("link", { name: "Members" }).click();
        await expect(page).toHaveURL(`${base}/members`);
        await tabs.getByRole("link", { name: "General" }).click();
        await expect(page).toHaveURL(`${base}/settings?tab=general`);
        await page.goto(`${base}/settings?tab=members`);
        await expect(page).toHaveURL(`${base}/members`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }
    });
  });
}
