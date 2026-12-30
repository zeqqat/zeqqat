// The official catalog: the integrations Zeqqat offers out of the box,
// owned by the @zeqqat organization and bundled in the repo under
// catalog/<slug>/ (spec, hand-assigned kinds, manifest). Imported on
// startup and before an instance is added, so every install (hosted or
// self-hosted) has the full catalog with no manual step.
//
// `zeqqat` is a reserved name (lib/username.ts), so nobody can sign up as
// it or create it; the org is only ever created here.
//
// Who owns it depends on the edition:
// - cloud (zeqqat.com): the operator, i.e. the owner of the org that held
//   the official catalog before, otherwise the oldest user.
// - self-hosted: nobody. It is a system org with no owner and no members,
//   so no one on someone else's install ever holds @zeqqat. Installs that
//   gave it to their first user (before v0.2.2) have that taken back.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "../db";
import { connection, instance, integration, membership, organization, user, workspace, workspaceMember } from "../db/schema";
import { importSpec, moveIntegration, sha256, type ImportSummary, type Tx } from "./catalog-import";
import { edition } from "./edition";
import { newId } from "./id";
import type { KindMap } from "./importer/openapi";
import { youtubeOn, YOUTUBE_SLUG } from "./oauth-apps";
import { paid, STUDIO_SLUG } from "./paid/settings";

export const OFFICIAL_ORG_SLUG = "zeqqat";
const OFFICIAL_INTEGRATIONS = ["dokploy", "umami", "coolify", "openship", "github", "google_analytics", "search_console", "openrouter", "vercel_ai_gateway", "monid", "treg"];
// Only on a Zeqqat that takes payments (lib/paid/settings.ts), and on one with
// a Google client for YouTube (lib/oauth-apps.ts).
const officialIntegrations = () => [...OFFICIAL_INTEGRATIONS, ...(paid() ? [STUDIO_SLUG] : []), ...(youtubeOn() ? [YOUTUBE_SLUG] : [])];
const CATALOG_DIR = join(process.cwd(), "catalog");
// Any constant works; it only has to be the same for every replica.
const LOCK_KEY = 7_311_002_026;

type Manifest = {
  slug: string;
  name: string;
  nameFrom?: "operationId" | "path";
  sourceUrl: string | null;
  release: string | null;
  spec: string;
  kinds: string;
  summaries?: string;
  // Shown in the dashboard: a file under public/ (or a URL), and the API docs.
  logo?: string;
  docsUrl?: string;
  // The app is reached through its own MCP server, at this path of the
  // address the person gives (lib/mcp-app-save.ts connects it).
  mcpPath?: string;
};

type KindsFile = { specSha256?: string; kinds: KindMap };

// Self-hosted: make sure nobody owns or belongs to @zeqqat. Skipped (with a
// warning) if someone already put instances or connections in its
// workspaces, since taking it back would lock them out of their own keys.
async function releaseSystemOrg(tx: Tx, orgId: string, ownerUserId: string | null) {
  const wsIds = (await tx.select({ id: workspace.id }).from(workspace).where(eq(workspace.organizationId, orgId))).map((w) => w.id);
  const [hasMembers] = await tx.select({ id: membership.id }).from(membership).where(eq(membership.organizationId, orgId)).limit(1);
  const [hasWsMembers] = wsIds.length
    ? await tx.select({ id: workspaceMember.workspaceId }).from(workspaceMember).where(inArray(workspaceMember.workspaceId, wsIds)).limit(1)
    : [];
  if (!ownerUserId && !hasMembers && !hasWsMembers) return;

  if (wsIds.length) {
    const [inst] = await tx.select({ id: instance.id }).from(instance).where(eq(instance.organizationId, orgId)).limit(1);
    const [conn] = await tx.select({ id: connection.id }).from(connection).where(inArray(connection.workspaceId, wsIds)).limit(1);
    if (inst || conn) {
      console.warn(
        `[zeqqat] @${OFFICIAL_ORG_SLUG} has instances or connections in its workspace, so its members were kept. ` +
          `Transfer that workspace to your own organization, then restart to make @${OFFICIAL_ORG_SLUG} a system org.`,
      );
      return;
    }
    await tx.delete(workspaceMember).where(inArray(workspaceMember.workspaceId, wsIds));
  }
  await tx.delete(membership).where(eq(membership.organizationId, orgId));
  await tx.update(organization).set({ ownerUserId: null }).where(eq(organization.id, orgId));
  console.log(`[zeqqat] @${OFFICIAL_ORG_SLUG} is now a system org with no owner or members`);
}

