---
title: Get started with Zeqqat
nav: Get started
description: Connect your AI to Zeqqat first, then add your apps and ask your first question. Steps for zeqqat.com and for your own install.
---

Connecting your AI is the first step, and the only one you need to start. You add the apps you want it to work with after that, in any order.

## Before you start {#before}

You need an AI that speaks MCP. Claude, Claude Code, ChatGPT, Cursor, Gemini, Antigravity, Perplexity, Grok, Windsurf and others work. You don't need an app to connect yet.

## 1. Sign up {#sign-up}

Create an account at [zeqqat.com/signup](https://zeqqat.com/signup). If you run your own Zeqqat, open its address instead. The first account on a self-hosted install owns it, and needs the install's [setup token](/i/docs/self-host#setup-token).

## 2. Connect your AI {#connect}

If your AI can run commands (Claude Code, Cursor, Codex), paste this into it:

```
Connect to Zeqqat at https://zeqqat.com/mcp. Follow https://zeqqat.com/auth.md to sign me in.
```

It asks for your email and gives you a link and a short code. Open the link, sign in, type the code and press **Allow**. Your AI connects itself. On your own install, use your own address in both places. You can skip step 1: if you have no account yet, that page makes it. The first account on your own install also needs its [setup token](/i/docs/self-host#setup-token), and your AI tells you where to find it.

Zeqqat never asks you to give your AI a password or a code from your email. If an AI asks for one, don't.

After you sign up, Zeqqat shows the steps for each AI and opens your workspace as soon as yours is connected.

For any other AI, add `https://zeqqat.com/mcp` as a remote MCP server (on your own install, your address followed by `/mcp`). Your AI opens a sign-in page. Sign in, and if you have more than one MCP URL, choose which one this agent should use.

In Claude Code:

```
claude mcp add --transport http zeqqat https://zeqqat.com/mcp
```

Then run `/mcp`, select zeqqat and sign in.

[Steps for each AI](https://zeqqat.com/i/mcp-gateway#ais) are on zeqqat.com, and the dashboard's Agents page has the same clicks with your own MCP URL. Menus in these apps move often, so follow that page if it differs from what you remember.

## 3. Connect your first app {#add-app}

Once your AI is connected, your workspace shows the apps Zeqqat knows. Pick one, then sign in or paste its address and key. Give it a short name such as `prod`. Your agent will use that name, so pick one you would say out loud. If your app isn't listed, add it from its MCP link or its OpenAPI spec.

Some apps, such as GitHub and Google Analytics, connect by signing in. Others need an API key, and [each app's page](https://zeqqat.com/i/mcp-servers) says where to find it. If you host the app yourself, zeqqat.com must be able to reach it at a public address. A self-hosted Zeqqat only needs to reach it from where it runs.

Zeqqat encrypts the key before storing it and never shows it to an agent. Your AI can use the app right away, with nothing to reconnect. Add more later under **Apps**.

## 4. Ask {#ask}

Start with something that only reads:

- "Which apps can you use through Zeqqat?"
- "Why did my last build fail?"
- "Where did last week's visitors come from?"

When you're comfortable, ask it to change something: "Redeploy my app and tell me when it's live."

## 5. Check what it did {#activity}

Open **Activity**. Each request shows the reason the agent gave, every tool it called, who was connected and what came back. Calls that were refused are there too.

## If something doesn't work {#help}

See [Troubleshooting](/i/docs/errors), or ask in [Discord](https://discord.gg/rY6H8Rjcxp).
