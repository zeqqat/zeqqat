// Zeqqat's custom logic for Vercel AI Gateway (@zeqqat/vercel_ai_gateway).
// The engine that runs it is lib/integration-rules.ts.
//
// The tools are Zeqqat's own shape: "make a video", "make a voiceover". The
// gateway has no OpenAPI file, wants the model in a header, and sends Google's
// image models through another address than every other image model. All of
// that is dealt with here, so an agent only says what it wants.
//
// - prepare: the request the gateway expects, from the tool's plain inputs.
// - files: images, voices and small videos come written out as base64. Each
//   becomes a link that Zeqqat keeps for a day (lib/made-files.ts).
// - reword: one small answer in the same shape for every model.
// - trim: the model lists, down to what choosing one takes.
// - explain, explainError: what happens next, and what it cost.
//
// Wire format: packages/gateway in github.com/vercel/ai, and
// vercel.com/docs/ai-gateway.

import type { IntegrationRules, Prepared, Trimmed } from "../../lib/integration-rules";
import type { KeepFile, KeptFile } from "../../lib/made-files";

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const drop = (o: Json): Json => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));
const at = (v: unknown, ...path: string[]): unknown => path.reduce<unknown>((o, k) => (isObj(o) ? o[k] : undefined), v);

// ---------- what goes out ----------

const MODEL = /^[a-z0-9][a-z0-9-]*\/[A-Za-z0-9][\w.:-]*$/;
// Google's own image models are chat models that answer with a picture.
const isGoogleImage = (model: string) => /^google\/gemini-/.test(model);

const headers = (kind: "video" | "image" | "speech", model: string) => ({
  "ai-gateway-protocol-version": "0.0.1",
  [`ai-${kind}-model-specification-version`]: "4",
  "ai-model-id": model,
});

