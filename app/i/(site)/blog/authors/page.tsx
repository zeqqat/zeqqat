import type { Metadata } from "next";
import Link from "next/link";
import { AuthorAvatar } from "@/components/ipages/AuthorBox";
import { AUTHORS, AUTHORS_PATH, authorPath, authorRef } from "@/lib/authors";
import { getAllPosts, SITE_URL } from "@/lib/blog";
import { BLOG_PATH } from "@/lib/blog-hubs";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Authors | Zeqqat blog",
  absolute: true,
  description: "The people who write the Zeqqat blog, what they build and what they write from.",
  path: AUTHORS_PATH,
});

// Everyone who writes for the blog. Today that is one person.
export default function AuthorsPage() {
  const posts = getAllPosts().length;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Zeqqat blog authors",
      url: `${SITE_URL}${AUTHORS_PATH}`,
      hasPart: AUTHORS.map(authorRef),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Blog", item: `${SITE_URL}${BLOG_PATH}` },
        { "@type": "ListItem", position: 2, name: "Authors", item: `${SITE_URL}${AUTHORS_PATH}` },
      ],
    },
  ];
  return (
    <div className="bl-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <p className="bl-kicker">
        <Link href={BLOG_PATH}>Blog</Link> › Authors
      </p>
      <h1 className="bl-h1">Authors</h1>
      <p className="bl-lede">Who writes the Zeqqat blog, and what they write from.</p>
      <ul className="bl-list">
        {AUTHORS.map((a) => (
          <li key={a.slug}>
            <Link href={authorPath(a)} className="bl-card bl-au-head">
              <AuthorAvatar author={a} size={56} />
              <span>
                <h2>{a.name}</h2>
                <p>{a.short}</p>
                <small className="bl-au-k">{posts} posts</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
