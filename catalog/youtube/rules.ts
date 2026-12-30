// Zeqqat's custom logic for YouTube (@zeqqat/youtube). The engine that runs
// it is lib/integration-rules.ts.
//
// - prepare: fills in Google's `part`, so an agent needn't know it, and
//   refuses an upload that doesn't say who can see it (YouTube makes it
//   public then).
// - run: the four tools that aren't one request to Google. An upload starts
//   at a link Zeqqat opens (lib/fetch-link.ts) or at a file the AI has
//   (upload.ts), a thumbnail at a link; an update
//   reads the video first, because Google wipes whatever an update leaves out.
// - explain, explainError: what happens next, in plain words.

import { LinkError, readLink } from "../../lib/fetch-link";
import type { IntegrationRules, Ran, RunCall } from "../../lib/integration-rules";
import { NotSent } from "../../lib/not-sent";
import { googleRules } from "../google_analytics/rules";
import { askYoutube, findUpload, uploadFromAi, uploadFromLink, waitFor, type GoogleSays, type Upload } from "./upload";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const pick = (from: Json, keys: readonly string[]): Json => Object.fromEntries(keys.filter((k) => from[k] !== undefined && from[k] !== null).map((k) => [k, from[k]]));

const PARTS: Record<string, string> = {
  "channels.list": "snippet,contentDetails,statistics",
  "playlistItems.list": "snippet,contentDetails,status",
  "videos.list": "snippet,contentDetails,status,statistics,processingDetails",
  "videoCategories.list": "snippet",
};

// What the tools take, by the part of Google's video it belongs to.
const SNIPPET = ["title", "description", "tags", "categoryId", "defaultLanguage"] as const;
const STATUS = ["privacyStatus", "publishAt", "selfDeclaredMadeForKids", "containsSyntheticMedia"] as const;
// Sent back as they were on an update, or Google resets them.
const KEEP_SNIPPET = [...SNIPPET, "defaultAudioLanguage"];
const KEEP_STATUS = [...STATUS, "license", "embeddable", "publicStatsViewable"];

const PRIVACY = ["private", "unlisted", "public"];

export function videoFrom(inputs: Json): { snippet?: Json; status?: Json } {
  const snippet = pick(inputs, SNIPPET);
  const status = pick(inputs, STATUS);
  return { ...(Object.keys(snippet).length ? { snippet } : {}), ...(Object.keys(status).length ? { status } : {}) };
}

// The video as Google should get it: what it has now with the changes on top.
export function changed(now: Json, change: { snippet?: Json; status?: Json }, at = Date.now()): Json {
  const out: Json = { id: now.id };
  if (change.snippet) out.snippet = { ...pick(obj(now.snippet), KEEP_SNIPPET), ...change.snippet };
  if (change.status) {
    const status: Json = { ...pick(obj(now.status), KEEP_STATUS), ...change.status };
    // A planned time only goes with a private video, and only ahead of now.
    if (change.status.publishAt === undefined && (status.privacyStatus !== "private" || !(Date.parse(String(status.publishAt)) > at))) delete status.publishAt;
    out.status = status;
  }
  return out;
}

const link = (id: unknown) => `https://youtu.be/${String(id)}`;
const shown = (video: Json) => ({
  videoId: video.id,
  url: link(video.id),
  ...pick(obj(video.snippet), ["title", "channelTitle"]),
  ...pick(obj(video.status), ["privacyStatus", "publishAt", "uploadStatus"]),
});

