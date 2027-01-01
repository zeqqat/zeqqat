"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "../../db";
import { loop } from "../../db/schema";
import { accountHref, requireAccount } from "../guard";
import { answerLap, needsModel } from "../loops/auto/lap";
import { infoOf, levelModel, listModels } from "../loops/auto/models";
import { openRouterAccounts, purseFor } from "../loops/auto/pay";
import { openAutoLap, saveSchedule, scheduleOf, stopSchedule, type PayWith } from "../loops/auto/schedule";
import { standsInTheWay, startNow } from "../loops/auto/start";
import { isTimeZone, whenFrom } from "../loops/auto/when";
import { loopRights } from "../loops/pages";
import { readiness } from "../loops/runtime";
import { getLoopById, type LoopWithOwner } from "../loops/store";
import { reachableInstances } from "../mcp-context";
import { callerOfRun } from "../workflows/caller";

// The schedule form, and answering a lap that waits. A schedule runs with
// the access of whoever saves it, so saving one always makes it theirs, and
// only that person answers for its laps. Anyone who may change the loop can
// stop it.

function listOf(formData: FormData, orgSlug: string): string {
  const v = formData.get("base")?.toString() ?? "";
  return /^\/[a-z0-9_]+\/[a-z0-9_-]+\/loops$/.test(v) && v.startsWith(`/${orgSlug}/`) ? v : accountHref({ organizationSlug: orgSlug }, "/loops");
}

async function mine(formData: FormData): Promise<{ l: LoopWithOwner; userId: string; orgSlug: string; page: string; edit: boolean }> {
  const { user, acct } = await requireAccount();
  const base = listOf(formData, acct.organizationSlug);
  const id = formData.get("loop_id")?.toString() ?? "";
  const l = /^[0-9a-f-]{36}$/i.test(id) ? await getLoopById(id) : null;
  if (!l || l.organizationId !== acct.organizationId) redirect(base);
  return { l, userId: user.id, orgSlug: acct.organizationSlug, page: `${base}/${l.slug}`, edit: (await loopRights(user.id, acct)).edit };
}

export type ScheduleFormState = { errors: string[] } | null;

// "$0.50" or "0,5" to millionths. Null when it isn't an amount.
function amount(raw: string): number | null {
  const n = Number(raw.replace(/[$\s]/g, "").replace(",", "."));
  return raw.trim() && Number.isFinite(n) && n >= 0.01 && n <= 1000 ? Math.round(n * 1e6) : null;
}

