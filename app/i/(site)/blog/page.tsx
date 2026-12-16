import type { Metadata } from "next";
import Link from "next/link";
import { getAllPosts, formatDate } from "@/lib/blog";
import { BLOG_PATH, HUBS, hubOf, hubPath, postPath } from "@/lib/blog-hubs";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Zeqqat Blog: Dokploy, Self-Hosting and MCP",
  absolute: true,
  description:
    "Guides for self-hosters running Dokploy and Coolify, and for anyone connecting AI agents to their own servers with MCP.",
  path: BLOG_PATH,
});

// Every post, by hub. Each hub opens its own page.
export default function BlogIndex() {
  const posts = getAllPosts();
  return (
    <div className="bl-col">
      <p className="bl-kicker">Zeqqat blog</p>
      <h1 className="bl-h1">Self-hosting, Dokploy and AI agents</h1>
      <p className="bl-lede">
        Practical guides for people who run their own servers and want AI agents to help without handing over the keys to
        everything.
      </p>
      <p className="bl-meta">
        Written by <Link href="/i/blog/authors/gaita" rel="author">Gaita</Link> · <Link href="/i/blog/authors">All authors</Link>
      </p>
      {HUBS.map((hub) => {
        const mine = posts.filter((p) => hubOf(p.slug) === hub.slug);
        if (!mine.length) return null;
        return (
          <section key={hub.slug} className="bl-hub">
            <div className="bl-hub-head">
              <h2>
                <Link href={hubPath(hub.slug)}>{hub.title}</Link>
              </h2>
              <Link href={hubPath(hub.slug)} className="bl-hub-all">
                {mine.length} {mine.length === 1 ? "post" : "posts"} →
              </Link>
            </div>
            <ul className="bl-list">
              {mine.slice(0, 3).map((post) => (
                <li key={post.slug}>
                  <Link href={postPath(post.slug)} className="bl-card">
                    <h3>{post.title}</h3>
                    <p>{post.description}</p>
                    <time dateTime={post.date}>
                      {formatDate(post.date)} · {post.readingMinutes} min read
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
