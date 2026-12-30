import { hiddenFromPublic } from "../../lib/public-hidden";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changed, youtubeRules as rules } from "../../catalog/youtube/rules";
import { timing } from "../../catalog/youtube/upload";
import { buildRequest } from "../../lib/executor";
import { convertOpenApi } from "../../lib/importer/openapi";
import { LinkError } from "../../lib/fetch-link";
import { applyRules, explainError } from "../../lib/integration-rules";
import { NotSent } from "../../lib/not-sent";
import { OAUTH_APPS, oauthClient, youtubeFor, youtubeOn } from "../../lib/oauth-apps";
import { scrubSecrets } from "../../lib/scrub";
import { toRevoke } from "../../lib/youtube-data";

// The links people give, by address (lib/fetch-link.ts has its own tests).
const files: Record<string, Buffer | Error> = {};
vi.mock("../../lib/fetch-link", async (real) => {
  const m = await real<typeof import("../../lib/fetch-link")>();
  const get = (url: string) => {
    const f = files[url];
    if (!f || f instanceof Error) throw f ?? new m.LinkError("Couldn't find it.");
    return f;
  };
  return {
    ...m,
    readLink: async (url: string) => get(url),
    openLink: async (url: string) => {
      const f = get(url);
      return { size: f.length, close: () => {}, body: (async function* () { for (let i = 0; i < f.length; i += 1_000_003) yield f.subarray(i, i + 1_000_003); })() };
    },
  };
});

const MB = 1024 ** 2;
const video = (n: number) => Buffer.concat([Buffer.from("\0\0\0\x18ftypmp42", "latin1"), Buffer.alloc(n, 7)]);

// YouTube, as far as this needs it.
type Req = { method: string; url: URL; headers: Headers; body: Buffer };
const yt = {
  sent: [] as Req[],
  got: Buffer.alloc(0),
  made: 0,
  about: {} as Record<string, unknown>,
  stored: null as Record<string, unknown> | null,
  // Runs before the answer; may give one of its own.
  first: null as ((r: Req) => Response | "lost" | void) | null,
};
const json = (status: number, v: unknown) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
const SESSION = "https://youtube.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=AEM5jnGXBXakuGtoyG4yF3c9ukR4bAZPA6NExBBX";
const result = () => ({ id: "dQw4w9WgXcQ", snippet: { ...(yt.about.snippet as object), channelTitle: "Ann" }, status: { ...(yt.about.status as object), uploadStatus: "uploaded" } });

async function google(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  const r: Req = { method: init.method ?? "GET", url: new URL(String(input)), headers: new Headers(init.headers), body: Buffer.from(typeof init.body === "string" ? init.body : ((init.body as Uint8Array) ?? "")) };
  yt.sent.push(r);
  const own = yt.first?.(r);
  if (own && own !== "lost") return own;
  const answer = (() => {
    if (r.url.searchParams.has("upload_id")) {
      const [, from, total] = /^bytes (?:(\d+)-\d+|\*)\/(\d+|\*)$/.exec(r.headers.get("content-range") ?? "") ?? [];
      if (yt.made) return json(200, result());
      if (from !== undefined) {
        if (Number(from) !== yt.got.length) return json(400, { error: { message: "wrong offset" } });
        yt.got = Buffer.concat([yt.got, r.body]);
        if (total !== "*" && yt.got.length === Number(total)) {
          yt.made++;
          return json(201, result());
        }
      }
      return new Response(null, { status: 308, headers: yt.got.length ? { range: `bytes=0-${yt.got.length - 1}` } : {} });
    }
    if (r.url.pathname === "/upload/youtube/v3/videos") {
      yt.about = JSON.parse(r.body.toString());
      return new Response(null, { status: 200, headers: { location: SESSION } });
    }
    if (r.url.pathname === "/upload/youtube/v3/thumbnails/set") return json(200, { items: [{ default: { url: "https://i.ytimg.com/x.jpg" } }] });
    if (r.method === "GET") return json(200, { items: yt.stored ? [yt.stored] : [] });
    yt.stored = JSON.parse(r.body.toString());
    return json(200, yt.stored);
  })();
  if (own === "lost") throw new TypeError("fetch failed");
  return answer;
}

