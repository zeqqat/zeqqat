import fs from "node:fs";
import path from "node:path";
import { Marked } from "marked";

// The docs pages (/i/docs): one Markdown file each in content/docs. People
// read them as pages; agents can fetch the same file as /i/docs/<page>.md,
// and zeqqat_docs passages (lib/agent-docs.ts) link to their headings.

export const DOCS_PATH = "/i/docs";

// In reading order. "index" is /i/docs itself.
export const DOC_SLUGS = ["index", "get-started", "self-host", "self-host-coolify", "apps", "tools", "loops", "permissions", "secrets", "errors"] as const;

export type Doc = { slug: string; title: string; nav: string; description: string; body: string };

export function docPath(slug: string): string {
  return slug === "index" ? DOCS_PATH : `${DOCS_PATH}/${slug}`;
}

export function getDoc(slug: string): Doc | null {
  if (!(DOC_SLUGS as readonly string[]).includes(slug)) return null;
  const raw = fs.readFileSync(path.join(process.cwd(), "content", "docs", `${slug}.md`), "utf8");
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return null;
  const field = (k: string) => match[1].match(new RegExp(`^${k}: (.*)$`, "m"))?.[1].trim() ?? "";
  return { slug, title: field("title"), nav: field("nav"), description: field("description"), body: match[2].trim() };
}

export function allDocs(): Doc[] {
  return DOC_SLUGS.map((s) => getDoc(s)!);
}

// "## Secret handles {#secret-handles}" sets the heading's id, so links to
// it keep working when the words change.
const HEADING_ID = /\s*\{#([a-z0-9-]+)\}\s*$/;

export function headingIds(body: string): string[] {
  return [...body.matchAll(/^#{2,3} .*\{#([a-z0-9-]+)\}\s*$/gm)].map((m) => m[1]);
}

export function renderDoc(body: string): string {
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const id = html.match(HEADING_ID)?.[1];
        const text = html.replace(HEADING_ID, "");
        return id ? `<h${depth} id="${id}"><a href="#${id}">${text}</a></h${depth}>\n` : `<h${depth}>${text}</h${depth}>\n`;
      },
      table(token) {
        const html = marked.Renderer.prototype.table.call(this, token);
        return `<div class="bl-table">${html}</div>\n`;
      },
    },
  });
  return marked.parse(body, { async: false }) as string;
}

// The plain Markdown an agent gets: the title, then the page without the
// heading ids.
export function docMarkdown(doc: Doc): string {
  return `# ${doc.title}\n\n${doc.body.replace(/\s*\{#[a-z0-9-]+\}$/gm, "")}\n`;
}
