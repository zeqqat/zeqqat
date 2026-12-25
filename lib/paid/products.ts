// What Zeqqat Studio makes, with which model at each provider, and what the
// provider takes for it. People pick a result ("best", 8 seconds, a warm
// voice), never a model: this is Zeqqat's product, not a way into someone
// else's API.
//
// Prices are the providers' own lists, read on 2026-12-25: Vercel's model
// pages, and OpenRouter's video, image and voice model lists. They decide how
// much is set aside, and nobody ever pays more than that. Work is charged by
// what the provider says it really took; where it doesn't say, by this list.

import { micros, type Provider } from "./settings";

type Json = Record<string, unknown>;

export type Order =
  | { kind: "video"; prompt: string; quality: "standard" | "best"; seconds: 4 | 6 | 8; shape: "16:9" | "9:16"; image?: string }
  | { kind: "image"; prompt: string; shape?: string; images: string[] }
  | { kind: "voice"; text: string; voice: VoiceName };

export const VOICES = ["warm_woman", "bright_woman", "calm_man", "deep_man", "british_man"] as const;
export type VoiceName = (typeof VOICES)[number];
export const SHAPES = ["1:1", "16:9", "9:16", "4:3", "3:4"];
export const MAX_TEXT = 4_000;

const MODELS = {
  vercel: {
    // Both at 1080p with sound, a second.
    video: { standard: { model: "google/veo-3.1-fast-generate-001", second: 0.15 }, best: { model: "google/veo-3.1-generate-001", second: 0.4 } },
    // About 3.4 cents at the size it makes (1K). `most` leaves room for a long
    // request and pictures sent along.
    image: { model: "google/gemini-nano-banana-3", usual: 0.0336, most: 0.06 },
    voice: { model: "openai/tts-1", character: 15 / 1e6, voices: { warm_woman: "nova", bright_woman: "shimmer", calm_man: "echo", deep_man: "onyx", british_man: "fable" } },
  },
  openrouter: {
    video: { standard: { model: "google/veo-3.1-fast", second: 0.12 }, best: { model: "google/veo-3.1", second: 0.4 } },
    image: { model: "google/gemini-nano-banana-3", usual: 0.0336, most: 0.06 },
    // The dearer of the two companies that run it.
    voice: { model: "hexgrad/kokoro-82m", character: 4 / 1e6, voices: { warm_woman: "af_heart", bright_woman: "af_bella", calm_man: "am_michael", deep_man: "am_onyx", british_man: "bm_george" } },
  },
} satisfies Record<Provider, unknown>;

export type Plan = {
  model: string;
  title: string;
  // What it costs Zeqqat, in millionths: `usual` when the provider doesn't
  // say afterwards, `most` for what to set aside.
  usual: number;
  most: number;
};

export function planFor(provider: Provider, o: Order): Plan {
  const m = MODELS[provider];
  if (o.kind === "video") {
    const { model, second } = m.video[o.quality];
    const cost = micros(second * o.seconds);
    return { model, title: `${o.seconds}-second video, ${o.quality}`, usual: cost, most: cost };
  }
  if (o.kind === "image") return { model: m.image.model, title: "Image", usual: micros(m.image.usual), most: micros(m.image.most) };
  const cost = Math.max(1, micros(m.voice.character * o.text.length));
  return { model: m.voice.model, title: `Voiceover, ${o.text.length} characters`, usual: cost, most: cost };
}

export const voiceId = (provider: Provider, name: VoiceName) => MODELS[provider].voice.voices[name];

// ---------- what an agent sent, checked ----------

const LINK = /^https:\/\/[^\s]+$/i;

export function orderFrom(tool: string, i: Json): Order | { refuse: string } {
  const text = (k: string) => (typeof i[k] === "string" ? (i[k] as string).trim() : "");
  const oneOf = <T,>(k: string, all: readonly T[], otherwise: T): T | null => (i[k] === undefined || i[k] === null || i[k] === "" ? otherwise : all.includes(i[k] as T) ? (i[k] as T) : null);
  const long = (k: string) => (!text(k) ? `${k} is empty.` : text(k).length > MAX_TEXT ? `${k} has ${text(k).length} characters; ${MAX_TEXT} is the most.` : null);

  if (tool === "makeVoiceover") {
    const voice = oneOf("voice", VOICES, "warm_woman");
    const bad = long("text") ?? (voice ? null : `voice is one of ${VOICES.join(", ")}.`);
    return bad ? { refuse: bad } : { kind: "voice", text: text("text"), voice: voice! };
  }
  const bad = long("prompt");
  if (bad) return { refuse: bad };
  if (tool === "makeVideo") {
    const quality = oneOf("quality", ["standard", "best"] as const, "standard");
    const seconds = oneOf("seconds", [4, 6, 8] as const, 8);
    const shape = oneOf("shape", ["16:9", "9:16"] as const, "16:9");
    if (!quality) return { refuse: "quality is standard or best." };
    if (!seconds) return { refuse: "seconds is 4, 6 or 8." };
    if (!shape) return { refuse: "shape is 16:9 or 9:16." };
    const image = text("image");
    if (image && !LINK.test(image)) return { refuse: "image has to be a link (https://...) to a picture, not the file itself." };
    return { kind: "video", prompt: text("prompt"), quality, seconds, shape, ...(image ? { image } : {}) };
  }
  const shape = text("shape");
  if (shape && !SHAPES.includes(shape)) return { refuse: `shape is one of ${SHAPES.join(", ")}.` };
  const images = Array.isArray(i.images) ? i.images : [];
  if (images.length > 4 || !images.every((u) => typeof u === "string" && LINK.test(u))) return { refuse: "images takes up to 4 links (https://...) to pictures, not the files themselves." };
  return { kind: "image", prompt: text("prompt"), images: images as string[], ...(shape ? { shape } : {}) };
}
