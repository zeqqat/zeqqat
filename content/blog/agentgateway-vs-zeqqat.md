---
title: "agentgateway vs Zeqqat: Infrastructure Proxy or Ready-to-Use MCP Gateway?"
seoTitle: "agentgateway vs Zeqqat (2026): Which MCP Gateway?"
description: "agentgateway is a Linux Foundation proxy for MCP, A2A and LLM traffic. Zeqqat is a ready-to-use MCP gateway for self-hosted apps. Who each is for."
date: "2026-12-14"
updated: "2026-12-24"
keywords: "agentgateway, agentgateway vs zeqqat, agentgateway alternative, mcp gateway, open source mcp gateway"
---

**agentgateway** is an open source data plane for AI traffic. It speaks MCP and A2A natively, routes LLM calls to OpenAI, Anthropic, Gemini, Bedrock and self-hosted models, and runs on Kubernetes or as a single binary. It is hosted by the Agentic AI Foundation, part of the Linux Foundation, and lists Solo.io, Microsoft, AWS and Cisco among the companies that built it.

**Zeqqat** is also an open source MCP gateway, but it sits at a different layer. agentgateway is infrastructure you configure. Zeqqat is an app you sign in to, add your servers to, and paste one URL into your AI.

## The short answer

- **Pick agentgateway** if you run a platform team, already use Kubernetes or a service mesh, and want one proxy for MCP, agent-to-agent and LLM traffic with CEL policies and OpenTelemetry.
- **Pick Zeqqat** if you want your AI on your self-hosted apps this afternoon, with a dashboard, sign-in for every AI client and permissions you set by clicking.

## Side by side

| | agentgateway | Zeqqat |
|---|---|---|
| Governance | Agentic AI Foundation, Linux Foundation | Independent, Apache 2.0 |
| Protocols | MCP, A2A, OpenAI-compatible LLM API | MCP |
| Runs on | Kubernetes, or a binary on VMs, bare metal or Docker | zeqqat.com, or Docker on your server |
| Client auth | JWT, OIDC, API keys, Basic, external auth | OAuth sign-in for AI clients |
| Tool access | Per-caller tool policies in CEL | MCP URLs with read, create, edit, delete and policies |
| Backend credentials | Token exchange so agents don't hold them | Encrypted in Zeqqat, never sent to the AI |
| Observability | OpenTelemetry traces, Prometheus metrics | Activity log with each call and the agent's reason |
| Apps | MCP servers you route to | GitHub, Coolify, Dokploy, Umami and more, any OpenAPI spec or MCP server |

agentgateway details are from agentgateway.dev as of December 14, 2026.

## Where agentgateway is better

**Breadth.** One proxy for MCP, A2A and LLM traffic, with guardrails, spend budgets, rate limits and failover between model providers.

**Fits platform engineering.** Kubernetes Gateway API, Istio ambient mesh, CEL policies, OpenTelemetry. If your company already runs that stack, it slots in.

**Neutral governance.** A Linux Foundation project with many large backers.

## Where Zeqqat is better

**It's an app, not a config.** You sign in, connect your AI with one MCP URL, and add your apps by their address and key. No YAML, no CEL.

**Plain APIs become tools.** Many self-hosted apps have a REST API and no MCP server. Zeqqat imports the OpenAPI spec and labels every endpoint read, create, edit or delete.

**Secrets in results.** Zeqqat replaces secrets in what the app returns with handles, so a database password inside a config never reaches the model.

**Made for AI readers.** For Dokploy, Zeqqat rewrites long results and status words so the agent understands them, and its built-in search keeps 554 tools out of the AI's context.

## Which one should you pick?

They aren't really rivals. A company could run agentgateway at the edge and Zeqqat for a team's self-hosted apps. If you are one developer or a small team, start with [Zeqqat](https://zeqqat.com). More: [the best MCP gateways in 2026](/i/blog/mcp-gateways/best-mcp-gateways).

## FAQ

### Is agentgateway open source?

Yes. It describes itself as open source with vendor-neutral governance under the Linux Foundation.

### Does agentgateway have a UI?

Yes. It serves a web UI on port 15000 covering models, keys, guardrails, logs, analytics and MCP servers.

### Does Zeqqat route LLM traffic?

No. Zeqqat only sits between your AI and the apps it calls through MCP. Your AI client talks to its model as usual.

## Sources

- [agentgateway on GitHub](https://github.com/agentgateway/agentgateway)
- [Model Context Protocol: Introduction](https://modelcontextprotocol.io/docs/getting-started/intro)
- [MCP specification: Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
