---
title: "Dokploy MCP: Set It Up, and What It Lets Your AI Do"
seoTitle: "Dokploy MCP: Setup for Claude, Cursor and ChatGPT"
description: "Connect Dokploy to Claude, Cursor or ChatGPT with MCP: the official server, what its tools can delete (I counted) and how to limit it."
date: "2026-12-07"
updated: "2026-12-08"
keywords: "dokploy mcp, dokploy mcp server, dokploy claude, dokploy claude code, dokploy cursor, dokploy chatgpt, dokploy ai"
---

Short answer: **Dokploy MCP lets an AI agent like Claude, Cursor or ChatGPT run your Dokploy for you.** There are two ways to set it up. You can run Dokploy's official MCP server on your machine and give it your API key, or you can connect through an MCP gateway that keeps the key and decides what the agent may do. Both are free and open source, and both steps are below.

I build one of the gateways, Zeqqat, so know that when you read the comparison. I read the official server's code to write this.

## What you can do with Dokploy MCP

You say what you want, and the agent calls Dokploy's API. Things I ask for:

- What's running on my Dokploy?
- My app shows Bad Gateway. Find out why and fix it.
- Set up a Postgres database for My App and connect it.
- Add my domain to My App.
- What's using the most disk?

## Option 1: the official Dokploy MCP server

