// A workflow: fixed steps Zeqqat runs itself, in order, with no AI in
// between. One app's answer goes into the next app's inputs. Pure: the
// checks here run when a loop is saved, so mistakes show up then and not
// halfway through a run.
//
// The step vocabulary (calls, inputs, outputs, if, retries, poll,
// compensate, continue_on_error, requires_approval, and on_failure on the
// workflow) is Gaita's own from the first Zeqqat engine.

import { checkCondition } from "./condition";
import { knownName, refOf, templateNames } from "./template";

export type WorkflowStep = {
  id: string;
  // "<app>.<tool>": an integration slug, then an operationId from
  // zeqqat_search ("umami.getWebsiteMetrics", "dokploy.application.deploy").
  // Never an instance: whoever runs the loop uses their own.
  calls: string;
  inputs?: Record<string, unknown>;
  // What later steps may read from the answer, as name -> path into it
  // ({ rows: "data" , total: "stats.visitors" }). "$" is the whole answer.
  outputs?: Record<string, string>;
  // For a workflow that uses one app twice (staging and prod): which of the
  // two this step means. The account picks an instance for each.
  instance?: string;
  about?: string;
  if?: string;
  // Tries in all. Only calls that surely didn't go through are tried again;
  // a call that may have changed something never is.
  retries?: number;
  // Read tools only: ask again until the condition on `result` holds.
  poll?: { until: string; every_s: number; for_s: number };
  // How to undo this step when a later one fails (on_failure: cascade).
  compensate?: { calls: string; inputs?: Record<string, unknown> };
  continue_on_error?: boolean;
  // Stop and ask the user before this step, every run.
  requires_approval?: boolean;
};

export type OnFailure = "cascade" | "silent";

export const MAX_WORKFLOW_STEPS = 20;
export const DEFAULT_TRIES = 3;
export const SNAKE = /^[a-z0-9]+(_[a-z0-9]+)*$/;

export function splitCalls(calls: string): { app: string; tool: string } {
  const at = calls.indexOf(".");
  return { app: calls.slice(0, at), tool: calls.slice(at + 1) };
}

// "umami.getWebsiteMetrics", or the canonical "@zeqqat/umami.http.get_website_metrics".
// The account in front is dropped: the app is the caller's own.
export function normalizeCalls(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().replace(/^@[a-z0-9_]+\//, "").replace(/^([a-z0-9_]+)\.http\.(?=[a-z0-9_]+$)/, "$1.");
  if (!s.includes(".")) return null;
  const { app, tool } = splitCalls(s);
  return SNAKE.test(app) && tool.trim() && !/\s/.test(tool) ? s : null;
}

function isObj(v: unknown): v is Record<string, any> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function text(v: unknown, max: number): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
}

function clampInt(v: unknown, min: number, max: number, or: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : or;
}

export function parseCall(raw: any, where: string, errors: string[]): { calls: string; inputs?: Record<string, unknown> } | null {
  if (!isObj(raw)) {
    errors.push(`${where} must be an object with calls.`);
    return null;
  }
  const calls = normalizeCalls(raw.calls ?? (raw.app && raw.tool ? `${raw.app}.${raw.tool}` : null));
  if (!calls) errors.push(`${where}.calls is "<app>.<operationId>", like umami.getWebsiteStats. Find the operationId with zeqqat_search.`);
  if (raw.inputs !== undefined && !isObj(raw.inputs)) errors.push(`${where}.inputs must be an object.`);
  if (!calls) return null;
  return { calls, ...(isObj(raw.inputs) ? { inputs: raw.inputs } : {}) };
}

export function parseSteps(raw: unknown, where: string, errors: string[]): WorkflowStep[] {
  const list = Array.isArray(raw) ? raw : [];
  if (list.length === 0) errors.push(`${where} is a workflow, so it needs steps: [{ id, calls, inputs, outputs }].`);
  if (list.length > MAX_WORKFLOW_STEPS) errors.push(`${where} has more than ${MAX_WORKFLOW_STEPS} steps.`);
  const seen = new Set<string>();
  const out: WorkflowStep[] = [];
  list.slice(0, MAX_WORKFLOW_STEPS).forEach((s, i) => {
    const at = `${where}.steps[${i}]`;
    const call = parseCall(s, at, errors);
    if (!call) return;
    const id = text(s.id ?? s.save, 60) ?? `step_${i + 1}`;
    if (!SNAKE.test(id)) errors.push(`${at}.id must be snake_case, like top_pages.`);
    if (seen.has(id)) errors.push(`${at}.id "${id}" is used twice.`);
    seen.add(id);
    const step: WorkflowStep = { id, ...call };
    if (s.outputs !== undefined) {
      if (!isObj(s.outputs)) errors.push(`${at}.outputs is { name: "path.in.the.answer" }.`);
      else {
        const outputs: Record<string, string> = {};
        for (const [k, v] of Object.entries(s.outputs)) {
          if (!SNAKE.test(k)) errors.push(`${at}.outputs.${k}: names are snake_case.`);
          else if (!text(v, 300)) errors.push(`${at}.outputs.${k} must be a path into the answer, like "data.0.total" ("$" for all of it).`);
          else outputs[k] = text(v, 300)!;
        }
        if (Object.keys(outputs).length) step.outputs = outputs;
      }
    }
    const inst = text(s.instance, 60);
    if (inst && !SNAKE.test(inst)) errors.push(`${at}.instance is a short name for which one is meant, like staging. The account picks the real instance.`);
    else if (inst) step.instance = inst;
    if (text(s.about, 300)) step.about = text(s.about, 300);
    if (s.if !== undefined) {
      const c = checkCondition(s.if, (n) => knownName(n));
      if (c.error) errors.push(`${at}.if: ${c.error}`);
      else step.if = String(s.if).trim();
    }
    if (s.retries !== undefined) step.retries = clampInt(isObj(s.retries) ? s.retries.attempts : s.retries, 1, 5, DEFAULT_TRIES);
    if (s.poll !== undefined) {
      const c = checkCondition(s.poll?.until, (n) => knownName(n, false, true));
      if (c.error) errors.push(`${at}.poll.until: ${c.error} It reads the answer as result, like result.status == "done".`);
      else step.poll = { until: String(s.poll.until).trim(), every_s: clampInt(s.poll.every_s, 5, 3600, 10), for_s: clampInt(s.poll.for_s, 10, 6 * 3600, 600) };
    }
    if (s.compensate !== undefined) {
      const undo = parseCall(s.compensate, `${at}.compensate`, errors);
      if (undo) step.compensate = undo;
    }
    if (s.continue_on_error === true) step.continue_on_error = true;
    if (s.requires_approval === true) step.requires_approval = true;
    out.push(step);
  });
  return out;
}

// Everything a step's texts read: templates and conditions.
export function namesIn(s: WorkflowStep, where: string, errors: string[]): { before: string[]; after: string[] } {
  const mark = (e: string[]) => e.forEach((x) => errors.push(`${where}: ${x}`));
  const e1: string[] = [];
  const before = templateNames(s.inputs ?? {}, e1);
  mark(e1);
  if (s.if) before.push(...checkCondition(s.if, () => true).names);
  // Read once the step has run, so they may use its own outputs.
  const e2: string[] = [];
  const after = templateNames(s.compensate?.inputs ?? {}, e2);
  mark(e2);
  if (s.poll) after.push(...checkCondition(s.poll.until, () => true).names);
  return { before, after };
}

export { refOf };