let n = 0;
let call: Parameters<NonNullable<ReturnType<NonNullable<typeof rules.run>>>>[2];
const run = (tool: string, inputs: Record<string, unknown>) => {
  const p = rules.prepare!(tool, inputs);
  if ("refuse" in p) throw new Error(p.refuse);
  return rules.run!(tool)!(tool, p.inputs, call);
};

beforeEach(() => {
  Object.assign(yt, { sent: [], got: Buffer.alloc(0), made: 0, about: {}, stored: null, first: null });
  timing.waitMs = 5000;
  timing.retryMs = 1;
  call = { instanceId: `inst-${n++}`, baseUrl: "https://youtube.googleapis.com", secret: "ya29.token", signal: AbortSignal.timeout(20_000) };
  vi.stubGlobal("fetch", google);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a YouTube upload from a link", () => {
  const up = { videoUrl: "https://media.example.com/v.mp4", title: "Hello", privacyStatus: "private", tags: ["a"] };

  it("sends the whole file in parts and answers with the video", async () => {
    const file = (files[up.videoUrl] = video(20 * MB));
    const r = await run("videos.insert", { ...up, notifySubscribers: false });
    expect(r).toEqual({ status: 200, data: expect.objectContaining({ state: "done", videoId: "dQw4w9WgXcQ", url: "https://youtu.be/dQw4w9WgXcQ", title: "Hello", privacyStatus: "private" }) });
    expect(yt.got.equals(file)).toBe(true);
    expect(yt.about).toEqual({ snippet: { title: "Hello", tags: ["a"] }, status: { privacyStatus: "private" } });
    const [open, ...parts] = yt.sent;
    expect(open.url.searchParams.get("part")).toBe("snippet,status");
    expect(open.url.searchParams.get("notifySubscribers")).toBe("false");
    expect(open.headers.get("x-upload-content-length")).toBe(String(file.length));
    expect(parts.map((p) => p.headers.get("content-range"))).toEqual([`bytes 0-${8 * MB - 1}/*`, `bytes ${8 * MB}-${16 * MB - 1}/*`, `bytes ${16 * MB}-${file.length - 1}/${file.length}`]);
  });

  it("never goes up without saying who can see it", () => {
    expect(rules.prepare!("videos.insert", { videoUrl: "x", title: "y" })).toHaveProperty("refuse");
    expect(rules.prepare!("videos.insert", { ...up, privacyStatus: "Public" })).toHaveProperty("refuse");
    expect(rules.prepare!("videos.insert", { ...up, privacyStatus: "public", publishAt: "2027-01-01T00:00:00Z" })).toHaveProperty("refuse");
  });

  it("goes on after the answer, and the same inputs never upload twice", async () => {
    files[up.videoUrl] = video(9 * MB);
    let go = () => {};
    const held = new Promise<void>((r) => (go = r));
    vi.stubGlobal("fetch", async (u: string, i: RequestInit) => {
      if (String(u).includes("upload_id")) await held;
      return google(u, i);
    });
    timing.waitMs = 20;
    const first = (await run("videos.insert", up)).data as Record<string, unknown>;
    expect(first.state).toBe("uploading");
    expect(await run("videos.insert", up)).toMatchObject({ data: { state: "uploading", uploadId: first.uploadId } });
    timing.waitMs = 5000;
    go();
    expect(await run("uploads.get", { uploadId: first.uploadId })).toMatchObject({ data: { state: "done", videoId: "dQw4w9WgXcQ" } });
    expect(await run("videos.insert", up)).toMatchObject({ data: { state: "done" } });
    expect(yt.made).toBe(1);
    expect(yt.sent.filter((r) => r.method === "POST")).toHaveLength(1);
    // Another person's instance can't see it.
    call = { ...call, instanceId: "someone-else" };
    expect(await run("uploads.get", { uploadId: first.uploadId })).toMatchObject({ status: 404 });
  });

  it("asks YouTube how much it has when an answer is lost, and sends only the rest", async () => {
    const file = (files[up.videoUrl] = video(12 * MB));
    let lost = 0;
    yt.first = (r) => {
      if (r.headers.get("content-range")?.startsWith("bytes 0-") && !lost++) return "lost";
      if (r.headers.get("content-range")?.endsWith(`/${file.length}`) && lost === 1 && r.body.length) {
        lost++;
        return new Response("busy", { status: 503 });
      }
    };
    expect(await run("videos.insert", up)).toMatchObject({ data: { state: "done" } });
    expect(yt.got.equals(file)).toBe(true);
    expect(yt.made).toBe(1);
  });

  it("finds the video when only the last answer was lost", async () => {
    files[up.videoUrl] = video(MB);
    let lost = false;
    yt.first = (r) => {
      if (r.url.searchParams.has("upload_id") && !lost) {
        lost = true;
        return "lost";
      }
    };
    expect(await run("videos.insert", up)).toMatchObject({ data: { state: "done", videoId: "dQw4w9WgXcQ" } });
    expect(yt.made).toBe(1);
  });

  it("sends nothing to YouTube when the link isn't a video file, and may be tried again", async () => {
    files[up.videoUrl] = Buffer.from("<!DOCTYPE html><html>a page</html>");
    await expect(run("videos.insert", up)).rejects.toThrow(/opens a page.*Nothing was uploaded/);
    files[up.videoUrl] = new LinkError("That link points at a private network address, which Zeqqat doesn't open.");
    await expect(run("videos.insert", up)).rejects.toBeInstanceOf(NotSent);
    expect(yt.sent).toEqual([]);
    files[up.videoUrl] = video(10);
    expect(await run("videos.insert", up)).toMatchObject({ data: { state: "done" } });
  });

  it("passes YouTube's own no on", async () => {
    files[up.videoUrl] = video(10);
    yt.first = () => json(400, { error: { message: "The user has exceeded the number of videos they may upload.", errors: [{ reason: "uploadLimitExceeded" }] } });
    const r = await run("videos.insert", up);
    expect(r.status).toBe(400);
    expect(explainError("@zeqqat/youtube", "videos.insert", r.status, r.data)).toMatch(/24 hours/);
  });

  it("gives the file and the sign-in to no one but Google", async () => {
    files[up.videoUrl] = video(10);
    for (const location of ["https://evil.example.com/x", "http://youtube.googleapis.com/x", "https://googleapis.com.evil.example/x"]) {
      yt.first = () => new Response(null, { status: 200, headers: { location } });
      await expect(run("videos.insert", up)).rejects.toThrow(/no address/);
    }
    expect(yt.sent.every((r) => r.url.hostname === "youtube.googleapis.com")).toBe(true);
  });
});

