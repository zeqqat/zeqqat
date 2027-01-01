import { and, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { integration, loop, loopLap, oauthClient, organization, workflowRun, workflowStepRun } from "../../db/schema";
import { startOfToday } from "../overview";
import { agentHost } from "../permissions";
import { stepReports, type StepReport } from "../workflows/report";
import { listUserWorkspaces, type UserWorkspace } from "../workspace";
import { wsBase } from "../paths";
import { fmtNum, KIND_TEXT, kpiVerdict, loopApps, runsText, type LoopDefinition, type LoopKind } from "./definition";
import { askText, atText, scheduleText } from "./auto/schedule";
import { publicLoopUrl, runPrompt } from "./runtime";
import { loopRef, publicLoopPath, type LoopWithOwner } from "./store";

// What the loop pages show, as plain values a client component can take.

export type AppInfo = { slug: string; name: string; logo: string | null };

export type KpiView = { name: string; value: string | null; change: { arrow: "up" | "down"; short: string; long: string; good: boolean } | null };

export type LoopCardData = {
  id: string;
  ns: string;
  slug: string;
  ref: string;
  name: string;
  description: string;
  kind: LoopKind;
  kindLabel: string;
  isPublic: boolean;
  version: number;
  status: string;
  // What needs a person: a pause, or a question the AI is waiting on.
  needs: string | null;
  owner: { name: string; slug: string; image: string | null; person: boolean };
  // Which workspace it belongs to. Only set on the account's own pages
  // (inWorkspaces below), never on a workspace's or in public.
  workspace: { id: string; name: string; href: string } | null;
  // Waiting for a person: paused, stopped, or asking something.
  needsYou: boolean;
  kpi: KpiView;
  apps: AppInfo[];
  laps: number;
  steps: number;
  // When its laps start: Zeqqat's schedule, or nothing set.
  runs: string;
  // What the loop itself says ("Every Monday 9:00"), for its public page.
  plan: string;
  copies: number;
  prompt: string;
  publicUrl: string;
  publicPath: string;
  copiedFrom: string | null;
  updateAvailable: number | null;
};

// An app's name and logo by its slug: this account's own import first, then
// the official one. An app nobody has imported still shows its slug.
export async function appInfo(slugs: string[], organizationId?: string): Promise<Map<string, AppInfo>> {
  const out = new Map<string, AppInfo>();
  if (slugs.length) {
    const rows = await db
      .select({ slug: integration.slug, name: integration.name, logo: integration.logoUrl, orgId: integration.organizationId, orgSlug: organization.slug })
      .from(integration)
      .innerJoin(organization, eq(organization.id, integration.organizationId))
      .where(and(inArray(integration.slug, [...new Set(slugs)]), or(eq(organization.slug, "zeqqat"), organizationId ? eq(integration.organizationId, organizationId) : undefined)));
    rows.sort((a, b) => Number(b.orgId === organizationId) - Number(a.orgId === organizationId));
    for (const r of rows) if (!out.has(r.slug)) out.set(r.slug, { slug: r.slug, name: r.name, logo: r.logo });
  }
  for (const s of slugs) if (!out.has(s)) out.set(s, { slug: s, name: words(s), logo: null });
  return out;
}

// Apps whose name isn't their slug with a capital.
const SPELLED: Record<string, string> = { openseo: "OpenSEO", github: "GitHub", search_console: "Google Search Console" };

function words(slug: string): string {
  if (SPELLED[slug]) return SPELLED[slug];
  const s = slug.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function kpiView(l: Pick<LoopWithOwner, "def" | "kpiNow" | "kpiBefore">): KpiView {
  const now = l.kpiNow?.value ?? null;
  const before = l.kpiBefore;
  const name = l.def.kpi.name;
  if (now === null) return { name, value: null, change: null };
  const value = fmtNum(now);
  if (before === null || before === now) return { name, value, change: null };
  const up = now > before;
  const by = before !== 0 ? `${fmtNum(Math.round((Math.abs(now - before) / Math.abs(before)) * 100) || 1)}%` : fmtNum(Math.abs(now - before));
  return { name, value, change: { arrow: up ? "up" : "down", short: by, long: `${up ? "up" : "down"} ${by} since last lap`, good: kpiVerdict(l.def.kpi, now, before) !== "worse" } };
}

export function cardOf(l: LoopWithOwner, apps: Map<string, AppInfo>): LoopCardData {
  const kind = l.kind as LoopKind;
  return {
    id: l.id,
    ns: l.owner.slug,
    slug: l.slug,
    ref: loopRef(l.owner.slug, l.slug),
    name: l.name,
    description: l.description,
    kind,
    kindLabel: KIND_TEXT[kind].label,
    isPublic: l.visibility === "public",
    version: l.version,
    status: l.status,
    needs: l.status === "paused" ? `Paused. ${l.pausedReason ?? ""}`.trim() : l.waiting ? `Waiting for you. ${askText(l.waiting.ask)}` : l.schedule?.active && l.schedule.problem ? `Didn’t start ${atText(l.schedule.problemAt ?? l.schedule.updatedAt, l.schedule.timeZone)}. ${l.schedule.problem}` : l.asking ? `Your AI is asking: ${l.asking}` : null,
    owner: { name: l.owner.name, slug: l.owner.slug, image: l.owner.image, person: l.owner.kind === "personal" },
    workspace: null,
    needsYou: l.needsYou,
    kpi: kpiView(l),
    apps: loopApps(l.def).map((s) => apps.get(s) ?? { slug: s, name: words(s), logo: null }),
    laps: l.lapCount,
    steps: l.def.steps.length,
    runs: l.schedule?.active ? scheduleText(l.schedule) : l.def.trigger.type === "interval" ? "Not scheduled" : runsText(l.def),
    plan: runsText(l.def),
    copies: l.copyCount,
    prompt: runPrompt(l.name, l.owner.slug, l.slug),
    publicUrl: publicLoopUrl(l.owner.slug, l.slug),
    publicPath: publicLoopPath(l.owner.slug, l.slug),
    copiedFrom: l.copiedFromName,
    updateAvailable: l.updateAvailable,
  };
}

export async function cardsOf(loops: LoopWithOwner[], organizationId?: string): Promise<LoopCardData[]> {
  const apps = await appInfo([...new Set(loops.flatMap((l) => loopApps(l.def)))], organizationId);
  return loops.map((l) => cardOf(l, apps));
}

// The cards with the workspace each loop belongs to, for the account's
// pages. One the reader can't open isn't named.
export function inWorkspaces(cards: LoopCardData[], loops: LoopWithOwner[], mine: UserWorkspace[]): LoopCardData[] {
  return cards.map((c) => {
    const id = loops.find((l) => l.id === c.id)?.workspaceId;
    const w = id ? mine.find((x) => x.workspaceId === id) : undefined;
    return w ? { ...c, workspace: { id: w.workspaceId, name: w.workspaceName, href: `${wsBase(w.organizationSlug, w.workspaceSlug)}/loops` } } : c;
  });
}

export type LoopStats = { loops: number; laps: number; lapsToday: number };
const NO_LOOPS: LoopStats = { loops: 0, laps: 0, lapsToday: 0 };

// How many loops and laps an account has, in all and per workspace. Laps are
// the loops' own totals, so a tile and the cards on its page add up.
export async function loopStats(organizationId: string): Promise<{ all: LoopStats; of: (workspaceId: string) => LoopStats }> {
  const [rows, today] = await Promise.all([
    db
      .select({ ws: loop.workspaceId, loops: sql<number>`count(*)::int`, laps: sql<number>`coalesce(sum(${loop.lapCount}), 0)::int` })
      .from(loop)
      .where(eq(loop.organizationId, organizationId))
      .groupBy(loop.workspaceId),
    db
      .select({ ws: loop.workspaceId, n: sql<number>`count(*)::int` })
      .from(loopLap)
      .innerJoin(loop, eq(loop.id, loopLap.loopId))
      .where(and(eq(loop.organizationId, organizationId), ne(loopLap.status, "abandoned"), gte(loopLap.startedAt, startOfToday())))
      .groupBy(loop.workspaceId),
  ]);
  const of = (ws: string | null): LoopStats => {
    const r = rows.find((x) => x.ws === ws);
    return r ? { loops: r.loops, laps: r.laps, lapsToday: today.find((x) => x.ws === ws)?.n ?? 0 } : NO_LOOPS;
  };
  const all = rows.reduce((a, r) => ({ loops: a.loops + r.loops, laps: a.laps + r.laps, lapsToday: a.lapsToday + of(r.ws).lapsToday }), NO_LOOPS);
  return { all, of };
}

// One lap as Activity shows it, beside the requests.
export type LapCard = { id: string; loop: string; slug: string; number: number; status: string; host: string | null; summary: string; at: string };

export type LapFilter = { limit: number; userIds?: string[]; agentClientIds?: string[]; connectionIds?: string[]; since?: Date };

// The newest laps that ran in these workspaces, the ones whose calls the
// reader sees in Activity.
export async function recentLaps(workspaceIds: string[], f: LapFilter): Promise<LapCard[]> {
  if (!workspaceIds.length || f.userIds?.length === 0) return [];
  const at = sql<Date>`coalesce(${loopLap.finishedAt}, ${loopLap.startedAt})`.mapWith(loopLap.startedAt);
  const rows = await db
    .select({
      id: loopLap.id,
      loop: loop.name,
      slug: loop.slug,
      number: loopLap.number,
      status: loopLap.status,
      agent: loopLap.agent,
      model: loopLap.model,
      clientId: oauthClient.clientId,
      clientName: oauthClient.clientName,
      summary: loopLap.summary,
      at,
    })
    .from(loopLap)
    .innerJoin(loop, eq(loop.id, loopLap.loopId))
    .leftJoin(oauthClient, eq(oauthClient.id, loopLap.oauthClientId))
    .where(
      and(
        inArray(loopLap.workspaceId, workspaceIds),
        ne(loopLap.status, "abandoned"),
        f.userIds ? inArray(loopLap.userId, f.userIds) : undefined,
        f.agentClientIds?.length ? inArray(loopLap.oauthClientId, f.agentClientIds) : undefined,
        f.connectionIds?.length ? inArray(loopLap.connectionId, f.connectionIds) : undefined,
        f.since ? gte(loopLap.startedAt, f.since) : undefined,
      ),
    )
    .orderBy(desc(at))
    .limit(f.limit);
  return rows.map((r) => ({
    id: r.id,
    loop: r.loop,
    slug: r.slug,
    number: r.number,
    status: r.status,
    host: r.agent ?? (r.clientId ? agentHost(r.clientId, r.clientName ?? "") : r.model),
    // The card shows three lines of it; the loop's Laps tab has it whole.
    summary: (r.summary ?? "").slice(0, 400),
    at: r.at.toISOString(),
  }));
}

// A public loop as a stranger may see it: never its owner's laps, pauses or
// questions, and never the KPI's number, which is the owner's own data.
export function asPublic(c: LoopCardData): LoopCardData {
  return { ...c, kpi: { name: c.kpi.name, value: null, change: null }, laps: 0, needs: null, needsYou: false, workspace: null, status: "active", copiedFrom: null, updateAvailable: null, runs: c.plan };
}

// Owners do everything. Members and admins of any of the account's
// workspaces may run, make and change loops, the same as through their AI.
// Sharing publicly and deleting stay with owners.
export async function loopRights(userId: string, acct: { organizationId: string; orgRole: string }): Promise<{ edit: boolean; own: boolean }> {
  const own = acct.orgRole === "owner";
  if (own) return { edit: true, own };
  const all = await listUserWorkspaces(userId);
  return { edit: all.some((w) => w.organizationId === acct.organizationId && w.wsRole !== "viewer"), own };
}

// The account's workspaces this person may put a loop in.
export async function loopWorkspaces(userId: string, organizationId: string): Promise<{ id: string; name: string }[]> {
  return (await listUserWorkspaces(userId)).filter((w) => w.organizationId === organizationId && w.wsRole !== "viewer").map((w) => ({ id: w.workspaceId, name: w.workspaceName }));
}

// What Zeqqat ran in these laps, for the Laps tab.
export async function lapRuns(lapIds: string[]): Promise<Map<string, { stepId: string; status: string; steps: StepReport[] }[]>> {
  const out = new Map<string, { stepId: string; status: string; steps: StepReport[] }[]>();
  if (!lapIds.length) return out;
  const runs = await db.select().from(workflowRun).where(inArray(workflowRun.lapId, lapIds)).orderBy(desc(workflowRun.startedAt));
  const rows = runs.length ? await db.select().from(workflowStepRun).where(inArray(workflowStepRun.runId, runs.map((r) => r.id))) : [];
  for (const r of runs) {
    const list = out.get(r.lapId) ?? [];
    // Newest run of each step only.
    if (list.some((x) => x.stepId === r.stepId)) continue;
    list.unshift({ stepId: r.stepId, status: r.status, steps: stepReports(r, rows.filter((x) => x.runId === r.id).sort((a, b) => a.position - b.position)) });
    out.set(r.lapId, list);
  }
  return out;
}

export function stepKinds(def: LoopDefinition): string {
  const n = (t: string) => def.steps.filter((s) => s.type === t).length;
  const parts = [
    [n("workflow"), "workflow", "workflows"],
    [n("ai"), "AI step", "AI steps"],
    [n("check"), "human check", "human checks"],
  ] as const;
  return parts.filter(([c]) => c > 0).map(([c, one, many]) => `${c} ${c === 1 ? one : many}`).join(", ");
}
