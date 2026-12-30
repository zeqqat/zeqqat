import fs from "node:fs";
import path from "node:path";
import { Marked } from "marked";
import { postPath } from "./blog-hubs";

export const SITE_URL = "https://zeqqat.com";

const BLOG_DIR = path.join(process.cwd(), "content", "blog");

export type PostMeta = {
  slug: string;
  title: string;
  seoTitle: string;
  description: string;
  date: string;
  // Set in frontmatter when a post is meaningfully revised; the sitemap uses it.
  updated?: string;
  keywords: string[];
  // A YouTube video that belongs to the post. It shows where the body has a
  // line that says only [video], and the page's schema describes it.
  video?: PostVideo;
};

export type PostVideo = { id: string; title: string; description: string; uploadDate: string; duration: string };

export type Faq = { question: string; answer: string };

export type Post = PostMeta & {
  html: string;
  faqs: Faq[];
  readingMinutes: number;
};

function parseFrontmatter(raw: string): { data: Record<string, string>; body: string } {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw };
  const data: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    data[kv[1]] = kv[2].trim().replace(/^"(.*)"$/, "$1");
  }
  return { data, body: match[2] };
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z]+;/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// FAQ answers come from the "## FAQ" section: each "### Question" followed by its paragraph(s).
function extractFaqs(body: string): Faq[] {
  const section = body.split(/^## FAQ\s*$/m)[1];
  if (!section) return [];
  const until = section.split(/^## /m)[0];
  return until
    .split(/^### /m)
    .slice(1)
    .map((chunk) => {
      const [first, ...rest] = chunk.split("\n");
      return { question: first.trim(), answer: stripMarkdown(rest.join(" ")) };
    })
    .filter((f) => f.question && f.answer);
}

// The video from a post's frontmatter: `video` is its YouTube id, the rest
// says what search engines need to know about it (videoTitle,
// videoDescription, videoDate, and videoLength as an ISO 8601 duration).
function parseVideo(data: Record<string, string>): PostVideo | undefined {
  if (!/^[\w-]{11}$/.test(data.video ?? "")) return undefined;
  return {
    id: data.video,
    title: data.videoTitle ?? data.title ?? "",
    description: data.videoDescription ?? data.description ?? "",
    uploadDate: data.videoDate ?? data.date ?? "",
    duration: data.videoLength ?? "",
  };
}

function escapeAttr(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

// youtube-nocookie.com sets no cookie until someone presses play. proxy.ts
// allows that one address in a frame, on blog pages only.
export function videoEmbedUrl(v: PostVideo): string {
  return `https://www.youtube-nocookie.com/embed/${v.id}`;
}

function placeVideo(html: string, video: PostVideo | undefined): string {
  const frame = video
    ? `<div class="bl-video"><iframe src="${videoEmbedUrl(video)}" title="${escapeAttr(video.title)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`
    : "";
  return html.replace("<p>[video]</p>", () => frame);
}

function renderMarkdown(body: string): string {
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        if (depth === 1) return `<h2>${text}</h2>\n`;
        return `<h${depth} id="${slugify(text)}">${text}</h${depth}>\n`;
      },
      link(token) {
        // Posts link each other by their old /blog/<slug> address; send
        // readers straight to where the post lives now.
        const m = token.href.match(/^\/blog\/([a-z0-9-]+)(#.*)?$/);
        if (m) token.href = `${postPath(m[1])}${m[2] ?? ""}`;
        return marked.Renderer.prototype.link.call(this, token);
      },
      table(token) {
        // Wrap tables so they scroll sideways on phones instead of breaking the layout.
        const html = marked.Renderer.prototype.table.call(this, token);
        return `<div class="bl-table">${html}</div>\n`;
      },
    },
  });
  return marked.parse(body, { async: false }) as string;
}

export function getPostSlugs(): string[] {
  if (!fs.existsSync(BLOG_DIR)) return [];
  return fs
    .readdirSync(BLOG_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.replace(/\.md$/, ""));
}

export function getPost(slug: string): Post | null {
  const file = path.join(BLOG_DIR, `${slug}.md`);
  if (!fs.existsSync(file)) return null;
  const { data, body } = parseFrontmatter(fs.readFileSync(file, "utf8"));
  const video = parseVideo(data);
  const words = body.split(/\s+/).filter(Boolean).length;
  return {
    slug,
    title: data.title ?? slug,
    seoTitle: data.seoTitle ?? data.title ?? slug,
    description: data.description ?? "",
    date: data.date ?? "",
    updated: data.updated || undefined,
    keywords: (data.keywords ?? "").split(",").map((k) => k.trim()).filter(Boolean),
    video,
    html: placeVideo(renderMarkdown(body), video),
    faqs: extractFaqs(body),
    readingMinutes: Math.max(1, Math.round(words / 230)),
  };
}

export function getAllPosts(): Post[] {
  return getPostSlugs()
    .map((slug) => getPost(slug))
    .filter((p): p is Post => p !== null)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.title.localeCompare(b.title)));
}

export function formatDate(iso: string): string {
  if (!iso) return "";
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}