describe("a YouTube upload of a file the AI has", () => {
  const up = { title: "From my phone", privacyStatus: "unlisted" };
  const send = (body: Buffer, range?: string) => google(SESSION, { method: "PUT", headers: range ? { "content-range": range } : {}, body: new Uint8Array(body) });

  it("gives an address for that one video, and then the video", async () => {
    const first = (await run("videos.insert", up)).data as Record<string, string>;
    expect(first).toMatchObject({ state: "waiting_for_file", uploadTo: SESSION });
    expect(first.command).toContain(`--upload-file "PATH_TO_THE_VIDEO" "${SESSION}"`);
    expect(JSON.stringify(first)).not.toContain("ya29");
    // Neither the address nor the id may be hidden from the AI as a secret.
    expect(scrubSecrets(first, 0, undefined, [], (f, v) => rules.open!("videos.insert", f, v))).toEqual(first);
    // Asked twice, still one upload.
    expect(((await run("videos.insert", up)).data as Record<string, string>).uploadId).toBe(first.uploadId);
    expect(yt.sent.filter((r) => r.method === "POST")).toHaveLength(1);

    const file = video(MB);
    await send(file.subarray(0, 1000), `bytes 0-999/${file.length}`);
    expect(await run("uploads.get", { uploadId: first.uploadId })).toMatchObject({ data: { state: "uploading", sentBytes: 1000 } });
    await send(file.subarray(1000), `bytes 1000-${file.length - 1}/${file.length}`);
    expect(await run("uploads.get", { uploadId: first.uploadId })).toMatchObject({ data: { state: "done", videoId: "dQw4w9WgXcQ", privacyStatus: "unlisted" } });
    // The next video may have the same words.
    expect(((await run("videos.insert", up)).data as Record<string, string>).uploadId).not.toBe(first.uploadId);
  });

  it("says when the address ran out", async () => {
    const { uploadId } = (await run("videos.insert", up)).data as Record<string, string>;
    yt.first = () => new Response("Not Found", { status: 404 });
    const r = await run("uploads.get", { uploadId });
    expect(explainError("@zeqqat/youtube", "uploads.get", r.status, r.data)).toMatch(/ran out/);
  });
});

