import { and, eq, ne } from "drizzle-orm";
import { db } from "../db";
import { instance, integration, organization } from "../db/schema";
import { CONNECT_HINTS } from "./app-presets";
import { decryptCredential, encryptCredential, type EncryptedCredential } from "./crypto";
import { listMcpTools, McpError, openMcpSession } from "./mcp-proxy";
import { decodeOAuthCredential, encodeOAuthCredential, SIGNED_OUT, signInRefused, type OAuthCredential } from "./mcp-oauth";
import { isOtherAccount, lookAtAccount } from "./oauth-account";
import { oauthAppFor, YOUTUBE_SLUG, type OAuthApp } from "./oauth-apps";

// Signing in again on an instance whose sign-in ran out or was revoked. Only
// the credential in its row changes, so the instance keeps its id, and with
// it its name, workspaces, MCP URLs, policies, loops and past calls.

type SignInInstance = { id: string; alias: string; organizationId: string; integrationId: string; appSlug: string; appName: string } & (
  | { by: "app"; app: OAuthApp }
  | { by: "mcp"; mcpUrl: string }
);

// The account's instance, when it is one that was signed in to; null for
// any other (a pasted key, a server on someone's computer).
export async function signInInstance(organizationId: string, instanceId: string): Promise<SignInInstance | null> {
  if (!/^[0-9a-f-]{36}$/i.test(instanceId)) return null;
  const [row] = await db
    .select({
      id: instance.id,
      alias: instance.alias,
      baseUrl: instance.baseUrl,
      credential: instance.credential,
      integrationId: instance.integrationId,
      appSlug: integration.slug,
      appName: integration.name,
      official: integration.official,
      mcpPath: integration.mcpPath,
      catalog: organization.slug,
    })
    .from(instance)
    .innerJoin(integration, eq(integration.id, instance.integrationId))
    .innerJoin(organization, eq(organization.id, integration.organizationId))
    .where(and(eq(instance.id, instanceId), eq(instance.organizationId, organizationId)))
    .limit(1);
  const credential = row && decodeOAuthCredential(decryptCredential(row.credential));
  if (!credential) return null;
  const base = { id: row.id, alias: row.alias, organizationId, integrationId: row.integrationId, appSlug: row.appSlug, appName: row.appName };
  if (credential.provider) {
    const app = oauthAppFor(row.catalog, row.appSlug, row.official);
    return app ? { ...base, by: "app", app } : null;
  }
  return row.mcpPath ? { ...base, by: "mcp", mcpUrl: `${row.baseUrl}${row.mcpPath}` } : null;
}

// What an instance's Manage tab shows of its sign-in; null for a pasted key.
// `as`: the account's name, where the sign-in is for one (a YouTube channel).
export type SignInView = { with: string; takesKey: boolean; as?: string };
export function signInView(credential: EncryptedCredential, appSlug: string, appName: string): SignInView | null {
  const c = decodeOAuthCredential(decryptCredential(credential));
  if (!c) return null;
  const google = c.provider === "google" || c.provider === "youtube";
  const label = google ? "Google" : c.provider === "github" ? "GitHub" : appName;
  // Google's apps can only be signed in to.
  return { with: label, takesKey: !google && CONNECT_HINTS[appSlug]?.keyLabel !== "", ...(c.accountName ? { as: c.accountName } : {}) };
}

// A second YouTube connection is for a second channel. Google's page lists the
// person before their other channels, so it's easy to come back with the one
// that is already connected; a video would then go to the wrong channel under
// the other one's name. Which instance has this channel already?
export async function channelTakenBy(p: {
  organizationId: string;
  integrationId: string;
  appSlug: string;
  account: string[] | undefined;
  except?: string;
}): Promise<string | null> {
  if (p.appSlug !== YOUTUBE_SLUG || !p.account?.length) return null;
  const rows = await db
    .select({ alias: instance.alias, credential: instance.credential })
    .from(instance)
    .where(
      and(
        eq(instance.organizationId, p.organizationId),
        eq(instance.integrationId, p.integrationId),
        ...(p.except ? [ne(instance.id, p.except)] : []),
      ),
    );
  for (const row of rows) {
    let has: string[] | undefined;
    try {
      has = decodeOAuthCredential(decryptCredential(row.credential))?.account;
    } catch {
      continue; // one that can't be read any more doesn't stop another
    }
    if (has?.some((id) => p.account?.includes(id))) return row.alias;
  }
  return null;
}

export type SignInAgainResult = "again" | "other" | "same_channel" | "failed";

// Puts the new sign-in on the instance. "other": it belongs to a different
// account than the one before, so nothing was saved; the person can say
// that's what they want. "same_channel": another connection has it already.
export async function saveSignInAgain(
  inst: SignInInstance,
  credential: OAuthCredential,
  p: { anyAccount: boolean },
): Promise<SignInAgainResult> {
  const next = { ...credential };
  if (inst.by === "app") {
    const look = await lookAtAccount(inst.appSlug, credential.accessToken);
    if (look.status === "refused") return "failed";
    if (look.status === "ok") {
      next.account = look.ids;
      next.accountName = look.name;
    }
    const [row] = await db.select({ credential: instance.credential }).from(instance).where(eq(instance.id, inst.id));
    const before = row ? decodeOAuthCredential(decryptCredential(row.credential))?.account : undefined;
    const other = isOtherAccount(before, next.account);
    // Changing what it's connected to, never to what another one has. Signing
    // in again with the same channel as before stays allowed.
    if (p.anyAccount || other) {
      const taken = await channelTakenBy({
        organizationId: inst.organizationId,
        integrationId: inst.integrationId,
        appSlug: inst.appSlug,
        account: next.account,
        except: inst.id,
      });
      if (taken) return "same_channel";
    }
    if (!p.anyAccount && other) return "other";
  } else {
    const headers = new Headers({ "user-agent": "Zeqqat", authorization: `Bearer ${credential.accessToken}` });
    try {
      await listMcpTools(await openMcpSession(inst.mcpUrl, headers));
    } catch (err) {
      console.error("Sign in again: the MCP server refused the new sign-in", err instanceof Error ? err.message : err);
      return "failed";
    }
  }
  const saved = await db
    .update(instance)
    .set({
      credential: encryptCredential(encodeOAuthCredential(next)),
      keyHint: { start: "", end: "" },
      lastValidatedAt: new Date(),
      lastStatus: "ok",
      keyDeletedAt: null,
      keyDeletedFor: null,
    })
    .where(and(eq(instance.id, inst.id), eq(instance.organizationId, inst.organizationId)))
    .returning({ id: instance.id });
  return saved.length ? "again" : "failed";
}

// "Check now" on a signed-in instance: does the app still accept it?
export async function checkSignIn(inst: SignInInstance, credential: EncryptedCredential): Promise<string> {
  const c = decodeOAuthCredential(decryptCredential(credential));
  if (!c) return "unreachable";
  if (c.refreshToken) {
    const s = await signInRefused(inst.id, c.accessToken);
    return s === "ended" ? SIGNED_OUT : s === "renewed" ? "ok" : "unreachable";
  }
  if (inst.by === "app") {
    const look = await lookAtAccount(inst.appSlug, c.accessToken);
    return look.status === "refused" ? SIGNED_OUT : look.status === "ok" ? "ok" : "unreachable";
  }
  try {
    await openMcpSession(inst.mcpUrl, new Headers({ "user-agent": "Zeqqat", authorization: `Bearer ${c.accessToken}` }));
    return "ok";
  } catch (err) {
    return err instanceof McpError && err.status === 401 ? SIGNED_OUT : "unreachable";
  }
}
