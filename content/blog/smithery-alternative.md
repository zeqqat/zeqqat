---
title: "Smithery Alternative: What to Use After the October 31 Shutdown"
seoTitle: "Smithery Alternative (2026): After the Proxy Shutdown"
description: "Smithery shut down its MCP proxy, Connect and API on October 31, 2026. Where to move your MCP connections, and when Zeqqat is the right replacement."
date: "2026-12-14"
updated: "2026-12-24"
keywords: "smithery alternative, smithery, smithery mcp, smithery ai, smithery shutdown, mcp proxy"
---

If you used **Smithery** to host or connect your MCP servers, those connections stopped on **October 31, 2026**. Smithery's own notice says it shut down its connection management services: the MCP proxy, managed identity, the server URLs on run.tools and server.smithery.ai, the Smithery API, Connect and Toolbox, Smithery accounts and API keys, and the CLI and SDKs.

Smithery itself didn't disappear. Arcade acquired it on August 5, 2026, and smithery.ai stays as a public MCP registry, where verified servers now show their own direct MCP URLs.

So the question isn't "what replaces the registry". It's "where do my connections live now".

## What Smithery tells you to do

Smithery's page gives three paths:

1. **You used a server through Smithery's URL.** Switch to the vendor's official MCP URL, listed on the server's page on smithery.ai.
2. **You used out-of-the-box integrations like Gmail or Slack.** Smithery points to Arcade.
3. **You managed MCP connections for your own users.** Find a replacement, which Smithery says may not be Arcade.

## The catch with path 1

Switching every AI client to each vendor's own URL works, but you lose the thing a proxy gave you: one place. Each AI app now holds its own list of servers, its own keys, and no shared record of what was called.

That is the gap an **MCP gateway** fills. You connect each AI once, to one URL, and the gateway reaches the servers behind it.

## Your options

| | Good for | Hosted | Self-host |
|---|---|---|---|
| Vendor URLs directly | A couple of servers, one AI app | By each vendor | No |
| [Arcade](/i/blog/mcp-gateways/arcade-vs-zeqqat) | SaaS integrations with user sign-in | Yes | VPC on Enterprise |
| [Zapier MCP](/i/blog/mcp-gateways/zapier-mcp-vs-zeqqat) | 10,000+ SaaS apps | Yes | No |
| [MetaMCP](/i/blog/mcp-gateways/metamcp-vs-zeqqat) | Merging many MCP servers yourself | No | Yes, MIT |
| **Zeqqat** | Your own apps and servers, with permissions and hidden secrets | zeqqat.com, free | Yes, Apache 2.0 |

## When Zeqqat is the right replacement

Zeqqat is a good fit if what you ran through Smithery was infrastructure or apps you host yourself:

- **One URL for every AI.** Claude, Claude Code, ChatGPT and Cursor sign in once with OAuth. Add a server at Zeqqat and every AI on that URL gets it.
- **MCP servers and plain APIs.** Add an MCP server by its link and key, or an app by its OpenAPI spec. GitHub, Coolify, Dokploy, Umami and others are ready to go.
- **Rules on each call.** Read, create, edit and delete are separate, and delete is off by default.
- **A log of everything.** Every call, with the agent, the tool, its inputs and the reason the agent gave.
- **No vendor that can shut it down for you.** Zeqqat is open source. If zeqqat.com ever went away, your self-hosted copy keeps running.

That last point is the lesson of the Smithery shutdown. If a hosted proxy holds all your connections, its roadmap is your roadmap.

Start on [zeqqat.com](https://zeqqat.com), or [self-host it](/i/docs/self-host).

## FAQ

### Is Smithery shutting down?

Not entirely. Smithery stopped its MCP proxy, managed identity, API, Connect, Toolbox, accounts and CLI on October 31, 2026. smithery.ai stays as a public MCP registry powered by Arcade.

### Who bought Smithery?

Arcade.dev announced the acquisition on August 5, 2026.

### Can I still find MCP servers on Smithery?

Yes. The registry stays, and verified servers list direct MCP URLs you can use without Smithery in between.

### Can Zeqqat host my MCP server?

No. Zeqqat doesn't run servers. It connects to a server that is already running at a URL, adds sign-in, permissions and a log, and gives your AI one address. If you need somewhere to run the server, a self-hosted platform like Dokploy works, and Zeqqat can manage that too.

## Sources

- [Smithery](https://smithery.ai/)
- [Arcade docs](https://docs.arcade.dev/)
- [MetaMCP on GitHub](https://github.com/metatool-ai/metamcp)
- [Zapier MCP](https://zapier.com/mcp)
