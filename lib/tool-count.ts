import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { apiEndpoint, integration, organization } from "../db/schema";
import { GRID_APPS } from "./app-grid";
import { OFFICIAL_ORG_SLUG } from "./official-catalog";

// How many tools the apps on the landing page bring, counted from the
// catalog, so it is right again after every import. Only the apps anyone can
// connect (lib/app-grid.ts). Asked at most every ten minutes; null when it
// can't be told, and then the page says nothing.
let last: { at: number; n: number } | null = null;

export async function catalogToolCount(): Promise<number | null> {
  if (last && Date.now() - last.at < 600_000) return last.n;
  try {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(apiEndpoint)
      .innerJoin(integration, eq(integration.id, apiEndpoint.integrationId))
      .innerJoin(organization, eq(organization.id, integration.organizationId))
      .where(
        and(
          eq(organization.slug, OFFICIAL_ORG_SLUG),
          inArray(
            integration.slug,
            GRID_APPS.map((a) => a.slug),
          ),
          isNull(apiEndpoint.removedAt),
        ),
      );
    if (!row?.n) return null;
    last = { at: Date.now(), n: row.n };
    return row.n;
  } catch (err) {
    console.error("[zeqqat] couldn't count the catalog's tools", err);
    return last?.n ?? null;
  }
}
