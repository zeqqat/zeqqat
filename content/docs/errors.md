---
title: Troubleshooting
nav: Troubleshooting
description: What Zeqqat's errors mean and what to do: a denied call, an unknown tool or instance, a missing input, or an app that can't be reached.
---

Most problems are one of these. A call that says "Not sent" never reached your server.

## Common errors {#errors}

| The error says | What it means | What to do |
| --- | --- | --- |
| No instance called X | The instance name is wrong | Use a name from the context, or `zeqqat_whoami` |
| No tool named X | That tool isn't in the instance's integration | Search again |
| Ambiguous tool name | Two integrations have a tool with that name | Pass the instance or the full name |
| This is an edit tool, run it with another | Wrong run tool for the kind | Use the one the error names |
| Missing required inputs | The tool needs more | Describe the tool and send them |
| Could not reach X | Zeqqat couldn't connect to the app | Check its address and that it is up |
| The sign-in ran out or was revoked | The app (Google, GitHub or another you signed in to) no longer accepts Zeqqat's sign-in | Open the instance, go to Manage and press Sign in again. It keeps its name, MCP URLs, policies and loops |
| This MCP URL is read only | The URL doesn't allow writing | Use another MCP URL, or change this one |

Errors from the app itself are passed on with their status code, with secrets removed.

## A call was blocked {#blocked}

Open Activity and find the request. The blocked call says which MCP URL it came through, so change that URL or its policy, not another one. Then ask the agent to try again. Nothing was sent the first time, so there is nothing to undo.

## The agent doesn't see Zeqqat's tools {#no-tools}

Reconnect the MCP server in your AI app, then ask it to list its tools. If the MCP URL was replaced and the cutoff date has passed, it lists no tools: connect the new address.

## The page after Allow doesn't load {#callback}

After you press Allow, your browser goes to an address on your own computer that starts with `http://127.0.0.1` or `http://localhost`, where your AI app waits for it. If nothing waits there, the browser says it can't connect. Zeqqat has done its part, and your AI app hasn't heard yet.

- **T3 Code** never waits there. Zeqqat shows the address with a **Copy address** button: paste it into the Sign in window T3 Code has open, then press **Done** on the Zeqqat page to open your dashboard. The page also says by itself when T3 Code is connected, and still does after a refresh.
- **Claude Code** stops waiting after a while, and can't be reached when it runs on another machine. Copy the whole address from the browser and paste it where Claude Code asks for it. If it no longer asks, run `/mcp` and sign in again.
- **Any other app**: start the sign-in again, keep the app open, and press Allow soon after.

The address works once, for 10 minutes. Don't share it: it lets an AI app into your Zeqqat.

## Sign-in fails on a self-hosted install {#sign-in}

Check that `ZEQQAT_PUBLIC_URL` is exactly the address you use, and that it is `https`. Many AI apps refuse to connect over plain `http`.

## Still stuck {#help}

Ask in [Discord](https://discord.gg/rY6H8Rjcxp) or open an issue on [GitHub](https://github.com/zeqqat/zeqqat/issues). Include the request's page from Activity if you have one.
