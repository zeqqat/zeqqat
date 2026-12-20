"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrgOwner } from "../guard";
import { catalogFor, catalogOrgIds } from "../catalog-owner";
import { keyHint } from "../key-hint";
import { checkMcpTarget, saveMcpApp } from "../mcp-app-save";
import {
  authorizeUrl,
  callbackUrl,
  discoverSignIn,
  McpOAuthError,
  newPkce,
  newState,
  PENDING_COOKIE,
  PENDING_MAX_AGE_S,
  registerClient,
  sealPending,
} from "../mcp-oauth";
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
    toApps: formData.get("next")?.toString() === "apps",
    values: { alias, mcpUrl: mcpUrlRaw, name: nameRaw },
  };
}

// Adds an app through its MCP server with a key pasted in the form.
export async function connectMcpAppAction(_prev: McpConnectState, formData: FormData): Promise<McpConnectState> {
  const { user, acct, ws } = await requireOrgOwner();
  const f = readForm(formData);
  const target = await checkMcpTarget({ catalogOrgIds: await catalogOrgIds(user.id, acct.organizationId), ...f });
  if ("error" in target) return { error: target.error, values: f.values };

  const result = await saveMcpApp({
    userId: user.id,
    acct,
    catalog: await catalogFor(user.id, acct, f.catalog),
    toWorkspace: f.toApps && ws ? ws : null,
    target,
    nameRaw: f.nameRaw,
    authorization: f.apiKey ? (/\s/.test(f.apiKey) ? f.apiKey : `Bearer ${f.apiKey}`) : "",
    secret: f.apiKey,
    hint: keyHint(f.apiKey),
  });
  if ("error" in result) return { error: result.error, values: f.values };
  revalidatePath("/", "layout");
  redirect(result.redirectTo);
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
    const server = await discoverSignIn(target.mcpUrl);
    const redirectUri = callbackUrl();
    const client = await registerClient(server, redirectUri);
    const pkce = newPkce();
    const state = newState();
    const jar = await cookies();
    jar.set(
      PENDING_COOKIE,
      sealPending({
        state,
        verifier: pkce.verifier,
        userId: user.id,
        organizationId: acct.organizationId,
        workspaceId: f.toApps && ws ? ws.workspaceId : null,
        alias: target.alias,
        mcpUrl: f.mcpUrlRaw,
        name: f.nameRaw,
        integrationId: f.integrationId,
        preset: f.presetSlug,
        catalog: f.catalog,
        appSlug: target.existing?.slug ?? target.preset?.slug ?? "",
        clientId: client.clientId,
        clientSecret: client.clientSecret,
        tokenEndpoint: server.tokenEndpoint,
        resource: server.resource,
        redirectUri,
        at: Date.now(),
      }),
      { httpOnly: true, secure: redirectUri.startsWith("https:"), sameSite: "lax", path: "/api/mcp-oauth", maxAge: PENDING_MAX_AGE_S },
    );
    to = authorizeUrl(server, { clientId: client.clientId, redirectUri, challenge: pkce.challenge, state });
  } catch (err) {
    if (err instanceof McpOAuthError || err instanceof ImportError) return { error: err.message, values: f.values };
    console.error("MCP sign-in start failed", err);
    return { error: `Couldn't start signing in with ${new URL(target.mcpUrl).host}. Try again, or use an API key.`, values: f.values };
  }
  redirect(to);
}