async function google(call: RunCall, method: string, path: string, query: Record<string, string>, body?: { type: string; bytes: BodyInit }): Promise<GoogleSays> {
  const url = new URL(path, call.baseUrl);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${call.secret}`, accept: "application/json", "user-agent": "Zeqqat", ...(body ? { "content-type": body.type } : {}) },
    body: body?.bytes,
    redirect: "error",
    signal: call.signal,
  });
  const text = await res.text();
  try {
    return { status: res.status, data: JSON.parse(text) };
  } catch {
    return { status: res.status, data: text.slice(0, 500) };
  }
}

const done = (u: Upload, r: GoogleSays): Ran => ({ status: 200, data: { state: "done", uploadId: u.uploadId, ...shown(obj(r.data)) } });

async function progress(u: Upload, call: RunCall): Promise<Ran> {
  if ("uploadTo" in u) {
    const r = await askYoutube(u, call.secret, call.signal);
    if (!r) return { status: 410, data: { error: { message: "the upload address ran out" } } };
    if ("status" in r) return r.status < 400 ? done(u, r) : r;
    if (r.bytes) return { status: 200, data: { state: "uploading", uploadId: u.uploadId, sentBytes: r.bytes, uploadTo: u.uploadTo } };
    return { status: 200, data: { state: "waiting_for_file", uploadId: u.uploadId, uploadTo: u.uploadTo, command: `curl --fail-with-body -X PUT -H "Content-Type: video/*" --upload-file "PATH_TO_THE_VIDEO" "${u.uploadTo}"` } };
  }
  const r = await waitFor(u);
  if (!r) return { status: 200, data: { state: "uploading", uploadId: u.uploadId, ...(u.size ? { percent: Math.min(99, Math.floor((u.sent / u.size) * 100)) } : { sentBytes: u.sent }) } };
  if (r.status >= 400) return r;
  return done(u, r);
}

async function run(tool: string, inputs: Json, call: RunCall): Promise<Ran> {
  if (tool === "videos.insert") {
    const p = { instanceId: call.instanceId, token: call.secret, baseUrl: call.baseUrl, notifySubscribers: inputs.notifySubscribers, video: videoFrom(inputs) };
    const videoUrl = typeof inputs.videoUrl === "string" ? inputs.videoUrl.trim() : "";
    const u = videoUrl ? uploadFromLink({ ...p, videoUrl }) : await uploadFromAi(p);
    return "status" in u ? u : progress(u, call);
  }
  if (tool === "uploads.get") {
    const u = findUpload(call.instanceId, String(inputs.uploadId));
    return u ? progress(u, call) : { status: 404, data: { error: { message: "unknown upload" } } };
  }
  if (tool === "videos.update") {
    const change = videoFrom(inputs);
    const parts = Object.keys(change).join(",");
    const now = await google(call, "GET", "/youtube/v3/videos", { part: parts, id: String(inputs.id) }).catch(() => {
      throw new NotSent("Couldn't read the video from YouTube first, so nothing was changed. Try again in a minute.");
    });
    if (now.status >= 500) throw new NotSent(`YouTube couldn't show the video just now (HTTP ${now.status}), so nothing was changed. Try again in a minute.`);
    if (now.status >= 400) return now;
    const items = obj(now.data).items;
    const video = Array.isArray(items) ? obj(items[0]) : {};
    if (!video.id) return { status: 404, data: { error: { message: "video not found" } } };
    const r = await google(call, "PUT", "/youtube/v3/videos", { part: parts }, { type: "application/json", bytes: JSON.stringify(changed(video, change)) });
    return r.status < 400 ? { status: r.status, data: shown(obj(r.data)) } : r;
  }
  // thumbnails.set
  const picture = await readLink(String(inputs.imageUrl), { maxBytes: 50 * 1024 ** 2, signal: call.signal }).catch((err) => {
    throw new NotSent(`${err instanceof LinkError ? err.message : "Couldn't open that link."} The thumbnail wasn't changed.`);
  });
  const type = picture.toString("latin1", 0, 4) === "\x89PNG" ? "image/png" : picture[0] === 0xff && picture[1] === 0xd8 ? "image/jpeg" : null;
  if (!type) throw new NotSent("That link doesn't open a JPEG or PNG picture. The thumbnail wasn't changed.");
  return google(call, "POST", "/upload/youtube/v3/thumbnails/set", { uploadType: "media", videoId: String(inputs.videoId) }, { type, bytes: new Uint8Array(picture) });
}

const RUNS = new Set(["videos.insert", "uploads.get", "videos.update", "thumbnails.set"]);
const byGoogle = googleRules("YouTube", "access to your YouTube videos");

