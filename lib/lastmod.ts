import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AGENT_DOCS, DOC_PAGES, sectionsOf } from "./agent-docs";
import { REPLAYS } from "./demo-replays";
import { AI_PAGES, DOKPLOY_EXAMPLES } from "./ipages";

// Search engines trust a sitemap's lastmod only while it moves when the
// page really changed. So each page without a date of its own (a blog post
// has one) gets a fingerprint of what it shows, and content/lastmod.json
// keeps the date that fingerprint last changed. `pnpm bump` refreshes it
// (scripts/lastmod.ts); a unit test fails while it is out of date.

export type LastmodEntry = { hash: string; date: string };
export type LastmodFile = Record<string, LastmodEntry>;

export const LASTMOD_PATH = path.join(process.cwd(), "content", "lastmod.json");

function read(file: string): string {
  return fs.readFileSync(path.join(process.cwd(), file), "utf8");
}

function sha(...parts: string[]): string {
  const h = createHash("sha256");
  for (const p of parts) h.update(p).update("\0");
  return h.digest("hex").slice(0, 16);
}

// The source a page's own content comes from, by public path. Shared
// chrome (header, footer) is left out: a menu change isn't a page change.
export function pageFingerprints(): Record<string, string> {
  const out: Record<string, string> = {
    "/": sha(read("app/page.tsx"), read("components/AgentRotator.tsx"), JSON.stringify(REPLAYS.map((r) => r.ask))),
    "/docs": sha(read("app/docs/page.tsx"), JSON.stringify(DOC_PAGES)),
    "/docs/self-host": sha(read("app/docs/self-host/page.tsx")),
    "/docs/agents": sha(
      read("app/docs/agents/page.tsx"),
      JSON.stringify(DOC_PAGES),
      JSON.stringify(AGENT_DOCS.map((s) => [s.page, s.title])),
    ),
    "/terms": sha(read("app/terms/page.tsx")),
    "/about": sha(read("app/about/page.tsx")),
    "/privacy": sha(read("app/privacy/page.tsx")),
    "/i/logo": sha(read("app/i/logo/page.tsx"), read("lib/logos.ts")),
  };
  const ip = (f: string) => read(`app/i/(site)/${f}`);
  const shared = [read("lib/ipages.ts"), read("components/ipages/Parts.tsx"), JSON.stringify(DOKPLOY_EXAMPLES)];
  out["/i/mcp-gateway"] = sha(ip("mcp-gateway/page.tsx"), read("components/ipages/GatewayDiagram.tsx"), read("components/ipages/ReplayDemo.tsx"), ...shared);
  out["/i/mcp-servers"] = sha(ip("mcp-servers/page.tsx"), ...shared);
  out["/i/mcp-servers/dokploy"] = sha(ip("mcp-servers/dokploy/page.tsx"), read("components/ipages/DokploySteps.tsx"), ...shared);
  for (const a of AI_PAGES) {
    out[`/i/mcp-gateway/${a.slug}`] = sha(ip("mcp-gateway/[ai]/page.tsx"), JSON.stringify(a), ...shared);
    out[`/i/mcp-servers/dokploy/${a.slug}`] = sha(ip("mcp-servers/dokploy/[ai]/page.tsx"), read("components/ipages/DokploySteps.tsx"), JSON.stringify(a), ...shared);
  }
  for (const r of REPLAYS) {
    out[`/demo/${r.slug}`] = sha(read("app/demo/[slug]/page.tsx"), read("components/DemoReplay.tsx"), JSON.stringify(r));
  }
  for (const p of DOC_PAGES) {
    out[`/docs/agents/${p.id}`] = sha(
      read("app/docs/agents/[page]/page.tsx"),
      JSON.stringify(p),
      JSON.stringify(sectionsOf(p.id)),
    );
  }
  return out;
}

export function readLastmod(): LastmodFile {
  try {
    return JSON.parse(fs.readFileSync(LASTMOD_PATH, "utf8")) as LastmodFile;
  } catch {
    return {};
  }
}

// The date a page last changed, or undefined if it isn't tracked.
export function lastmodOf(pagePath: string, file: LastmodFile = readLastmod()): Date | undefined {
  const d = file[pagePath]?.date;
  return d ? new Date(`${d}T00:00:00Z`) : undefined;
}

// New file contents: changed or new pages get `today`, the rest keep
// their date, pages that no longer exist drop out.
export function refreshLastmod(current: LastmodFile, today: string): { next: LastmodFile; changed: string[] } {
  const next: LastmodFile = {};
  const changed: string[] = [];
  for (const [p, hash] of Object.entries(pageFingerprints())) {
    const prev = current[p];
    if (prev && prev.hash === hash) next[p] = prev;
    else {
      next[p] = { hash, date: today };
      changed.push(p);
    }
  }
  return { next, changed };
}
