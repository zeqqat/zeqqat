import type { Metadata } from "next";
import Link from "next/link";
import { ConnectTabs } from "@/components/ipages/Connect";
import { AddCoolify, AppKindTable, Faq } from "@/components/ipages/AppSteps";
import { Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { COOLIFY_EXAMPLES } from "@/lib/app-ipages";
import { appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "Coolify MCP server: deploy and fix apps from Claude | Zeqqat",
  absolute: true,
  description:
    "Connect your Coolify to Claude, ChatGPT or Cursor through Zeqqat. Deploy, read logs, change environment variables and check backups by asking. Your Coolify token stays hidden.",
  path: "/i/mcp-servers/coolify",
});

const MCP_URL = `${SITE_URL}/mcp`;

const FAQ: [string, string][] = [
  [
    "Does Coolify have its own MCP server?",
    "Yes. Recent Coolify versions serve one at /mcp, which you turn on in a self-hosted Coolify, and it uses your API token's permissions. Zeqqat takes a different route: it calls Coolify's API with your token, so your AI gets every endpoint Coolify documents, found by search, next to your other apps, and the token never reaches the AI.",
  ],
  [
    "Does it work with Coolify Cloud?",
    "Yes. Paste https://app.coolify.io as the address, or your own domain for a self-hosted Coolify.",
  ],
  [
    "Can my AI delete an app or a server in Coolify?",
    "Not unless you allow it. Deleting an app, a database, a server or a variable is a delete tool, and delete is off on a new MCP URL. A blocked call never reaches Coolify. Your token's own permissions in Coolify still apply on top.",
  ],
  [
    "Does my AI see my Coolify token?",
    "No. You give the token to Zeqqat, which stores it encrypted and adds it to each request itself. Your AI signs in to Zeqqat instead.",
  ],
  [
    "Why is deploy an edit tool?",
    "Deploy, start, stop and restart change what is running but don't add or remove anything, so they are edit. If you want an AI that can read but not redeploy, turn edit off on its MCP URL.",
  ],
  ["Which AIs work with it?", "Any AI that can add a remote MCP server: Claude, Claude Code, ChatGPT, Cursor, Gemini, Perplexity and others."],
];

export default function CoolifyMcpPage() {
  const c = appCatalog("coolify");
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "Coolify MCP server", path: "/i/mcp-servers/coolify" }])} />
      <p className="ip-kicker">MCP servers › Coolify</p>
      <div className="ip-title-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logos/coolify-app.svg" alt="" className="ip-title-logo" />
        <h1 className="ip-h1">Coolify MCP: run your Coolify by asking your AI</h1>
      </div>
      <p className="ip-lede">
        Coolify is an open source platform for running apps and databases on your own servers. Connect it to Claude, ChatGPT or Cursor through
        Zeqqat and ask your AI to deploy, read logs, change variables or check backups, with deletes off until you turn them on.
      </p>

      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">1. Connect your AI</h2>
          <ConnectTabs mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL, "Coolify")} />
          <p className="ip-small">Your AI signs in to Zeqqat once and reaches every app you add.</p>
        </div>
        <div>
          <h2 className="ip-h2">2. Add your Coolify</h2>
          <AddCoolify />
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">3. Ask</h2>
        <Examples items={COOLIFY_EXAMPLES} />
      </section>

      {c && (
        <section className="ip-section">
          <h2 className="ip-h2">Every Coolify tool, labeled</h2>
          <p className="ip-sub">
            Zeqqat gives your AI all of Coolify&apos;s API, found by search. Every tool has a kind, and each MCP URL decides which kinds, or which
            single tools, its agents get.
          </p>
          <AppKindTable
            c={c}
            app="Coolify"
            meaning={{
              read: "Reads apps, databases, servers, deployments, logs and settings. Changes nothing.",
              create: "Adds something new, like an app, a database, a variable or a backup",
              edit: "Changes something that exists, including deploy, start, stop and restart",
              delete: "Removes an app, a database, a server, a variable or a backup",
            }}
          />
        </section>
      )}

      <section className="ip-section lp-faq">
        <h2 className="ip-h2">Questions</h2>
        <Faq items={FAQ} />
        <p className="ip-small">
          More in the docs: <Link href="/i/docs/get-started">Get started</Link> · <Link href="/i/docs/apps">Apps</Link> ·{" "}
          <Link href="/i/docs/permissions">Permissions</Link>
        </p>
      </section>

      <section className="ip-section ip-more">
        <h2>Other apps</h2>
        <ul>
          <li>
            <Link href="/i/mcp-servers/dokploy">Dokploy MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-servers/openship">Openship MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-servers/umami">Umami MCP server: a self-hosted Google Analytics MCP</Link>
          </li>
          <li>
            <Link href="/i/docs/self-host-coolify">Self-host Zeqqat on your Coolify</Link>
          </li>
          <li>
            <Link href="/i/blog/alternatives/coolify-vs-dokploy">Coolify vs Dokploy</Link>
          </li>
          <li>
            <Link href="/i/mcp-gateway">How one connection works</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
