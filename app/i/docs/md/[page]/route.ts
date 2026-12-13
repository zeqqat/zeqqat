import { docMarkdown, getDoc } from "@/lib/docs";

// /i/docs/<page>.md (rewritten here by next.config.ts): a docs page as
// Markdown, for agents.
export async function GET(_req: Request, { params }: { params: Promise<{ page: string }> }) {
  const doc = getDoc((await params).page);
  if (!doc) return new Response("Not found", { status: 404 });
  return new Response(docMarkdown(doc), {
    headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=3600", "x-robots-tag": "noindex" },
  });
}
