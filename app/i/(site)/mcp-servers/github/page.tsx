import type { Metadata } from "next";
import Link from "next/link";
import { ConnectTabs } from "@/components/ipages/Connect";
import { AddGitHub, AppKindTable, Faq } from "@/components/ipages/AppSteps";
import { Examples, JsonLd, crumbs } from "@/components/ipages/Parts";
import { SITE_URL } from "@/lib/blog";
import { GITHUB_EXAMPLES } from "@/lib/app-ipages";
import { appCatalog, connectPrompt } from "@/lib/ipages";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  title: "GitHub MCP server: repos, pull requests and Actions from Claude | Zeqqat",
  absolute: true,
  description:
    "Connect GitHub to Claude, ChatGPT or Cursor through Zeqqat, an MCP gateway. Read CI logs, open pull requests and issues, review code. Only the repositories you pick, deletes off.",
  path: "/i/mcp-servers/github",
});

const MCP_URL = `${SITE_URL}/mcp`;

const FAQ: [string, string][] = [
  [
    "Doesn't GitHub have its own MCP server?",
    "Yes. GitHub runs one at api.githubcopilot.com/mcp and offers a local one too. Zeqqat is different in three ways: it gives your AI every endpoint in GitHub's REST API, found by search; it sits behind the same MCP URL as your other apps; and its delete tools are off until you turn them on.",
  ],
  [
    "Which repositories can my AI reach?",
    "Only the ones you choose when you install the Zeqqat app on GitHub: all of them, or a list. You can change the list in GitHub's settings at any time.",
  ],
  [
    "What can it change?",
    "The Zeqqat GitHub App asks for read and write on contents, issues and pull requests, and read on Actions and checks. So your AI can open a branch, commit a fix, open a pull request or an issue, and read CI logs. GitHub itself refuses anything outside those, like changing repository settings.",
  ],
  [
    "Can my AI delete a repository or a branch?",
    "Not unless you allow it. Deleting is a delete tool, and delete is off on a new MCP URL. Merging a pull request is an edit tool, so you can turn edit off for an AI that should only read and comment.",
  ],
  [
    "Does my AI see a GitHub token?",
    "No. GitHub gives the token to Zeqqat, which stores it encrypted and adds it to each request itself. Your AI signs in to Zeqqat instead.",
  ],
  ["Which AIs work with it?", "Any AI that can add a remote MCP server: Claude, Claude Code, ChatGPT, Cursor, Gemini, Perplexity and others."],
];

export default function GitHubMcpPage() {
  const c = appCatalog("github");
  return (
    <div className="ip-wide">
      <JsonLd data={crumbs(SITE_URL, [{ name: "GitHub MCP server", path: "/i/mcp-servers/github" }])} />
      <p className="ip-kicker">MCP servers › GitHub</p>
      <div className="ip-title-row">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logos/github.svg" alt="" className="ip-title-logo" />
        <h1 className="ip-h1">GitHub MCP: your repositories, pull requests and CI, by asking your AI</h1>
      </div>
      <p className="ip-lede">
        Connect GitHub to Claude, ChatGPT or Cursor through Zeqqat, an MCP gateway. Ask your AI why a build failed, to open a pull request with
        a fix, or to review one, on the repositories you pick, with deletes off until you turn them on.
      </p>

      <section className="ip-section ip-two">
        <div>
          <h2 className="ip-h2">1. Connect your AI</h2>
          <ConnectTabs mcpUrl={MCP_URL} prompt={connectPrompt(MCP_URL, "GitHub")} />
          <p className="ip-small">Your AI signs in to Zeqqat once and reaches every app you add.</p>
        </div>
        <div>
          <h2 className="ip-h2">2. Add GitHub</h2>
          <AddGitHub />
        </div>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">3. Ask</h2>
        <Examples items={GITHUB_EXAMPLES} />
      </section>

      {c && (
        <section className="ip-section">
          <h2 className="ip-h2">Every GitHub tool, labeled</h2>
          <p className="ip-sub">
            Zeqqat gives your AI all of GitHub&apos;s REST API, found by search. Every tool has a kind, and each MCP URL decides which kinds, or
            which single tools, its agents get. What the Zeqqat app may touch on GitHub still limits them.
          </p>
          <AppKindTable
            c={c}
            app="GitHub"
            meaning={{
              read: "Reads code, issues, pull requests, workflow runs, logs and checks. Changes nothing.",
              create: "Adds something new, like a branch, an issue, a pull request, a comment or a review",
              edit: "Changes something that exists, including commits to a file and merging a pull request",
              delete: "Removes a branch, a file, a comment, a release or a repository",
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
        <h2>Read more</h2>
        <ul>
          <li>
            <Link href="/i/blog/ask-your-ai/github-actions-failed-ask-claude">I connected Claude to GitHub and asked why my CI failed</Link>
          </li>
        </ul>
      </section>

      <section className="ip-section ip-more">
        <h2>Other apps</h2>
        <ul>
          <li>
            <Link href="/i/mcp-servers/dokploy">Dokploy MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-servers/coolify">Coolify MCP server</Link>
          </li>
          <li>
            <Link href="/i/mcp-servers/openship">Openship MCP server</Link>
          </li>
          <li>
            <Link href="/i/blog/mcp-gateways/github-mcp">GitHub MCP: GitHub&apos;s server or a gateway?</Link>
          </li>
          <li>
            <Link href="/i/mcp-gateway">How the MCP gateway works</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
