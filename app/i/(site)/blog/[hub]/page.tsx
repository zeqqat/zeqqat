import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllPosts, formatDate, SITE_URL } from "@/lib/blog";
import { BLOG_PATH, HUBS, getHub, hubOf, hubPath, postPath } from "@/lib/blog-hubs";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ hub: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return HUBS.map((h) => ({ hub: h.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const hub = getHub((await params).hub);
  if (!hub) return {};
  return pageMeta({ title: `${hub.title} | Zeqqat blog`, absolute: true, description: hub.description, path: hubPath(hub.slug) });
}

// One hub: its posts, and the page that lets a reader act on them.
export default async function HubPage({ params }: Props) {
  const hub = getHub((await params).hub);
  if (!hub) notFound();
  const posts = getAllPosts().filter((p) => hubOf(p.slug) === hub.slug);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Blog", item: `${SITE_URL}${BLOG_PATH}` },
      { "@type": "ListItem", position: 2, name: hub.title, item: `${SITE_URL}${hubPath(hub.slug)}` },
    ],
  };
  return (
    <div className="bl-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <p className="bl-kicker">
        <Link href={BLOG_PATH}>Blog</Link> › {hub.title}
      </p>
      <h1 className="bl-h1">{hub.title}</h1>
      <p className="bl-lede">{hub.description}</p>
      <div className="bl-prose">
        <p>{hub.intro}</p>
      </div>
      {hub.pillar && (
        <Link href={hub.pillar.href} className="bl-cta">
          {hub.pillar.label} →
        </Link>
      )}
      <ul className="bl-list">
        {posts.map((post) => (
          <li key={post.slug}>
            <Link href={postPath(post.slug)} className="bl-card">
              <h2>{post.title}</h2>
              <p>{post.description}</p>
              <time dateTime={post.date}>
                {formatDate(post.date)} · {post.readingMinutes} min read
              </time>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
