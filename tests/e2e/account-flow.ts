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
const coolify = http.createServer((req, res) => {
  asked.push(`${req.method} ${req.url}`);
  const say = (status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (down) return say(503, { message: "down" });
  if (req.headers.authorization !== "Bearer 1|coolify-key") return say(401, { message: "Unauthenticated." });
  return req.url === "/api/v1/teams/current" ? say(200, { id: 0, name: team }) : say(404, { message: "Not found." });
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
    const { accountsOf, noteAccount } = await import("../../lib/instance-account");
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
