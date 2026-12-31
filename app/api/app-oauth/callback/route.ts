import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "../../../../db";
import { instance, integration } from "../../../../db/schema";
import { APP_PENDING_COOKIE, openAppPending, type AppPendingSignIn } from "../../../../lib/app-oauth-pending";
import { pickPage, savedPage } from "../../../../lib/connect-place";
import { primaryConnection } from "../../../../lib/connections";
import { encryptCredential } from "../../../../lib/crypto";
import { accountHref, hrefIn } from "../../../../lib/guard";
import { keyHint, type KeyHint } from "../../../../lib/key-hint";
import { noteAccount, takenBy } from "../../../../lib/instance-account";
import { giveInstance, idForInstance } from "../../../../lib/instance-ops";
import { encodeOAuthCredential, exchangeAppCode, type OAuthCredential } from "../../../../lib/mcp-oauth";
import { exchangeForKey, githubInstallUrl, OAUTH_APPS } from "../../../../lib/oauth-apps";
import { lookAtAccount } from "../../../../lib/oauth-account";
import { saveSignInAgain, signInInstance, type SignInAgainResult } from "../../../../lib/sign-in-again";
import { getServerSession } from "../../../../lib/session";
import { listUserAccounts, listUserWorkspaces } from "../../../../lib/workspace";

// Where GitHub, Google or OpenRouter sends the person back after "Sign in with ..." on
// an official app (lib/actions/app-oauth.ts). It checks the sign-in is the
// one this browser started, for the same person, who still owns the
// account, trades the code for tokens and saves the instance with them, or
// puts them on the instance they signed in again on (lib/sign-in-again.ts).

export const dynamic = "force-dynamic";

type Code = "denied" | "expired" | "taken" | "failed" | "no_channel" | "same_account";

function back(location: string) {
  return new Response(null, { status: 303, headers: { location, "cache-control": "no-store" } });
}

