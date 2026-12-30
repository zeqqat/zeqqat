import { createHash, randomBytes } from "node:crypto";
import { inParts, LinkError, openLink, type OpenedLink } from "../../lib/fetch-link";
import { NotSent } from "../../lib/not-sent";

// Uploads a video to YouTube (videos.insert) in Google's resumable way: a
// session is opened with what the video says about itself, then the file goes
// in. YouTube makes the video when the last byte is there, so an upload that
// stops before that leaves nothing behind. The file comes one of two ways:
//
// - From a link. Zeqqat reads it and passes it on in parts as it arrives. It
//   holds two parts at a time and never the file.
// - From the AI, when the person gave it the file. The AI gets the session's
//   own address and sends the file there itself. That address takes this one
//   video, with the words and the privacy it was opened with, and nothing
//   else, so the AI never holds the person's sign-in. No byte passes Zeqqat.
//
// An upload from a link can take longer than an AI waits for an answer. So it goes on by
// itself: the call answers after WAIT_MS with an uploadId, and uploads.get
// tells the rest. The same inputs sent again join the upload there is, so an
// AI that lost the answer never puts a video up twice.
//
// Uploads are remembered in memory, for a day. After a restart they are gone,
// and so is any upload that was still under way.

export const MAX_VIDEO_BYTES = 2 * 1024 ** 3;
const PART = 8 * 1024 ** 2; // Google wants a multiple of 256 KB
const KEEP_MS = 24 * 60 * 60 * 1000;
const LIMIT_MS = 55 * 60 * 1000; // the sign-in's token lasts an hour
const PART_MS = 5 * 60 * 1000;
const RETRIES = 5;

export type GoogleSays = { status: number; data: unknown };
type Base = { uploadId: string; instanceId: string; key: string; at: number };
export type LinkUpload = Base & { sent: number; size: number | null; end: Promise<GoogleSays> };
export type HandedUpload = Base & { uploadTo: string; done?: GoogleSays };
export type Upload = LinkUpload | HandedUpload;

// Next loads a module more than once (pages, the workflow poller).
const store = globalThis as { __zeqqatYoutubeUploads?: Map<string, Upload> };
const uploads = (store.__zeqqatYoutubeUploads ??= new Map());

export const timing = { waitMs: 45_000, retryMs: 1_000 };

export function findUpload(instanceId: string, uploadId: string): Upload | undefined {
  const u = uploads.get(uploadId);
  return u?.instanceId === instanceId ? u : undefined;
}

// Null while it is still going after the wait.
export async function waitFor(u: LinkUpload): Promise<GoogleSays | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), timing.waitMs)));
  return Promise.race([u.end, late]).finally(() => clearTimeout(timer));
}

export type NewUpload = { instanceId: string; token: string; baseUrl: string; notifySubscribers: unknown; video: Record<string, unknown> };

// The upload these same inputs already started, if any.
function already(p: NewUpload, videoUrl: string | null): { base: Base; found?: Upload } {
  for (const [id, u] of uploads) if (Date.now() - u.at > KEEP_MS) uploads.delete(id);
  const key = createHash("sha256").update(JSON.stringify([p.instanceId, videoUrl, p.notifySubscribers, p.video])).digest("hex");
  const found = [...uploads.values()].find((u) => u.key === key);
  return { base: { uploadId: `up_${randomBytes(9).toString("hex")}`, instanceId: p.instanceId, key, at: Date.now() }, found };
}

export function uploadFromLink(p: NewUpload & { videoUrl: string }): LinkUpload {
  const { base, found } = already(p, p.videoUrl);
  if (found) return found as LinkUpload;
  const u: LinkUpload = { ...base, sent: 0, size: null, end: null as never };
  u.end = send(u, p).then(
    (r) => {
      // YouTube said no, so there is no video: the same inputs may try again.
      if (r.status >= 400) u.key = "";
      return r;
    },
    (err) => {
      if (err instanceof NotSent) u.key = "";
      throw err;
    },
  );
  // Someone may never ask how it ended.
  u.end.catch(() => {});
  uploads.set(u.uploadId, u);
  return u;
}

// Opens the session and leaves the file to the AI. YouTube's own no (a bad
// title, no uploads left) comes back as it is.
export async function uploadFromAi(p: NewUpload): Promise<HandedUpload | GoogleSays> {
  const { base, found } = already(p, null);
  if (found) return found as HandedUpload;
  const opened = await openSession(p, null, AbortSignal.timeout(LIMIT_MS));
  if (typeof opened !== "string") return opened;
  const u: HandedUpload = { ...base, uploadTo: opened };
  uploads.set(u.uploadId, u);
  return u;
}

// Asks YouTube how far the AI's file has come. Null: the address ran out.
export async function askYoutube(u: HandedUpload, token: string, signal: AbortSignal): Promise<GoogleSays | { bytes: number } | null> {
  if (u.done) return u.done;
  const res = await fetch(u.uploadTo, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "user-agent": "Zeqqat", "content-range": "bytes */*" },
    body: new Uint8Array(0),
    redirect: "manual",
    signal,
  });
  if (res.status === 308) {
    await res.body?.cancel().catch(() => {});
    return { bytes: received(res) };
  }
  if (res.status === 404 || res.status === 410) {
    u.key = "";
    return null;
  }
  const said = { status: res.status, data: await json(res) };
  if (res.ok) {
    u.done = said;
    // The next video may well have the same words.
    u.key = "";
  }
  return said;
}

// "bytes=0-524287": what YouTube has so far; no header means nothing.
const received = (res: Response) => Number(/-(\d+)$/.exec(res.headers.get("range") ?? "")?.[1] ?? -1) + 1;

