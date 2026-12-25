// Zeqqat's custom logic for OpenRouter (@zeqqat/openrouter). The engine that
// runs it is lib/integration-rules.ts.
//
// A finished video, sound or image reaches the AI as a link. OpenRouter
// keeps a copy of what a model made and gives a link to it that opens
// without a key for up to 24 hours, so Zeqqat stores no files.
//
// - prepare: asks for that link where OpenRouter would answer with the file.
// - timeoutMs: the tools that wait for the model get 2 minutes.
// - open: a link to a finished file and a count of tokens are not secrets.
// - reword: takes out what an AI can't use: addresses that need the key, and
//   files written out as text.
// - trim: the model lists, down to what choosing one takes.
// - explain: that a job has only started, when a link runs out, what it
//   cost, and what the key may still spend.
// - explainError: OpenRouter's errors in plain words, with what to do next.

import type { IntegrationRules, Prepared, Trimmed } from "../../lib/integration-rules";

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

// Submit tool -> the tool that says how its job is doing.
const JOBS: Record<string, { check: string; every: string; makes: string }> = {
  createVideos: { check: "getVideos", every: "30 seconds", makes: "video" },
  createImagesJobs: { check: "listImagesJobs", every: "5 to 10 seconds", makes: "image" },
  createAudioSpeechJobs: { check: "listAudioSpeechJobs", every: "5 to 10 seconds", makes: "sound" },
};
const CHECKS = new Map(Object.values(JOBS).map((j) => [j.check, j]));
const MAKES_FILES = new Set([...Object.keys(JOBS), ...CHECKS.keys(), "createImages", "createAudioSpeech"]);

// These answer only once the model is done.
const WAITS = new Set([
  "createImages", "createAudioSpeech", "createAudioTranscriptions", "sendChatCompletionRequest", "createResponses", "createDecisions", "createSystemone", "createRerank", "createEmbeddings",
]);

function prepare(tool: string, inputs: Json): Prepared {
  const out = { ...inputs };
  // A call gets one answer, so an answer in pieces is never asked for.
  if (WAITS.has(tool)) delete out.stream;
  if (tool === "createImages") out.response_format = "url";
  if (tool === "createAudioSpeech") {
    out.output_delivery = "url";
    delete out.stream_format;
  }
  return { inputs: out };
}

