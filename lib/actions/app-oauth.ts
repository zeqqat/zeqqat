"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { instance, integration } from "../../db/schema";
import { requireOrgOwner } from "../guard";
import { newPkce, newState } from "../mcp-oauth";
import { appCallbackUrl, OAUTH_APPS, oauthClient } from "../oauth-apps";
import { APP_PENDING_COOKIE, PENDING_MAX_AGE_S, sealAppPending } from "../app-oauth-pending";
import type { ConnectState } from "./instances";

const ALIAS = /^[a-z0-9][a-z0-9_-]{0,39}$/;

// Starts "Sign in with GitHub/Google" for an official app (lib/oauth-apps.ts).
// The person approves on the platform's page and comes back to
// /api/app-oauth/callback, which saves the instance with the token.
export async function startAppSignInAction(_prev: ConnectState, formData: FormData): Promise<ConnectState> {
  const { user, acct, ws } = await requireOrgOwner();
  const alias = (formData.get("alias")?.toString() ?? "").trim().toLowerCase();
  const integrationId = formData.get("integration_id")?.toString() ?? "";
  const values = { alias, baseUrl: "" };

  const integ = await db.query.integration.findFirst({ where: eq(integration.id, integrationId) });
  const app = integ?.official ? OAUTH_APPS[integ.slug] : undefined;
  if (!integ || !app) return { error: "That app can't be connected by signing in.", values };
  if (!ALIAS.test(alias)) {
    return { error: "Use lowercase letters, numbers, dashes or underscores for the name, for example production.", values };
  }
  const taken = await db.query.instance.findFirst({
    where: and(eq(instance.organizationId, acct.organizationId), eq(instance.integrationId, integ.id), eq(instance.alias, alias)),
  });
  if (taken) return { error: `This app already has an instance called "${alias}". Pick another name.`, values };
  const client = oauthClient(app.provider);
  if (!client) return { error: `Signing in with ${app.label} isn't set up on this Zeqqat yet.`, values };

  const redirectUri = appCallbackUrl();
  const state = newState();
  const pkce = app.pkce ? newPkce() : null;
  const jar = await cookies();
  jar.set(
    APP_PENDING_COOKIE,
    sealAppPending({
      state,
      verifier: pkce?.verifier ?? "",
      userId: user.id,
      organizationId: acct.organizationId,
      workspaceId: formData.get("next")?.toString() === "apps" && ws ? ws.workspaceId : null,
      alias,
      integrationId: integ.id,
      appSlug: app.slug,
      redirectUri,
      at: Date.now(),
    }),
    { httpOnly: true, secure: redirectUri.startsWith("https:"), sameSite: "lax", path: "/api/app-oauth", maxAge: PENDING_MAX_AGE_S },
  );

  const u = new URL(app.authorizeUrl);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", client.clientId);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("state", state);
  if (app.scopes.length) u.searchParams.set("scope", app.scopes.join(" "));
  if (pkce) {
    u.searchParams.set("code_challenge", pkce.challenge);
    u.searchParams.set("code_challenge_method", "S256");
  }
  for (const [k, v] of Object.entries(app.authorizeParams)) u.searchParams.set(k, v);
  redirect(u.toString());
}
