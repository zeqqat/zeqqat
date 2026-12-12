import { redirect } from "next/navigation";
import { edition } from "../lib/edition";
import { AgentRotator } from "../components/AgentRotator";
import { SITE_LINKS, SiteFooter, SiteHeader } from "../components/SiteChrome";
import { REPLAYS } from "../lib/demo-replays";
import { pageMeta, SITE_URL } from "../lib/seo";

const DESCRIPTION =
  "Talk to your Dokploy. Tell Claude, ChatGPT or Grok what you want and it deploys, reads logs and fixes your apps. Your secrets stay hidden from the AI, it can't delete unless you allow it, and every call is logged.";

export const metadata = pageMeta({
  title: "Zeqqat: the MCP gateway for Dokploy",
  absolute: true,
  description: DESCRIPTION,
  path: "/",
});

// What Zeqqat is, in the form search engines read: a free, open source
// developer tool, and who publishes it.
const JSON_LD = [
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Zeqqat",
    url: SITE_URL,
    description: DESCRIPTION,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Any",
    license: "https://www.apache.org/licenses/LICENSE-2.0",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    codeRepository: "https://github.com/zeqqat/zeqqat",
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Zeqqat",
    url: SITE_URL,
    logo: `${SITE_URL}/apple-icon.png`,
    sameAs: ["https://github.com/zeqqat/zeqqat"],
  },
];

// Each line must stay true for every new user by default (delete is off
// until the owner allows it).
const PROOF = [
  "Secrets stay hidden from the AI",
  "Can't delete unless you allow it",
  "Every call is logged",
];

// Questions people ask about Zeqqat, answered at the bottom of the page.
// Also sent to search engines as FAQPage data, so keep the text plain.
const FAQ = [
  {
    q: "How is Zeqqat different from Dokploy's official MCP?",
    intro:
      "Dokploy's official MCP is an MCP server. Zeqqat is an MCP gateway. It isn't trying to replace the MCP server. It adds the layer of control that a server on its own doesn't have. These are the things the official MCP server lacks:",
    points: [
      "You can't see what the AI did. Zeqqat logs every call: which AI made it, why, and what came back.",
      "You can't block deletes. The AI can do whatever your API key can do. In Zeqqat deletes are blocked by default, and you choose what each connection can read, create, edit or delete.",
      "Your API key sits in the MCP server's config, usually on your machine. In Zeqqat it's stored encrypted, and the AI client signs in with OAuth.",
      "It hides secrets, but then the AI can't use them. Zeqqat gives the AI a placeholder, so it can set a database password in your app without ever seeing it.",
      "It loads several hundred tools by default, which fills up the AI's context. Zeqqat prevents that context bloat by loading tools only as they're needed.",
    ],
  },
];

const FAQ_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: {
      "@type": "Answer",
      text: [f.intro, ...f.points.map((p, i) => `${i + 1}. ${p}`)].join(" "),
    },
  })),
};

export default function LandingPage() {
  // The landing page sells zeqqat.com. A self-hosted install opens straight
  // on sign-in, which takes signed-in people to their account page.
  if (edition() === "self-hosted") redirect("/signin");

  return (
    <div className="zq">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify([...JSON_LD, FAQ_LD]).replace(/</g, "\\u003c") }}
      />
      <SiteHeader />

      <div className="zq-mid">
        <main className="zq-in">
          <p className="zq-hero-label">The MCP gateway for Dokploy</p>
          <h1 className="zq-mark">
            Talk to your
            <br />
            <span className="zq-hero-brand">
              <span
                className="zq-mono-logo"
                style={{ maskImage: "url(/logos/dokploy.svg)", WebkitMaskImage: "url(/logos/dokploy.svg)" }}
                aria-hidden="true"
              />
              Dokploy
            </span>
            <span className="dot">.</span>
          </h1>
          <p className="zq-tagline">
            <AgentRotator /> It deploys, reads logs and fixes your apps.
          </p>

          <div className="zq-hero-cta">
            <a className="zq-hero-btn" href={SITE_LINKS.signup}>
              Connect your Dokploy <span aria-hidden="true">&rarr;</span>
            </a>
            <p className="zq-hero-alt">
              Prefer your own server? <a href={SITE_LINKS.selfHost}>Self-host it</a>
            </p>
          </div>

          {/* What people actually ask, in their own words (from Dokploy's support
              forum). Each opens a replay of the answer (/demo/<slug>). */}
          <p className="zq-hero-asks-label">See it in action. Tap a question.</p>
          <ul className="zq-hero-asks" aria-label="Things you can ask">
            {REPLAYS.map((r) => (
              <li key={r.slug}>
                <a href={`/demo/${r.slug}`}>
                  <span>{r.ask}</span>
                  <span className="zq-hero-ask-go">See the answer</span>
                </a>
              </li>
            ))}
          </ul>

          {/* After the demo: the three things that make it safe. */}
          <ul className="zq-hero-proof">
            {PROOF.map((line) => (
              <li key={line}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M3 8.5l3.2 3.2L13 4.8" />
                </svg>
                {line}
              </li>
            ))}
          </ul>

          <section className="zq-faq" aria-labelledby="zq-faq-title">
            <h2 id="zq-faq-title" className="zq-faq-title">
              Questions
            </h2>
            {FAQ.map((f) => (
              <details key={f.q} className="zq-faq-item" open>
                <summary>{f.q}</summary>
                <div className="zq-faq-answer">
                  <p>{f.intro}</p>
                  <ol>
                    {f.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ol>
                </div>
              </details>
            ))}
          </section>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
