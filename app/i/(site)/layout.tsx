import localFont from "next/font/local";
import Link from "next/link";
import { headers } from "next/headers";
import { ThemeToggle } from "../../../components/ThemeToggle";
import { PATH_HEADER } from "../../../lib/workspace";
import "./site.css";

// The public /i pages: the MCP gateway and MCP server pages and the blog.
// One header and footer for all of them, styled like the blog
// (app/i/(site)/site.css).
const body = localFont({
  src: [
    { path: "../../fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "../../fonts/ibm-plex-sans-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-body",
  display: "swap",
});

// "/i/mcp-gateway/claude" → "/ mcp-gateway / claude", each part a link.
function Trail({ path }: { path: string }) {
  const parts = path.split("?")[0].split("/").filter(Boolean).slice(1);
  return (
    <>
      {parts.map((p, i) => {
        const href = `/i/${parts.slice(0, i + 1).join("/")}`;
        return i === parts.length - 1 ? (
          <span key={href} className="bl-section">
            / {p}
          </span>
        ) : (
          <Link key={href} href={href} className="bl-section">
            / {p}
          </Link>
        );
      })}
    </>
  );
}

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const path = (await headers()).get(PATH_HEADER) ?? "";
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
          <Trail path={path} />
        </div>
        <nav className="bl-nav">
          <Link href="/i/blog" className="bl-top-link">
            Blog
          </Link>
          <a href="https://github.com/zeqqat/zeqqat" className="bl-top-link bl-wide-only">
            GitHub
          </a>
          <Link href="/signin" className="bl-top-link">
            Sign in
          </Link>
          <ThemeToggle />
        </nav>
      </header>
      <main className="bl-main">{children}</main>
      <footer className="bl-foot">
        <span>© {new Date().getFullYear()} Zeqqat</span>
        <span className="bl-foot-links">
          <Link href="/i/mcp-gateway">MCP gateway</Link>
          <Link href="/i/mcp-servers">MCP servers</Link>
          <Link href="/i/blog">Blog</Link>
          <Link href="/about">About</Link>
        </span>
      </footer>
    </div>
  );
}
