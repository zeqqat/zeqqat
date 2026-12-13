import Link from "next/link";
import { allDocs, DOC_SLUGS, docPath, renderDoc, type Doc } from "../lib/docs";
import { SITE_URL } from "../lib/seo";
import { crumbs, JsonLd } from "./ipages/Parts";

// One docs page: the list of pages beside the text, and the next page below.
export function DocsPage({ doc }: { doc: Doc }) {
  const docs = allDocs();
  const next = docs[DOC_SLUGS.indexOf(doc.slug as (typeof DOC_SLUGS)[number]) + 1];
  const trail = [{ name: "Docs", path: docPath("index") }, ...(doc.slug === "index" ? [] : [{ name: doc.title, path: docPath(doc.slug) }])];
  return (
    <div className="dc-wrap">
      <JsonLd data={crumbs(SITE_URL, trail)} />
      <nav className="dc-nav" aria-label="Docs">
        {docs.map((d) => (
          <Link key={d.slug} href={docPath(d.slug)} aria-current={d.slug === doc.slug ? "page" : undefined}>
            {d.nav}
          </Link>
        ))}
      </nav>
      <article className="dc-col">
        <h1 className="bl-h1">{doc.title}</h1>
        <div className="bl-prose" dangerouslySetInnerHTML={{ __html: renderDoc(doc.body) }} />
        <p className="dc-foot">
          {next && (
            <Link href={docPath(next.slug)} className="ip-link">
              Next: {next.title} →
            </Link>
          )}
          <a href={`/i/docs/${doc.slug}.md`} className="dc-md">
            This page as Markdown
          </a>
        </p>
      </article>
    </div>
  );
}
