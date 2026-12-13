import Link from "next/link";
import { headers } from "next/headers";
import { SiteFrame } from "../../../components/ipages/Frame";
import { PATH_HEADER } from "../../../lib/workspace";
import "./site.css";

// The public /i pages: the MCP gateway and MCP server pages and the blog,
// in the site frame the landing page also uses (app/i/(site)/site.css).

// "/i/mcp-gateway/claude" → "/ mcp-gateway / claude", each part a link.
function Trail({ path }: { path: string }) {
  const parts = path.split("?")[0].split("/").filter(Boolean).slice(1);
  return (
    <>
      {parts.map((p, i) => {
        const prefix = `/i/${parts.slice(0, i + 1).join("/")}`;
        const href = prefix === "/i/mcp-servers" ? "/i/mcp-servers/dokploy" : prefix;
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
  return <SiteFrame trail={<Trail path={path} />}>{children}</SiteFrame>;
}
