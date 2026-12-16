// Every MCP gateway we know of, for /i/mcp-gateways: one line each, a link
// to its own site or repository, and the Zeqqat comparison where one exists.
// Facts come from each product's own site or repository, or from the
// awesome-mcp-gateways list (github.com/e2b-dev/awesome-mcp-gateways).
// Describe each one fairly, in plain words, with no claims we can't check.

export type GatewayKind = "open" | "hosted" | "enterprise";

export type Gateway = {
  name: string;
  href: string;
  line: string;
  kind: GatewayKind;
  // Zeqqat's own comparison post, when there is one.
  compare?: string;
};

export const GATEWAYS_PATH = "/i/mcp-gateways";
export const GATEWAYS_CHECKED = "2026-12-16";

export const GATEWAY_KINDS: { kind: GatewayKind; title: string; intro: string }[] = [
  {
    kind: "open",
    title: "Open source and self-hosted",
    intro: "Gateways you can read the code of and run on your own machine or server.",
  },
  {
    kind: "hosted",
    title: "Hosted tool catalogs",
    intro: "Run by a company in its cloud, usually with a large catalog of ready connections to SaaS apps.",
  },
  {
    kind: "enterprise",
    title: "Enterprise and platform gateways",
    intro: "Built for companies rolling AI out to many people: single sign-on, policies, audit trails and API management.",
  },
];

