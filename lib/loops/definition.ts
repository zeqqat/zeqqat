// What a loop is made of, and the one place that checks it. Pure: no
// database, so the editor, zeqqat_loop and the tests share it.
//
// A loop runs on its trigger, does its steps in order, then reads its KPI:
// the one number it tries to move. Each trip round is a lap.
//   workflow step: fixed steps Zeqqat runs itself, one app's answer going
//     into the next, writes included, with no AI (lib/workflows).
//   ai step: the agent does it, reading the lessons first.
//   check step: a human check that asks the user only when its rule fires.

import { checkCondition } from "../workflows/condition";
import { namesIn, parseCall, parseSteps, SNAKE, splitCalls, type OnFailure, type WorkflowStep } from "../workflows/definition";
import { fill, refOf, templateNames, type TemplateScope } from "../workflows/template";

export type LoopKind = "growth" | "goal" | "guard";
export const LOOP_KINDS: LoopKind[] = ["growth", "goal", "guard"];

export const KIND_TEXT: Record<LoopKind, { label: string; about: string }> = {
  growth: { label: "Growth loop", about: "No stop. Keeps improving a KPI, up (clicks) or down (spam)." },
  goal: { label: "Goal loop", about: "Stops when the KPI hits a target." },
  guard: { label: "Guard loop", about: "No stop. Holds a KPI steady, acts only when it slips." },
};

export type LoopStep = {
  id: string;
  title: string;
  type: "workflow" | "ai" | "check";
  // What the step does, in a sentence, for people and for the agent.
  about?: string;
  steps?: WorkflowStep[]; // workflow
  // workflow: what to do with the steps already done when one fails. Default
  // cascade: undo them, for each that says how (compensate). silent: leave them.
  on_failure?: OnFailure;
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
  // orElse is the number when the result has nothing there (Search Console
  // sends no rows at all for zero clicks).
  read?: { calls: string; inputs?: Record<string, unknown>; value: string; orElse?: number };
};

export type LoopDefinition = {
  trigger: LoopTrigger;
  // Why this interval (the KPI takes days to react...).
  runsNote?: string;
  steps: LoopStep[];
  kpi: LoopKpi;
  // Extra apps the AI steps use, beyond those the workflow calls name.
  apps?: string[];
  // Values templates can use ({{vars.site}}): set per account. An empty
  // value means "not set here yet": opening the loop asks for it.
  vars?: Record<string, string>;
  // What each value is, for whoever fills it in ("Your site in Search Console").
  varsAbout?: Record<string, string>;
  // Which instance to use for an app when the account has several
  // ({ dokploy: "prod" }), or for a named one ({ "dokploy.staging": "test_box" }).
  // The account's own; never part of a shared copy.
  instances?: Record<string, string>;
  // Pause after this many laps in a row that went the wrong way or failed.
  pauseAfterBadLaps?: number;
};

const SLUG = SNAKE;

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

// Longest any one text in a loop may be, and the whole definition.
const MAX_TEXT = 6000;
export const MAX_DEFINITION = 60_000;

function str(v: unknown, max = MAX_TEXT): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
}

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

