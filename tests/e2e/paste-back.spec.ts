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
  const res = await request.post(`${E2E_BASE_URL}/oauth/register`, {
    // Its own address for every port: one may register 10 apps an hour.
    headers: { "x-forwarded-for": `10.77.${port >> 8}.${port & 255}` },
    data: { client_name: name, redirect_uris: [back], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" },
  });
  expect(res.ok()).toBe(true);
  const { client_id } = await res.json();
  return { clientId: client_id as string, ...signIn(request, client_id, back) };
}

// One sign-in of a registered app: every one has its own proof.
function signIn(request: APIRequestContext, client_id: string, back: string) {
  const resource = `${E2E_BASE_URL}/mcp`;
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

// The page allows one visitor 20 opens a minute, so each test is its own.
test.beforeEach(async ({ page }, info) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.78.${info.line % 250}.${info.title.length}` });
  // The T3 Code an earlier test connected is gone (not harness.spec.ts's own).
  await sql("update oauth_grant set revoked_at = now() where revoked_at is null and oauth_client_id in (select id from oauth_client where client_name = 'T3 Code' and client_id like 'zq_dcr_%')", []);
});

const atHome = (u: URL) => /^\/[a-z0-9_]+$/.test(u.pathname);
const sql = async (text: string, values: unknown[]) => {
  const db = new Client({ connectionString: E2E_POSTGRES });
  await db.connect();
  await db.query(text, values);
  await db.end();
};
const connected = (page: Page) => page.getByText("T3 Code is connected.");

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
    // Copying comes first; then Done is the button that stands out.
    const done = page.getByRole("button", { name: "Done" });
    await expect(done).not.toHaveClass(/zq-action-primary/);
    await page.getByRole("button", { name: "Copy address" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    await expect(done).toHaveClass(/zq-action-primary/);
    await expect(page.getByRole("button", { name: "Copy address" })).not.toHaveClass(/zq-action-primary/);
    await expect(page.getByText("Pasted it into T3 Code? Press Done.")).toBeVisible();
    expect(await fits(page)).toBe(true);

    // What T3 Code checks in what was pasted, then does with it.
    const pasted = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    expect(`${pasted.origin}${pasted.pathname}`).toBe(t3.back);
    expect(pasted.searchParams.get("state")).toBe(t3.state);
    const code = pasted.searchParams.get("code")!;
    const token = await t3.exchange(code);
    expect(token.ok()).toBe(true);
    expect(await t3.tools((await token.json()).access_token)).toContain("zeqqat_whoami");
    expect((await t3.exchange(code)).status()).toBe(400);

    // The page notices by itself, and still knows after a refresh.
    await expect(connected(page)).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await expect(connected(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
    expect(await fits(page)).toBe(true);
    await page.getByRole("link", { name: "Open your dashboard" }).click();
    await page.waitForURL(atHome);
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
  await page.waitForURL(atHome);
});

test("an earlier sign-in of the same T3 Code never counts for a new one", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 43234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect((await t3.exchange(await shownCode(page))).ok()).toBe(true);

  // It signs in again while still connected, and gets its proof wrong.
  const again = signIn(request, t3.clientId, t3.back);
  await page.goto(again.link);
  await page.getByRole("button", { name: "Sign in again" }).click();
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect((await again.exchange(await shownCode(page), randomBytes(32).toString("base64url"))).status()).toBe(400);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("T3 Code tried this address but didn't get in.")).toBeVisible({ timeout: 15_000 });
  await expect(connected(page)).toHaveCount(0);
});

for (const [what, change] of [
  ["disconnected", "update oauth_grant set revoked_at = now() where oauth_client_id = (select id from oauth_client where client_id = $1)"],
  ["run out", "update oauth_token set expires_at = now() - interval '1 minute' where grant_id in (select g.id from oauth_grant g join oauth_client c on c.id = g.oauth_client_id where c.client_id = $1)"],
] as const) {
  test(`a sign-in that was ${what} doesn't show as connected`, async ({ page, request }) => {
    const t3 = await start(request, "T3 Code", what === "run out" ? 46234 : 47235);
    await page.goto(t3.link);
    await page.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
    expect((await t3.exchange(await shownCode(page))).ok()).toBe(true);
    await expect(connected(page)).toBeVisible({ timeout: 15_000 });
    await sql(change, [t3.clientId]);
    await page.reload();
    await expect(page.getByRole("button", { name: "Allow" })).toBeVisible();
    await expect(connected(page)).toHaveCount(0);
  });
}

