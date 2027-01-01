// Brand marks. Single-colour logos are drawn as a mask filled with the text
// colour so they work in both themes; Claude's mark keeps its own colour.
// Unknown agents get the first letter of their host.

export function DokployMark({ size = 16 }: { size?: number }) {
  return (
    <span
      className="zq-mono-logo zq-mark-ic zq-mark-dokploy"
      style={{ width: size, height: size * 0.92 }}
      aria-hidden="true"
    />
  );
}

// Mark for an integration by its slug. Integrations without a drawn logo
// get the first letter of their name, like unknown agents.
export function IntegrationMark({
  slug,
  name,
  size = 16,
  logo,
}: {
  slug: string;
  name: string;
  size?: number;
  // An imported app's logo (from its spec or its docs site's favicon).
  logo?: string | null;
}) {
  if (slug === "dokploy") return <DokployMark size={size} />;
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element -- remote favicon, tiny
    return <img src={logo} alt="" aria-hidden="true" width={size} height={size} style={{ borderRadius: 3, objectFit: "contain" }} />;
  }
  return (
    <span aria-hidden="true" style={{ fontSize: Math.round(size * 0.8), fontWeight: 600, lineHeight: 1 }}>
      {(name.charAt(0) || "?").toUpperCase()}
    </span>
  );
}

// `match` is tested against the client's verified host (CIMD) or, for an
// app that registered itself (DCR, often a desktop or terminal app), the
// name or redirect host it registered with.
// No `src`: a letter, for an agent whose logo isn't ours to use (T3's brand
// rules keep theirs to themselves) or that we don't have.
const AGENT_LOGOS: { match: RegExp; src: string | null; mono: boolean; name: string }[] = [
  { match: /^t3[\s_-]?code\b/i, src: null, mono: true, name: "T3 Code" },
  { match: /claude[\s_-]code/i, src: "/logos/claude.svg", mono: false, name: "Claude Code" },
  { match: /(^|\.)claude\.(ai|com)$|(^|\.)anthropic\.com$|^claude\b/i, src: "/logos/claude.svg", mono: false, name: "Claude" },
  { match: /(^|\.)(chatgpt|openai)\.com$|^(chatgpt|openai)\b/i, src: "/logos/chatgpt.svg", mono: true, name: "ChatGPT" },
  { match: /^codex\b/i, src: "/logos/codex.svg", mono: false, name: "Codex" },
  { match: /^opencode\b/i, src: null, mono: true, name: "OpenCode" },
  { match: /(^|\.)cursor\.(com|sh)$|^cursor\b/i, src: "/logos/cursor.svg", mono: true, name: "Cursor" },
  { match: /(^|\.)github\.com$|copilot/i, src: "/logos/copilot.svg", mono: true, name: "GitHub Copilot" },
  // Antigravity signs in through antigravity.google/oauth-callback. Before
  // Gemini, whose google.com would take antigravity.google.com too.
  { match: /(^|\.)antigravity\.google(\.com)?$|^antigravity\b/i, src: "/logos/antigravity.svg", mono: false, name: "Antigravity" },
  // The Gemini app registers itself (DCR) as "Google", with its redirects on
  // oauth-redirect*.googleusercontent.com.
  { match: /(^|\.)google\.com$|(^|\.)googleusercontent\.com$|^gemini\b|^google$/i, src: "/logos/gemini.svg", mono: false, name: "Gemini" },
  { match: /(^|\.)perplexity\.ai$|^perplexity\b/i, src: "/logos/perplexity.svg", mono: true, name: "Perplexity" },
  { match: /(^|\.)(windsurf|codeium)\.com$|^(windsurf|codeium)\b/i, src: "/logos/windsurf.svg", mono: true, name: "Windsurf" },
  { match: /(^|\.)(grok\.com|x\.ai)$|^grok\b/i, src: "/logos/grok.svg", mono: true, name: "Grok" },
  { match: /(^|\.)meta\.ai$|^muse\b/i, src: "/logos/muse.png", mono: false, name: "Muse" },
];

export const knownAgent = (host: string) => AGENT_LOGOS.some((l) => l.match.test(host));

// Friendly name for a client we recognise by its verified host. Anything
// we don't recognise shows its host, which is the part CIMD proves.
export function agentName(host: string): string {
  return AGENT_LOGOS.find((l) => l.match.test(host))?.name ?? host;
}

export function AgentMark({ host, size = 16 }: { host: string; size?: number }) {
  const hit = AGENT_LOGOS.find((l) => l.match.test(host));
  if (!hit?.src) {
    return (
      <span aria-hidden="true" style={{ fontSize: Math.round(size * 0.8), fontWeight: 600, lineHeight: 1 }}>
        {((hit?.name ?? host).charAt(0) || "?").toUpperCase()}
      </span>
    );
  }
  if (hit.mono) {
    return (
      <span
        className="zq-mono-logo zq-mark-ic"
        style={{ width: size, height: size, maskImage: `url(${hit.src})`, WebkitMaskImage: `url(${hit.src})` }}
        aria-hidden="true"
      />
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={hit.src} alt="" width={size} height={size} style={{ display: "block" }} />;
}