export const youtubeRules: IntegrationRules = {
  prepare(tool, inputs) {
    if (PARTS[tool]) {
      const mine = tool === "channels.list" && !inputs.id && !inputs.forHandle ? { mine: true } : {};
      return { inputs: { part: PARTS[tool], ...inputs, ...mine } };
    }
    if (tool === "videos.insert" || tool === "videos.update") {
      const p = inputs.privacyStatus;
      if (tool === "videos.insert" && p === undefined) return { refuse: "say who can see the video: privacyStatus private, unlisted or public. Ask the person if they haven't said." };
      if (p !== undefined && !PRIVACY.includes(String(p))) return { refuse: "privacyStatus must be private, unlisted or public." };
      if (inputs.publishAt !== undefined && p !== "private") return { refuse: "publishAt only goes with privacyStatus private: YouTube makes the video public at that time by itself." };
      if (tool === "videos.update" && !Object.keys(videoFrom(inputs)).length) return { refuse: "nothing to change. Send the title, description, tags, privacyStatus or another field to change." };
    }
    return { inputs };
  },

  run: (tool) => (RUNS.has(tool) ? run : undefined),

  // Reading the file from its link, or reading the video before a change,
  // comes on top of the request itself.
  timeoutMs: (tool) => (RUNS.has(tool) ? 120_000 : undefined),

  // A page of a list, an upload and a playlist have ids that look like keys.
  open: (_tool, field) => ["nextPageToken", "prevPageToken", "uploadId", "uploadTo", "command", "uploads", "id", "videoId", "playlistId", "channelId", "etag"].includes(field),

  explain(tool, data) {
    const d = obj(data);
    if (d.state === "waiting_for_file") {
      return [
        "Now send the file: run the command with the video's path, from where the file is. It goes straight to YouTube, with no sign-in, and answers with the video. " +
          "The address takes this one video, as described, and works once. " +
          "If you can't run commands there, or the address can't be reached, tell the user and ask for an https link to the file instead (videoUrl).",
      ];
    }
    if (d.state === "uploading" && d.uploadTo) {
      return [`YouTube has ${Number(d.sentBytes)} bytes so far. If the sending broke off, send the rest: tail -c +${Number(d.sentBytes) + 1} the file into the same address with the header Content-Range: bytes ${Number(d.sentBytes)}-<size minus 1>/<size>.`];
    }
    if (d.state === "uploading") return ["Still uploading. It goes on by itself: run uploads.get with this uploadId until state is done. Don't upload it again."];
    if (d.state === "done") {
      return ["Uploaded. YouTube still works on it for a few minutes before every quality plays; videos.list says processingDetails.processingStatus succeeded when it is ready."];
    }
    return [];
  },

  explainError(tool, status, body) {
    const said = JSON.stringify(body ?? "");
    if (tool === "uploads.get" && status === 404) {
      return "Zeqqat doesn't know this upload: it is over a day old, or Zeqqat restarted while it was going. Look at the channel's newest videos (channels.list, then playlistItems.list) before uploading it again.";
    }
    if (tool === "uploads.get" && status === 410) return "The address for this upload ran out before the whole file was there, so no video was made. Run videos.insert again for a new one.";
    if (tool === "videos.update" && status === 404) return "No video with this id that the signed-in channel can see. Nothing was changed.";
    if (/uploadLimitExceeded/.test(said)) return "YouTube's own limit: this channel uploaded as many videos as it may for now. Try again in 24 hours.";
    if (/quotaExceeded|rateLimitExceeded|dailyLimitExceeded/.test(said)) {
      return "Google's daily limit for this Zeqqat was reached. Everyone who connects YouTube here shares it: 100 uploads a day, and a separate one for everything else. It starts again at midnight Pacific time.";
    }
    if (/youtubeSignupRequired/.test(said)) return "The signed-in Google account has no YouTube channel. Tell the user to make one, or to sign in again with the account that has it.";
    if (tool === "thumbnails.set" && status === 403) return "YouTube refused the thumbnail. The channel's phone number has to be verified first, at youtube.com/verify, and the video has to be the channel's own.";
    if (status === 403 && !/SERVICE_DISABLED|has not been used in project|SCOPE_INSUFFICIENT|insufficient.*scope/i.test(said)) {
      return "YouTube refused. The video may belong to another channel than the one signed in.";
    }
    return byGoogle.explainError?.(tool, status, body);
  },
};
