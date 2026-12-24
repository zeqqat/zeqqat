---
title: "The Best MCP Gateways in 2026, Compared"
seoTitle: "Best MCP Gateways (2026): Open Source, Hosted, Self-Hosted"
description: "Zapier MCP, Composio, Arcade, Docker, agentgateway, ContextForge, MetaMCP, Mintive and Zeqqat compared: what each connects to, where it runs, what it costs."
date: "2026-12-14"
updated: "2026-12-24"
keywords: "mcp gateway, best mcp gateway, open source mcp gateway, self hosted mcp gateway, mcp gateway comparison, mcp aggregator"
---

An **MCP gateway** gives your AI one address in front of many tools. Your AI signs in once, and the gateway reaches the apps behind it, decides what each call may do and keeps a record. If that's new to you, start with [what an MCP gateway is](/i/blog/mcp-gateways/what-is-an-mcp-gateway).

There are now dozens of them. They fall into four groups, and picking the right group matters more than picking within it.

## The four kinds

1. **SaaS connectors.** Hosted catalogs of thousands of apps with the sign-in handled for you: Zapier MCP, Composio, Arcade.
2. **Local runners.** Run MCP servers next to your AI on your own machine: Docker MCP Gateway.
3. **Enterprise and platform gateways.** Policy, audit and routing for companies: Mintive (formerly MintMCP), agentgateway, IBM ContextForge.
4. **Self-hosted gateways for your own apps.** Open source, run on your server, in front of apps you host: MetaMCP, Zeqqat.

## Compared

| Gateway | Kind | Runs | Open source | Starting price |
|---|---|---|---|---|
| [Zapier MCP](/i/blog/mcp-gateways/zapier-mcp-vs-zeqqat) | SaaS connector, 10,000+ apps | Zapier's cloud | No | Free calls until Jan 5, 2027, then 1 task per call |
| [Composio](/i/blog/mcp-gateways/composio-alternatives) | SaaS connector, 2,000+ apps | Composio's cloud; self-host on Enterprise | No | Free, 100K calls a month |
| [Arcade](/i/blog/mcp-gateways/arcade-vs-zeqqat) | Agent tool runtime | Arcade Cloud; VPC on Enterprise | Not stated | Free, 2,000 calls a month |
| [Docker MCP Gateway](/i/blog/mcp-gateways/docker-mcp-gateway-vs-zeqqat) | Local runner | Your machine | MIT | Free |
| [Mintive](/i/blog/mcp-gateways/mintmcp-vs-zeqqat) | Enterprise gateway | Vendor | Not stated | Not listed |
| [agentgateway](/i/blog/mcp-gateways/agentgateway-vs-zeqqat) | Platform proxy for MCP, A2A, LLMs | Kubernetes or binary | Yes, Linux Foundation | Free |
| [IBM ContextForge](/i/blog/mcp-gateways/contextforge-vs-zeqqat) | Federation gateway and registry | Your servers | Apache 2.0 | Free |
| [MetaMCP](/i/blog/mcp-gateways/metamcp-vs-zeqqat) | MCP aggregator | Your server | MIT | Free |
| **Zeqqat** | Gateway for self-hosted apps | zeqqat.com or your server | Apache 2.0 | Free |

Prices and facts come from each product's own site or repository as of December 14, 2026. For the full list of more than 40 gateways, each with one line and a link to its own site, see [every MCP gateway](/i/mcp-gateways).

A note on **Smithery**: its MCP proxy and connection services shut down on October 31, 2026. It now runs as a registry. If you relied on it, see [what to use after Smithery](/i/blog/mcp-gateways/smithery-alternative).

## How to choose

**Your AI works in SaaS apps (Gmail, Slack, a CRM).** Use a SaaS connector. Zapier MCP has the biggest catalog. Composio and Arcade suit developers building agent products for their own users.

**You want to try MCP servers on your laptop.** Docker MCP Gateway runs them in isolated containers and is free.

**You're a platform or security team rolling AI out company-wide.** agentgateway and ContextForge are open source and configurable. Mintive is a vendor with compliance certificates and SIEM export.

**Your AI works on servers and apps you host yourself.** Use a self-hosted gateway. MetaMCP is good at merging existing MCP servers. Zeqqat is built for this exact case:

- One URL every AI signs in to with OAuth, from Claude on the web to Claude Code in a terminal.
- Every tool labeled read, create, edit or delete, with delete off until you allow it, and policies down to single tools.
- Secrets in results replaced with handles the AI can use but never read.
- Any app with an OpenAPI spec or an MCP server, with GitHub, Coolify, Dokploy, Umami and others ready to add.
- A log of every call, with the agent's own reason for it.
- Free on zeqqat.com, or self-hosted with just Docker, on Coolify or on Dokploy.

See [who Zeqqat is for](/i/who-its-for) and [why Zeqqat](/i/why-zeqqat), or [connect your AI](/i/mcp-gateway).

## FAQ

### What is the best open source MCP gateway?

It depends on the job. agentgateway and IBM ContextForge suit platform teams. MetaMCP suits merging many MCP servers. Zeqqat suits connecting AI to self-hosted apps with permissions and hidden secrets. All four are free.

### What is the best self-hosted MCP gateway?

For self-hosted apps like Coolify, Dokploy, Umami or your own APIs, Zeqqat and MetaMCP are the two built to run on your own server with Docker. Zeqqat adds read, create, edit and delete rules, secret handles and OpenAPI import.

### Do I need an MCP gateway?

Not for one AI and one harmless MCP server. You do once an AI holds a key that can deploy, delete or read secrets, or once you use more than one AI app and want the same tools and rules in each.

### Is Zapier MCP a gateway?

Yes, in the sense that your AI connects to one Zapier URL and reaches many apps behind it. It reaches apps in Zapier's catalog, not your own servers.

## Sources

- [agentgateway on GitHub](https://github.com/agentgateway/agentgateway)
- [Arcade docs](https://docs.arcade.dev/)
- [Composio docs](https://docs.composio.dev/)
- [IBM ContextForge on GitHub](https://github.com/IBM/mcp-context-forge)
- [Docker docs: MCP Gateway](https://docs.docker.com/ai/mcp-gateway/)
- [MetaMCP on GitHub](https://github.com/metatool-ai/metamcp)
- [Mintive (formerly MintMCP)](https://www.mintive.com/)
- [Zapier MCP](https://zapier.com/mcp)
- [MCPHub on GitHub](https://github.com/samanhappy/mcphub)
- [Model Context Protocol: Introduction](https://modelcontextprotocol.io/docs/getting-started/intro)
