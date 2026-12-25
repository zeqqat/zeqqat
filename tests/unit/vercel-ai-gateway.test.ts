import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONNECT_HINTS } from "../../lib/app-presets";
import { buildRequest } from "../../lib/executor";
import { convertOpenApi, type KindMap } from "../../lib/importer/openapi";
import { applyRules, explainError, type Prepared, rulesFor } from "../../lib/integration-rules";
import { FileKeeper, partOf, typeOf, type KeepFile } from "../../lib/made-files";
import { scrubSecrets } from "../../lib/scrub";

const APP = "@zeqqat/vercel_ai_gateway";
const read = (f: string) => JSON.parse(readFileSync(join(__dirname, "../../catalog/vercel_ai_gateway", f), "utf8"));
const { endpoints } = convertOpenApi(read("openapi.json"), { orgSlug: "zeqqat", integrationSlug: "vercel_ai_gateway", kinds: read("kinds.json").kinds as KindMap });
const byName = new Map(endpoints.map((e) => [e.name, e]));
const rules = rulesFor(APP)!;

type Sent = Exclude<Prepared, { refuse: string }>;
const send = (tool: string, inputs: Record<string, unknown>) => rules.prepare!(tool, inputs) as Sent;
const LINK = "https://zeqqat.com/files/abc.png";
const keep: KeepFile = (_b, type) => ({ url: LINK, mediaType: type || "image/png", size: 3, expiresAt: "2026-12-26T08:00:00.000Z" });

// What the agent gets for an answer: files out, scrubbed, then the rules, like the executor.
function agentSees(tool: string, answer: unknown) {
  let hidden = 0;
  const hide = () => `[hidden ${++hidden}]`;
  const scrubbed = scrubSecrets(rules.files!(tool, answer, keep), 0, hide, rules.names, (f, v) => rules.open!(tool, f, v));
  return { ...applyRules(APP, tool, scrubbed), hidden };
}

describe("the Vercel AI Gateway catalog", () => {
  it("names tools for what they make, and has none for text", () => {
    expect([...byName.keys()].sort()).toEqual(["getCredits", "getGeneration", "getVideo", "listImageModels", "listVideoModels", "listVoiceModels", "makeImage", "makeMusic", "makeSoundEffect", "makeVideo", "makeVoiceover"]);
  });

  it("counts whatever costs money as create, and only that", () => {
    for (const e of endpoints) {
      expect(e.kind, e.name).toBe(e.name.startsWith("make") ? "create" : "read");
      expect(e.credentialScheme).toEqual({ type: "bearer" });
      expect(e.importWarnings).toEqual([]);
      if (e.kind === "create") expect(e.description, e.name).toContain("Costs money");
    }
  });

  it("is connected at Vercel's one address, with a key checked before it is saved", () => {
    expect(CONNECT_HINTS.vercel_ai_gateway).toMatchObject({ fixedUrl: "https://ai-gateway.vercel.sh", checkPath: "/v1/credits" });
  });

  it("never sends a path's #part", () => {
    const { url } = buildRequest("https://ai-gateway.vercel.sh", byName.get("makeMusic")!, {});
    expect(`${url.origin}${url.pathname}${url.search}`).toBe("https://ai-gateway.vercel.sh/v4/ai/speech-model");
  });
});

