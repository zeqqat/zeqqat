import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "../../db";
import { loop, loopLap, loopLesson, oauthClient, workspace } from "../../db/schema";
import { capJson } from "../call-log";
import { findEndpoint } from "../catalog";
import { publicUrl } from "../env";
import { runEndpoint, toolError, toolOk, type ToolResult } from "../executor";
import { newId } from "../id";
import type { McpContext } from "../mcp-auth";
import { reachableInstances, type ReachableInstance } from "../mcp-context";
import { accountBase, wsBase } from "../paths";
import { agentHost } from "../permissions";
import { toolAllowed } from "../policies";
import { runToolName } from "../tool-names";
import {
  aimText,
  fmtNum,
  goalReached,
  KIND_TEXT,
  kpiVerdict,
  LOOP_KINDS,
  loopApps,
  parseDefinition,
  runsText,
  type LoopDefinition,
  type LoopKind,
  type LoopStep,
  type WorkflowCall,
} from "./definition";
import {
  copyIn,
  copyLoop,
  createLoop,
  defOf,
  getLoopById,
  getLoopBySlug,
  lapsOf,
  lessonsOf,
  listLoops,
  loopPath,
  loopRef,
  publicLoopPath,
  saveVersion,
  setLoopStatus,
  type LapRow,
  type LoopWithOwner,
} from "./store";
import { fill, readPath, toNumber, type TemplateScope } from "./template";
import { loopVersion } from "../../db/schema";

// zeqqat_loop: how an AI agent runs a loop. Zeqqat has no scheduler or
// model of its own, so the agent drives each lap and Zeqqat keeps the
// record:
//   open    starts a lap (copying someone's public loop into the caller's
//           account first, checking the apps it needs are connected) and
//           returns the lap's instructions
//   step    runs one workflow step on Zeqqat
//   finish  closes the lap: Zeqqat reads the KPI itself where the loop says
//           how, keeps the summary and lessons, pauses after bad laps
//   save    creates a loop or saves a new version of one
//   list / view  read only

type Ctx = McpContext;

export const LOOP_ACTIONS = ["list", "view", "open", "step", "finish", "save"] as const;
export type LoopAction = (typeof LOOP_ACTIONS)[number];

// A lap left running this long is taken to have been dropped by its agent.
const STALE_LAP_MS = 6 * 3600_000;
// Calls an agent makes within this long of opening a lap count toward it.
const LAP_CALL_WINDOW_MS = 3 * 3600_000;

