import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// OpenRouter for the tests of loops on a schedule: its list of models, a
// model that says what the test wrote down, and the few tools the loops call.
// Nothing here reaches OpenRouter or costs anything.

export type Json = Record<string, any>;
// What the model says next. cost is in dollars, as OpenRouter gives it.
export type Say = { call?: [string, Json]; calls?: [string, Json][]; text?: string; status?: number; cost?: number };

export const CHEAP = "deepseek/deepseek-v4.1-flash";
export const DEAR = "anthropic/claude-sonnet-5.6";

const model = (id: string, name: string, prompt: string, completion: string) => ({ id, name, created: 1, context_length: 128_000, supported_parameters: ["tools"], pricing: { prompt, completion } });
const MODELS = [model(CHEAP, "DeepSeek: DeepSeek V4.1 Flash", "0.00000015", "0.0000006"), model(DEAR, "Anthropic: Claude Sonnet 5.6", "0.000002", "0.00001")];

export function openRouterStandIn(p: { port?: number; keys: string[]; say: (key: string, body: Json) => Say; onCall?: (call: string) => void }): Promise<{ server: Server; url: string }> {
  let callId = 0;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const path = new URL(req.url ?? "/", "http://x").pathname.replace("/api/v1", "");
    const json = (status: number, v: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(v));
    };
    const refuse = (code: number, message: string) => json(code, { error: { code, message } });
    if (path === "/models") return json(200, { data: MODELS });
    const key = String(req.headers.authorization ?? "").replace("Bearer ", "");
    if (!p.keys.includes(key)) return refuse(401, "User not found.");
    if (path === "/chat/completions") {
      const say = p.say(key, JSON.parse(raw) as Json);
      if (say.status) return refuse(say.status, "No.");
      const tool_calls = (say.calls ?? (say.call ? [say.call] : [])).map(([name, args]) => ({ id: `c${++callId}`, type: "function", function: { name, arguments: JSON.stringify(args) } }));
      return json(200, {
        choices: [{ finish_reason: tool_calls.length ? "tool_calls" : "stop", message: { role: "assistant", content: say.text ?? null, ...(tool_calls.length ? { tool_calls } : {}) } }],
        usage: { prompt_tokens: 1000, completion_tokens: 50, cost: say.cost ?? 0.001 },
      });
    }
    p.onCall?.(`${req.method} ${path}`);
    if (path === "/key") return json(200, { data: { label: "sk-or-v1-0c0...c0c", limit: 5, limit_remaining: 4.25, limit_reset: "monthly", usage: 0.75, is_management_key: false } });
    if (path === "/images/jobs") return json(202, { id: "gen-1", generation_id: "gen-1", polling_url: "https://openrouter.ai/api/v1/images/jobs/gen-1", status: "pending" });
    refuse(404, "Not found");
  });
  return new Promise((done) => server.listen(p.port ?? 0, "127.0.0.1", () => done({ server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` })));
}
