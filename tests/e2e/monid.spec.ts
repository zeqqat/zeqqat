import { createServer, type IncomingMessage, type Server } from "node:http";
import { expect, test } from "@playwright/test";
import { APPS_STATE } from "./constants";

// Connecting Monid in the browser by signing in, against a stand-in. The
// calls themselves are tests/e2e/monid-flow.ts.

const PORT = 4584;
const APP = `http://localhost:${PORT}`;
let server: Server;

async function bodyOf(req: IncomingMessage) {
  let s = "";
  for await (const c of req) s += c;
  return s;
}

test.use({ storageState: APPS_STATE });

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", APP);
    const json = (status: number, v: unknown, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(JSON.stringify(v));
    };
    if (url.pathname === "/.well-known/oauth-protected-resource/v1") return json(200, { resource: `${APP}/v1`, authorization_servers: [APP] });
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return json(200, {
        issuer: APP,
        authorization_endpoint: `${APP}/api/auth/oauth2/authorize`,
        token_endpoint: `${APP}/api/auth/oauth2/token`,
        registration_endpoint: `${APP}/api/auth/oauth2/register`,
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (url.pathname === "/api/auth/oauth2/register") return json(201, { client_id: "zeqqat" });
    if (url.pathname === "/api/auth/oauth2/authorize") {
      const to = new URL(url.searchParams.get("redirect_uri")!);
      to.searchParams.set("state", url.searchParams.get("state")!);
      to.searchParams.set("code", "code");
      res.writeHead(302, { location: to.toString() });
      return res.end();
    }
    if (url.pathname === "/api/auth/oauth2/token") return json(200, { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600 });
    if (url.pathname === "/v1") {
      const token = String(req.headers.authorization ?? "").replace("Bearer ", "");
      if (token !== "at-1" && token !== "mk_good") {
        return json(401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Missing or invalid access token" } }, { "www-authenticate": `Bearer resource_metadata="${APP}/.well-known/oauth-protected-resource/v1"` });
      }
      const msg = JSON.parse((await bodyOf(req)) || "{}");
      const result =
        msg.method === "initialize"
          ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "monid", version: "1.0.0" } }
          : { tools: [{ name: "get_projects", description: "List projects.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } }] };
      return json(200, { jsonrpc: "2.0", id: msg.id, result });
    }
    json(200, {});
  });
  await new Promise<void>((ok) => server.listen(PORT, ok));
});
test.afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

test("Monid is connected by signing in", async ({ page }) => {
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  const account = `/${new URL(page.url()).pathname.split("/")[1]}`;
  const n = test.info().retry || "";

  await page.goto(`${account}/apps/add`);
  await page.getByRole("link", { name: "Monid" }).click();

  // Its link is filled in: nothing to look up.
  await expect(page.locator('input[name="mcp_url"]')).toHaveValue("https://mcp.monid.ai/v1");
  if (process.env.SHOTS) await page.screenshot({ path: "test-results/shots/monid.png", fullPage: true });

  await page.goto(`${account}/apps/add?app=monid`);
  await page.locator("#alias").fill(`signin${n}`);
  await page.locator('input[name="mcp_url"]').fill(APP);
  await page.getByRole("button", { name: "Sign in with Monid" }).click();
  await page.waitForURL(new RegExp(`connected=signin${n}`));

});
