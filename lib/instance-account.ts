import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { db } from "../db";
import { apiEndpoint, instance, integration, organization } from "../db/schema";
import { hostOf, isShared, type Account } from "./account-line";
import { instanceSecret } from "./mcp-oauth";
import { callMcpTool } from "./mcp-proxy";
import { lookAtAccount } from "./oauth-account";
import { YOUTUBE_SLUG } from "./oauth-apps";
import { pickAccount, WHO, type Who } from "./who-am-i";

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
  keyHint: instance.keyHint,
  localServer: instance.localServer,
  integrationId: instance.integrationId,
  mcpPath: integration.mcpPath,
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

// Apps from Zeqqat's own catalog are asked the way WHO says. Any other app
// with an MCP server is asked when it has a tool for just this.
const howTo = (r: Row): Who | undefined => (r.catalog === "zeqqat" ? WHO[r.appSlug] : undefined);
const canAsk = (r: Row) => !r.keyDeletedAt && !r.localServer && Boolean(howTo(r) || r.mcpPath);

async function askApp(r: Row): Promise<Said | null> {
  const how = howTo(r);
  const secret = await instanceSecret(r);
  const signal = AbortSignal.timeout(10_000);
  if (how === "signIn") {
    const look = await lookAtAccount(r.appSlug, secret);
    return look.status === "ok" ? { name: look.name ?? null, image: look.image ?? null } : null;
  }
  if (how && "paths" in how) {
    for (const path of how.paths) {
      const res = await fetch(`${r.baseUrl.replace(/\/$/, "")}${path}`, {
        headers: { accept: "application/json", "user-agent": "Zeqqat", ...(how.header ? { [how.header]: secret } : { authorization: `Bearer ${secret}` }) },
        redirect: "manual",
        signal,
      });
      if (res.status === 404) continue; // an older version of the app
      return res.ok ? { name: how.name(await res.json()), image: null } : null;
    }
    return { name: null, image: null };
  }
  const tool = how?.tool ?? (await whoTool(r.integrationId));
  if (!tool || !r.mcpPath) return { name: null, image: null };
  const headers = new Headers({ "user-agent": "Zeqqat", ...(secret ? { authorization: `Bearer ${secret}` } : {}) });
  const out = await callMcpTool(`${r.baseUrl}${r.mcpPath}`, headers, tool, {}, signal);
  if (!out.ok) return null;
  let data: unknown = null;
  try {
    data = JSON.parse(out.text);
  } catch {
    // words, not fields; nothing to pick from
  }
  return { name: (how?.name ?? pickAccount)(data), image: null };
}

// A tool that only says who is asking: known by its name, changes nothing and
// needs nothing filled in.
const WHO_TOOLS = ["whoami", "who_am_i", "get_me", "me", "get_current_user", "current_user", "user-get", "organization-details-get"];
async function whoTool(integrationId: string): Promise<string | undefined> {
  const tools = await db
    .select({ name: apiEndpoint.name, input: apiEndpoint.inputSchema })
    .from(apiEndpoint)
    .where(and(eq(apiEndpoint.integrationId, integrationId), inArray(apiEndpoint.name, WHO_TOOLS), eq(apiEndpoint.kind, "read"), isNull(apiEndpoint.removedAt)));
  const free = tools.filter((t) => !(t.input as { required?: unknown[] } | null)?.required?.length).map((t) => t.name);
  return WHO_TOOLS.find((n) => free.includes(n));
}

const tidy = (s: string | null) => s?.replace(/\s+/g, " ").trim().slice(0, 120) || null;

async function refresh(r: Row): Promise<Account | null> {
  const kept = r.accountName ? { name: r.accountName, image: r.accountImage } : null;
  triedAt.set(r.id, Date.now());
  const said = await askApp(r).catch(() => null);
  if (!said) {
    if (r.appSlug !== YOUTUBE_SLUG || !r.accountAt || Date.now() - r.accountAt.getTime() < FORGET_MS) return kept;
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
// when that is quick. An app that can't say whose key it is, at an address
// everyone has, gets the key's ends (OpenRouter, Vercel AI Gateway).
export async function accountsOf(instanceIds: string[], opts: { now?: boolean } = {}): Promise<Map<string, Account>> {
  const out = new Map<string, Account>();
  if (instanceIds.length === 0) return out;
  const rows = await read().where(inArray(instance.id, instanceIds));
  const now = Date.now();
  const jobs = rows.map(async (r) => {
    if (r.accountName) out.set(r.id, { name: r.accountName, image: r.accountImage });
    else if (!r.keyDeletedAt && r.keyHint?.end && isShared(hostOf(r.baseUrl))) out.set(r.id, { name: `Key ${r.keyHint.start}••••${r.keyHint.end}`, image: null, keyOnly: true });
    const fresh = r.accountAt && now - r.accountAt.getTime() < STALE_MS;
    if (!canAsk(r) || (!opts.now && (fresh || now - (triedAt.get(r.id) ?? 0) < RETRY_MS))) return;
    const a = await refresh(r);
    if (a) out.set(r.id, a);
    else if (!out.get(r.id)?.keyOnly) out.delete(r.id);
  });
  await within(2_500, Promise.allSettled(jobs));
  return new Map(out);
}

export function startAccountChecks() {
  const check = async () => {
    const rows = await read().where(or(isNull(instance.accountAt), lt(instance.accountAt, new Date(Date.now() - RENEW_MS))));
    // Once for every app, then only YouTube: the rest waits until a page shows it.
    for (const r of rows.filter((x) => canAsk(x) && (!x.accountAt || x.appSlug === YOUTUBE_SLUG))) await refresh(r);
  };
  const run = () => void check().catch((err) => console.error("[zeqqat] looking up the connections' accounts failed:", err));
  run();
  setInterval(run, 24 * 60 * 60_000).unref();
}
