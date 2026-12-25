// Rebuilds catalog/openrouter/openapi.json from OpenRouter's own OpenAPI
// file, which it serves at https://openrouter.ai/openapi.json (the same file,
// as YAML, is .speakeasy/in.openapi.yaml in OpenRouterTeam/typescript-sdk).
//
//   node scripts/openrouter-catalog.mjs path/to/openapi.json 2026-12-24
//
// The second argument is the day the file is from: OpenRouter's API carries
// no version of its own. Then classify new tools in
// catalog/openrouter/kinds.json, update its specSha256 and the manifest's
// release, and run `pnpm test`.
//
// What it changes, so an AI reads a tool's inputs and not its history:
// examples, vendor extensions and error answers go, long lists of provider
// names become a plain string, and `stream` goes (a call gets one answer).
// OpenRouter's chat inputs alone run to 350,000 characters once every
// schema is filled in, far more than an AI should read to make one call, so
// each input and each answer keeps as many levels as fit in a set size and
// says where it stops.
// The media tools say how the finished file comes back.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [file, day] = process.argv.slice(2);
if (!file || !/^\d{4}-\d\d-\d\d$/.test(day ?? "")) {
  console.error("Usage: node scripts/openrouter-catalog.mjs path/to/openapi.json YYYY-MM-DD");
  process.exit(1);
}

// Left out, each for one reason.
const SKIP = [
  // Sign-in: hands out keys and tokens.
  "exchangeAuthCodeForAPIKey", "createAuthKeysCode", "createOauthToken", "listOauthJwks",
  // Buying credits needs a signed payment header, and its guides tell an AI
  // how to pay. People buy credits on OpenRouter themselves.
  "createCoinbaseCharge", "getCreditPurchasesSetupGuide", "createCreditsPurchases", "listCreditsPurchases", "listCreditsPurchasesSetup", "listCreditsPurchasesSKILL.md",
  // A second address of createDecisions and an early one of the same family.
  "createApiAlphaDecisions", "createApiAlphaExtractions",
  // Takes a file upload, which the executor can't send.
  "uploadFile",
];

const FILE_LINK = "The finished file comes back as a link that opens without a key for up to 24 hours: give it to the person, or save the file, before it runs out.";
const MORE = {
  createVideos: `Costs credits. Returns a job at once; the video takes from half a minute to several minutes. Check it with getVideos and the job's id every 30 seconds until status is completed or failed. ${FILE_LINK} Prices, lengths and sizes per model: listVideosModels.`,
  getVideos: "In a workflow, poll until: result.status != \"pending\" && result.status != \"in_progress\". `urls` holds the open links, one per video.",
  listVideosContent: "Answers with the video file itself, which can't be passed on to an AI. Use getVideos: its `urls` open without a key.",
  createImagesJobs: `Costs credits. Returns a job at once. Check it with listImagesJobs and the job's id every 5 to 10 seconds until status is completed or failed. ${FILE_LINK} Models: listImageModels; prices: listImageModelEndpoints.`,
  createImages: `Costs credits. Waits for the image, up to 2 minutes; createImagesJobs is safer for slow models. ${FILE_LINK}`,
  createAudioSpeechJobs: `Costs credits. Returns a job at once. Check it with listAudioSpeechJobs and the job's id every 5 to 10 seconds until status is completed or failed. ${FILE_LINK} Without response_format the sound is raw pcm, which most players can't open: ask for mp3 or wav when the model lists it. Models and voices: listSpeechModels.`,
  createAudioSpeech: `Costs credits. Waits for the sound, up to 2 minutes; createAudioSpeechJobs is safer for long texts. ${FILE_LINK} Without response_format the sound is raw pcm, which most players can't open: ask for mp3 or wav when the model lists it.`,
  createAudioTranscriptions: "Costs credits.",
  sendChatCompletionRequest: "Costs credits.",
  createResponses: "Costs credits.",
  createBatches: "Costs credits.",
};

const src = JSON.parse(readFileSync(file, "utf8"));

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const METHODS = ["get", "post", "put", "patch", "delete"];

// Markdown links to OpenRouter's docs are relative: keep the words.
const plain = (s) =>
  s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<\/?[A-Z][A-Za-z]*>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function slim(v, inProperties = false) {
  if (Array.isArray(v)) return v.map((x) => slim(x));
  if (!isObj(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (!inProperties) {
      if (k === "example" || k === "examples" || k.startsWith("x-") || k === "title") continue;
      if (k === "description" && typeof x === "string") {
        out[k] = plain(x);
        continue;
      }
      // Names of providers, countries...: a plain string says as much.
      if (k === "enum" && Array.isArray(x) && x.length > 40) continue;
      if (k === "anyOf" && Array.isArray(x) && x.length === 2 && x.every((y) => y.type === "string" || String(y.$ref).endsWith("/ProviderName")) && x.some((y) => y.$ref)) {
        out.type = "string";
        continue;
      }
    }
    out[k] = slim(x, k === "properties");
  }
  return out;
}

const resolve = (ref) => ref.slice(2).split("/").reduce((n, k) => n?.[k.replace(/~1/g, "/").replace(/~0/g, "~")], src);

// Fills in every $ref and keeps `depth` levels of nested fields; what lies
// deeper keeps its type and what it is for.
function fill(v, depth, seen = []) {
  if (v.$ref) {
    if (seen.includes(v.$ref)) return { description: "The same shape again." };
    const { $ref, ...beside } = v;
    return fill({ ...resolve($ref), ...beside }, depth, [...seen, $ref]);
  }
  const nested = v.properties || v.items || (isObj(v.additionalProperties) && Object.keys(v.additionalProperties).length);
  if (depth < 0 && nested) {
    const { type = v.items ? "array" : "object", description } = v;
    return { type, description: `${description ? `${description} ` : ""}(More fields than shown: OpenRouter's API reference has them.)` };
  }
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (k === "properties") out[k] = Object.fromEntries(Object.entries(x).map(([n, p]) => [n, fill(p, depth - 1, seen)]));
    else if (k === "items" || (k === "additionalProperties" && isObj(x))) out[k] = fill(x, k === "items" ? depth : depth - 1, seen);
    else if (k === "anyOf" || k === "oneOf" || k === "allOf") out[k] = x.map((y) => fill(y, depth, seen));
    else if (k !== "discriminator") out[k] = x;
  }
  if (out.allOf?.every((y) => y.type === "object" || y.properties)) {
    const all = out.allOf;
    delete out.allOf;
    out.type = "object";
    out.properties = Object.assign({}, ...all.map((y) => y.properties ?? {}), out.properties);
    const required = [...new Set([...all.flatMap((y) => y.required ?? []), ...(out.required ?? [])])];
    if (required.length) out.required = required;
  }
  return out;
}