async function ensureOfficialOrg(tx: Tx): Promise<string | null> {
  const selfHosted = edition() !== "cloud";
  const found = await tx.query.organization.findFirst({ where: eq(organization.slug, OFFICIAL_ORG_SLUG) });
  if (found) {
    if (selfHosted) await releaseSystemOrg(tx, found.id, found.ownerUserId);
    return found.id;
  }

  if (selfHosted) {
    const orgId = newId();
    await tx.insert(organization).values({
      id: orgId,
      slug: OFFICIAL_ORG_SLUG,
      displayName: "Zeqqat",
      kind: "organization",
      ownerUserId: null,
    });
    console.log(`[zeqqat] created the @${OFFICIAL_ORG_SLUG} system organization for the official catalog`);
    return orgId;
  }

  const [previous] = await tx
    .select({ ownerUserId: organization.ownerUserId })
    .from(integration)
    .innerJoin(organization, eq(organization.id, integration.organizationId))
    .where(eq(integration.official, true))
    .orderBy(asc(integration.createdAt))
    .limit(1);
  const ownerUserId =
    previous?.ownerUserId ??
    (await tx.select({ id: user.id }).from(user).orderBy(asc(user.createdAt)).limit(1))[0]?.id;
  if (!ownerUserId) return null; // no users yet; the next sync creates it

  const orgId = newId();
  await tx.insert(organization).values({
    id: orgId,
    slug: OFFICIAL_ORG_SLUG,
    displayName: "Zeqqat",
    kind: "organization",
    ownerUserId,
  });
  await tx.insert(membership).values({ id: newId(), userId: ownerUserId, organizationId: orgId, role: "owner" });
  console.log(`[zeqqat] created the @${OFFICIAL_ORG_SLUG} organization for the official catalog`);
  return orgId;
}

// If another org holds the official copy of this integration (the Dokploy
// catalog seeded before @zeqqat existed), move it to @zeqqat with its ids,
// so instances, policies and call logs stay attached. Then make sure
// @zeqqat's copy is the only one marked official.
async function adoptOfficialCopy(tx: Tx, orgId: string, slug: string) {
  const own = await tx.query.integration.findFirst({
    where: and(eq(integration.organizationId, orgId), eq(integration.slug, slug)),
  });
  if (!own) {
    const other = await tx.query.integration.findFirst({
      where: and(eq(integration.slug, slug), eq(integration.official, true), ne(integration.organizationId, orgId)),
      orderBy: asc(integration.createdAt),
    });
    if (other) {
      await moveIntegration(tx, other.id, orgId);
      console.log(`[zeqqat] moved the official ${slug} catalog to @${OFFICIAL_ORG_SLUG}`);
    }
  }
  await tx
    .update(integration)
    .set({ official: false })
    .where(and(eq(integration.slug, slug), eq(integration.official, true), ne(integration.organizationId, orgId)));
}

async function loadBundled(slug: string) {
  const dir = join(CATALOG_DIR, slug);
  const manifest = JSON.parse(await readFile(join(dir, "manifest.json"), "utf8")) as Manifest;
  const rawSpec = await readFile(join(dir, manifest.spec), "utf8");
  const kindsFile = JSON.parse(await readFile(join(dir, manifest.kinds), "utf8")) as KindsFile;
  const summaries = manifest.summaries
    ? (JSON.parse(await readFile(join(dir, manifest.summaries), "utf8")) as { summaries: Record<string, string> }).summaries
    : undefined;
  return { manifest, rawSpec, kindsFile, summaries };
}

export async function syncOfficialCatalog(): Promise<ImportSummary[]> {
  const bundles = await Promise.all(officialIntegrations().map(loadBundled));
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
    const orgId = await ensureOfficialOrg(tx);
    if (!orgId) {
      console.log("[zeqqat] no users yet; the official catalog is imported once someone signs up");
      return [];
    }
    const results: ImportSummary[] = [];
    for (const { manifest, rawSpec, kindsFile, summaries } of bundles) {
      if (kindsFile.specSha256 && kindsFile.specSha256 !== sha256(rawSpec)) {
        console.warn(`[zeqqat] ${manifest.slug}: kinds.json was reviewed against a different spec; check new endpoints`);
      }
      await adoptOfficialCopy(tx, orgId, manifest.slug);
      const s = await importSpec(tx, {
        organizationId: orgId,
        orgSlug: OFFICIAL_ORG_SLUG,
        integrationSlug: manifest.slug,
        integrationName: manifest.name,
        official: true,
        rawSpec,
        sourceUrl: manifest.sourceUrl,
        release: manifest.release,
        kinds: kindsFile.kinds,
        summaries,
        nameFrom: manifest.nameFrom,
      });
      if (manifest.logo || manifest.docsUrl || manifest.mcpPath) {
        await tx
          .update(integration)
          .set({ logoUrl: manifest.logo ?? null, docsUrl: manifest.docsUrl ?? null, mcpPath: manifest.mcpPath ?? null })
          .where(eq(integration.id, s.integrationId));
      }
      console.log(
        `[zeqqat] official catalog @${OFFICIAL_ORG_SLUG}/${manifest.slug}: ${s.endpoints} endpoints` +
          ` (${s.added} new, ${s.removed} removed${s.newSnapshot ? ", new spec snapshot" : ""})` +
          (s.unclassified.length ? `; ${s.unclassified.length} without a kind (set to delete)` : ""),
      );
      for (const w of s.warnings) console.warn(`[zeqqat] ${manifest.slug} import: ${w}`);
      results.push(s);
    }
    return results;
  });
}

// Startup entry point: logs instead of throwing, like runMigrations, so a
// bad catalog never crash-loops the server. Set ZEQQAT_CATALOG_SYNC=0 to skip.
export async function syncOfficialCatalogOnStartup() {
  if (process.env.ZEQQAT_CATALOG_SYNC === "0" || !process.env.DATABASE_URL) return;
  try {
    await syncOfficialCatalog();
  } catch (err) {
    console.error("[zeqqat] official catalog sync failed:", err);
  }
}
