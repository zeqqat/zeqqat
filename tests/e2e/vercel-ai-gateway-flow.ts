// Vercel AI Gateway (@zeqqat/vercel_ai_gateway) end to end: an agent finds
// the tools, makes a video, images and a voiceover, and gets a link to each,
// and a loop's workflow does the same with no AI. A real Postgres, the
// bundled catalog and the real executor and workflow engine, against a
// stand-in that checks requests and answers the way Vercel's docs and its
// own client (packages/gateway in github.com/vercel/ai) say the gateway
// does. Nothing here reaches Vercel or costs anything.
//
//   pnpm exec tsx tests/e2e/vercel-ai-gateway-flow.ts
//
// tests/e2e/vercel-ai-gateway.spec.ts runs it in CI.

import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { assert, openFlow, runFlow } from "./flow-setup";

const KEY = `vck_${"4f".repeat(28)}`;
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(300_000, 7)]);
const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(40_000, 9)]);
const MP4 = Buffer.concat([Buffer.from("0000001866747970", "hex"), Buffer.from("isom"), Buffer.alloc(900_000, 3)]);
const LARGE = "https://ai-gateway.vercel.sh/v4/ai/video-model/content?token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N";

type Json = Record<string, unknown>;
const got: { method: string; path: string; headers: IncomingHttpHeaders; body: Json | null }[] = [];
let spent = 0;
const BUDGET = 3;

