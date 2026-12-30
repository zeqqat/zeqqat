"use server";

import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { instance, integration } from "../../db/schema";
import { nextOf, workspaceFor } from "../connect-place";
import { requireOrgOwner } from "../guard";
import { OAUTH_APPS, YOUTUBE_SLUG, youtubeFor } from "../oauth-apps";
import { startAppSignIn } from "../sign-in-start";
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
  if (!integ || !app || (app.slug === YOUTUBE_SLUG && !youtubeFor(acct.organizationSlug))) return { error: "That app can't be connected by signing in.", values };
  if (!ALIAS.test(alias)) {
    return { error: "Use lowercase letters, numbers, dashes or underscores for the name, for example production.", values };
  }
  const taken = await db.query.instance.findFirst({
    where: and(eq(instance.organizationId, acct.organizationId), eq(instance.integrationId, integ.id), eq(instance.alias, alias)),
  });
  if (taken) return { error: `This app already has an instance called "${alias}". Pick another name.`, values };
  const next = nextOf(formData);
  const to = await startAppSignIn(app, {
    userId: user.id,
    organizationId: acct.organizationId,
    workspaceId: workspaceFor(next, ws)?.workspaceId ?? null,
    next,
    alias,
    integrationId: integ.id,
  });
  if (!to) return { error: `Signing in with ${app.label} isn't set up on this Zeqqat yet.`, values };
  redirect(to);
}
