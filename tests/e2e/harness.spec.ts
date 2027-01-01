import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { HARNESS_STATE, HARNESS_TOKEN } from "./constants";
import { openFirstWorkspace } from "./workspace";

// T3 Code signs in once and passes on what its agents send (lib/harness.ts):
// each agent in it says its own name, and shows under T3 Code with its calls.

test.use({ storageState: HARNESS_STATE });
test.describe.configure({ mode: "serial" });

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  for (const [w, h] of [[1280, 800], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/shots/${name}-${w}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
};

let id = 0;
async function send(request: APIRequestContext, url: string, method: string, params: unknown, session?: string) {
  const res = await request.post(url, {
    headers: { authorization: `Bearer ${HARNESS_TOKEN}`, accept: "application/json", ...(session ? { "mcp-session-id": session } : {}) },
    data: { jsonrpc: "2.0", id: ++id, method, params },
  });
  expect(res.ok(), `${method} ${res.status()}`).toBe(true);
  return { session: res.headers()["mcp-session-id"], text: await res.text() };
}

// An agent in T3 Code: initialize with its own name, the list, then calls
// that carry only the session id it was given.
async function agent(request: APIRequestContext, url: string, name: string, calls: number) {
  const { session } = await send(request, url, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name, version: "1.0.0" } });
  await send(request, url, "tools/list", {}, session);
  for (let i = 0; i < calls; i++)
    await send(request, url, "tools/call", { name: "zeqqat_read", arguments: { name: "list-applications", instance: "demo", reason: "List my apps", model: "unknown" } }, session);
}

test("the agents T3 Code runs show under it, each with its own calls", async ({ page, request }) => {
  const ws = await openFirstWorkspace(page);
  await page.goto(`${ws}/agents`);
  await expect(page.getByText("Each agent in T3 Code shows here once you start a chat with it.")).toBeVisible();

  // The MCP URL as the connect page gives it.
  await page.goto(`${ws}/agents/connect`);
  const url = (await page.locator(".zq-ag-pick .zq-mu-url").innerText()).replace(/\s/g, "");
  await agent(request, url, "claude-code", 2);
  await agent(request, url, "codex-mcp-client", 1);
  await agent(request, url, "opencode", 0);

  await page.goto(`${ws}/agents`);
  await expect(page.locator(".zq-ag-card")).toHaveCount(1);
  const inside = page.getByRole("list", { name: "Agents in T3 Code" });
  await expect(inside.getByRole("listitem")).toHaveText([/Claude Code\s*2 calls/, /Codex\s*1 call$/, /OpenCode\s*0 calls/]);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // Each agent on its own line, inside the card, under T3 Code.
    const card = (await page.locator(".zq-ag-card").boundingBox())!;
    const lines = await inside.getByRole("listitem").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: r.top, bottom: r.bottom, left: r.left, right: r.right })));
    const t3 = (await page.locator(".zq-ag-row").boundingBox())!;
    expect(lines[0].top).toBeGreaterThanOrEqual(t3.y + t3.height);
    lines.forEach((l, i) => {
      expect(l.left).toBeGreaterThan(card.x);
      expect(l.right).toBeLessThan(card.x + card.width);
      expect(l.bottom).toBeLessThan(card.y + card.height);
      if (i) expect(l.top).toBeGreaterThanOrEqual(lines[i - 1].bottom);
    });
  }
  await shot(page, "agents-in-t3-code");

  // The same words from two agents are two requests, each naming its agent.
  await page.goto(`${ws}/activity`);
  await expect(page.getByText("Claude Code in T3 Code")).toHaveCount(1);
  await expect(page.getByText("Codex in T3 Code")).toHaveCount(1);
  await shot(page, "activity-t3-code");
});

test("the connect page has T3 Code, with one line to paste", async ({ page }) => {
  await page.goto(`${await openFirstWorkspace(page)}/agents/connect`);
  await page.getByRole("button", { name: "T3 Code" }).click();
  await expect(page.getByText("Paste into any chat in T3 Code")).toBeVisible();
  await expect(page.getByText(/Add this MCP server to T3 Code itself/)).toBeVisible();
  await shot(page, "connect-t3-code");
});
