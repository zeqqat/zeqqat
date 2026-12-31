"use server";

import { and, eq, inArray } from "drizzle-orm";
import { onlineDevices } from "../local-relay";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "../../db";
import { instance, integration, workspace } from "../../db/schema";
import { decryptCredential, encryptCredential } from "../crypto";
import { keyHint } from "../key-hint";
import { keyRefusal } from "../key-refusal";
import { CONNECTION_MESSAGES, normalizeBaseUrl, testDokployConnection } from "../dokploy-check";
import { primaryConnection } from "../connections";
import { catalogOrgIds } from "../catalog-owner";
import { accountHref, hrefIn, requireAccount, requireOrgOwner, requireOwner, requireWorkspaceOrgOwner } from "../guard";
import { publicUrl } from "../env";
import { accountsOf, noteAccount, takenBy } from "../instance-account";
import { takenText } from "../same-account";
import { disconnectInstances, idForInstance, giveInstance, takeInstance } from "../instance-ops";
import { syncOfficialCatalog } from "../official-catalog";
import { CONNECT_HINTS } from "../app-presets";
import { paidFor, STUDIO_SLUG } from "../paid/settings";
import { nextOf, savedPage, workspaceFor } from "../connect-place";
import { checkSignIn, signInInstance } from "../sign-in-again";
import { testAppConnection } from "../spec-import";

export type ConnectState = { error?: string; values?: { alias: string; baseUrl: string } };

// Dashes or underscores, both fine: people name servers both ways
// (prod-eu-1, dev_test_2), and the name is only a label agents pass back.
const ALIAS = /^[a-z0-9][a-z0-9_-]{0,39}$/;

function pgCode(err: unknown) {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
}

// Tests the key first and saves only if Dokploy accepted it, so a typo
// never becomes a saved instance that fails on the agent's first call.
// Every new instance gets a workspace-default grant (read, create and edit
// on, delete off): without one, the executor allows nothing.
export async function connectDokployAction(_prev: ConnectState, formData: FormData): Promise<ConnectState> {
  const { user, acct, ws } = await requireOrgOwner();
  const next = nextOf(formData);
  // From a workspace's pages it also joins that workspace.
  const toWorkspace = workspaceFor(next, ws);

  const alias = (formData.get("alias")?.toString() ?? "").trim().toLowerCase();
  const baseUrlRaw = (formData.get("base_url")?.toString() ?? "").trim();
  const apiKey = (formData.get("api_key")?.toString() ?? "").trim();
  const values = { alias, baseUrl: baseUrlRaw };

  if (!alias || !baseUrlRaw || !apiKey) return { error: "Fill in the name, the URL and the API key.", values };
  if (!ALIAS.test(alias)) {
    return { error: "Use lowercase letters, numbers, dashes or underscores for the name, for example my-dokploy.", values };
  }

  const findDokploy = () =>
    db.query.integration.findFirst({ where: and(eq(integration.slug, "dokploy"), eq(integration.official, true)) });
  let dokploy = await findDokploy();
  if (!dokploy) {
    // A fresh install has no users at startup, so the official catalog is
    // imported the first time someone adds an instance.
    await syncOfficialCatalog().catch((err) => console.error("[zeqqat] official catalog sync failed:", err));
    dokploy = await findDokploy();
  }
  if (!dokploy) return { error: "Dokploy isn't set up on this Zeqqat yet. Its tool catalog is missing.", values };

  const result = await testDokployConnection(baseUrlRaw, apiKey);
  if (result.status !== "ok") return { error: CONNECTION_MESSAGES[result.status], values };
  const taken = await takenBy({ organizationId: acct.organizationId, integrationId: dokploy.id, baseUrl: result.baseUrl!, secret: apiKey });
  if (taken) return { error: takenText(taken, "saved"), values };

  try {
    await noteAccount(await db.transaction(async (tx) => {
      const instanceId = await idForInstance(tx, { organizationId: acct.organizationId, integrationId: dokploy.id, alias, baseUrl: result.baseUrl! });
      await tx.insert(instance).values({
        id: instanceId,
        organizationId: acct.organizationId,
        integrationId: dokploy.id,
        alias,
        baseUrl: result.baseUrl!,
        credential: encryptCredential(apiKey),
      keyHint: keyHint(apiKey),
        lastValidatedAt: new Date(),
        lastVersion: result.version ?? null,
        lastStatus: "ok",
        createdByUserId: user.id,
      });
      if (toWorkspace) await giveInstance(tx, toWorkspace.workspaceId, instanceId);
      return instanceId;
    }));
    // First instance in a workspace: make sure it has a URL to hand out.
    if (toWorkspace) await primaryConnection(toWorkspace, user.id);
  } catch (err) {
    if (pgCode(err) === "23505") return { error: `This app already has an instance called "${alias}". Pick another name.`, values };
    throw err;
  }

  revalidatePath("/", "layout");
  redirect(savedPage(next, acct, toWorkspace, alias));
}

