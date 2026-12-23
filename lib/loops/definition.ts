// What a loop is made of, and the one place that checks it. Pure: no
// database, so the editor, zeqqat_loop and the tests share it.
//
// A loop runs on its trigger, does its steps in order, then reads its KPI:
// the one number it tries to move. Each trip round is a lap.
//   workflow step: fixed tool calls Zeqqat runs itself (no AI, same every
//     lap, retried on a failure). Read tools run on Zeqqat; a create, edit
//     or delete comes back to the agent ready to send through its own run
//     tool, so the agent's per-kind permissions still apply.
//   ai step: the agent does it, reading the lessons first.
//   check step: a human check that asks the user only when its rule fires.

export type LoopKind = "growth" | "goal" | "guard";
export const LOOP_KINDS: LoopKind[] = ["growth", "goal", "guard"];

export const KIND_TEXT: Record<LoopKind, { label: string; about: string }> = {
  growth: { label: "Growth loop", about: "No stop. Keeps improving a KPI, up (clicks) or down (spam)." },
  goal: { label: "Goal loop", about: "Stops when the KPI hits a target." },
  guard: { label: "Guard loop", about: "No stop. Holds a KPI steady, acts only when it slips." },
};

// One tool call in a workflow. app is an integration slug (search_console),
// never an instance: whoever runs the loop uses their own. tool is the
// operationId from zeqqat_search. Strings in inputs can hold templates:
// {{today}}, {{daysAgo 28}}, {{lap}}, {{vars.site}}, {{steps.<step>.<save>.path}}.
export type WorkflowCall = {
  app: string;
  tool: string;
  inputs?: Record<string, unknown>;
  // The name later steps and the KPI read use for this call's result.
  save?: string;
};

export type LoopStep = {
  id: string;
  title: string;
  type: "workflow" | "ai" | "check";
  // What the step does, in a sentence, for people and for the agent.
  about?: string;
  calls?: WorkflowCall[]; // workflow
  instructions?: string; // ai
  rule?: string; // check: when it asks the user
};

export type LoopTrigger = {
  type: "interval" | "manual" | "event";
  // Said as people say it: "Every Monday 9:00", "Daily 6:00".
  every?: string;
  // For event-started loops: what starts a lap ("After each deploy").
  event?: string;
};

export type LoopKpi = {
  name: string; // "Clicks from Google, last 28 days"
  unit?: string; // "clicks"
  aim: "up" | "down" | "hold";
  target?: number; // goal loops: stop here
  // Guard loops: the range to hold. Outside it the loop acts.
  min?: number;
  max?: number;
  // How Zeqqat reads the KPI itself after every lap, so it isn't the AI
  // grading its own work. value is a path into the call's result
  // (rows.0.clicks, rows.*.clicks sums every row). Without it, the agent
  // reports the number.
  read?: WorkflowCall & { value: string };
};

export type LoopDefinition = {
  trigger: LoopTrigger;
  // Why this interval (the KPI takes days to react...).
  runsNote?: string;
  steps: LoopStep[];
  kpi: LoopKpi;
  // Extra apps the AI steps use, beyond those the workflow calls name.
  apps?: string[];
  // Values templates can use ({{vars.site}}): set per account.
  vars?: Record<string, string>;
  // Pause after this many laps in a row that went the wrong way or failed.
  pauseAfterBadLaps?: number;
};

const SLUG = /^[a-z0-9]+(_[a-z0-9]+)*$/;

export function slugify(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60)
      .replace(/_+$/g, "") || "loop"
  );
}

