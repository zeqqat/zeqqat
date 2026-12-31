// YouTube (@zeqqat/youtube) through the real database, catalog, executor and
// sign-in code, with Google and the link's server stood in for here.
//
//   pnpm exec tsx tests/e2e/youtube-flow.ts

import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54377;
let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok ? `\n      ${typeof extra === "string" ? extra : JSON.stringify(extra)}` : ""}`);
  if (!ok) failures++;
}

// A 40 MB video on the internet, at 93.184.216.34.
const FILE = Buffer.concat([Buffer.from("\0\0\0\x18ftypmp42", "latin1"), Buffer.alloc(40 * 1024 ** 2, 3)]);
const media = http.createServer((req, res) => {
  if (req.url === "/v.mp4") res.writeHead(200, { "content-length": FILE.length }).end(FILE);
  else if (req.url === "/inside.mp4") res.writeHead(302, { location: "https://10.0.0.1/v.mp4" }).end();
  else res.writeHead(200).end("<!doctype html><title>A page</title>");
});
https.request = ((url: URL, opts: http.RequestOptions, cb: (r: http.IncomingMessage) => void) =>
  http.request({ host: "127.0.0.1", port: (media.address() as AddressInfo).port, path: url.pathname, signal: opts.signal }, cb)) as typeof https.request;

const SESSION = "https://youtube.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=AEM5jnGXBXakuGtoyG4yF3c9ukR4bAZPA6NExBBX";
const channel = { id: "UCuAXFkgsw1L7xaCfnd5JJOw", snippet: { title: "Ann's kitchen", customUrl: "@annskitchen", thumbnails: { default: { url: "https://yt3.ggpht.com/ann" } } }, contentDetails: { relatedPlaylists: { uploads: "UUuAXFkgsw1L7xaCfnd5JJOw" } }, statistics: { subscriberCount: "12" } };
let about: { snippet?: object; status?: object } = {};
let hash = createHash("sha256");
let got = 0;
let made = 0;
let signedOut = false;
let revoked = "";
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (!url.hostname.endsWith("googleapis.com")) return realFetch(input, init);
  const json = (status: number, v: unknown) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
  if (url.pathname === "/revoke") return ((revoked += new URLSearchParams(String(init?.body)).get("token")), json(200, {}));
  if (url.hostname === "oauth2.googleapis.com") return json(400, { error: "invalid_grant" });
  const video = () => ({ id: "dQw4w9WgXcQ", snippet: about.snippet, status: about.status });
  const h = new Headers(init?.headers);
  if (url.searchParams.has("upload_id")) {
    const m = /^bytes (\d+)-\d+\/(\d+|\*)$/.exec(h.get("content-range") ?? "");
    if (m && Number(m[1]) === got) {
      const bytes = init!.body as Uint8Array;
      hash.update(bytes);
      got += bytes.length;
      if (got === Number(m[2])) made++;
    }
    return made && got ? json(201, video()) : new Response(null, { status: 308, headers: got ? { range: `bytes=0-${got - 1}` } : {} });
  }
  if (signedOut || h.get("authorization") !== "Bearer ya29.ann") return json(401, { error: { message: "Invalid Credentials" } });
  if (url.pathname === "/upload/youtube/v3/videos") {
    about = JSON.parse(String(init?.body));
    [hash, got, made] = [createHash("sha256"), 0, 0];
    return new Response(null, { status: 200, headers: { location: SESSION } });
  }
  if (url.pathname === "/youtube/v3/channels") return json(200, { items: [channel] });
  if (init?.method === "PUT") return json(200, { ...video(), ...(about = { ...about, ...JSON.parse(String(init.body)) }) });
  return json(200, { items: [video()] });
};

async function main() {
  await new Promise<void>((r) => media.listen(0, "127.0.0.1", r));
  const parent = mkdtempSync(join(tmpdir(), "zeqqat-youtube-pg-"));
  chmodSync(parent, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("youtube");
  let closePool = async () => {};
  try {
    Object.assign(process.env, {
      DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/youtube`,
      ZEQQAT_PUBLIC_URL: "https://zeqqat.example",
      ZEQQAT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      ZEQQAT_YOUTUBE_CLIENT_ID: "",
      ZEQQAT_YOUTUBE_CLIENT_SECRET: "",
      ZEQQAT_GOOGLE_APPS_CLIENT_ID: "zeqqat",
      ZEQQAT_GOOGLE_APPS_CLIENT_SECRET: "secret",
      ZEQQAT_TELEMETRY: "0",
      ZEQQAT_TEST_INSTALL: "1",
    });
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { and, desc, eq } = await import("drizzle-orm");
    const s = await import("../../db/schema");
    const { db } = await import("../../db");
    closePool = async () => {
      await (db as unknown as { $client: { end(): Promise<void> } }).$client.end().catch(() => {});
    };
    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });
    const { newId } = await import("../../lib/id");
    const { syncOfficialCatalog } = await import("../../lib/official-catalog");
    const { encryptCredential } = await import("../../lib/crypto");
    const { encodeOAuthCredential } = await import("../../lib/mcp-oauth");
    const { lookAtAccount } = await import("../../lib/oauth-account");
    const { takenBy } = await import("../../lib/instance-account");
    const { saveSignInAgain, signInInstance, signInView } = await import("../../lib/sign-in-again");
    const { giveInstance } = await import("../../lib/instance-ops");
    const { primaryConnection } = await import("../../lib/connections");
    const { runEndpoint } = await import("../../lib/executor");

    const userId = newId();
    await db.insert(s.user).values({ id: userId, name: "Ann", email: "ann@example.com", emailVerified: true } as typeof s.user.$inferInsert);
    const orgId = newId();
    await db.insert(s.organization).values({ id: orgId, slug: "ann", displayName: "Ann", kind: "personal", ownerUserId: userId } as typeof s.organization.$inferInsert);
    await db.insert(s.membership).values({ id: newId(), organizationId: orgId, userId, role: "owner" } as typeof s.membership.$inferInsert);
    const wsId = newId();
    await db.insert(s.workspace).values({ id: wsId, organizationId: orgId, slug: "main", name: "main" });

    const youtube = () => db.query.integration.findFirst({ where: and(eq(s.integration.slug, "youtube"), eq(s.integration.official, true)) });
    await syncOfficialCatalog();
    check("without a client of its own there is no YouTube app, though Google Analytics has one", !(await youtube()));
    Object.assign(process.env, { ZEQQAT_YOUTUBE_CLIENT_ID: "yt", ZEQQAT_YOUTUBE_CLIENT_SECRET: "yt-secret" });
    await syncOfficialCatalog();
    const app = (await youtube())!;
    check("with one, there is", !!app);

    const look = await lookAtAccount("youtube", "ya29.ann");
    check("the sign-in says which channel it is", look.status === "ok" && look.name === "Ann's kitchen (@annskitchen)" && look.ids[0] === channel.id, look);
    const credential = encryptCredential(
      encodeOAuthCredential({ accessToken: "ya29.ann", refreshToken: "r", expiresAt: Date.now() + 3600_000, tokenEndpoint: "https://oauth2.googleapis.com/token", clientId: "yt", clientSecret: null, resource: "", provider: "youtube", account: [channel.id], accountName: "Ann's kitchen (@annskitchen)" }),
    );
    check("and Manage shows its name, with no key to paste", JSON.stringify(signInView(credential, "youtube", "YouTube")) === '{"with":"Google","takesKey":false,"as":"Ann\'s kitchen (@annskitchen)"}', signInView(credential, "youtube", "YouTube"));
    const id = newId();
    await db.insert(s.instance).values({ id, organizationId: orgId, integrationId: app.id, alias: "kitchen", baseUrl: "https://youtube.googleapis.com", credential, lastStatus: "ok", createdByUserId: userId });
    await giveInstance(db, wsId, id);

    // A second connection is for a second channel.
    const where = { organizationId: orgId, integrationId: app.id, baseUrl: "https://youtube.googleapis.com", secret: "ya29.ann" };
    const kitchenId = channel.id;
    check("a channel that is connected can't be connected again", JSON.stringify(await takenBy(where)) === '{"alias":"kitchen","by":"account","account":"Ann\'s kitchen (@annskitchen)"}', await takenBy(where));
    channel.id = "UCother";
    check("another channel can", (await takenBy(where)) === null);
    channel.id = kitchenId;
    check("and so can this one on its own instance", (await takenBy({ ...where, except: id })) === null);
    check("another account's channels don't count", (await takenBy({ ...where, organizationId: newId() })) === null);
    const again = { accessToken: "ya29.ann", refreshToken: "r", expiresAt: Date.now() + 3600_000, tokenEndpoint: "https://oauth2.googleapis.com/token", clientId: "yt", clientSecret: null, resource: "", provider: "youtube" as const };
    const second = newId();
    await db.insert(s.instance).values({ id: second, organizationId: orgId, integrationId: app.id, alias: "garden", baseUrl: "https://youtube.googleapis.com", credential: encryptCredential(encodeOAuthCredential({ ...again, account: ["UCgarden"], accountName: "Garden" })), lastStatus: "ok", createdByUserId: userId });
    const garden = (await signInInstance(orgId, second))!;
    check("signing in again never lands on another connection's channel", JSON.stringify([await saveSignInAgain(garden, again, { anyAccount: false }), await saveSignInAgain(garden, again, { anyAccount: true })]) === '[{"taken":"kitchen"},{"taken":"kitchen"}]');
    check("signing in again with its own channel works", (await saveSignInAgain((await signInInstance(orgId, id))!, again, { anyAccount: false })) === "again");
    // One already on the wrong channel can be moved to its own.
    const kitchen = channel.id;
    await db.update(s.instance).set({ credential }).where(eq(s.instance.id, second));
    channel.id = "UCgarden";
    check("a connection on the wrong channel can be moved to the right one", (await saveSignInAgain(garden, again, { anyAccount: true })) === "again");
    channel.id = kitchen;
    await db.delete(s.instance).where(eq(s.instance.id, second));
    await primaryConnection({ workspaceId: wsId, organizationId: orgId, organizationSlug: "ann", workspaceSlug: "main" } as Parameters<typeof primaryConnection>[0], userId);
    const [conn] = await db.select().from(s.connection).where(eq(s.connection.workspaceId, wsId));
    const ctx = { organizationId: orgId, organizationSlug: "ann", organizationKind: "personal", workspaceId: wsId, oauthClientId: null, userId, connectionId: conn.id, callerRole: "admin", reason: "test", requestId: null, loopLapId: null } as unknown as Parameters<typeof runEndpoint>[0];
    const run = (endpointName: string, kind: string, inputs: Record<string, unknown>) => runEndpoint(ctx, { endpointName, kind, instanceAlias: "kitchen", inputs });
    const data = (r: Awaited<ReturnType<typeof run>>) => (r.ok ? r.data : {}) as Record<string, unknown>;
    const lastLog = async () => (await db.select().from(s.callLog).orderBy(desc(s.callLog.createdAt)).limit(1))[0];

    // Which channel it is, asked of YouTube and kept beside the name typed.
    const { accountsOf, noteAccount } = await import("../../lib/instance-account");
    const known = async () => (await db.select({ name: s.instance.accountName, image: s.instance.accountImage, at: s.instance.accountAt }).from(s.instance).where(eq(s.instance.id, id)))[0];
    check("the pages show which channel it is, also one connected before Zeqqat asked", JSON.stringify((await accountsOf([id])).get(id)) === '{"name":"Ann\'s kitchen (@annskitchen)","image":"https://yt3.ggpht.com/ann"}', await known());
    const day = 24 * 3600_000;
    const aged = (days: number) => db.update(s.instance).set({ accountAt: new Date(Date.now() - days * day) }).where(eq(s.instance.id, id));
    channel.snippet.title = "Ann cooks";
    check("the answer is kept for a day", (await accountsOf([id])).get(id)?.name === "Ann's kitchen (@annskitchen)");
    await aged(2);
    check("a new name shows after that", (await accountsOf([id])).get(id)?.name === "Ann cooks (@annskitchen)");
    channel.snippet.title = "Ann's kitchen";
    signedOut = true;
    await noteAccount(id);
    check("a name never outlives the sign-in it came from", (await known()).name === null);
    signedOut = false;
    await noteAccount(id);
    check("and is there right after connecting", (await known()).name === "Ann's kitchen (@annskitchen)", await known());

    const { contextFrom, reachableInstances } = await import("../../lib/mcp-context");
    const seen = contextFrom(ctx as unknown as Parameters<typeof contextFrom>[0], await reachableInstances(ctx)).integrations[0].instances[0];
    check("the AI sees which channel an instance is", seen.name === "kitchen" && seen.account === "Ann's kitchen (@annskitchen)" && !JSON.stringify(seen).includes("ya29"), seen);
    const open = contextFrom(ctx as unknown as Parameters<typeof contextFrom>[0], await reachableInstances({ ...ctx, callerRole: "public" } as unknown as Parameters<typeof reachableInstances>[0])).integrations[0].instances[0];
    check("but nobody does on a public MCP URL", open.name === "kitchen" && !open.account, open);

    let r = await run("channels.list", "read", {});
    check("the channel can be read, its uploads playlist too", r.ok && JSON.stringify(r.data).includes("UUuAXFkgsw1L7xaCfnd5JJOw"), r);

    const memory = process.memoryUsage().arrayBuffers;
    r = await run("videos.insert", "create", { videoUrl: "https://93.184.216.34/v.mp4", title: "Soup", privacyStatus: "private" });
    check("a video goes up from a link", r.ok && data(r).state === "done" && data(r).url === "https://youtu.be/dQw4w9WgXcQ", r);
    check("byte for byte", hash.digest("hex") === createHash("sha256").update(FILE).digest("hex") && got === FILE.length, got);
    check("without being held whole", process.memoryUsage().arrayBuffers - memory < FILE.length, process.memoryUsage().arrayBuffers - memory);
    const log = await lastLog();
    check("and it is in Activity, with no sign-in in it", log.outcome === "ok" && !JSON.stringify(log).includes("ya29"), log);

    r = await run("videos.insert", "create", { videoUrl: "https://93.184.216.34/v.mp4", title: "Soup" });
    check("no upload without saying who can see it", !r.ok && /privacyStatus/.test(r.text) && r.sent === undefined, r);
    for (const [videoUrl, why] of [["https://169.254.169.254/latest", /private network/], ["https://93.184.216.34/inside.mp4", /private network/], ["http://93.184.216.34/v.mp4", /https/], ["https://93.184.216.34/watch", /a page/]] as const) {
      made = 0;
      r = await run("videos.insert", "create", { videoUrl, title: "Soup", privacyStatus: "private" });
      check(`${videoUrl} is refused before YouTube hears of it`, !r.ok && why.test(r.text) && r.sent === undefined && !/Could not reach/.test(r.text), r);
    }

    r = await run("videos.insert", "create", { title: "From the AI", privacyStatus: "private" });
    const { uploadId, uploadTo, command } = data(r) as Record<string, string>;
    check("an AI with the file gets the address and the command, neither hidden", r.ok && uploadTo === SESSION && command.includes(SESSION) && /^up_[0-9a-f]{18}$/.test(uploadId), r);
    check("also in the text agents read", r.ok && r.text.includes(SESSION) && r.text.includes("run the command"), r);
    await fetch(uploadTo, { method: "PUT", headers: { "content-range": `bytes 0-${FILE.length - 1}/${FILE.length}` }, body: FILE });
    r = await run("uploads.get", "read", { uploadId });
    check("then the video", r.ok && data(r).state === "done" && data(r).title === "From the AI", r);

    r = await run("videos.update", "edit", { id: "dQw4w9WgXcQ", privacyStatus: "public" });
    check("a private video is published with an edit", r.ok && data(r).privacyStatus === "public", r);
    r = await run("videos.update", "create", { id: "dQw4w9WgXcQ", privacyStatus: "public" });
    check("and only as an edit", !r.ok && /edit tool/.test(r.text), r);
    r = await run("videos.delete", "delete", { id: "dQw4w9WgXcQ" });
    check("deleting is off until someone turns it on", !r.ok && /isn't allowed/.test(r.text), r);

    const { forgetYoutubeAnswers } = await import("../../lib/youtube-data");
    const { disconnectInstances } = await import("../../lib/instance-ops");
    const answers = async () => (await db.select().from(s.callLog)).filter((c) => c.responseBody !== null);
    const [old] = await answers();
    await db.update(s.callLog).set({ createdAt: new Date(Date.now() - 31 * 24 * 3600_000) }).where(eq(s.callLog.id, old.id));
    const before = (await answers()).length;
    await forgetYoutubeAnswers();
    const [kept] = await db.select().from(s.callLog).where(eq(s.callLog.id, old.id));
    check("after 30 days what YouTube answered is gone, not that it was asked", before > 1 && (await answers()).length === before - 1 && kept.responseBody === null && kept.toolName === old.toolName && JSON.stringify(kept.requestArgs) === JSON.stringify(old.requestArgs), kept);

    signedOut = true;
    r = await run("videos.update", "edit", { id: "dQw4w9WgXcQ", title: "x" });
    check("a removed sign-in says who signs in again", !r.ok && /Sign in again/.test(r.text), r);

    await disconnectInstances(orgId, [id], null);
    check("disconnecting takes the sign-in back at Google", revoked === "r", revoked);
    check("and leaves nothing YouTube answered", (await answers()).length === 0 && (await db.select().from(s.callLog)).length > 5, await answers());
  } finally {
    await closePool();
    await pg.stop();
    media.close();
  }
  console.log(failures ? `\n${failures} failed` : "\nAll passed");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