function standIn(): Promise<Server> {
  const jobs = new Map<string, { model: string; asked: number }>();
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const path = req.url ?? "/";
    const body = raw ? (JSON.parse(raw) as Json) : null;
    const json = (status: number, v: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(v));
    };
    const refuse = (status: number, message: string, type: string) => json(status, { error: { message, type } });
    if (req.headers.authorization !== `Bearer ${KEY}`) return refuse(401, "Invalid API key", "authentication_error");
    got.push({ method: req.method ?? "", path, headers: req.headers, body });
    const model = String(req.headers["ai-model-id"] ?? "");
    const kind = /^\/v4\/ai\/(video|image|speech)-model/.exec(path)?.[1];
    if (kind && (req.headers["ai-gateway-protocol-version"] !== "0.0.1" || req.headers[`ai-${kind}-model-specification-version`] !== "4" || !model)) return refuse(400, "Missing headers", "invalid_request_error");
    const pay = (cost: number) => {
      if (spent + cost > BUDGET) {
        refuse(402, `API key budget exceeded. Current spend: $${spent.toFixed(2)}, limit: $${BUDGET.toFixed(2)}. Team owners can edit this budget.`, "quota_for_entity_exceeded");
        return false;
      }
      spent += cost;
      return true;
    };

    if (path === "/v1/credits") return json(200, { balance: "24.50", total_used: "1.20" });
    if (path === "/v1/models") {
      return json(200, {
        object: "list",
        data: [
          { id: "google/veo-3.1-generate-001", type: "video", released: 2, video_capabilities: { supported_operations: ["text-to-video"], supported_durations_seconds: [4, 6, 8], supported_resolutions: ["720p", "1080p"], supported_aspect_ratios: ["16:9", "9:16"], generate_audio: true }, pricing: { video_duration_pricing: [{ resolution: "720p", cost_per_second: "0.4" }] } },
          { id: "google/gemini-nano-banana-3", type: "language", released: 3, tags: ["image-generation"], pricing: { image_dimension_quality_pricing: [{ size: "1K", cost: "0.0336" }] } },
          { id: "openai/gpt-image-2.6-flare", type: "image", released: 1, pricing: { output: "0.00003" } },
          { id: "openai/tts-1", type: "speech", released: 1, pricing: { speech_input_character_cost: "0.000015" } },
          { id: "anthropic/claude-sonnet-5", type: "language", released: 9, tags: ["vision"], pricing: {} },
        ],
      });
    }
    if (path === "/v4/ai/video-model/start") {
      if (!pay(1.6)) return;
      const id = `job_${jobs.size + 1}`;
      jobs.set(id, { model, asked: 0 });
      return json(200, { operation: { gatewayJobId: id }, warnings: [], providerMetadata: { gateway: { asyncJob: { jobId: id, status: "queued" } } } });
    }
    if (path === "/v4/ai/video-model/status") {
      const id = String((body?.operation as Json | undefined)?.gatewayJobId);
      const job = jobs.get(id);
      if (!job || job.model !== model) return refuse(404, "Job not found", "not_found");
      if (++job.asked < 2) return json(200, { status: "pending", providerMetadata: { gateway: { asyncJob: { jobId: id, status: "running" } } } });
      // The first job comes as bytes, as Veo's do; the second as Vercel's own
      // short link, as large ones do.
      if (id === "job_2") return json(200, { status: "completed", videos: [{ type: "url", url: LARGE, mediaType: "video/mp4" }], providerMetadata: { gateway: { asyncJob: { jobId: id, status: "completed", result: { delivery: "url", urlExpiresAt: Date.now() + 600_000 } } } } });
      return json(200, { status: "completed", videos: [{ type: "base64", data: MP4.toString("base64"), mediaType: "video/mp4" }], providerMetadata: { gateway: { cost: "1.6", generationId: "gen_v", asyncJob: { jobId: id, status: "completed", result: { delivery: "inline" } } } } });
    }
    if (path === "/v4/ai/image-model") {
      if (!pay(0.02)) return;
      return json(200, { images: Array.from({ length: Number(body?.n ?? 1) }, () => PNG.toString("base64")), warnings: body?.aspectRatio ? [{ type: "unsupported", feature: "aspectRatio", details: "Use size instead." }] : [], usage: { inputTokens: 12, outputTokens: 4175 }, providerMetadata: { gateway: { cost: "0.02", generationId: "gen_i" } } });
    }
    if (path === "/v1/chat/completions") {
      if (!pay(0.0336)) return;
      return json(200, { id: "gen_01ARZ3", object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: "Here it is.", images: [{ type: "image_url", image_url: { url: `data:image/png;base64,${PNG.toString("base64")}` } }] }, finish_reason: "stop" }], usage: { prompt_tokens: 15, completion_tokens: 28, total_tokens: 43 } });
    }
    if (path === "/v4/ai/speech-model") {
      if (!pay(0.001)) return;
      return json(200, { audio: MP3.toString("base64"), warnings: [], providerMetadata: { gateway: { cost: "0.0006" } } });
    }
    refuse(404, "Not found", "not_found");
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

const MINE = /^http:\/\/localhost:3000\/files\/([A-Za-z0-9_-]{43}\.[a-z0-9]+)$/;

