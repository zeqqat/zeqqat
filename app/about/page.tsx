import type { Metadata } from "next";
import { SiteFrame } from "../../components/ipages/Frame";
import { SITE_LINKS } from "../../components/SiteChrome";
import { pageMeta, SITE_URL } from "../../lib/seo";
import { DEFAULT_AUTHOR, authorId, authorPath } from "../../lib/authors";
import "../i/(site)/site.css";

export const metadata: Metadata = pageMeta({
  title: "About",
  description: "Zeqqat is built by Gaita. He writes the blog, mostly from what he did on his own Dokploy server.",
  path: "/about",
});

// Who is behind Zeqqat. Search engines and readers both look for a real
// person behind a product and its posts; blog bylines link here.
// Public copy rule: say what he builds, never "founder", "solo" or where he
// lives, and never promise features Zeqqat doesn't have today.
export default function About() {
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": authorId(DEFAULT_AUTHOR),
    name: "Gaita",
    url: `${SITE_URL}${authorPath(DEFAULT_AUTHOR)}`,
    sameAs: [`${SITE_URL}/about`, ...DEFAULT_AUTHOR.links.map((l) => l.href)],
    worksFor: { "@type": "Organization", name: "Zeqqat", url: SITE_URL },
  };
  return (
    <SiteFrame>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(person).replace(/</g, "\\u003c") }}
      />
      <article className="bl-col">
        <p className="bl-kicker">About</p>
        <h1 className="bl-h1">I&rsquo;m Gaita, building Zeqqat.</h1>
        <p className="bl-lede">
          Zeqqat is the MCP gateway for Dokploy. You connect your Dokploy once, and Claude or any other agent can run it for you,
          with permissions you set and without ever seeing your secrets.
        </p>
        <div className="bl-prose">
          <h2>What Zeqqat does</h2>
          <p>
            A Dokploy API key can do everything you can: deploy, change env vars, delete a database. If you hand that key to an AI
            agent, the only limit is what the agent decides to do. Zeqqat keeps the key instead. The agent signs in to Zeqqat, asks
            for what it needs, and Zeqqat makes the call.
          </p>
          <p>
            On the way, Zeqqat checks the call against the permissions you set, replaces secrets with handles the agent can use but
            not read, and writes the request down with the reason the agent gave. You can read all of it on the Activity page.
          </p>
          <h2>How it is built</h2>
          <p>
            Zeqqat is a Next.js app with a Postgres database, in one container. It speaks MCP with OAuth sign-in, so Claude, ChatGPT,
            Cursor and other clients connect to it the same way. It includes all of Dokploy&rsquo;s API and adds its own rules for
            Dokploy, such as plain words for deploy status and shorter results for long lists. Other apps can be added from their
            OpenAPI spec. The <a href="/i/docs">docs</a> explain each part.
          </p>
          <h2>Cloud or your own server</h2>
          <p>
            You can use zeqqat.com with nothing to install, or <a href="/i/docs/self-host">run Zeqqat on your own Dokploy</a>, where
            your keys stay on your server. Both are free and have the same features.
          </p>
          <h2>The blog</h2>
          <p>
            I write every post on the <a href={SITE_LINKS.blog}>blog</a> (<a href={authorPath(DEFAULT_AUTHOR)}>my author page</a>). Most of them are things I did on my own Dokploy server, with
            the real numbers.
          </p>
          <h2>The code</h2>
          <p>
            Zeqqat is free and open source. Self-host it or use zeqqat.com. The code is on{" "}
            <a href={SITE_LINKS.github} rel="noreferrer noopener">GitHub</a>.
          </p>
          <h2>Talk to me</h2>
          <ul>
            {SITE_LINKS.discord ? (
              <li>
                <a href={SITE_LINKS.discord} rel="noreferrer noopener">Discord</a>, where I answer questions about Zeqqat and Dokploy.
              </li>
            ) : null}
            <li>
              <a href={SITE_LINKS.x} rel="noreferrer noopener">X</a>, for what I ship.
            </li>
          </ul>
        </div>
      </article>
    </SiteFrame>
  );
}