// Checks and tidies a definition. Returns the errors as sentences an agent
// can fix, or the clean definition.
export function parseDefinition(raw: unknown, kind: LoopKind): { ok: true; def: LoopDefinition } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const d: any = raw && typeof raw === "object" ? raw : {};

  const t: any = d.trigger && typeof d.trigger === "object" ? d.trigger : { type: "manual" };
  const ttype = ["interval", "manual", "event"].includes(t.type) ? t.type : str(t.every) ? "interval" : str(t.event) ? "event" : "manual";
  const trigger: LoopTrigger = { type: ttype };
  if (str(t.every)) trigger.every = str(t.every, 60);
  if (str(t.event)) trigger.event = str(t.event, 60);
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
    const title = str(s.title, 80);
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
      step.steps = parseSteps(s.steps ?? s.calls, where, errors);
      if (s.on_failure === "silent") step.on_failure = "silent";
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
  const kpiName = str(k.name, 120);
  if (!kpiName) errors.push('kpi.name is the one number the loop moves, e.g. "Clicks from Google, last 28 days".');
  const aim = k.aim === "down" || k.aim === "hold" ? k.aim : k.aim === "up" ? "up" : kind === "guard" ? "hold" : "up";
  const kpi: LoopKpi = { name: kpiName ?? "KPI", aim };
  if (str(k.unit)) kpi.unit = str(k.unit, 30);
  const target = num(k.target);
  if (target !== undefined) kpi.target = target;
  if (kind === "goal" && target === undefined) errors.push("A goal loop needs kpi.target: the number at which it stops.");
  const min = num(k.min);
  const max = num(k.max);
  if (min !== undefined) kpi.min = min;
  if (max !== undefined) kpi.max = max;
  if (kind === "guard" && min === undefined && max === undefined) errors.push("A guard loop needs kpi.min or kpi.max: the range it holds.");
  if (k.read) {
    const r = parseCall(k.read, "kpi.read", errors);
    const value = str(k.read.value);
    if (!value) errors.push('kpi.read.value is the path to the number in the result, e.g. "rows.0.clicks".');
    const orElse = num(k.read.orElse);
    if (r && value) kpi.read = { ...r, value, ...(orElse !== undefined ? { orElse } : {}) };
  }

  const def: LoopDefinition = { trigger, steps, kpi };
  if (str(d.runsNote)) def.runsNote = str(d.runsNote);
  if (Array.isArray(d.apps)) {
    const apps = d.apps.map((a: unknown) => str(a)).filter((a: string | undefined): a is string => !!a && SLUG.test(a));
    if (apps.length) def.apps = [...new Set<string>(apps)];
  }
  if (d.vars && typeof d.vars === "object" && !Array.isArray(d.vars)) {
    const vars: Record<string, string> = {};
    const about: Record<string, string> = {};
    for (const [key, v] of Object.entries(d.vars as Record<string, any>)) {
      if (!SLUG.test(key)) {
        errors.push(`vars.${key}: names are snake_case.`);
        continue;
      }
      const value = v && typeof v === "object" ? v.value : v;
      vars[key] = typeof value === "string" ? value.trim().slice(0, 1000) : typeof value === "number" ? String(value) : "";
      const note = str(v && typeof v === "object" ? v.about : d.varsAbout?.[key], 200);
      if (note) about[key] = note;
    }
    if (Object.keys(vars).length) def.vars = vars;
    if (Object.keys(about).length) def.varsAbout = about;
  }
  if (d.instances && typeof d.instances === "object" && !Array.isArray(d.instances)) {
    const picks: Record<string, string> = {};
    for (const [slot, v] of Object.entries(d.instances)) if (slot.split(".").every((x) => SLUG.test(x)) && str(v)) picks[slot] = str(v, 80)!;
    if (Object.keys(picks).length) def.instances = picks;
  }
  checkNames(def, errors);
  const pause = num(d.pauseAfterBadLaps);
  if (pause !== undefined) def.pauseAfterBadLaps = Math.max(1, Math.min(10, Math.round(pause)));

  if (JSON.stringify(def).length > MAX_DEFINITION) errors.push("The loop is too big. Shorten the instructions.");
  return errors.length ? { ok: false, errors } : { ok: true, def };
}

// The values this account hasn't filled in yet.
export function varsToSet(def: LoopDefinition): { name: string; about: string }[] {
  return Object.entries(def.vars ?? {})
    .filter(([, v]) => !v)
    .map(([name]) => ({ name, about: def.varsAbout?.[name] ?? "" }));
}

// What a stranger gets: the loop without its owner's values and instances.
export function shareable(def: LoopDefinition): LoopDefinition {
  const { instances: _own, ...rest } = def;
  void _own;
  if (!rest.vars) return rest;
  return { ...rest, vars: Object.fromEntries(Object.keys(rest.vars).map((k) => [k, ""])) };
}

