---
title: Get started with Zeqqat
nav: Get started
description: Connect your AI to Zeqqat, add your Dokploy and ask your first question. Steps for zeqqat.com and for your own install.
---

This takes three things: an account, your Dokploy and an AI that speaks MCP.

## Before you start {#before}

- A Dokploy server that Zeqqat can reach over the internet. On zeqqat.com that means a public address. A self-hosted Zeqqat only needs to reach Dokploy from where it runs.
- A Dokploy API key. In Dokploy, create one in your profile settings.
- An MCP client. Claude, Claude Code, ChatGPT, Cursor, Gemini CLI, Perplexity, Grok, Windsurf and others work.

## 1. Sign up {#sign-up}

Create an account at [zeqqat.com/signup](https://zeqqat.com/signup). If you run your own Zeqqat, open its address instead. The first account on a self-hosted install owns it.

## 2. Add your Dokploy {#add-dokploy}

Open **Dokploy Instances** and add an instance. Give it the address of your Dokploy, your API key and a short name such as `prod`. Your agent will use that name, so pick one you would say out loud.

Zeqqat encrypts the key before storing it and never shows it to an agent. Adding your first instance also creates your workspace's first MCP URL.

## 3. Connect your AI {#connect}

The simplest way is to add `https://zeqqat.com/mcp` as a remote MCP server (on your own install, your address followed by `/mcp`). Your AI opens a sign-in page. Sign in, and if you have more than one MCP URL, choose which one this agent should use.

In Claude Code:

```
claude mcp add --transport http zeqqat https://zeqqat.com/mcp
```

Then run `/mcp`, select zeqqat and sign in.

The dashboard's Agents page has the exact clicks for each client. Menus in these apps move often, so follow that page if it differs from what you remember.

## 4. Ask {#ask}

Start with something that only reads:

- "List my apps and tell me which ones aren't running."
- "Show me the logs from my last deploy."
- "Why can't my app reach its database?"

When you're comfortable, ask it to change something: "Redeploy my app and tell me when it's live."

## 5. Check what it did {#activity}

Open **Activity**. Each request shows the reason the agent gave, every tool it called, who was connected and what came back. Calls that were refused are there too.

## If something doesn't work {#help}

See [Troubleshooting](/i/docs/errors), or ask in the [Dokploy and Zeqqat Discord](https://discord.gg/rY6H8Rjcxp).
