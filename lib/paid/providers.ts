// The two services Zeqqat pays to make things, behind one shape: ask for the
// work, then ask how it is doing. Vercel makes images and voices while the
// call waits and hands over the files; OpenRouter always works in jobs and
// gives links of its own that open for a day.

import { vercelAiGatewayRules } from "../../catalog/vercel_ai_gateway/rules";
import type { KeepFile } from "../made-files";
import { voiceId, type Order } from "./products";
import { ADDRESS, micros, type PaidSettings, type Provider } from "./settings";

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");

export type Link = { url: string; mediaType?: string };
export type Answer =
  | { is: "working"; jobId: string }
  // cost: what the provider says it took, in millionths. Null: it didn't say.
  | { is: "done"; links: Link[]; until: Date | null; cost: number | null }
  // Nothing was made. `why` is for the person; `ours` is a fault on Zeqqat's
  // side (its key, its credits), for the server's log.
  | { is: "failed"; why: string; ours?: string }
  // No clear answer: it may be running.
  | { is: "unclear"; why: string };

type Reply = { status: number; data: unknown } | { gone: string };

async function call(provider: Provider, key: string, method: "GET" | "POST", path: string, body?: unknown, headers: Record<string, string> = {}, timeoutMs = 60_000): Promise<Reply> {
  try {
    const res = await fetch(new URL(path, ADDRESS[provider]()), {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "Zeqqat", authorization: `Bearer ${key}`, ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    try {
      return { status: res.status, data: JSON.parse(text) };
    } catch {
      return { status: res.status, data: null };
    }
  } catch (err) {
    return { gone: err instanceof Error ? err.name : "error" };
  }
}

// What a refusal means for the person, without passing the provider's words
// about Zeqqat's own account on to them.
function refused(provider: Provider, status: number, data: unknown): Answer {
  const said = str(isObj(data) && isObj(data.error) ? data.error.message : isObj(data) ? data.error : "").slice(0, 300);
  if (status === 401 || status === 402 || status === 403) return { is: "failed", why: "Zeqqat can't make this right now. That is on Zeqqat's side, not yours.", ours: `${provider} answered HTTP ${status}: ${said}` };
  if (status === 429) return { is: "failed", why: "Too much is being made at the moment. Try again in a minute." };
  if (status >= 500 || status === 408) return { is: "unclear", why: "The service that makes it had a problem." };
  return { is: "failed", why: `It was turned down${said ? `: ${said.replace(/\.$/, "")}` : ""}.` };
}

const moneyIn = (v: unknown) => (typeof v === "number" && v >= 0 ? micros(v) : null);

// ---------- Vercel AI Gateway ----------

const vercel = vercelAiGatewayRules;

function vercelAsks(o: Order, model: string): { tool: string; inputs: Json } {
  if (o.kind === "video") return { tool: "makeVideo", inputs: { model, prompt: o.prompt, duration: o.seconds, aspectRatio: o.shape, resolution: "1080p", generateAudio: true, image: o.image } };
  if (o.kind === "image") return { tool: "makeImage", inputs: { model, prompt: o.prompt, aspectRatio: o.shape, size: "1K", images: o.images } };
  return { tool: "makeVoiceover", inputs: { model, text: o.text, voice: voiceId("vercel", o.voice), format: "mp3" } };
}

const VERCEL_PATHS: Record<string, string> = { makeVideo: "/v4/ai/video-model/start", getVideo: "/v4/ai/video-model/status", makeImage: "/v4/ai/image-model", makeVoiceover: "/v4/ai/speech-model" };

async function vercelTool(key: string, tool: string, inputs: Json, keep: KeepFile): Promise<Answer | { data: Json }> {
  // Its own app's rules know how the gateway wants to be asked.
  const p = vercel.prepare!(tool, Object.fromEntries(Object.entries(inputs).filter(([, v]) => v !== undefined)));
  if ("refuse" in p) return { is: "failed", why: p.refuse };
  const r = await call("vercel", key, "POST", p.path ?? VERCEL_PATHS[tool], p.inputs, p.headers, vercel.timeoutMs!(tool));
  if ("gone" in r) return { is: "unclear", why: "The service that makes it didn't answer." };
  // A refusal to say how a job is doing isn't an answer about the job.
  if (r.status >= 300) return tool === "getVideo" ? { is: "unclear", why: "Zeqqat can't look at the moment." } : refused("vercel", r.status, r.data);
  if (!isObj(r.data)) return { is: "unclear", why: "The service that makes it gave an answer Zeqqat can't read." };
  return { data: vercel.reword!(tool, vercel.files!(tool, r.data, keep)) as Json };
}

const asLinks = (v: unknown[]): Link[] => v.filter(isObj).filter((f) => /^https?:\/\//.test(str(f.url))).map((f) => ({ url: str(f.url), ...(f.mediaType ? { mediaType: str(f.mediaType) } : {}) }));
const dateIn = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);

async function askVercel(key: string, o: Order, model: string, keep: KeepFile): Promise<Answer> {
  const { tool, inputs } = vercelAsks(o, model);
  const r = await vercelTool(key, tool, inputs, keep);
  if ("is" in r) return r;
  if (tool === "makeVideo") return str(r.data.jobId) ? { is: "working", jobId: str(r.data.jobId) } : { is: "unclear", why: "The video was started, but without a number to ask about it." };
  const files = tool === "makeImage" ? list(r.data.images) : [r.data];
  const links = asLinks(files);
  const cost = moneyIn(r.data.costUsd);
  if (!links.length) return { is: "failed", why: `No ${o.kind === "voice" ? "sound" : "picture"} came back. Say more plainly what it should ${o.kind === "voice" ? "say" : "show"}.` };
  return { is: "done", links, until: dateIn(isObj(files[0]) ? files[0].expiresAt : null), cost };
}

// Vercel's own link to a large video works for ten minutes. The person may
// come back tomorrow, so Zeqqat keeps the video itself.
const MAX_VIDEO = 150 * 1024 * 1024;
async function fetchVideo(url: string): Promise<Buffer | null> {
  if (new URL(url).origin !== new URL(ADDRESS.vercel()).origin) return null;
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(60_000), headers: { "user-agent": "Zeqqat" } });
    if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_VIDEO) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return bytes.length > 0 && bytes.length <= MAX_VIDEO ? bytes : null;
  } catch {
    return null;
  }
}

