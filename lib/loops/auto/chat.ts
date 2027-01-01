// One question to a model, over OpenRouter's chat API, and what it cost.
// Also how much a question can cost at most, which is asked first: a lap
// never sends one that could take it over its limit.

import { isFree, type ModelInfo } from "./models";

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type Message =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[]; reasoning_details?: unknown }
  | { role: "tool"; tool_call_id: string; content: string };
export type Tool = { type: "function"; function: { name: string; description: string; parameters: unknown } };

export type Reply =
  // cost in millionths of a dollar: what OpenRouter says, else by its prices.
  | { is: "said"; message: Extract<Message, { role: "assistant" }>; cost: number; cut: boolean }
  // Worth asking again a little later.
  | { is: "busy"; why: string }
  | { is: "refused"; why: string };

const MAX_ANSWER = 8_000;
const MIN_ANSWER = 1_000;
// Text, JSON above all, runs to more tokens than prose: 3 characters each
// is on the safe side.
const tokensIn = (v: unknown) => Math.ceil(JSON.stringify(v).length / 3);
// Some models charge a quarter more for what they keep to read again.
const KEEPING = 1.25;

// How long an answer `left` can pay for, and the most the question costs.
// Null when not even a short answer fits.
export function affordable(model: ModelInfo, messages: Message[], tools: Tool[], left: number): { maxTokens: number; most: number } | null {
  if (isFree(model)) return { maxTokens: MAX_ANSWER, most: 0 };
  // Dollars per million tokens is millionths of a dollar per token.
  const question = (tokensIn(messages) + tokensIn(tools)) * model.in * KEEPING;
  const maxTokens = Math.min(MAX_ANSWER, model.out > 0 ? Math.floor((left - question) / model.out) : question <= left ? MAX_ANSWER : 0);
  return maxTokens < MIN_ANSWER ? null : { maxTokens, most: Math.ceil(question + maxTokens * model.out) };
}

export function tooLong(model: ModelInfo, messages: Message[], tools: Tool[]): boolean {
  return tokensIn(messages) + tokensIn(tools) + MAX_ANSWER > model.context;
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

function refusal(status: number, said: string): Reply {
  if (status === 401 || status === 403) return { is: "refused", why: status === 401 ? "OpenRouter didn't take the key. Connect OpenRouter again." : `OpenRouter refused: ${said || "the key's own limit may be used up."}` };
  if (status === 402) return { is: "refused", why: "The OpenRouter account has no credit left." };
  if (status === 404) return { is: "refused", why: "OpenRouter has nobody running this model right now. Pick another one." };
  if (status === 408 || status === 429 || status >= 500) return { is: "busy", why: status === 429 ? "The model is taking no more requests for now." : "The model didn't answer." };
  return { is: "refused", why: `OpenRouter refused the request: ${said || `status ${status}`}` };
}

export async function askModel(p: { base: string; key: string; model: ModelInfo; messages: Message[]; tools: Tool[]; maxTokens: number }): Promise<Reply> {
  const body = {
    model: p.model.id,
    messages: p.messages,
    tools: p.tools,
    parallel_tool_calls: false,
    max_tokens: p.maxTokens,
    // Claude reads what it already saw for a tenth of the price, if asked to
    // keep it. The others do so by themselves.
    ...(p.model.id.startsWith("anthropic/") ? { cache_control: { type: "ephemeral" } } : {}),
    // What a lap reads is the person's own data. Free models often live off
    // it, and leaving those out would leave none.
    ...(isFree(p.model) ? {} : { provider: { data_collection: "deny" } }),
  };
  let status: number;
  let data: unknown;
  try {
    const res = await fetch(new URL("/api/v1/chat/completions", p.base), {
      method: "POST",
      headers: { authorization: `Bearer ${p.key}`, "content-type": "application/json", "user-agent": "Zeqqat" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180_000),
    });
    status = res.status;
    data = await res.json().catch(() => null);
  } catch {
    return { is: "busy", why: "The model didn't answer in time." };
  }
  const d = isObj(data) ? data : {};
  const choice = Array.isArray(d.choices) && isObj(d.choices[0]) ? d.choices[0] : null;
  // An error can come inside an answer that says 200.
  const err = isObj(d.error) ? d.error : choice && isObj(choice.error) ? choice.error : null;
  if (status >= 300 || err) return refusal(status >= 300 ? status : Number(err?.code) || 500, typeof err?.message === "string" ? err.message.slice(0, 200) : "");
  const m = choice && isObj(choice.message) ? choice.message : null;
  if (!m) return { is: "busy", why: "The model sent an empty answer." };

  const calls = (Array.isArray(m.tool_calls) ? m.tool_calls : []).flatMap((c, i): ToolCall[] =>
    isObj(c) && isObj(c.function) && typeof c.function.name === "string"
      ? [{ id: typeof c.id === "string" && c.id ? c.id : `call_${Date.now()}_${i}`, type: "function", function: { name: c.function.name, arguments: typeof c.function.arguments === "string" ? c.function.arguments : JSON.stringify(c.function.arguments ?? {}) } }]
      : [],
  );
  const usage = isObj(d.usage) ? d.usage : {};
  const listed = (Number(usage.prompt_tokens) || tokensIn(p.messages)) * p.model.in * KEEPING + (Number(usage.completion_tokens) || p.maxTokens) * p.model.out;
  return {
    is: "said",
    message: {
      role: "assistant",
      content: typeof m.content === "string" ? m.content : null,
      ...(calls.length ? { tool_calls: calls } : {}),
      // Has to go back as it came, or some models lose the thread.
      ...(m.reasoning_details ? { reasoning_details: m.reasoning_details } : {}),
    },
    cost: Math.ceil(typeof usage.cost === "number" && usage.cost >= 0 ? usage.cost * 1e6 : listed),
    cut: choice?.finish_reason === "length",
  };
}
