import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "../../../components/SiteChrome";
import { pageMeta } from "../../../lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Logos",
  description: "Zeqqat's logo as SVG and PNG in every common size, ready to download.",
  path: "/i/logo",
});

// Zeqqat's logo, for anyone who needs it: agents' "add a server" forms
// (ChatGPT only shows an icon uploaded there), directories, posts. Every file
// is static in public/i/logo, so each size has a stable address to link to
// (https://zeqqat.com/i/logo/zeqqat-square-256.png). The PNGs are rendered
// from the SVGs with rsvg-convert; regenerate them when the logo changes.
const VARIANTS = [
  { id: "square", name: "Square", use: "Full-bleed square, for apps that round the corners themselves (ChatGPT, Claude)", bg: "plain" },
  { id: "rounded", name: "Rounded", use: "Corners already rounded, for pages and posts", bg: "plain" },
  { id: "mark", name: "Mark", use: "The Z alone on a clear background, for light backgrounds", bg: "light" },
  { id: "mark-white", name: "White mark", use: "The Z alone in white, for dark backgrounds", bg: "dark" },
] as const;

const SIZES = [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024];

export default function Logos() {
  return (
    <div className="zq">
      <SiteHeader />
      <main className="zq-body zq-logos">
        <h1 className="zq-h">
          Logos<span className="dot">.</span>
        </h1>
        <p className="zq-sub">Click a size to download it.</p>
        <div className="zq-logo-grid">
          {VARIANTS.map((v) => (
            <section key={v.id} className="zq-logo-card">
              <div className={`zq-logo-preview zq-logo-${v.bg}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/i/logo/zeqqat-${v.id}.svg`} alt={`Zeqqat logo, ${v.name.toLowerCase()}`} width={96} height={96} />
              </div>
              <div className="zq-logo-meta">
                <b>{v.name}</b>
                <small>{v.use}</small>
              </div>
              <div className="zq-logo-sizes">
                <a href={`/i/logo/zeqqat-${v.id}.svg`} download={`zeqqat-${v.id}.svg`} title={`https://zeqqat.com/i/logo/zeqqat-${v.id}.svg`}>
                  SVG
                </a>
                {SIZES.map((s) => (
                  <a
                    key={s}
                    href={`/i/logo/zeqqat-${v.id}-${s}.png`}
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