export const GATEWAYS: Gateway[] = [
  // Open source and self-hosted
  { kind: "open", name: "Zeqqat", href: "https://github.com/zeqqat/zeqqat", line: "One MCP URL for every AI to reach your apps, with read, create, edit and delete rules, secret handles and a log of every call. Free on zeqqat.com or on your own server." },
  { kind: "open", name: "agentgateway", href: "https://github.com/agentgateway/agentgateway", line: "A proxy for agent traffic (MCP, A2A and LLM calls) with security, observability and governance, under the Linux Foundation.", compare: "/i/blog/mcp-gateways/agentgateway-vs-zeqqat" },
  { kind: "open", name: "IBM ContextForge", href: "https://github.com/IBM/mcp-context-forge", line: "A gateway and registry that puts REST APIs, MCP servers and A2A agents behind one endpoint, with federation and an admin UI.", compare: "/i/blog/mcp-gateways/contextforge-vs-zeqqat" },
  { kind: "open", name: "MetaMCP", href: "https://github.com/metatool-ai/metamcp", line: "Merges many MCP servers into one, with middleware to filter and shape their tools.", compare: "/i/blog/mcp-gateways/metamcp-vs-zeqqat" },
  { kind: "open", name: "Docker MCP Gateway", href: "https://github.com/docker/mcp-gateway", line: "A Docker CLI plugin that runs MCP servers in containers on your machine behind one gateway.", compare: "/i/blog/mcp-gateways/docker-mcp-gateway-vs-zeqqat" },
  { kind: "open", name: "EveryApp", href: "https://everyapp.com", line: "Open source business apps you run in your own Cloudflare account, reachable by people and their AI through its MCP gateway." },
  { kind: "open", name: "Obot", href: "https://github.com/obot-platform/obot", line: "An open source MCP gateway and AI platform for managing which MCP servers a team can use." },
  { kind: "open", name: "Microsoft MCP Gateway", href: "https://github.com/microsoft/mcp-gateway", line: "A reverse proxy and management layer for MCP servers on Kubernetes, with session-aware routing." },
  { kind: "open", name: "Lasso MCP Gateway", href: "https://github.com/lasso-security/mcp-gateway", line: "A plugin-based gateway that sits in front of other MCP servers and adds security checks." },
  { kind: "open", name: "Unla", href: "https://github.com/AmoyLab/Unla", line: "A lightweight gateway that turns existing APIs and MCP servers into MCP servers without code changes." },
  { kind: "open", name: "MCP Gateway & Registry", href: "https://github.com/agentic-community/mcp-gateway-registry", line: "A gateway and registry with OAuth, tool discovery and Keycloak or Entra sign-in." },
  { kind: "open", name: "MCP Mesh", href: "https://github.com/decocms/studio", line: "A control plane that routes MCP traffic through one endpoint, with roles, a token vault and observability." },
  { kind: "open", name: "Bifrost", href: "https://github.com/maximhq/bifrost", line: "An AI gateway for LLM providers that also supports MCP, with routing, failover and observability." },
  { kind: "open", name: "Klavis", href: "https://github.com/Klavis-AI/klavis", line: "An integration platform that gives AI agents ready MCP servers for many apps." },
  { kind: "open", name: "Pomerium", href: "https://github.com/pomerium/pomerium", line: "An identity-aware proxy that can secure MCP servers with sign-in and per-tool access policies." },
  { kind: "open", name: "Nexus", href: "https://github.com/Nexus-Router/nexus", line: "Connects your MCP servers and LLMs in one place." },
  { kind: "open", name: "mcpproxy-go", href: "https://github.com/smart-mcp-proxy/mcpproxy-go", line: "A local proxy that puts many MCP servers behind one endpoint, with tool filtering and a web UI." },
  { kind: "open", name: "FLUJO", href: "https://github.com/mario-andreschak/FLUJO", line: "A local-first MCP client and visual agent builder that re-exposes your servers over HTTP." },

  // Hosted tool catalogs
  { kind: "hosted", name: "Zapier MCP", href: "https://zapier.com/mcp", line: "Your AI reaches thousands of apps in Zapier's catalog through one Zapier URL.", compare: "/i/blog/mcp-gateways/zapier-mcp-vs-zeqqat" },
  { kind: "hosted", name: "Composio", href: "https://composio.dev", line: "Managed integrations for AI agents with sign-in handled for each user, aimed at developers building agent products.", compare: "/i/blog/mcp-gateways/composio-alternatives" },
  { kind: "hosted", name: "Arcade", href: "https://www.arcade.dev", line: "A runtime that lets agents call tools and APIs on a user's behalf, with authorization built in.", compare: "/i/blog/mcp-gateways/arcade-vs-zeqqat" },
  { kind: "hosted", name: "Smithery", href: "https://smithery.ai", line: "A registry of MCP servers. Its hosted proxy and connections shut down on October 31, 2026.", compare: "/i/blog/mcp-gateways/smithery-alternative" },
  { kind: "hosted", name: "E2B", href: "https://e2b.dev", line: "Cloud sandboxes for AI code, with access to many tools through MCP." },
  { kind: "hosted", name: "Metorial", href: "https://metorial.com", line: "Connects AI agents to external tools and data, with observability and scaling." },
  { kind: "hosted", name: "mcp-use Cloud", href: "https://mcp-use.com", line: "Starts MCP servers and puts them behind a single endpoint." },
  { kind: "hosted", name: "ToolRouter", href: "https://toolrouter.com", line: "Many tools on demand through one account and API key." },
  { kind: "hosted", name: "Unified Context Layer", href: "https://ucl.dev", line: "A multi-tenant MCP server that connects agents to many SaaS tools through one endpoint." },
  { kind: "hosted", name: "Scalekit AgentKit", href: "https://www.scalekit.com/agentkit", line: "Per-user OAuth sign-in and a token vault so agents act as the user." },
  { kind: "hosted", name: "Alpic", href: "https://alpic.ai", line: "A cloud platform for hosting and running MCP servers." },
  { kind: "hosted", name: "Golf", href: "https://golf.dev", line: "Builds and deploys production MCP servers for companies." },
  { kind: "hosted", name: "TurboMCP", href: "https://turbomcp.ai", line: "Connects apps to AI through MCP." },
  { kind: "hosted", name: "MCP Boss", href: "https://www.mcp-boss.com", line: "An MCP management platform for individuals and teams." },
  { kind: "hosted", name: "Toolport", href: "https://toolport.app", line: "A local-first gateway that shares your MCP servers across AI clients, with secrets in the OS keychain." },

  // Enterprise and platform gateways
  { kind: "enterprise", name: "Mintive (formerly MintMCP)", href: "https://mintmcp.com", line: "An enterprise gateway with one-click deploys, single sign-on, monitoring and guardrails.", compare: "/i/blog/mcp-gateways/mintmcp-vs-zeqqat" },
  { kind: "enterprise", name: "TrueFoundry MCP Gateway", href: "https://www.truefoundry.com/mcp-gateway", line: "Central access to MCP servers for a company, alongside its AI gateway." },
  { kind: "enterprise", name: "Tyk MCP Gateway", href: "https://tyk.io/docs/ai-management/mcp-gateway/overview", line: "API and MCP management with OAuth 2.1, per-tool policies and analytics." },
  { kind: "enterprise", name: "Zuplo", href: "https://zuplo.com/features/ai-gateway", line: "An API and AI gateway with self-serve access, cost controls and guardrails." },
  { kind: "enterprise", name: "Speakeasy", href: "https://www.speakeasy.com/product/ai-control-plane", line: "A control plane for access, policy and audit across agents and MCP servers." },
  { kind: "enterprise", name: "MCP Manager", href: "https://www.mcpmanager.ai", line: "A control layer for MCP with access controls, audit trails and guardrails." },
  { kind: "enterprise", name: "Runlayer", href: "https://www.runlayer.com", line: "A managed way for companies to connect and secure MCP servers." },
  { kind: "enterprise", name: "Willow", href: "https://withwillow.ai", line: "An enterprise MCP gateway with per-user identity, skill governance and audit logging." },
  { kind: "enterprise", name: "KYDE Gateway", href: "https://kyde.com", line: "An LLM and MCP gateway with signed audit logs, data loss prevention and per-tool policies." },
  { kind: "enterprise", name: "Peta", href: "https://peta.io", line: "A self-hosted MCP vault and gateway with human approval steps." },
  { kind: "enterprise", name: "mcpgate", href: "https://mcpgate.de", line: "A self-hosted gateway that pseudonymizes personal data, with policy hooks." },
  { kind: "enterprise", name: "OpenWork", href: "https://openworklabs.com/connect", line: "Manages a team's MCP servers, skills and models, with per-team access." },
];
