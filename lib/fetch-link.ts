import { lookup } from "node:dns/promises";
import https from "node:https";
import type { IncomingMessage } from "node:http";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { isPrivateAddress } from "./spec-import";

// Opens a file someone gave a link to, so Zeqqat can pass it on to an app
// that only takes files (a video for YouTube). The link comes from an AI, not
// from the owner's settings, so it is trusted less than an instance's address,
// self-hosted or not:
//
// - https on its usual port only, and no name or password in the link;
// - never a private, local or cloud-internal address. Every address of the
//   name is checked and the connection goes to the one that was checked, so
//   the name can't point somewhere else a moment later;
// - every redirect goes through the same checks;
// - nothing of the person's is sent along, no key and no cookie;
// - at most `maxBytes`, counted as they arrive, whatever the server claims.
//
// The file is read in pieces and never kept.

export class LinkError extends Error {}

const MAX_REDIRECTS = 5;
// No answer, or a file that stops coming.
const SILENCE_MS = 30_000;

// Inside isPrivateAddress's public ranges, but not the open internet.
const inside = new BlockList();
for (const [net, bits] of [
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  // Azure's own service address, the same on every Azure server.
  ["168.63.129.16", 32],
] as const) inside.addSubnet(net, bits, "ipv4");
// Addresses that carry another one inside (6to4, Teredo), and documentation.
for (const [net, bits] of [["2002::", 16], ["2001::", 32], ["2001:db8::", 32]] as const) inside.addSubnet(net, bits, "ipv6");
const openV6 = new BlockList();
openV6.addSubnet("2000::", 3, "ipv6");

export function isOpenAddress(ip: string): boolean {
  const v = isIP(ip);
  if (!v || isPrivateAddress(ip)) return false;
  if (v === 4) return !inside.check(ip, "ipv4");
  return openV6.check(ip, "ipv6") && !inside.check(ip, "ipv6");
}

export function checkLink(raw: string, from?: URL): URL {
  let url: URL;
  try {
    url = new URL(raw.trim(), from);
  } catch {
    throw new LinkError("That isn't a valid link.");
  }
  if (url.protocol !== "https:") throw new LinkError("The link must start with https://.");
  if (url.username || url.password) throw new LinkError("The link can't have a name and password in it.");
  if (url.port) throw new LinkError("The link can't have a port in it.");
  return url;
}

async function openAddress(url: URL): Promise<string> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new LinkError(`Couldn't find ${url.hostname}. Check the link.`);
  if (!addrs.every((a) => isOpenAddress(a.address))) throw new LinkError("That link points at a private network address, which Zeqqat doesn't open.");
  return addrs[0].address;
}

function request(url: URL, ip: string, signal: AbortSignal): Promise<IncomingMessage> {
  const pinned = ((_host: string, opts: { all?: boolean }, cb: (...a: unknown[]) => void) =>
    opts?.all ? cb(null, [{ address: ip, family: isIP(ip) }]) : cb(null, ip, isIP(ip))) as unknown as LookupFunction;
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: "GET", lookup: pinned, agent: false, signal, timeout: SILENCE_MS, headers: { "user-agent": "Zeqqat", accept: "*/*", "accept-encoding": "identity" } }, resolve);
    req.on("timeout", () => req.destroy(new Error("no answer")));
    req.on("error", reject);
    req.end();
  });
}

export type OpenedLink = {
  // As the server says it, or null when it doesn't.
  size: number | null;
  body: AsyncIterable<Buffer>;
  close: () => void;
};

const megabytes = (n: number) => (n >= 1024 ** 3 ? `${Math.round(n / 1024 ** 3)} GB` : `${Math.round(n / 1024 ** 2)} MB`);

export async function openLink(raw: string, p: { maxBytes: number; signal: AbortSignal }): Promise<OpenedLink> {
  let url = checkLink(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const ip = await openAddress(url);
    const res = await request(url, ip, p.signal).catch(() => {
      throw new LinkError(`Couldn't reach ${url.hostname}.`);
    });
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      url = checkLink(res.headers.location, url);
      continue;
    }
    if (status !== 200) {
      res.destroy();
      const why = status === 401 || status === 403 ? " It needs a sign-in, or it ran out." : "";
      throw new LinkError(`${url.hostname} answered ${status} for that link.${why}`);
    }
    const tooBig = new LinkError(`That file is larger than ${megabytes(p.maxBytes)}, the most Zeqqat passes on.`);
    const said = Number(res.headers["content-length"]);
    const size = res.headers["content-length"] !== undefined && Number.isSafeInteger(said) ? said : null;
    if (size !== null && size > p.maxBytes) {
      res.destroy();
      throw tooBig;
    }
    const host = url.hostname;
    async function* body() {
      let got = 0;
      try {
        for await (const piece of res as AsyncIterable<Buffer>) {
          got += piece.length;
          if (got > p.maxBytes) throw tooBig;
          yield piece;
        }
      } catch (err) {
        throw err instanceof LinkError ? err : new LinkError(`${host} stopped sending the file partway.`);
      } finally {
        res.destroy();
      }
      if (size !== null && got !== size) throw new LinkError(`${host} stopped sending the file partway.`);
    }
    return { size, body: body(), close: () => res.destroy() };
  }
  throw new LinkError("That link redirects too many times.");
}

// The file in parts of exactly `partSize`, the last one shorter, so whoever
// sends them on knows which is the last. At most two parts are held at once.
export async function* inParts(body: AsyncIterable<Buffer>, partSize: number): AsyncGenerator<{ bytes: Buffer; last: boolean }> {
  let held: Buffer[] = [];
  let size = 0;
  for await (const piece of body) {
    held.push(piece);
    size += piece.length;
    while (size > partSize) {
      const all = Buffer.concat(held);
      yield { bytes: all.subarray(0, partSize), last: false };
      held = [all.subarray(partSize)];
      size -= partSize;
    }
  }
  yield { bytes: Buffer.concat(held), last: true };
}

// A whole small file (a picture).
export async function readLink(raw: string, p: { maxBytes: number; signal: AbortSignal }): Promise<Buffer> {
  const link = await openLink(raw, p);
  const pieces: Buffer[] = [];
  for await (const piece of link.body) pieces.push(piece);
  return Buffer.concat(pieces);
}