async function checkVercel(key: string, jobId: string, model: string, keep: KeepFile): Promise<Answer> {
  const r = await vercelTool(key, "getVideo", { jobId, model }, keep);
  if ("is" in r) return r;
  const status = str(r.data.status);
  if (status === "pending") return { is: "working", jobId };
  if (status !== "completed") return { is: "failed", why: `No video was made${str(r.data.error) ? `: ${str(r.data.error).slice(0, 300).replace(/\.$/, "")}` : ""}.` };
  const videos = list(r.data.videos).filter(isObj);
  const kept: Json[] = [];
  for (const v of videos) {
    // Kept already when it came inside the answer: only those have a size.
    if (typeof v.size === "number") kept.push(v);
    else {
      const bytes = await fetchVideo(str(v.url));
      if (!bytes) return { is: "unclear", why: "The video is made, but it couldn't be fetched yet." };
      kept.push({ ...keep(bytes.toString("base64"), str(v.mediaType)) });
    }
  }
  if (!kept.length) return { is: "failed", why: "No video came back." };
  return { is: "done", links: asLinks(kept), until: dateIn(kept[0].expiresAt), cost: moneyIn(r.data.costUsd) };
}

// ---------- OpenRouter ----------

const OPENROUTER_PATHS = { video: "/api/v1/videos", image: "/api/v1/images/jobs", voice: "/api/v1/audio/speech/jobs" };
const picture = (url: string) => ({ type: "image_url", image_url: { url } });

function openrouterAsks(o: Order, model: string): Json {
  if (o.kind === "video") {
    return { model, prompt: o.prompt, duration: o.seconds, aspect_ratio: o.shape, resolution: "1080p", generate_audio: true, ...(o.image ? { frame_images: [{ ...picture(o.image), frame_type: "first_frame" }] } : {}) };
  }
  if (o.kind === "image") return { model, prompt: o.prompt, n: 1, resolution: "1K", ...(o.shape ? { aspect_ratio: o.shape } : {}), ...(o.images.length ? { input_references: o.images.map(picture) } : {}) };
  return { model, input: o.text, voice: voiceId("openrouter", o.voice), response_format: "mp3" };
}

function openrouterSays(r: Reply, jobId?: string): Answer {
  if ("gone" in r) return { is: "unclear", why: "The service that makes it didn't answer." };
  if (r.status >= 300) return jobId ? { is: "unclear", why: "Zeqqat can't look at the moment." } : refused("openrouter", r.status, r.data);
  if (!isObj(r.data)) return { is: "unclear", why: "The service that makes it gave an answer Zeqqat can't read." };
  const d = r.data;
  const id = jobId ?? str(d.id);
  if (!id) return { is: "unclear", why: "The work was started, but without a number to ask about it." };
  if (d.status === "pending" || d.status === "in_progress") return { is: "working", jobId: id };
  if (d.status !== "completed") return { is: "failed", why: `Nothing was made${str(d.error) ? `: ${str(d.error).slice(0, 300).replace(/\.$/, "")}` : ""}.` };
  const type = str(d.media_type);
  const links = asLinks([...list(d.urls), d.url].filter(Boolean).map((url) => ({ url, ...(type ? { mediaType: type } : {}) })));
  if (!links.length) return { is: "failed", why: "It was made, but came without a link.", ours: "openrouter gave no link: is the account set to keep no data?" };
  return { is: "done", links, until: typeof d.expires_at === "number" ? new Date(d.expires_at * 1000) : null, cost: moneyIn(isObj(d.usage) ? d.usage.cost : null) };
}

// ---------- either ----------

const NO_KEY: Answer = { is: "failed", why: "Zeqqat can't make this right now. That is on Zeqqat's side, not yours.", ours: "no key for the provider" };

export async function ask(s: PaidSettings, provider: Provider, o: Order, model: string, keep: KeepFile): Promise<Answer> {
  const key = s.keys[provider];
  if (!key) return NO_KEY;
  if (provider === "vercel") return askVercel(key, o, model, keep);
  return openrouterSays(await call("openrouter", key, "POST", OPENROUTER_PATHS[o.kind], openrouterAsks(o, model)));
}

export async function check(s: PaidSettings, w: { provider: string; kind: string; jobId: string; model: string }, keep: KeepFile): Promise<Answer> {
  const provider = w.provider as Provider;
  const key = s.keys[provider];
  // A key that is gone for now doesn't end the work: it may come back.
  if (!key) return { is: "unclear", why: "Zeqqat can't look at the moment." };
  if (provider === "vercel") return checkVercel(key, w.jobId, w.model, keep);
  return openrouterSays(await call("openrouter", key, "GET", `${OPENROUTER_PATHS[w.kind as Order["kind"]]}/${encodeURIComponent(w.jobId)}`), w.jobId);
}
