import { createServer, type Server } from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { connectAi } from "./connect-ai";
import { E2E_BASE_URL, FRESH_STATE, HALF_STATE, NEW_STATES } from "./constants";

// Someone who hasn't done Setup sees only Setup (app/[org]/(account)/setup):
// every other page shows in the menu but opens "Finish setup first", and a
// page opened by its address comes back to Setup.

test.describe("not set up yet", () => {
test.use({ storageState: FRESH_STATE });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("signing in lands on Setup", async ({ page }) => {
  await page.goto("/signin");
  await expect(page).toHaveURL(/\/[a-z0-9_]+\/setup$/);
  // One step: their AI. Nobody is asked for an app, or where Zeqqat runs.
  await expect(page.getByRole("heading", { name: "Connect your AI" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Dokploy");
});

test("every other menu page opens the finish-setup modal", async ({ page }) => {
  await page.goto("/signin");
  await expect(page).toHaveURL(/\/setup$/);
  const menu = page.getByRole("complementary", { name: "Menu" });
  for (const label of ["Overview", "Workspaces", "Apps", "Policies", "Members", "Settings"]) {
    await menu.getByRole("link", { name: label, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Finish setup first" });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/\/setup$/);
    await page.getByRole("button", { name: "Continue setup" }).click();
    await expect(dialog).toBeHidden();
  }
});

test("a page opened by its address comes back to Setup and says why", async ({ page }) => {
  await page.goto("/signin");
  await expect(page).toHaveURL(/\/setup$/);
  const account = new URL(page.url()).pathname.replace(/\/setup$/, "");
  await page.goto(`${account}/members`);
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page.getByRole("dialog", { name: "Finish setup first" })).toBeVisible();
});
});

// A stand-in for someone's Coolify: only the page Zeqqat checks a token on.
const COOLIFY_PORT = 4575;
let coolify: Server;
test.beforeAll(async () => {
  coolify = createServer((req, res) => {
    const ok = req.url !== "/api/v1/version" || req.headers.authorization === "Bearer good";
    res.writeHead(ok ? 200 : 401, { "content-type": "application/json" });
    res.end(JSON.stringify(ok ? "4.7.13" : { message: "Unauthenticated." }));
  });
  await new Promise<void>((done) => coolify.listen(COOLIFY_PORT, done));
});
test.afterAll(() => new Promise<void>((done) => coolify.close(() => done())));

async function shot(page: Page, name: string) {
  if (process.env.SHOTS) await page.screenshot({ path: `test-results/shots/${name}.png` });
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const [device, width, height] of [["computer", 1280, 860], ["phone", 390, 800]] as const) {
  test.describe(`a new person on a ${device}`, () => {
    test.use({ storageState: NEW_STATES[device], viewport: { width, height } });
    test("connects their AI, is in, then adds a Coolify", async ({ page }) => {
      await page.goto("/signin");
      await expect(page).toHaveURL(/\/setup$/);
      await expect(page.getByRole("heading", { name: "Connect your AI" })).toBeVisible();
      expect(await fits(page)).toBe(true);
      await shot(page, `1-ai-${device}`);

      // The page notices the AI by itself and opens the workspace, which
      // offers the next step.
      const ai = await connectAi(page, E2E_BASE_URL);
      await expect(page).toHaveURL(/\/default$/, { timeout: 15_000 });
      await expect(page.getByRole("heading", { name: "Connect your first app" })).toBeVisible();
      const workspace = new URL(page.url()).pathname;
      expect(await fits(page)).toBe(true);
      await shot(page, `2-in-${device}`);

      // Their AI, with nothing to reach yet, is told how to add an app.
      for (const [tool, args] of [["zeqqat_whoami", {}], ["zeqqat_search", { query: "deploy", reason: "Deploy my app" }], ["zeqqat_read", { name: "applications.list", instance: "production", reason: "Deploy my app" }]] as const) {
        const said = await ai.call(tool, args);
        expect(said).toContain("No app is connected to this MCP URL yet");
        expect(said).toContain(`${workspace}/apps/add`);
      }

      await page.getByRole("main").getByRole("link", { name: "Coolify" }).click();
      await expect(page.getByRole("heading", { name: "Connect Coolify" })).toBeVisible();
      await page.locator("#base_url").fill(`http://localhost:${COOLIFY_PORT}`);
      await page.locator("#api_key").fill("wrong");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
      await page.locator("#api_key").fill("good");
      expect(await fits(page)).toBe(true);
      await shot(page, `3-coolify-${device}`);
      await page.getByRole("button", { name: "Save" }).click();

      // The overview is an overview now, and the AI reaches the app without
      // reconnecting.
      await expect(page.getByText("Recent activity")).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${workspace}$`));
      await shot(page, `4-app-${device}`);
      const said = await ai.call("zeqqat_whoami", {});
      expect(said).toContain("@zeqqat/coolify");
      expect(said).not.toContain("No app is connected");
      // The tool list it fetched before there was an app still holds, so
      // nobody is told to reconnect it.
      await page.reload();
      await expect(page.getByText("Recent activity")).toBeVisible();
      await expect(page.locator("body")).not.toContainText("old Zeqqat tool list");
      expect(ai.kept).toEqual(expect.arrayContaining(["zeqqat_read", "zeqqat_create", "zeqqat_edit"]));
      expect(await ai.tools()).toEqual(ai.kept);
    });
  });
}

test.describe("someone who stopped before naming a workspace", () => {
  test.use({ storageState: HALF_STATE });
  test("goes on to connecting their AI, with their app in the workspace", async ({ page }) => {
    await page.goto("/signin");
    await expect(page.getByRole("heading", { name: "Connect your AI" })).toBeVisible();
    await connectAi(page, E2E_BASE_URL);
    await expect(page).toHaveURL(/\/default$/, { timeout: 15_000 });
    await page.goto(`${new URL(page.url()).pathname}/apps`);
    await expect(page.getByRole("main")).toContainText("Dokploy");

    // With a Dokploy connected, the self-host page can install onto it.
    await page.goto(`/${new URL(page.url()).pathname.split("/")[1]}/self-host`);
    await page.getByRole("main").getByRole("link", { name: "Dokploy" }).click();
    await expect(page.getByRole("heading", { name: "Install Zeqqat on your own Dokploy" })).toBeVisible();
    await page.getByRole("link", { name: "Run it somewhere else" }).click();
    await expect(page.getByRole("heading", { name: "Run your own Zeqqat" })).toBeVisible();
  });
});
