import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllPosts, getPost, getPostSlugs, formatDate, SITE_URL, videoEmbedUrl } from "@/lib/blog";
import { getHub, hubOf, hubPath, postPath, BLOG_PATH } from "@/lib/blog-hubs";
import { pageMeta } from "@/lib/seo";
import { AuthorBox } from "@/components/ipages/AuthorBox";
import { DEFAULT_AUTHOR, authorPath, authorRef } from "@/lib/authors";

type Props = { params: Promise<{ hub: string; slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return getPostSlugs().map((slug) => ({ hub: hubOf(slug) ?? "", slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { hub, slug } = await params;
  const post = getPost(slug);
  if (!post || hubOf(slug) !== hub) return {};
  const path = postPath(post.slug);
  const image = { url: `${path}/opengraph-image`, width: 1200, height: 630, alt: post.title };
  const meta = pageMeta({
    title: post.seoTitle,
    absolute: true,
    description: post.description,
    path,
    image,
    type: "article",
    publishedTime: post.date,
  });
  // Search results get the search-shaped title; share cards get the story's own.
  return {
    ...meta,
    keywords: post.keywords,
    authors: [{ name: DEFAULT_AUTHOR.name, url: `${SITE_URL}${authorPath(DEFAULT_AUTHOR)}` }],
    openGraph: { ...meta.openGraph, title: post.title },
    twitter: { ...meta.twitter, title: post.title },
  };
}

export default async function PostPage({ params }: Props) {
  const { hub: hubSlug, slug } = await params;
  const post = getPost(slug);
  const hub = getHub(hubSlug);
  if (!post || !hub || hubOf(slug) !== hubSlug) notFound();

  const url = `${SITE_URL}${postPath(post.slug)}`;
  // The rest of this hub first, then the newest from the others.
  const all = getAllPosts().filter((p) => p.slug !== post.slug);
  const others = [...all.filter((p) => hubOf(p.slug) === hubSlug), ...all.filter((p) => hubOf(p.slug) !== hubSlug).slice(0, 5)];

  const jsonLd: object[] = [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: post.title,
      description: post.description,
      image: `${url}/opengraph-image`,
      datePublished: post.date,
      dateModified: post.updated ?? post.date,
      mainEntityOfPage: url,
      url,
      keywords: post.keywords.join(", "),
      author: authorRef(DEFAULT_AUTHOR),
      publisher: { "@type": "Organization", name: "Zeqqat", url: SITE_URL },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Blog", item: `${SITE_URL}${BLOG_PATH}` },
        { "@type": "ListItem", position: 2, name: hub.title, item: `${SITE_URL}${hubPath(hub.slug)}` },
        { "@type": "ListItem", position: 3, name: post.title, item: url },
      ],
    },
  ];
  if (post.video) {
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: post.video.title,
      description: post.video.description,
      thumbnailUrl: `https://i.ytimg.com/vi/${post.video.id}/hqdefault.jpg`,
      uploadDate: post.video.uploadDate,
      ...(post.video.duration ? { duration: post.video.duration } : {}),
      embedUrl: videoEmbedUrl(post.video),
      url: `https://www.youtube.com/watch?v=${post.video.id}`,
    });
  }
  if (post.faqs.length) {
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: post.faqs.map((f) => ({
        "@type": "Question",
        name: f.question,
        acceptedAnswer: { "@type": "Answer", text: f.answer },
      })),
    });
  }

  return (
    <article className="bl-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <p className="bl-kicker">
        <Link href={BLOG_PATH}>Blog</Link> › <Link href={hubPath(hub.slug)}>{hub.title}</Link>
      </p>
      <h1 className="bl-h1">{post.title}</h1>
      <p className="bl-meta">
        By <Link href={authorPath(DEFAULT_AUTHOR)} rel="author">{DEFAULT_AUTHOR.name}</Link> · <time dateTime={post.date}>{formatDate(post.date)}</time> · {post.readingMinutes} min read
      </p>
      <div className="bl-prose" dangerouslySetInnerHTML={{ __html: post.html }} />
      <AuthorBox author={DEFAULT_AUTHOR} />
      {hub.pillar && (
        <Link href={hub.pillar.href} className="bl-cta">
          {hub.pillar.label} →
        </Link>
      )}
      {others.length > 0 && (
        <nav className="bl-more" aria-label="More posts">
          <h2>Keep reading</h2>
          <ul>
            {others.map((p) => (
              <li key={p.slug}>
                <Link href={postPath(p.slug)}>{p.title}</Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </article>
  );
}