// An instance of any other integration: an app imported from its spec,
// visible to this workspace's org. Saved once its address answers; the key
// is checked by the first real call.
export async function connectAppAction(_prev: ConnectState, formData: FormData): Promise<ConnectState> {
  const { user, acct, ws } = await requireOrgOwner();
  const next = nextOf(formData);
  // From a workspace's pages the instance also joins that workspace.
  const toWorkspace = workspaceFor(next, ws);

  const integrationId = formData.get("integration_id")?.toString() ?? "";
  const alias = (formData.get("alias")?.toString() ?? "").trim().toLowerCase();
  const apiKey = (formData.get("api_key")?.toString() ?? "").trim();

  const integ = await db.query.integration.findFirst({ where: eq(integration.id, integrationId) });
  // Zeqqat's own paid app has no address and no key to check.
  const studio = Boolean(integ?.official) && integ?.slug === STUDIO_SLUG;
  if (studio && !paidFor(acct.organizationSlug)) return { error: "Paying through Zeqqat is switched off here." };
  const fixedUrl = studio ? publicUrl() : integ?.official ? CONNECT_HINTS[integ.slug]?.fixedUrl : undefined;
  const baseUrlRaw = fixedUrl ?? (formData.get("base_url")?.toString() ?? "").trim();
  const values = { alias, baseUrl: fixedUrl ? "" : baseUrlRaw };
  if (!integ || (!integ.official && !(await catalogOrgIds(user.id, acct.organizationId)).includes(integ.organizationId))) {
    return { error: "That app isn't in this account's catalog.", values };
  }
  if (!alias || !baseUrlRaw) return { error: "Fill in the name and the URL.", values };
  if (!ALIAS.test(alias)) {
    return { error: "Use lowercase letters, numbers, dashes or underscores for the name, for example production.", values };
  }

  const hints = integ.official ? CONNECT_HINTS[integ.slug] : undefined;
  // "https://umami.example.com/api" would double the /api every tool adds
  // (and Coolify's /api/v1).
  const trimmed = hints?.checkPath?.startsWith("/api/") ? baseUrlRaw.replace(/\/api(\/v1)?\/?$/, "") : baseUrlRaw;
  const result = studio ? { status: "ok" as const, baseUrl: trimmed, message: "" } : await testAppConnection(trimmed);
  if (result.status !== "ok") return { error: result.message, values };
  if (hints?.checkPath) {
    if (!apiKey) return { error: `Paste the ${integ.name} API key.`, values };
    const checked = await checkAppKey(result.baseUrl!, hints.checkPath, apiKey);
    if (checked) return { error: checked.replaceAll("{app}", () => integ.name), values };
  }
  const taken = await takenBy({ organizationId: acct.organizationId, integrationId: integ.id, baseUrl: result.baseUrl!, secret: apiKey });
  if (taken) return { error: takenText(taken, "saved"), values };

  try {
    await noteAccount(await db.transaction(async (tx) => {
      const instanceId = await idForInstance(tx, { organizationId: acct.organizationId, integrationId: integ.id, alias, baseUrl: result.baseUrl! });
      await tx.insert(instance).values({
        id: instanceId,
        organizationId: acct.organizationId,
        integrationId: integ.id,
        alias,
        baseUrl: result.baseUrl!,
        credential: encryptCredential(apiKey),
      keyHint: keyHint(apiKey),
        lastValidatedAt: new Date(),
        lastStatus: "ok",
        createdByUserId: user.id,
      });
      if (toWorkspace) await giveInstance(tx, toWorkspace.workspaceId, instanceId);
      return instanceId;
    }));
    if (toWorkspace) await primaryConnection(toWorkspace, user.id);
  } catch (err) {
    if (pgCode(err) === "23505") return { error: `This app already has an instance called "${alias}". Pick another name.`, values };
    throw err;
  }

  revalidatePath("/", "layout");
  redirect(savedPage(next, acct, toWorkspace, alias));
}

