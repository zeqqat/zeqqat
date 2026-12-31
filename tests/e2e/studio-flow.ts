// Paying Zeqqat end to end (lib/paid): money in through Paystack, videos,
// images and voiceovers made with Zeqqat's own accounts, and the balance
// right after each. A real Postgres and the real executor and workflow
// engine, against stand-ins for Paystack, Vercel AI Gateway and OpenRouter.
// Nothing here reaches any of them or costs anything.
//
//   pnpm exec tsx tests/e2e/studio-flow.ts
//
// tests/e2e/studio.spec.ts runs it in CI.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { assert, openFlow, runFlow } from "./flow-setup";

const VERCEL_KEY = `vck_${"7a".repeat(28)}`;
const OPENROUTER_KEY = `sk-or-v1-${"7b".repeat(32)}`;
const PAYSTACK_KEY = `sk_test_${"7c".repeat(20)}`;
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(50_000, 7)]);
const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(20_000, 9)]);
const MP4 = Buffer.concat([Buffer.from("0000001866747970", "hex"), Buffer.from("isom"), Buffer.alloc(200_000, 3)]);

type Json = Record<string, unknown>;
const asked: { path: string; body: Json | null }[] = [];
const paidWith = (path: string) => asked.filter((a) => a.path === path).length;
// What the stand-ins do next.
const mood = { broke: false, videoFails: false, videoAsLink: false, hangUp: false };
const payments = new Map<string, { amount: number; currency: string; status: string }>();

function standIn(): Promise<Server> {
  const jobs = new Map<string, { asked: number; fails: boolean; asLink: boolean }>();
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const path = (req.url ?? "/").split("?")[0];
    const body = raw ? (JSON.parse(raw) as Json) : null;
    const json = (status: number, v: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(v));
    };
    const key = req.headers.authorization?.replace("Bearer ", "");

    // Paystack.
    if (path.startsWith("/transaction/")) {
      if (key !== PAYSTACK_KEY) return json(401, { status: false, message: "Invalid key" });
      if (path === "/transaction/initialize") {
        payments.set(String(body?.reference), { amount: Number(body?.amount), currency: String(body?.currency), status: "abandoned" });
        asked.push({ path, body });
        return json(200, { status: true, message: "Authorization URL created", data: { authorization_url: "https://checkout.paystack.com/3ni8kdavz62431k", access_code: "3ni8kdavz62431k", reference: body?.reference } });
      }
      const reference = path.split("/").at(-1)!;
      const p = payments.get(reference);
      return p ? json(200, { status: true, message: "Verification successful", data: { reference, ...p } }) : json(404, { status: false, message: "Transaction reference not found" });
    }

    // The large video, which Vercel serves itself.
    if (path === "/v4/ai/video-model/content") {
      res.writeHead(200, { "content-type": "video/mp4", "content-length": MP4.length });
      return res.end(MP4);
    }

    asked.push({ path, body });
    if (mood.hangUp) return req.socket.destroy();

    // OpenRouter.
    if (path.startsWith("/api/v1/")) {
      if (key !== OPENROUTER_KEY) return json(401, { error: { message: "No auth" } });
      const job = /\/(videos|images\/jobs|audio\/speech\/jobs)\/([^/]+)$/.exec(path);
      if (!job) return json(202, { id: "gen-1", polling_url: "x", status: "pending" });
      return json(200, { id: "gen-1", status: "completed", urls: ["https://openrouter.ai/api/v1/images/media/abc"], expires_at: Math.floor(Date.now() / 1000) + 86_400, usage: { cost: 0.04 } });
    }

    // Vercel AI Gateway.
    if (key !== VERCEL_KEY) return json(401, { error: { message: "Invalid API key" } });
    if (mood.broke) return json(402, { error: { message: "Insufficient credits on team acme-secret", type: "insufficient_funds" } });
    if (path === "/v4/ai/video-model/start") {
      const id = `job_${jobs.size + 1}`;
      jobs.set(id, { asked: 0, fails: mood.videoFails, asLink: mood.videoAsLink });
      return json(200, { operation: { gatewayJobId: id } });
    }
    if (path === "/v4/ai/video-model/status") {
      const id = String((body?.operation as Json).gatewayJobId);
      const job = jobs.get(id)!;
      if (++job.asked < 2) return json(200, { status: "pending" });
      if (job.fails) return json(200, { status: "error", error: "The prompt was turned down." });
      const video = job.asLink ? { type: "url", url: `http://${req.headers.host}/v4/ai/video-model/content?token=t`, mediaType: "video/mp4" } : { type: "base64", data: MP4.toString("base64"), mediaType: "video/mp4" };
      return json(200, { status: "completed", videos: [video], providerMetadata: { gateway: { cost: "1.0" } } });
    }
    // Google's image model answers as a chat, and says no cost.
    if (path === "/v1/chat/completions") return json(200, { id: "gen_1", choices: [{ message: { content: "", images: [{ image_url: { url: `data:image/png;base64,${PNG.toString("base64")}` } }] } }] });
    if (path === "/v4/ai/speech-model") return json(200, { audio: MP3.toString("base64"), providerMetadata: { gateway: { cost: "0.00006" } } });
    json(404, { error: { message: "Not found" } });
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

