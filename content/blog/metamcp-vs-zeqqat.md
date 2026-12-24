---
title: "MetaMCP vs Zeqqat: Two Self-Hosted, Open Source MCP Gateways"
seoTitle: "MetaMCP vs Zeqqat (2026): Self-Hosted MCP Gateways"
description: "MetaMCP and Zeqqat are both open source MCP gateways you run in Docker. How they differ on permissions, secrets, plain APIs and hosting."
date: "2026-12-14"
updated: "2026-12-24"
keywords: "metamcp, metamcp vs zeqqat, metamcp alternative, self hosted mcp gateway, mcp aggregator"
---

**MetaMCP** describes itself as an "MCP Aggregator, Orchestrator, Middleware, Gateway in one docker". You add MCP servers, group them into namespaces, turn servers or single tools on or off, and expose each namespace as an endpoint. It is MIT licensed and has about 2,700 stars on GitHub.

**Zeqqat** is the closest thing to it on this list: also open source, also run with Docker, also one endpoint for many tools. The differences are in what each puts in front of your apps.

## The short answer

- **Pick MetaMCP** if you mainly want to merge many existing MCP servers, including local stdio ones, into a few endpoints, and rename or filter their tools.
- **Pick Zeqqat** if your AI works on real servers and you want each call checked against read, create, edit or delete rules, secrets hidden from the AI, and apps without an MCP server reachable through their API.

## Side by side

| | MetaMCP | Zeqqat |
|---|---|---|
| License | MIT | Apache 2.0 |
| Install | `docker compose up -d` | Docker Compose on any server, on Coolify or on Dokploy |
| Hosted version | No | zeqqat.com, free |
| Connects to | MCP servers (stdio, SSE, Streamable HTTP) | App APIs from an OpenAPI spec, and MCP servers over HTTP |
| Grouping | Namespaces, each with an endpoint | MCP URLs, each with its own instances and rules |
| Tool control | Turn servers and tools on or off | Every tool is read, create, edit or delete; delete off by default; policies |
| Client auth | API keys, MCP OAuth, OIDC | OAuth sign-in |
| Secrets | Env var references for stdio servers | Keys encrypted; secrets in results replaced with handles |
| Log | App and error log files | Activity log per call, with the agent and its reason |
| Team | Not described | Workspaces with admin, member and viewer roles |

MetaMCP details are from its GitHub README.

## Where MetaMCP is better

**Local MCP servers.** MetaMCP can run stdio MCP servers inside its container, so a server that only ships as `npx some-mcp` works. Zeqqat needs a server it can reach over HTTP.

**Reshaping tools.** You can override tool names, titles and descriptions per namespace.

## Where Zeqqat is better

**Rules that mean something on a server.** Turning a tool off is a start. Zeqqat labels every tool by what it does, keeps deletes off unless you allow them, and lets staging allow deploys while production only reads. A blocked call never reaches the app.

**Secrets never reach the model.** Results from infrastructure APIs are full of passwords and tokens. Zeqqat swaps them for handles the AI can use in a later call but can't read.

**Apps without MCP servers.** Paste an OpenAPI spec and every endpoint becomes a tool. Dokploy ships with all 554 of its tools plus rules that turn its raw output into something an AI understands.

**A record you can read.** Every call shows who made it, through which AI, with what inputs and why the agent said it did it.

**A hosted option.** If you don't want to run anything, zeqqat.com is free.

Start on [zeqqat.com](https://zeqqat.com) or [self-host it](/i/docs/self-host). See also [IBM ContextForge vs Zeqqat](/i/blog/mcp-gateways/contextforge-vs-zeqqat).

## FAQ

### Is MetaMCP free?

Yes. It is open source under the MIT license and you run it yourself with Docker.

### Can Zeqqat aggregate several MCP servers?

Yes. Add each MCP server by its link and key, and every AI on the same MCP URL reaches all of them through Zeqqat's search.

### Which is easier to self-host?

Both run with Docker. Zeqqat also has steps for Coolify and Dokploy.

## Sources

- [MetaMCP on GitHub](https://github.com/metatool-ai/metamcp)
- [IBM ContextForge on GitHub](https://github.com/IBM/mcp-context-forge)
- [MCP specification: Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
