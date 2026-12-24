import Link from "next/link";
import type { AppCatalog } from "../../lib/ipages";

// Step 2 on the app MCP server pages, after connecting the AI, plus the
// pieces those pages share. What the steps say matches lib/app-presets.ts.

function OpenZeqqat() {
  return (
    <div className="ip-row">
      <Link href="/signup" className="ip-btn">
        Open Zeqqat
      </Link>
      <Link href="/i/docs/apps" className="ip-link">
        How apps work in Zeqqat →
      </Link>
    </div>
  );
}

export function AddUmami() {
  return (
    <div className="ip-steps-card">
      <ol className="ip-ol">
        <li>
          In Umami, open <b>Settings → API keys</b> and create a key.
        </li>
        <li>
          In Zeqqat, open <b>Apps</b>, click <b>Add</b> and pick <b>Umami</b>. Paste your Umami&apos;s address (without /api) and the
          key. Zeqqat checks the key before it saves it.
        </li>
        <li>Your connected AI reaches it right away. The key stays encrypted in Zeqqat and never reaches the AI.</li>
      </ol>
      <OpenZeqqat />
    </div>
  );
}

export function AddOpenSeo() {
  return (
    <div className="ip-steps-card">
      <ol className="ip-ol">
        <li>
          In Zeqqat, open <b>Apps</b>, click <b>Add</b> and pick <b>OpenSEO</b>.
        </li>
        <li>
          Sign in with your OpenSEO account, or paste your OpenSEO&apos;s address and an API key from <b>Settings → API keys</b>.
        </li>
        <li>Zeqqat lists every tool your OpenSEO offers and labels each one. Your AI reaches them right away, and never sees the key.</li>
      </ol>
      <OpenZeqqat />
    </div>
  );
}

export function AddCoolify() {
  return (
    <div className="ip-steps-card">
      <ol className="ip-ol">
        <li>
          In Coolify, open <b>Keys &amp; Tokens → API Tokens</b>. If API access is turned off, click <b>Enable API access</b> and set it to
          <b>Enabled</b>. Then create a token with the permissions you want agents to have.
        </li>
        <li>
          In Zeqqat, open <b>Apps</b>, click <b>Add</b> and pick <b>Coolify</b>. Paste your Coolify&apos;s address (without /api/v1) and the
          token. Zeqqat checks it before it saves it.
        </li>
        <li>Your connected AI reaches it right away. The token stays encrypted in Zeqqat and never reaches the AI.</li>
      </ol>
      <OpenZeqqat />
    </div>
  );
}

export function AddOpenship() {
  return (
    <div className="ip-steps-card">
      <ol className="ip-ol">
        <li>
          In Zeqqat, open <b>Apps</b>, click <b>Add</b> and pick <b>Openship</b>. Give it the address you open your Openship at, or{" "}
          <code>https://api.openship.io</code> for Openship Cloud.
        </li>
        <li>
          Sign in with Openship and choose there what it may reach, or paste an access token from <b>Settings → API tokens</b>. Zeqqat checks
          the token before it saves it.
        </li>
        <li>Your connected AI reaches it right away. The token stays encrypted in Zeqqat and never reaches the AI.</li>
      </ol>
      <OpenZeqqat />
    </div>
  );
}

export function AddPostHog() {
  return (
    <div className="ip-steps-card">
      <ol className="ip-ol">
        <li>
          In Zeqqat, open <b>Apps</b>, click <b>Add</b> and pick <b>PostHog</b>. PostHog&apos;s MCP link is filled in for you.
        </li>
        <li>
          Sign in with your PostHog account, or paste a personal API key made with PostHog&apos;s <b>MCP Server</b> preset.
        </li>
        <li>Zeqqat lists every tool PostHog offers and labels each one. Your AI reaches them right away, and never sees your key.</li>
      </ol>
      <OpenZeqqat />
    </div>
  );
}

export function AddGitHub() {
  return (
    <div className="ip-steps-card">
      <ol className="ip-ol">
        <li>
          In Zeqqat, open <b>Apps</b>, click <b>Add</b> and pick <b>GitHub</b>, then <b>Sign in with GitHub</b>.
        </li>
        <li>
          GitHub asks you to install the Zeqqat app. Pick your account or organization, and either all repositories or only the ones you
          choose.
        </li>
        <li>Your connected AI reaches those repositories right away. GitHub&apos;s token stays encrypted in Zeqqat and never reaches the AI.</li>
      </ol>
      <OpenZeqqat />
    </div>
  );
}

export function AddGoogle({ app }: { app: "Google Analytics" | "Search Console" }) {
  return (
    <div className="ip-steps-card">
      <ol className="ip-ol">
        <li>
          In Zeqqat, open <b>Apps</b>, click <b>Add</b> and pick <b>{app}</b>, then <b>Sign in with Google</b>.
        </li>
        <li>
          {app === "Google Analytics"
            ? "Google asks you to allow read-only access to your Analytics reports. Zeqqat never asks to change your Analytics settings."
            : "Google asks you to allow access to Search Console for the sites you've verified there."}
        </li>
        <li>Your connected AI reaches it right away. Google&apos;s token stays encrypted in Zeqqat and never reaches the AI.</li>
      </ol>
      <OpenZeqqat />
    </div>
  );
}

// Every tool of a bundled app, counted by kind, with what an MCP URL allows
// by default. The numbers come from the bundled catalog.
export function AppKindTable({ c, app, meaning }: { c: AppCatalog; app: string; meaning: Record<"read" | "create" | "edit" | "delete", string> }) {
  const rows: [keyof typeof meaning, number, boolean][] = [
    ["read", c.read, true],
    ["create", c.create, true],
    ["edit", c.edit, true],
    ["delete", c.delete, false],
  ];
  return (
    <div className="bl-table">
      <table className="ip-table">
        <thead>
          <tr>
            <th scope="col">Kind</th>
            <th scope="col">Tools</th>
            <th scope="col">What it means</th>
            <th scope="col">Default</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, n, on]) => (
            <tr key={k}>
              <th scope="row">
                <span className={`ip-kind ip-kind-${k}`}>{k}</span>
              </th>
              <td>{n}</td>
              <td>{meaning[k]}</td>
              <td className={on ? "ip-ok" : "ip-blocked"}>{on ? "On" : "Off"}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td>{c.total}</td>
            <td colSpan={2}>
              From {app} {c.release}&apos;s API. Each MCP URL can turn kinds, or single tools, on and off.
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// Questions as a list a person opens one at a time, plus the FAQPage data
// search engines read.
export function Faq({ items }: { items: [string, string][] }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      {items.map(([q, a]) => (
        <details key={q} className="lp-faq-item">
          <summary>{q}</summary>
          <div className="lp-faq-answer">
            <p>{a}</p>
          </div>
        </details>
      ))}
    </>
  );
}
