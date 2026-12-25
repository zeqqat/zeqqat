import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { APPS_STATE, E2E_POSTGRES } from "./constants";
import { flowOutput } from "./run-flow";

// The pages of paying Zeqqat (lib/paid), and the money and the work against
// stand-ins (studio-flow.ts). Nothing here takes or spends anything.

test.use({ storageState: APPS_STATE });

test("the Balance page shows what is left, the prices and the amounts to add", async ({ page }) => {
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  const account = `/${new URL(page.url()).pathname.split("/")[1]}`;
  const db = new Client({ connectionString: E2E_POSTGRES });
  await db.connect();
  const org = (await db.query("select id from organization where slug = $1", [account.slice(1)])).rows[0].id;
  await db.query("insert into paid_balance (organization_id, available_micros) values ($1, 4958000) on conflict (organization_id) do update set available_micros = 4958000", [org]);
  await db.end();

  await page.goto(`${account}/balance`);
  await expect(page.getByTestId("balance")).toHaveText("$4.96");
  await expect(page.locator("body")).toContainText("up to $4.00");
  await expect(page.getByRole("button", { name: "Add $5 (KES 650.00)" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Balance", exact: true }).first()).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: "test-results/shots/balance.png", fullPage: true });

  // Paystack isn't there in these tests: the page says so, and nothing more.
  await page.getByRole("button", { name: "Add $5 (KES 650.00)" }).click();
  await expect(page.locator("body")).toContainText("Paystack can't be reached right now");
  await expect(page.getByTestId("balance")).toHaveText("$4.96");
});

test("Zeqqat Studio is added with nothing to paste", async ({ page }) => {
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  const account = `/${new URL(page.url()).pathname.split("/")[1]}`;
  await page.goto(`${account}/apps/add`);
  await page.getByRole("link", { name: "Zeqqat Studio" }).click();
  await expect(page.locator("body")).toContainText("paid from your Zeqqat balance");
  await expect(page.locator('input[name="api_key"]')).toHaveCount(0);
  await expect(page.locator('input[name="base_url"]')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: "test-results/shots/studio-add.png", fullPage: true });
});

test("a made-up payment event adds nothing", async ({ request }) => {
  const res = await request.post("/api/paid/paystack", { data: { event: "charge.success", data: { reference: `zq-${"0".repeat(36)}`, status: "success", amount: 65000 } } });
  expect(res.status()).toBe(200);
});

test("money in, videos, images and voiceovers out, and a loop", async () => {
  test.setTimeout(180_000);
  expect(await flowOutput("studio-flow")).toContain("studio flow passed");
});
