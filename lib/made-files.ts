import { createHash, randomBytes } from "crypto";
import { and, asc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { madeFile } from "../db/schema";
import { publicUrl } from "./env";

// Files an app made and handed over inside its answer.
//
// Some apps answer with the file itself: a picture as millions of base64
// characters, a voice as bytes. An agent can't read that, and can't pass it
// on. So the app's rules (`files` in lib/integration-rules.ts) hand each one
// over here, and the agent gets a link the person can open and other apps
// can fetch: /files/<token>.<ext>, served by app/files/[name].
//
// - The link needs no sign-in, so its token is 32 random bytes and only its
//   hash is stored.
// - A file is kept for KEEP_MS, then deleted. Zeqqat is not storage.
// - A workspace holds at most KEEP_BYTES. Past it, its oldest go first.

export const KEEP_MS = 24 * 60 * 60 * 1000;
export const KEEP_BYTES = 500 * 1024 * 1024;

export type KeptFile = { url: string; mediaType: string; size: number; expiresAt: string };
export type KeepFile = (base64: string, mediaType?: string) => KeptFile;

const EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "image/svg+xml": "svg",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
  "audio/mpeg": "mp3", "audio/wav": "wav", "audio/ogg": "ogg", "audio/flac": "flac", "audio/aac": "aac", "audio/mp4": "m4a",
};
const OTHER_NAMES: Record<string, string> = { "image/jpg": "image/jpeg", "audio/mp3": "audio/mpeg", "audio/x-wav": "audio/wav", "audio/wave": "audio/wav", "audio/opus": "audio/ogg", "audio/x-m4a": "audio/mp4" };

// What the file is, from its own first bytes. An app's word for it is often
// missing, and a link whose type is wrong doesn't play.
export function typeOf(bytes: Buffer, said = ""): string {
  const ascii = (from: number, to: number) => bytes.toString("latin1", from, to);
  if (ascii(0, 4) === "\x89PNG") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  if (ascii(0, 4) === "RIFF") return ascii(8, 12) === "WEBP" ? "image/webp" : ascii(8, 12) === "WAVE" ? "audio/wav" : "application/octet-stream";
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    return brand === "avif" ? "image/avif" : brand === "qt  " ? "video/quicktime" : brand.startsWith("M4A") ? "audio/mp4" : "video/mp4";
  }
  if (bytes.readUInt32BE(0) === 0x1a45dfa3) return "video/webm";
  if (ascii(0, 4) === "OggS") return "audio/ogg";
  if (ascii(0, 4) === "fLaC") return "audio/flac";
  if (ascii(0, 3) === "ID3") return "audio/mpeg";
  // Sound frames start with eleven set bits; the layer bits tell AAC from MP3.
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return (bytes[1] & 0x06) === 0 ? "audio/aac" : "audio/mpeg";
  if (/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(ascii(0, 300))) return "image/svg+xml";
  const type = said.split(";")[0].trim().toLowerCase();
  const known = OTHER_NAMES[type] ?? type;
  return known in EXT ? known : "application/octet-stream";
}

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

// Collects the files of one answer, synchronously (the rules can't await),
// then stores them together, like HandleMinter in lib/secret-handles.ts.
export class FileKeeper {
  private files: { token: string; mediaType: string; bytes: Buffer; expiresAt: Date }[] = [];

  readonly keep: KeepFile = (base64, said) => {
    const data = /^data:([^;,]*)[^,]*,/.exec(base64.slice(0, 200));
    const bytes = Buffer.from(data ? base64.slice(data[0].length) : base64, "base64");
    if (bytes.length < 4) throw new Error("the app sent an empty file");
    const mediaType = typeOf(bytes, said || data?.[1]);
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + KEEP_MS);
    this.files.push({ token, mediaType, bytes, expiresAt });
    return { url: `${publicUrl().replace(/\/+$/, "")}/files/${token}.${EXT[mediaType] ?? "bin"}`, mediaType, size: bytes.length, expiresAt: expiresAt.toISOString() };
  };

  async save(owner: { workspaceId: string; instanceId: string }): Promise<void> {
    if (!this.files.length) return;
    await deleteExpired();
    await makeRoom(owner.workspaceId, this.files.reduce((n, f) => n + f.bytes.length, 0));
    for (const f of this.files) {
      await db.insert(madeFile).values({ ...owner, tokenHash: hashOf(f.token), mediaType: f.mediaType, size: f.bytes.length, bytes: f.bytes, expiresAt: f.expiresAt });
    }
  }
}

async function deleteExpired() {
  await db.delete(madeFile).where(lt(madeFile.expiresAt, new Date()));
}

async function makeRoom(workspaceId: string, needed: number) {
  const held = await db.select({ id: madeFile.tokenHash, size: madeFile.size }).from(madeFile).where(eq(madeFile.workspaceId, workspaceId)).orderBy(asc(madeFile.createdAt));
  let total = held.reduce((n, f) => n + f.size, needed);
  const drop: string[] = [];
  for (const f of held) {
    if (total <= KEEP_BYTES) break;
    drop.push(f.id);
    total -= f.size;
  }
  if (drop.length) await db.delete(madeFile).where(inArray(madeFile.tokenHash, drop));
}

export function startMadeFileCleanup() {
  const clean = () => void deleteExpired().catch((err) => console.error("[zeqqat] deleting old files failed:", err));
  clean();
  setInterval(clean, 60 * 60 * 1000).unref();
}

// ---------- serving ----------

export type FilePart = { mediaType: string; size: number; from: number; to: number; bytes: Buffer };

// `range` is a request's Range header: video players ask for a file in
// parts, and some play nothing if they can't. Null: no such file, or it is
// gone. "outside": the part asked for isn't in it.
export async function readMadeFile(name: string, range: string | null): Promise<FilePart | "outside" | null> {
  const token = /^([A-Za-z0-9_-]{43})\.[a-z0-9]{1,5}$/.exec(name)?.[1];
  if (!token) return null;
  const live = and(eq(madeFile.tokenHash, hashOf(token)), gt(madeFile.expiresAt, new Date()));
  const [file] = await db.select({ mediaType: madeFile.mediaType, size: madeFile.size }).from(madeFile).where(live);
  if (!file) return null;
  const part = partOf(range, file.size);
  if (!part) return "outside";
  const [row] = await db
    .select({ bytes: sql<Buffer>`substring(${madeFile.bytes} from ${part.from + 1}::int for ${part.to - part.from + 1}::int)` })
    .from(madeFile)
    .where(live);
  return row ? { ...file, ...part, bytes: row.bytes } : null;
}

export function partOf(range: string | null, size: number): { from: number; to: number } | null {
  const whole = { from: 0, to: size - 1 };
  // Several parts at once, or another unit: the whole file is a valid answer.
  const m = /^bytes=(\d*)-(\d*)$/.exec(range?.trim() ?? "");
  if (!m || (!m[1] && !m[2])) return whole;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return from < size && from <= to ? { from, to } : null;
}
