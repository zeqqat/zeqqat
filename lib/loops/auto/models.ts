// The models a scheduled lap can run on: OpenRouter's own list, which says
// what each one costs and whether it can use tools. Read without a key.

export type ModelInfo = {
  id: string;
  name: string;
  // Dollars for a million tokens, in and out.
  in: number;
  out: number;
  context: number;
};

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

export type Listed = ModelInfo & { created: number };

// Only models that can use tools and have a price: a lap can't do its work
// without the one, or keep to its limit without the other.
export function modelsIn(raw: unknown): Listed[] {
  const rows = isObj(raw) && Array.isArray(raw.data) ? raw.data : [];
  return rows.flatMap((m): Listed[] => {
    if (!isObj(m) || typeof m.id !== "string" || m.id.length > 120) return [];
    if (!Array.isArray(m.supported_parameters) || !m.supported_parameters.includes("tools")) return [];
    // Answers hours later, for half the price.
    if (/:batch$/.test(m.id)) return [];
    const p = isObj(m.pricing) ? m.pricing : {};
    const [i, o] = [Number(p.prompt ?? NaN), Number(p.completion ?? NaN)];
    if (!(i >= 0) || !(o >= 0)) return [];
    const perMillion = (n: number) => Number((n * 1e6).toPrecision(6));
    return [{ id: m.id, name: String(m.name || m.id).slice(0, 120), in: perMillion(i), out: perMillion(o), context: Number(m.context_length) || 32_000, created: Number(m.created) || 0 }];
  });
}

const KEEP_MS = 60 * 60_000;
const kept = new Map<string, { at: number; list: Listed[] }>();

// Kept for an hour. When it can't be read, the last one still serves.
export async function listModels(base: string): Promise<Listed[] | null> {
  const old = kept.get(base);
  if (old && Date.now() - old.at < KEEP_MS) return old.list;
  try {
    const res = await fetch(new URL("/api/v1/models", base), { signal: AbortSignal.timeout(10_000) });
    const list = res.ok ? modelsIn(await res.json()) : [];
    if (!list.length) return old?.list ?? null;
    kept.set(base, { at: Date.now(), list });
    return list;
  } catch {
    return old?.list ?? null;
  }
}

export const isFree = (m: Pick<ModelInfo, "in" | "out">) => m.in === 0 && m.out === 0;

// The newest of each family, so the short list stays right as new ones come
// out. A dearer one reads and judges better.
const FAMILIES: RegExp[] = [/^deepseek\/deepseek-v[\d.]+-flash/, /^google\/gemini-[\d.]+-flash/, /^anthropic\/claude-haiku-/, /^anthropic\/claude-sonnet-/, /^anthropic\/claude-opus-/];

const newest = (list: Listed[], family: RegExp) => list.filter((m) => family.test(m.id) && !m.id.includes(":")).sort((a, b) => b.created - a.created)[0];

export function suggested(list: Listed[]): Listed[] {
  return FAMILIES.flatMap((f) => newest(list, f) ?? []);
}

// With Zeqqat credits people pick how good, not which API (lib/paid).
export const LEVELS = [
  { id: "light", label: "Light", about: "Reading, counting, picking from a list", family: FAMILIES[0] },
  { id: "strong", label: "Strong", about: "Writing, finding causes", family: FAMILIES[3] },
] as const;
export type LevelId = (typeof LEVELS)[number]["id"];

export function levelModel(list: Listed[], id: string): Listed | null {
  const level = LEVELS.find((l) => l.id === id);
  return level ? newest(list, level.family) ?? null : null;
}

// What is kept with the schedule.
export function infoOf(m: ModelInfo): ModelInfo {
  return { id: m.id, name: m.name, in: m.in, out: m.out, context: m.context };
}

// "DeepSeek: DeepSeek V4.1 Flash" is how the list names it.
export const shortName = (m: Pick<ModelInfo, "name">) => m.name.replace(/^[^:]{1,30}:\s+/, "");

const usd = (n: number) => `$${n >= 0.1 ? n.toFixed(2).replace(/\.00$/, "") : Number(n.toPrecision(2))}`;
export const priceText = (m: ModelInfo) => (isFree(m) ? "free" : `${usd(m.in)} in, ${usd(m.out)} out per million tokens`);