// Has the person installed the GitHub App anywhere yet? Its token reaches
// no repository until they do.
async function hasGithubInstall(c: OAuthCredential): Promise<boolean> {
  try {
    const res = await fetch("https://api.github.com/user/installations?per_page=1", {
      headers: { authorization: `Bearer ${c.accessToken}`, accept: "application/vnd.github+json", "user-agent": "Zeqqat" },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return true; // don't send them off on a guess
    const j = (await res.json()) as { total_count?: unknown };
    return typeof j.total_count === "number" ? j.total_count > 0 : true;
  } catch {
    return true;
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const pending: AppPendingSignIn | null = openAppPending(jar.get(APP_PENDING_COOKIE)?.value);
  jar.delete({ name: APP_PENDING_COOKIE, path: "/api/app-oauth" });

  const session = await getServerSession();
  if (!session?.user) return back("/signin");
  if (!pending || pending.userId !== session.user.id) return back("/");

  const accounts = await listUserAccounts(session.user.id);
  const acct = accounts.find((a) => a.organizationId === pending.organizationId);
  if (!acct || acct.orgRole !== "owner") return back("/");
  const workspaces = pending.workspaceId ? await listUserWorkspaces(session.user.id) : [];
  const ws = workspaces.find((w) => w.workspaceId === pending.workspaceId && w.organizationId === acct.organizationId) ?? null;
  const base = ws ? hrefIn(ws) : accountHref(acct);
  const next = pending.next ?? (ws ? "apps" : "account");
  const again = (result: Code | SignInAgainResult) => back(`${base}/apps/${pending.instanceId}?tab=manage&signin=${typeof result === "string" ? result : `same_account&has=${encodeURIComponent(result.taken)}`}`);
  const failTo = (code: Code, has?: string) =>
    pending.instanceId ? again(code) : back(`${pickPage(next, acct, ws)}?app=${encodeURIComponent(pending.appSlug)}&signin=${code}${has ? `&has=${encodeURIComponent(has)}` : ""}`);

  const app = OAUTH_APPS[pending.appSlug];
  const integ = await db.query.integration.findFirst({ where: eq(integration.id, pending.integrationId) });
  if (!app || !integ?.official || integ.slug !== app.slug) return failTo("failed");

  // Said first: OpenRouter leaves the state out when someone says no.
  if (url.searchParams.get("error")) return failTo("denied");
  const state = url.searchParams.get("state");
  if (!state || state !== pending.state) return failTo("expired");
  const code = url.searchParams.get("code");
  if (!code) return failTo("failed");

  // What is kept: an app's key as it is, or a sign-in's token. Nothing of a
  // token is shown; the page says it was a sign-in.
  let credential: OAuthCredential | null = null;
  let key = "";
  try {
    if (app.givesKey) key = await exchangeForKey(app, { code, verifier: pending.verifier });
    else {
      credential = await exchangeAppCode({
        provider: app.provider,
        tokenEndpoint: app.tokenUrl,
        code,
        redirectUri: pending.redirectUri,
        verifier: pending.verifier,
      });
    }
  } catch (err) {
    console.error(`${app.label} sign-in: code exchange failed`, err instanceof Error ? err.message : err);
    return failTo("failed");
  }

  if (pending.instanceId) {
    // An app that gives a key has its key replaced instead.
    if (!credential) return failTo("failed");
    const inst = await signInInstance(acct.organizationId, pending.instanceId);
    if (!inst || inst.by !== "app" || inst.appSlug !== app.slug) return failTo("failed");
    const result = await saveSignInAgain(inst, credential, { anyAccount: pending.anyAccount === true });
    if (result === "again") await noteAccount(inst.id);
    revalidatePath("/", "layout");
    return again(result);
  }

  // Remembered, so signing in again later can tell if it's another account.
  if (credential) {
    const look = await lookAtAccount(app.slug, credential.accessToken);
    if (look.status === "ok") {
      // Nothing to publish to: said now, not by the first upload.
      if (app.slug === "youtube" && !look.ids.length) return failTo("no_channel");
      credential.account = look.ids;
      credential.accountName = look.name;
    }
  }
  const taken = await takenBy({ organizationId: acct.organizationId, integrationId: integ.id, baseUrl: app.baseUrl, secret: credential?.accessToken ?? key });
  if (taken) return failTo("same_account", taken.alias);
  const secret = credential ? encodeOAuthCredential(credential) : key;
  const hint: KeyHint = credential ? { start: "", end: "" } : keyHint(key);

  let saved = "";
  try {
    saved = await db.transaction(async (tx) => {
      const instanceId = await idForInstance(tx, { organizationId: acct.organizationId, integrationId: integ.id, alias: pending.alias, baseUrl: app.baseUrl });
      await tx.insert(instance).values({
        id: instanceId,
        organizationId: acct.organizationId,
        integrationId: integ.id,
        alias: pending.alias,
        baseUrl: app.baseUrl,
        credential: encryptCredential(secret),
        keyHint: hint,
        lastValidatedAt: new Date(),
        lastStatus: "ok",
        createdByUserId: session.user.id,
      });
      if (ws) await giveInstance(tx, ws.workspaceId, instanceId);
      return instanceId;
    });
    if (ws) await primaryConnection(ws, session.user.id);
  } catch (err) {
    const pg = (err as { code?: string; cause?: { code?: string } })?.cause?.code ?? (err as { code?: string })?.code;
    if (pg === "23505") return failTo("taken");
    console.error(`${app.label} sign-in: saving failed`, err);
    return failTo("failed");
  }
  await noteAccount(saved);
  revalidatePath("/", "layout");

  // A GitHub App reaches only the repositories it is installed on, so a
  // first-time user goes straight to pick them.
  if (app.provider === "github" && credential) {
    const install = githubInstallUrl();
    if (install && !(await hasGithubInstall(credential))) return back(install);
  }
  return back(savedPage(next, acct, ws, pending.alias));
}
