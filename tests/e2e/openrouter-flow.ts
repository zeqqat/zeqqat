// OpenRouter (@zeqqat/openrouter) end to end: an agent finds the tools,
// starts a video, an image and a voice, waits for each and gets a link, and
// a loop's workflow does the same with no AI. A real Postgres, the bundled
// catalog and the real executor and workflow engine, against a stand-in that
// answers the way OpenRouter's OpenAPI file says it does. Nothing here
// reaches OpenRouter or costs anything.
//
//   pnpm exec tsx tests/e2e/openrouter-flow.ts
//
// tests/e2e/openrouter.spec.ts runs it in CI.

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { assert, openFlow, runFlow } from "./flow-setup";

const PG_PORT = 54351;
const KEY = `sk-or-v1-${"0a".repeat(32)}`;
const MEDIA = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N";

type Got = { method: string; path: string; body: Record<string, unknown> | null };
const got: Got[] = [];
let spent = 0;
const LIMIT = 2;

function standIn(): Promise<Server> {
  const jobs = new Map<string, { kind: "videos" | "images" | "audio/speech"; asked: number; cost: number }>();
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname.replace("/api/v1", "");
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    const json = (status: number, v: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(v));
    };
    const refuse = (status: number, message: string) => json(status, { error: { code: status, message } });
    const base = `https://openrouter.ai/api/v1`;
    if (req.headers.authorization !== `Bearer ${KEY}`) return refuse(401, "User not found.");
    got.push({ method: req.method ?? "", path, body });

    if (path === "/key") return json(200, { data: { label: "sk-or-v1-0a0...a0a", limit: LIMIT, limit_remaining: LIMIT - spent, limit_reset: "monthly", usage: spent, is_management_key: false } });
    if (path === "/videos/models") {
      return json(200, { data: [{ id: "google/veo-3.1", name: "Google: Veo 3.1", created: 1774277148, description: "Google video generation model", supported_durations: [4, 6, 8], supported_resolutions: ["720p", "1080p"], supported_aspect_ratios: ["16:9", "9:16"], generate_audio: true, pricing_skus: { duration_seconds_with_audio: "0.40" } }] });
    }
    const submit = /^\/(videos|images\/jobs|audio\/speech\/jobs)$/.exec(path);
    if (submit && req.method === "POST") {
      const kind = submit[1].replace("/jobs", "") as "videos" | "images" | "audio/speech";
      const cost = kind === "videos" ? 1.6 : 0.04;
      if (spent + cost > LIMIT) return refuse(403, "Key limit exceeded (monthly limit). Manage it using https://openrouter.ai/settings/keys");
      spent += cost;
      const id = `gen-${jobs.size + 1}`;
      jobs.set(id, { kind, asked: 0, cost });
      return json(202, { id, generation_id: id, polling_url: `${base}/${submit[1]}/${id}`, status: "pending" });
    }
    const content = /^\/videos\/([^/]+)\/content$/.exec(path);
    if (content) {
      res.writeHead(200, { "content-type": "video/mp4" });
      return res.end(Buffer.alloc(200_000, 0xf1));
    }
    const poll = /^\/(videos|images\/jobs|audio\/speech\/jobs)\/([^/]+)$/.exec(path);
    if (poll) {
      const job = jobs.get(poll[2]);
      if (!job || job.kind !== poll[1].replace("/jobs", "")) return refuse(404, "Job not found");
      const at = { id: poll[2], generation_id: poll[2], polling_url: `${base}${path}` };
      if (++job.asked < 2) return json(200, { ...at, status: "in_progress" });
      const link = `${base}/${job.kind}/media/${MEDIA}`;
      const done = { ...at, status: "completed", expires_at: Math.floor(Date.now() / 1000) + 86_400, usage: { cost: job.cost } };
      if (job.kind === "audio/speech") return json(200, { ...done, url: link, media_type: "audio/mpeg" });
      return json(200, { ...done, urls: [link], ...(job.kind === "videos" ? { unsigned_urls: [`${base}/videos/${poll[2]}/content?index=0`] } : {}) });
    }
    if (path === "/images") {
      if (body?.response_format !== "url") return json(200, { created: 1, data: [{ b64_json: "A".repeat(500_000), media_type: "image/png" }] });
      return json(200, { created: 1, expires_at: Math.floor(Date.now() / 1000) + 86_400, data: [{ url: `https://storage.googleapis.com/openrouter-generated-media-us/v1/${MEDIA}`, media_type: "image/png" }], usage: { prompt_tokens: 0, completion_tokens: 4175, total_tokens: 4175, cost: 0.04 } });
    }
    if (path === "/audio/speech") {
      // An account that keeps no data gets the raw sound, whatever it asked for.
      res.writeHead(200, { "content-type": "audio/mpeg" });
      return res.end(Buffer.alloc(50_000, 0xff));
    }
    refuse(404, "Not found");
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

