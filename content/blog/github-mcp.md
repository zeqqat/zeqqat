---
title: "GitHub MCP: GitHub's Own Server or an MCP Gateway?"
seoTitle: "GitHub MCP Server: Setup for Claude, Cursor and ChatGPT"
description: "Two ways to give an AI agent your GitHub: GitHub's own MCP server or an MCP gateway like Zeqqat. What each reaches, and how to keep deletes off."
date: "2026-12-20"
keywords: "github mcp, github mcp server, github mcp claude, github mcp cursor, github mcp chatgpt, github mcp gateway, github ai agent"
---

Short answer: **a GitHub MCP server lets an AI agent like Claude, Cursor or ChatGPT work in your repositories.** It can read why a CI run failed, open a pull request with a fix, file an issue or review code. GitHub runs its own, and you can also reach GitHub through an MCP gateway.

I build one of those gateways, Zeqqat, so keep that in mind. Zeqqat added GitHub this week.

## What you can ask

- My last CI run on main failed. Read the logs and tell me why.
- Which pull requests are waiting on me, and which have failing checks?
- Fix the typo in README.md and open a pull request.
- Open an issue for the bug we just found, with the steps to reproduce.
- Review the open pull request on my API repo and leave comments.

## Option 1: GitHub's own MCP server

GitHub hosts a remote MCP server at `https://api.githubcopilot.com/mcp/`. Your client signs in with GitHub (OAuth), or you send a personal access token as a Bearer header. GitHub also publishes a local version you run on your own machine, for people who want to customize it.

It groups its tools into toolsets, and you can run it read-only. If GitHub is the only thing you want your AI to reach, this is the simplest route.

## Option 2: through an MCP gateway

A gateway sits between your AI and your apps. Your AI connects once, and the gateway holds the credentials for GitHub and everything else.

With Zeqqat it goes like this:

1. Connect your AI to `https://zeqqat.com/mcp` once.
2. In Zeqqat, open **Apps**, click **Add**, pick **GitHub** and sign in with GitHub.
3. GitHub asks you to install the Zeqqat app. Pick all repositories or only some.
4. Ask.

What's different:

- **The whole REST API.** Your AI gets all 1,307 GitHub REST endpoints, found by search, not a fixed set of tools.
- **Two limits, not one.** The Zeqqat app can only touch contents, issues and pull requests (read and write) and Actions and checks (read). On top of that, every tool is labeled read, create, edit or delete, and delete is off on a new MCP URL. Deleting a branch or a repository needs you to turn delete on, and merging a pull request is edit, so you can keep an AI to reading and commenting.
- **No token in the AI.** The GitHub token stays encrypted in Zeqqat and never reaches the AI.
- **One log.** Every GitHub call lands in the same activity log as your other apps, with the reason the agent gave.

## Which to pick

- **Only GitHub, and you're fine with its toolsets:** GitHub's own server.
- **GitHub plus your deploy platform, analytics and other apps, one sign-in, deletes off by default, one log:** a gateway. Zeqqat's setup is on the [GitHub MCP page](/i/mcp-servers/github).

## Sources

- [GitHub Docs: Set up the GitHub MCP server](https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp-in-your-ide/set-up-the-github-mcp-server)
- [GitHub REST API documentation](https://docs.github.com/en/rest)
- [GitHub Docs: Permissions required for GitHub Apps](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps)