function open(tool: string, field: string, value: unknown): boolean {
  if (MAKES_FILES.has(tool)) {
    if (field === "url") return /^https:\/\//.test(str(value));
    if (field === "urls") return Array.isArray(value) && value.every((v) => /^https:\/\//.test(str(v)));
  }
  // prompt_tokens, tokens_completion, native_tokens_prompt, token_share...
  if (/(^|_)tokens?(_|$)/.test(field)) return typeof value === "number" || /^-?\d+(\.\d+)?$/.test(str(value));
  // The model's word splitter (GPT, Claude, Llama3), and a key's fingerprint.
  return field === "tokenizer" || (field === "key_hash" && /^[0-9a-f]{64}$/.test(str(value)));
}

// ---------- files written out as text ----------

const LONG = 2_000;
const size = (chars: number) => {
  const kb = (chars * 3) / 4 / 1024;
  return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`;
};

// Swaps base64 files for one line. `found` counts them.
function withoutFiles(v: unknown, found: { n: number }): unknown {
  if (typeof v === "string") {
    if (v.length < LONG) return v;
    const data = /^data:([\w.+/-]+)[^,]{0,80},/.exec(v);
    if (!data && !/^[A-Za-z0-9+/_-]+={0,2}$/.test(v)) return v;
    found.n++;
    return `[${data ? data[1] : "a file"}, ${size(v.length)}, not passed on]`;
  }
  if (Array.isArray(v)) return v.map((x) => withoutFiles(x, found));
  if (!isObj(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withoutFiles(x, found)]));
}

function reword(tool: string, data: unknown): unknown {
  if (!isObj(data)) return data;
  if (tool in JOBS || CHECKS.has(tool)) {
    // Both need the account's key, which an AI never has.
    const { polling_url: _poll, unsigned_urls: _unsigned, ...rest } = data;
    void _poll;
    void _unsigned;
    return rest;
  }
  return data;
}

// ---------- model lists ----------

// Under the limit on what an AI reads (lib/trim.ts), with room for the rest.
const ROWS_CHARS = 6_500;
const REST_CHARS = 1_000;

const values = (v: unknown) => list(v).filter((x) => typeof x === "string" || typeof x === "number").join(",") || undefined;
const drop = (o: Json): Json => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));

// $ per million, from OpenRouter's $ per token.
const perMillion = (v: unknown) => {
  const n = Number(v);
  return v !== undefined && v !== null && n >= 0 ? Number((n * 1e6).toPrecision(4)) : undefined;
};

const ROW: Record<string, (m: Json) => Json> = {
  listVideosModels: (m) => ({
    id: m.id,
    seconds: values(m.supported_durations),
    resolutions: values(m.supported_resolutions),
    ratios: values(m.supported_aspect_ratios),
    frames: values(m.supported_frame_images),
    audio: m.generate_audio === true ? true : undefined,
    price: isObj(m.pricing_skus) ? Object.entries(m.pricing_skus).map(([k, v]) => `${k} $${String(v)}`).join(", ") : undefined,
  }),
  listImageModels: (m) => {
    const p = isObj(m.supported_parameters) ? m.supported_parameters : {};
    const enumOf = (k: string) => values(isObj(p[k]) ? (p[k] as Json).values : undefined);
    const refs = isObj(p.input_references) ? (p.input_references as Json).max : undefined;
    return { id: m.id, resolutions: enumOf("resolution"), formats: enumOf("output_format"), referenceImages: refs };
  },
  listSpeechModels: (m) => {
    const speech = list(m.output_modalities).filter(isObj).find((o) => o.type === "speech");
    const p = isObj(speech?.supported_parameters) ? speech.supported_parameters : {};
    const of = (k: string) => (isObj(p[k]) ? list((p[k] as Json).values).map(String) : []);
    const voices = of("voice");
    return { id: m.id, formats: of("response_format").join(","), voices: voices.length > 8 ? `${voices.slice(0, 8).join(",")} and ${voices.length - 8} more` : voices.join(",") };
  },
  getModels: (m) => {
    const a = isObj(m.architecture) ? m.architecture : {};
    const p = isObj(m.pricing) ? m.pricing : {};
    return { id: m.id, takes: values(a.input_modalities), makes: values(a.output_modalities), context: m.context_length, inPerMillion: perMillion(p.prompt), outPerMillion: perMillion(p.completion) };
  },
};
ROW.listModelsUser = ROW.getModels;

const MORE_ON_ONE: Record<string, string> = {
  listVideosModels: "getModel (author and slug) has one model's description.",
  listImageModels: "listImageModelEndpoints (author and slug) has one model's prices and every setting it takes.",
  listSpeechModels: "getSpeechModel (author and slug) has one model's every voice and setting.",
  getModels: "getModel has everything on one. Ask for fewer with q, output_modalities, sort, limit and offset.",
  listModelsUser: "getModel has everything on one.",
};

// Newest first, as OpenRouter's own lists are read, and only what choosing
// takes: thirty video models with every setting are 100,000 characters.
function trimModels(tool: string, data: Json): Trimmed | null {
  const row = ROW[tool];
  const models = list(data.data).filter(isObj);
  if (!row || !models.length) return null;
  const sorted = tool === "getModels" ? models : [...models].sort((a, b) => Number(b.created ?? 0) - Number(a.created ?? 0));
  const rows: Json[] = [];
  let used = 0;
  for (const m of sorted) {
    const r = drop(row(m));
    used += JSON.stringify(r).length + 1;
    if (used > ROWS_CHARS) break;
    rows.push(r);
  }
  const left = sorted.slice(rows.length).map((m) => str(m.id));
  const named: string[] = [];
  let chars = 0;
  for (const id of left) {
    chars += id.length + 3;
    if (chars > REST_CHARS) break;
    named.push(id);
  }
  const notes = [`${models.length} models, each down to what choosing one takes. ${MORE_ON_ONE[tool]}`];
  if (left.length) notes.push(`${left.length} more are only counted or named, in \`others\`.`);
  return { data: { data: rows, ...(left.length ? { others: { count: left.length, ids: named } } : {}) }, notes };
}

function trim(tool: string, data: unknown): Trimmed | null {
  if (!isObj(data)) return null;
  if (tool in ROW) return trimModels(tool, data);
  const found = { n: 0 };
  let out = withoutFiles(data, found) as Json;
  const notes: string[] = [];
  if (tool === "createImages" && list(out.data).some((d) => isObj(d) && "image_edit_details" in d)) {
    out = { ...out, data: list(out.data).map((d) => (isObj(d) ? Object.fromEntries(Object.entries(d).filter(([k]) => k !== "image_edit_details")) : d)) };
    notes.push("To change this image, send its link in input_references.");
  }
  if (found.n) {
    notes.push(
      tool === "createImages" || tool === "createAudioSpeech"
        ? "OpenRouter made the file but gave no link to it, and Zeqqat can't pass the file itself on. That happens when the account keeps no data (zero data retention)."
        : `${found.n === 1 ? "A file" : `${found.n} files`} inside the answer can't be passed on. createImagesJobs, createAudioSpeechJobs and createVideos give a link instead.`,
    );
  }
  return notes.length ? { data: out, notes } : null;
}

// ---------- notes ----------

const utc = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const dollars = (n: number) => `$${n >= 0.1 || n === 0 ? n.toFixed(2) : String(Number(n.toPrecision(2)))}`;