async function main() {
  const server = await standIn();
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(process.env, {
    ZEQQAT_PAID: "1",
    ZEQQAT_PAID_PROVIDER: "vercel",
    ZEQQAT_PAID_VERCEL_KEY: VERCEL_KEY,
    ZEQQAT_PAID_VERCEL_URL: url,
    ZEQQAT_PAID_OPENROUTER_KEY: OPENROUTER_KEY,
    ZEQQAT_PAID_OPENROUTER_URL: url,
    ZEQQAT_PAID_MARGIN: "25",
    ZEQQAT_PAID_TOPUPS: "5,10",
    ZEQQAT_PAYSTACK_SECRET_KEY: PAYSTACK_KEY,
    ZEQQAT_PAYSTACK_URL: url,
    ZEQQAT_PAYSTACK_CURRENCY: "KES",
    ZEQQAT_PAYSTACK_PER_DOLLAR: "130",
  });
  const flow = await openFlow({ port: 54353, slug: "zeqqat_studio", url: "http://localhost:3000", key: "", alias: "studio" });
  const { run, db, s, ctx } = flow;
  const { eq, sql } = await import("drizzle-orm");
  const { balanceOf } = await import("../../lib/paid/ledger");
  const { startTopup, confirmTopup } = await import("../../lib/paid/paystack");
  const { finishOpenWork, runStudio } = await import("../../lib/paid/studio");
  const { readMadeFile } = await import("../../lib/made-files");
  const org = ctx.organizationId;

  const has = async (available: number, held: number, msg: string) => {
    const b = await balanceOf(org);
    const [{ total }] = await db.select({ total: sql<string>`coalesce(sum(${s.paidEntry.amount}), 0)` }).from(s.paidEntry).where(eq(s.paidEntry.organizationId, org));
    assert(b.available === available && b.held === held && Number(total) === available + held, msg, { ...b, entries: total, wanted: { available, held } });
  };
  const opens = async (link: string, bytes: Buffer) => {
    const f = await readMadeFile(link.split("/files/")[1] ?? "", null);
    return !!f && f !== "outside" && Buffer.compare(f.bytes, bytes) === 0;
  };
  const linkOf = (r: Awaited<ReturnType<typeof run>>) => (r.ok ? ((r.data as { links?: { url: string }[] }).links?.[0]?.url ?? "") : "");

  try {
    for (const [ask, want] of [["generate a video", "makeVideo"], ["text to speech", "makeVoiceover"], ["generate an image", "makeImage"]] as const) await flow.finds(ask, want);

    // Nothing on the balance: nothing is asked for.
    const poor = await run("makeImage", { prompt: "A red bicycle" }, "create");
    assert(!poor.ok && poor.text.includes("the balance has $0.00") && poor.text.includes("/ann/balance") && asked.length === 0, "with no money nothing is made, and the person is told where to add some", poor.text);

    // Money in. Only what Paystack itself says counts, and only once.
    const pay = async (amount: number) => {
      const r = await startTopup({ organizationId: org, account: ctx.organizationSlug, userId: ctx.userId!, email: "ann@example.com", amount });
      assert("url" in r && r.url.startsWith("https://checkout.paystack.com/"), `a payment of $${amount} goes to Paystack's page`, r);
      return String(asked.at(-1)!.body!.reference);
    };
    assert("error" in (await startTopup({ organizationId: org, account: ctx.organizationSlug, userId: ctx.userId!, email: "ann@example.com", amount: 7 })), "only the amounts on offer can be paid");
    const first = await pay(5);
    const sent = asked.at(-1)!.body!;
    assert(sent.amount === "65000" && sent.currency === "KES" && JSON.stringify(sent.channels) === '["card","mobile_money"]', "in shillings, by card or M-Pesa", sent);
    assert((await confirmTopup(first)).state === "waiting", "saying it was paid isn't enough");
    await has(0, 0, "so nothing is added");
    payments.set(first, { amount: 100, currency: "KES", status: "success" });
    assert((await confirmTopup(first)).state === "wrong", "a smaller amount than asked for adds nothing");
    await has(0, 0, "and the balance stays empty");
    payments.set(first, { amount: 65_000, currency: "KES", status: "success" });
    await Promise.all(Array.from({ length: 5 }, () => confirmTopup(first)));
    await has(5_000_000, 0, "a payment told five times at once is added once");
    assert((await confirmTopup("zq-000000000000000000000000000000000000")).state === "unknown", "a payment that isn't ours is ignored");

    // An image: made while waiting. No cost given, so the list price: 3.36
    // cents and a quarter on top.
    const image = await run("makeImage", { prompt: "A red bicycle", shape: "1:1" }, "create");
    assert(image.ok && (await opens(linkOf(image), PNG)) && image.text.includes("It cost $0.042"), "an image gives a link that opens it, and says the price", image.text);
    await has(4_958_000, 0, "and takes the price from the balance");

    const voice = await run("makeVoiceover", { text: "Karibu", voice: "deep_man" }, "create");
    assert(voice.ok && (await opens(linkOf(voice), MP3)) && asked.at(-1)!.body!.voice === "onyx", "a voiceover too, in the voice asked for", voice.text);
    await has(4_957_925, 0, "for what the provider took and the margin");

    // A video: set aside, then settled to what it really took ($1.00).
    const video = await run("makeVideo", { prompt: "A boda boda at sunrise", quality: "best", seconds: 8 }, "create");
    const id = video.ok ? String((video.data as Json).id) : "";
    assert(video.ok && video.text.includes(`getWork with id ${id}`), "a video starts and says what to ask", video.text);
    await has(957_925, 4_000_000, "with its highest price set aside");
    const second = await run("makeVideo", { prompt: "Another", quality: "best" }, "create");
    assert(!second.ok && paidWith("/v4/ai/video-model/start") === 1, "money set aside can't be spent twice", second.text);
    const stranger = await runStudio({ organizationId: ctx.workspaceId, organizationSlug: "x", workspaceId: ctx.workspaceId, instanceId: "x", userId: null }, "getWork", { id });
    assert(!stranger.ok, "another account can't see it");
    const early = await run("getWork", { id }, "read");
    assert(early.ok && (early.data as Json).status === "working", "it isn't done at once");
    // Asked twice at the same moment: charged once.
    const [done, twin] = await Promise.all([run("getWork", { id }, "read"), run("getWork", { id }, "read")]);
    assert(done.ok && twin.ok && (await opens(linkOf(done), MP4)) && linkOf(done) === linkOf(twin), "then it gives a link that opens the video", done.text);
    await has(3_707_925, 0, "and only what it took plus the margin is charged, once");
    const again = await run("getWork", { id }, "read");
    assert(again.ok && linkOf(again) === linkOf(done), "asking again gives the same link and charges nothing");

    // Nobody pays for what wasn't made.
    mood.videoFails = true;
    const doomed = await run("makeVideo", { prompt: "x", seconds: 4 }, "create");
    mood.videoFails = false;
    const doomedId = doomed.ok ? String((doomed.data as Json).id) : "";
    await run("getWork", { id: doomedId }, "read");
    const failed = await run("getWork", { id: doomedId }, "read");
    assert(!failed.ok && failed.text.includes("Nothing was charged"), "a video that fails says so", failed.text);
    mood.broke = true;
    const broke = await run("makeImage", { prompt: "x" }, "create");
    mood.broke = false;
    assert(!broke.ok && broke.text.includes("on Zeqqat's side") && !/acme|credits/i.test(broke.text), "when Zeqqat's own account is empty, the person hears only that it isn't them", broke.text);
    mood.hangUp = true;
    const lost = await run("makeImage", { prompt: "x" }, "create");
    mood.hangUp = false;
    assert(!lost.ok && lost.sent === "maybe" && lost.text.includes("Nothing was charged"), "nor for a call that never came back", lost.text);
    await has(3_707_925, 0, "and all of it is back on the balance");

    // Work nobody asks about is finished anyway, and a large video that
    // Vercel would only serve for ten minutes is kept.
    mood.videoAsLink = true;
    const left = await run("makeVideo", { prompt: "x", seconds: 4 }, "create");
    mood.videoAsLink = false;
    for (let i = 0; i < 2; i++) {
      await db.update(s.paidWork).set({ nextCheckAt: new Date(0) }).where(eq(s.paidWork.status, "working"));
      await Promise.all([finishOpenWork(), finishOpenWork()]);
    }
    const [row] = await db.select().from(s.paidWork).where(eq(s.paidWork.id, String((left as { data: Json }).data.id)));
    assert(row.status === "done" && (await opens(row.links![0].url, MP4)), "a video nobody came back for is finished and kept", row);
    // $0.60 at most and 25% on top was set aside, less than the $1.00 it took.
    await has(2_957_925, 0, "for never more than was set aside");
    const held = await db.insert(s.paidWork).values({ ...row, id: crypto.randomUUID(), status: "starting", hold: 1_000, charged: null, links: null, createdAt: new Date(Date.now() - 3_600_000), finishedAt: null }).returning();
    await db.update(s.paidBalance).set({ available: sql`${s.paidBalance.available} - 1000`, held: sql`${s.paidBalance.held} + 1000` }).where(eq(s.paidBalance.organizationId, org));
    await finishOpenWork();
    assert((await db.select().from(s.paidWork).where(eq(s.paidWork.id, held[0].id)))[0].status === "failed", "work cut off by a restart is closed");
    await has(2_957_925, 0, "and its money comes back");

    // Ten calls at once with money for three: exactly three are made.
    await db.update(s.paidBalance).set({ available: 240_000 }).where(eq(s.paidBalance.organizationId, org));
    const before = paidWith("/v1/chat/completions");
    const many = await Promise.all(Array.from({ length: 10 }, (_, i) => run("makeImage", { prompt: `Number ${i}` }, "create")));
    const made = many.filter((r) => r.ok).length;
    const b = await balanceOf(org);
    assert(made >= 3 && made <= 5 && paidWith("/v1/chat/completions") - before === made && b.available === 240_000 - made * 42_000 && b.available >= 0 && b.held === 0, "calls at the same moment can't overspend the balance", { made, ...b });
    await db.update(s.paidBalance).set({ available: 2_957_925 - made * 42_000 }).where(eq(s.paidBalance.organizationId, org));
    await has(2_957_925 - made * 42_000, 0, "and the books still add up");

    // OpenRouter instead, chosen by one setting.
    process.env.ZEQQAT_PAID_PROVIDER = "openrouter";
    const other = await run("makeImage", { prompt: "A kettle" }, "create");
    const otherId = other.ok ? String((other.data as Json).id) : "";
    const link = await run("getWork", { id: otherId }, "read");
    assert(linkOf(link).startsWith("https://openrouter.ai/") && link.ok && /It cost \$0\.052[78],/.test(link.text), "OpenRouter can make it instead, with its fee on credits counted in", link.text);
    process.env.ZEQQAT_PAID_PROVIDER = "vercel";

    // A loop: asks once, then makes the video and waits, with no AI.
    const second10 = await pay(10);
    payments.set(second10, { amount: 130_000, currency: "KES", status: "success" });
    await confirmTopup(second10);
    const steps = await flow.lap(
      [
        { id: "start", calls: "zeqqat_studio.makeVideo", inputs: { prompt: "{{vars.idea}}", seconds: 4 }, outputs: { id: "id" } },
        { id: "wait", calls: "zeqqat_studio.getWork", inputs: { id: "{{steps.make.start.id}}" }, poll: { until: 'result.status != "working"', every_s: 5, for_s: 60 }, outputs: { link: "links.0.url", charged: "charged" } },
      ],
      { idea: { value: "A blue kettle", about: "What to film" } },
    );
    const last = steps.at(-1)!.output as { link: string; charged: string };
    assert((await opens(last.link, MP4)) && last.charged === "$0.75", "a loop makes a video from the balance", last);

    // Paystack gives a payment back: so does the balance.
    const was = (await balanceOf(org)).available;
    payments.set(second10, { amount: 130_000, currency: "KES", status: "reversed" });
    await Promise.all([confirmTopup(second10), confirmTopup(second10)]);
    await has(was - 10_000_000, 0, "a payment given back is taken off once");
    payments.set(first, { amount: 65_000, currency: "KES", status: "reversed" });
    await confirmTopup(first);
    await has(was - 15_000_000, 0, "below zero when it was spent already");
    assert((await balanceOf(org)).available < 0, "which it was here");
    const debt = await run("makeImage", { prompt: "x" }, "create");
    assert(!debt.ok && debt.text.includes("Not made"), "and nothing is made until that is made good");
    payments.set(second10, { amount: 130_000, currency: "KES", status: "success" });
    await confirmTopup(second10);
    await has(was - 15_000_000, 0, "it can't be added again");

    // Switched off: nothing more is made, and the key was never anywhere.
    process.env.ZEQQAT_PAID = "";
    const off = await run("makeImage", { prompt: "x" }, "create");
    assert(!off.ok && off.text.includes("switched off"), "switched off, it makes nothing", off.text);
    const everything = (await flow.logs()) + JSON.stringify([image, video, broke, await db.select().from(s.paidWork)]);
    assert(![VERCEL_KEY, OPENROUTER_KEY, PAYSTACK_KEY].some((k) => everything.includes(k)), "Zeqqat's own keys are in no answer and no log");
  } finally {
    await flow.close();
    server.close();
  }
}

runFlow("studio", main);