describe("changing a YouTube video", () => {
  const now = {
    id: "v1",
    snippet: { title: "Old", description: "Words", tags: ["x"], categoryId: "28", defaultAudioLanguage: "en", channelTitle: "Ann", publishedAt: "2026-01-01T00:00:00Z" },
    status: { privacyStatus: "private", license: "youtube", embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false, uploadStatus: "processed", madeForKids: false },
  };

  it("keeps everything that wasn't asked to change", async () => {
    yt.stored = structuredClone(now);
    await run("videos.update", { id: "v1", title: "New" });
    const put = yt.sent.find((r) => r.method === "PUT")!;
    expect(put.url.searchParams.get("part")).toBe("snippet");
    expect(JSON.parse(put.body.toString())).toEqual({ id: "v1", snippet: { title: "New", description: "Words", tags: ["x"], categoryId: "28", defaultAudioLanguage: "en" } });
  });

  it("publishes a private video and touches nothing else", async () => {
    yt.stored = structuredClone(now);
    expect(await run("videos.update", { id: "v1", privacyStatus: "public" })).toMatchObject({ status: 200, data: { videoId: "v1", privacyStatus: "public" } });
    expect(JSON.parse(yt.sent.at(-1)!.body.toString())).toEqual({ id: "v1", status: { privacyStatus: "public", license: "youtube", embeddable: true, publicStatsViewable: true, selfDeclaredMadeForKids: false } });
  });

  it("keeps a planned time only while it still counts", () => {
    const planned = { ...now, status: { ...now.status, publishAt: "2027-01-01T00:00:00Z" } };
    const at = Date.parse("2026-12-30T00:00:00Z");
    expect(changed(planned, { status: { containsSyntheticMedia: true } }, at).status).toHaveProperty("publishAt");
    expect(changed(planned, { status: { privacyStatus: "public" } }, at).status).not.toHaveProperty("publishAt");
    expect(changed(planned, { status: { containsSyntheticMedia: true } }, Date.parse("2027-02-01T00:00:00Z")).status).not.toHaveProperty("publishAt");
  });

  it("changes nothing when the video can't be read or found", async () => {
    expect((await run("videos.update", { id: "nope", title: "New" })).status).toBe(404);
    yt.first = () => new Response("", { status: 503 });
    await expect(run("videos.update", { id: "v1", title: "New" })).rejects.toBeInstanceOf(NotSent);
    expect(yt.sent.some((r) => r.method === "PUT")).toBe(false);
    expect(rules.prepare!("videos.update", { id: "v1" })).toHaveProperty("refuse");
  });

  it("sets a thumbnail from a link to a picture, and nothing but a picture", async () => {
    files["https://x.example/t.png"] = Buffer.from("\x89PNG....", "latin1");
    expect((await run("thumbnails.set", { videoId: "v1", imageUrl: "https://x.example/t.png" })).status).toBe(200);
    expect(yt.sent[0].headers.get("content-type")).toBe("image/png");
    files["https://x.example/t.png"] = Buffer.from("<html>");
    await expect(run("thumbnails.set", { videoId: "v1", imageUrl: "https://x.example/t.png" })).rejects.toThrow(/JPEG or PNG/);
  });
});

