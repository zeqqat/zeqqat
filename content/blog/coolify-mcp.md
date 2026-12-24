---
title: "Coolify MCP: Connect Coolify to Claude, Cursor and ChatGPT"
seoTitle: "Coolify MCP: Setup for Claude, Cursor and ChatGPT"
description: "Three ways to give an AI agent your Coolify: Coolify's own MCP server, a community server, or Zeqqat. What each needs, and how to keep deletes off."
date: "2026-12-17"
updated: "2026-12-23"
keywords: "coolify mcp, coolify mcp server, coolify claude, coolify claude code, coolify cursor, coolify chatgpt, coolify ai"
---

Short answer: **Coolify MCP lets an AI agent like Claude, Cursor or ChatGPT run your Coolify for you.** It can deploy an app, read why a build failed, change an environment variable or check that backups ran. There are three ways to set it up, and all of them use a Coolify API token.

I build one of them, Zeqqat, so keep that in mind when you read the comparison. Zeqqat added Coolify today.

## What you can ask

Things that work once Coolify is connected:

- What's running on my Coolify, and is anything stopped?
- My app's last deploy failed. Read the logs and tell me why.
- Redeploy My App and watch until it's up.
- Add DATABASE_URL to My App and restart it.
- Are my database backups running? When was the last one?

## First, make a token

Every route below talks to Coolify's API with a token. In Coolify, open **Keys & Tokens**, then **API Tokens**. A self-hosted Coolify starts with its API switched off, so click **Enable API access** if it shows and set it to **Enabled**. Then create a token.

Pick its permissions with care, because an agent can do whatever the token can. Coolify splits them into `read`, `read:sensitive`, `deploy`, `write` and `delete`, and says not to give `root` to an MCP client. A token with `read` and `deploy` can look around and redeploy but can't create or remove anything.

## Option 1: Coolify's own MCP server

Recent versions of Coolify serve an MCP server at `/mcp`. On Coolify Cloud it is `https://app.coolify.io/mcp`. On a self-hosted Coolify you turn MCP on first; until then `/mcp` returns 404. Your MCP client connects to that address and sends the token as a Bearer header.

This is the simplest route if Coolify is the only app you want your AI to reach. What the agent can do is set by the token's permissions.

## Option 2: a community server

Before Coolify had its own, people wrote MCP servers for it. The most complete one I found is [coolify-mcp by Stu Mason](https://github.com/stumason/coolify-mcp), which runs on your machine with `npx @masonator/coolify-mcp` and two variables, `COOLIFY_BASE_URL` and `COOLIFY_ACCESS_TOKEN`. It has around 46 tools and asks before destructive ones in clients that support that.

## Option 3: through Zeqqat

Zeqqat calls Coolify's API with your token, so your AI gets all 334 endpoints Coolify documents, found by search, behind the same address as your other apps.

1. Connect your AI to `https://zeqqat.com/mcp` once.
2. In Zeqqat, open **Apps**, click **Add**, pick **Coolify**, and paste your Coolify's address and the token. Zeqqat checks it before saving.
3. Ask.

The difference from the first two is where the limits live. The token stays encrypted in Zeqqat and never reaches the AI. Every Coolify call is labeled read, create, edit or delete by what it does, and delete is off on a new MCP URL, so a token that could delete still can't be used to delete until you turn that on. Every call shows up in one activity log, next to what the agent did in your other apps.

One label worth knowing: deploy, start, stop and restart are **edit** in Zeqqat, because they change what runs without adding or removing anything. An agent that should only read gets edit turned off too.

## Which to pick

- **Only Coolify, and you trust the token's permissions:** Coolify's own server.
- **You want it on your machine:** the community server.
- **Coolify plus your other apps, one sign-in, deletes off by default and one log:** Zeqqat. Setup is on the [Coolify MCP page](/i/mcp-servers/coolify).

## Sources

- [Coolify: set up MCP](https://coolify.io/docs/mcp/setup)
- [Coolify API authorization and tokens](https://coolify.io/docs/api-reference/authorization)
- [Coolify's OpenAPI description on GitHub](https://github.com/coollabsio/coolify/blob/v4.7.13/openapi.json)
- [coolify-mcp by Stu Mason](https://github.com/stumason/coolify-mcp)
