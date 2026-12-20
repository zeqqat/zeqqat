import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd, crumbs } from "@/components/ipages/Parts";
import { RequestIntegration } from "@/components/ipages/RequestIntegration";
import { SITE_URL, formatDate } from "@/lib/blog";
import { BUILT_IN, DIRECTORY_CHECKED, DIRECTORY_PATH, REQUESTABLE, requestable } from "@/lib/mcp-directory";
import { pageMeta } from "@/lib/seo";

// One page per app people search an MCP server for that Zeqqat doesn't have
// built in yet (lib/mcp-directory.ts). It says so first, answers whether the
// app has an official server (with the source), and asks for a request.
// Apps Zeqqat has built in keep their own pages next to this route.

type Props = { params: Promise<{ app: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return REQUESTABLE.map((a) => ({ app: a.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = requestable((await params).app);
  if (!a) return {};
  return pageMeta({
    title: `${a.name} MCP server: is there an official one? | Zeqqat`,
    absolute: true,
    description: a.official
      ? `${a.name} runs its own MCP server. Where to find it, what people use it for, and how to ask for ${a.name} on Zeqqat, one connection from your AI to your apps.`
      : `${a.name} has no official MCP server yet. What exists instead, what people use one for, and how to ask for ${a.name} on Zeqqat, one connection from your AI to your apps.`,
    path: `${DIRECTORY_PATH}/${a.slug}`,
  });
}

export default async function RequestableAppPage({ params }: Props) {
  const a = requestable((await params).app);
  if (!a) notFound();
  const others = REQUESTABLE.filter((o) => o.slug !== a.slug && o.category === a.category).slice(0, 3);
  return (
    <div className="ip-wide">
      <JsonLd
        data={crumbs(SITE_URL, [
          { name: "MCP servers", path: DIRECTORY_PATH },
          { name: `${a.name} MCP server`, path: `${DIRECTORY_PATH}/${a.slug}` },
        ])}
      />
      <p className="ip-kicker">
        <Link href={DIRECTORY_PATH}>MCP servers</Link> › {a.name}
      </p>
      <div className="ip-title-row">
        {a.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={a.logo} alt="" className="ip-title-logo" />
        ) : (
          <span className="ip-title-logo dir-letter" aria-hidden="true">
            {a.name[0]}
          </span>
        )}
        <h1 className="ip-h1">{a.name} MCP server</h1>
      </div>
      <p className="ip-lede">{a.what} Here is where to install an MCP server for it, so Claude, ChatGPT or Cursor can use it, and where Zeqqat stands.</p>
      <div className="dir-install">
        <a className="ip-btn" href={a.install.href} rel="noopener noreferrer" target="_blank">
          {a.official ? `Install the ${a.name} MCP server` : `Get a community ${a.name} MCP server`}
        </a>
        <span className="ip-small dir-install-from">{a.install.label}</span>
      </div>
      <p className="dir-status">
        <span className="dir-pill">Not on Zeqqat yet</span> You can ask for it below.
      </p>

      <section className="ip-section">
        <h2 className="ip-h2">Is there an official {a.name} MCP server?</h2>
        <p className="dir-answer">{a.server}</p>
        <ul className="dir-sources">
          {a.sources.map((s) => (
            <li key={s.href}>
              <a href={s.href} rel="noopener noreferrer" target="_blank">
                {s.label}
              </a>
            </li>
          ))}
        </ul>
        <p className="ip-small">Checked {formatDate(DIRECTORY_CHECKED)}.</p>
      </section>

      <section className="ip-section">
        <h2 className="ip-h2">What people use a {a.name} MCP server for</h2>
        <ul className="dir-uses">
          {a.uses.map((u) => (
            <li key={u}>{u}</li>
          ))}
        </ul>
      </section>

      <section className="ip-section dir-ask">
        <h2 className="ip-h2">Want {a.name} on Zeqqat?</h2>
        <p className="ip-sub">
          Zeqqat is one connection from your AI to your apps. Your AI signs in once, every tool is labeled read, create, edit or delete, deletes
          stay off until you turn them on, and your keys never reach the AI.
        </p>
        {a.note && <p className="dir-note">{a.note}</p>}
        <RequestIntegration slug={a.slug} name={a.name} />
        <p className="ip-small">
          The apps with the most requests get built first. Can&apos;t wait? A workspace admin can add any app that publishes an OpenAPI spec or a
          remote MCP server from <Link href="/i/docs/apps">Apps</Link>, by its link. We haven&apos;t tested {a.name} that way yet.
        </p>
      </section>

      <section className="ip-section ip-more">
        <h2>On Zeqqat today</h2>
        <ul>
          {BUILT_IN.map((b) => (
            <li key={b.slug}>
              <Link href={`${DIRECTORY_PATH}/${b.slug}`}>{b.name} MCP server</Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="ip-section ip-more">
          <h2>Also asked for</h2>
          <ul>
            {others.map((o) => (
              <li key={o.slug}>
                <Link href={`${DIRECTORY_PATH}/${o.slug}`}>{o.name} MCP server</Link>
              </li>
            ))}
            <li>
              <Link href={DIRECTORY_PATH}>Every MCP server in this list</Link>
            </li>
          </ul>
      </section>
    </div>
  );
}
