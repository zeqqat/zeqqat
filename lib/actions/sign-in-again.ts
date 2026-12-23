"use server";

import { redirect } from "next/navigation";
import { requireOrgOwner } from "../guard";
import { McpOAuthError } from "../mcp-oauth";
import { signInInstance } from "../sign-in-again";
import { startAppSignIn, startMcpSignIn } from "../sign-in-start";
import { ImportError } from "../spec-import";

export type SignInAgainState = { error?: string };

// "Sign in again" on an instance's Manage tab, for the account's owners (the
// same people who add, replace and remove keys). They come back through the
// app's usual callback, which puts the new sign-in on this instance
// (lib/sign-in-again.ts) and returns to its Manage tab.
export async function signInAgainAction(_prev: SignInAgainState, formData: FormData): Promise<SignInAgainState> {
  const { user, acct, ws } = await requireOrgOwner();
  const inst = await signInInstance(acct.organizationId, formData.get("instance_id")?.toString() ?? "");
  if (!inst) return { error: "This one isn't connected by signing in." };
  const who = {
    userId: user.id,
    organizationId: acct.organizationId,
    // Which page to come back to: the account's or the workspace's.
    workspaceId: formData.get("base")?.toString() === "account" || !ws ? null : ws.workspaceId,
    alias: inst.alias,
    integrationId: inst.integrationId,
    instanceId: inst.id,
  };

  let to: string | null;
  try {
    to =
      inst.by === "app"
        ? await startAppSignIn(inst.app, { ...who, anyAccount: formData.get("any_account")?.toString() === "1" })
        : await startMcpSignIn(inst.mcpUrl, { ...who, mcpUrl: inst.mcpUrl, name: "", preset: "", appSlug: inst.appSlug });
  } catch (err) {
    if (err instanceof McpOAuthError || err instanceof ImportError) return { error: err.message };
    console.error("sign in again: start failed", err);
    return { error: `Couldn't start signing in with ${inst.appName}. Try again.` };
  }
  if (!to) return { error: `Signing in with ${inst.by === "app" ? inst.app.label : inst.appName} isn't set up on this Zeqqat yet.` };
  redirect(to);
}
