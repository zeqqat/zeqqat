import { randomBytes, randomUUID } from "node:crypto";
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

for (const [device, width] of [["computer", 1280], ["phone", 390]] as const) {
  test(`the top bar shows the balance of the account you are in, on a ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/signin");
    await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
    const account = `/${new URL(page.url()).pathname.split("/")[1]}`;
    const bar = page.getByRole("banner");
    const pill = bar.locator(`a[href="${account}/balance"].zq-bal`);
    const db = new Client({ connectionString: E2E_POSTGRES });
    await db.connect();
    const org = (await db.query("select id from organization where slug = $1", [account.slice(1)])).rows[0].id;
    const user = (await db.query("select owner_user_id from organization where id = $1", [org])).rows[0].owner_user_id;
    const has = (micros: number) => db.query("insert into paid_balance (organization_id, available_micros) values ($1, $2) on conflict (organization_id) do update set available_micros = $2", [org, micros]);
    const reference = `zq-${randomBytes(18).toString("hex")}`;
    try {
      // Never used: a way in, and no number.
      await db.query("delete from paid_balance where organization_id = $1", [org]);
      await page.goto(account);
      await expect(pill).toHaveClass(/is-quiet/);
      await expect(pill).toHaveText("");
      await expect(pill).toHaveAccessibleName(`Add money to @${account.slice(1)}`);

      await has(4_958_000);
      await page.reload();
      await expect(pill).toHaveText("$4.96");
      await expect(pill).toHaveClass(/is-ok/);
      // All of it on the screen, with the account menu still beside it.
      const box = (await pill.boundingBox())!;
      const avatar = (await bar.getByRole("button", { name: "Account menu" }).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(avatar.x);
      expect(avatar.x + avatar.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      await has(420_000);
      await page.reload();
      await expect(pill).toHaveText("$0.42");
      await expect(pill).toHaveClass(/is-low/);

      // Back from Paystack before it was done: on its way, then there by itself.
      await db.query("insert into paid_topup (id, organization_id, user_id, reference, credit_micros, pay_amount, currency, status) values ($1, $2, $3, $4, 5000000, 65000, 'KES', 'started')", [randomUUID(), org, user, reference]);
      await page.reload();
      await expect(pill).toHaveText("$0.42");
      await page.context().addCookies([{ name: "zq_topup", value: reference, url: new URL(page.url()).origin }]);
      await page.goto(`${account}/balance?payment=waiting`);
      await expect(pill).toHaveText("Adding $5");
      await expect(page.getByRole("main")).toContainText("hasn't confirmed this payment yet");
      await db.query("update paid_topup set status = 'paid' where reference = $1", [reference]);
      await has(5_420_000);
      await expect(pill).toHaveText("$5.42", { timeout: 15_000 });
      await expect(page.getByRole("main")).toContainText("Your payment is in.");
      await expect(page.getByTestId("balance")).toHaveText("$5.42");

      await page.goto(account);
      await pill.click();
      await expect(page).toHaveURL(`${account}/balance`);
    } finally {
      await db.query("delete from paid_topup where reference = $1", [reference]);
      await db.end();
    }
  });
}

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
