import localFont from "next/font/local";
import Link from "next/link";
import { ThemeToggle } from "../ThemeToggle";
import { edition } from "../../lib/edition";
import { AI_PAGES, connectPrompt } from "../../lib/ipages";
import { SITE_URL } from "../../lib/seo";
import { signedInDashboard } from "../../lib/site-dashboard";
import { GetStarted, type GiveAi } from "./GiveToAi";

export const MCP_URL = `${SITE_URL}/mcp`;
// Each AI's steps, on the page that names no single app.
export const AI_STEPS = "/i/mcp-gateway#ais";
export const GIVE_AIS: GiveAi[] = AI_PAGES.slice(0, 7).map((a) => ({ name: a.name, logo: a.logo, href: AI_STEPS }));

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

// `home` is the landing page: it names no single app. On every page, someone
// signed in gets one way on, to their dashboard.
export async function SiteFrame({
  trail,
  home,
  children,
}: {
  trail?: React.ReactNode;
  home?: { dashboard: string | null };
  children: React.ReactNode;
}) {
  // A self-hosted install serves only the docs from here (proxy.ts), so it
  // shows no links to zeqqat.com's own pages.
  const cloud = edition() === "cloud";
  const dashboard = home ? home.dashboard : await signedInDashboard();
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
          {!dashboard && (
            <Link href="/signin" className="bl-top-link">
              Sign in
            </Link>
          )}
          <ThemeToggle />
          {dashboard ? (
            <Link href={dashboard} className="ip-btn bl-top-btn">
              Go to dashboard
            </Link>
          ) : (
            cloud && <GetStarted prompt={connectPrompt(MCP_URL)} ais={GIVE_AIS} mcpUrl={MCP_URL} />
          )}
        </nav>
      </header>
      <main className="bl-main">{children}</main>
      <footer className="bl-foot">
        <span>© {new Date().getFullYear()} Zeqqat · free and open source</span>
        <span className="bl-foot-links">
          <Link href="/i/docs">Docs</Link>
          {cloud && (
            <>
              <Link href="/i/mcp-gateway">One connection</Link>
              <Link href="/i/why-zeqqat">Why Zeqqat</Link>
              <Link href="/i/who-its-for">Who it&apos;s for</Link>
              <Link href="/i/mcp-servers">MCP servers</Link>
              {!home && <Link href="/i/mcp-servers/dokploy">Dokploy MCP</Link>}
              {!home && <Link href="/i/mcp-servers/umami">Umami MCP</Link>}
              {!home && <Link href="/i/mcp-servers/openseo">OpenSEO MCP</Link>}
              <Link href="/i/blog">Blog</Link>
              <Link href="/releases">Releases</Link>
              <Link href="/about">About</Link>
              <Link href="/i/logo">Logos</Link>
              <Link href="/terms">Terms</Link>
              <Link href="/privacy">Privacy</Link>
            </>
          )}
        </span>
      </footer>
    </div>
  );
}
