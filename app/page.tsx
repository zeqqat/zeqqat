import Link from "next/link";
import { redirect } from "next/navigation";
import { CopyButton } from "../components/CopyButton";
import { AI_STEPS, GIVE_AIS, MCP_URL, SiteFrame } from "../components/ipages/Frame";
import { Benefits } from "../components/ipages/Benefits";
import { GiveBox } from "../components/ipages/GiveToAi";
import { GatewayDiagram } from "../components/ipages/GatewayDiagram";
import { GRID_APPS } from "../lib/app-grid";
import { edition } from "../lib/edition";
import { connectPrompt, DIAGRAM_GROUPS } from "../lib/ipages";
import { pageMeta, SITE_URL } from "../lib/seo";
import { getServerSession } from "../lib/session";
import { catalogToolCount } from "../lib/tool-count";
import { homePathFor } from "../lib/workspace";
import "./i/(site)/site.css";

// The landing page, built like Monid's and treg's: one line to give your
// AI, the picture of what sits where, how it works, adding your apps, the
// ways to connect, questions, and one last way in. No app is singled out: the
// picture shows every one people can connect (lib/app-grid.ts).
// Every line describes what Zeqqat does today.

const DESCRIPTION =
  "One connection from your AI to your apps. Connect Claude, ChatGPT or Cursor once. Zeqqat holds your app keys, limits what each AI may do and logs every call.";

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
    q: "What does one connection mean?",
    intro:
      "Your AI connects to one address, Zeqqat, and reaches all your apps through it. Zeqqat holds the keys, decides what each AI may do, and logs every call. An MCP server only gives the AI tools; Zeqqat adds the control around them.",
    points: [] as string[],
  },
  {
    q: "Which apps can I connect?",
    intro:
      "Any app that publishes an OpenAPI 3 spec of its API. Give Zeqqat the link to the spec, or ask your AI to add it, then connect your copy of the app with its address and a key.",
    points: [] as string[],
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

export default async function LandingPage() {
  // The landing page sells zeqqat.com. A self-hosted install opens straight
  // on sign-in, which takes signed-in people to their account page.
  if (edition() === "self-hosted") redirect("/signin");

  const session = await getServerSession();
  const dashboard = session?.user ? await homePathFor(session.user.id) : null;

  const tools = await catalogToolCount();
  const prompt = connectPrompt(MCP_URL);
  // The picture: your AIs, Zeqqat in the middle, the apps you can connect.
  const diagram = <GatewayDiagram groups={DIAGRAM_GROUPS} apps={GRID_APPS} addHref="#apps" />;

  return (
    <SiteFrame home={{ dashboard }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify([...JSON_LD, FAQ_LD]).replace(/</g, "\\u003c") }}
      />
      <div className="ip-wide lp">
        {/* Hero: one line to give your AI. */}
        <section className="lp-hero">
          {tools !== null && (
            <p className="lp-badge">
              <span className="lp-live" aria-hidden="true" />
              {tools.toLocaleString("en-US")} tools
            </p>
          )}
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

        {/* Adding apps. */}
        <section className="ip-section" id="apps">
          <h2 className="ip-h2">Connect your apps</h2>
          <div className="lp-apps">
            <div className="lp-app lp-app-add">
              <span className="lp-plus" aria-hidden="true">
                +
              </span>
              <span className="lp-app-main">
                <b>Any app with an OpenAPI spec</b>
                <small>Paste the link to its spec, or ask your AI to add it. Every tool is marked by what it does, and deletes start off.</small>
              </span>
              <span className="lp-kinds">
                <span className="ip-kind ip-kind-read">read</span>
                <span className="ip-kind ip-kind-create">create</span>
                <span className="ip-kind ip-kind-edit">edit</span>
                <span className="ip-kind ip-kind-delete">delete</span>
              </span>
            </div>
          </div>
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
              <Link href={AI_STEPS} className="ip-link">
                Steps for your AI →
              </Link>
            </div>
            <div className="lp-card">
              <h3>Self-host</h3>
              <p>Run your own Zeqqat on your server. Same app, your data.</p>
              <Link href="/i/docs/self-host" className="ip-link">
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
          <p className="ip-lede ip-center">Open source. Your AI signs you in and sets things up with you.</p>
          <GiveBox prompt={prompt} ais={GIVE_AIS} place="bottom" />
          <p className="lp-or">
            <a href="https://github.com/zeqqat/zeqqat">Star it on GitHub →</a>
          </p>
        </section>
      </div>
    </SiteFrame>
  );
}
