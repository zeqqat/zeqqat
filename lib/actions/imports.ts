"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { catalogFor } from "../catalog-owner";
import { nextOf } from "../connect-place";
import { accountHref, hrefIn, requireOrgOwner, requireOwner } from "../guard";
import { ImportError, importFromUrl } from "../spec-import";

export type ImportState = { error?: string; values?: { specUrl: string; docsUrl: string; name: string } };

// The dashboard's "Add an app" form. Same import as the zeqqat_import MCP
// tool and POST /api/integrations/import, under the account. The form says
// which page it's on: the account's (its owners) or a workspace's (its
// admins).
export async function importAppAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  let base: string;
  let account: { organizationId: string; organizationSlug: string };
  let canConnect: boolean;
  let userId: string;
  const next = nextOf(formData);
  if (next === "account") {
    const { user, acct } = await requireOrgOwner();
    [base, account, canConnect, userId] = [accountHref(acct), acct, true, user.id];
  } else {
    const { user, ws } = await requireOwner();
    [base, account, canConnect, userId] = [hrefIn(ws), ws, ws.orgRole === "owner", user.id];
  }
  // The operator's new apps go into @zeqqat unless they chose their own name (lib/catalog-owner.ts).
  const catalog = await catalogFor(userId, account, formData.get("catalog")?.toString());
  const values = {
    specUrl: (formData.get("spec_url")?.toString() ?? "").trim(),
    docsUrl: (formData.get("docs_url")?.toString() ?? "").trim(),
    name: (formData.get("name")?.toString() ?? "").trim(),
  };
  if (!values.specUrl) return { error: "Paste a link to the app's OpenAPI spec.", values };

  let slug: string;
  let tools: number;
  let updated: boolean;
  try {
    const r = await importFromUrl({
      organizationId: catalog.organizationId,
      orgSlug: catalog.organizationSlug,
      specUrl: values.specUrl,
      docsUrl: values.docsUrl || null,
      name: values.name || null,
    });
    slug = r.slug;
    tools = r.endpoints;
    updated = r.updated;
  } catch (err) {
    if (err instanceof ImportError) return { error: err.message, values };
    console.error("[zeqqat] import failed:", err);
    return { error: "The import failed. Check the link and try again.", values };
  }

  revalidatePath("/", "layout");
  const q = `tools=${tools}${updated ? "&updated=1" : ""}`;
  // Straight on to connecting it, for those who may.
  const pick = next === "overview" ? base : `${base}/apps/add`;
  redirect(canConnect ? `${pick}?app=${encodeURIComponent(slug)}&imported=1&${q}` : `${base}/apps?imported=${encodeURIComponent(slug)}&${q}`);
}