// Every value a template or condition names has to exist: a listed var, or
// an output of a step that has run by then.
function checkNames(def: LoopDefinition, errors: string[]) {
  const at = new Map(def.steps.map((s, i) => [s.id, i]));
  const check = (names: string[], where: string, i: number, j: number) => {
    for (const n of new Set(names)) {
      if (n.startsWith("vars.")) {
        const v = n.slice(5);
        if (!def.vars || !(v in def.vars)) errors.push(`${where} uses {{vars.${v}}}, but vars has no "${v}".`);
        continue;
      }
      const ref = refOf(n);
      if (!ref) continue;
      const k = at.get(ref.step);
      if (k === undefined) {
        errors.push(`${where} reads {{${n}}}, but no step has the id "${ref.step}".`);
        continue;
      }
      const src = def.steps[k];
      if (k > i || (k === i && src.type !== "workflow")) {
        errors.push(`${where} reads {{${n}}}, which runs after it.`);
        continue;
      }
      if (src.type !== "workflow") continue;
      const m = (src.steps ?? []).findIndex((x) => x.id === ref.name);
      if (m < 0) errors.push(`${where} reads {{${n}}}, but the workflow "${ref.step}" has no step "${ref.name}".`);
      else if (k === i && m > j) errors.push(`${where} reads {{${n}}}, which runs after it.`);
      else if (!ref.output || !(ref.output in (src.steps![m].outputs ?? {}))) {
        errors.push(`${where} reads {{${n}}}, so the step "${ref.name}" needs outputs: { ${ref.output ?? "name"}: "<path in its answer>" }.`);
      }
    }
  };
  def.steps.forEach((s, i) => {
    (s.steps ?? []).forEach((w, j) => {
      const where = `steps[${i}].steps[${j}]`;
      const { before, after } = namesIn(w, where, errors);
      check(before, where, i, j - 1);
      check(after, where, i, j);
    });
    const e: string[] = [];
    const names = templateNames([s.instructions ?? "", s.rule ?? "", s.about ?? ""], e);
    errors.push(...e.map((x) => `steps[${i}]: ${x}`));
    check(names, `steps[${i}]`, i, -1);
  });
  if (def.kpi.read) {
    const e: string[] = [];
    check(templateNames(def.kpi.read.inputs ?? {}, e), "kpi.read", def.steps.length, 0);
    errors.push(...e.map((x) => `kpi.read: ${x}`));
  }
}

// The fields of an AI step's result that later steps or the KPI read, so
// the agent knows what to hand back ({{steps.rewrite.title}} needs "title").
export function neededFrom(def: LoopDefinition, stepId: string): string[] {
  const names = templateNames({ s: def.steps.map((s) => [s.instructions ?? "", s.rule ?? "", ...(s.steps ?? []).map((w) => [w.inputs ?? {}, w.compensate?.inputs ?? {}])]), k: def.kpi.read?.inputs ?? {} });
  for (const s of def.steps) for (const w of s.steps ?? []) if (w.if) names.push(...checkCondition(w.if, () => true).names);
  const out = new Set<string>();
  for (const n of names) {
    const ref = refOf(n);
    if (ref?.step === stepId && ref.name) out.add(ref.name);
  }
  return [...out];
}

// A step's text as the agent reads it: values filled in, and an earlier
// step's output named in words.
export function readable(text: string, scope: TemplateScope): string {
  const words = text.replace(/\{\{\s*steps\.([a-z0-9_]+)\.([^{}]+?)\s*\}\}/g, (_m, step: string, rest: string) => `[${rest} from step ${step}]`);
  return String(fill(words, scope, []));
}

export type AppSlot = { app: string; instance?: string };

// Which apps the workflow steps and the KPI call, and how many of each: an
// app used under two names needs an instance picked for both.
export function slotsOf(def: LoopDefinition): AppSlot[] {
  const out = new Map<string, AppSlot>();
  const add = (calls: string, instance?: string) => {
    const { app } = splitCalls(calls);
    out.set(slotKey(app, instance), instance ? { app, instance } : { app });
  };
  for (const s of def.steps) {
    for (const w of s.steps ?? []) {
      add(w.calls, w.instance);
      if (w.compensate) add(w.compensate.calls, w.instance);
    }
  }
  if (def.kpi.read) add(def.kpi.read.calls);
  return [...out.values()];
}

export function slotKey(app: string, instance?: string): string {
  return instance ? `${app}.${instance}` : app;
}

// Every app the loop needs: those its workflows and KPI call, then the ones
// its AI steps use.
export function loopApps(def: LoopDefinition): string[] {
  return [...new Set([...slotsOf(def).map((x) => x.app), ...(def.apps ?? [])])];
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
