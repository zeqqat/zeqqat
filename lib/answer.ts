// Reads an app's answer. Most are JSON or text. A video, a sound or a zip
// isn't: read as text it is thousands of broken characters that tell an AI
// nothing, so a file is named by its type and size instead.

export type AppAnswer = { text: string; file: null } | { text: ""; file: { type: string; bytes: number | null } };

const MEDIA = /^(audio|video|font)\/|^image\/(?!svg\+xml)|^application\/(pdf|zip|gzip|x-gzip|x-tar)\b/i;
// Says nothing about what is inside: often a text file.
const UNKNOWN = /^application\/octet-stream\b/i;

export async function answerOf(res: Response): Promise<AppAnswer> {
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (MEDIA.test(type)) {
    // Not downloaded: a video can be hundreds of megabytes.
    const length = Number(res.headers.get("content-length"));
    await res.body?.cancel().catch(() => {});
    return { text: "", file: { type, bytes: length > 0 ? length : null } };
  }
  if (!UNKNOWN.test(type)) return { text: await res.text(), file: null };
  const bytes = new Uint8Array(await res.arrayBuffer());
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!text.includes("\0")) return { text, file: null };
  } catch {
    // Not text.
  }
  return { text: "", file: { type, bytes: bytes.length } };
}
