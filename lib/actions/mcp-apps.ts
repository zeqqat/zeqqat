"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgOwner } from "../guard";
import { catalogFor, catalogOrgIds } from "../catalog-owner";
import { nextOf, savedPage, workspaceFor } from "../connect-place";
import { keyHint } from "../key-hint";
import { checkMcpTarget, saveMcpApp } from "../mcp-app-save";
import { McpOAuthError } from "../mcp-oauth";
import { startMcpSignIn } from "../sign-in-start";
import { ImportError } from "../spec-import";

export type McpConnectState = { error?: string; values?: { alias: string; mcpUrl: string; name: string } };

function readForm(formData: FormData) {
  const alias = (formData.get("alias")?.toString() ?? "").trim().toLowerCase();
  const mcpUrlRaw = (formData.get("mcp_url")?.toString() ?? "").trim();
  const nameRaw = (formData.get("name")?.toString() ?? "").trim();
  return {
    alias,
    mcpUrlRaw,
    nameRaw,
    apiKey: (formData.get("api_key")?.toString() ?? "").trim(),
    integrationId: formData.get("integration_id")?.toString() ?? "",
    presetSlug: formData.get("preset")?.toString() ?? "",
    // "zeqqat" or "account": whose catalog a new app goes into (lib/catalog-owner.ts).
    catalog: formData.get("catalog")?.toString() ?? "",
    next: nextOf(formData),
    values: { alias, mcpUrl: mcpUrlRaw, name: nameRaw },
  };
}

// Adds an app through its MCP server with a key pasted in the form.
export async function connectMcpAppAction(_prev: McpConnectState, formData: FormData): Promise<McpConnectState> {
  const { user, acct, ws } = await requireOrgOwner();
  const f = readForm(formData);
  const target = await checkMcpTarget({ catalogOrgIds: await catalogOrgIds(user.id, acct.organizationId), ...f });
  if ("error" in target) return { error: target.error, values: f.values };

  const toWorkspace = workspaceFor(f.next, ws);
  const result = await saveMcpApp({
    userId: user.id,
    acct,
    catalog: await catalogFor(user.id, acct, f.catalog),
    toWorkspace,
    target,
    nameRaw: f.nameRaw,
    authorization: f.apiKey ? (/\s/.test(f.apiKey) ? f.apiKey : `Bearer ${f.apiKey}`) : "",
    secret: f.apiKey,
    hint: keyHint(f.apiKey),
  });
  if ("error" in result) return { error: result.error, values: f.values };
  revalidatePath("/", "layout");
  redirect(savedPage(f.next, acct, toWorkspace, target.alias));
}

// Adds an app by signing in with it instead of pasting a key: finds the
// app's sign-in from its MCP link (its cloud or a self-hosted install),
// registers Zeqqat there, and sends the person to sign in. They come back
// to /api/mcp-oauth/callback, which saves the app like the key path does.
export async function startMcpSignInAction(_prev: McpConnectState, formData: FormData): Promise<McpConnectState> {
  const { user, acct, ws } = await requireOrgOwner();
  const f = readForm(formData);
  const target = await checkMcpTarget({ catalogOrgIds: await catalogOrgIds(user.id, acct.organizationId), ...f });
  if ("error" in target) return { error: target.error, values: f.values };

  let to: string;
  try {
    to = await startMcpSignIn(target.mcpUrl, {
      userId: user.id,
      organizationId: acct.organizationId,
      workspaceId: workspaceFor(f.next, ws)?.workspaceId ?? null,
      next: f.next,
      alias: target.alias,
      mcpUrl: f.mcpUrlRaw,
      name: f.nameRaw,
      integrationId: f.integrationId,
      preset: f.presetSlug,
      catalog: f.catalog,
      appSlug: target.existing?.slug ?? target.preset?.slug ?? "",
    });
  } catch (err) {
    if (err instanceof McpOAuthError || err instanceof ImportError) return { error: err.message, values: f.values };
    console.error("MCP sign-in start failed", err);
    return { error: `Couldn't start signing in with ${new URL(target.mcpUrl).host}. Try again, or use an API key.`, values: f.values };
  }
  redirect(to);
}