describe("what goes out to Vercel", () => {
  it("puts the model in a header, for videos, images and sounds", () => {
    expect(send("makeVideo", { model: "google/veo-3.1-generate-001", prompt: "p" }).headers).toEqual({
      "ai-gateway-protocol-version": "0.0.1",
      "ai-video-model-specification-version": "4",
      "ai-model-id": "google/veo-3.1-generate-001",
    });
    expect(send("makeImage", { model: "openai/gpt-image-2.6-flare", prompt: "p" }).headers).toHaveProperty("ai-image-model-specification-version", "4");
    expect(send("makeVoiceover", { model: "openai/tts-1", text: "t", format: "mp3" })).toMatchObject({ headers: { "ai-speech-model-specification-version": "4" }, inputs: { text: "t", outputFormat: "mp3" } });
    expect(send("getVideo", { model: "a/b", jobId: "job_1" }).inputs).toEqual({ operation: { gatewayJobId: "job_1" } });
  });

  it("says a video's size in pixels, the right way up", () => {
    const size = (resolution: string, aspectRatio?: string) => send("makeVideo", { model: "a/b", prompt: "p", resolution, aspectRatio }).inputs.resolution;
    expect(size("720p")).toBe("1280x720");
    expect(size("1080p", "9:16")).toBe("1080x1920");
    expect(size("480p")).toBe("854x480");
    expect(size("4K")).toBe("3840x2160");
    expect(size("1112x834", "4:3")).toBe("1112x834");
  });

  it("sends one starting image as image, and a start and an end as frames", () => {
    const one = send("makeVideo", { model: "a/b", prompt: "p", image: "https://x.co/a.png" }).inputs;
    expect(one.image).toEqual({ type: "url", url: "https://x.co/a.png", mediaType: "image/png" });
    expect(one).not.toHaveProperty("frameImages");
    const two = send("makeVideo", { model: "a/b", prompt: "p", image: "https://x.co/a.png", lastImage: "https://x.co/b.jpg" }).inputs;
    expect(two).not.toHaveProperty("image");
    expect((two.frameImages as { frameType: string }[]).map((f) => f.frameType)).toEqual(["first_frame", "last_frame"]);
  });

  it("sends Google's image models through chat, the rest to the image address", () => {
    const nano = send("makeImage", { model: "google/gemini-nano-banana-3", prompt: "p", size: "2k", aspectRatio: "16:9", images: [LINK] });
    expect(nano.path).toBe("/v1/chat/completions");
    expect(nano.inputs).toMatchObject({ model: "google/gemini-nano-banana-3", modalities: ["text", "image"], providerOptions: { google: { responseFormat: [{ type: "image", aspectRatio: "16:9", imageSize: "2K" }] } } });
    expect(JSON.stringify(nano.inputs.messages)).toContain(LINK);
    expect(send("makeImage", { model: "google/gemini-3-pro-image", prompt: "p", size: "4K" }).inputs.providerOptions).toEqual({ google: { imageConfig: { imageSize: "4K" } } });
    expect(send("makeImage", { model: "bfl/flux-3.1-image", prompt: "p", images: [LINK] })).toMatchObject({ inputs: { n: 1, files: [{ type: "url", url: LINK }] } });
  });

  it("keeps the caller's own settings over its own", () => {
    expect(send("makeMusic", { description: "d", seconds: 5, providerOptions: { elevenlabs: { musicLengthMs: 9000 } } }).inputs).toEqual({ text: "d", providerOptions: { elevenlabs: { musicLengthMs: 9000 } } });
  });

  it("refuses a model that isn't one, and a file in place of a link", () => {
    for (const model of ["", "nano banana", "a/b\r\nx-evil: 1", "https://x.co/a"]) expect(rules.prepare!("makeImage", { model, prompt: "p" })).toHaveProperty("refuse");
    expect(rules.prepare!("makeVideo", { model: "a/b", prompt: "p", image: "data:image/png;base64,AAAA" })).toHaveProperty("refuse");
    expect(rules.prepare!("makeImage", { model: "a/b", prompt: "p", images: [{ url: LINK }] })).toHaveProperty("refuse");
  });
});