const LINK = /^https?:\/\//i;
const MEDIA: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", wav: "audio/wav",
};
function fileAt(url: string) {
  const ext = /\.([a-z0-9]{3,4})(?:[?#]|$)/i.exec(url)?.[1].toLowerCase() ?? "";
  return drop({ type: "url", url, mediaType: MEDIA[ext] });
}

// The gateway takes a video's size as 1280x720; its own model list says 720p.
function pixels(resolution: unknown, ratio: unknown): string | undefined {
  const said = str(resolution).trim().toLowerCase();
  const short = said === "4k" ? 2160 : Number(/^(\d{3,4})p$/.exec(said)?.[1] ?? 0);
  if (!short) return said || undefined;
  const [w, h] = (/^\d+:\d+$/.test(str(ratio)) ? str(ratio) : "16:9").split(":").map(Number);
  const long = Math.round((short * Math.max(w, h)) / Math.min(w, h) / 2) * 2;
  return w >= h ? `${long}x${short}` : `${short}x${long}`;
}

function withOptions(inputs: Json, provider: string, more: Json): Json {
  const given = isObj(inputs.providerOptions) ? inputs.providerOptions : {};
  const own = drop(more);
  if (!Object.keys(own).length) return given;
  return { ...given, [provider]: { ...own, ...(isObj(given[provider]) ? given[provider] : {}) } };
}

function prepareVideo(i: Json, model: string): Prepared {
  const frames = [
    ...(i.image ? [{ image: fileAt(str(i.image)), frameType: "first_frame" }] : []),
    ...(i.lastImage ? [{ image: fileAt(str(i.lastImage)), frameType: "last_frame" }] : []),
  ];
  return {
    headers: headers("video", model),
    inputs: drop({
      prompt: i.prompt,
      n: 1,
      aspectRatio: i.aspectRatio,
      resolution: pixels(i.resolution, i.aspectRatio),
      duration: i.duration,
      generateAudio: i.generateAudio,
      seed: i.seed,
      // One starting image is `image`; an ending one makes it a pair of frames.
      image: i.image && !i.lastImage ? fileAt(str(i.image)) : undefined,
      frameImages: i.lastImage ? frames : undefined,
      inputReferences: list(i.references).length ? list(i.references).map((u) => fileAt(str(u))) : undefined,
      providerOptions: withOptions(i, "", {}),
    }),
  };
}

function prepareImage(i: Json, model: string): Prepared {
  const from = list(i.images).map(str);
  const size = str(i.size) || undefined;
  if (isGoogleImage(model)) {
    const look = drop({ aspectRatio: i.aspectRatio, imageSize: size?.toUpperCase() });
    const google: Json = !Object.keys(look).length ? {} : model.includes("nano-banana-3") ? { responseFormat: [{ type: "image", ...look }] } : { imageConfig: look };
    return {
      path: "/v1/chat/completions",
      inputs: drop({
        model,
        messages: [{ role: "user", content: [{ type: "text", text: i.prompt }, ...from.map((url) => ({ type: "image_url", image_url: { url } }))] }],
        modalities: ["text", "image"],
        stream: false,
        providerOptions: withOptions(i, "google", google),
      }),
    };
  }
  return {
    headers: headers("image", model),
    inputs: drop({
      prompt: i.prompt,
      n: i.n ?? 1,
      size,
      aspectRatio: i.aspectRatio,
      seed: i.seed,
      files: from.length ? from.map((url) => ({ type: "url", url })) : undefined,
      providerOptions: withOptions(i, "", {}),
    }),
  };
}

const MUSIC = "elevenlabs/music-v2.5";
const EFFECTS = "elevenlabs/sound-effects-v2";

function prepare(tool: string, inputs: Json): Prepared {
  if (!(tool in MAKES) && tool !== "getVideo") return { inputs };
  const model = str(inputs.model) || (tool === "makeMusic" ? MUSIC : tool === "makeSoundEffect" ? EFFECTS : "");
  // The model goes into a header, so it can only be a model's id.
  if (!MODEL.test(model)) return { refuse: `"${model.slice(0, 80)}" isn't a model's id. They look like google/veo-3.1-generate-001; ${MAKES[tool]?.models ?? "listVideoModels"} has them.` };
  const links = [inputs.image, inputs.lastImage, ...list(inputs.images), ...list(inputs.references)].filter((v) => v !== undefined);
  if (links.some((v) => !LINK.test(str(v)))) return { refuse: "images and references have to be links (https://...), not the files themselves. A link that one of these tools gave works." };

  switch (tool) {
    case "makeVideo":
      return prepareVideo(inputs, model);
    case "getVideo":
      return { headers: headers("video", model), inputs: { operation: { gatewayJobId: inputs.jobId } } };
    case "makeImage":
      return prepareImage(inputs, model);
    case "makeMusic":
      return {
        headers: headers("speech", model),
        inputs: {
          text: inputs.description,
          providerOptions: withOptions(inputs, "elevenlabs", { musicLengthMs: typeof inputs.seconds === "number" ? Math.round(inputs.seconds * 1000) : undefined, forceInstrumental: inputs.instrumental }),
        },
      };
    case "makeSoundEffect":
      return {
        headers: headers("speech", model),
        inputs: { text: inputs.description, providerOptions: withOptions(inputs, "elevenlabs", { durationSeconds: inputs.seconds, loop: inputs.loop }) },
      };
    default: {
      const { model: _model, format, ...rest } = inputs;
      void _model;
      return { headers: headers("speech", model), inputs: drop({ ...rest, outputFormat: format, providerOptions: withOptions(inputs, "", {}) }) };
    }
  }
}

// Every tool that makes something, and which list its models are in.
const MAKES: Record<string, { what: string; models: string }> = {
  makeVideo: { what: "video", models: "listVideoModels" },
  makeImage: { what: "image", models: "listImageModels" },
  makeVoiceover: { what: "sound", models: "listVoiceModels" },
  makeMusic: { what: "sound", models: "listVoiceModels" },
  makeSoundEffect: { what: "sound", models: "listVoiceModels" },
};

// ---------- what comes back ----------

// Whole answers that hold files, by where the gateway puts them.
function files(tool: string, data: unknown, keep: KeepFile): unknown {
  if (!isObj(data)) return data;
  if (tool === "getVideo") {
    return { ...data, videos: Array.isArray(data.videos) ? data.videos.map((v) => (isObj(v) && typeof v.data === "string" ? keep(v.data, str(v.mediaType)) : v)) : undefined };
  }
  if (tool === "makeImage") {
    // Google's models: a chat answer with the pictures beside the text.
    const message = at(list(data.choices)[0], "message");
    if (isObj(message)) {
      const { choices: _choices, ...rest } = data;
      void _choices;
      const urls = list(message.images).map((m) => str(at(m, "image_url", "url"))).filter(Boolean);
      return { ...rest, text: str(message.content), images: urls.map((u) => (u.startsWith("data:") ? keep(u) : { url: u })) };
    }
    const types = list(data.mediaTypes);
    return { ...data, images: list(data.images).map((b, n) => (typeof b === "string" ? keep(b, str(types[n])) : b)) };
  }
  if (tool in MAKES && typeof data.audio === "string") {
    const { audio, ...rest } = data;
    return { ...rest, file: keep(audio as string) };
  }
  return data;
}

const warnings = (data: Json) => list(data.warnings).filter(isObj).map((w) => [str(w.feature) || str(w.setting), str(w.details) || str(w.message)].filter(Boolean).join(": ")).filter(Boolean);

function costOf(data: Json): number | undefined {
  const said = at(data, "providerMetadata", "gateway", "cost");
  const n = typeof said === "string" || typeof said === "number" ? Number(said) : NaN;
  return n >= 0 ? n : undefined;
}

const idOf = (data: Json) => str(at(data, "providerMetadata", "gateway", "generationId")) || (/^gen_/.test(str(data.id)) ? str(data.id) : undefined);
const ms = (v: unknown) => (typeof v === "number" && v > 0 ? new Date(v).toISOString() : undefined);

function reword(tool: string, data: unknown): unknown {
  if (!isObj(data)) return data;
  const ignored = warnings(data);
  const rest = { costUsd: costOf(data), generationId: idOf(data), ignored: ignored.length ? ignored : undefined };
  if (tool === "makeVideo") {
    const jobId = str(at(data, "operation", "gatewayJobId")) || str(at(data, "providerMetadata", "gateway", "asyncJob", "jobId"));
    return drop({ jobId, status: "pending", ...rest });
  }
  if (tool === "getVideo") {
    const result = at(data, "providerMetadata", "gateway", "asyncJob", "result");
    const until = ms(at(result, "urlExpiresAt")) ?? ms(at(result, "expiresAt"));
    const videos = list(data.videos).filter(isObj).map((v) => drop({ url: v.url, mediaType: v.mediaType, size: v.size, expiresAt: v.expiresAt ?? until }));
    return drop({ status: data.status, videos: videos.length ? videos : undefined, error: data.error, ...rest });
  }
  if (tool === "makeImage") return drop({ images: data.images, text: data.text, ...rest });
  if (tool in MAKES) return drop({ ...(isObj(data.file) ? data.file : {}), ...rest });
  return data;
}

// A link to a finished file, and a count of tokens, are not secrets.
const open = (tool: string, field: string, value: unknown) =>
  ((tool in MAKES || tool === "getVideo") && field === "url" && LINK.test(str(value))) || (/tokens$/i.test(field) && typeof value === "number");

// ---------- model lists ----------

// Under the limit on what an AI reads (lib/trim.ts), with room for the rest.
const ROWS_CHARS = 6_500;
const REST_CHARS = 1_000;

// $1.60, $0.134, $0.0075
const money = (n: number) => {
  const short = String(Number(n >= 1 ? n.toFixed(2) : n.toPrecision(3)));
  return `$${/\.\d$/.test(short) ? `${short}0` : short}`;
};
const usd = (v: unknown) => (v === undefined || v === null || Number.isNaN(Number(v)) ? undefined : Number(v));
const each = (v: unknown, of: string, times = 1) => {
  const n = usd(v);
  return n === undefined ? undefined : `${money(n * times)} ${of}`;
};

// 4,5,6,7,8 as 4-8.
function seconds(v: unknown): string | undefined {
  const n = list(v).filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
  if (!n.length) return undefined;
  return n.length > 2 && n.at(-1)! - n[0] === n.length - 1 ? `${n[0]}-${n.at(-1)}` : n.join(",");
}
const words = (v: unknown) => list(v).filter((x) => typeof x === "string").join(",") || undefined;

function videoRow(m: Json): Json {
  const c = isObj(m.video_capabilities) ? m.video_capabilities : {};
  const price = list(at(m, "pricing", "video_duration_pricing")).filter(isObj).filter((p) => p.resolution || list(at(m, "pricing", "video_duration_pricing")).length === 1);
  return {
    id: m.id,
    does: words(c.supported_operations),
    seconds: seconds(c.supported_durations_seconds),
    resolutions: words(c.supported_resolutions),
    ratios: words(c.supported_aspect_ratios),
    sound: c.generate_audio === true ? true : undefined,
    price: price.map((p) => [str(p.resolution) || str(p.mode), p.audio === true ? "with sound" : p.audio === false ? "no sound" : "", `${money(Number(p.cost_per_second))} a second`].filter(Boolean).join(" ")).slice(0, 8).join(", ") || undefined,
  };
}

function imageRow(m: Json): Json {
  const p = isObj(m.pricing) ? m.pricing : {};
  const sizes = list(p.image_dimension_quality_pricing).filter(isObj).filter((s) => s.size && s.size !== "default").map((s) => `${str(s.size)}${s.quality ? ` ${str(s.quality)}` : ""} ${money(Number(s.cost))}`);
  return {
    id: m.id,
    price: sizes.length ? sizes.slice(0, 6).join(", ") : (each(p.image, "an image") ?? each(p.output, "per million output tokens", 1e6)),
  };
}

function voiceRow(m: Json): Json {
  const p = isObj(m.pricing) ? m.pricing : {};
  const tags = list(m.tags);
  return {
    id: m.id,
    makes: tags.includes("music") ? "music" : tags.includes("sound-effects") ? "sound effects" : "voice",
    price: each(p.speech_output_cost_per_second, "a second") ?? each(p.speech_input_character_cost, "per 1,000 characters", 1000) ?? each(p.audio_output_token_cost, "per million output tokens", 1e6),
  };
}

const LISTS: Record<string, { row: (m: Json) => Json; has: (m: Json) => boolean; note: string }> = {
  listVideoModels: { row: videoRow, has: (m) => m.type === "video", note: "Newest first. makeVideo takes any of these." },
  listImageModels: { row: imageRow, has: (m) => m.type === "image" || (isGoogleImage(str(m.id)) && list(m.tags).includes("image-generation")), note: "Newest first. makeImage takes any of these. google/gemini-nano-banana-3 is Google's Nano Banana 3." },
  listVoiceModels: { row: voiceRow, has: (m) => m.type === "speech", note: "Newest first. makeVoiceover takes the voice ones, makeMusic the music ones, makeSoundEffect the sound effects one. Vercel lists no voices: each maker's own docs do." },
};

function trim(tool: string, data: unknown): Trimmed | null {
  const l = LISTS[tool];
  if (!l || !isObj(data)) return null;
  const models = list(data.data).filter(isObj).filter(l.has).sort((a, b) => Number(b.released ?? 0) - Number(a.released ?? 0));
  const rows: Json[] = [];
  let used = 0;
  for (const m of models) {
    const r = drop(l.row(m));
    used += JSON.stringify(r).length + 1;
    if (used > ROWS_CHARS) break;
    rows.push(r);
  }
  const left = models.slice(rows.length).map((m) => str(m.id));
  const named: string[] = [];
  let chars = 0;
  for (const id of left) {
    chars += id.length + 3;
    if (chars > REST_CHARS) break;
    named.push(id);
  }
  return {
    data: { models: rows, ...(left.length ? { others: { count: left.length, ids: named } } : {}) },
    notes: [`${models.length} models. ${l.note}${left.length ? ` ${left.length} older ones are only named, in \`others\`.` : ""}`],
  };
}

// ---------- notes ----------

const cost = (data: Json) => (typeof data.costUsd === "number" ? [`It cost ${money(data.costUsd)}.`] : []);
const ignoredNote = (data: Json) => (list(data.ignored).length ? [`The model didn't use everything asked for: ${list(data.ignored).map(str).join("; ")}.`] : []);

function linkNote(file: unknown, what: string): string {
  const until = str(at(file, "expiresAt"));
  const when = until ? `until ${until.slice(0, 16).replace("T", " ")} UTC` : "for a limited time";
  return `The link opens without a sign-in ${when}, for anyone who has it. Give it to the person, or save the ${what}, before then.`;
}

function explain(tool: string, data: unknown): string[] {
  if (!isObj(data)) return [];
  if (tool === "getCredits") {
    const left = usd(data.balance);
    return left === undefined ? [] : [`${money(left)} of credits left on the Vercel account.${left < 10 ? " Vercel makes videos only with $10 or more." : ""}`];
  }
  if (tool === "makeVideo") {
    return [`Started, not finished. Check it with getVideo, jobId ${str(data.jobId)} and the same model, about every 15 seconds; most take one to five minutes. Don't start it again: each one is paid for.`, ...ignoredNote(data)];
  }
  if (tool === "getVideo") {
    if (data.status === "pending") return ["Not finished. Check again in 15 seconds."];
    if (data.status !== "completed") return [`No video was made${str(data.error) ? `: ${str(data.error).replace(/\.$/, "")}` : ""}.`];
    const video = list(data.videos)[0];
    const short = /\/video-model\/content\?/.test(str(at(video, "url")));
    return [
      short ? "The video is large, so Vercel serves it itself, and this link works for 10 minutes only. Save the video now, or run getVideo again for a fresh link." : linkNote(video, "video"),
      ...ignoredNote(data),
      ...cost(data),
    ];
  }
  if (tool === "makeImage") {
    const first = list(data.images)[0];
    if (!first) return ["The model answered with words and no image. Ask for the picture more plainly, or pick another model.", ...cost(data)];
    return [linkNote(first, "image"), "To change it, send its link in images.", ...ignoredNote(data), ...cost(data)];
  }
  if (tool in MAKES) {
    const raw = data.mediaType === "application/octet-stream" ? ["It is raw sound that most players can't open. Ask for format mp3 or wav."] : [];
    return [linkNote(data as unknown as KeptFile, "sound"), ...raw, ...ignoredNote(data), ...cost(data)];
  }
  return [];
}

// ---------- errors ----------

function explainError(tool: string, status: number, body: unknown): string | undefined {
  const type = str(at(body, "error", "type"));
  const said = str(at(body, "error", "message")) || str(body);
  if (status === 401) return "Vercel didn't accept the API key: it was deleted or has run out. An owner can replace it on the instance's Manage tab (Vercel: AI Gateway, API Keys).";
  if (type === "quota_for_entity_exceeded") return "The spending limit set on Vercel is used up, so Vercel refused before running anything. Stop and tell the person: only they decide whether to raise it, on Vercel under AI Gateway, Budgets.";
  if (status === 402) return `The Vercel account has too few AI Gateway credits for this${tool === "makeVideo" ? " (videos need at least $10 on it)" : ""}. Tell the person: they add credits on Vercel themselves.`;
  if (status === 403) return "This Vercel account may not use this model. Models outside the free ones need credits that were bought. Tell the person.";
  if (status === 404 && tool === "getVideo") return "Vercel has no such job for this key and model. Send the same model that makeVideo had.";
  if (status === 404 && MAKES[tool]) return `No such model. ${MAKES[tool].models} has the ids.`;
  if (status === 429) return "Vercel or the model's maker is getting too many calls. Wait a minute, then try once more.";
  if (status === 400 && /voice/i.test(said) && tool === "makeVoiceover") return "This model needs a voice it knows. Voices differ by model: the maker's own docs list them.";
  return undefined;
}

export const vercelAiGatewayRules: IntegrationRules = {
  prepare,
  // Pictures and sounds are made while the call waits.
  timeoutMs: (tool) => (tool === "makeVideo" || tool === "getVideo" ? 60_000 : tool in MAKES ? 240_000 : undefined),
  files,
  open,
  reword,
  trim,
  explain,
  explainError,
};
