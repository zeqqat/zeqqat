import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { checkLink, inParts, isOpenAddress, LinkError, openLink, readLink } from "../../lib/fetch-link";

describe("which addresses a link may point at", () => {
  it("refuses private, local and cloud-internal ones", () => {
    for (const ip of [
      "127.0.0.1", "10.0.0.5", "172.16.1.1", "192.168.1.1", "169.254.169.254", "168.63.129.16", "100.64.0.1", "0.0.0.0", "198.18.0.1", "224.0.0.1",
      "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:0:1::", "ff02::1", "nonsense",
    ]) expect(isOpenAddress(ip), ip).toBe(false);
  });
  it("opens the rest", () => {
    for (const ip of ["93.184.216.34", "104.16.0.1", "2606:4700::1111"]) expect(isOpenAddress(ip), ip).toBe(true);
  });
  it("takes https on its usual port, with nothing secret in it", () => {
    expect(checkLink(" https://media.example.com/a.mp4 ").href).toBe("https://media.example.com/a.mp4");
    for (const bad of ["http://example.com/a.mp4", "file:///etc/passwd", "https://u:p@example.com/a", "https://example.com:8443/a", "nope"]) {
      expect(() => checkLink(bad), bad).toThrow(LinkError);
    }
  });
});

describe("a file in parts", () => {
  async function* pieces(...sizes: number[]) {
    for (const n of sizes) yield Buffer.alloc(n, 1);
  }
  const sizes = async (...n: number[]) => {
    const out: string[] = [];
    for await (const p of inParts(pieces(...n), 10)) out.push(`${p.bytes.length}${p.last ? "!" : ""}`);
    return out.join(" ");
  };
  it("says which part is the last, also when the file ends on a part's edge", async () => {
    expect(await sizes(4, 4)).toBe("8!");
    expect(await sizes(25)).toBe("10 10 5!");
    expect(await sizes(7, 7, 6)).toBe("10 10!");
    expect(await sizes()).toBe("0!");
  });
});

// The connection itself: an http server here stands in for the one the link
// names, and shows which address Zeqqat connected to.
describe("opening a link", () => {
  let server: http.Server;
  const seen: { host: string; ip: string; headers: http.IncomingHttpHeaders }[] = [];
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const to = (location: string) => res.writeHead(302, { location }).end();
      if (req.url === "/file") return res.writeHead(200, { "content-length": "5" }).end("12345");
      if (req.url === "/hop") return to("/file");
      if (req.url === "/inside") return to("https://169.254.169.254/latest/meta-data");
      if (req.url === "/plain") return to("http://93.184.216.34/file");
      if (req.url === "/loop") return to("/loop");
      if (req.url === "/lies") return void res.writeHead(200).end(Buffer.alloc(5000));
      if (req.url === "/big") return res.writeHead(200, { "content-length": "5000" }).end(Buffer.alloc(5000));
      if (req.url === "/cut") {
        res.writeHead(200, { "content-length": "100" });
        return void res.write("part", () => setTimeout(() => res.destroy(), 20));
      }
      res.writeHead(403).end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    vi.spyOn(https, "request").mockImplementation(((url: URL, opts: http.RequestOptions, cb: (r: http.IncomingMessage) => void) => {
      (opts.lookup as unknown as (h: string, o: object, cb: (e: null, a: string) => void) => void)(url.hostname, {}, (_e, ip) => seen.push({ host: url.hostname, ip, headers: opts.headers as http.IncomingHttpHeaders }));
      return http.request({ host: "127.0.0.1", port: (server.address() as AddressInfo).port, path: url.pathname, signal: opts.signal }, cb);
    }) as never);
  });
  afterEach(() => void (seen.length = 0));
  afterAll(() => {
    vi.restoreAllMocks();
    server.close();
  });

  const read = (path: string, maxBytes = 1000) => readLink(`https://93.184.216.34${path}`, { maxBytes, signal: AbortSignal.timeout(5000) });

  it("reads the file, through a redirect, from the address it checked and with no key", async () => {
    expect((await read("/hop")).toString()).toBe("12345");
    expect(seen.map((s) => s.ip)).toEqual(["93.184.216.34", "93.184.216.34"]);
    for (const s of seen) expect(Object.keys(s.headers).sort()).toEqual(["accept", "accept-encoding", "user-agent"]);
    expect((await openLink("https://93.184.216.34/file", { maxBytes: 10, signal: AbortSignal.timeout(5000) })).size).toBe(5);
  });
  it("checks every redirect", async () => {
    await expect(read("/inside")).rejects.toThrow(/private network/);
    await expect(read("/plain")).rejects.toThrow(/https/);
    await expect(read("/loop")).rejects.toThrow(/too many times/);
    expect(seen.every((s) => s.host === "93.184.216.34")).toBe(true);
  });
  it("stops at the size it may pass on, whatever the server says", async () => {
    await expect(read("/big")).rejects.toThrow(/larger than/);
    await expect(read("/lies")).rejects.toThrow(/larger than/);
  });
  it("never takes half a file for a whole one", async () => {
    await expect(read("/cut")).rejects.toThrow(/partway/);
  });
  it("says a link needs a sign-in", async () => {
    await expect(read("/no")).rejects.toThrow(/answered 403.*sign-in/);
  });
});
