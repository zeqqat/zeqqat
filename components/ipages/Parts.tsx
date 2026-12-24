import Link from "next/link";
import { AgentPanel } from "../AgentPanel";
import { CopyButton } from "../CopyButton";
import { claudeInstallLink, cursorInstallLink, geminiInstallLink } from "../../lib/agents";
import { AI_PAGES, type AiPage, type Example } from "../../lib/ipages";
import { ConnectTabs } from "./Connect";

// Pieces the /i pages share. Every one gives the reader something to do:
// copy, paste, click, watch.

// Things to ask, each with a Copy button.
export function Examples({ items }: { items: Example[] }) {
  return (
    <ul className="ip-examples">
      {items.map((e) => (
        <li key={e.ask} className="ip-example">
          <div>
            <p className="ip-example-ask">&ldquo;{e.ask}&rdquo;</p>
            <p className="ip-example-does">{e.does}</p>
          </div>
          <div className="ip-example-act">
            <CopyButton text={e.ask} className="ip-copy" track={{ event: "example_copied" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// How to connect one AI to the fixed address: its own steps (the same as
// the dashboard's Connect page), with its install link where it has one.
export function AiSteps({ ai, mcpUrl, prompt }: { ai: AiPage; mcpUrl: string; prompt: string }) {
  return (
    <div className="ip-steps-card">
      {ai.key === "claude" && (
        <a className="ip-btn" href={claudeInstallLink(mcpUrl)} target="_blank" rel="noreferrer">
          Add to Claude
        </a>
      )}
      {ai.key === "cursor" && (
        <a className="ip-btn" href={cursorInstallLink(mcpUrl)}>
          Add to Cursor
        </a>
      )}
      {ai.key === "gemini" && (
        <a className="ip-btn" href={geminiInstallLink(mcpUrl)} target="_blank" rel="noreferrer">
          Add to Gemini
        </a>
      )}
      <AgentPanel agent={ai.key} mcpUrl={mcpUrl} />
      <p className="ip-small">Or paste this into {ai.name} and let it set itself up:</p>
      <ConnectTabs mcpUrl={mcpUrl} prompt={prompt} />
    </div>
  );
}

// Every AI with a page, as small logo chips. `href` builds each one's link.
export function AiChips({ href, except }: { href: (a: AiPage) => string; except?: string }) {
  return (
    <div className="ip-chips">
      {AI_PAGES.filter((a) => a.slug !== except).map((a) => (
        <Link key={a.slug} href={href(a)} className="ip-chip">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.logo} alt="" />
          {a.name}
        </Link>
      ))}
    </div>
  );
}

export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export function crumbs(site: string, items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${site}${it.path}` })),
  };
}