// For apps with a known page that needs the key (Umami's /api/me): a typo
// or a wrong address is caught here, not on the agent's first call.
async function checkAppKey(baseUrl: string, path: string, apiKey: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(new URL(path, `${baseUrl}/`).toString(), {
      redirect: "manual",
      signal: controller.signal,
      headers: { "user-agent": "Zeqqat", authorization: `Bearer ${apiKey}`, accept: "application/json" },
    });
    if (res.ok) return null;
    if (res.status === 401 || res.status === 403) return keyRefusal(res.status, await res.text());
    if (res.status === 404) return "Couldn't find {app}'s API at that address. Use the address you open {app} at.";
    return `{app} answered HTTP ${res.status} when the key was checked. Check the address.`;
  } catch {
    return "Couldn't check the key with {app}. Check the address.";
  } finally {
    clearTimeout(timer);
  }
}

async function isDokploy(integrationId: string) {
  const integ = await db.query.integration.findFirst({ where: eq(integration.id, integrationId) });
  return integ?.slug === "dokploy" && integ.official;
}

// Instances belong to the account: any of the account's, whichever page
// the form is on.
async function ownedInstance(organizationId: string, instanceId: string) {
  return db.query.instance.findFirst({
    where: and(eq(instance.id, instanceId), eq(instance.organizationId, organizationId)),
  });
}

// The page the form sits on: the account's Apps page (base=account)
// or the current workspace's.
async function pageBase(formData: FormData) {
  const { acct, ws } = await requireAccount();
  return formData.get("base")?.toString() === "account" || !ws ? accountHref(acct) : hrefIn(ws);
}

export async function replaceKeyAction(_prev: ConnectState, formData: FormData): Promise<ConnectState> {
  const { acct: ws } = await requireOrgOwner();
  const base = await pageBase(formData);
  const instanceId = formData.get("instance_id")?.toString() ?? "";
  const apiKey = (formData.get("api_key")?.toString() ?? "").trim();
  const inst = await ownedInstance(ws.organizationId, instanceId);
  if (!inst) redirect(`${base}/apps`);
  if (!apiKey) return { error: "Paste the new API key." };

  const result = (await isDokploy(inst.integrationId))
    ? await testDokployConnection(inst.baseUrl, apiKey)
    : { ...(await testAppConnection(inst.baseUrl)), version: undefined };
  if (result.status !== "ok") {
    return { error: "message" in result && result.message ? result.message : CONNECTION_MESSAGES[result.status as keyof typeof CONNECTION_MESSAGES] };
  }

  const taken = await takenBy({ organizationId: ws.organizationId, integrationId: inst.integrationId, baseUrl: inst.baseUrl, secret: apiKey, except: inst.id, mayStay: true });
  if (taken) return { error: takenText(taken, "changed") };

  await db
    .update(instance)
    .set({
      credential: encryptCredential(apiKey),
      keyHint: keyHint(apiKey),
      lastValidatedAt: new Date(),
      lastVersion: result.version ?? inst.lastVersion,
      lastStatus: "ok",
      keyDeletedAt: null,
      keyDeletedFor: null,
    })
    .where(eq(instance.id, inst.id));
  await noteAccount(inst.id);

  revalidatePath(`${base}/apps/${inst.id}`);
  redirect(`${base}/apps/${inst.id}?tab=manage&key=replaced`);
}

// Re-runs the connection test with the stored key, so the status badge
// reflects today rather than the day the instance was added.
export async function retestInstanceAction(formData: FormData) {
  const { ws } = await requireOwner();
  const base = await pageBase(formData);
  const inst = await ownedInstance(ws.organizationId, formData.get("instance_id")?.toString() ?? "");
  if (!inst) redirect(`${base}/apps`);

  let status: string;
  let version = inst.lastVersion;
  try {
    const signedIn = await signInInstance(ws.organizationId, inst.id);
    if (await isDokploy(inst.integrationId)) {
      const result = await testDokployConnection(inst.baseUrl, decryptCredential(inst.credential));
      status = result.status;
      if (result.version) version = result.version;
    } else if (inst.localDeviceId || inst.localServer) {
      // On someone's computer: fine while its Zeqqat CLI is connected.
      status = inst.localDeviceId && (await onlineDevices([inst.localDeviceId])).size ? "ok" : "unreachable";
    } else if (signedIn) {
      status = await checkSignIn(signedIn, inst.credential);
    } else {
      const result = await testAppConnection(inst.baseUrl);
      status = result.status === "ok" ? "ok" : "unreachable";
    }
  } catch {
    status = "unreachable";
  }

  await db
    .update(instance)
    .set({ lastValidatedAt: new Date(), lastStatus: status, lastVersion: version })
    .where(eq(instance.id, inst.id));
  if (status === "ok") await accountsOf([inst.id], { now: true });

  revalidatePath(`${base}/apps/${inst.id}`);
  revalidatePath(`${base}/apps`);
  redirect(`${base}/apps/${inst.id}?tab=manage&checked=1`);
}

