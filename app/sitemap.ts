import type { MetadataRoute } from "next";
import { getAllPosts, SITE_URL } from "@/lib/blog";
import { BUNDLED } from "@/lib/changelog";
import { DOC_SLUGS, docPath } from "@/lib/docs";
import { BLOG_PATH, HUBS, hubOf, hubPath, postPath } from "@/lib/blog-hubs";
import { AI_PAGES } from "@/lib/ipages";
import { DIRECTORY_PATH, REQUESTABLE } from "@/lib/mcp-directory";
import { lastmodOf, readLastmod } from "@/lib/lastmod";

// Every public page a search result should land on: the landing page, the
// docs, the self-host guide, releases, the blog and the legal pages. The
// dashboard needs a sign-in and stays out, and so do the sign-in pages.
//
// lastModified is the date the page itself last changed, never the build
// date: a post has its own date (or `updated`), /releases changes with every
// release, and every other page's date comes from content/lastmod.json.
export default function sitemap(): MetadataRoute.Sitemap {
  const posts = getAllPosts();
  const postDate = (p: { date: string; updated?: string }) => {
    const d = p.updated || p.date;
    return d ? new Date(`${d}T00:00:00Z`) : undefined;
  };
  const newestPost = posts
    .map(postDate)
    .filter((d): d is Date => !!d)
    .sort((a, b) => b.getTime() - a.getTime())[0];
  const released = BUNDLED[0]?.date ? new Date(`${BUNDLED[0].date}T00:00:00Z`) : undefined;
  const lastmod = readLastmod();
  const at = (path: string) => lastmodOf(path, lastmod);
  return [
    { url: `${SITE_URL}/`, lastModified: at("/"), changeFrequency: "weekly", priority: 1 },
    ...DOC_SLUGS.map((d) => ({
      url: `${SITE_URL}${docPath(d)}`,
      lastModified: at(docPath(d)),
      changeFrequency: "weekly" as const,
      priority: d.startsWith("self-host") ? 0.9 : 0.8,
    })),
    { url: `${SITE_URL}/i/mcp-gateway`, lastModified: at("/i/mcp-gateway"), changeFrequency: "weekly", priority: 0.95 },
    { url: `${SITE_URL}/i/mcp-servers/dokploy`, lastModified: at("/i/mcp-servers/dokploy"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/i/mcp-servers/umami`, lastModified: at("/i/mcp-servers/umami"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/i/mcp-servers/openseo`, lastModified: at("/i/mcp-servers/openseo"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/i/mcp-servers/coolify`, lastModified: at("/i/mcp-servers/coolify"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/i/mcp-servers/openship`, lastModified: at("/i/mcp-servers/openship"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/i/mcp-servers/github`, lastModified: at("/i/mcp-servers/github"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/i/mcp-servers/google-analytics`, lastModified: at("/i/mcp-servers/google-analytics"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/i/mcp-servers/search-console`, lastModified: at("/i/mcp-servers/search-console"), changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}${DIRECTORY_PATH}`, lastModified: at(DIRECTORY_PATH), changeFrequency: "weekly", priority: 0.85 },
    ...REQUESTABLE.map((a) => ({
      url: `${SITE_URL}${DIRECTORY_PATH}/${a.slug}`,
      lastModified: at(`${DIRECTORY_PATH}/${a.slug}`),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    { url: `${SITE_URL}/i/mcp-gateways`, lastModified: at("/i/mcp-gateways"), changeFrequency: "weekly", priority: 0.85 },
    { url: `${SITE_URL}/i/why-zeqqat`, lastModified: at("/i/why-zeqqat"), changeFrequency: "monthly", priority: 0.85 },
    { url: `${SITE_URL}/i/who-its-for`, lastModified: at("/i/who-its-for"), changeFrequency: "monthly", priority: 0.85 },
    ...AI_PAGES.map((a) => ({
      url: `${SITE_URL}/i/mcp-servers/dokploy/${a.slug}`,
      lastModified: at(`/i/mcp-servers/dokploy/${a.slug}`),
      changeFrequency: "monthly" as const,
      priority: 0.75,
    })),
    { url: `${SITE_URL}${BLOG_PATH}`, lastModified: newestPost, changeFrequency: "weekly", priority: 0.8 },
    ...HUBS.map((h) => ({
      url: `${SITE_URL}${hubPath(h.slug)}`,
      lastModified: posts.filter((p) => hubOf(p.slug) === h.slug).map(postDate).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0],
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...posts.map((post) => ({
      url: `${SITE_URL}${postPath(post.slug)}`,
      lastModified: postDate(post),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    { url: `${SITE_URL}/i/blog/authors`, lastModified: at("/i/blog/authors"), changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/i/blog/authors/gaita`, lastModified: newestPost, changeFrequency: "weekly", priority: 0.5 },
    { url: `${SITE_URL}/about`, lastModified: at("/about"), changeFrequency: "yearly", priority: 0.4 },
    { url: `${SITE_URL}/releases`, lastModified: released, changeFrequency: "weekly", priority: 0.6 },
    { url: `${SITE_URL}/i/logo`, lastModified: at("/i/logo"), changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/i/logo.json`, lastModified: at("/i/logo"), changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/terms`, lastModified: at("/terms"), changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/privacy`, lastModified: at("/privacy"), changeFrequency: "yearly", priority: 0.2 },
  ];
}