export function isLoopSlug(s: string): boolean {
  return SLUG.test(s) && s.length <= 60;
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

function call(raw: any, where: string, errors: string[]): WorkflowCall | null {
  if (!raw || typeof raw !== "object") {
    errors.push(`${where} must be an object with app and tool.`);
    return null;
  }
  const app = str(raw.app);
  const tool = str(raw.tool) ?? str(raw.operationId) ?? str(raw.name);
  if (!app || !SLUG.test(app)) errors.push(`${where}.app must be an app's slug, like search_console or dokploy.`);
  if (!tool) errors.push(`${where}.tool must be an operationId from zeqqat_search.`);
  if (raw.inputs !== undefined && (typeof raw.inputs !== "object" || Array.isArray(raw.inputs) || raw.inputs === null)) {
    errors.push(`${where}.inputs must be an object.`);
  }
  const save = str(raw.save);
  if (save && !SLUG.test(save)) errors.push(`${where}.save must be snake_case.`);
  if (!app || !tool) return null;
  return { app, tool, ...(raw.inputs ? { inputs: raw.inputs } : {}), ...(save ? { save } : {}) };
}

// Checks and tidies a definition. Returns the errors as sentences an agent
// can fix, or the clean definition.
export function parseDefinition(raw: unknown, kind: LoopKind): { ok: true; def: LoopDefinition } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const d: any = raw && typeof raw === "object" ? raw : {};

  const t: any = d.trigger && typeof d.trigger === "object" ? d.trigger : { type: "manual" };
  const ttype = ["interval", "manual", "event"].includes(t.type) ? t.type : str(t.every) ? "interval" : str(t.event) ? "event" : "manual";
  const trigger: LoopTrigger = { type: ttype };
  if (str(t.every)) trigger.every = str(t.every);
  if (str(t.event)) trigger.event = str(t.event);
  if (ttype === "interval" && !trigger.every) errors.push('trigger.every says how often it runs, e.g. "Every Monday 9:00".');
  if (ttype === "event" && !trigger.event) errors.push('trigger.event says what starts a lap, e.g. "After each deploy".');

  const stepsRaw: any[] = Array.isArray(d.steps) ? d.steps : [];
  if (stepsRaw.length === 0) errors.push("steps needs at least one step.");
  if (stepsRaw.length > 12) errors.push("A loop has at most 12 steps.");
  const seen = new Set<string>();
  const steps: LoopStep[] = [];
  stepsRaw.slice(0, 12).forEach((s, i) => {
    const where = `steps[${i}]`;
    if (!s || typeof s !== "object") {
      errors.push(`${where} must be an object.`);
      return;
    }
    const title = str(s.title);
    if (!title) errors.push(`${where}.title is needed (a few words, like "Find weak pages").`);
    const type = s.type === "workflow" || s.type === "ai" || s.type === "check" ? s.type : null;
    if (!type) errors.push(`${where}.type is workflow, ai or check.`);
    let id = str(s.id) ?? slugify(title ?? `step_${i + 1}`);
    if (!SLUG.test(id)) id = slugify(id);
    while (seen.has(id)) id = `${id}_${i + 1}`;
    seen.add(id);
    const step: LoopStep = { id, title: title ?? `Step ${i + 1}`, type: type ?? "ai" };
    if (str(s.about)) step.about = str(s.about);
    if (type === "workflow") {
      const calls = (Array.isArray(s.calls) ? s.calls : []).map((c: unknown, j: number) => call(c, `${where}.calls[${j}]`, errors)).filter(Boolean) as WorkflowCall[];
      if (calls.length === 0) errors.push(`${where} is a workflow, so it needs calls: [{ app, tool, inputs }].`);
      if (calls.length > 10) errors.push(`${where} has more than 10 calls.`);
      step.calls = calls.slice(0, 10);
    }
    if (type === "ai") {
      const ins = str(s.instructions) ?? str(s.about);
      if (!ins) errors.push(`${where} is an AI step, so it needs instructions.`);
      if (ins) step.instructions = ins;
    }
    if (type === "check") {
      const rule = str(s.rule) ?? str(s.about);
      if (!rule) errors.push(`${where} is a human check, so it needs a rule (when to ask the user).`);
      if (rule) step.rule = rule;
    }
    steps.push(step);
  });

  const k: any = d.kpi && typeof d.kpi === "object" ? d.kpi : {};
  const kpiName = str(k.name);
  if (!kpiName) errors.push('kpi.name is the one number the loop moves, e.g. "Clicks from Google, last 28 days".');
  const aim = k.aim === "down" || k.aim === "hold" ? k.aim : k.aim === "up" ? "up" : kind === "guard" ? "hold" : "up";
  const kpi: LoopKpi = { name: kpiName ?? "KPI", aim };
  if (str(k.unit)) kpi.unit = str(k.unit);
  const target = num(k.target);
  if (target !== undefined) kpi.target = target;
  if (kind === "goal" && target === undefined) errors.push("A goal loop needs kpi.target: the number at which it stops.");
  const min = num(k.min);
  const max = num(k.max);
  if (min !== undefined) kpi.min = min;
  if (max !== undefined) kpi.max = max;
  if (kind === "guard" && min === undefined && max === undefined) errors.push("A guard loop needs kpi.min or kpi.max: the range it holds.");
  if (k.read) {
    const r = call(k.read, "kpi.read", errors);
    const value = str(k.read.value);
    if (!value) errors.push('kpi.read.value is the path to the number in the result, e.g. "rows.0.clicks".');
    if (r && value) kpi.read = { ...r, value };
  }

  const def: LoopDefinition = { trigger, steps, kpi };
  if (str(d.runsNote)) def.runsNote = str(d.runsNote);
  if (Array.isArray(d.apps)) {
    const apps = d.apps.map((a: unknown) => str(a)).filter((a: string | undefined): a is string => !!a && SLUG.test(a));
    if (apps.length) def.apps = [...new Set<string>(apps)];
  }
  if (d.vars && typeof d.vars === "object" && !Array.isArray(d.vars)) {
    const vars: Record<string, string> = {};
    for (const [key, v] of Object.entries(d.vars)) if (SLUG.test(key) && typeof v === "string") vars[key] = v;
    if (Object.keys(vars).length) def.vars = vars;
  }
  const pause = num(d.pauseAfterBadLaps);
  if (pause !== undefined) def.pauseAfterBadLaps = Math.max(1, Math.min(10, Math.round(pause)));

  return errors.length ? { ok: false, errors } : { ok: true, def };
}

