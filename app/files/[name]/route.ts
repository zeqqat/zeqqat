import { readMadeFile } from "../../../lib/made-files";

// A picture, voice or video an app made, kept for a day (lib/made-files.ts).
// Open to anyone with the link, like the links apps give themselves. It is
// someone else's content on Zeqqat's own address, so nothing in it may run.
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const range = request.headers.get("range");
  const file = await readMadeFile((await params).name, range);
  if (!file) return new Response("This file is gone. Zeqqat keeps files for a day.\n", { status: 404, headers: { "cache-control": "no-store" } });
  if (file === "outside") return new Response(null, { status: 416 });
  const plays = /^(image\/(?!svg)|video\/|audio\/)/.test(file.mediaType);
  return new Response(new Uint8Array(file.bytes), {
    status: range && file.bytes.length < file.size ? 206 : 200,
    headers: {
      "content-type": file.mediaType,
      "content-length": String(file.bytes.length),
      "accept-ranges": "bytes",
      ...(range && file.bytes.length < file.size ? { "content-range": `bytes ${file.from}-${file.to}/${file.size}` } : {}),
      "content-disposition": plays ? "inline" : "attachment",
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
      "cache-control": "private, max-age=3600",
    },
  });
}