function base(): string {
  try {
    return publicUrl().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export function loopUrl(ns: string, slug: string): string {
  return `${base()}${loopPath(ns, slug)}`;
}

export function publicLoopUrl(ns: string, slug: string): string {
  return `${base()}${publicLoopPath(ns, slug)}`;
}

// The prompt people paste into their agent. Short on purpose: Zeqqat serves
// the real instructions when the agent opens the loop.
export function runPrompt(name: string, ns: string, slug: string): string {
  return `Run the Zeqqat loop "${name}": ${publicLoopUrl(ns, slug)}`;
}

// "https://zeqqat.com/loops/gaita/weekly_seo", "/gaita/loops/weekly_seo",
// "@gaita/weekly_seo", "gaita/weekly_seo" or a bare slug in this account.
export function parseLoopRef(raw: string, defaultNs: string): { ns: string; slug: string } | null {
  let s = raw.trim();
  if (!s) return null;
  try {
    if (/^https?:\/\//i.test(s)) s = new URL(s).pathname;
  } catch {
    return null;
  }
  s = s.replace(/[?#].*$/, "").replace(/\/+$/, "");
  const seg = s.split("/").filter(Boolean);
  if (seg[0] === "loops" && seg.length >= 3) return { ns: seg[1].replace(/^@/, ""), slug: seg[2] };
  if (seg.length >= 3 && seg[1] === "loops") return { ns: seg[0].replace(/^@/, ""), slug: seg[2] };
  if (seg.length === 2) return { ns: seg[0].replace(/^@/, ""), slug: seg[1] };
  if (seg.length === 1) return { ns: defaultNs, slug: seg[0].replace(/^@/, "") };
  return null;
}

async function agentOf(ctx: Ctx): Promise<string | null> {
  if (!ctx.oauthClientId) return null;
  const [c] = await db.select({ clientId: oauthClient.clientId, name: oauthClient.clientName }).from(oauthClient).where(eq(oauthClient.id, ctx.oauthClientId));
  return c ? agentHost(c.clientId, c.name) : null;
}

async function dashboard(ctx: Ctx): Promise<string> {
  const [w] = await db.select({ slug: workspace.slug }).from(workspace).where(eq(workspace.id, ctx.workspaceId));
  return `${base()}${w ? wsBase(ctx.organizationSlug, w.slug) : accountBase(ctx.organizationSlug)}`;
}

// The lap this agent has open on this MCP URL, if any: its calls are tied
// to the lap in Activity.
export async function openLapFor(ctx: Pick<Ctx, "userId" | "oauthClientId" | "connectionId">): Promise<string | null> {
  if (!ctx.userId) return null;
  const [row] = await db
    .select({ id: loopLap.id })
    .from(loopLap)
    .where(
      and(
        eq(loopLap.userId, ctx.userId),
        eq(loopLap.status, "running"),
        eq(loopLap.connectionId, ctx.connectionId),
        ctx.oauthClientId ? eq(loopLap.oauthClientId, ctx.oauthClientId) : undefined,
        gt(loopLap.startedAt, new Date(Date.now() - LAP_CALL_WINDOW_MS)),
      ),
    )
    .orderBy(desc(loopLap.startedAt))
    .limit(1);
  return row?.id ?? null;
}

function canWrite(ctx: Ctx): boolean {
  return ctx.callerRole === "admin" || ctx.callerRole === "member";
}

function kpiLine(l: LoopWithOwner): string {
  const v = l.lastLap?.kpiValue;
  return v === null || v === undefined ? "no KPI yet" : `${fmtNum(Number(v))}${l.def.kpi.unit ? ` ${l.def.kpi.unit}` : ""}`;
}

function brief(l: LoopWithOwner) {
  return {
    loop: loopRef(l.owner.slug, l.slug),
    name: l.name,
    kind: l.kind,
    status: l.status,
    version: l.version,
    laps: l.lapCount,
    runs: runsText(l.def),
    kpi: { name: l.def.kpi.name, last: l.lastLap?.kpiValue ?? null },
    apps: loopApps(l.def),
    url: loopUrl(l.owner.slug, l.slug),
  };
}

// Instances on this MCP URL per app slug.
function byApp(instances: ReachableInstance[]): Map<string, ReachableInstance[]> {
  const m = new Map<string, ReachableInstance[]>();
  for (const i of instances) m.set(i.integrationSlug, [...(m.get(i.integrationSlug) ?? []), i]);
  return m;
}

// Resolves the loop the agent named. Someone else's public loop is copied
// into this account (or the copy it already has is used), because laps,
// lessons and versions belong to whoever runs it.
async function resolveForRun(ctx: Ctx, ref: string | undefined): Promise<{ l: LoopWithOwner; note: string } | ToolResult> {
  if (!ref) return toolError('loop is required: its link (https://zeqqat.com/loops/<account>/<slug>), "@account/slug", or a slug in this account. Call zeqqat_loop with action "list" to see this account\'s loops.');
  const p = parseLoopRef(ref, ctx.organizationSlug);
  if (!p) return toolError(`"${ref}" isn't a loop link or name.`);
  const found = await getLoopBySlug(p.ns, p.slug);
  const mine = found && found.organizationId === ctx.organizationId;
  if (!found || (!mine && found.visibility !== "public")) {
    return toolError(`No loop ${loopRef(p.ns, p.slug)} that this MCP URL can open. It may be private, or the name may be wrong. action "list" shows this account's loops.`);
  }
  if (mine) return { l: found, note: "" };
  const have = await copyIn(ctx.organizationId, found.id);
  if (have) {
    const l = (await getLoopById(have.id))!;
    const upd = l.updateAvailable ? ` ${loopRef(found.owner.slug, found.slug)} has a newer version (v${l.updateAvailable}); the user can update their copy on its page.` : "";
    return { l, note: `This is the user's own copy of ${loopRef(found.owner.slug, found.slug)}, ${loopRef(l.owner.slug, l.slug)}.${upd}` };
  }
  if (!canWrite(ctx)) {
    return toolError(`${loopRef(found.owner.slug, found.slug)} belongs to another account. Running it makes the user's own copy in @${ctx.organizationSlug}, which needs a workspace admin or member, and this caller is ${ctx.callerRole}.`);
  }
  const row = await copyLoop(found, ctx.organizationId, ctx.userId);
  const l = (await getLoopById(row.id))!;
  return {
    l,
    note: `${loopRef(found.owner.slug, found.slug)} belongs to @${found.owner.slug}, so Zeqqat copied it into the user's account as ${loopRef(l.owner.slug, l.slug)} (${loopUrl(l.owner.slug, l.slug)}). Laps and lessons are kept there. Tell the user.`,
  };
}

function howTo(step: LoopStep, i: number): string {
  const n = `${i + 1}. ${step.title}`;
  if (step.type === "workflow") {
    return `${n} [workflow, id ${step.id}]: run it on Zeqqat with zeqqat_loop action "step", step "${step.id}". Don't do it yourself.${step.about ? ` ${step.about}` : ""}`;
  }
  if (step.type === "check") {
    return `${n} [human check, id ${step.id}]: ask the user only if this is true: ${step.rule}. If it is, stop and wait for their answer before the next step. If not, go on without asking.`;
  }
  return `${n} [AI step, id ${step.id}]: this step is yours. ${step.instructions ?? step.about ?? ""}`.trim();
}

function lapLine(l: LapRow, unit?: string): string {
  const kpi = l.kpiValue !== null ? `${fmtNum(Number(l.kpiValue))}${unit ? ` ${unit}` : ""}` : "no KPI";
  return `Lap ${l.number} (v${l.version}, ${l.status}, ${kpi}${l.model ? `, ${l.model}` : ""}): ${l.summary ?? "no summary"}`;
}

async function startLap(ctx: Ctx, l: LoopWithOwner): Promise<{ lap: LapRow; resumed: boolean }> {
  // A lap still running from the same agent is picked up again; older
  // dropped ones are marked abandoned.
  const running = await db.select().from(loopLap).where(and(eq(loopLap.loopId, l.id), eq(loopLap.status, "running")));
  for (const r of running) {
    const fresh = Date.now() - r.startedAt.getTime() < STALE_LAP_MS;
    if (fresh && r.userId === ctx.userId && r.oauthClientId === ctx.oauthClientId) return { lap: r, resumed: true };
  }
  await db
    .update(loopLap)
    .set({ status: "abandoned", finishedAt: new Date(), summary: sql`coalesce(${loopLap.summary}, 'The agent never finished this lap.')` })
    .where(and(eq(loopLap.loopId, l.id), eq(loopLap.status, "running"), lt(loopLap.startedAt, new Date(Date.now() - 60_000))));
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${loopLap.number}), 0)` }).from(loopLap).where(eq(loopLap.loopId, l.id));
  const [lap] = await db
    .insert(loopLap)
    .values({
      id: newId(),
      loopId: l.id,
      number: Number(max) + 1,
      version: l.version,
      workspaceId: ctx.workspaceId,
      connectionId: ctx.connectionId,
      userId: ctx.userId,
      oauthClientId: ctx.oauthClientId,
      agent: await agentOf(ctx),
    })
    .returning();
  return { lap, resumed: false };
}

async function toolOpen(ctx: Ctx, args: any): Promise<ToolResult> {
  const r = await resolveForRun(ctx, args.loop);
  if (!("l" in r)) return r;
  const { l, note } = r;
  const ref = loopRef(l.owner.slug, l.slug);
  if (l.status === "paused") {
    return toolError(`${ref} is paused${l.pausedReason ? `: ${l.pausedReason}` : ""}. The user can resume it on its page (${loopUrl(l.owner.slug, l.slug)}), then ask you again.`);
  }
  if (l.status === "done" && !args.again) {
    return toolError(`${ref} reached its target (${aimText(l.def.kpi)}), so it has stopped. To run another lap anyway, call open again with again: true.`);
  }

  // Every app the loop needs has to be on this MCP URL.
  const instances = await reachableInstances(ctx);
  const have = byApp(instances);
  const need = loopApps(l.def);
  const missing = need.filter((a) => !have.has(a));
  if (missing.length) {
    const dash = await dashboard(ctx);
    return toolOk(
      { loop: ref, missingApps: missing.map((a) => ({ app: a, add: `${dash}/apps/add?app=${a}` })) },
      `${note ? `${note}\n\n` : ""}${ref} needs ${missing.length === 1 ? "an app" : "apps"} this MCP URL doesn't reach yet: ${missing.join(", ")}. ` +
        `Ask the user to connect ${missing.length === 1 ? "it" : "them"} in Zeqqat (${missing.map((a) => `${dash}/apps/add?app=${a}`).join(", ")}) and give this MCP URL access, then say when it's done and call open again. No lap was started.`,
    );
  }

  const { lap, resumed } = await startLap(ctx, l);
  const def = (await defAt(l.id, lap.version)) ?? l.def;
  const laps = (await lapsOf(l.id, 4)).filter((x) => x.id !== lap.id).slice(0, 3);
  const lessons = await lessonsOf(l.id, { limit: 8 });
  const kpi = def.kpi;
  const unit = kpi.unit;
  const appsLine = need.map((a) => `${a} on ${(have.get(a) ?? []).map((i) => i.alias).join(" or ")}`).join("; ");

  const text = [
    note,
    `${resumed ? "Picked up" : "Started"} lap ${lap.number} of ${ref}, "${l.name}" (${KIND_TEXT[l.kind as LoopKind].label}, v${lap.version}). Lap id: ${lap.id}.`,
    l.description ? `What it's for: ${l.description}` : "",
    `KPI: ${kpi.name}. ${aimText(kpi)}.${kpi.read ? " Zeqqat reads it itself when you finish, so you don't grade your own work." : " Report its value when you finish."}`,
    appsLine ? `Apps: ${appsLine}.` : "",
    "",
    "Steps, in order:",
    ...def.steps.map(howTo),
    "",
    lessons.length ? "Lessons from earlier laps (read them before the AI steps):" : "No lessons yet: this is an early lap.",
    ...lessons.map((x) => `- ${x.title}${x.lapNumber ? ` (after lap ${x.lapNumber})` : ""}: ${x.note}`),
    laps.length ? "\nRecent laps:" : "",
    ...laps.map((x) => `- ${lapLine(x, unit)}`),
    "",
    `When every step is done, call zeqqat_loop with action "finish", lap "${lap.id}", a plain summary of what happened for the user, ` +
      `${kpi.read ? "" : "kpi (the number), "}up to 3 lessons (title + note) worth keeping for the next lap, model (which AI you are), and humanCheck if a check fired. ` +
      `If something blocks the lap (a policy refuses a call, the user says stop), finish with status "stopped" or "failed" and say why. ` +
      `If the loop itself should change, call action "save" with the new definition after finishing.`,
    `Use only this MCP URL's tools for the apps. Calls you make while this lap is open are recorded with it.`,
  ]
    .filter((x) => x !== null)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");

  return toolOk(
    {
      lap: { id: lap.id, number: lap.number, version: lap.version, resumed },
      loop: brief(l),
      kpi,
      steps: def.steps.map((s) => ({ id: s.id, title: s.title, type: s.type, ...(s.instructions ? { instructions: s.instructions } : {}), ...(s.rule ? { rule: s.rule } : {}), ...(s.calls ? { calls: s.calls.length } : {}) })),
      lessons: lessons.map((x) => ({ title: x.title, note: x.note, afterLap: x.lapNumber })),
      recentLaps: laps.map((x) => ({ number: x.number, status: x.status, kpi: x.kpiValue, summary: x.summary })),
    },
    text,
  );
}

// The definition a lap runs: the version it started on.
async function defAt(loopId: string, version: number): Promise<LoopDefinition | null> {
  const [v] = await db.select().from(loopVersion).where(and(eq(loopVersion.loopId, loopId), eq(loopVersion.version, version)));
  return v ? defOf({ definition: v.definition, kind: v.kind }) : null;
}

async function lapForAgent(ctx: Ctx, id: string | undefined): Promise<{ lap: LapRow; l: LoopWithOwner } | ToolResult> {
  if (!id) return toolError('lap is required: the lap id from action "open".');
  const [lap] = await db.select().from(loopLap).where(eq(loopLap.id, id)).catch(() => []);
  if (!lap) return toolError(`No lap ${id}. Call action "open" to start one.`);
  const l = await getLoopById(lap.loopId);
  if (!l || l.organizationId !== ctx.organizationId) return toolError(`No lap ${id} in this account.`);
  return { lap, l };
}

type StepState = { status: string; at: string; calls: unknown[]; saved: Record<string, unknown> };

function scopeOf(lap: LapRow, def: LoopDefinition): TemplateScope {
  const steps: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries((lap.steps ?? {}) as Record<string, StepState>)) steps[k] = v?.saved ?? {};
  return { now: new Date(), lap: lap.number, vars: def.vars ?? {}, steps };
}