async function main() {
  const server = await standIn();
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const flow = await openFlow({ port: PG_PORT, slug: "openrouter", url, key: KEY, alias: "studio" });
  const { run } = flow;
  try {
    assert(flow.app.name === "OpenRouter" && flow.app.logoUrl === "/logos/openrouter.svg", "with its name and logo");
    for (const [ask, want] of [["generate a video", "createVideos"], ["text to speech", "createAudioSpeechJobs"], ["generate an image", "createImages"]] as const) await flow.finds(ask, want);
    const about = await flow.describe("createVideos");
    assert(about.ok && about.text.includes("getVideos") && about.text.length < 16_000, "createVideos says how to wait for the video, briefly", about.text.length);

    const models = await run("listVideosModels", {}, "read");
    assert(models.ok && models.text.includes("duration_seconds_with_audio $0.40"), "lists video models with prices");
    const key = await run("getCurrentKey", {}, "read");
    assert(key.ok && key.text.includes("$2.00 of its $2.00 credit limit left"), "says what the key may still spend", key.text);

    // Submit, wait, get a link: the same for a video, an image and a voice.
    for (const [submit, check, inputs, start] of [
      ["createImagesJobs", "listImagesJobs", { model: "google/gemini-nano-banana-3", prompt: "A red bicycle" }, "/api/v1/images/media/"],
      ["createAudioSpeechJobs", "listAudioSpeechJobs", { model: "openai/gpt-4o-mini-tts", input: "Habari", voice: "alloy", response_format: "mp3" }, "/api/v1/audio/speech/media/"],
      ["createVideos", "getVideos", { model: "google/veo-3.1", prompt: "A boda boda at sunrise", duration: 4 }, "/api/v1/videos/media/"],
    ] as const) {
      const made = await run(submit, inputs, "create");
      const id = made.ok ? String((made.data as { id: string }).id) : "";
      assert(made.ok && made.text.includes(`${check} and jobId ${id}`), `${submit} starts a job and says what to check`, made.text);
      assert(JSON.stringify(got.at(-1)!.body) === JSON.stringify(inputs), "with the inputs as given");
      const early = await run(check, { jobId: id }, "read");
      assert(early.ok && early.text.includes("Not finished"), `${check} says when it isn't done`);
      const done = await run(check, { jobId: id }, "read");
      const d = done.ok ? (done.data as { url?: string; urls?: string[] }) : {};
      const link = d.url ?? d.urls?.[0] ?? "";
      assert(link === `https://openrouter.ai${start}${MEDIA}`, "then gives the whole link, nothing hidden", done.text);
      assert(!done.text.includes("content?index") && !done.text.includes("zq_secret"), "and not the one that needs the key");
    }

    const before = got.length;
    const over = await run("createVideos", { model: "google/veo-3.1", prompt: "Another" }, "create");
    assert(!over.ok && over.text.startsWith("The credit limit on this key is used up"), "past the key's limit OpenRouter refuses, and the agent is told to stop", over.text);
    assert(got.length === before + 1, "without a second try");

    const image = await run("createImages", { model: "m", prompt: "p", response_format: "b64_json" }, "create");
    assert(image.ok && image.text.includes("storage.googleapis.com") && image.text.includes('"total_tokens":4175'), "an image made while waiting comes as a link too", image.text.slice(0, 400));
    const file = await run("listVideosContent", { jobId: "gen-3" }, "read");
    assert(file.ok && file.text.includes("video/mp4") && file.text.includes("getVideos") && file.text.length < 500, "a video file is named, never poured out as text", file.text.slice(0, 400));
    const raw = await run("createAudioSpeech", { model: "m", input: "hi" }, "create");
    assert(got.at(-1)!.body?.output_delivery === "url" && raw.ok && raw.text.includes("audio/mpeg") && raw.text.length < 500, "a sound with no link says so", raw.text.slice(0, 400));

    // The default policy: nothing that can lift the limit or hand out a key.
    const sent = got.length;
    for (const [tool, inputs] of [["updateKeys", { hash: "x", limit: 1000 }], ["createKeys", { name: "more" }]] as const) {
      const r = await run(tool, inputs, "delete");
      assert(!r.ok && r.text.startsWith("Not sent") && got.length === sent, `${tool} is off until someone allows deletes`, r.text);
    }

    // Everything Zeqqat kept about these calls, without the key.
    const logs = await flow.logs();
    assert(/create_?videos/i.test(logs), "the calls are in the log");
    assert(!logs.includes(KEY), "and the key is nowhere in it");

    // A loop: Zeqqat makes the picture itself and waits for it.
    spent = 0;
    const steps = await flow.lap(
      [
        { id: "start", calls: "openrouter.createImagesJobs", inputs: { model: "google/gemini-nano-banana-3", prompt: "{{vars.idea}}" }, outputs: { id: "id" } },
        { id: "wait", calls: "openrouter.listImagesJobs", inputs: { jobId: "{{steps.make.start.id}}" }, poll: { until: 'result.status != "pending" && result.status != "in_progress"', every_s: 5, for_s: 60 }, outputs: { status: "status", link: "urls.0", cost: "usage.cost" } },
      ],
      { idea: { value: "A blue kettle", about: "What to draw" } },
    );
    const last = steps.at(-1)!.output as { status: string; link: string; cost: number };
    assert(last.status === "completed" && last.link.endsWith(MEDIA) && last.cost === 0.04, "with the picture's link and cost for the next step", last);
    assert(got.filter((g) => g.method === "POST" && g.path === "/images/jobs").length === 2, "and paid for one picture, once");
  } finally {
    await flow.close();
    server.close();
  }
}

runFlow("openrouter", main);
