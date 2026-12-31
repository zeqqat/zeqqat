// Whose key each instance has (lib/instance-account.ts), through the real
// database and the apps' own addresses, stood in for here.
//
//   pnpm exec tsx tests/e2e/account-flow.ts

import http from "node:http";
import type { AddressInfo } from "node:net";
import { assert, openFlow } from "./flow-setup";

// An older Coolify: it has /teams/current, not /team.
let asked: string[] = [];
let down = false;
let team = "Root Team";
const KEYS: Record<string, number> = { "1|coolify-key": 0, "2|same-team": 0, "3|other-team": 7 };
const coolify = http.createServer((req, res) => {
  asked.push(`${req.method} ${req.url}`);
  const say = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (down) return say(503, { message: "down" });
  const id = KEYS[(req.headers.authorization ?? "").replace("Bearer ", "")];
  if (id === undefined) return say(401, { message: "Unauthenticated." });
  return req.url === "/api/v1/teams/current" ? say(200, { id, name: id ? "Other" : team }) : say(404, { message: "Not found." });
});

async function main() {
  await new Promise<void>((r) => coolify.listen(0, "127.0.0.1", r));
  const port = (coolify.address() as AddressInfo).port;
  const flow = await openFlow({ port: 54391, slug: "coolify", url: `http://127.0.0.1:${port}`, key: "1|coolify-key", alias: "prod" });
  try {
    const { and, eq } = await import("drizzle-orm");
    const s = await import("../../db/schema");
    const { db } = await import("../../db");
    const { newId } = await import("../../lib/id");
    const { encryptCredential } = await import("../../lib/crypto");
    const { accountsOf, noteAccount, takenBy } = await import("../../lib/instance-account");
    const [prod] = await db.select().from(s.instance);
    const one = async (id: string, opts?: { now?: boolean }) => (await accountsOf([id], opts)).get(id);

    assert((await one(prod.id))?.name === "Root Team", "a Coolify says which team its token belongs to, an older one too");
    assert(asked.join() === "GET /api/v1/team,GET /api/v1/teams/current", "with reads only", asked);
    asked = [];
    team = "Shop";
    assert((await one(prod.id))?.name === "Root Team" && asked.length === 0, "it isn't asked on every page");
    assert((await one(prod.id, { now: true }))?.name === "Shop", "Check now asks again");
    down = true;
    assert((await one(prod.id, { now: true }))?.name === "Shop", "one that is down keeps the name it had");
    down = false;

    // The same account is connected once.
    const mine = { organizationId: prod.organizationId, integrationId: prod.integrationId, baseUrl: prod.baseUrl };
    const same = await takenBy({ ...mine, secret: "2|same-team" });
    assert(same?.alias === "prod" && same.by === "account" && same.account === "Shop", "another key of a team already connected is refused, naming the connection that has it", same);
    assert((await takenBy({ ...mine, baseUrl: `${prod.baseUrl}/`, secret: "1|coolify-key" }))?.by === "key", "so is the same key");
    assert((await takenBy({ ...mine, secret: "3|other-team" })) === null, "another team of the same Coolify isn't");
    assert((await takenBy({ ...mine, baseUrl: "https://other.example.com", secret: "2|same-team" })) === null, "nor the same team number on another Coolify");
    assert((await takenBy({ ...mine, organizationId: newId(), secret: "2|same-team" })) === null, "nor someone else's connection");
    assert((await takenBy({ ...mine, secret: "2|same-team", except: prod.id })) === null, "a connection can get a new key for its own account");
    const other = newId();
    await db.insert(s.instance).values({ id: other, ...mine, alias: "other", credential: encryptCredential("3|other-team"), lastStatus: "ok" });
    assert((await takenBy({ ...mine, secret: "2|same-team", except: other, mayStay: true }))?.alias === "prod", "but not one for an account another connection has");
    await db.update(s.instance).set({ credential: encryptCredential("1|coolify-key") }).where(eq(s.instance.id, other));
    assert((await takenBy({ ...mine, secret: "2|same-team", except: other, mayStay: true })) === null, "two that already share one can both get new keys");
    await db.delete(s.instance).where(eq(s.instance.id, other));
    await db.update(s.instance).set({ credential: encryptCredential("9|revoked") }).where(eq(s.instance.id, prod.id));
    assert((await takenBy({ ...mine, secret: "2|same-team" }))?.alias === "prod", "one whose key stopped working still counts, by what it said last");
    down = true;
    assert((await takenBy({ ...mine, secret: "2|same-team" })) === null, "an app that doesn't answer never stops anyone");
    down = false;

    await db.update(s.instance).set({ credential: encryptCredential("wrong") }).where(eq(s.instance.id, prod.id));
    await noteAccount(prod.id);
    assert(!(await one(prod.id)), "a new key never keeps the old one's name");

    const openrouter = await db.query.integration.findFirst({ where: and(eq(s.integration.slug, "openrouter"), eq(s.integration.official, true)) });
    const id = newId();
    await db.insert(s.instance).values({ id, organizationId: prod.organizationId, integrationId: openrouter!.id, alias: "or", baseUrl: "https://openrouter.ai", credential: encryptCredential("sk-or-v1-abc"), keyHint: { start: "sk-", end: "1c96" }, lastStatus: "ok" });
    const key = await one(id);
    assert(key?.keyOnly && key.name === "Key sk-••••1c96", "an app that can't say shows the key's ends", key);
    const [row] = await db.select({ name: s.instance.accountName }).from(s.instance).where(eq(s.instance.id, id));
    assert(row.name === null, "which aren't kept as an account's name");
  } finally {
    await flow.close();
    coolify.close();
  }
  console.log("All passed");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