// One workflow call: the instance of its app on this MCP URL, inputs filled
// in, then run on Zeqqat if it's a read (retried twice on a failure), or
// handed back to the agent ready to send if it changes something.
async function runCall(
  ctx: Ctx,
  lapId: string,
  c: WorkflowCall,
  scope: TemplateScope,
  instances: ReachableInstance[],
): Promise<{ ok: boolean; tool: string; instance?: string; kind?: string; save?: string; data?: unknown; text: string; prepared?: unknown }> {
  const pool = instances.filter((i) => i.integrationSlug === c.app);
  if (pool.length === 0) return { ok: false, tool: c.tool, text: `No ${c.app} instance on this MCP URL.` };
  const endpoint = await findEndpoint(c.tool, [...new Set(pool.map((i) => i.integrationId))]);
  if (!endpoint) return { ok: false, tool: c.tool, text: `${c.app} has no tool called ${c.tool}. Use zeqqat_search to find its operationId, then fix the loop with action "save".` };
  const inst = pool.find((i) => i.integrationId === endpoint.integrationId && toolAllowed(i.access, endpoint)) ?? pool.find((i) => i.integrationId === endpoint.integrationId)!;
  const missing: string[] = [];
  const inputs = fill(c.inputs ?? {}, scope, missing) as Record<string, unknown>;
  if (missing.length) {
    return { ok: false, tool: c.tool, instance: inst.alias, text: `Nothing to fill in ${missing.map((m) => `{{${m}}}`).join(", ")}. An earlier step may not have run, or a loop variable is missing.` };
  }
  if (endpoint.kind !== "read") {
    const prepared = { runWith: runToolName(endpoint.kind), name: endpoint.name, instance: inst.alias, inputs };
    return {
      ok: true,
      tool: c.tool,
      instance: inst.alias,
      kind: endpoint.kind,
      save: c.save,
      prepared,
      text: `${endpoint.name} is a ${endpoint.kind} tool, so it goes through your own ${prepared.runWith}: send it with name "${endpoint.name}", instance "${inst.alias}" and these inputs, unchanged.`,
    };
  }
  let last: ToolResult | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((res) => setTimeout(res, 800 * attempt));
    last = await runEndpoint({ ...ctx, loopLapId: lapId }, { endpointName: endpoint.name, instanceAlias: inst.alias, inputs, kind: "read" });
    if (last.ok) break;
    // A refusal won't change on a retry.
    if (/^Not sent|isn't allowed|not allowed/i.test(last.text)) break;
  }
  return last!.ok
    ? { ok: true, tool: c.tool, instance: inst.alias, kind: "read", save: c.save, data: last!.data, text: last!.text }
    : { ok: false, tool: c.tool, instance: inst.alias, kind: "read", text: last!.text };
}

