import localFont from "next/font/local";
import Link from "next/link";
import { ThemeToggle } from "../ThemeToggle";
import { edition } from "../../lib/edition";
import { AI_PAGES, connectPrompt } from "../../lib/ipages";
import { SITE_URL } from "../../lib/seo";
import { GetStarted, type GiveAi } from "./GiveToAi";

export const MCP_URL = `${SITE_URL}/mcp`;
export const GIVE_AIS: GiveAi[] = AI_PAGES.slice(0, 7).map((a) => ({ name: a.name, logo: a.logo, href: `/i/mcp-servers/dokploy/${a.slug}` }));

// The public site's frame (header and footer), shared by the landing page
// and the /i pages, styled by app/i/(site)/site.css.
const body = localFont({
  src: [
    { path: "../../app/fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../../app/fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "../../app/fonts/ibm-plex-sans-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-body",
  display: "swap",
});

export function SiteFrame({ trail, children }: { trail?: React.ReactNode; children: React.ReactNode }) {
  // A self-hosted install serves only the docs from here (proxy.ts), so it
  // shows no links to zeqqat.com's own pages.
  const cloud = edition() === "cloud";
  return (
    <div className={`bl ${body.variable}`}>
      <header className="bl-top">
        <div className="bl-brand">
          <Link href="/" className="bl-home" aria-label="Zeqqat home">
            <span className="bl-logo" aria-hidden="true">
              Z
            </span>
            <span className="bl-name">Zeqqat</span>
          </Link>
          {trail}
        </div>
        <nav className="bl-nav">
          {cloud && (
            <Link href="/i/mcp-servers/dokploy" className="bl-top-link bl-wide-only">
              Dokploy
            </Link>
          )}
          <Link href="/i/docs" className="bl-top-link">
            Docs
          </Link>
          {cloud && (
            <Link href="/i/blog" className="bl-top-link">
              Blog
            </Link>
          )}
          <a href="https://github.com/zeqqat/zeqqat" className="bl-top-link bl-wide-only">
            GitHub
          </a>
          <Link href="/signin" className="bl-top-link">
            Sign in
          </Link>
          <ThemeToggle />
          {cloud && <GetStarted prompt={connectPrompt(MCP_URL)} ais={GIVE_AIS} mcpUrl={MCP_URL} />}
        </nav>
      </header>
      <main className="bl-main">{children}</main>
      <footer className="bl-foot">
        <span>© {new Date().getFullYear()} Zeqqat · free and open source</span>
        <span className="bl-foot-links">
          <Link href="/i/docs">Docs</Link>
          {cloud && (
            <>
              <Link href="/i/mcp-gateway">MCP gateway</Link>
              <Link href="/i/mcp-servers/dokploy">Dokploy MCP</Link>
              <Link href="/i/blog">Blog</Link>
              <Link href="/releases">Releases</Link>
              <Link href="/about">About</Link>
              <Link href="/i/logo">Logos</Link>
            </>
          )}
        </span>
      </footer>
    </div>
  );
}
