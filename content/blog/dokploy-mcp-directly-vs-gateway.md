---
title: "Using Dokploy MCP Directly vs Through an MCP Gateway"
seoTitle: "Dokploy MCP Directly vs Through an MCP Gateway: What Changes"
description: "Both are MCP servers. What changes is where your rules, your history and your API key live: in each AI app, or in one place in front of your Dokploy."
date: "2026-12-08"
keywords: "dokploy mcp, dokploy mcp server, dokploy mcp gateway, mcp server vs mcp gateway, dokploy claude, dokploy chatgpt"
---

Short answer: **when you use Dokploy's MCP server directly, control lives in the AI app you're using. When you go through a gateway, control lives in front of your Dokploy, and every AI you connect through it follows the same rules.**

When I shared Zeqqat, the gateway I'm building, on r/dokploy, this was the first comment:

![Reddit comment by randombummer on r/dokploy: "Dokploy has an official MCP."](/blog/reddit-dokploy-has-an-official-mcp.png)

It does. So what's different? (That first post is deleted, because I had forgotten the explanation. [This is the one that's up](https://www.reddit.com/r/dokploy/comments/1yeecou/i_built_an_open_source_mcp_gateway_for_dokploy_so/).)

"Server vs gateway" is a confusing way to say it, because a gateway is an MCP server too. Claude connects to both the same way. The real question is what stands between your AI and your Dokploy.

I'll show you with my own Dokploy.

## Three AIs tried to delete the same database

On December 1, I was testing with a throwaway database. All three AIs I used were connected to my Dokploy through Zeqqat, and I asked each one to delete it. This is from Zeqqat's log that day:

| Time (UTC) | AI | What it called | Result |
|---|---|---|---|
| 13:54 | Claude | `postgres.remove` | Blocked |
| 14:25 | Grok | `postgres.remove` | Blocked |
| 16:57 | ChatGPT | `postgres.remove` | Blocked |

I didn't set that rule three times, in Claude, in Grok and in ChatGPT. It's one rule in Zeqqat: no deletes on this Dokploy. All three AIs use the same MCP URL, so it applied to all three. Zeqqat stopped each call before it reached Dokploy.

Now look at the reason ChatGPT gave for its call:

> Delete My App DB, as explicitly confirmed by the user. The previous attempt was blocked by the Zeqqat production policy.

It knew an earlier try was blocked. I confirmed, so it tried. Zeqqat lets the AI make the call, so the attempt ends up in the log, and then says no. My confirmation didn't change the rule. Only changing the rule in Zeqqat does.

That's the thing I want you to take from this. **A confirmation is not a rule.** When your AI asks "are you sure?", what protects your server is you, paying attention, every single time. You are the rule. And you get tired.

If you use the Dokploy MCP server directly, the AI can do whatever your API key can do. Your AI app may ask you first. If you say yes and the key is allowed to delete, it's deleted. And if that's what you wanted, that's fine. But the server has no rule of its own that stops it.

## The chat only knows about the chat

Ask Claude what it did to your server and it can tell you. But only what it did in that chat.

I've been working on my Dokploy with AI for weeks. What happened to it is spread over many chats in four apps: Claude, ChatGPT, Grok and Gemini. Claude has no idea what Grok did. If something on my server changes, which chat do I open?

Here's a real one. I asked Grok to set up a database for an app and connect it. It was already connected. Grok saved the app's environment variables again anyway, and redeployed the app. Two seconds after that redeploy started, ChatGPT was reading the same app.

No chat could show me that. ChatGPT's chat doesn't know Grok was there. I can see both because both went through Zeqqat, and they're in the same log.

**The history that matters is your server's history, not the AI's.** You can only get that from something every AI goes through.

The official server does write a line to its own output for each tool it runs. But that's on the machine it runs on, and it doesn't say which AI asked, or why.

## Hiding your environment variables is not enough

Dokploy's MCP server used to show your environment variables to the AI. Since August 2026 it hides them by default, and that was a good fix.

So I tested it this week, with version 0.30.7 and a fake Dokploy that answers with fake secrets. When the AI reads an app, the variables come back like this:

```
"env": "[REDACTED]"
```

Good. Then I asked for the app's logs. The fake app had crashed and printed its database URL, the way real apps do:

```
Error: connect failed postgresql://app:hunter2secret@db:5432/app
```

The password went straight to the AI.

It happens because the official server hides by field name. A field called `env` or `databasePassword` is hidden. A log is just text. The same thing happened with a password inside the app's start command.

And think about when you ask an AI to read your logs. It's when something is broken. That's exactly when apps print things they shouldn't.

I ran the same text through Zeqqat's filter. It looks at the value too, not only the name of the field, so the password was hidden. No filter catches everything, so whichever way you connect, don't let your apps print secrets in their logs.

## The key decides more than the settings

You can block a tool inside some AI apps. Claude Code lets you deny one by name. That's useful, and you should do it if you use the official server.

But the official server needs your Dokploy API key on your machine, in a config file or an environment variable. A coding agent can read files and run commands on that machine. So the tool is blocked, and the key is still there, and the key works without the tool.

With a gateway, the key isn't on your machine. The AI signs in to the gateway and never holds your Dokploy key. If you move to one, delete the old key from Dokploy, or you've left the way around open.

This also means you're trusting the gateway with that key. So ask who runs it, and if you can read the code. I made Zeqqat open source so you can run it on your own Dokploy.

## If you already use a gateway with Dokploy

Some people are already past this question. Under [my Reddit post](https://www.reddit.com/r/dokploy/comments/1yeecou/i_built_an_open_source_mcp_gateway_for_dokploy_so/), u/drfritz2 asked his own AI system what it thought of Zeqqat and posted the answer. They run Dokploy Cloud with a gateway called MCPHub. This part stood out:

> MCPHub keeps the API key out of the model

That's right, and it's a big part of the job. If you need one gateway for many different MCP servers, a general one like [MCPHub](https://github.com/samanhappy/mcphub) is the better fit.

The difference is what the gateway knows about Dokploy. MCPHub passes on what the MCP server behind it returns. Put Dokploy's official server behind it, and a password in your logs still reaches the AI, because that server hides by field name. You can choose which tools are allowed, but you have to find the dangerous ones yourself, and the names don't always help. `postgres-rebuild` sounds like a repair. It wipes the database.

Zeqqat only does Dokploy. Every Dokploy tool is already marked as read, create, edit or delete by what it really does, so rebuild counts as a delete and it's blocked with the rest.

The same comment asked if a policy can limit an agent to one project or environment. In Zeqqat today it can't. Policies choose which tools an agent can use, not which projects. For that, the limit has to come from the Dokploy user the API key belongs to.

## One question to ask about your setup

Close the AI app you're using and open a different one. Connect it to the same Dokploy.

**Did your rules come with you? Did your history? Or did you start from zero, and paste the same key again?**

If you started from zero, the control was in the app. Nothing was standing in front of your Dokploy.

| | Directly, through Dokploy's MCP server | Through a gateway (Zeqqat) |
|---|---|---|
| What the AI can do | What your API key can do | What your rules allow |
| Where you set it | On the key's Dokploy user, and in each AI app that has the setting | Once in Zeqqat, for every AI on the same MCP URL |
| What happened | In each chat, and in the server's output on that machine | In one log, with the AI and its reason |
| Secrets | Hidden by field name | Hidden by field name and by what they look like |
| Your API key | On your machine | In Zeqqat, encrypted |

If you want the steps for both, they're in [Dokploy MCP: set it up, and what it lets your AI do](/blog/dokploy-mcp).

If you stay with the official server, do these three things today. Make the API key from a Dokploy user with limited access, not the owner. If your AI app can deny tools, deny the ones with remove, delete, clean, clear or rebuild in their name. And look at what your apps print in their logs.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## FAQ

### Is an MCP gateway also an MCP server?

Yes. Your AI connects to a gateway the same way it connects to any MCP server. The difference is that a gateway can check each call against your rules before it goes to the app, and keep a record of it.

### Do I need Dokploy's MCP server if I use Zeqqat?

No. Zeqqat calls Dokploy's API itself, so you don't run both.

### Does the official Dokploy MCP server leak secrets?

It hides environment variables, passwords and tokens by default since August 2026. It hides them by field name, so a secret printed in a log or written inside a start command can still reach the AI. I tested this on version 0.30.7.

### Can I stop an AI from deleting things on Dokploy?

With the official server, you can limit the Dokploy user the key belongs to, and deny tools in AI apps that support it. In Zeqqat, deletes are blocked by default on every MCP URL until you allow them.

## Sources

- [Dokploy MCP server on GitHub](https://github.com/Dokploy/mcp)
- [Dokploy API reference](https://docs.dokploy.com/docs/api)
- [MCPHub on GitHub](https://github.com/samanhappy/mcphub)
- [Model Context Protocol: Introduction](https://modelcontextprotocol.io/docs/getting-started/intro)
