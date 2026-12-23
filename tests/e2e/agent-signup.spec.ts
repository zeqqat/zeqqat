import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { CLOUD_BASE_URL, INBOX_PORT } from "./constants";

// An AI signs its person up from a pasted prompt, in the browser: a new
// account by emailed code, on a phone and on a computer. Everything the
// browser doesn't change is in tests/e2e/agent-signup-flow.ts. Needs the
// production build (tests/e2e/cloud-server.ts), so it runs in CI, or here
// after `pnpm build` with E2E_CLOUD=1.

test.skip(!process.env.CI && !process.env.E2E_CLOUD, "needs the cloud test install");
test.use({ storageState: { cookies: [], origins: [] }, baseURL: CLOUD_BASE_URL });

type Asked = { claim_token: string; claim: { user_code: string; verification_uri: string } };

async function ask(request: APIRequestContext, email: string): Promise<Asked> {
  const res = await request.post(`${CLOUD_BASE_URL}/agent/identity`, { data: { type: "service_auth", login_hint: email, client_name: "Claude Code" } });
  expect(res.ok()).toBe(true);
  return res.json();
}
const poll = (request: APIRequestContext, claim_token: string) =>
  request.post(`${CLOUD_BASE_URL}/oauth/token`, { form: { grant_type: "urn:workos:agent-auth:grant-type:claim", claim_token } });

async function signIn(page: Page, request: APIRequestContext, email: string) {
  await expect(page.getByPlaceholder("you@example.com")).toHaveValue(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByPlaceholder("000000")).toBeVisible();
  let otp = "";
  await expect.poll(async () => (otp = await (await request.get(`http://localhost:${INBOX_PORT}/${encodeURIComponent(email)}`)).text())).toMatch(/^\d{6}$/);
  await page.getByPlaceholder("000000").fill(otp);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

// TEMP, this branch only
async function shot(page: Page, name: string) {
  const cdp = await page.context().newCDPSession(page);
  for (const quality of [60, 40, 25, 12, 5]) {
    const { data } = await cdp.send("Page.captureScreenshot", { format: "webp", quality });
    if (data.length > 15900 && quality > 5) continue;
    for (let i = 0; i * 3900 < data.length; i++) process.stdout.write(`\n::notice title=shot-${name}-${i}::${data.slice(i * 3900, (i + 1) * 3900)}\n`);
    return;
  }
}
// Codes are limited per address, so each test gets its own.
let n = 0;
test.beforeEach(async ({ page }, info) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.9.${info.workerIndex}.${++n}` });
});

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const [device, width, height] of [["phone", 375, 720], ["computer", 1280, 800]] as const) {
  test(`someone new connects their AI on a ${device}`, async ({ page, request }) => {
    const email = `new-${device}@example.com`;
    await page.setViewportSize({ width, height });
    const asked = await ask(request, email);

    await page.goto(asked.claim.verification_uri);
    await expect(page.getByRole("heading", { name: "Connect your AI to Zeqqat" })).toBeVisible();
    await expect(page.getByText("This makes your account.")).toBeVisible();
    expect(await fits(page)).toBe(true);
    await signIn(page, request, email);

    // Back on the same link, now signed in.
    const code = page.getByLabel("Type the code from your AI's chat");
    await expect(code).toBeFocused();
    await expect(page.getByText("It calls itself Claude Code.")).toBeVisible();
    expect(await fits(page)).toBe(true);

    await shot(page, `${device}-2-approve`);
    await code.fill("AAAA-AAAA");
    await page.getByRole("button", { name: "Allow" }).click();
    await expect(page.getByText("That code isn't right.")).toBeVisible();

    // Enter allows, though Cancel is the button shown first.
    await code.fill(asked.claim.user_code.toLowerCase());
    await code.press("Enter");
    await expect(page.getByRole("heading", { name: "Your AI is connected" })).toBeVisible();
    expect(await fits(page)).toBe(true);

    const token = await (await poll(request, asked.claim_token)).json();
    expect(token.token_type).toBe("Bearer");

    await page.getByRole("link", { name: "Go to your dashboard" }).click();
    await page.waitForURL(/\/new_\w+$/);
    await page.goto(`${page.url()}/agents`);
    await expect(page.getByText("Claude Code").first()).toBeVisible();
    // No app yet: the page that adds one still opens.
    await page.goto(`${new URL(page.url()).pathname.replace(/\/agents$/, "")}/default/apps/add`);
    await expect(page.getByText("Its address and an API key").first()).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}

test("cancel, and a link for another account", async ({ page, request }) => {
  const email = "careful@example.com";
  const asked = await ask(request, email);
  await page.goto(asked.claim.verification_uri);
  await signIn(page, request, email);
  // With no code typed.
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Not connected" })).toBeVisible();
  expect((await (await poll(request, asked.claim_token)).json()).error).toBe("access_denied");

  const other = await ask(request, "someone-else@example.com");
  await page.goto(other.claim.verification_uri);
  await expect(page.getByRole("heading", { name: "This is for another account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
  // Switching account keeps the link.
  await page.getByRole("button", { name: "Switch account" }).click();
  await expect(page.getByPlaceholder("you@example.com")).toHaveValue("someone-else@example.com");
});
