import type { Metadata } from "next";
import Link from "next/link";
import { ConnectTabs } from "@/components/ipages/Connect";
import { AddOpenship, AppKindTable, Faq } from "@/components/ipages/AppSteps";
import { Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { OPENSHIP_EXAMPLES } from "@/lib/app-ipages";
import { appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Openship MCP server: deploy and roll back from Claude | Zeqqat",
  absolute: true,
  description:
    "Connect your Openship to Claude, ChatGPT or Cursor through Zeqqat. Deploy, read logs, roll back, add domains and install apps by asking, with deletes off until you allow them.",
  path: "/i/mcp-servers/openship",
});

const MCP_URL = `${SITE_URL}/mcp`;

const FAQ: [string, string][] = [
  [
    "Does Openship have its own MCP server?",
    "Yes, and it's a good one. It's built in at /api/mcp, takes a sign-in or an access token, and Openship has a plugin for Claude Code and Codex. Zeqqat connects to that same server and puts it next to your other apps, so your AI signs in once and one set of rules and one activity log cover all of them.",
  ],
  [
    "Does it work with Openship Cloud?",
    "It should: use https://api.openship.io as the address, the one Openship documents for its cloud. We tested Zeqqat against a self-hosted Openship 2.1.2, so tell us if anything is off on the cloud.",
  ],
  [
    "Can my AI delete a project or a server in Openship?",
    "Not unless you allow it. Deleting is a delete tool, and so are running a command on a server, handing out credentials and approving code to run. Delete is off on a new MCP URL, and a blocked call never reaches Openship. What your sign-in or token may do in Openship still applies on top.",
  ],
  [
    "Does my AI see my Openship token?",
    "No. You give the token to Zeqqat, or sign in, and Zeqqat stores it encrypted and adds it to each request itself. Your AI signs in to Zeqqat instead. Secret values in what Openship sends back are hidden too.",
  ],
  [
    "Why does my AI see fewer tools than the table shows?",
    "Openship checks every call against your role and your token, so a read-only token can only read. Some tools work only on a self-hosted Openship, not on its cloud. When Openship refuses a call, Zeqqat tells your AI why.",
  ],
  ["Which AIs work with it?", "Any AI that can add a remote MCP server: Claude, Claude Code, ChatGPT, Cursor, Gemini, Perplexity and others."],
];

export default function OpenshipMcpPage() {
  const c = appCatalog("openship");
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "Openship MCP server", path: "/i/mcp-servers/openship" }])} />
      <p className="ip-kicker">MCP servers › Openship</p>
      <div className="ip-title-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logos/openship.png" alt="" className="ip-title-logo" />
        <h1 className="ip-h1">Openship MCP: ship and fix your apps by asking your AI</h1>
      </div>
      <p className="ip-lede">
        Openship is an open source platform that builds and runs your apps on your own server or on its cloud. Connect it to Claude, ChatGPT or
        Cursor through Zeqqat and ask your AI to deploy, read logs, roll back or install an app, with deletes off until you turn them on.
      </p>

      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">1. Connect your AI</h2>
          <ConnectTabs mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL, "Openship")} />
          <p className="ip-small">Your AI signs in to Zeqqat once and reaches every app you add.</p>
        </div>
        <div>
          <h2 className="ip-h2">2. Add your Openship</h2>
          <AddOpenship />
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">3. Ask</h2>
        <Examples items={OPENSHIP_EXAMPLES} />
      </section>

      {c && (
        <section className="ip-section">
          <h2 className="ip-h2">Every Openship tool, labeled</h2>
          <p className="ip-sub">
            Zeqqat gives your AI the tools Openship offers to AI agents, found by search. Every tool has a kind, and each MCP URL decides which
            kinds, or which single tools, its agents get.
          </p>
          <AppKindTable
            c={c}
            app="Openship"
            meaning={{
              read: "Reads projects, deployments, logs, domains, servers and backups. Changes nothing.",
              create: "Adds something new, like a project, a domain, a backup schedule or an app from the catalog",
              edit: "Changes something that exists, including deploy, roll back, restart and environment variables",
              delete: "Removes something, runs a command on a server, hands out credentials or approves code to run",
            }}
          />
        </section>
      )}

      <section className="ip-section lp-faq">
        <h2 className="ip-h2">Questions</h2>
        <Faq items={FAQ} />
        <p className="ip-small">
          More: <Link href="/i/blog/mcp-gateways/openship-mcp">Openship&apos;s own MCP server or Zeqqat?</Link> ·{" "}
          <Link href="/i/docs/apps">Apps</Link> · <Link href="/i/docs/permissions">Permissions</Link> ·{" "}
          <a href="https://openship.io/docs/mcp">Openship&apos;s MCP docs</a>
        </p>
      </section>

      <section className="ip-section ip-more">
        <h2>Other apps</h2>
        <ul>
          <li>
            <Link href="/i/mcp-servers/coolify">Coolify MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-servers/dokploy">Dokploy MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-servers/github">GitHub MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-gateway">How one connection works</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