const json = async (r: Response): Promise<unknown> => {
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(0, 500);
  }
};

// What a video file starts with. A page that shows a video starts with HTML.
const isPage = (b: Buffer) => /^\s*(<!doctype|<html|<\?xml|<head|\{|\[)/i.test(b.toString("latin1", 0, 200));

// The session's address, or YouTube's no.
async function openSession(p: NewUpload, size: number | null, signal: AbortSignal): Promise<string | GoogleSays> {
  const open = new URL("/upload/youtube/v3/videos", p.baseUrl);
  open.searchParams.set("uploadType", "resumable");
  open.searchParams.set("part", Object.keys(p.video).join(","));
  if (typeof p.notifySubscribers === "boolean") open.searchParams.set("notifySubscribers", String(p.notifySubscribers));
  const session = await fetch(open, {
    method: "POST",
    headers: {
      authorization: `Bearer ${p.token}`,
      "user-agent": "Zeqqat",
      "content-type": "application/json; charset=UTF-8",
      "x-upload-content-type": "video/*",
      ...(size === null ? {} : { "x-upload-content-length": String(size) }),
    },
    body: JSON.stringify(p.video),
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
  }).catch(() => {
    throw new NotSent("Couldn't reach YouTube to start the upload. Nothing was uploaded; try again in a minute.");
  });
  if (session.status >= 500) throw new NotSent(`YouTube couldn't start the upload just now (HTTP ${session.status}). Nothing was uploaded; try again in a minute.`);
  if (!session.ok) return { status: session.status, data: await json(session) };
  await session.body?.cancel().catch(() => {});
  return sessionAddress(session.headers.get("location"));
}

async function send(u: LinkUpload, p: NewUpload & { videoUrl: string }): Promise<GoogleSays> {
  const signal = AbortSignal.timeout(LIMIT_MS);
  let link: OpenedLink | null = null;
  try {
    link = await openLink(p.videoUrl, { maxBytes: MAX_VIDEO_BYTES, signal });
    u.size = link.size;
    const parts = inParts(link.body, PART);
    let part = (await parts.next()).value as { bytes: Buffer; last: boolean };
    if (!part.bytes.length) throw new LinkError("That link opens an empty file.");
    if (isPage(part.bytes)) throw new LinkError("That link opens a page, not the video file itself. Use a link that downloads the file.");

    // Opening the session is YouTube's yes or no to the video's words.
    const to = await openSession(p, link.size, signal);
    if (typeof to !== "string") return to;
    const auth = { authorization: `Bearer ${p.token}`, "user-agent": "Zeqqat" };

    for (let from = 0; ; ) {
      const total = part.last ? from + part.bytes.length : null;
      const done = await sendPart({ to, auth, bytes: part.bytes, from, total, signal });
      from += part.bytes.length;
      u.sent = from;
      if (done) return done;
      part = (await parts.next()).value as { bytes: Buffer; last: boolean };
    }
  } catch (err) {
    if (err instanceof LinkError) throw new NotSent(`${err.message} Nothing was uploaded.`);
    throw err;
  } finally {
    link?.close();
  }
}

// The person's sign-in and video only go to Google.
function sessionAddress(location: string | null): string {
  const url = URL.canParse(location ?? "") ? new URL(location!) : null;
  if (url?.protocol !== "https:" || !/(^|\.)googleapis\.com$/.test(url.hostname) || url.port) {
    throw new NotSent("YouTube gave no address to upload to. Nothing was uploaded; try again in a minute.");
  }
  return url.href;
}

// Sends one part. Null: YouTube has it and waits for the next. Otherwise its
// answer to the whole upload. When an answer is lost, YouTube is asked how
// much it has and gets only the rest, so nothing is sent twice.
async function sendPart(p: { to: string; auth: Record<string, string>; bytes: Buffer; from: number; total: number | null; signal: AbortSignal }): Promise<GoogleSays | null> {
  const end = p.from + p.bytes.length;
  let have = p.from;
  let ask = false;
  for (let tries = 0; tries <= RETRIES; tries++) {
    if (tries) await new Promise((r) => setTimeout(r, timing.retryMs * 2 ** (tries - 1)));
    const rest = ask ? Buffer.alloc(0) : p.bytes.subarray(have - p.from);
    const range = ask ? `bytes */${p.total ?? "*"}` : `bytes ${have}-${end - 1}/${p.total ?? "*"}`;
    const res = await fetch(p.to, {
      method: "PUT",
      headers: { ...p.auth, "content-range": range },
      body: new Uint8Array(rest.buffer as ArrayBuffer, rest.byteOffset, rest.length),
      redirect: "manual",
      signal: AbortSignal.any([p.signal, AbortSignal.timeout(PART_MS)]),
    }).catch(() => null);
    if (p.signal.aborted) break;
    if (!res || res.status >= 500 || res.status === 429) {
      await res?.body?.cancel().catch(() => {});
      ask = true;
      continue;
    }
    if (res.status !== 308) return { status: res.status, data: await json(res) };
    await res.body?.cancel().catch(() => {});
    const got = received(res);
    if (got >= end) return null;
    if (got < p.from) break; // lost a part Zeqqat no longer holds
    have = got;
    ask = false;
  }
  // Before the last part YouTube can't have made a video.
  if (p.total === null) throw new NotSent("The upload to YouTube broke off partway, so no video was made. Try again.");
  throw new Error("YouTube got the whole video but didn't confirm it. Look at the channel's newest videos (channels.list, then playlistItems.list) before uploading it again");
}
