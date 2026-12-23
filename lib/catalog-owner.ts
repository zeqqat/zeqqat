import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { db } from "../db";
import { apiEndpoint, integration, integrationApiSpecSnapshot, organization } from "../db/schema";
import { MCP_PRESETS } from "./app-presets";
import { edition } from "./edition";
import { OFFICIAL_ORG_SLUG } from "./official-catalog";

// Whose catalog a new app's tools go into. Normally the account adding it
// (@<account>/<slug>). On zeqqat.com, apps the operator (the owner of
// @zeqqat) adds from their personal account go into @zeqqat's catalog by
// default, like the bundled ones: Zeqqat's own integrations live under the
// Zeqqat org, never under a person's name. The instance (address and key)
// still belongs to the account. The forms let the operator keep one under
// their own name instead (a private tool, for example). Self-hosted
// installs never do this: there @zeqqat has no owner.

export type CatalogOwner = { organizationId: string; organizationSlug: string };

// @zeqqat, when this user owns it and is adding from their personal account.
export async function zeqqatCatalogFor(userId: string, accountOrgId: string): Promise<CatalogOwner | null> {
  if (edition() !== "cloud") return null;
  const [zq, acct] = await Promise.all([
    db.query.organization.findFirst({ where: eq(organization.slug, OFFICIAL_ORG_SLUG) }),
    db.query.organization.findFirst({ where: eq(organization.id, accountOrgId) }),
  ]);
  if (!zq || !acct || zq.ownerUserId !== userId) return null;
  if (acct.kind !== "personal" || acct.ownerUserId !== userId) return null;
  return { organizationId: zq.id, organizationSlug: zq.slug };
}

// The form's choice: "account" keeps it under the account, anything else
// (the default) uses @zeqqat when this user may.
export async function catalogFor(userId: string, acct: CatalogOwner, choice: string | null | undefined): Promise<CatalogOwner> {
  if (choice === "account") return acct;
  return (await zeqqatCatalogFor(userId, acct.organizationId)) ?? acct;
}

// Catalogs whose apps this account may connect besides the official ones.
export async function catalogOrgIds(userId: string, accountOrgId: string): Promise<string[]> {
  const zq = await zeqqatCatalogFor(userId, accountOrgId);
  return zq ? [accountOrgId, zq.organizationId] : [accountOrgId];
}

// Moves an app's tools from one catalog to another, keeping its id, so its
// instances, MCP URLs, policies and past calls keep pointing at it. Only its
// name changes (@from/slug becomes @to/slug).
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function moveIntegration(tx: Tx, integrationId: string, toOrganizationId: string) {
  await tx.update(integration).set({ organizationId: toOrganizationId }).where(eq(integration.id, integrationId));
  await tx.update(apiEndpoint).set({ organizationId: toOrganizationId }).where(eq(apiEndpoint.integrationId, integrationId));
  await tx
    .update(integrationApiSpecSnapshot)
    .set({ organizationId: toOrganizationId })
    .where(eq(integrationApiSpecSnapshot.integrationId, integrationId));
}

// On zeqqat.com: apps Zeqqat offers through their MCP link (OpenSEO,
// PostHog) that the operator added under their own name before the rule
// above move into @zeqqat. Runs on start; a no-op once done and on
// self-hosted installs.
export async function adoptOperatorPresetApps(): Promise<string[]> {
  if (edition() !== "cloud" || !process.env.DATABASE_URL) return [];
  const zq = await db.query.organization.findFirst({ where: eq(organization.slug, OFFICIAL_ORG_SLUG) });
  if (!zq?.ownerUserId) return [];
  const personal = await db.query.organization.findFirst({
    where: and(eq(organization.ownerUserId, zq.ownerUserId), eq(organization.kind, "personal")),
  });
  if (!personal) return [];
  const slugs = MCP_PRESETS.map((p) => p.slug);
  const [theirs, ours] = await Promise.all([
    db.select().from(integration).where(and(eq(integration.organizationId, personal.id), inArray(integration.slug, slugs))),
    db.select({ slug: integration.slug }).from(integration).where(and(eq(integration.organizationId, zq.id), inArray(integration.slug, slugs))),
  ]);
  const moved: string[] = [];
  for (const i of theirs) {
    if (!i.mcpPath || ours.some((o) => o.slug === i.slug)) continue;
    await db.transaction((tx) => moveIntegration(tx, i.id, zq.id));
    console.log(`[zeqqat] moved @${personal.slug}/${i.slug} to @${zq.slug}/${i.slug}`);
    moved.push(i.slug);
  }
  return moved;
}

// Gives tools already in a catalog the kinds lib/app-presets.ts says, for
// apps connected before it did. Runs on start; a no-op once done. A kind the
// publisher set by hand stays.
export async function applyPresetKinds(): Promise<number> {
  if (!process.env.DATABASE_URL) return 0;
  let changed = 0;
  for (const p of MCP_PRESETS) {
    if (!p.kinds) continue;
    const apps = await db.select({ id: integration.id }).from(integration).where(and(eq(integration.slug, p.slug), isNotNull(integration.mcpPath)));
    if (!apps.length) continue;
    for (const [name, kind] of Object.entries(p.kinds)) {
      const rows = await db
        .update(apiEndpoint)
        .set({ kind })
        .where(and(inArray(apiEndpoint.integrationId, apps.map((a) => a.id)), eq(apiEndpoint.name, name), eq(apiEndpoint.kindSource, "spec"), ne(apiEndpoint.kind, kind)))
        .returning({ id: apiEndpoint.id });
      changed += rows.length;
    }
  }
  if (changed) console.log(`[zeqqat] corrected what ${changed} app tools count as`);
  return changed;
}