async function toolStep(ctx: Ctx, args: any): Promise<ToolResult> {
  const r = await lapForAgent(ctx, args.lap);
  if (!("lap" in r)) return r;
  const { lap, l } = r;
  if (lap.status !== "running") return toolError(`Lap ${lap.number} is ${lap.status}. Call action "open" to start a new lap.`);
  const def = (await defAt(l.id, lap.version)) ?? l.def;
  const step = def.steps.find((s) => s.id === args.step || s.title.toLowerCase() === String(args.step ?? "").toLowerCase());
  if (!step) return toolError(`No step "${args.step}". Steps: ${def.steps.map((s) => `${s.id} (${s.type})`).join(", ")}.`);
  if (step.type !== "workflow") {
    return toolError(`"${step.title}" is ${step.type === "ai" ? "an AI step: it's yours to do, not Zeqqat's" : "a human check: decide whether its rule fires, and ask the user if it does"}.`);
  }
  const instances = await reachableInstances(ctx);
  const scope = scopeOf(lap, def);
  const results = [];
  const saved: Record<string, unknown> = {};
  let ok = true;
  for (const [i, c] of (step.calls ?? []).entries()) {
    const res = await runCall(ctx, lap.id, c, { ...scope, steps: { ...scope.steps, [step.id]: saved } }, instances);
    results.push(res);
    if (res.ok && res.save && res.data !== undefined) saved[res.save] = res.data;
    if (res.ok && !res.save && res.data !== undefined) saved[`call_${i + 1}`] = res.data;
    if (!res.ok) {
      ok = false;
      break;
    }
  }
  const state: StepState = {
    status: ok ? "done" : "failed",
    at: new Date().toISOString(),
    calls: results.map((x) => ({ tool: x.tool, instance: x.instance, kind: x.kind, ok: x.ok, ...(x.ok ? {} : { error: x.text.slice(0, 500) }), ...(x.prepared ? { prepared: true } : {}) })),
    saved: capJson(saved) as Record<string, unknown>,
  };
  await db
    .update(loopLap)
    .set({ steps: sql`${loopLap.steps} || ${JSON.stringify({ [step.id]: state })}::jsonb` })
    .where(eq(loopLap.id, lap.id));

  const prepared = results.filter((x) => x.prepared).map((x) => x.prepared);
  const text = [
    `Step "${step.title}" ${ok ? "ran on Zeqqat" : "stopped"} (lap ${lap.number}).`,
    ...results.map((x, i) => `${i + 1}. ${x.tool}${x.instance ? ` on ${x.instance}` : ""}: ${x.ok ? (x.prepared ? x.text : "ok") : `failed. ${x.text}`}`),
    prepared.length ? "Send the prepared calls above yourself, then go on to the next step." : "",
    ...results.filter((x) => x.ok && !x.prepared).map((x) => `Result of ${x.tool}:\n${x.text}`),
    ok ? "" : "Zeqqat tried a failed read 3 times. Fix what the error says, or finish the lap with status \"failed\" and say why.",
  ]
    .filter(Boolean)
    .join("\n");
  return ok
    ? toolOk({ step: step.id, status: state.status, results: results.map((x) => ({ tool: x.tool, instance: x.instance, ok: x.ok, data: x.data, prepared: x.prepared })) }, text)
    : toolError(text);
}