const before = (page: Page) => page.getByText(/T3 Code is already connected to/);

test("the old page of a sign-in from before this was kept says T3 Code is already connected", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 50234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect((await t3.exchange(await shownCode(page))).ok()).toBe(true);
  await expect(connected(page)).toBeVisible({ timeout: 15_000 });
  // Connected by a Zeqqat that didn't note which sign-in it was.
  await sql("update agent_event set detail = null where grant_id in (select g.id from oauth_grant g join oauth_client c on c.id = g.oauth_client_id where c.client_id = $1)", [t3.clientId]);
  for (const [width, height] of [[375, 720], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto(t3.link);
    await expect(before(page)).toBeVisible();
    await expect(connected(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
    expect(await fits(page)).toBe(true);
  }
  await page.getByRole("link", { name: "Open your dashboard" }).click();
  await page.waitForURL(atHome);
});

test("a new sign-in from a connected T3 Code says so, and never that the new one worked", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 51234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect((await t3.exchange(await shownCode(page))).ok()).toBe(true);

  // T3 Code registers again, on another port, when it signs in again.
  const fresh = await start(request, "T3 Code", 52234);
  await page.goto(fresh.link);
  await expect(before(page)).toBeVisible();
  await expect(connected(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Sign in again" }).click();
  await page.getByRole("button", { name: "Allow" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("This new sign-in isn't finished.")).toBeVisible({ timeout: 15_000 });
  await expect(connected(page)).toHaveCount(0);

  // And it still finishes like any other.
  expect((await fresh.exchange(await shownCode(page))).ok()).toBe(true);
  await expect(connected(page)).toBeVisible({ timeout: 15_000 });
});

test("another app's connection never counts as T3 Code's", async ({ page, request }) => {
  const other = await start(request, "Claude Code", 53234);
  await page.route(`${other.back}**`, (r) => r.fulfill({ body: "Back in the AI" }));
  await page.goto(other.link);
  const back = page.waitForURL(`${other.back}**`);
  await page.getByRole("button", { name: "Allow" }).click();
  await back;
  expect((await other.exchange(new URL(page.url()).searchParams.get("code")!)).ok()).toBe(true);

  const t3 = await start(request, "T3 Code", 54234);
  await page.goto(t3.link);
  await expect(page.getByRole("button", { name: "Allow" })).toBeVisible();
  await expect(before(page)).toHaveCount(0);
});

test("an expired address is noticed, and a new one works", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 44234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  const old = await shownCode(page);
  await sql("update oauth_authorization_code set expires_at = now() - interval '1 minute' where code_hash = $1", [createHash("sha256").update(old).digest("hex")]);
  await expect(page.getByText("This address has expired.")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Get a new address" }).click();
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  const code = await shownCode(page);
  expect(code).not.toBe(old);
  expect((await t3.exchange(code)).ok()).toBe(true);
  await expect(connected(page)).toBeVisible({ timeout: 15_000 });
});

test("a page refreshed and allowed again finds T3 Code connected with the first address", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 45234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  const first = await shownCode(page);
  await page.reload();
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect(await shownCode(page)).not.toBe(first);
  expect((await t3.exchange(first)).ok()).toBe(true);
  await expect(connected(page)).toBeVisible({ timeout: 15_000 });
});

test("a refreshed page that asks to allow again notices the first address being used", async ({ page, request }) => {
  const t3 = await start(request, "T3 Code", 48234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  const first = await shownCode(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "Allow" })).toBeVisible();
  expect((await t3.exchange(first)).ok()).toBe(true);
  await expect(connected(page)).toBeVisible({ timeout: 15_000 });
});

test("left open, the page keeps looking without running into its own limit", async ({ page, request }) => {
  await page.clock.install();
  const t3 = await start(request, "T3 Code", 49234);
  await page.goto(t3.link);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  for (let i = 0; i < 25; i++) {
    const looked = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/oauth/authorize"));
    await page.clock.runFor(2100);
    expect((await looked).ok()).toBe(true);
  }
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect((await t3.exchange(await shownCode(page))).ok()).toBe(true);
  await expect(async () => {
    await page.clock.runFor(2100);
    await expect(connected(page)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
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
