// Rebuilds catalog/youtube/openapi.json from Google's discovery document for
// the YouTube Data API v3 (https://youtube.googleapis.com/$discovery/rest?version=v3).
//
//   node scripts/youtube-catalog.mjs path/to/discovery.json
//
// Then classify new tools in catalog/youtube/kinds.json, update its
// specSha256 and run `pnpm test`.
//
// The tools that only read, and the delete, are Google's own, with the inputs
// that matter to someone's own channel. The rest are Zeqqat's own shape,
// because Google's can't be used by an AI as they are: a video and a
// thumbnail are sent as files, and an update wipes whatever it leaves out.
// catalog/youtube/rules.ts turns them into Google's requests.
//
// Left out on purpose: search.list. Google gives a whole Google Cloud project
// 100 searches a day, shared by everyone who connects. A channel's own videos
// are listed without it (channels.list, then playlistItems.list).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/youtube-catalog.mjs path/to/discovery.json");
  process.exit(1);
}
const src = JSON.parse(readFileSync(file, "utf8"));

// Markdown links keep their words; code samples and error lists are for people.
const plain = (s = "") =>
  s
    .replace(/For (?:method-specific )?error responses, see .*$/s, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .trim();

const PARTS = "Comma separated. Leave it out for what is usually wanted: ";
const READS = {
  "channels.list": {
    params: ["part", "mine", "id", "forHandle", "maxResults", "pageToken"],
    summary: "Your channel: name, subscribers, views, and where its videos are listed",
    description:
      "The signed-in person's own channel when neither id nor forHandle is given. statistics has the subscriber, view and video counts. contentDetails.relatedPlaylists.uploads is the playlist that holds every video of the channel: pass it to playlistItems.list.",
    part: "snippet,contentDetails,statistics",
  },
  "playlistItems.list": {
    params: ["part", "playlistId", "videoId", "maxResults", "pageToken"],
    summary: "List a channel's videos, newest first, or any playlist's",
    description:
      "For a channel's own videos, private ones included, pass the uploads playlist from channels.list. For views and likes, pass the video ids (contentDetails.videoId) to videos.list.",
    part: "snippet,contentDetails,status",
    required: ["playlistId"],
  },
  "videos.list": {
    params: ["part", "id"],
    summary: "Views, likes, comments, title and status of videos",
    description:
      "Up to 50 videos at once. statistics has views, likes and comments; status says private, unlisted or public; processingDetails says whether YouTube has finished working on an upload.",
    part: "snippet,contentDetails,status,statistics,processingDetails",
    required: ["id"],
  },
  "videoCategories.list": {
    params: ["part", "regionCode", "hl"],
    summary: "Video categories and their ids",
    description: "The categories a video can have in a country, with the id that videos.insert and videos.update take as categoryId.",
    part: "snippet",
    required: ["regionCode"],
  },
};

function method(id) {
  const [resource, name] = id.split(".");
  return src.resources[resource].methods[name];
}

function param(name, p, required) {
  // A repeated value goes out comma separated, which Google takes too.
  const schema = { type: p.repeated ? "string" : p.type };
  for (const k of ["enum", "default"]) if (p[k] !== undefined && !p.repeated) schema[k] = p[k];
  if (schema.type === "integer") {
    for (const k of ["minimum", "maximum", "default"]) if (p[k] !== undefined) schema[k] = Number(p[k]);
  }
  return { name, in: "query", schema, description: plain(p.description).replace(/^Required\. /, ""), ...(required ? { required: true } : {}) };
}

const security = [{ google: [] }];
const answers = (description) => ({ 200: { description: "OK", content: { "application/json": { schema: { type: "object", description } } } } });
const paths = {};
const add = (path, verb, op) => ((paths[path] ??= {})[verb] = { ...op, security });

for (const [id, t] of Object.entries(READS)) {
  const m = method(id);
  add(`/${m.path}`, "get", {
    operationId: id,
    summary: t.summary,
    description: t.description,
    tags: [id.split(".")[0]],
    parameters: t.params.map((n) => {
      const p = param(n, m.parameters[n], t.required?.includes(n));
      return n === "part" ? { ...p, description: `${PARTS}${t.part}` } : p;
    }),
    responses: answers("items, one per thing found"),
  });
}

add("/youtube/v3/videos", "delete", {
  operationId: "videos.delete",
  summary: "Delete a video for good",
  description: "Removes the video from YouTube with its views, likes and comments. It can't be undone. To only hide a video, make it private with videos.update.",
  tags: ["videos"],
  parameters: [{ name: "id", in: "query", required: true, schema: { type: "string" }, description: "The video's id." }],
  responses: { 204: { description: "Deleted" } },
});

const snippet = src.schemas.VideoSnippet.properties;
const status = src.schemas.VideoStatus.properties;
const PRIVACY = { type: "string", enum: ["private", "unlisted", "public"] };
// What a video says about itself, the same for an upload and an update.
const about = {
  title: { type: "string", maxLength: 100, description: "At most 100 characters, without < or >." },
  description: { type: "string", description: "At most 5,000 characters, without < or >. Lines starting with times from 00:00 become chapters." },
  tags: { type: "array", items: { type: "string" }, description: "At most 500 characters together." },
  categoryId: { type: "string", description: "From videoCategories.list, for example 28 for Science & Technology." },
  defaultLanguage: { type: "string", description: `${plain(snippet.defaultLanguage.description).split(". ")[0]}, for example en.` },
  publishAt: {
    type: "string",
    format: "date-time",
    description: "Publish by itself at this time, for example 2027-01-05T09:00:00+03:00. Only with privacyStatus private, on a video that was never public.",
  },
  selfDeclaredMadeForKids: { type: "boolean", description: "Whether the video is made for kids. Ask the person if they haven't said." },
  containsSyntheticMedia: {
    type: "boolean",
    description: "The person's own statement that the video has realistic altered or synthetic content. Only send it when they said so; YouTube's rules say when it is needed.",
  },
};
for (const k of ["selfDeclaredMadeForKids", "containsSyntheticMedia", "publishAt"]) if (!status[k]) throw new Error(`YouTube no longer has status.${k}`);

const body = (required, properties) => ({ required: true, content: { "application/json": { schema: { type: "object", required, properties } } } });

add("/upload/youtube/v3/videos", "post", {
  operationId: "videos.insert",
  summary: "Upload a video to YouTube, from a file you have or from a link",
  description:
    "Uploads to the signed-in person's channel. Two ways to give the file. " +
    "1. You have it (the person gave it to you, or it is on the computer you work on): leave videoUrl out. The answer has an address for this one video and the command that sends the file there. " +
    "2. It is online: pass videoUrl, an https link that opens the file itself (mp4, mov, webm and the like, up to 2 GB) without a sign-in, not a page that shows it. Zeqqat passes it on and keeps no copy. " +
    "Answers with state done and the video's id and link, or with an uploadId: then call uploads.get until state is done. " +
    "Lost the answer? Send the same inputs again: that finds the upload under way and never starts a second one. " +
    "privacyStatus must be the person's own choice: public shows it to everyone at once. Private is the safe one to start with. YouTube takes 100 uploads a day for everyone on this Zeqqat together.",
  tags: ["videos"],
  requestBody: body(["title", "privacyStatus"], {
    videoUrl: { type: "string", description: "An https link that opens the video file itself. Leave it out when you have the file." },
    title: about.title,
    privacyStatus: { ...PRIVACY, description: "Who can see it. YouTube makes a video public when nobody says, so it has to be said." },
    description: about.description,
    tags: about.tags,
    categoryId: about.categoryId,
    defaultLanguage: about.defaultLanguage,
    publishAt: about.publishAt,
    selfDeclaredMadeForKids: about.selfDeclaredMadeForKids,
    containsSyntheticMedia: about.containsSyntheticMedia,
    notifySubscribers: { type: "boolean", description: "Tell subscribers about it. YouTube does when this is left out." },
  }),
  responses: answers("state (waiting_for_file, uploading or done), uploadId; uploadTo and command while it waits for the file; once done: videoId, url, privacyStatus"),
});

add("/upload/youtube/v3/videos#progress", "get", {
  operationId: "uploads.get",
  summary: "How an upload is going, and its video once it is done",
  description:
    "For the uploadId that videos.insert gave. For an upload from a link it waits up to 45 seconds for the end. In a workflow, poll until: result.state == \"done\". Zeqqat remembers an upload for a day.",
  tags: ["videos"],
  parameters: [{ name: "uploadId", in: "query", required: true, schema: { type: "string" }, description: "From videos.insert." }],
  responses: answers("state (waiting_for_file, uploading or done), and once done: videoId, url, privacyStatus"),
});

add("/youtube/v3/videos", "put", {
  operationId: "videos.update",
  summary: "Change a video's title, description, tags, or who can see it",
  description:
    "Only what you send changes; everything else about the video stays as it is. Publish a private video by sending privacyStatus public, only when the person asked for that: it shows it to everyone at once.",
  tags: ["videos"],
  requestBody: body(["id"], { id: { type: "string", description: "The video's id." }, title: about.title, privacyStatus: { ...PRIVACY, description: "Who can see it." }, ...about }),
  responses: answers("The video as it is now: videoId, url, title, privacyStatus"),
});

add("/upload/youtube/v3/thumbnails/set", "post", {
  operationId: "thumbnails.set",
  summary: "Set a video's thumbnail from a link to a picture",
  description:
    "Zeqqat fetches the picture from imageUrl and gives it to YouTube. JPEG or PNG, 1280x720 or larger, up to 50 MB, with an https link that opens the picture itself. The channel's phone number must be verified on YouTube. For a Short, wait until videos.list says processingDetails.processingStatus is succeeded.",
  tags: ["thumbnails"],
  requestBody: body(["videoId", "imageUrl"], {
    videoId: { type: "string", description: "The video's id." },
    imageUrl: { type: "string", description: "An https link that opens the JPEG or PNG itself." },
  }),
  responses: answers("The thumbnail's sizes with their links"),
});

const out = {
  openapi: "3.0.3",
  info: { title: "YouTube", version: "v3", description: `Built by Zeqqat from Google's API discovery document: youtube v3 rev ${src.revision}. Uploads, updates and thumbnails are Zeqqat's own shape.` },
  servers: [{ url: "https://youtube.googleapis.com" }],
  paths,
  components: {
    securitySchemes: {
      google: { type: "oauth2", flows: { authorizationCode: { authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth", tokenUrl: "https://oauth2.googleapis.com/token", scopes: {} } } },
    },
  },
};
const text = `${JSON.stringify(out, null, 1)}\n`;
writeFileSync(join(import.meta.dirname, "../catalog/youtube/openapi.json"), text);
console.log(`${Object.values(paths).flatMap(Object.keys).length} tools, sha256 ${createHash("sha256").update(text).digest("hex")}`);