Dokploy maintains its own server, [Dokploy/mcp](https://github.com/Dokploy/mcp). It runs on your machine with Node 18 or newer and talks to your Dokploy with an API key.

**Get a key.** In Dokploy, open Settings, then Profile, and generate an API key. The key can do whatever the user who made it can do, so make it from a member with limited access, not from the owner.

**Cursor and Claude Desktop.** Add this to `~/.cursor/mcp.json` or `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "dokploy-mcp": {
      "command": "npx",
      "args": ["-y", "@dokploy/mcp"],
      "env": {
        "DOKPLOY_URL": "https://your-dokploy-server.com",
        "DOKPLOY_API_KEY": "your-dokploy-api-token",
        "DOKPLOY_TOOL_PRESET": "deploy"
      }
    }
  }
}
```

**Claude Code.**

```bash
claude mcp add dokploy-mcp -- npx -y @dokploy/mcp
```

Then start Claude Code with the two variables set:

```bash
DOKPLOY_URL=https://your-dokploy-server.com DOKPLOY_API_KEY=your-token claude
```

**Load fewer tools.** Without a preset the server loads every tool it has, which is a lot for a model to choose from. `DOKPLOY_TOOL_PRESET` takes `minimal`, `core`, `deploy`, `databases` or `git`.

**Leave redaction on.** Since August 2026 the official server hides passwords, tokens and environment variables from the AI by default. The setting is `DOKPLOY_REDACT_ENV`. If you set the server up before that, update it.

## What the official server can delete

I took the tools in version 0.30.7 and matched them against Zeqqat's catalog, where every Dokploy call is labeled read, create, edit or delete by what it does, not by its name. For rebuild, I also checked Dokploy's own source.

| | Count |
|---|---|
| Tools in the code | 604 |
| Tools that delete something | at least 63 |
| Of those 63, marked as destructive | 43 |
| Of those 63, not marked | 20 |

MCP tools can carry a label that says "this one is destructive", and some agents use it to decide when to stop and ask you. The official server adds that label when a tool's name contains "delete" or "remove". So `postgres-remove` gets it. These don't:

- `postgres-rebuild`, and the same tool for MySQL, MariaDB, MongoDB, Redis and libSQL. Rebuild removes the database's volume and starts an empty one. **Your data is gone.**
- `settings-cleanUnusedVolumes`, which deletes Docker volumes nothing is using right now, with the data in them.
- `settings-cleanAll` and `settings-cleanDockerPrune`.

"Rebuild" sounds like a repair. If a database won't start and you tell an agent to fix it, rebuild is a reasonable guess for it to make. That's the one I would worry about.

Presets don't remove deletes either. `minimal`, the smallest one, still includes `project-remove` and `application-delete`.

**What to do about it:** in your agent's settings, don't auto-approve any tool with remove, delete, clean, clear or rebuild in its name. And have a database backup you've restored at least once.

## Option 2: connect through an MCP gateway

With a gateway, the agent never holds your Dokploy key. It signs in to the gateway, the gateway checks your rules, and only then does the call go to Dokploy. This is what [Zeqqat](https://zeqqat.com) does:

1. Sign up at [zeqqat.com](https://zeqqat.com/signup), or [run it on your own Dokploy](/i/docs/self-host).
2. Paste your Dokploy URL and API key. The key is stored encrypted and is never sent to the agent.
3. Pick your agent. Claude opens with Zeqqat filled in. For Claude Code it's one command, and there are steps for ChatGPT, Cursor and Gemini.

By default the agent can read, create and edit, but not delete. Those 20 unmarked tools count as deletes in Zeqqat, so rebuild is blocked too, whatever it's called.

## Hidden secrets the agent can still use

This is the difference you feel day to day. The official server replaces a secret with `[REDACTED]`. That's safe, but the agent can't do anything with it.

Say you ask it to add one environment variable to your app. Dokploy saves the whole block of variables at once, and the agent only sees `[REDACTED]` where the block should be. It can't add a line without losing the others, unless you paste them all into the chat.

Zeqqat gives the agent a handle instead:

```
DATABASE_URL=postgresql://postgres:{{zq_secret_ectc2gtuqax8cem2}}@my-db:5432/app
```

The agent can't read what's behind the handle, but it can put it back, or put it in another app. Zeqqat fills in the real value on the way to Dokploy. I show a full run in [I gave Claude my Dokploy and it couldn't see my secrets](/blog/claude-dokploy-secrets).

## Official server or gateway: which one

| | Official server | Zeqqat |
|---|---|---|
| Where it runs | Your machine, or Docker | zeqqat.com, or your own Dokploy |
| Who holds the API key | A config file or variable on each machine | Zeqqat, encrypted |
| Secrets | Hidden, not usable | Hidden, usable through handles |
| Deleting | Allowed if the key allows it | Blocked until you allow it |
| Rules per tool | Choose categories to load | Choose exact tools, per MCP URL |
| Record of what the agent did | Your chat history and the server's own logs | Every call, with what was blocked |
| Claude and ChatGPT on the web | You host its HTTP mode yourself | Yes, with sign-in |

**Use the official server if** it's only you, on one machine, with a limited key, and you approve calls by hand. It's one less thing between you and Dokploy.

**Use a gateway if** your Dokploy runs things you can't afford to lose, you use more than one agent or machine, or other people's agents need access.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## FAQ

### Is there an official Dokploy MCP server?

Yes. Dokploy maintains it at github.com/Dokploy/mcp, and you run it with `npx -y @dokploy/mcp`. It needs your Dokploy URL and an API key.

### Does Dokploy MCP work with Claude?

Yes. Claude Desktop and Claude Code can run the official server on your machine. Claude on the web needs a server with a public URL, which is what a hosted or self-hosted gateway gives you.

### Can the AI see my environment variables?

The official server hides them by default since August 2026. It hides by field name, so a secret printed in your logs can still reach the AI ([I tested it](/blog/dokploy-mcp-directly-vs-gateway)). Older versions and other people's Dokploy MCP servers may not, so check before you connect one. Zeqqat hides them and gives the agent a handle it can use but not read.

### Can I make Dokploy MCP read-only?

The official server has no read-only setting. You can limit the Dokploy user the key belongs to. In Zeqqat you can allow only reading on an MCP URL.

### Does it work with Dokploy Cloud?

Zeqqat works with Dokploy Cloud and self-hosted Dokploy. In both cases you use your Dokploy's URL and an API key.

## Sources

- [Dokploy MCP server on GitHub](https://github.com/Dokploy/mcp)
- [Dokploy API reference](https://docs.dokploy.com/docs/api)
- [Claude Code docs](https://code.claude.com/docs/en/overview)
- [Model Context Protocol: Introduction](https://modelcontextprotocol.io/docs/getting-started/intro)
