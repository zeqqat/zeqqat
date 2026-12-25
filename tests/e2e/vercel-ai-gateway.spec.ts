import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { APPS_STATE, E2E_POSTGRES } from "./constants";
import { flowOutput } from "./run-flow";

// Connecting Vercel AI Gateway in the browser, opening a file it made, and
// the calls themselves against a stand-in (vercel-ai-gateway-flow.ts).
// Nothing here reaches Vercel or spends anything.

test.use({ storageState: APPS_STATE });

test("Vercel AI Gateway asks for a key, and says to put a budget on it", async ({ page }) => {
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  const account = `/${new URL(page.url()).pathname.split("/")[1]}`;
  await page.goto(`${account}/apps/add`);
  await page.getByRole("link", { name: "Vercel AI Gateway" }).click();
  await expect(page.locator("body")).toContainText("Turn on the budget there");
  await expect(page.locator('input[name="base_url"]')).toHaveCount(0);
  await expect(page.getByPlaceholder("vck_...")).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: "test-results/shots/vercel-ai-gateway.png", fullPage: true });
});

test("a made file opens from its link with no sign-in, whole or in parts, until it runs out", async ({ playwright, baseURL }) => {
  const db = new Client({ connectionString: E2E_POSTGRES });
  await db.connect();
  const token = randomBytes(32).toString("base64url");
  const bytes = Buffer.concat([Buffer.from("ID3"), randomBytes(5_000)]);
  const hash = createHash("sha256").update(token).digest("hex");
  // Anyone's: the link alone opens a file (tests/e2e/busy.ts made these).
  const { rows: [any] } = await db.query("select w.id as ws, i.id as inst from workspace w, instance i limit 1");
  await db.query("insert into made_file (token_hash, workspace_id, instance_id, media_type, size, bytes, expires_at) values ($1,$2,$3,'audio/mpeg',$4,$5, now() + interval '1 hour')", [hash, any.ws, any.inst, bytes.length, bytes]);

  const anyone = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const whole = await anyone.get(`/files/${token}.mp3`);
  expect(whole.status()).toBe(200);
  expect(whole.headers()["content-type"]).toBe("audio/mpeg");
  expect(whole.headers()["content-security-policy"]).toContain("default-src");
  expect(whole.headers()["x-robots-tag"]).toBe("noindex");
  expect(Buffer.compare(await whole.body(), bytes)).toBe(0);
  const part = await anyone.get(`/files/${token}.mp3`, { headers: { range: "bytes=100-199" } });
  expect(part.status()).toBe(206);
  expect(part.headers()["content-range"]).toBe(`bytes 100-199/${bytes.length}`);
  expect(Buffer.compare(await part.body(), bytes.subarray(100, 200))).toBe(0);
  expect((await anyone.get(`/files/${token}.mp3`, { headers: { range: "bytes=99999-" } })).status()).toBe(416);

  await db.query("update made_file set expires_at = now() - interval '1 second' where token_hash = $1", [hash]);
  expect((await anyone.get(`/files/${token}.mp3`)).status()).toBe(404);
  expect((await anyone.get(`/files/${randomBytes(32).toString("base64url")}.png`)).status()).toBe(404);
  await db.query("delete from made_file where token_hash = $1", [hash]);
  await db.end();
});

test("video, voice and image calls, and a loop that makes a video", async () => {
  test.setTimeout(180_000);
  expect(await flowOutput("vercel-ai-gateway-flow")).toContain("vercel-ai-gateway flow passed");
});