function cleanLessons(raw: unknown): { title: string; note: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x: any) => (typeof x === "string" ? { title: x.slice(0, 140), note: x } : { title: String(x?.title ?? "").trim(), note: String(x?.note ?? x?.text ?? "").trim() }))
    .filter((x) => x.title && x.note)
    .slice(0, 3)
    .map((x) => ({ title: x.title.slice(0, 200), note: x.note.slice(0, 4000) }));
}

async function toolFinish(ctx: Ctx, args: any): Promise<ToolResult> {
  const r = await lapForAgent(ctx, args.lap);
  if (!("lap" in r)) return r;
  const { lap, l } = r;
  if (lap.status !== "running") return toolError(`Lap ${lap.number} is already ${lap.status}.`);
  const def = (await defAt(l.id, lap.version)) ?? l.def;
  const summary = typeof args.summary === "string" ? args.summary.trim().slice(0, 4000) : "";
  if (!summary) return toolError("summary is required: what happened this lap, in plain words for the user.");
  const status = ["done", "failed", "stopped"].includes(args.status) ? args.status : "done";
  const model = typeof args.model === "string" && args.model.trim() ? args.model.trim().slice(0, 80) : null;

  // The KPI: read by Zeqqat where the loop says how, else as the agent reports it.
  let value: number | null = null;
  let source: "zeqqat" | "agent" | null = null;
  let kpiNote = typeof args.kpiNote === "string" ? args.kpiNote.trim().slice(0, 500) : null;
  if (def.kpi.read && status !== "failed") {
    const instances = await reachableInstances(ctx);
    const res = await runCall(ctx, lap.id, def.kpi.read, scopeOf(lap, def), instances);
    if (res.ok && !res.prepared) {
      value = toNumber(readPath(res.data, def.kpi.read.value));
      if (value !== null) source = "zeqqat";
      else kpiNote = `Zeqqat read ${def.kpi.read.tool} but found no number at "${def.kpi.read.value}".`;
    } else {
      kpiNote = `Zeqqat couldn't read the KPI: ${res.text.slice(0, 300)}`;
    }
  }
  if (value === null) {
    const n = toNumber(args.kpi);
    if (n !== null) {
      value = n;
      source = "agent";
    }
  }

  const hc = args.humanCheck && typeof args.humanCheck === "object"
    ? { fired: !!args.humanCheck.fired, ...(args.humanCheck.question ? { question: String(args.humanCheck.question).slice(0, 500) } : {}), ...(args.humanCheck.answer ? { answer: String(args.humanCheck.answer).slice(0, 500) } : {}) }
    : null;

  const lessons = cleanLessons(args.lessons);
  await db.transaction(async (tx) => {
    await tx
      .update(loopLap)
      .set({ status, summary, kpiValue: value === null ? null : String(value), kpiSource: source, kpiNote, model, humanCheck: hc, finishedAt: new Date() })
      .where(eq(loopLap.id, lap.id));
    if (lessons.length) {
      await tx.insert(loopLesson).values(
        lessons.map((x) => ({ id: newId(), loopId: l.id, lapId: lap.id, lapNumber: lap.number, title: x.title, note: x.note, model, agent: lap.agent })),
      );
    }
    await tx
      .update(loop)
      .set({
        lapCount: sql`(select count(*) from loop_lap where loop_id = ${l.id} and status in ('done','failed','stopped'))`,
        lastLapAt: new Date(),
      })
      .where(eq(loop.id, l.id));
  });

  // Compare with the last lap that had a KPI.
  const prior = (await lapsOf(l.id, 12)).filter((x) => x.id !== lap.id);
  const before = prior.find((x) => x.kpiValue !== null);
  const verdict = kpiVerdict(def.kpi, value, before ? Number(before.kpiValue) : null);

  // Stop rules: a goal reached; or the safety pause after bad laps in a row.
  let after = "";
  if (l.kind === "goal" && goalReached(def.kpi, value)) {
    await setLoopStatus(l.id, "done");
    after = ` The goal is reached (${aimText(def.kpi)}), so the loop has stopped.`;
  } else {
    const limit = def.pauseAfterBadLaps ?? 2;
    const recent = [{ status, verdict }, ...prior.slice(0, limit - 1).map((x, i, arr) => {
      const prev = [...arr.slice(i + 1), ...prior.slice(limit - 1)].find((y) => y.kpiValue !== null);
      return { status: x.status, verdict: kpiVerdict(def.kpi, x.kpiValue === null ? null : Number(x.kpiValue), prev ? Number(prev.kpiValue) : null) };
    })];
    const bad = recent.length >= limit && recent.every((x) => x.status === "failed" || x.verdict === "worse");
    if (bad) {
      const why = `${limit} laps in a row went the wrong way or failed.`;
      await setLoopStatus(l.id, "paused", why);
      after = ` Zeqqat paused the loop: ${why} Tell the user; they can look at the laps and resume it on its page.`;
    }
  }

  const unit = def.kpi.unit ? ` ${def.kpi.unit}` : "";
  const kpiText =
    value === null
      ? `No KPI recorded${kpiNote ? ` (${kpiNote})` : ""}.`
      : `KPI ${fmtNum(value)}${unit}${source === "zeqqat" ? ", read by Zeqqat" : ", as you reported it"}` +
        (before ? `, ${verdict === "better" ? "better than" : verdict === "worse" ? "worse than" : "the same as"} lap ${before.number} (${fmtNum(Number(before.kpiValue))})` : "") +
        ".";
  const url = loopUrl(l.owner.slug, l.slug);
  return toolOk(
    { lap: { id: lap.id, number: lap.number, status }, kpi: { value, source, verdict, note: kpiNote }, lessonsKept: lessons.length, loopStatus: after ? (l.kind === "goal" && after.includes("reached") ? "done" : "paused") : l.status, url: `${url}?tab=laps` },
    `Lap ${lap.number} of ${loopRef(l.owner.slug, l.slug)} is recorded as ${status}. ${kpiText}${lessons.length ? ` Kept ${lessons.length} lesson${lessons.length === 1 ? "" : "s"} for the next lap.` : ""}${after}\n` +
      `Tell the user what happened in a sentence or two, and give them the link to the laps: ${url}?tab=laps. The next lap runs ${runsText(def).toLowerCase()}${def.trigger.type === "interval" ? " (Zeqqat doesn't start laps by itself yet: the user asks, or a scheduled task in their agent does)" : ""}.`,
  );
}