describe("what the agent reads", () => {
  it("gets a link, the cost and nothing hidden by mistake", () => {
    const r = agentSees("makeImage", { images: ["AAAA"], mediaTypes: ["image/webp"], usage: { inputTokens: 1 }, providerMetadata: { gateway: { cost: "0.0075", generationId: "gen_1" } } });
    expect(r.data).toEqual({ images: [{ url: LINK, mediaType: "image/webp", size: 3, expiresAt: "2026-12-26T08:00:00.000Z" }], costUsd: 0.0075, generationId: "gen_1" });
    expect(r.hidden).toBe(0);
    expect(r.notes.join(" ")).toContain("until 2026-12-26 08:00 UTC");
    expect(r.notes.join(" ")).toContain("It cost $0.0075.");
  });

  it("says so when a Google model answers with words only", () => {
    const r = agentSees("makeImage", { id: "gen_2", choices: [{ message: { content: "I can't draw that." } }] });
    expect(r.data).toMatchObject({ images: [], text: "I can't draw that." });
    expect(r.notes[0]).toContain("no image");
  });

  it("warns that Vercel's own video link lasts ten minutes, and keeps it whole", () => {
    const url = "https://ai-gateway.vercel.sh/v4/ai/video-model/content?token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N";
    const r = agentSees("getVideo", { status: "completed", videos: [{ type: "url", url, mediaType: "video/mp4" }], providerMetadata: { gateway: { asyncJob: { result: { delivery: "url", urlExpiresAt: 1785990225171 } } } } });
    expect((r.data as { videos: { url: string }[] }).videos[0].url).toBe(url);
    expect(r.notes[0]).toContain("10 minutes");
  });

  it("tells a job that failed or was cancelled from one still going", () => {
    expect(agentSees("getVideo", { status: "pending" }).notes[0]).toContain("Not finished");
    expect(agentSees("getVideo", { status: "error", error: "Blocked." }).notes[0]).toBe("No video was made: Blocked.");
    expect(agentSees("getVideo", { status: "cancelled" }).notes[0]).toBe("No video was made.");
  });

  it("shows only the models a tool takes, short enough to read", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `maker/video-${i}`, type: "video", released: i, video_capabilities: { supported_durations_seconds: [2, 3, 4, 5], supported_resolutions: ["720p", "1080p"], supported_aspect_ratios: ["16:9", "9:16", "1:1", "4:3"], supported_operations: ["text-to-video", "image-to-video"] }, pricing: { video_duration_pricing: [{ resolution: "720p", cost_per_second: "0.1" }, { cost_per_second: "0.1" }] } }));
    const r = applyRules(APP, "listVideoModels", { data: [...many, { id: "openai/gpt-6", type: "language" }] });
    const d = r.data as { models: Record<string, unknown>[]; others: { count: number } };
    expect(d.models[0]).toMatchObject({ id: "maker/video-59", seconds: "2-5", price: "720p $0.10 a second" });
    expect(d.models.length + d.others.count).toBe(60);
    expect(JSON.stringify(r.data).length).toBeLessThan(8_000);
  });

  it("knows a used-up budget from an empty account", () => {
    expect(explainError(APP, "makeVideo", 402, { error: { type: "quota_for_entity_exceeded", message: "API key budget exceeded." } })).toContain("spending limit");
    expect(explainError(APP, "makeVideo", 402, { error: { type: "insufficient_funds", message: "" } })).toContain("at least $10");
    expect(explainError(APP, "getCredits", 401, {})).toContain("didn't accept the API key");
  });
});

describe("made files", () => {
  beforeEach(() => vi.stubEnv("ZEQQAT_PUBLIC_URL", "https://zeqqat.example/"));
  afterEach(() => vi.unstubAllEnvs());

  it("goes by what a file is, not what it is called", () => {
    const b = (hex: string, more = "") => Buffer.concat([Buffer.from(hex, "hex"), Buffer.from(more), Buffer.alloc(20)]);
    expect(typeOf(b("89504e470d0a1a0a"), "image/jpeg")).toBe("image/png");
    expect(typeOf(b("ffd8ffe0"))).toBe("image/jpeg");
    expect(typeOf(b("00000018", "ftypisom"))).toBe("video/mp4");
    expect(typeOf(b("52494646", "0000WEBP"))).toBe("image/webp");
    expect(typeOf(b("fffb9064"))).toBe("audio/mpeg");
    expect(typeOf(b("fff15080"))).toBe("audio/aac");
    expect(typeOf(b("", "<svg xmlns='x'>"))).toBe("image/svg+xml");
    // Nothing that a browser would run, whatever the app says it is.
    expect(typeOf(b("", "<html><script>"), "text/html")).toBe("application/octet-stream");
  });

  it("gives each a link of its own that nobody can guess", () => {
    const k = new FileKeeper();
    const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(10)]).toString("base64");
    const [one, two] = [k.keep(png), k.keep(`data:image/png;base64,${png}`)];
    expect(one.url).toMatch(/^https:\/\/zeqqat\.example\/files\/[A-Za-z0-9_-]{43}\.png$/);
    expect(two.url).not.toBe(one.url);
    expect([one.size, two.size]).toEqual([18, 18]);
  });

  it("reads a player's Range header", () => {
    expect(partOf(null, 100)).toEqual({ from: 0, to: 99 });
    expect(partOf("bytes=0-", 100)).toEqual({ from: 0, to: 99 });
    expect(partOf("bytes=10-19", 100)).toEqual({ from: 10, to: 19 });
    expect(partOf("bytes=90-500", 100)).toEqual({ from: 90, to: 99 });
    expect(partOf("bytes=-5", 100)).toEqual({ from: 95, to: 99 });
    expect(partOf("bytes=100-", 100)).toBeNull();
    expect(partOf("bytes=0-1,5-6", 100)).toEqual({ from: 0, to: 99 });
  });
});