describe("the YouTube app", () => {
  const read = (f: string) => JSON.parse(readFileSync(join(__dirname, "../../catalog/youtube", f), "utf8"));
  const { endpoints } = convertOpenApi(read("openapi.json"), { orgSlug: "zeqqat", integrationSlug: "youtube", kinds: read("kinds.json").kinds, nameFrom: "operationId" });
  const byName = new Map(endpoints.map((e) => [e.name, e]));

  it("is only there with a client of its own, never with the other Google apps' one", () => {
    vi.stubEnv("ZEQQAT_YOUTUBE_CLIENT_ID", "");
    vi.stubEnv("ZEQQAT_YOUTUBE_CLIENT_SECRET", "");
    vi.stubEnv("ZEQQAT_GOOGLE_APPS_CLIENT_ID", "a");
    vi.stubEnv("ZEQQAT_GOOGLE_APPS_CLIENT_SECRET", "b");
    vi.stubEnv("GOOGLE_CLIENT_ID", "c");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "d");
    expect(youtubeOn()).toBe(false);
    expect(oauthClient("google")).toEqual({ clientId: "a", clientSecret: "b" });
    vi.stubEnv("ZEQQAT_YOUTUBE_CLIENT_ID", "y");
    vi.stubEnv("ZEQQAT_YOUTUBE_CLIENT_SECRET", "z");
    expect(oauthClient("youtube")).toEqual({ clientId: "y", clientSecret: "z" });
    for (const a of Object.values(OAUTH_APPS)) if (a.provider === "google") expect(a.scopes.join()).not.toContain("youtube");
  });

  it("counts publishing as an edit and deleting as a delete", () => {
    expect(["videos.insert", "videos.update", "thumbnails.set", "videos.delete", "videos.list", "uploads.get"].map((t) => byName.get(t)?.kind)).toEqual(["create", "edit", "edit", "delete", "read", "read"]);
    expect((byName.get("videos.insert")!.inputSchema as { required: string[] }).required).toEqual(["title", "privacyStatus"]);
  });

  it("asks Google for the usual parts, and for the person's own channel", () => {
    const url = (tool: string, inputs: Record<string, unknown>) => {
      const p = rules.prepare!(tool, inputs) as { inputs: Record<string, unknown> };
      return buildRequest(OAUTH_APPS.youtube.baseUrl, byName.get(tool)!, p.inputs).url.toString();
    };
    expect(url("channels.list", {})).toBe("https://youtube.googleapis.com/youtube/v3/channels?part=snippet%2CcontentDetails%2Cstatistics&mine=true");
    expect(url("channels.list", { forHandle: "@x" })).not.toContain("mine");
    expect(url("videos.list", { id: "a,b", part: "statistics" })).toBe("https://youtube.googleapis.com/youtube/v3/videos?part=statistics&id=a%2Cb");
  });

  it("lets an agent page through a list", () => {
    const list = { nextPageToken: "EAAaHlBUOkNBVWlFRGN6TXpBMFFrSTJORE", items: [{ id: "UCuAXFkgsw1L7xaCfnd5JJOw", contentDetails: { relatedPlaylists: { uploads: "UUuAXFkgsw1L7xaCfnd5JJOw" } } }] };
    expect(scrubSecrets(list, 0, undefined, [], (f, v) => rules.open!("playlistItems.list", f, v))).toEqual(list);
  });

  it("says what to do next", () => {
    const notes = (data: unknown) => applyRules("@zeqqat/youtube", "videos.insert", data).notes.join();
    expect(notes({ state: "waiting_for_file" })).toMatch(/run the command/);
    expect(notes({ state: "uploading", uploadId: "up_1" })).toMatch(/uploads\.get/);
    expect(notes({ state: "uploading", uploadTo: "x", sentBytes: 1000 })).toMatch(/tail -c \+1001 .*bytes 1000-/);
    const say = (tool: string, status: number, body: unknown) => explainError("@zeqqat/youtube", tool, status, body);
    expect(say("videos.list", 403, { error: { errors: [{ reason: "quotaExceeded" }] } })).toMatch(/midnight Pacific/);
    expect(say("thumbnails.set", 403, {})).toMatch(/phone number/);
    expect(say("videos.update", 403, { error: { message: "Forbidden" } })).toMatch(/another channel/);
    expect(say("videos.list", 403, { error: { message: "YouTube Data API v3 has not been used in project 1 before or it is disabled." } })).toMatch(/isn't turned on/);
  });
});

