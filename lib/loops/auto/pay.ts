import { and, eq, inArray, lt } from "drizzle-orm";
import { db } from "../../../db";
import { instance, integration, organization, paidWork } from "../../../db/schema";
import { inWorkspace } from "../../instance-scope";
import { instanceSecret } from "../../mcp-oauth";
import { balanceOf, finish, setAside } from "../../paid/ledger";
import { ADDRESS, dollars, paidFor, priceOf, type PaidSettings } from "../../paid/settings";
import type { PayWith } from "./schedule";

// Who pays for a lap's model: the person's own OpenRouter account, connected
// as an app, or their Zeqqat balance (lib/paid, where that is on). Either way
// the amounts kept are what the person pays, in millionths of a dollar.

export type Purse = {
  base: string;
  key: string;
  // What a call that cost the provider this much costs the person.
  price: (cost: number) => number;
};

// The OpenRouter accounts a workspace can use.
export async function openRouterAccounts(workspaceId: string): Promise<{ id: string; name: string; baseUrl: string }[]> {
  return db
    .select({ id: instance.id, name: instance.alias, baseUrl: instance.baseUrl })
    .from(instance)
    .innerJoin(integration, eq(integration.id, instance.integrationId))
    .innerJoin(organization, eq(organization.id, integration.organizationId))
    .where(and(inWorkspace(workspaceId), eq(integration.slug, "openrouter"), eq(organization.slug, "zeqqat")))
    .orderBy(instance.alias);
}

const price = (s: PaidSettings) => (cost: number) => priceOf(cost, "openrouter", s.margin);

export function creditsOn(orgSlug: string): boolean {
  return !!paidFor(orgSlug)?.keys.openrouter;
}

export async function purseFor(p: { payWith: PayWith; instanceId: string | null; workspaceId: string; orgSlug: string }): Promise<Purse | { no: string }> {
  if (p.payWith === "credits") {
    const s = paidFor(p.orgSlug);
    if (!s?.keys.openrouter) return { no: "Paying with Zeqqat credits is switched off here. Pick your own OpenRouter account instead." };
    return { base: ADDRESS.openrouter(), key: s.keys.openrouter, price: price(s) };
  }
  const own = p.instanceId ? (await openRouterAccounts(p.workspaceId)).find((a) => a.id === p.instanceId) : null;
  if (!own) return { no: "The OpenRouter account it pays with isn't connected to this workspace any more." };
  const [row] = await db.select({ id: instance.id, credential: instance.credential }).from(instance).where(eq(instance.id, own.id));
  try {
    return { base: own.baseUrl, key: await instanceSecret(row as Parameters<typeof instanceSecret>[0]), price: (cost) => cost };
  } catch {
    return { no: `Zeqqat couldn't use the key of "${own.name}". Connect OpenRouter again.` };
  }
}

// ---------- Zeqqat credits: set aside first, taken when the lap rests ----------

export async function holdFor(p: { organizationId: string; workspaceId: string; loopId: string; userId: string; title: string; model: string; amount: number }): Promise<{ workId: string } | { no: string }> {
  const w = await setAside({ organizationId: p.organizationId, workspaceId: p.workspaceId, instanceId: p.loopId, userId: p.userId, kind: "loop", title: p.title, provider: "openrouter", model: p.model, hold: p.amount });
  if (w) return { workId: w.id };
  const { available } = await balanceOf(p.organizationId);
  return { no: `A lap can cost up to ${dollars(p.amount)}, and your Zeqqat balance has ${dollars(available)}.` };
}

export async function settle(workId: string, charge: number): Promise<void> {
  await finish(workId, { status: "done", charge, cost: null, links: [], linksUntil: null });
}

// Money set aside for a lap that is gone (its loop was deleted meanwhile).
const LOST_MS = 6 * 3600_000;
export async function giveBackLost(openWork: string[]): Promise<void> {
  const rows = await db
    .select({ id: paidWork.id })
    .from(paidWork)
    .where(and(eq(paidWork.kind, "loop"), inArray(paidWork.status, ["starting", "working"]), lt(paidWork.createdAt, new Date(Date.now() - LOST_MS))))
    .limit(20);
  for (const r of rows) if (!openWork.includes(r.id)) await finish(r.id, { status: "failed", error: "This lap is gone, so nothing was taken for it." });
}
