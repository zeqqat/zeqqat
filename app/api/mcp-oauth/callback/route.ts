import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { catalogFor, catalogOrgIds } from "../../../../lib/catalog-owner";
import { pickPage, savedPage } from "../../../../lib/connect-place";
import { accountHref, hrefIn } from "../../../../lib/guard";
import { checkMcpTarget, saveMcpApp } from "../../../../lib/mcp-app-save";
import { encodeOAuthCredential, exchangeCode, openPending, PENDING_COOKIE, type PendingSignIn } from "../../../../lib/mcp-oauth";
import { noteAccount } from "../../../../lib/instance-account";
import { saveSignInAgain, signInInstance, type SignInAgainResult } from "../../../../lib/sign-in-again";
import { getServerSession } from "../../../../lib/session";
import { listUserAccounts, listUserWorkspaces } from "../../../../lib/workspace";

// Where the app's sign-in sends the person back to (lib/mcp-oauth.ts). It
// checks the sign-in is the one this browser started, for the same person,
// who still owns the account, then trades the code for tokens and saves the
// app with them, like pasting a key does, or puts them on the instance they
// signed in again on (lib/sign-in-again.ts).

export const dynamic = "force-dynamic";

type Code = "denied" | "expired" | "taken" | "failed" | "same_account";

function back(location: string) {
  return new Response(null, { status: 303, headers: { location, "cache-control": "no-store" } });
}

function addPage(pick: string, p: PendingSignIn, code: Code, has?: string) {
  const app = p.appSlug ? `app=${encodeURIComponent(p.appSlug)}` : "from=mcp";
  const q = [app, `signin=${code}`, has ? `has=${encodeURIComponent(has)}` : ""].filter(Boolean).join("&");
  return `${pick}?${q}`;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const jar = await cookies();
  const pending = openPending(jar.get(PENDING_COOKIE)?.value);
  jar.delete({ name: PENDING_COOKIE, path: "/api/mcp-oauth" });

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
  const failTo = (code: Code, has?: string) => (pending.instanceId ? again(code) : back(addPage(pickPage(next, acct, ws), pending, code, has)));

  const state = url.searchParams.get("state");
  if (!state || state !== pending.state) return failTo("expired");
  if (url.searchParams.get("error")) return failTo("denied");
  const code = url.searchParams.get("code");
  if (!code) return failTo("failed");

  let credential;
  try {
    credential = await exchangeCode({
      tokenEndpoint: pending.tokenEndpoint,
      code,
      redirectUri: pending.redirectUri,
      verifier: pending.verifier,
      clientId: pending.clientId,
      clientSecret: pending.clientSecret,
      resource: pending.resource,
    });
  } catch (err) {
    console.error("MCP sign-in: code exchange failed", err instanceof Error ? err.message : err);
    return failTo("failed");
  }

  if (pending.instanceId) {
    const inst = await signInInstance(acct.organizationId, pending.instanceId);
    // The tokens are for the address the sign-in started with.
    if (!inst || inst.by !== "mcp" || inst.mcpUrl !== pending.mcpUrl) return failTo("failed");
    const saved = await saveSignInAgain(inst, credential, { anyAccount: false });
    if (saved === "again") await noteAccount(inst.id);
    revalidatePath("/", "layout");
    return again(saved);
  }

  const target = await checkMcpTarget({
    catalogOrgIds: await catalogOrgIds(session.user.id, acct.organizationId),
    alias: pending.alias,
    mcpUrlRaw: pending.mcpUrl,
    integrationId: pending.integrationId,
    presetSlug: pending.preset,
  });
  if ("error" in target) return failTo("failed");

  const result = await saveMcpApp({
    userId: session.user.id,
    acct,
    catalog: await catalogFor(session.user.id, acct, pending.catalog),
    toWorkspace: ws,
    target,
    nameRaw: pending.name,
    authorization: `Bearer ${credential.accessToken}`,
    secret: encodeOAuthCredential(credential),
    // Nothing of a token is shown; the page says it was a sign-in.
    hint: { start: "", end: "" },
  });
  if ("error" in result) {
    if (result.taken) return failTo("same_account", result.taken);
    console.error("MCP sign-in: saving failed", result.error);
    return failTo(result.error.startsWith("This app already has an instance") ? "taken" : "failed");
  }
  revalidatePath("/", "layout");
  return back(savedPage(next, acct, ws, target.alias));
}
