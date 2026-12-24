---
title: "Openship MCP: Connect Openship to Claude, Cursor and ChatGPT"
seoTitle: "Openship MCP: Setup for Claude, Cursor and ChatGPT"
description: "Two ways to let an AI agent run your Openship: its own MCP server and plugin, or Zeqqat. What each needs, what each limits, and which one to pick."
date: "2026-12-24"
keywords: "openship mcp, openship mcp server, openship claude, openship claude code, openship cursor, openship chatgpt, openship codex, openship ai"
---

Short answer: **Openship MCP lets an AI agent like Claude, Cursor or ChatGPT deploy, debug and roll back your apps on Openship.** Openship has an MCP server built in, so you can connect one AI to it today. If your AI also needs your other apps, you can reach the same server through Zeqqat.

I build Zeqqat, so keep that in mind when you read the comparison. Zeqqat added Openship today.

## What Openship is

[Openship](https://github.com/oblien/openship) is an open source (Apache 2.0) deployment platform. Point it at a repository and it builds the app, runs it and gives it a domain with HTTPS. You can run it on your own server, as a desktop app, or use Openship Cloud. It sits in the same family as Coolify and Dokploy.

## What you can ask

Things that work once Openship is connected:

- What is broken on my Openship right now?
- My app's last deploy failed. Read the logs and tell me why.
- Roll My App back to the deploy before this one.
- Install Redis from the app catalog and tell me when it's up.
- Add DATABASE_URL to My App and redeploy it.

## Option 1: Openship's own MCP server

Every Openship serves MCP at `/api/mcp`. On Openship Cloud that is `https://api.openship.io/api/mcp`. On your own server it is your address with `/api/mcp` on the end, and **Settings → MCP** shows it ready to copy.

In Claude Code it is one command:

```bash
claude mcp add --transport http openship https://openship.example.com/api/mcp
```

A browser opens, and you choose there what the agent may do: read only or full control, on everything or only on the projects, servers and repositories you pick. Openship checks that choice again on every call. If your AI can't open a sign-in, make an access token in Openship's settings and send it as a Bearer header.

There is also a [plugin for Claude Code and Codex](https://github.com/oblien/openship/tree/main/plugins/openship), which adds instructions for common jobs and connects to Openship Cloud unless you change its address.

This is a well made server, and tokens, sign-ins and MCP settings can never be reached through it. If Openship is the only app your AI needs, stop here.

## Option 2: through Zeqqat

Zeqqat connects to that same server and puts it behind the address your AI already uses for your other apps.

1. Connect your AI to `https://zeqqat.com/mcp` once.
2. In Zeqqat, open **Apps**, click **Add** and pick **Openship**. Give it your Openship's address.
3. Sign in with Openship, or paste an access token.
4. Ask.

Your AI gets 617 Openship tools, found by search instead of all loaded at once. Each one is labeled read, create, edit or delete by what it does.

## Why you'd want a second set of rules

Someone asked Openship for this in October. A token could be read, write or admin on a project, and nothing smaller:

![GitHub issue by DrMxrcy on oblien/openship: a scoped API token can only hold read, write or admin per resource. "Anyone handing a token to automation (CI jobs, DNS/edge tooling, MCP agents) would benefit from least-privilege grants."](/blog/github-openship-token-permissions.png)

Openship listened, and [closed that request](https://github.com/oblien/openship/issues/1306) five days later with finer permissions for domains and deployments. So on Openship alone you can already give an agent a narrow token.

What a token can't do is cover your other apps. Your GitHub key, your analytics key and your Openship token each have their own rules, in their own settings, with their own history. Through Zeqqat they share one:

- **Deletes start off.** On a new MCP URL your AI can read, create and edit, but not delete. The call stops in Zeqqat, before it reaches Openship, even if the token could have done it.
- **Risky tools count as deletes.** Running a command on a server, handing out a credential and approving code to run are all labeled delete, so they are off too until you allow them.
- **You can go down to one tool.** Allow deploys but not rollbacks, or everything except domains, whatever the token allows.
- **One log.** Every call is there with the AI that made it and the reason it gave, next to what it did in your other apps.
- **Hidden secrets.** The token never reaches the AI, and secret values in Openship's answers are replaced before the AI reads them.

One label worth knowing: deploy, redeploy, restart and roll back are **edit**, because they change what runs without removing anything.

## What has been tested

Zeqqat's Openship app was tested against a real, self-hosted Openship 2.1.2: signing in, a full token, a read-only token, installing a database from the app catalog, deploying it, reading its logs, restarting it and deleting it. It hasn't been tested on Openship Cloud yet. It uses the same address Openship documents, so it should work, and I'd like to hear if it doesn't.

## Which to pick

- **Only Openship, one AI:** Openship's own server. In Claude Code or Codex on Openship Cloud, take the plugin.
- **Openship plus your other apps, or more than one AI:** Zeqqat. One sign-in, one set of rules, one log. Setup is on the [Openship MCP page](/i/mcp-servers/openship).

Running Coolify instead? The same comparison is in [Coolify MCP](/i/blog/mcp-gateways/coolify-mcp).

## Sources

- [Openship docs: deploy with Claude Code, Cursor or Codex (MCP)](https://openship.io/docs/mcp)
- [Openship's list of MCP tools](https://openship.io/docs/api/mcp-tools)
- [Openship on GitHub](https://github.com/oblien/openship)
- [Openship's plugin for Claude Code and Codex](https://github.com/oblien/openship/tree/main/plugins/openship)
- [GitHub issue 1306: finer permissions for API tokens](https://github.com/oblien/openship/issues/1306)