async function main() {
  const server = await standIn();
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const flow = await openFlow({ port: 54352, slug: "vercel_ai_gateway", url, key: KEY, alias: "studio" });
  const { run, db, s } = flow;
  const { readMadeFile, KEEP_MS } = await import("../../lib/made-files");
  const { eq } = await import("drizzle-orm");
  // What someone who opens a link gets.
  const opens = async (link: unknown, bytes: Buffer, type: string) => {
    const name = MINE.exec(String(link))?.[1] ?? "";
    const file = await readMadeFile(name, null);
    return !!file && file !== "outside" && file.mediaType === type && Buffer.compare(file.bytes, bytes) === 0;
  };
  try {
    assert(flow.app.name === "Vercel AI Gateway" && flow.app.logoUrl === "/logos/vercel.svg", "with its name and logo");
    for (const [ask, want] of [["generate a video", "makeVideo"], ["text to speech", "makeVoiceover"], ["generate an image", "makeImage"], ["edit an image", "makeImage"], ["make music", "makeMusic"]] as const) await flow.finds(ask, want);
    const about = await flow.describe("makeVideo");
    assert(about.ok && about.text.includes("getVideo") && about.text.length < 8_000, "makeVideo says how to wait for the video, briefly", about.text.length);

    const credits = await run("getCredits", {}, "read");
    assert(credits.ok && credits.text.includes("$24.50 of credits left"), "says what is left on the account", credits.text);
    const images = await run("listImageModels", {}, "read");
    assert(images.ok && images.text.includes("google/gemini-nano-banana-3") && images.text.includes("gpt-image-2.6-flare") && !images.text.includes("claude-sonnet") && !images.text.includes("veo"), "lists the image models, Google's among them, and nothing else", images.text);
    const videos = await run("listVideoModels", {}, "read");
    assert(videos.ok && videos.text.includes("720p $0.40 a second"), "lists video models with prices", videos.text);
    assert(got.every((g) => !g.path.includes("#") && !g.path.includes("%23")), "a path's #part is never sent");

    // A video: start, wait, link.
    const made = await run("makeVideo", { model: "google/veo-3.1-generate-001", prompt: "A boda boda at sunrise", duration: 4, resolution: "720p", aspectRatio: "9:16", image: "https://example.com/start.png" }, "create");
    const started = got.at(-1)!;
    assert(made.ok && (made.data as Json).jobId === "job_1" && made.text.includes("getVideo, jobId job_1"), "makeVideo starts a job and says what to check", made.text);
    assert(started.headers["ai-model-id"] === "google/veo-3.1-generate-001" && started.body?.resolution === "720x1280" && !("model" in started.body), "the model goes in a header and the size in pixels", started.body);
    const ask = { jobId: "job_1", model: "google/veo-3.1-generate-001" };
    const early = await run("getVideo", ask, "read");
    assert(early.ok && early.text.includes("Not finished"), "getVideo says when it isn't done");
    const done = await run("getVideo", ask, "read");
    const video: Json = done.ok ? ((done.data as { videos: Json[] }).videos[0] ?? {}) : {};
    assert(done.ok && done.text.length < 1_500 && done.text.includes("It cost $1.60"), "then gives a short answer with the cost", done.text.slice(0, 600));
    assert(String(video.url).endsWith(".mp4") && (await opens(video.url, MP4, "video/mp4")), "and a link that opens the video itself", video);

    // Past the key's budget Vercel refuses, and nobody tries again.
    const before = got.length;
    spent = 2;
    const over = await run("makeVideo", { model: "google/veo-3.1-generate-001", prompt: "Another" }, "create");
    assert(!over.ok && over.text.startsWith("The spending limit set on Vercel is used up") && got.length === before + 1, "past the key's budget Vercel refuses, and the agent is told to stop", over.text);
    spent = 0;

    // Images: Google's models and the others go to different addresses.
    const nano = await run("makeImage", { model: "google/gemini-nano-banana-3", prompt: "A red bicycle", size: "2K", images: [String(video.url).replace("mp4", "png")] }, "create");
    const pic: Json = nano.ok ? (nano.data as { images: Json[] }).images[0] : {};
    assert(got.at(-1)!.path === "/v1/chat/completions" && nano.ok && (await opens(pic.url, PNG, "image/png")), "Nano Banana 3 gives a link to its picture", nano.text.slice(0, 400));
    const two = await run("makeImage", { model: "openai/gpt-image-2.6-flare", prompt: "A kettle", n: 2, aspectRatio: "1:1" }, "create");
    const links = two.ok ? (two.data as { images: Json[] }).images.map((i) => i.url) : [];
    assert(got.at(-1)!.path === "/v4/ai/image-model" && links.length === 2 && links[0] !== links[1] && (await opens(links[1], PNG, "image/png")), "two images give two links", two.text.slice(0, 400));
    assert(two.text.includes("aspectRatio: Use size instead.") && !two.text.includes("zq_secret"), "with what the model ignored, and nothing hidden by mistake", two.text);

    const voice = await run("makeVoiceover", { model: "openai/tts-1", text: "Habari", voice: "alloy", format: "mp3" }, "create");
    assert(voice.ok && (await opens((voice.data as Json).url, MP3, "audio/mpeg")) && got.at(-1)!.body?.outputFormat === "mp3", "a voiceover gives a link", voice.text);
    const music = await run("makeMusic", { description: "Synthwave", seconds: 5 }, "create");
    assert(music.ok && got.at(-1)!.headers["ai-model-id"] === "elevenlabs/music-v2.5" && JSON.stringify(got.at(-1)!.body).includes('"musicLengthMs":5000'), "music needs no model", got.at(-1)!.body);

    // Refused here, before anything is sent.
    const sent = got.length;
    const notModel = await run("makeImage", { model: "nano banana", prompt: "x" }, "create");
    const notLink = await run("makeImage", { model: "openai/gpt-image-2.6-flare", prompt: "x", images: ["data:image/png;base64,AAAA"] }, "create");
    assert(!notModel.ok && notModel.text.includes("listImageModels") && !notLink.ok && notLink.text.includes("have to be links") && got.length === sent, "a wrong model or a file instead of a link is refused before it is sent", [notModel.text, notLink.text]);

    // What Zeqqat kept: the files for a day, and never in the log.
    const logs = await flow.logs();
    assert(/make_?video/i.test(logs) && !logs.includes(KEY), "the calls are in the log, without the key");
    assert(!logs.includes(PNG.toString("base64").slice(1_000, 1_200)) && !logs.includes(MP3.toString("base64").slice(1_000, 1_200)), "and without the files");
    const rows = await db.select({ id: s.madeFile.tokenHash, expiresAt: s.madeFile.expiresAt }).from(s.madeFile);
    const name = MINE.exec(String(pic.url))![1];
    assert(rows.length >= 6 && rows.every((r) => !name.includes(r.id) && r.expiresAt.getTime() - Date.now() <= KEEP_MS), "files are kept a day, under a hash of their link");
    const part = await readMadeFile(name, "bytes=8-107");
    assert(part && part !== "outside" && part.bytes.length === 100 && part.from === 8 && part.bytes.every((b) => b === 7), "a player can ask for a part of one");
    assert((await readMadeFile(name.replace(/^./, (c) => (c === "A" ? "B" : "A")), null)) === null, "a wrong link opens nothing");
    await db.update(s.madeFile).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(s.madeFile.mediaType, "image/png"));
    assert((await readMadeFile(name, null)) === null, "a day later the link is dead");
    await run("makeSoundEffect", { description: "Rain" }, "create");
    assert((await db.select({ id: s.madeFile.tokenHash }).from(s.madeFile).where(eq(s.madeFile.mediaType, "image/png"))).length === 0, "and the file is deleted");

    // A loop: Zeqqat starts the video itself and waits for it.
    const steps = await flow.lap(
      [
        { id: "start", calls: "vercel_ai_gateway.makeVideo", inputs: { model: "google/veo-3.1-generate-001", prompt: "{{vars.idea}}", duration: 4 }, outputs: { id: "jobId" } },
        { id: "wait", calls: "vercel_ai_gateway.getVideo", inputs: { jobId: "{{steps.make.start.id}}", model: "google/veo-3.1-generate-001" }, poll: { until: 'result.status != "pending"', every_s: 5, for_s: 60 }, outputs: { status: "status", link: "videos.0.url" } },
      ],
      { idea: { value: "A blue kettle", about: "What to film" } },
    );
    const last = steps.at(-1)!.output as { status: string; link: string };
    assert(last.status === "completed" && last.link === LARGE, "with the video's whole link for the next step", last);
    assert(got.filter((g) => g.path === "/v4/ai/video-model/start").length === 3, "and paid for one video, once");
  } finally {
    await flow.close();
    server.close();
  }
}

runFlow("vercel-ai-gateway", main);