function costOf(data: Json): string[] {
  const cost = isObj(data.usage) ? data.usage.cost : undefined;
  return typeof cost === "number" ? [`It cost ${dollars(cost)}.`] : [];
}

function linkNote(data: Json, what: string): string {
  const until = typeof data.expires_at === "number" ? ` until ${utc(data.expires_at)}` : " for up to 24 hours";
  return `The link opens without a key${until}, for anyone who has it. Give it to the person, or save the ${what}, before then.`;
}

function explainKey(data: Json): string[] {
  const k = isObj(data.data) ? data.data : {};
  if (k.is_management_key === true) return ["This is a management key: it manages the account and can't run models. Videos, images and voices need an ordinary API key."];
  if (typeof k.limit !== "number") return ["This key has no credit limit, so it can spend all of the account's credits. The person sets one on OpenRouter, under API Keys."];
  const left = typeof k.limit_remaining === "number" ? `${dollars(Math.max(0, k.limit_remaining))} of its ${dollars(k.limit)} credit limit left` : `a credit limit of ${dollars(k.limit)}`;
  return [`This key has ${left}${typeof k.limit_reset === "string" ? ` (${k.limit_reset})` : ""}. OpenRouter refuses calls past it.`];
}

function explain(tool: string, data: unknown): string[] {
  if (!isObj(data)) return [];
  if (tool === "getCurrentKey") return explainKey(data);
  const started = JOBS[tool];
  if (started) return [`Started, not finished. Check it with ${started.check} and jobId ${str(data.id)} about every ${started.every}. Don't submit it again: each one is paid for.`];
  const job = CHECKS.get(tool);
  if (job) {
    if (data.status === "pending" || data.status === "in_progress") return [`Not finished. Check again in ${job.every}.`];
    if (data.status !== "completed") return [`No ${job.makes} was made${str(data.error) ? `: ${str(data.error)}` : ""}.`, ...costOf(data)];
    const linked = typeof data.url === "string" || list(data.urls).length > 0;
    if (!linked) return [`Finished, but OpenRouter kept no copy with an open link, so the ${job.makes} can only be downloaded with the account's own key.`, ...costOf(data)];
    return [linkNote(data, job.makes), ...rawSound(data), ...costOf(data)];
  }
  if (tool === "createImages" && list(data.data).some((d) => isObj(d) && typeof d.url === "string")) return [linkNote(data, "image"), ...costOf(data)];
  if (tool === "createAudioSpeech" && typeof data.url === "string") return [linkNote(data, "sound"), ...rawSound(data), ...costOf(data)];
  return WAITS.has(tool) ? costOf(data) : [];
}

function rawSound(data: Json): string[] {
  return /^audio\/(pcm|l16)/i.test(str(data.media_type)) ? ["It is raw pcm sound, which most players can't open. Ask for response_format mp3 or wav when the model lists it."] : [];
}

function fileAdvice(tool: string): string | undefined {
  if (tool === "listVideosContent") return "This is the video itself, which Zeqqat can't pass on. getVideos with the same jobId gives links that open without a key.";
  if (tool === "createAudioSpeech") return "OpenRouter made the sound but gave no link to it, and Zeqqat can't pass the file itself on. That happens when the account keeps no data (zero data retention).";
  return undefined;
}

// ---------- errors ----------

function explainError(tool: string, status: number, body: unknown): string | undefined {
  const error = isObj(body) && isObj(body.error) ? body.error : {};
  const said = str(error.message) || (typeof body === "string" ? body : "");
  if (status === 401) return "OpenRouter didn't accept the API key: it was deleted, switched off or has run out. An owner can replace it on the instance's Manage tab (OpenRouter: API Keys).";
  if (status === 402) return "The OpenRouter account has too few credits for this. Tell the person: they add credits on OpenRouter themselves.";
  if (status === 403 && /limit/i.test(said)) return "The credit limit on this key is used up, so OpenRouter refused before running anything. Stop and tell the person: only they decide whether to raise it, on OpenRouter under API Keys.";
  if (status === 403 && /management|provisioning/i.test(said)) return "This needs the other kind of key. A management key manages the account and can't run models; an ordinary key runs models and can't manage the account.";
  if (status === 404 && CHECKS.has(tool)) return "OpenRouter has no such job for this key. Finished jobs can be read for 24 hours.";
  if (status === 404 && MAKES_FILES.has(tool)) return "No provider can take this request. Check the model's id and the settings it takes with listVideosModels, listImageModels or listSpeechModels.";
  if (status === 429) return "OpenRouter or the model's provider is getting too many calls. Wait a minute, then try once more.";
  return undefined;
}

export const openrouterRules: IntegrationRules = {
  names: ["key"],
  prepare,
  timeoutMs: (tool) => (WAITS.has(tool) ? 120_000 : undefined),
  open,
  reword,
  trim,
  explain,
  explainError,
  fileAdvice,
};
