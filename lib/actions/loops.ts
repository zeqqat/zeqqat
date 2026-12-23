"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "../../db";
import { loop } from "../../db/schema";
import { accountHref, requireAccount, requireUser } from "../guard";
import { LOOP_KINDS, parseDefinition, type LoopKind } from "../loops/definition";
import { loopRights, loopWorkspaces } from "../loops/pages";
import { copyIn, copyLoop, createLoop, deleteLoop, duplicateLoop, getLoopById, saveVersion, setLoopStatus, setLoopVisibility, setLoopWorkspace, updateFromSource, type LoopWithOwner } from "../loops/store";
import { listUserAccounts, getUserAccount } from "../workspace";

// Loops belong to an account. Members may change them; making one public
// and deleting it is for the account's owners (lib/loops/pages.ts).

// The loops list this form came from: the account's or a workspace's.
function listOf(formData: FormData, orgSlug: string): string {
  const v = formData.get("base")?.toString() ?? "";
  return /^\/[a-z0-9_]+\/[a-z0-9_-]+\/loops$/.test(v) && v.startsWith(`/${orgSlug}/`) ? v : accountHref({ organizationSlug: orgSlug }, "/loops");
}

async function mine(formData: FormData, need: "edit" | "own"): Promise<{ l: LoopWithOwner; userId: string; base: string }> {
  const { user, acct } = await requireAccount();
  const base = listOf(formData, acct.organizationSlug);
  const id = formData.get("loop_id")?.toString() ?? "";
  const l = /^[0-9a-f-]{36}$/i.test(id) ? await getLoopById(id) : null;
  if (!l || l.organizationId !== acct.organizationId) redirect(base);
  const rights = await loopRights(user.id, acct);
  if (!rights[need]) redirect(`${base}/${l.slug}?error=${need === "own" ? "owner_only" : "no_access"}`);
  return { l, userId: user.id, base };
}

export async function setStatusAction(formData: FormData) {
  const { l, base } = await mine(formData, "edit");
  await setLoopStatus(l.id, formData.get("status") === "paused" ? "paused" : "active", formData.get("status") === "paused" ? "Someone paused it on its page." : null);
  revalidatePath(base);
  redirect(`${base}/${l.slug}`);
}

export async function setVisibilityAction(formData: FormData) {
  const { l, base } = await mine(formData, "own");
  await setLoopVisibility(l.id, formData.get("visibility") === "public" ? "public" : "private");
  revalidatePath(base);
  redirect(`${base}/${l.slug}${formData.get("visibility") === "public" ? "?share=1" : ""}`);
}

export async function duplicateAction(formData: FormData) {
  const { l, base, userId } = await mine(formData, "edit");
  const row = await duplicateLoop(l, userId);
  revalidatePath(base);
  redirect(`${base}/${row.slug}`);
}

export async function deleteAction(formData: FormData) {
  const { l, base } = await mine(formData, "own");
  await deleteLoop(l.id);
  revalidatePath(base);
  redirect(base);
}

export async function updateCopyAction(formData: FormData) {
  const { l, base, userId } = await mine(formData, "edit");
  await updateFromSource(l, userId);
  revalidatePath(`${base}/${l.slug}`);
  redirect(`${base}/${l.slug}?tab=versions`);
}

export type LoopFormState = { errors: string[] } | null;

// New and edit share one form. The definition arrives as JSON the editor
// built, and goes through the same checks as one an AI sends.
export async function saveLoopAction(_prev: LoopFormState, formData: FormData): Promise<LoopFormState> {
  const { user, acct, ws } = await requireAccount();
  const base = listOf(formData, acct.organizationSlug);
  const rights = await loopRights(user.id, acct);
  if (!rights.edit) return { errors: ["You can look at this account's loops but not change them."] };
  const text = (k: string, max: number) => (formData.get(k)?.toString() ?? "").trim().slice(0, max);
  const name = text("name", 80);
  const description = text("description", 600);
  const kind = text("kind", 10) as LoopKind;
  const errors: string[] = [];
  if (!name) errors.push("Give it a name.");
  if (!LOOP_KINDS.includes(kind)) errors.push("Pick a kind of loop.");
  let raw: unknown = null;
  try {
    raw = JSON.parse(formData.get("definition")?.toString() ?? "");
  } catch {
    errors.push("The steps couldn't be read. Reload the page and try again.");
  }
  if (errors.length) return { errors };
  const parsed = parseDefinition(raw, kind);
  if (!parsed.ok) return { errors: parsed.errors };
  const id = text("loop_id", 40);
  const mayUse = await loopWorkspaces(user.id, acct.organizationId);
  const picked = mayUse.find((w) => w.id === formData.get("workspace_id"))?.id;
  let slug: string;
  if (id) {
    const l = await getLoopById(id);
    if (!l || l.organizationId !== acct.organizationId) return { errors: ["That loop is gone."] };
    const whatChanged = text("what_changed", 500);
    if (!whatChanged) return { errors: ["Say what changed, in a sentence."] };
    slug = (await saveVersion(id, { userId: user.id, name, description, kind, definition: parsed.def, whatChanged, why: text("why", 500), afterLap: l.lapCount || null })).slug;
    if (picked && picked !== l.workspaceId) await setLoopWorkspace(id, picked);
  } else {
    const workspaceId = picked ?? mayUse.find((w) => w.id === ws?.workspaceId)?.id ?? mayUse[0]?.id ?? null;
    slug = (await createLoop({ organizationId: acct.organizationId, workspaceId, userId: user.id, name, description, kind, definition: parsed.def, whatChanged: "First version.", why: "" })).slug;
  }
  revalidatePath(base);
  redirect(`${base}/${slug}`);
}

// Copying a public loop, from its public page, into the account the person
// is working in (the first workspace there they may change). One they already copied is opened instead.
export async function copyLoopAction(formData: FormData) {
  const user = await requireUser();
  const src = await getLoopById(formData.get("loop_id")?.toString() ?? "").catch(() => null);
  if (!src || src.visibility !== "public") redirect("/loops");
  const acct = (await getUserAccount(user.id)) ?? (await listUserAccounts(user.id))[0];
  if (!acct) redirect("/signin");
  if (src.organizationId === acct.organizationId) redirect(accountHref(acct, `/loops/${src.slug}`));
  if (!(await loopRights(user.id, acct)).edit) redirect(`/loops/${src.owner.slug}/${src.slug}?error=no_access`);
  const have = await copyIn(acct.organizationId, src.id);
  const row = have ?? (await copyLoop(src, acct.organizationId, (await loopWorkspaces(user.id, acct.organizationId))[0]?.id ?? null, user.id));
  const [now] = await db.select({ slug: loop.slug }).from(loop).where(eq(loop.id, row.id));
  redirect(accountHref(acct, `/loops/${now.slug}`));
}
