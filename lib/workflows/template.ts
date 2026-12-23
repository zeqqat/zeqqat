// Templates in a workflow's inputs: how one app's answer becomes the next
// app's input, with no code and no AI. Pure.
//
//   {{today}} {{daysAgo 28}}        dates, 2026-12-23 (UTC)
//   {{now}} {{nowMs}} {{daysAgoMs 28}}   a time, ISO or milliseconds
//   {{lap}}                         this lap's number
//   {{vars.site}}                   a value set for this account
//   {{steps.numbers.pages.rows}}    an earlier step's output: the loop step,
//                                   then the workflow step, then the output
//   {{steps.a.b.total ?? 0}}        a fallback when there is nothing there
//
// A string that is one template and nothing else takes the value as it is
// (a list stays a list); a template inside longer text is turned into text.
//
// Lists are reshaped with an object, not code:
//   { "$each": "{{steps.numbers.pages.rows}}", "$as": "https://{{vars.domain}}{{item.x}}", "$max": 10 }
// gives a list with one $as per item. "$where" keeps only the items a
// condition holds for (lib/workflows/condition.ts), "$join" turns the list
// into text, and { "$text": [ ... ] } glues its parts together.

import { checkCondition, holds } from "./condition";

export type TemplateScope = {
  now: Date;
  lap: number;
  vars: Record<string, string>;
  steps: Record<string, Record<string, unknown>>;
  // Inside "$as" and "$where".
  item?: unknown;
  index?: number;
  // Inside a poll's `until`: what the call just answered.
  result?: unknown;
};

const ROOTS = "today, now, nowMs, daysAgo N, daysAgoMs N, lap, vars.<name>, steps.<step>.<name>.<output>, item, index";
const MAX_ITEMS = 500;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

// Reads a dotted path. A `*` segment maps over a list, so "rows.*.clicks"
// is every row's clicks; "length" counts a list. "$." in front is allowed.
export function readPath(value: unknown, path: string): unknown {
  const parts = path.replace(/^\$\.?/, "").split(".").filter((p) => p !== "");
  let cur: unknown = value;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (cur === null || cur === undefined) return undefined;
    if (p === "*") {
      if (!Array.isArray(cur)) return undefined;
      const rest = parts.slice(i + 1).join(".");
      return cur.map((item) => (rest ? readPath(item, rest) : item));
    }
    if (Array.isArray(cur)) {
      if (p === "length") cur = cur.length;
      else if (/^-?\d+$/.test(p)) cur = cur[Number(p) < 0 ? cur.length + Number(p) : Number(p)];
      else return undefined;
    } else if (typeof cur === "object") {
      cur = own(cur, p) ? (cur as Record<string, unknown>)[p] : undefined;
    } else {
      return undefined;
    }
  }
  return cur;
}

// One number: a number, a numeric string, or a list of numbers (summed).
export function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v.replace(/,/g, "")))) return Number(v.replace(/,/g, ""));
  if (Array.isArray(v)) {
    const nums = v.flat(Infinity).map(toNumber);
    if (nums.length && nums.every((n) => n !== null)) return (nums as number[]).reduce((a, b) => a + b, 0);
  }
  return null;
}

// What a name or path stands for. undefined when there is nothing there.
export function lookUp(name: string, scope: TemplateScope): unknown {
  const e = name.trim();
  if (e === "today") return isoDate(scope.now);
  if (e === "now") return scope.now.toISOString();
  if (e === "nowMs") return scope.now.getTime();
  if (e === "lap") return scope.lap;
  if (e === "index") return scope.index;
  const ago = /^(daysAgo|daysAgoMs)\s+(\d{1,4})$/.exec(e);
  if (ago) {
    const d = new Date(scope.now.getTime() - Number(ago[2]) * 86_400_000);
    return ago[1] === "daysAgo" ? isoDate(d) : d.getTime();
  }
  if (e.startsWith("vars.")) {
    const v = own(scope.vars, e.slice(5)) ? scope.vars[e.slice(5)] : undefined;
    return v || undefined;
  }
  if (e.startsWith("steps.")) return readPath(scope.steps, e.slice(6));
  if (e === "item") return scope.item;
  if (e.startsWith("item.")) return readPath(scope.item, e.slice(5));
  if (e === "result") return scope.result;
  if (e.startsWith("result.")) return readPath(scope.result, e.slice(7));
  return undefined;
}

function split(expr: string): { name: string; fallback?: unknown; bad?: boolean } {
  const at = expr.indexOf("??");
  if (at < 0) return { name: expr.trim() };
  const raw = expr.slice(at + 2).trim();
  try {
    return { name: expr.slice(0, at).trim(), fallback: JSON.parse(raw) };
  } catch {
    const q = /^'([^']*)'$/.exec(raw);
    return q ? { name: expr.slice(0, at).trim(), fallback: q[1] } : { name: expr.slice(0, at).trim(), bad: true };
  }
}