export async function saveScheduleAction(_prev: ScheduleFormState, formData: FormData): Promise<ScheduleFormState> {
  const { l, userId, orgSlug, page, edit } = await mine(formData);
  if (!edit) return { errors: ["You can look at this loop but not change it."] };
  const text = (k: string) => (formData.get(k)?.toString() ?? "").trim();
  const errors: string[] = [];

  const how = text("how");
  const when = whenFrom(/^\d+$/.test(how) ? { every: "hours", hours: Number(how) } : how === "month" ? { every: "month", date: Number(text("date")), at: text("at") } : { every: "day", days: how === "days" ? formData.getAll("day").map(Number) : [], at: text("at") });
  if (!when) errors.push("Pick when it runs.");
  if (how === "days" && !formData.getAll("day").length) errors.push("Pick at least one day.");
  const timeZone = text("time_zone");
  if (!isTimeZone(timeZone)) errors.push("Pick a time zone.");

  const [connectionId, workspaceId] = text("through").split(" ");
  const uuid = /^[0-9a-f-]{36}$/i;
  const c = uuid.test(connectionId ?? "") && uuid.test(workspaceId ?? "") ? await callerOfRun({ connectionId, workspaceId, userId, grantId: null, oauthClientId: null, reason: null, requestId: null, lapId: null }) : null;
  if (!c || "gone" in c || c.ctx.organizationId !== l.organizationId || (c.ctx.callerRole !== "admin" && c.ctx.callerRole !== "member")) {
    return { errors: [...errors, "Pick an MCP URL of this account that you can use."] };
  }

  const ids = new Set(l.def.steps.filter((s) => s.type === "ai").map((s) => s.id));
  const leave = formData.getAll("leave").map(String).filter((id) => ids.has(id));
  const ai = needsModel(l.def, leave);
  let payWith: PayWith = "none";
  let instanceId: string | null = null;
  let model: string | null = null;
  let modelInfo: unknown = null;
  const [lapLimit, monthLimit] = [amount(text("lap_limit")), amount(text("month_limit"))];
  if (ai) {
    const from = text("pay");
    payWith = from === "credits" ? "credits" : "key";
    if (payWith === "key") {
      // Spending from a connected account is for those who may connect one.
      if (c.ctx.callerRole !== "admin") errors.push("Only a workspace admin can have a loop spend from a connected OpenRouter account.");
      instanceId = (await openRouterAccounts(workspaceId)).find((a) => a.id === from)?.id ?? null;
      if (!instanceId) errors.push("Connect an OpenRouter account to this workspace first, or pick another way to pay.");
    } else if (c.ctx.callerRole !== "admin") errors.push("Only a workspace admin can have a loop spend Zeqqat credits.");
    if (payWith === "credits" || instanceId) {
      const purse = await purseFor({ payWith, instanceId, workspaceId, orgSlug });
      if ("no" in purse) errors.push(purse.no);
      else {
        const list = await listModels(purse.base);
        const wanted = payWith === "credits" ? text("level") : text("model") === "other" ? text("model_id") : text("model");
        const m = list && (payWith === "credits" ? levelModel(list, wanted) : list.find((x) => x.id === wanted));
        if (!list) errors.push("OpenRouter's list of models can't be read right now. Try again in a minute.");
        else if (!m) errors.push(wanted ? `OpenRouter has no model "${wanted.slice(0, 80)}" that can use tools.` : "Pick a model.");
        else {
          model = payWith === "credits" ? wanted : m.id;
          modelInfo = infoOf(m);
        }
      }
    }
    if (lapLimit === null || monthLimit === null) errors.push("Say what a lap and a month may cost at most, from $0.01.");
    else if (monthLimit < lapLimit) errors.push("The limit for a month can't be lower than the one for a lap.");
  }

  // Everything the loop's fixed steps change is on the form, above Save.
  const instances = await reachableInstances(c.ctx);
  const ready = await readiness(l.def, instances);
  const shown = new Set(formData.getAll("allow").map(String));
  const fresh = [...ready.changes.keys()].filter((k) => !l.okChanges.includes(k));
  const allowed = [...new Set([...l.okChanges, ...fresh.filter((k) => shown.has(k))])];
  const not = await standsInTheWay({ ...l, okChanges: allowed }, instances);
  if (not) errors.push(not);
  if (errors.length) return { errors };

  if (allowed.length !== l.okChanges.length) await db.update(loop).set({ okChanges: allowed }).where(and(eq(loop.id, l.id), eq(loop.organizationId, l.organizationId)));
  await saveSchedule({ loopId: l.id, userId, workspaceId, connectionId, timeZone, payWith, instanceId, model, modelInfo, leave, lapLimit: lapLimit ?? 500_000, monthLimit: monthLimit ?? 5_000_000, when: when! });
  revalidatePath(page);
  redirect(page);
}

export async function stopScheduleAction(formData: FormData) {
  const { l, page, edit } = await mine(formData);
  if (!edit) redirect(`${page}?error=no_access`);
  await stopSchedule(l.id);
  revalidatePath(page);
  redirect(page);
}

export async function runNowAction(formData: FormData) {
  const { l, page, userId } = await mine(formData);
  const s = await scheduleOf(l.id);
  if (!s?.active || s.userId !== userId) redirect(`${page}?error=not_yours`);
  const out = await startNow(s);
  revalidatePath(page);
  // Why it didn't start is on the card, from the schedule.
  redirect("lapId" in out ? `${page}?tab=laps` : `${page}${"held" in out ? "?error=lap_open" : ""}`);
}

export async function answerLapAction(formData: FormData) {
  const { l, page, userId } = await mine(formData);
  const open = await openAutoLap(l.id);
  if (l.waiting?.userId !== userId || !open || open.lapId !== formData.get("lap_id")) redirect(`${page}?error=not_yours`);
  const a = formData.get("answer")?.toString();
  await answerLap(open.lapId, { yes: a === "yes" || a === "always", always: a === "always", text: formData.get("said")?.toString() });
  revalidatePath(page);
  redirect(`${page}?tab=laps`);
}