// Asks Dokploy to update itself to its latest release (its own
// settings.updateServer, the same as its Update button). Dokploy pulls the
// new image and restarts, so agents get errors for a minute or two. Owners
// only, behind a confirm on the instance's Manage tab.
export async function updateDokployAction(formData: FormData) {
  const { acct: ws } = await requireOrgOwner();
  const here_ = await pageBase(formData);
  const inst = await ownedInstance(ws.organizationId, formData.get("instance_id")?.toString() ?? "");
  if (!inst) redirect(`${here_}/apps`);
  const page = `${here_}/apps/${inst.id}?tab=manage`;
  const base = (await isDokploy(inst.integrationId)) ? normalizeBaseUrl(inst.baseUrl) : null;
  if (!base) redirect(`${page}&error=update`);
  let ok = false;
  try {
    const res = await fetch(`${base}/api/settings.updateServer`, {
      method: "POST",
      headers: { "x-api-key": decryptCredential(inst.credential), accept: "application/json", "content-type": "application/json" },
      body: "{}",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
    ok = res.ok;
  } catch {
    // Dokploy can drop the connection as it restarts: that still means it started.
    ok = true;
  }
  revalidatePath(`${here_}/apps/${inst.id}`);
  redirect(ok ? `${page}&updating=1` : `${page}&error=update`);
}

// Ends Zeqqat's access to an instance: its key and every grant go, its
// history stays (lib/instance-ops.ts).
export async function disconnectInstanceAction(formData: FormData) {
  const { user, acct: ws } = await requireOrgOwner();
  const base = await pageBase(formData);
  const inst = await ownedInstance(ws.organizationId, formData.get("instance_id")?.toString() ?? "");
  if (!inst) redirect(`${base}/apps`);
  // The Manage tab asks for the instance's name first.
  if ((formData.get("confirm")?.toString() ?? "").trim() !== inst.alias) {
    redirect(`${base}/apps/${inst.id}?tab=manage&error=confirm`);
  }

  await disconnectInstances(ws.organizationId, [inst.id], user.id);

  revalidatePath("/", "layout");
  redirect(`${base}/apps?disconnected=${encodeURIComponent(inst.alias)}`);
}

// The account owner decides which workspaces use an instance (the toggles
// on its Workspaces tab, and the workspace's "Add an instance").
export async function setInstanceWorkspaceAction(formData: FormData) {
  const { acct: ws, ws: cur } = await requireOrgOwner();
  const inst = await ownedInstance(ws.organizationId, formData.get("instance_id")?.toString() ?? "");
  const target = formData.get("workspace_id")?.toString() ?? "";
  const on = formData.get("on")?.toString() === "on";
  const back = formData.get("back")?.toString() === "workspace" && cur ? hrefIn(cur, "/apps") : accountHref(ws, `/apps/${inst?.id ?? ""}?tab=workspaces`);
  if (!inst) redirect(accountHref(ws, "/apps"));
  const [w] = await db.select({ id: workspace.id }).from(workspace).where(and(eq(workspace.id, target), eq(workspace.organizationId, ws.organizationId)));
  if (!w) redirect(back);
  await db.transaction(async (tx) => {
    if (on) await giveInstance(tx, w.id, inst.id);
    else await takeInstance(tx, w.id, inst.id);
  });
  revalidatePath("/", "layout");
  redirect(back);
}

// "Add an instance" on a workspace's Apps page: some of the
// account's instances, ticked.
export async function giveInstancesAction(formData: FormData) {
  const { ws } = await requireWorkspaceOrgOwner();
  const ids = formData.getAll("instance_id").map(String);
  if (ids.length) {
    const mine = await db.select({ id: instance.id }).from(instance).where(and(eq(instance.organizationId, ws.organizationId), inArray(instance.id, ids)));
    await db.transaction(async (tx) => {
      for (const m of mine) await giveInstance(tx, ws.workspaceId, m.id);
    });
  }
  revalidatePath("/", "layout");
  redirect(hrefIn(ws, "/apps"));
}