describe("until Google approves it", () => {
  it("is offered only to the accounts that are named", () => {
    vi.stubEnv("ZEQQAT_YOUTUBE_CLIENT_ID", "yt");
    vi.stubEnv("ZEQQAT_YOUTUBE_CLIENT_SECRET", "s");
    expect(youtubeFor("ann")).toBe(true);
    vi.stubEnv("ZEQQAT_YOUTUBE_ACCOUNTS", "gaita, Zeqqat");
    expect([youtubeFor("gaita"), youtubeFor("zeqqat"), youtubeFor("ann")]).toEqual([true, true, false]);
    vi.stubEnv("ZEQQAT_YOUTUBE_CLIENT_ID", "");
    expect(youtubeFor("gaita")).toBe(false);
    vi.stubEnv("ZEQQAT_GOOGLE_APPS_CLIENT_ID", "apps");
    vi.stubEnv("ZEQQAT_GOOGLE_APPS_CLIENT_SECRET", "s");
    expect(youtubeOn()).toBe(false);
    vi.stubEnv("ZEQQAT_YOUTUBE_USE_GOOGLE_APPS", "1");
    expect(oauthClient("youtube")?.clientId).toBe("apps");
    vi.unstubAllEnvs();
  });
});

describe("public pages", () => {
  it("leave YouTube out while it is only for named accounts", () => {
    vi.stubEnv("ZEQQAT_YOUTUBE_ACCOUNTS", "gaita");
    expect([hiddenFromPublic("youtube"), hiddenFromPublic("coolify")]).toEqual([true, false]);
    vi.stubEnv("ZEQQAT_YOUTUBE_ACCOUNTS", "");
    expect(hiddenFromPublic("youtube")).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe("disconnecting a channel", () => {
  const held = (id: string, provider: "youtube" | "google", account: string[]) => ({
    id,
    slug: provider === "youtube" ? "youtube" : "google_analytics",
    official: true,
    credential: { accessToken: `a-${id}`, refreshToken: `r-${id}`, expiresAt: 0, tokenEndpoint: "", clientId: "", clientSecret: null, resource: "", provider, account },
  });
  it("takes the sign-in back at Google", () => {
    expect(toRevoke([held("1", "youtube", ["UC1"]), held("2", "youtube", ["UC2"])], ["1"])).toEqual(["r-1"]);
  });
  it("but not one that something else still uses", () => {
    expect(toRevoke([held("1", "youtube", ["UC1"]), held("2", "youtube", ["UC1"])], ["1"])).toEqual([]);
    expect(toRevoke([held("1", "youtube", ["UC1"]), held("3", "google", ["accounts/1"])], ["1"])).toEqual([]);
    expect(toRevoke([held("1", "youtube", ["UC1"]), held("3", "google", ["accounts/1"])], ["1", "3"])).toEqual(["r-1"]);
  });
});
