// Templates in workflow inputs and the KPI path. Pure.
//
//   {{today}}            2026-12-23 (UTC)
//   {{daysAgo 28}}       the date 28 days ago
//   {{lap}}              this lap's number
//   {{vars.site}}        a loop variable
//   {{steps.find_pages.pages.rows.0.keys}}   a saved result from an earlier
//                        workflow step (step id, then the call's save name)
//
// A string that is one template and nothing else takes the value as it is
// (a list stays a list); a template inside longer text is turned into text.

export type TemplateScope = {
  now: Date;
  lap: number;
  vars: Record<string, string>;
  steps: Record<string, Record<string, unknown>>;
};

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// Reads a dotted path. A `*` segment maps over a list, so
// "rows.*.clicks" is every row's clicks.
export function readPath(value: unknown, path: string): unknown {
  const parts = path.split(".").filter((p) => p !== "");
  let cur: unknown = value;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (cur === null || cur === undefined) return undefined;
    if (p === "*") {
      if (!Array.isArray(cur)) return undefined;
      const rest = parts.slice(i + 1).join(".");
      return cur.map((item) => (rest ? readPath(item, rest) : item));
    }
    if (Array.isArray(cur) && /^-?\d+$/.test(p)) {
      const n = Number(p);
      cur = cur[n < 0 ? cur.length + n : n];
    } else if (typeof cur === "object") {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      return undefined;
    }
  }
  return cur;
}

// The KPI as one number: a number, a numeric string, a list of numbers
// (summed), or a count when the path ends in "length".
export function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v.replace(/,/g, "")))) return Number(v.replace(/,/g, ""));
  if (Array.isArray(v)) {
    const nums = v.flat(Infinity).map(toNumber);
    if (nums.length && nums.every((n) => n !== null)) return (nums as number[]).reduce((a, b) => a + b, 0);
  }
  return null;
}

function evalExpr(expr: string, scope: TemplateScope): { found: boolean; value: unknown } {
  const e = expr.trim();
  if (e === "today") return { found: true, value: isoDate(scope.now) };
  if (e === "lap") return { found: true, value: scope.lap };
  const ago = /^daysAgo\s+(\d{1,4})$/.exec(e);
  if (ago) return { found: true, value: isoDate(new Date(scope.now.getTime() - Number(ago[1]) * 86_400_000)) };
  if (e.startsWith("vars.")) {
    const key = e.slice(5);
    return key in scope.vars ? { found: true, value: scope.vars[key] } : { found: false, value: undefined };
  }
  if (e.startsWith("steps.")) {
    const v = readPath(scope.steps, e.slice(6));
    return { found: v !== undefined, value: v };
  }
  return { found: false, value: undefined };
}

const ONE = /^\{\{([^{}]+)\}\}$/;
const ANY = /\{\{([^{}]+)\}\}/g;

// Fills templates in any JSON value. `missing` collects templates that had
// nothing to fill them, so the step can say so instead of sending blanks.
export function fill(value: unknown, scope: TemplateScope, missing: string[] = []): unknown {
  if (typeof value === "string") {
    const one = ONE.exec(value);
    if (one) {
      const r = evalExpr(one[1], scope);
      if (!r.found) missing.push(one[1].trim());
      return r.found ? r.value : value;
    }
    return value.replace(ANY, (whole, expr: string) => {
      const r = evalExpr(expr, scope);
      if (!r.found) {
        missing.push(expr.trim());
        return whole;
      }
      return typeof r.value === "string" ? r.value : JSON.stringify(r.value);
    });
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, scope, missing));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = fill(v, scope, missing);
    return out;
  }
  return value;
}
