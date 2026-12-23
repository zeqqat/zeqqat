// Conditions in a workflow (`if`, `until`, `$where`): data, never code. Pure.
//
//   steps.numbers.stats.visitors > 100 && vars.mode == "full"
//   !steps.check.page.indexed || lap == 1
//   item.x contains "/blog"
//
// Names are the ones templates use, without the braces. A name with nothing
// behind it is null: it is false alone, and never above or below anything.
// `&&` binds tighter than `||`; there are no brackets.

import { lookUp, type TemplateScope } from "./template";

type Tok = { t: "op" | "not" | "and" | "or" | "value"; v: unknown } | { t: "name"; v: string };

const OPS = ["==", "!=", ">=", "<=", ">", "<"];

function tokenize(expr: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (two === "&&" || two === "||") {
      out.push({ t: two === "&&" ? "and" : "or", v: two });
      i += 2;
      continue;
    }
    const op = OPS.find((o) => expr.startsWith(o, i));
    if (op) {
      out.push({ t: "op", v: op });
      i += op.length;
      continue;
    }
    if (c === "!") {
      out.push({ t: "not", v: "!" });
      i++;
      continue;
    }
    if (c === '"' || c === "'") {
      const end = expr.indexOf(c, i + 1);
      if (end < 0) throw new Error("a quote isn't closed");
      out.push({ t: "value", v: expr.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    const word = /^[A-Za-z0-9_.*$-]+/.exec(expr.slice(i))?.[0];
    if (!word) throw new Error(`"${c}" can't be used here`);
    i += word.length;
    if (word === "contains") out.push({ t: "op", v: "contains" });
    else if (word === "true" || word === "false") out.push({ t: "value", v: word === "true" });
    else if (word === "null") out.push({ t: "value", v: null });
    else if (/^-?\d+(\.\d+)?$/.test(word)) out.push({ t: "value", v: Number(word) });
    else out.push({ t: "name", v: word });
  }
  return out;
}

type Test = { not: boolean; left: Tok; op?: string; right?: Tok };

// or-groups of and-groups of tests.
function parse(expr: string): Test[][] {
  const toks = tokenize(expr);
  if (!toks.length) throw new Error("it is empty");
  const isOperand = (t?: Tok): t is Tok => t?.t === "name" || t?.t === "value";
  const groups: Test[][] = [[]];
  let i = 0;
  for (;;) {
    let not = false;
    while (toks[i]?.t === "not") {
      not = !not;
      i++;
    }
    const left = toks[i++];
    if (!isOperand(left)) throw new Error("a value is missing");
    const test: Test = { not, left };
    if (toks[i]?.t === "op") {
      test.op = String(toks[i++].v);
      const right = toks[i++];
      if (!isOperand(right)) throw new Error(`nothing to compare with after ${test.op}`);
      test.right = right;
    }
    groups[groups.length - 1].push(test);
    const next = toks[i++];
    if (!next) return groups;
    if (next.t === "or") groups.push([]);
    else if (next.t !== "and") throw new Error("join tests with && or ||");
  }
}

function compare(a: unknown, op: string, b: unknown): boolean {
  if (op === "contains") {
    if (Array.isArray(a)) return a.some((x) => same(x, b));
    return typeof a === "string" && b !== null && a.toLowerCase().includes(String(b).toLowerCase());
  }
  if (op === "==") return same(a, b);
  if (op === "!=") return !same(a, b);
  let x: number | string = NaN;
  let y: number | string = NaN;
  if (isNumeric(a) && isNumeric(b)) {
    x = Number(a);
    y = Number(b);
  } else if (typeof a === "string" && typeof b === "string") {
    // Dates and other text sort as text.
    x = a;
    y = b;
  } else return false;
  return op === ">" ? x > y : op === "<" ? x < y : op === ">=" ? x >= y : x <= y;
}

function isNumeric(v: unknown): boolean {
  return (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)));
}

function same(a: unknown, b: unknown): boolean {
  if (a === undefined) a = null;
  if (b === undefined) b = null;
  if (a === b) return true;
  if (isNumeric(a) && isNumeric(b)) return Number(a) === Number(b);
  if (typeof a === "boolean" || typeof b === "boolean") return String(a) === String(b);
  return typeof a === "object" && typeof b === "object" && JSON.stringify(a) === JSON.stringify(b);
}

export function holds(expr: string, scope: TemplateScope): boolean {
  const value = (t: Tok) => (t.t === "name" ? lookUp(String(t.v), scope) ?? null : t.v);
  return parse(expr).some((group) =>
    group.every((test) => {
      const left = value(test.left);
      const yes = test.op ? compare(left, test.op, value(test.right!)) : Array.isArray(left) ? left.length > 0 : !!left;
      return test.not ? !yes : yes;
    }),
  );
}

// Whether a condition can be read at all, and the names it uses.
export function checkCondition(expr: unknown, known: (name: string) => boolean): { names: string[]; error?: string } {
  if (typeof expr !== "string") return { names: [], error: "a condition is text, like steps.numbers.stats.visitors > 100." };
  try {
    const names = parse(expr).flatMap((g) => g.flatMap((t) => [t.left, t.right])).filter((t): t is Tok & { t: "name" } => t?.t === "name").map((t) => String(t.v));
    const bad = names.find((n) => !known(n));
    return bad ? { names, error: `"${bad}" isn't something a condition can read (text goes in quotes).` } : { names };
  } catch (err) {
    return { names: [], error: `"${expr}" can't be read: ${(err as Error).message}.` };
  }
}
