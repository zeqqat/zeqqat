import { expect, test } from "@playwright/test";
import { openFirstWorkspace } from "./workspace";

// The test user's workspace has no app and no AI yet. Its overview asks for
// the AI, and nothing is held back. What comes after is tests/e2e/setup.spec.ts.

const PAGES = ["Loops", "MCP URLs", "Agents", "Apps", "Policies", "Activity", "Members", "Settings"];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openFirstWorkspace(page);
  await expect(page.getByRole("heading", { name: "Connect your AI" })).toBeVisible();
});

test("the Add page lists every app", async ({ page }) => {
  await page.goto(`${new URL(page.url()).pathname}/apps/add`);
  for (const app of ["Coolify", "Dokploy", "GitHub", "Openship", "Umami"]) await expect(page.getByRole("main").getByRole("link", { name: app })).toBeVisible();
});

test("every menu page opens with no app connected", async ({ page }) => {
  const menu = page.getByRole("navigation", { name: "Dashboard" });
  for (const label of PAGES) {
    await menu.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/${label.toLowerCase().replace(" ", "-")}$`));
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText(/something went wrong|application error/i);
    await expect(page.getByRole("main")).not.toBeEmpty();
    // No app is the default one. Settings lists the ways to self-host.
    if (label !== "Settings") await expect(page.getByRole("main")).not.toContainText("Dokploy");
  }
});

test("the integrations pages belong to any app, and their old address still opens", async ({ page }) => {
  const ws = new URL(page.url()).pathname;
  await page.goto(`${ws}/dokploy-integrations`);
  await expect(page).toHaveURL(`${ws}/integrations`);
  await expect(page.getByRole("main")).toContainText("No app is connected in");
  const account = `/${ws.split("/")[1]}`;
  await page.goto(`${account}/dokploy-integrations`);
  await expect(page).toHaveURL(`${account}/integrations`);
  await expect(page.getByRole("main")).not.toContainText("Dokploy");
});

test("running your own Zeqqat isn't tied to one platform", async ({ page }) => {
  const account = `/${new URL(page.url()).pathname.split("/")[1]}`;
  await page.goto(`${account}/self-host`);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Run your own Zeqqat" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Coolify" })).toHaveAttribute("href", "/i/docs/self-host-coolify");
  await expect(main.getByRole("link", { name: "Your own server" })).toHaveAttribute("href", "/i/docs/self-host#docker");
  if (process.env.SHOTS) await page.screenshot({ path: "test-results/shots/5-self-host.png" });
  await main.getByRole("link", { name: "Dokploy" }).click();
  await expect(page).toHaveURL(`${account}/apps/add?app=dokploy`);
});
