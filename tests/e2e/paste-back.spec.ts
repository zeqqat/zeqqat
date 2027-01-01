import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { Client } from "pg";
import { E2E_BASE_URL, E2E_POSTGRES } from "./constants";

// The last step of connecting an AI on someone's own computer. T3 Code listens
// on nothing and has the address pasted back (lib/paste-back.ts); everyone
// else's browser is sent to a listener, as before.

async function start(request: APIRequestContext, name: string, port: number) {
  const back = `http://127.0.0.1:${port}/callback`;
  const resource = `${E2E_BASE_URL}/mcp`;
  const res = await request.post(`${E2E_BASE_URL}/oauth/register`, {
    headers: { "x-forwarded-for": `10.77.0.${port % 250}` },
    data: { client_name: name, redirect_uris: [back], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" },
  });
  expect(res.ok()).toBe(true);
  const { client_id } = await res.json();
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id, redirect_uri: back, state, resource, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" });
  return {
    back,
    state,
    link: `${E2E_BASE_URL}/oauth/authorize?${q}`,
    exchange: (code: string, proof = verifier) => request.post(`${E2E_BASE_URL}/oauth/token`, { form: { grant_type: "authorization_code", client_id, redirect_uri: back, code, code_verifier: proof, resource } }),
    tools: async (token: string) =>
      (await request.post(resource, { headers: { authorization: `Bearer ${token}`, accept: "application/json, text/event-stream" }, data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} } })).text(),
  };
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const [device, width, height] of [["phone", 375, 720], ["computer", 1280, 800]] as const) {
  test(`T3 Code gets its address pasted back, on a ${device}`, async ({ page, request, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width, height });
    const t3 = await start(request, "T3 Code", 56683 + width);
    await page.goto(t3.link);
    await expect(page.getByRole("heading", { name: "Connect T3 Code to Zeqqat" })).toBeVisible();
    await page.getByRole("button", { name: "Allow" }).click();

    await expect(page.getByText("One step left: copy this address and paste it into T3 Code.")).toBeVisible();
    expect(page.url()).toBe(t3.link);
    expect(await fits(page)).toBe(true);
    await page.screenshot({ path: `test-results/paste-back-${device}.png` });
    await page.getByRole("button", { name: "Copy address" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();

    // What T3 Code checks in what was pasted, then does with it.
    const pasted = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    expect(`${pasted.origin}${pasted.pathname}`).toBe(t3.back);
    expect(pasted.searchParams.get("state")).toBe(t3.state);
    const code = pasted.searchParams.get("code")!;
    const token = await t3.exchange(code);
    expect(token.ok()).toBe(true);
    expect(await t3.tools((await token.json()).access_token)).toContain("zeqqat_whoami");
    expect((await t3.exchange(code)).status()).toBe(400);

    // Done finds the sign-in and opens the dashboard.
    await page.getByRole("button", { name: "Done" }).click();
    await page.waitForURL((u) => /^\/[a-z0-9_]+$/.test(u.pathname));
  });
}

const shownCode = async (page: Page) => new URL(await page.locator(".zq-consent-say code").innerText()).searchParams.get("code")!;

test("Done says when T3 Code isn't connected yet, and notices it while checking", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 42234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  const done = page.getByRole("button", { name: "Done" });
  await done.click();
  await expect(page.getByText("Checking if T3 Code is connected...")).toBeVisible();
  await expect(page.locator(".zq-consent-done .zq-consent-spin")).toBeVisible();
  await expect(done).toBeDisabled();
  await expect(page.getByText("T3 Code isn't connected yet. Paste the address there, then press Done again.")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".zq-consent-spin")).toHaveCount(0);

  // Pasted a moment after pressing Done again.
  const code = await shownCode(page);
  await done.click();
  expect((await t3.exchange(code)).ok()).toBe(true);
  await page.waitForURL((u) => /^\/[a-z0-9_]+$/.test(u.pathname));
});

test("Done never takes an earlier sign-in for this one", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 43234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect((await t3.exchange(await shownCode(page))).ok()).toBe(true);

  // The same T3 Code signs in again, and this time gets its proof wrong.
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect((await t3.exchange(await shownCode(page), randomBytes(32).toString("base64url"))).status()).toBe(400);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("T3 Code tried this address but didn't get in.")).toBeVisible({ timeout: 15_000 });
});

test("Done offers a new address once this one has expired", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 44234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  const old = await shownCode(page);
  const db = new Client({ connectionString: E2E_POSTGRES });
  await db.connect();
  await db.query("update oauth_authorization_code set expires_at = now() - interval '1 minute' where code_hash = $1", [createHash("sha256").update(old).digest("hex")]);
  await db.end();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("This address has expired.")).toBeVisible();
  await page.getByRole("button", { name: "Get a new address" }).click();
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  const code = await shownCode(page);
  expect(code).not.toBe(old);
  expect((await t3.exchange(code)).ok()).toBe(true);
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForURL((u) => /^\/[a-z0-9_]+$/.test(u.pathname));
});

test("a refreshed page still finds T3 Code connected", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 45234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  const first = await shownCode(page);
  // Refreshed before pasting, and allowed again: a second address, never used.
  await page.reload();
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect(await shownCode(page)).not.toBe(first);
  expect((await t3.exchange(first)).ok()).toBe(true);
  await page.getByRole("button", { name: "Done" }).click();
  await page.waitForURL((u) => /^\/[a-z0-9_]+$/.test(u.pathname), { timeout: 15_000 });
});

test("Cancel for T3 Code says so, and opens nothing", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 41234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Cancelled. T3 Code wasn't connected.")).toBeVisible();
  expect(page.url()).toBe(t3.link);
});

test("an app that listens still gets the browser sent to it", async ({ page, request }) => {
  const got: string[] = [];
  const server = createServer((req, res) => {
    if (req.url?.startsWith("/callback")) got.push(req.url);
    res.end("Back in the AI");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const app = await start(request, "Claude Code", (server.address() as AddressInfo).port);
    await page.goto(app.link);
    await expect(page.getByText("If the next page doesn't load")).toBeVisible();
    await page.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByText("Back in the AI")).toBeVisible();
    const code = new URL(got[0], app.back).searchParams.get("code")!;
    expect((await app.exchange(code)).ok()).toBe(true);
  } finally {
    server.close();
  }
});