// Every app the loop needs: those its workflow calls and KPI read name, then
// the ones its AI steps use.
export function loopApps(def: LoopDefinition): string[] {
  const out: string[] = [];
  for (const s of def.steps) for (const c of s.calls ?? []) out.push(c.app);
  if (def.kpi.read) out.push(def.kpi.read.app);
  out.push(...(def.apps ?? []));
  return [...new Set(out)];
}

export function runsText(def: LoopDefinition): string {
  if (def.trigger.type === "interval") return def.trigger.every ?? "On a schedule";
  if (def.trigger.type === "event") return def.trigger.event ?? "On an event";
  return "When you ask";
}

export function aimText(kpi: LoopKpi): string {
  const unit = kpi.unit ?? kpi.name.toLowerCase();
  if (kpi.target !== undefined) return `Aim: ${fmtNum(kpi.target)} ${unit}`.trim();
  if (kpi.aim === "down") return `Aim: fewer ${unit} every lap`;
  if (kpi.aim === "hold") {
    if (kpi.min !== undefined && kpi.max !== undefined) return `Aim: hold between ${fmtNum(kpi.min)} and ${fmtNum(kpi.max)}`;
    if (kpi.min !== undefined) return `Aim: never below ${fmtNum(kpi.min)}`;
    if (kpi.max !== undefined) return `Aim: never above ${fmtNum(kpi.max)}`;
    return "Aim: hold steady";
  }
  return `Aim: more ${unit} every lap`;
}

export function fmtNum(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

// Whether a lap's KPI went the way the loop wants, compared with the lap
// before. null when there's nothing to compare.
export function kpiVerdict(kpi: LoopKpi, value: number | null, before: number | null): "better" | "worse" | "same" | null {
  if (value === null) return null;
  if (kpi.aim === "hold") {
    const out = (kpi.min !== undefined && value < kpi.min) || (kpi.max !== undefined && value > kpi.max);
    return out ? "worse" : "same";
  }
  if (before === null) return null;
  if (value === before) return "same";
  const up = value > before;
  return (kpi.aim === "up") === up ? "better" : "worse";
}

export function goalReached(kpi: LoopKpi, value: number | null): boolean {
  if (value === null || kpi.target === undefined) return false;
  return kpi.aim === "down" ? value <= kpi.target : value >= kpi.target;
}
