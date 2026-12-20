import { SITE_URL } from "./blog";
import { SOCIAL_LINKS } from "./social-links";

// Who writes the blog. Every post's byline, author box and BlogPosting
// schema point at one of these, and each has a profile at
// /i/blog/authors/<slug>.
// Gaita asked (Dec 16 2026, again Dec 20) for a short bio like his GitHub
// profile: who he is and his socials, nothing more (no years of coding). Keep it that way: no lines about how the posts
// are written or what connects to what.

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
    role: "Building Zeqqat",
    short: "Building Zeqqat. One connection from your AI to your apps.",
    bio: [
      "Hi, I'm Gaita. I'm building Zeqqat: one connection from your AI to your apps.",
      "Connect your apps once, and Claude, ChatGPT, Cursor or any agent can reach them through one URL. Zeqqat is open source.",
    ],
    knowsAbout: ["Model Context Protocol", "MCP gateways"],
    links: [
      { label: "GitHub", href: "https://github.com/Perminus-Gaita" },
      { label: "X", href: "https://x.com/PerminusGaita" },
      { label: "YouTube", href: "https://www.youtube.com/@perminusgaita" },
      { label: "LinkedIn", href: "https://www.linkedin.com/in/perminus-gaita-4a5589b7/" },
      { label: "Zeqqat on GitHub", href: SOCIAL_LINKS.github },
    ],
    image: "https://cdn.zeqqat.com/blog-authors/profile-picture/gaita.jpg",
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
    ...(a.image ? { image: a.image.startsWith("http") ? a.image : `${SITE_URL}${a.image}` } : {}),
  };
}

// Posts carry this short form: the full Person lives on the profile.
export function authorRef(a: Author) {
  return { "@type": "Person", "@id": authorId(a), name: a.name, url: `${SITE_URL}${authorPath(a)}` };
}
