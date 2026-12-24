---
title: "Docker MCP Gateway vs Zeqqat: Local Containers or One Hosted URL?"
seoTitle: "Docker MCP Gateway vs Zeqqat (2026): Which Do You Need?"
description: "Docker MCP Gateway runs MCP servers in containers on your machine. Zeqqat gives every AI one signed-in URL to your self-hosted apps. Which you need."
date: "2026-12-14"
updated: "2026-12-24"
keywords: "docker mcp gateway, docker mcp toolkit, docker mcp gateway vs zeqqat, mcp gateway, self hosted mcp gateway"
---

**Docker MCP Gateway** is Docker's open source gateway for MCP servers. It comes with Docker Desktop's MCP Toolkit, starts each MCP server in its own container when a tool is needed, and gives your AI client one place to connect instead of many.

**Zeqqat** is also an open source MCP gateway, but it is built around a different picture: one hosted URL that every AI you use signs in to, in front of the apps you run on your servers.

## The short answer

- **Pick Docker MCP Gateway** if you want to run MCP servers from Docker's catalog on your own computer, isolated in containers, for the AI clients on that computer.
- **Pick Zeqqat** if you want one address that Claude, ChatGPT, Cursor and your teammates' agents all reach from anywhere, with rules on what each may do and secrets it never reads.

## Side by side

| | Docker MCP Gateway | Zeqqat |
|---|---|---|
| License | MIT | Apache 2.0 |
| Where it runs | Your machine, with Docker Desktop or as a CLI plugin | zeqqat.com, or your own server |
| What it connects to | MCP servers, each in a container | App APIs (GitHub, Coolify, Dokploy, any OpenAPI spec) and MCP servers |
| How clients connect | Local stdio, or SSE and streaming on a port you open | A remote HTTPS URL with OAuth sign-in |
| Choosing tools | Profiles, with tools enabled or disabled per server | MCP URLs with read, create, edit and delete, plus policies |
| Credentials | Docker Desktop secrets, injected into servers | Encrypted in Zeqqat, never sent to the AI |
| Secrets in results | Not described | Replaced with handles |
| Log | Built-in logging and call tracing | Activity log with agent, tool, inputs and reason |
| Team access | Not described | Workspaces with admin, member and viewer roles |

Facts about Docker are from its docs and GitHub repository as of December 14, 2026.

## Where Docker MCP Gateway is better

**Container isolation.** Each MCP server runs in its own container with limited privileges, network and resources. If you run community MCP servers you haven't read, that is a real safety benefit.

**The catalog.** Docker's MCP catalog makes it easy to pick a server and run it without installing Node or Python on your machine.

**It fits a Docker Desktop workflow.** If you already live in Docker Desktop, the toolkit is right there.

## Where Zeqqat is better

**Reach from anywhere.** Docker's gateway is built to run next to your AI client. Claude on the web, ChatGPT and a teammate's agent can't use a gateway on your laptop. Zeqqat is a hosted URL with OAuth, so every AI you use signs in to the same place.

**Rules on what the AI does, not just which tools exist.** Docker profiles turn tools on or off. Zeqqat labels every tool read, create, edit or delete, keeps delete off by default, and lets a policy allow exact tools per server. Staging can allow deploys while production stays read-only.

**Secrets.** Docker keeps your API keys out of environment variables. Zeqqat goes one step further and keeps secrets out of what the AI reads: database passwords and tokens in results come back as handles.

**Apps without an MCP server.** Many self-hosted apps have an API but no MCP server. Zeqqat imports the app's OpenAPI spec and gives the AI every endpoint.

## Can you use both?

Yes. Zeqqat can sit in front of an MCP server by its link, so a server you run with Docker can be added to Zeqqat if it is reachable over HTTP with a key.

Read [what an MCP gateway is](/i/blog/mcp-gateways/what-is-an-mcp-gateway), see [the best MCP gateways compared](/i/blog/mcp-gateways/best-mcp-gateways), or try [Zeqqat](https://zeqqat.com).

## FAQ

### Is Docker MCP Gateway free?

The gateway is open source under the MIT license. Docker says its MCP Gateway as part of Docker AI Governance is invite-only through Docker sales.

### Can Docker MCP Gateway run on a server?

Its README shows it serving several clients over `sse` or `streaming` transports on a port. Docker's docs describe running it locally with Docker Desktop or the CLI plugin.

### What is the difference between Docker MCP Toolkit and MCP Gateway?

The MCP Toolkit is Docker Desktop's interface for picking and configuring MCP servers. The gateway is the part that runs them and routes your client's calls.

### Does Zeqqat run MCP servers in containers?

No. Zeqqat calls an app's API directly, or forwards to an MCP server that is already running. It doesn't start servers for you.

## Sources

- [Docker docs: MCP Gateway](https://docs.docker.com/ai/mcp-gateway/)
- [Docker MCP Gateway on GitHub](https://github.com/docker/mcp-gateway)
- [MCP specification: Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
