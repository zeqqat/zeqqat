import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthorAvatar } from "@/components/ipages/AuthorBox";
import { AUTHORS, AUTHORS_PATH, DEFAULT_AUTHOR, authorPath, getAuthor, personJsonLd } from "@/lib/authors";
import { getAllPosts, formatDate, SITE_URL } from "@/lib/blog";
import { BLOG_PATH, postPath } from "@/lib/blog-hubs";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ author: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return AUTHORS.map((a) => ({ author: a.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = getAuthor((await params).author);
  if (!a) return {};
  return pageMeta({
    title: `${a.name}, author on the Zeqqat blog`,
    absolute: true,
    description: a.short,
    path: authorPath(a),
    type: "profile",
  });
}

// One author's profile: who they are, what they write about, where else to
// find them and every post they wrote.
export default async function AuthorPage({ params }: Props) {
  const a = getAuthor((await params).author);
  if (!a) notFound();
  // Posts don't name an author yet: every one is the default author's.
  const posts = a.slug === DEFAULT_AUTHOR.slug ? getAllPosts() : [];
  const url = `${SITE_URL}${authorPath(a)}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url,
      name: `${a.name} on the Zeqqat blog`,
      mainEntity: personJsonLd(a),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Blog", item: `${SITE_URL}${BLOG_PATH}` },
        { "@type": "ListItem", position: 2, name: "Authors", item: `${SITE_URL}${AUTHORS_PATH}` },
        { "@type": "ListItem", position: 3, name: a.name, item: url },
      ],
    },
  ];
  return (
    <article className="bl-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <p className="bl-kicker">
        <Link href={BLOG_PATH}>Blog</Link> › <Link href={AUTHORS_PATH}>Authors</Link>
      </p>
      <div className="bl-au-head">
        <AuthorAvatar author={a} size={72} />
        <div>
          <h1 className="bl-h1">{a.name}</h1>
          <p className="bl-au-k" style={{ marginTop: 8 }}>
            {a.role}
          </p>
        </div>
      </div>
      <div className="bl-prose">
        {a.bio.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      <ul className="bl-au-tags" aria-label="Writes about">
        {a.knowsAbout.map((k) => (
          <li key={k}>{k}</li>
        ))}
      </ul>
      <ul className="bl-au-links">
        <li>
          <Link href="/about">About Zeqqat</Link>
        </li>
        {a.links.map((l) => (
          <li key={l.href}>
            <a href={l.href} rel="me noreferrer noopener">
              {l.label}
            </a>
          </li>
        ))}
      </ul>
      {posts.length > 0 && (
        <nav className="bl-more" aria-label={`Posts by ${a.name}`}>
          <h2>{posts.length} posts</h2>
          <ul>
            {posts.map((p) => (
              <li key={p.slug}>
                <Link href={postPath(p.slug)}>{p.title}</Link> <small className="bl-au-k">{formatDate(p.date)}</small>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </article>
  );
}
