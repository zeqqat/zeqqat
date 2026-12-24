import { createHash, randomBytes } from "node:crypto";
import { expect, type Page } from "@playwright/test";

// An AI connecting to the person's MCP URL: the Allow it asks for, then calls
// with its token.
export async function connectAi(page: Page, site: string) {
  const resource = `${site}/mcp`;
  const back = "http://localhost:4999/callback";
  const client = await (await page.request.post(`${site}/oauth/register`, { data: { client_name: "Test AI", redirect_uris: [back], token_endpoint_auth_method: "none" } })).json();
  const verifier = randomBytes(32).toString("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id: client.client_id, redirect_uri: back, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", resource, state: "s" });
  await page.context().route(`${back}**`, (r) => r.fulfill({ body: "Back in the AI" }));
  const tab = await page.context().newPage();
  await tab.goto(`${site}/oauth/authorize?${q}`);
  await tab.getByRole("button", { name: "Allow" }).click();
  await tab.waitForURL(/callback\?/);
  const code = new URL(tab.url()).searchParams.get("code")!;
  const token = await page.request.post(`${site}/oauth/token`, { form: { grant_type: "authorization_code", client_id: client.client_id, redirect_uri: back, code, code_verifier: verifier, resource } });
  expect(token.ok()).toBe(true);
  await tab.close();
  const { access_token } = await token.json();
  const rpc = async (method: string, params: Record<string, unknown>) => {
    const res = await page.request.post(resource, {
      headers: { authorization: `Bearer ${access_token}`, accept: "application/json, text/event-stream" },
      data: { jsonrpc: "2.0", id: 1, method, params },
    });
    return res.text();
  };
  const tools = async () => [...(await rpc("tools/list", {})).matchAll(/"name":"(zeqqat_\w+)"/g)].map((m) => m[1]);
  // An AI fetches its tool list once, when it connects, and keeps it.
  const kept = await tools();
  return {
    kept,
    tools,
    // What the AI reads back from one of Zeqqat's tools.
    call: (name: string, args: Record<string, unknown>): Promise<string> => rpc("tools/call", { name, arguments: args }),
  };
}