async function toolSave(ctx: Ctx, args: any): Promise<ToolResult> {
  if (!canWrite(ctx)) return toolError(`Saving a loop needs a workspace admin or member; this caller is ${ctx.callerRole}.`);
  const name = typeof args.name === "string" ? args.name.trim().slice(0, 80) : "";
  const kind = LOOP_KINDS.includes(args.kind) ? (args.kind as LoopKind) : null;
  let existing: LoopWithOwner | null = null;
  if (args.loop) {
    const p = parseLoopRef(String(args.loop), ctx.organizationSlug);
    existing = p ? await getLoopBySlug(p.ns, p.slug) : null;
    if (!existing || existing.organizationId !== ctx.organizationId) {
      return toolError(`No loop ${args.loop} in @${ctx.organizationSlug} to change. Leave loop out to create a new one.`);
    }
  }
  const k = kind ?? (existing?.kind as LoopKind | undefined);
  if (!k) return toolError("kind is required: growth (keeps moving a KPI), goal (stops at a target) or guard (holds a KPI, acts when it slips).");
  const parsed = parseDefinition(args.definition ?? (existing ? existing.def : undefined), k);
  if (!parsed.ok) return toolError(`The loop wasn't saved. Fix these and try again:\n- ${parsed.errors.join("\n- ")}`);
  const model = typeof args.model === "string" && args.model.trim() ? args.model.trim().slice(0, 80) : null;
  const description = typeof args.description === "string" ? args.description.trim().slice(0, 600) : existing?.description ?? "";
  const visibility = args.visibility === "public" || args.visibility === "private" ? args.visibility : undefined;
  const whatChanged = typeof args.whatChanged === "string" && args.whatChanged.trim() ? args.whatChanged.trim().slice(0, 500) : existing ? "" : "First version.";
  if (existing && !whatChanged) return toolError("whatChanged is required when changing a loop: one sentence on what changed.");
  const why = typeof args.why === "string" ? args.why.trim().slice(0, 500) : "";

  const row = existing
    ? await saveVersion(existing.id, {
        userId: ctx.userId,
        name: name || existing.name,
        description,
        kind: k,
        visibility,
        definition: parsed.def,
        whatChanged,
        why,
        model,
        afterLap: Number.isInteger(args.afterLap) ? args.afterLap : existing.lapCount || null,
      })
    : await createLoop({
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        name: name || "Untitled loop",
        description,
        kind: k,
        visibility,
        definition: parsed.def,
        whatChanged,
        why,
        model,
        slug: typeof args.slug === "string" ? args.slug : undefined,
      });
  const ns = ctx.organizationSlug;
  const instances = await reachableInstances(ctx);
  const have = byApp(instances);
  const missing = loopApps(parsed.def).filter((a) => !have.has(a));
  return toolOk(
    { loop: loopRef(ns, row.slug), version: row.version, url: loopUrl(ns, row.slug), prompt: runPrompt(row.name, ns, row.slug), missingApps: missing },
    `${existing ? `Saved v${row.version} of` : "Created"} ${loopRef(ns, row.slug)}, "${row.name}": ${loopUrl(ns, row.slug)}.` +
      (missing.length ? ` It needs ${missing.join(", ")}, which this MCP URL doesn't reach yet.` : "") +
      ` To run a lap, call action "open" with loop "${loopRef(ns, row.slug)}". People run it by pasting: ${runPrompt(row.name, ns, row.slug)}`,
  );
}

