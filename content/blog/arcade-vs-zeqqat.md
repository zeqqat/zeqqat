---
title: "Arcade vs Zeqqat: Agent Tools for SaaS, or a Gateway for Your Own Apps?"
seoTitle: "Arcade.dev vs Zeqqat (2026): Pricing and Use Cases"
description: "Arcade is a paid runtime for agents acting in SaaS apps, and now owns Smithery. Zeqqat is a free, open source MCP gateway for the apps you host."
date: "2026-12-14"
updated: "2026-12-24"
keywords: "arcade ai, arcade.dev, arcade mcp, arcade vs zeqqat, arcade alternative"
---

**Arcade** calls itself the actions runtime for production AI agents. Its focus is letting agents act in other systems on behalf of a signed-in user, with the authorization and tool execution handled for you. In August 2026 it acquired Smithery, and smithery.ai now runs as a registry powered by Arcade.

**Zeqqat** is an open source MCP gateway. It gives every AI you use one signed-in URL in front of the apps you run yourself, decides what each call may do, and keeps secrets out of the AI's reach.

## The short answer

- **Pick Arcade** if you are building an agent product whose users connect their own SaaS accounts, and you want a managed runtime and enterprise support behind it.
- **Pick Zeqqat** if you, or your team, want your AI to work on your own servers and self-hosted apps, free and open source.

## Side by side

| | Arcade | Zeqqat |
|---|---|---|
| Built for | Production agents acting in SaaS apps for their users | People and teams connecting their AI to their own apps |
| Free plan | 2,000 tool calls a month on Arcade Cloud | Free on zeqqat.com, and free to self-host |
| Paid | Team: $25 a month plus $0.01 per tool call | None |
| Self-host | VPC or air-gapped on Enterprise | Yes, free, on any server with Docker |
| Source code | Open source parts not stated on pricing | Apache 2.0 |
| SSO, RBAC, audit logs | Listed on Enterprise | Workspace roles and activity log on every account |
| Apps | Arcade's catalog | GitHub, Coolify, Dokploy, Umami and more, any OpenAPI spec or MCP server |

Arcade figures are from its pricing page as of December 14, 2026.

## Where Arcade is better

**Acting as your users.** Arcade is designed for agents that work in many people's accounts, each with their own sign-in. That is a hard problem, and it is Arcade's core.

**Enterprise backing.** Paid plans come with support, and Enterprise lists a dedicated account team, SLA-backed support and deployment in your VPC.

## Where Zeqqat is better

**Price at volume.** Arcade's Team plan charges $0.01 per tool call. An agent that checks deploys, reads logs and fixes config can make hundreds of calls a day. Zeqqat doesn't charge per call.

**Self-hosting without a contract.** Zeqqat is Apache 2.0. Install it on your own server today, no sales call.

**Your own apps.** Zeqqat adds an app from its OpenAPI spec or its MCP link, so a self-hosted tool with an API is one paste away. Dokploy comes with all 554 tools and rules that make results readable for an AI.

**Permissions anyone can read.** Every tool is read, create, edit or delete. Delete starts off. A policy lists the exact tools an MCP URL allows, and a blocked call never reaches your server.

**Secrets.** Passwords and tokens in results come back as handles the AI can use but can't read.

Read [who Zeqqat is for](/i/who-its-for), see [the Smithery shutdown and what to use instead](/i/blog/mcp-gateways/smithery-alternative), or start on [zeqqat.com](https://zeqqat.com).

## FAQ

### How much does Arcade cost?

Arcade's pricing page lists a free plan with 2,000 tool calls a month, a Team plan at $25 a month plus $0.01 per tool call, and custom Enterprise pricing.

### Did Arcade buy Smithery?

Yes. Arcade announced the acquisition on August 5, 2026. Smithery's proxy and connection services shut down on October 31, 2026, and smithery.ai stays as a registry.

### Can I self-host Arcade?

Arcade lists deployment in your VPC or fully air-gapped on its Enterprise plan. The Free and Team plans run on Arcade Cloud.

### Is Zeqqat a replacement for Arcade?

For SaaS apps where each user signs in to their own account, no. For connecting your AI to servers and apps you run, yes.

## Sources

- [Arcade docs](https://docs.arcade.dev/)
- [Smithery](https://smithery.ai/)
- [Model Context Protocol: Introduction](https://modelcontextprotocol.io/docs/getting-started/intro)
- [MCP specification: Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
