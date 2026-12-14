"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "../../db";
import { instance, integration } from "../../db/schema";
import { MCP_PRESETS } from "../app-presets";
import { importSpec } from "../catalog-import";
import { primaryConnection } from "../connections";
import { encryptCredential } from "../crypto";
import { accountHref, hrefIn, requireOrgOwner } from "../guard";
import { newId } from "../id";
import { giveInstance } from "../instance-ops";
import { keyHint } from "../key-hint";
import { listMcpTools, McpError, mcpKinds, mcpToolsToOpenApi, openMcpSession, splitMcpUrl } from "../mcp-proxy";
import { checkHost, ImportError } from "../spec-import";
import { normalizeSlug } from "../username";

export type McpConnectState = { error?: string; values?: { alias: string; mcpUrl: string; name: string } };

const ALIAS = /^[a-z0-9][a-z0-9_-]{0,39}$/;

function pgCode(err: unknown) {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
}

// Adds an app through its MCP server: lists the server's tools with the
// key (which also proves the link and the key work), puts them in the
// account's own catalog as @<account>/<slug>, then saves the instance.
// Connecting another instance lists the tools again, so the catalog follows
// the server.
export async function connectMcpAppAction(_prev: McpConnectState, formData: FormData): Promise<McpConnectState> {
  const { user, acct, ws } = await requireOrgOwner();
  const toWorkspace = formData.get("next")?.toString() === "apps" && ws ? ws : null;

  const alias = (formData.get("alias")?.toString() ?? "").trim().toLowerCase();
  const mcpUrlRaw = (formData.get("mcp_url")?.toString() ?? "").trim();
  const apiKey = (formData.get("api_key")?.toString() ?? "").trim();
  const nameRaw = (formData.get("name")?.toString() ?? "").trim();
  const values = { alias, mcpUrl: mcpUrlRaw, name: nameRaw };

  // Which app: one already in this account's catalog, a preset (OpenSEO),
  // or a new one named from the form or the server.
  const integrationId = formData.get("integration_id")?.toString() ?? "";
  const presetSlug = formData.get("preset")?.toString() ?? "";
  const existingById = integrationId
    ? await db.query.integration.findFirst({
        where: and(eq(integration.id, integrationId), eq(integration.organizationId, acct.organizationId)),
      })
    : undefined;
  if (integrationId && (!existingById || !existingById.mcpPath)) return { error: "That app isn't in this account's catalog.", values };
  const preset = MCP_PRESETS.find((p) => p.slug === (existingById?.slug ?? presetSlug));

  if (!alias || !mcpUrlRaw) return { error: "Fill in the name and the MCP link.", values };
  if (!ALIAS.test(alias)) {
    return { error: "Use lowercase letters, numbers, dashes or underscores for the name, for example production.", values };
  }

  let baseUrl: string;
  let mcpPath: string;
  try {
    const url = new URL(mcpUrlRaw);
    await checkHost(url);
    ({ baseUrl, mcpPath } = splitMcpUrl(mcpUrlRaw, existingById?.mcpPath ?? preset?.mcpPath ?? "/"));
  } catch (err) {
    return { error: err instanceof ImportError ? err.message : "That link isn't valid. Include https://.", values };
  }

  const headers = new Headers({ "user-agent": "Zeqqat" });
  if (apiKey) headers.set("authorization", /\s/.test(apiKey) ? apiKey : `Bearer ${apiKey}`);
  let tools;
  let serverInfo;
  try {
    const session = await openMcpSession(`${baseUrl}${mcpPath}`, headers);
    serverInfo = session.serverInfo;
    tools = await listMcpTools(session);
  } catch (err) {
    if (err instanceof McpError) return { error: err.message, values };
    return { error: `Couldn't reach ${new URL(baseUrl).host}. Check the MCP link.`, values };
  }
  if (tools.length === 0) return { error: "That MCP server lists no tools for this key.", values };

  const name = (existingById?.name ?? preset?.name ?? (nameRaw || serverInfo.title || serverInfo.name || new URL(baseUrl).hostname)).slice(0, 80);
  const slug = existingById?.slug ?? preset?.slug ?? normalizeSlug(nameRaw || serverInfo.name || serverInfo.title || new URL(baseUrl).hostname.split(".")[0]);
  if (slug.length < 2) return { error: "Couldn't make a short name for this app. Fill in its name.", values };

  const sameSlug = await db.query.integration.findFirst({
    where: and(eq(integration.organizationId, acct.organizationId), eq(integration.slug, slug)),
  });
  if (sameSlug && !sameSlug.mcpPath) {
    return { error: `This account already has an app called ${slug} from an OpenAPI spec. Give this one another name.`, values };
  }

  const doc = mcpToolsToOpenApi(tools, { title: name, version: serverInfo.version, mcpPath });
  const instanceId = newId();
  try {
    await db.transaction(async (tx) => {
      const s = await importSpec(tx, {
        organizationId: acct.organizationId,
        orgSlug: acct.organizationSlug,
        integrationSlug: slug,
        integrationName: sameSlug?.name ?? name,
        official: false,
        rawSpec: JSON.stringify(doc),
        sourceUrl: `${baseUrl}${mcpPath}`,
        release: serverInfo.version ?? null,
        kinds: mcpKinds(tools),
        nameFrom: "operationId",
      });
      await tx
        .update(integration)
        .set({
          mcpPath,
          specUrl: `${baseUrl}${mcpPath}`,
          defaultBaseUrl: `${baseUrl}${mcpPath}`,
          logoUrl: sameSlug?.logoUrl ?? preset?.logo ?? null,
          docsUrl: sameSlug?.docsUrl ?? preset?.docsUrl ?? null,
        })
        .where(eq(integration.id, s.integrationId));
      await tx.insert(instance).values({
        id: instanceId,
        organizationId: acct.organizationId,
        integrationId: s.integrationId,
        alias,
        baseUrl,
        credential: encryptCredential(apiKey),
        keyHint: keyHint(apiKey),
        lastValidatedAt: new Date(),
        lastVersion: serverInfo.version ?? null,
        lastStatus: "ok",
        createdByUserId: user.id,
      });
      if (toWorkspace) await giveInstance(tx, toWorkspace.workspaceId, instanceId);
    });
    if (toWorkspace) await primaryConnection(toWorkspace, user.id);
  } catch (err) {
    if (pgCode(err) === "23505") return { error: `You already have an instance called "${alias}". Pick another name.`, values };
    // Show the form again with a message, not an error page, so the person
    // knows nothing was saved.
    console.error("connect MCP app failed", err);
    return { error: `Zeqqat listed ${tools.length} tools but couldn't save them. Nothing was saved; try again in a minute.`, values };
  }

  revalidatePath("/", "layout");
  const base = toWorkspace ? hrefIn(toWorkspace) : accountHref(acct);
  redirect(`${base}/apps?connected=${encodeURIComponent(alias)}`);
}