function evalExpr(expr: string, scope: TemplateScope): unknown {
  const { name, fallback } = split(expr);
  const v = lookUp(name, scope);
  return v === undefined || (v === null && fallback !== undefined) ? fallback : v;
}

// Handles ({{zq_secret_...}}) are Zeqqat's own and pass through untouched:
// the executor fills them in.
const HANDLE = /^\s*zq_secret_[a-z0-9]+\s*$/;
const ONE = /^\{\{([^{}]+)\}\}$/;
const ANY = /\{\{([^{}]+)\}\}/g;

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function asText(v: unknown): string {
  return typeof v === "string" ? v : v === null || v === undefined ? "" : JSON.stringify(v);
}

// Fills templates in any JSON value. `missing` collects the ones that had
// nothing to fill them, so a step can say so instead of sending blanks.
export function fill(value: unknown, scope: TemplateScope, missing: string[] = []): unknown {
  if (typeof value === "string") {
    const one = ONE.exec(value.trim());
    if (one && !HANDLE.test(one[1])) {
      const v = evalExpr(one[1], scope);
      if (v === undefined) missing.push(one[1].trim());
      return v === undefined ? value : v;
    }
    return value.replace(ANY, (whole, expr: string) => {
      if (HANDLE.test(expr)) return whole;
      const v = evalExpr(expr, scope);
      if (v === undefined) {
        missing.push(expr.trim());
        return whole;
      }
      return asText(v);
    });
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, scope, missing));
  if (isObj(value)) {
    if (own(value, "$text")) {
      const parts = fill(value.$text, scope, missing);
      return (Array.isArray(parts) ? parts : [parts]).map(asText).join("");
    }
    if (own(value, "$each")) {
      const list = fill(value.$each, scope, missing);
      if (!Array.isArray(list)) {
        if (typeof list !== "string" || !ANY.test(list)) missing.push(`$each needs a list, and ${asText(value.$each).slice(0, 80)} isn't one`);
        ANY.lastIndex = 0;
        return [];
      }
      const max = Math.min(typeof value.$max === "number" ? value.$max : MAX_ITEMS, MAX_ITEMS);
      const out: unknown[] = [];
      for (const item of list) {
        if (out.length >= max) break;
        const inner = { ...scope, item, index: out.length + 1 };
        if (typeof value.$where === "string" && !holds(value.$where, inner)) continue;
        out.push(fill(own(value, "$as") ? value.$as : "{{item}}", inner, missing));
      }
      return typeof value.$join === "string" ? out.map(asText).join(value.$join) : out;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = fill(v, scope, missing);
    return out;
  }
  return value;
}

export type Ref = { step: string; name?: string; output?: string };

// "steps.numbers.pages.rows.0" -> the loop step, workflow step and output.
export function refOf(path: string): Ref | null {
  if (!path.startsWith("steps.")) return null;
  const [, step, name, output] = path.split(".");
  return step ? { step, name, output } : null;
}

// Every name a value's templates use, and what's wrong with them. Checked
// when a loop is saved, so a typo never waits for a lap to show up.
export function templateNames(value: unknown, errors: string[] = [], inItem = false): string[] {
  const names: string[] = [];
  const walk = (v: unknown, item: boolean) => {
    if (typeof v === "string") {
      for (const m of v.matchAll(ANY)) {
        if (HANDLE.test(m[1])) continue;
        const { name, bad } = split(m[1]);
        if (bad) errors.push(`{{${m[1].trim()}}}: after ?? put a number, "text" or [].`);
        if (!knownName(name, item)) errors.push(`{{${name}}} isn't something a template can read. Use ${ROOTS}.`);
        names.push(name);
      }
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, item));
    else if (isObj(v)) {
      const each = own(v, "$each");
      for (const [k, x] of Object.entries(v)) {
        if (each && k === "$where") {
          const c = checkCondition(x, (n) => knownName(n, true));
          if (c.error) errors.push(`$where: ${c.error}`);
          names.push(...c.names);
        } else walk(x, item || (each && k === "$as"));
      }
    }
  };
  walk(value, inItem);
  return names;
}

export function knownName(name: string, item = false, result = false): boolean {
  if (/^(today|now|nowMs|lap)$/.test(name) || /^daysAgo(Ms)?\s+\d{1,4}$/.test(name)) return true;
  if (/^vars\.[a-z0-9_]+$/.test(name)) return true;
  if (/^steps\.[a-z0-9_]+\.[^.\s]+/.test(name)) return true;
  if (item && (name === "index" || name === "item" || name.startsWith("item."))) return true;
  return result && (name === "result" || name.startsWith("result."));
}
