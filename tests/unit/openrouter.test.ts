import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerOf } from "../../lib/answer";
import { CONNECT_HINTS } from "../../lib/app-presets";
import { buildRequest } from "../../lib/executor";
import { convertOpenApi, type KindMap } from "../../lib/importer/openapi";
import { applyRules, explainError, rulesFor } from "../../lib/integration-rules";
import { newPkce } from "../../lib/mcp-oauth";
import { exchangeForKey, OAUTH_APPS, oauthClient, signInLink } from "../../lib/oauth-apps";
import { scrubSecrets } from "../../lib/scrub";

const APP = "@zeqqat/openrouter";
const read = (f: string) => JSON.parse(readFileSync(join(__dirname, "../../catalog/openrouter", f), "utf8"));
const { endpoints } = convertOpenApi(read("openapi.json"), { orgSlug: "zeqqat", integrationSlug: "openrouter", kinds: read("kinds.json").kinds as KindMap });
const byName = new Map(endpoints.map((e) => [e.name, e]));
const rules = rulesFor(APP)!;

// What the agent gets for an answer: scrubbed, then the rules, like the executor.
function agentSees(tool: string, answer: unknown) {
  const hidden: string[] = [];
  const scrubbed = scrubSecrets(
    answer,
    0,
    (s) => {
      hidden.push(s);
      return "[hidden]";
    },
    rules.names,
    (field, value) => rules.open!(tool, field, value),
  );
  return { ...applyRules(APP, tool, scrubbed), hidden };
}
const LINK = "https://openrouter.ai/api/v1/videos/media/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N";

describe("the OpenRouter catalog", () => {
  it("has the video, voice and image tools, sent to OpenRouter with the key as Bearer", () => {
    for (const n of ["createVideos", "getVideos", "listVideosModels", "createImagesJobs", "listImagesJobs", "createAudioSpeechJobs", "listAudioSpeechJobs", "createAudioTranscriptions"]) {
      expect(byName.has(n), n).toBe(true);
      expect(byName.get(n)!.credentialScheme).toEqual({ type: "bearer" });
    }
    const r = buildRequest("https://openrouter.ai", byName.get("getVideos")!, { jobId: "gen-vid-1" });
    expect(r.url.toString()).toBe("https://openrouter.ai/api/v1/videos/gen-vid-1");
  });

  it("counts running a model as create, and lifting a limit or making a key as delete", () => {
    const kind = (n: string) => byName.get(n)?.kind;
    for (const n of ["createVideos", "createImages", "createImagesJobs", "createAudioSpeech", "createAudioSpeechJobs", "sendChatCompletionRequest"]) expect(kind(n), n).toBe("create");
    for (const n of ["createKeys", "updateKeys", "deleteKeys", "upsertWorkspaceBudget", "deleteWorkspaceBudget", "updateBudgetPolicy", "updateGuardrail"]) expect(kind(n), n).toBe("delete");
    // Nothing that can cost or change something hides among the reads.
    expect(endpoints.filter((e) => e.kind === "read" && e.method !== "GET").map((e) => e.name)).toEqual(["queryAnalytics"]);
  });

  it("holds no tool that signs in or buys credits", () => {
    expect(endpoints.filter((e) => /\/(auth|oauth)\/|\/credits\/(purchases|coinbase)/.test(e.path)).map((e) => e.name)).toEqual([]);
  });

  it("stays short enough to read before a call", () => {
    for (const e of endpoints) {
      expect(JSON.stringify(e.inputSchema).length, e.name).toBeLessThan(20_000);
      expect(JSON.stringify(e.outputSchema ?? null).length, e.name).toBeLessThan(8_000);
      expect(JSON.stringify(e.inputSchema), e.name).not.toMatch(/"\$ref"/);
    }
    expect(byName.get("createVideos")!.inputSchema.required).toEqual(["model"]);
    expect(Object.keys(byName.get("createImages")!.inputSchema.properties as object)).not.toContain("stream");
  });
});

describe("what goes out to OpenRouter", () => {
  it("asks for a link instead of the file, and for one whole answer", () => {
    expect(rules.prepare!("createImages", { model: "m", response_format: "b64_json", stream: true })).toEqual({ inputs: { model: "m", response_format: "url" } });
    expect(rules.prepare!("createAudioSpeech", { model: "m", input: "hi", stream_format: "sse" })).toEqual({ inputs: { model: "m", input: "hi", output_delivery: "url" } });
    expect(rules.prepare!("createVideos", { model: "m", prompt: "p" })).toEqual({ inputs: { model: "m", prompt: "p" } });
  });

  it("gives tools that wait for the model two minutes", () => {
    expect(rules.timeoutMs!("createImages")).toBe(120_000);
    expect(rules.timeoutMs!("createVideos")).toBeUndefined();
  });
});

