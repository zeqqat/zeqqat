import { createServer, type IncomingMessage, type Server } from "node:http";
import { expect, test, type Page } from "@playwright/test";
import { APPS_STATE } from "./constants";

// Signing in again on an app connected by signing in, in the browser, with
// a stand-in for a self-hosted OpenSEO, which has its own sign-in. The Google and
// GitHub side is tests/e2e/sign-in-again-flow.ts.

const PORT = 4571;
const APP = `http://localhost:${PORT}`;
let server: Server;
// What the app does with sign-ins now.
const app = { alive: new Set<string>(), n: 0, deny: false };

async function bodyOf(req: IncomingMessage) {
  let s = "";
  for await (const c of req) s += c;
  return s;
}

// Its own user: other tests need theirs to have no apps.
test.use({ storageState: APPS_STATE });

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", APP);
    const json = (status: number, v: unknown, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(JSON.stringify(v));
    };
    if (url.pathname === "/.well-known/oauth-protected-resource/mcp") return json(200, { resource: `${APP}/mcp`, authorization_servers: [APP] });
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return json(200, { issuer: APP, authorization_endpoint: `${APP}/authorize`, token_endpoint: `${APP}/token`, registration_endpoint: `${APP}/register`, code_challenge_methods_supported: ["S256"] });
    }
    if (url.pathname === "/register") return json(201, { client_id: "zeqqat" });
    if (url.pathname === "/authorize") {
      const to = new URL(url.searchParams.get("redirect_uri")!);
      to.searchParams.set("state", url.searchParams.get("state")!);
      if (app.deny) to.searchParams.set("error", "access_denied");
      else to.searchParams.set("code", "code");
      res.writeHead(302, { location: to.toString() });
      return res.end();
    }
    if (url.pathname === "/token") {
      const p = new URLSearchParams(await bodyOf(req));
      if (p.get("grant_type") === "refresh_token" && !app.alive.has(p.get("refresh_token")!)) return json(400, { error: "invalid_grant" });
      app.alive.clear();
      const n = ++app.n;
      app.alive.add(`at-${n}`).add(`rt-${n}`);
      return json(200, { access_token: `at-${n}`, refresh_token: `rt-${n}`, expires_in: 3600 });
    }
    if (url.pathname === "/mcp") {
      const token = String(req.headers.authorization ?? "").replace("Bearer ", "");
      if (!app.alive.has(token)) return json(401, {}, { "www-authenticate": `Bearer resource_metadata="${APP}/.well-known/oauth-protected-resource/mcp"` });
      const msg = JSON.parse((await bodyOf(req)) || "{}");
      const result =
        msg.method === "initialize"
          ? { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "demo", version: "1" } }
          : msg.method === "tools/list"
            ? { tools: [{ name: "list_things", description: "Things.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } }] }
            : {};
      return json(200, { jsonrpc: "2.0", id: msg.id, result });
    }
    json(404, {});
  });
  await new Promise<void>((ok) => server.listen(PORT, ok));
});
test.afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

async function shot(page: Page, name: string) {
  if (process.env.SHOTS) await page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true });
}

test("a sign-in that ended is signed in again on the same instance", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  // A retry starts over beside the first try's instance.
  const name = `main${test.info().retry || ""}`;
  const account = `/${new URL(page.url()).pathname.split("/")[1]}`;

  // Connect it by signing in, then let the workspace use it.
  await page.goto(`${account}/apps/add?app=openseo`);
  await page.locator("#alias").fill(name);
  await page.locator('input[name="mcp_url"]').fill(`${APP}/mcp`);
  await page.getByRole("button", { name: "Sign in with OpenSEO" }).click();
  await page.waitForURL(new RegExp(`connected=${name}`));
  await page.goto(`${account}/apps?app=openseo`);
  await page.getByRole("link", { name: `${name}, ` }).click();
  await page.waitForURL(/\/apps\/[0-9a-f-]{36}/);
  const onAccount = new URL(page.url()).pathname;
  await page.getByRole("button", { name: `production can use ${name}` }).click();
  await expect(page.getByRole("button", { name: `production can use ${name}` })).toHaveAttribute("aria-pressed", "true");
  const instance = onAccount.replace("/apps/", "/production/apps/");
  const manage = `${instance}?tab=manage`;

  await page.goto(manage);
  await expect(page.getByText("Signed in with OpenSEO")).toBeVisible();

  // The person removes Zeqqat's access in the app.
  app.alive.clear();
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText("OpenSEO stopped accepting this sign-in.")).toBeVisible();
  await expect(page.locator(".zq-mu-tab .zq-pl-dot")).toBeVisible();
  await expect(page.locator(".zq-mu-panel .zq-mu-mrow").first()).toContainText("Sign in again");
  await expect(page.locator(".zq-di-ring.is-bad")).toBeVisible();
  await shot(page, "ended");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, "ended-phone");
  await page.setViewportSize({ width: 1280, height: 900 });

  // Cancelled: nothing changes.
  app.deny = true;
  await page.getByRole("button", { name: "Sign in again" }).click();
  await expect(page.getByText("The sign-in was cancelled, so nothing changed.")).toBeVisible();
  await expect(page.getByText("OpenSEO stopped accepting this sign-in.")).toBeVisible();

  // Signed in again: the same instance, under the same name, works.
  app.deny = false;
  await page.getByRole("button", { name: "Sign in again" }).click();
  await expect(page.getByText("Signed in again. Agents can use it now.")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(instance);
  await expect(page.locator(".zq-di-name")).toHaveText(name);
  await expect(page.locator(".zq-di-ring.is-ok")).toBeVisible();
  await expect(page.locator(".zq-mu-tab .zq-pl-dot")).toHaveCount(0);
  await shot(page, "again");
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText("Checked just now.")).toBeVisible();
  await expect(page.getByText(/just now · reachable/)).toBeVisible();

  // The same on the account's page of it.
  await page.goto(`${onAccount}?tab=manage`);
  await page.getByRole("button", { name: "Sign in again" }).click();
  await expect(page.getByText("Signed in again. Agents can use it now.")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(onAccount);

  // What a different account looks like (Google and GitHub tell).
  await page.goto(`${manage}&signin=other`);
  await expect(page.getByRole("button", { name: "Use the other account" })).toBeVisible();
  await shot(page, "other");
});
