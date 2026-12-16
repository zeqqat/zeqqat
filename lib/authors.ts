import { SITE_URL } from "./blog";
import { SOCIAL_LINKS } from "./social-links";

// Who writes the blog. Every post's byline, author box and BlogPosting
// schema point at one of these, and each has a profile at
// /i/blog/authors/<slug> (E-E-A-T: a real person, what they do, what they
// write from, where else to find them).
// Public copy rule (same as /about): say what the person builds and writes,
// never "founder", "solo" or where they live, and never promise features
// Zeqqat doesn't have today.

export type Author = {
  slug: string;
  name: string;
  role: string;
  // One line under the name in the author box.
  short: string;
  // The profile page, a paragraph each.
  bio: string[];
  knowsAbout: string[];
  // Other places this person is, for sameAs and the profile's links.
  links: { label: string; href: string }[];
  image: string | null;
};

export const AUTHORS_PATH = "/i/blog/authors";

export const AUTHORS: Author[] = [
  {
    slug: "gaita",
    name: "Gaita",
    role: "Builds Zeqqat",
    short: "Builds Zeqqat, the open source MCP gateway for all your apps, and writes every post here from his own servers.",
    bio: [
      "Gaita builds Zeqqat, the open source MCP gateway for all your apps. Claude, ChatGPT, Cursor and other agents connect to one MCP URL, and Zeqqat reaches Dokploy, Umami, OpenSEO and the other apps behind it, with permissions he sets and every call logged.",
      "He writes every post on this blog. Most of them start with something he did on his own servers: deploying and fixing apps on Dokploy, reading Umami analytics, doing keyword research in OpenSEO, all of it through an AI agent connected to Zeqqat. The posts show what he ran, what came back and what he changed.",
      "When a post compares Zeqqat with another tool, he links to that tool's own site and docs so you can check the claims yourself.",
    ],
    knowsAbout: ["Model Context Protocol", "MCP gateways", "AI agents", "Dokploy", "Self-hosting", "Umami analytics", "SEO"],
    links: [
      { label: "GitHub", href: "https://github.com/Perminus-Gaita" },
      { label: "Zeqqat on GitHub", href: SOCIAL_LINKS.github },
      { label: "Zeqqat on X", href: SOCIAL_LINKS.x },
    ],
    image: null,
  },
];

export const DEFAULT_AUTHOR = AUTHORS[0];

export function getAuthor(slug: string): Author | null {
  return AUTHORS.find((a) => a.slug === slug) ?? null;
}

export function authorPath(a: Author): string {
  return `${AUTHORS_PATH}/${a.slug}`;
}

// The one Person every page refers to by @id, so search engines see one
// author across the profile, /about and every post.
export function authorId(a: Author): string {
  return `${SITE_URL}${authorPath(a)}#person`;
}

export function personJsonLd(a: Author) {
  return {
    "@type": "Person",
    "@id": authorId(a),
    name: a.name,
    url: `${SITE_URL}${authorPath(a)}`,
    jobTitle: a.role,
    description: a.short,
    knowsAbout: a.knowsAbout,
    sameAs: [`${SITE_URL}/about`, ...a.links.map((l) => l.href)],
    worksFor: { "@type": "Organization", name: "Zeqqat", url: SITE_URL },
    ...(a.image ? { image: `${SITE_URL}${a.image}` } : {}),
  };
}

// Posts carry this short form: the full Person lives on the profile.
export function authorRef(a: Author) {
  return { "@type": "Person", "@id": authorId(a), name: a.name, url: `${SITE_URL}${authorPath(a)}` };
}
