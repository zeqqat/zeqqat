import Link from "next/link";
import { redirect } from "next/navigation";
import { CopyButton } from "../components/CopyButton";
import { GIVE_AIS, MCP_URL, SiteFrame } from "../components/ipages/Frame";
import { Benefits } from "../components/ipages/Benefits";
import { GiveBox } from "../components/ipages/GiveToAi";
import { GatewayDiagram } from "../components/ipages/GatewayDiagram";
import { ReplayDemo } from "../components/ipages/ReplayDemo";
import { edition } from "../lib/edition";
import { appCatalog, connectPrompt, DIAGRAM_GROUPS } from "../lib/ipages";
import { pageMeta, SITE_URL } from "../lib/seo";
import "./i/(site)/site.css";

// The landing page, built like Monid's and treg's: one line to give your
// AI, the picture of what sits where, how it works in three cards, the apps,
// the ways to connect, a real replay, questions, and one last way in. Every
// line describes what Zeqqat does today.

const DESCRIPTION =
  "Zeqqat is an open source MCP gateway. Connect Claude, ChatGPT, Cursor or Gemini once. Zeqqat holds your app keys, decides what each AI may read, create, edit or delete, and logs every call.";

export const metadata = pageMeta({
  title: "Zeqqat: one connection from your AI to your apps",
  absolute: true,
  description: DESCRIPTION,
  path: "/",
});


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

const FAQ = [
  {
    q: "What is an MCP gateway?",
    intro:
      "It sits between your AI and your apps. Your AI connects to one address. The gateway holds the keys, decides what each AI may do, and logs every call. An MCP server only gives the AI tools; a gateway adds the control around them.",
    points: [] as string[],
  },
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
  {
    q: "Can I host it myself?",
    intro: "Yes. Zeqqat is open source under Apache 2.0. Use zeqqat.com, or run your own copy on your server.",
    points: [] as string[],
  },
];

const FAQ_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: [f.intro, ...f.points.map((p, i) => `${i + 1}. ${p}`)].join(" ") },
  })),
};

export default function LandingPage() {
  // The landing page sells zeqqat.com. A self-hosted install opens straight
  // on sign-in, which takes signed-in people to their account page.
  if (edition() === "self-hosted") redirect("/signin");

  const prompt = connectPrompt(MCP_URL);
  const dokploy = appCatalog("dokploy");
  // The picture: your AIs, Zeqqat in the middle, your apps.
  const diagram = (
    <GatewayDiagram
      groups={DIAGRAM_GROUPS}
      app={{ name: "Dokploy", logo: "/logos/dokploy-dark.svg", href: "/i/mcp-servers/dokploy", detail: dokploy ? `${dokploy.total} actions` : "" }}
      note={false}
    />
  );

  return (
    <SiteFrame>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify([...JSON_LD, FAQ_LD]).replace(/</g, "\\u003c") }}
      />
      <div className="ip-wide lp">
        {/* Hero: one line to give your AI. */}
        <section className="lp-hero">
          <p className="lp-badge">
            <span className="lp-live" aria-hidden="true" />
            Open source · MCP gateway{dokploy ? ` · ${dokploy.total} Dokploy actions` : ""}
          </p>
          <h1 className="ip-h1 lp-h1">
            One connection from your AI
            <br />
            to your apps<span className="lp-dot">.</span>
          </h1>
          <GiveBox prompt={prompt} ais={GIVE_AIS} place="hero" />
        </section>

        {diagram}

        {/* How it works, three cards. */}
        <section className="ip-section">
          <h2 className="ip-h2 ip-center">Tell your AI what you want. Zeqqat keeps it in bounds.</h2>
          <p className="ip-sub ip-center lp-sub">Connect once. Zeqqat holds the keys, keeps your AI inside the rules you set, and logs every call.</p>
          <Benefits />
        </section>

        {/* The apps you can connect. */}
        <section className="ip-section">
          <div className="lp-head">
            <h2 className="ip-h2">Apps you can connect</h2>
            <Link href="/i/mcp-servers" className="ip-link">
              See all →
            </Link>
          </div>
          <div className="lp-apps">
            <Link href="/i/mcp-servers/dokploy" className="lp-app">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logos/dokploy-dark.svg" alt="" className="ip-tile-img" />
              <span className="lp-app-main">
                <b>Dokploy</b>
                <small>Deploy, read logs, manage databases and domains</small>
              </span>
              {dokploy && (
                <span className="lp-kinds">
                  <span className="ip-kind ip-kind-read">{dokploy.read} read</span>
                  <span className="ip-kind ip-kind-create">{dokploy.create} create</span>
                  <span className="ip-kind ip-kind-edit">{dokploy.edit} edit</span>
                  <span className="ip-kind ip-kind-delete">{dokploy.delete} delete</span>
                </span>
              )}
            </Link>
            <div className="lp-app lp-app-add">
              <span className="lp-plus" aria-hidden="true">
                +
              </span>
              <span className="lp-app-main">
                <b>Missing an app?</b>
                <small>Your AI can add it from the app&apos;s official OpenAPI spec.</small>
              </span>
            </div>
          </div>
        </section>

        {/* Real runs. */}
        <section className="ip-section">
          <h2 className="ip-h2">What it looks like</h2>
          <p className="ip-sub">Real runs through Zeqqat on a real Dokploy, replayed. Only the names are changed.</p>
          <ReplayDemo />
        </section>

        {/* Ways to connect. */}
        <section className="ip-section">
          <h2 className="ip-h2 ip-center">Three ways to connect</h2>
          <div className="lp-how">
            <div className="lp-card">
              <h3>Prompt</h3>
              <p>Paste one line into Claude Code, Cursor or Codex. It sets itself up and asks you to sign in.</p>
              <CopyButton text={prompt} className="ip-copy" track={{ event: "prompt_copied", data: { place: "ways_prompt" } }} />
            </div>
            <div className="lp-card">
              <h3>MCP URL</h3>
              <p>
                Add <code>{MCP_URL}</code> as a connector in Claude, ChatGPT, Gemini or any MCP client.
              </p>
              <Link href="/i/mcp-gateway#ais" className="ip-link">
                Steps for your AI →
              </Link>
            </div>
            <div className="lp-card">
              <h3>Self-host</h3>
              <p>Run your own Zeqqat on your server. Same app, your data.</p>
              <Link href="/docs/self-host" className="ip-link">
                Self-host Zeqqat →
              </Link>
            </div>
          </div>
        </section>

        {/* Questions, also sent to search engines as FAQPage data. */}
        <section className="ip-section lp-faq" aria-labelledby="lp-faq-title">
          <h2 id="lp-faq-title" className="ip-h2">
            Questions
          </h2>
          {FAQ.map((f, i) => (
            <details key={f.q} className="lp-faq-item" open={i === 0}>
              <summary>{f.q}</summary>
              <div className="lp-faq-answer">
                <p>{f.intro}</p>
                {f.points.length > 0 && (
                  <ol>
                    {f.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ol>
                )}
              </div>
            </details>
          ))}
        </section>

        {/* One last way in. */}
        <section className="ip-section lp-end">
          <h2 className="ip-h1 lp-end-h">Connect your AI to your apps.</h2>
          <p className="ip-lede ip-center">Free and open source. Your AI signs you in and sets things up with you.</p>
          <GiveBox prompt={prompt} ais={GIVE_AIS} place="bottom" />
          <p className="lp-or">
            <a href="https://github.com/zeqqat/zeqqat">Star it on GitHub →</a>
          </p>
        </section>
      </div>
    </SiteFrame>
  );
}