describe("what the agent sees of an answer", () => {
  it("a job that started: what to call next, and not to pay twice", () => {
    const r = agentSees("createVideos", { id: "gen-vid-1", polling_url: "https://openrouter.ai/api/v1/videos/gen-vid-1", status: "pending" });
    expect(r.data).toEqual({ id: "gen-vid-1", status: "pending" });
    expect(r.notes.join(" ")).toMatch(/getVideos and jobId gen-vid-1/);
    expect(r.notes.join(" ")).toMatch(/Don't submit it again/);
  });

  it("a finished video: the open link as it is, never the one that needs the key", () => {
    const r = agentSees("getVideos", { id: "v", status: "completed", urls: [LINK], unsigned_urls: ["https://openrouter.ai/api/v1/videos/v/content?index=0"], expires_at: 1798270000, usage: { cost: 0.5 } });
    expect(r.hidden).toEqual([]);
    expect(r.data).toEqual({ id: "v", status: "completed", urls: [LINK], expires_at: 1798270000, usage: { cost: 0.5 } });
    expect(r.notes.join(" ")).toMatch(/until 2026-12-26 07:26 UTC/);
    expect(r.notes.join(" ")).toMatch(/It cost \$0\.50/);
  });

  it("a finished sound and image, with their token counts", () => {
    const sound = agentSees("listAudioSpeechJobs", { id: "s", status: "completed", url: LINK, media_type: "audio/pcm" });
    expect(sound.data).toMatchObject({ url: LINK });
    expect(sound.notes.join(" ")).toMatch(/raw pcm/);
    const image = agentSees("listImagesJobs", { id: "i", status: "completed", urls: [LINK], usage: { completion_tokens: 4175, prompt_tokens: 0, total_tokens: 4175, cost: 0.04 } });
    expect(image.hidden).toEqual([]);
    expect(image.data).toMatchObject({ usage: { completion_tokens: 4175 } });
  });

  it("no link, or a failure, is said", () => {
    expect(agentSees("getVideos", { id: "v", status: "completed", unsigned_urls: ["https://x"] }).notes.join(" ")).toMatch(/kept no copy/);
    expect(agentSees("getVideos", { id: "v", status: "failed", error: "Blocked by the provider" }).notes.join(" ")).toMatch(/No video was made: Blocked by the provider/);
    expect(agentSees("getVideos", { id: "v", status: "in_progress" }).notes.join(" ")).toMatch(/Not finished/);
  });

  it("a file written out as text becomes one line", () => {
    const r = agentSees("createImages", { data: [{ b64_json: "A".repeat(2_800_000), media_type: "image/png" }] });
    expect(JSON.stringify(r.data).length).toBeLessThan(200);
    expect(r.notes.join(" ")).toMatch(/gave no link/);
    const chat = agentSees("sendChatCompletionRequest", { choices: [{ message: { content: "Here", images: [{ image_url: { url: `data:image/png;base64,${"A".repeat(5000)}` } }] } }] });
    expect(JSON.stringify(chat.data)).toContain("[image/png, 4 KB, not passed on]");
  });

  it("a key is still hidden, wherever it turns up", () => {
    const key = `sk-or-v1-${"a1".repeat(32)}`;
    expect(agentSees("createKeys", { key, data: { hash: "f".repeat(64) } }).hidden).toEqual([key]);
    expect(agentSees("getVideos", { id: key, status: "pending" }).hidden).toEqual([key]);
    // A link is only let through on the tools that make files.
    expect(agentSees("listObservabilityDestinations", { url: LINK }).hidden).toHaveLength(1);
  });

  it("the key's limit, and that there is none", () => {
    expect(agentSees("getCurrentKey", { data: { limit: 10, limit_remaining: 7.5, limit_reset: "monthly" } }).notes).toEqual(["This key has $7.50 of its $10.00 credit limit left (monthly). OpenRouter refuses calls past it."]);
    expect(agentSees("getCurrentKey", { data: { limit: null, limit_remaining: null } }).notes.join(" ")).toMatch(/no credit limit/);
  });

  it("a long model list fits in what an AI reads, newest first, with prices", () => {
    const models = Array.from({ length: 80 }, (_, i) => ({
      id: `maker/video-model-${i}`, created: i, description: "x".repeat(900), supported_durations: [4, 6, 8], supported_resolutions: ["720p", "1080p"], supported_aspect_ratios: ["16:9", "9:16"], supported_frame_images: ["first_frame"], generate_audio: true, pricing_skus: { duration_seconds_with_audio: "0.40" },
    }));
    const r = agentSees("listVideosModels", { data: models });
    const d = r.data as { data: { id: string; price: string }[]; others: { count: number } };
    expect(JSON.stringify(d).length).toBeLessThan(8_000);
    expect(d.data[0]).toMatchObject({ id: "maker/video-model-79", seconds: "4,6,8", price: "duration_seconds_with_audio $0.40" });
    expect(d.data.length + d.others.count).toBe(80);
  });

  it("errors in plain words", () => {
    const say = (tool: string, status: number, message = "") => explainError(APP, tool, status, { error: { code: status, message } });
    expect(say("createVideos", 403, "Key limit exceeded (total limit)")).toMatch(/credit limit on this key is used up/);
    expect(say("createVideos", 402, "Insufficient credits")).toMatch(/too few credits/);
    expect(say("getVideos", 404)).toMatch(/no such job/);
    expect(say("createVideos", 401)).toMatch(/didn't accept the API key/);
    expect(say("createVideos", 400, "Unsupported duration")).toBeUndefined();
  });
});

describe("answerOf", () => {
  it("names a video or a sound by type and size, and never reads it", async () => {
    const res = new Response(new Uint8Array(50), { headers: { "content-type": "video/mp4", "content-length": "50" } });
    expect(await answerOf(res)).toEqual({ text: "", file: { type: "video/mp4", bytes: 50 } });
    expect((await answerOf(new Response(new Uint8Array(5), { headers: { "content-type": "audio/pcm;rate=24000" } }))).file).toEqual({ type: "audio/pcm", bytes: null });
  });
  it("still reads JSON, text, SVG, and text sent as a plain download", async () => {
    for (const type of ["application/json", "text/plain; charset=utf-8", "image/svg+xml", "application/octet-stream"]) {
      expect(await answerOf(new Response("héllo", { headers: { "content-type": type } }))).toEqual({ text: "héllo", file: null });
    }
    const bin = await answerOf(new Response(new Uint8Array([0xff, 0xd8, 0, 1]), { headers: { "content-type": "application/octet-stream" } }));
    expect(bin.file).toEqual({ type: "application/octet-stream", bytes: 4 });
  });
});

describe("Sign in with OpenRouter", () => {
  const app = OAUTH_APPS.openrouter;
  afterEach(() => vi.unstubAllGlobals());

  it("needs no client, and sends the person to OpenRouter with PKCE", () => {
    expect(oauthClient("openrouter")).not.toBeNull();
    const { verifier, challenge } = newPkce();
    const u = new URL(signInLink(app, { clientId: "", redirectUri: "https://zeqqat.example/api/app-oauth/callback", state: "st", challenge }));
    expect(u.origin + u.pathname).toBe("https://openrouter.ai/auth");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      callback_url: "https://zeqqat.example/api/app-oauth/callback",
      state: "st",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      key_label: "Zeqqat",
    });
  });

  it("leaves GitHub's and Google's links as they were", () => {
    const u = new URL(signInLink(OAUTH_APPS.google_analytics, { clientId: "id", redirectUri: "https://z.example/cb", state: "st", challenge: "ch" }));
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ response_type: "code", client_id: "id", redirect_uri: "https://z.example/cb", state: "st", code_challenge: "ch", access_type: "offline" });
  });

  it("trades the code for the person's own key, and never repeats an answer in an error", async () => {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return Response.json({ key: "sk-or-v1-abc", user_id: "user_1" });
    });
    expect(await exchangeForKey(app, { code: "c", verifier: "v" })).toBe("sk-or-v1-abc");
    expect(calls[0][0]).toBe("https://openrouter.ai/api/v1/auth/keys");
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ code: "c", code_verifier: "v", code_challenge_method: "S256" });
    vi.stubGlobal("fetch", async () => new Response("sk-or-v1-secret", { status: 403 }));
    await expect(exchangeForKey(app, { code: "c", verifier: "v" })).rejects.toThrow(/^HTTP 403$/);
  });

  it("takes a pasted key too, checked against OpenRouter's own key page", () => {
    expect(CONNECT_HINTS.openrouter).toMatchObject({ fixedUrl: "https://openrouter.ai", checkPath: "/api/v1/key" });
  });
});
