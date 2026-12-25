import { expect, test } from "@playwright/test";
import { APPS_STATE } from "./constants";
import { flowOutput } from "./run-flow";

// Connecting OpenRouter in the browser, up to the door of openrouter.ai, and
// the calls themselves against a stand-in (openrouter-flow.ts). Nothing here
// signs in to OpenRouter or spends anything.

test.use({ storageState: APPS_STATE });

test("OpenRouter is connected by signing in, or with a key", async ({ page }) => {
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  const account = `/${new URL(page.url()).pathname.split("/")[1]}`;

  await page.goto(`${account}/apps/add`);
  await page.getByRole("link", { name: "OpenRouter" }).click();
  await expect(page.locator("body")).toContainText("paid with your credits");
  await expect(page.getByRole("button", { name: "Save with key" })).toBeVisible();
  await expect(page.locator('input[name="base_url"]')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: "test-results/shots/openrouter.png", fullPage: true });

  // OpenRouter itself is never opened: its page is stood in for.
  let asked: URL | null = null;
  await page.route("https://openrouter.ai/**", (route) => {
    asked = new URL(route.request().url());
    return route.fulfill({ contentType: "text/html", body: "<h1>OpenRouter</h1>" });
  });
  await page.locator("#alias").fill("studio");
  await page.getByRole("button", { name: "Sign in with OpenRouter" }).click();
  await page.waitForURL(/openrouter\.ai\/auth/);
  const q = asked!.searchParams;
  expect(q.get("callback_url")).toBe(`${new URL(test.info().project.use.baseURL!).origin}/api/app-oauth/callback`);
  expect(q.get("code_challenge_method")).toBe("S256");
  expect(q.get("state")).toBeTruthy();

  // Saying no there comes back without the state, and saves nothing.
  await page.goto("/api/app-oauth/callback?error=access_denied");
  await expect(page.getByRole("alert").filter({ hasText: "cancelled, so nothing was saved" })).toBeVisible();
  await page.goto(`${account}/apps`);
  await expect(page.locator("body")).not.toContainText("studio");
});

test("video, voice and image calls, and a loop that makes a picture", async () => {
  test.setTimeout(180_000);
  expect(await flowOutput("openrouter-flow")).toContain("openrouter flow passed");
});