async function toolList(ctx: Ctx): Promise<ToolResult> {
  const list = await listLoops(ctx.organizationId);
  if (list.length === 0) {
    return toolOk(
      { loops: [] },
      `@${ctx.organizationSlug} has no loops yet. Create one with action "save" (name, kind, definition), or open someone's public loop by its link. Shared loops: ${base()}/loops`,
    );
  }
  return toolOk(
    { loops: list.map(brief) },
    list.map((l) => `- ${loopRef(l.owner.slug, l.slug)} "${l.name}": ${KIND_TEXT[l.kind as LoopKind].label}, ${l.status}, ${l.lapCount} laps, KPI ${l.def.kpi.name}: ${kpiLine(l)}, runs ${runsText(l.def).toLowerCase()}`).join("\n"),
  );
}

async function toolView(ctx: Ctx, args: any): Promise<ToolResult> {
  if (!args.loop) return toolList(ctx);
  const p = parseLoopRef(String(args.loop), ctx.organizationSlug);
  const l = p ? await getLoopBySlug(p.ns, p.slug) : null;
  if (!l || (l.organizationId !== ctx.organizationId && l.visibility !== "public")) return toolError(`No loop ${args.loop} that this MCP URL can see.`);
  return toolOk(
    { ...brief(l), description: l.description, definition: l.def },
    `${loopRef(l.owner.slug, l.slug)} "${l.name}" v${l.version}. The definition is in the result. To change it, call action "save" with loop "${loopRef(l.owner.slug, l.slug)}", the whole new definition and whatChanged.`,
  );
}

export async function toolLoop(ctx: Ctx, args: any): Promise<ToolResult> {
  const action = args?.action as LoopAction;
  // The lap the agent has open tags Zeqqat's own log row too.
  switch (action) {
    case "list":
      return toolList(ctx);
    case "view":
      return toolView(ctx, args);
    case "open":
      return toolOpen(ctx, args);
    case "step":
      return toolStep(ctx, args);
    case "finish":
      return toolFinish(ctx, args);
    case "save":
      return toolSave(ctx, args);
    default:
      return toolError(`action is one of ${LOOP_ACTIONS.join(", ")}. To run a loop the user gave you, use "open" with its link.`);
  }
}