function fit(schema, max) {
  let best;
  for (let depth = 6; depth >= -1; depth--) {
    best = slim(fill(schema, depth));
    if (JSON.stringify(best).length <= max) break;
  }
  return best;
}

const INPUT_CHARS = 2_000; // each input of a tool
const ANSWER_CHARS = 6_000; // a tool's whole answer

function bodyOf(schema) {
  const top = fill(schema, 0);
  const whole = schema.$ref ? resolve(schema.$ref) : schema;
  const fields = { ...(whole.properties ?? {}), ...Object.assign({}, ...(whole.allOf ?? []).map((y) => (y.$ref ? resolve(y.$ref) : y).properties ?? {})) };
  if (!Object.keys(fields).length) return fit(schema, INPUT_CHARS * 4);
  // A call gets one answer, never a stream.
  delete fields.stream;
  delete fields.stream_options;
  return {
    type: "object",
    ...(top.description ? { description: plain(top.description) } : {}),
    properties: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fit(v, INPUT_CHARS)])),
    ...(top.required ? { required: top.required } : {}),
  };
}

const paths = {};
let count = 0;
const skipped = new Set();
for (const [path, item] of Object.entries(src.paths)) {
  for (const m of METHODS) {
    const op = item[m];
    if (!op) continue;
    if (SKIP.includes(op.operationId) || op["x-speakeasy-ignore"]) {
      skipped.add(op.operationId);
      continue;
    }
    const o = { operationId: op.operationId, summary: op.summary, tags: op.tags };
    const description = [MORE[op.operationId], op.description && op.description !== op.summary ? plain(op.description) : null].filter(Boolean).join("\n\n");
    if (description) o.description = description;
    const params = [...(item.parameters ?? []), ...(op.parameters ?? [])].map((p) => (p.$ref ? resolve(p.$ref) : p)).filter((p) => p.in !== "header" && !/_rss/.test(p.name));
    if (params.length) o.parameters = params.map((p) => ({ ...slim(p), schema: fit(p.schema, INPUT_CHARS) }));
    if (op.requestBody) {
      const body = op.requestBody.$ref ? resolve(op.requestBody.$ref) : op.requestBody;
      const json = body.content["application/json"];
      if (!json) throw new Error(`${op.operationId} takes no JSON body; add it to SKIP`);
      o.requestBody = { required: body.required ?? true, content: { "application/json": { schema: bodyOf(json.schema) } } };
    }
    o.responses = {};
    for (const [status, r] of Object.entries(op.responses)) {
      if (status[0] !== "2") continue;
      const res = r.$ref ? resolve(r.$ref) : r;
      const json = res.content?.["application/json"];
      o.responses[status] = { description: plain(res.description ?? "OK"), ...(json ? { content: { "application/json": { schema: fit(json.schema, ANSWER_CHARS) } } } : {}) };
    }
    (paths[path] ??= {})[m] = o;
    count++;
  }
}
for (const name of SKIP) if (!skipped.has(name)) console.warn(`${name} is no longer in OpenRouter's file; drop it from SKIP`);
for (const name of Object.keys(MORE)) if (!JSON.stringify(paths).includes(`"operationId":"${name}"`)) throw new Error(`${name} is gone from OpenRouter's file; its tool was renamed or removed`);

const head = {
  openapi: src.openapi,
  info: { title: "OpenRouter API", version: day, description: "OpenRouter's own OpenAPI file, slimmed by Zeqqat (scripts/openrouter-catalog.mjs)." },
  servers: [{ url: "https://openrouter.ai/api/v1" }],
  security: [{ apiKey: [] }],
  components: { securitySchemes: { apiKey: { type: "http", scheme: "bearer" } } },
};
// One operation per line, so an update's diff shows what changed.
const lines = Object.entries(paths).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n");
const text = `${JSON.stringify(head).slice(0, -1)}, "paths": {\n${lines}\n}}\n`;
JSON.parse(text);
writeFileSync(join(import.meta.dirname, "../catalog/openrouter/openapi.json"), text);
console.log(`${count} tools, sha256 ${createHash("sha256").update(text).digest("hex")}`);
