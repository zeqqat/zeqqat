import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { LOGO_SIZES as SIZES, LOGO_VARIANTS as VARIANTS, logoPng, logoSvg } from "../../../lib/logos";
import { pageMeta } from "../../../lib/seo";

const meta = pageMeta({
  title: "Logos",
  description: "Zeqqat's logo as SVG and PNG in every common size, free to download and use when you write about Zeqqat.",
  path: "/i/logo",
});
// The JSON list sits beside the RSS feed in the page's head, so an agent
// reading the page finds it without parsing the cards.
export const metadata: Metadata = {
  ...meta,
  alternates: { ...meta.alternates, types: { ...meta.alternates?.types, "application/json": [{ url: "/i/logo.json", title: "Zeqqat logos" }] } },
};

// Zeqqat's logo, for anyone who needs it: agents' "add a server" forms
// (ChatGPT only shows an icon uploaded there), directories, posts. Every file
// is static in public/i/logo with a stable address; the list lives in
// lib/logos.ts, and agents get it as JSON at /i/logo.json (linked in the
// page's head and from /llms.txt).
export default function Logos() {
  return (
    <div className="zq">
      <SiteHeader />
      <main className="zq-body zq-logos">
        <h1 className="zq-h">
          Logos<span className="dot">.</span>
        </h1>
        <p className="zq-sub">
          Click a size to download it. Agents: every file is listed in <a href="/i/logo.json">/i/logo.json</a>.
        </p>
        <p className="zq-sub">
          Use them when you write about Zeqqat, link to it, or add it to an app that asks for an icon. ChatGPT only shows the icon you
          upload when you add a custom MCP server, so take a square PNG at 256 px for that. Use the SVG wherever it is accepted, since
          it stays sharp at any size. Pick the version that stands out on your background, and keep its colors and shape as they are.
        </p>
        <p className="zq-sub">
          Writing about Zeqqat? It is one connection from your AI to your apps, free and open source. The <a href="/i/docs">docs</a> say what it does, and the
          code is on <a href="https://github.com/zeqqat/zeqqat" rel="noreferrer noopener">GitHub</a>.
        </p>
        <div className="zq-logo-grid">
          {VARIANTS.map((v) => (
            <section key={v.id} className="zq-logo-card">
              <div className={`zq-logo-preview zq-logo-${v.bg}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoSvg(v.id)} alt={`Zeqqat logo, ${v.name.toLowerCase()}`} width={96} height={96} />
              </div>
              <div className="zq-logo-meta">
                <b>{v.name}</b>
                <small>{v.use}</small>
              </div>
              <div className="zq-logo-sizes">
                <a href={logoSvg(v.id)} download={`zeqqat-${v.id}.svg`} title={`https://zeqqat.com/i/logo/zeqqat-${v.id}.svg`}>
                  SVG
                </a>
                {SIZES.map((s) => (
                  <a
                    key={s}
                    href={logoPng(v.id, s)}
                    download={`zeqqat-${v.id}-${s}.png`}
                    title={`https://zeqqat.com/i/logo/zeqqat-${v.id}-${s}.png`}
                  >
                    {s}
                  </a>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
