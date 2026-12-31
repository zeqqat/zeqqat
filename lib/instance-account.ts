import { eq, inArray, isNull, lt, or } from "drizzle-orm";
import { db } from "../db";
import { instance, integration, organization } from "../db/schema";
import type { Account } from "./account-line";
import { instanceSecret } from "./mcp-oauth";
import { lookAtAccount } from "./oauth-account";
import { oauthAppFor, YOUTUBE_SLUG } from "./oauth-apps";

// Which account an instance's key or sign-in belongs to, asked of the app
// itself and kept beside the name its owner typed, so "zeqqat_youtube" can't
// quietly be another channel. Asked right after connecting, again when an
// Apps page shows it and the answer is over a day old, and on start for
// instances connected before Zeqqat asked. Every ask is a read.

const STALE_MS = 24 * 60 * 60_000;
// YouTube lets a channel's name be kept for 30 days without asking again.
const RENEW_MS = 25 * 24 * 60 * 60_000;
const FORGET_MS = 30 * 24 * 60 * 60_000;
// An app that didn't answer isn't asked again on every page load.
const RETRY_MS = 10 * 60_000;
const triedAt = new Map<string, number>();

// name null: the app answered, and has nothing that names the account.
type Said = { name: string | null; image: string | null };

const columns = {
  id: instance.id,
  baseUrl: instance.baseUrl,
  credential: instance.credential,
  keyDeletedAt: instance.keyDeletedAt,
  accountName: instance.accountName,
  accountImage: instance.accountImage,
  accountAt: instance.accountAt,
  appSlug: integration.slug,
  official: integration.official,
  catalog: organization.slug,
};
const read = () =>
  db.select(columns).from(instance).innerJoin(integration, eq(integration.id, instance.integrationId)).innerJoin(organization, eq(organization.id, integration.organizationId));
type Row = Awaited<ReturnType<typeof read>>[number];

const canAsk = (r: Row) => !r.keyDeletedAt && r.appSlug === YOUTUBE_SLUG && Boolean(oauthAppFor(r.catalog, r.appSlug, r.official));

async function askApp(r: Row): Promise<Said | null> {
  const look = await lookAtAccount(r.appSlug, await instanceSecret(r));
  return look.status === "ok" ? { name: look.name ?? null, image: look.image ?? null } : null;
}

const tidy = (s: string | null) => s?.replace(/\s+/g, " ").trim().slice(0, 120) || null;

async function refresh(r: Row): Promise<Account | null> {
  const kept = r.accountName ? { name: r.accountName, image: r.accountImage } : null;
  triedAt.set(r.id, Date.now());
  const said = await askApp(r).catch(() => null);
  if (!said) {
    if (!r.accountAt || Date.now() - r.accountAt.getTime() < FORGET_MS) return kept;
    await db.update(instance).set({ accountName: null, accountImage: null, accountAt: null }).where(eq(instance.id, r.id));
    return null;
  }
  triedAt.delete(r.id);
  const name = tidy(said.name);
  const image = name ? said.image : null;
  await db.update(instance).set({ accountName: name, accountImage: image, accountAt: new Date() }).where(eq(instance.id, r.id));
  return name ? { name, image } : null;
}

const within = <T>(ms: number, job: Promise<T>) => Promise.race([job, new Promise<void>((r) => setTimeout(r, ms))]);

// Right after connecting, signing in again or replacing the key. Never fails
// what it follows, and never holds it for long.
export async function noteAccount(instanceId: string): Promise<void> {
  try {
    const [row] = await read().where(eq(instance.id, instanceId));
    if (!row) return;
    // Whatever was known belonged to the key or sign-in before.
    await db.update(instance).set({ accountName: null, accountImage: null, accountAt: null }).where(eq(instance.id, row.id));
    if (canAsk(row)) await within(5_000, refresh({ ...row, accountName: null, accountImage: null, accountAt: null }));
  } catch (err) {
    console.error("[zeqqat] couldn't look up a connection's account:", err instanceof Error ? err.message : err);
  }
}

// For the pages that show instances: what is known, brought up to date first
// when that is quick.
export async function accountsOf(instanceIds: string[]): Promise<Map<string, Account>> {
  const out = new Map<string, Account>();
  if (instanceIds.length === 0) return out;
  const rows = await read().where(inArray(instance.id, instanceIds));
  const now = Date.now();
  const jobs = rows.map(async (r) => {
    if (r.accountName) out.set(r.id, { name: r.accountName, image: r.accountImage });
    const fresh = r.accountAt && now - r.accountAt.getTime() < STALE_MS;
    if (fresh || !canAsk(r) || now - (triedAt.get(r.id) ?? 0) < RETRY_MS) return;
    const a = await refresh(r);
    if (a) out.set(r.id, a);
    else out.delete(r.id);
  });
  await within(2_500, Promise.allSettled(jobs));
  return new Map(out);
}

export function startAccountChecks() {
  const check = async () => {
    const rows = await read().where(or(isNull(instance.accountAt), lt(instance.accountAt, new Date(Date.now() - RENEW_MS))));
    for (const r of rows.filter(canAsk)) await refresh(r);
  };
  const run = () => void check().catch((err) => console.error("[zeqqat] looking up the connections' accounts failed:", err));
  run();
  setInterval(run, 24 * 60 * 60_000).unref();
}
