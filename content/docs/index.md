---
title: What Zeqqat is
nav: What Zeqqat is
description: Zeqqat is one connection from your AI to your apps. How it sits between your AI and your apps, and where to go next in the docs.
---

Zeqqat is one connection from your AI to your apps. You give it an app's API key once, for example your Dokploy key. Then Claude, ChatGPT, Cursor or any other MCP client connects to Zeqqat and asks it to do things: deploy an app, read the build logs, find out why a database is unreachable.

The AI never gets your key. Zeqqat makes each call for it, checks that the call is allowed, takes secrets out of the answer and writes down what happened.

## Why not give the agent the API key {#why}

A Dokploy API key can do everything you can do, including deleting projects and databases. It also opens every env var and database password on the server. An agent holding that key is limited only by what it decides to do.

With Zeqqat in the middle you get four things the key alone can't give you:

- **Limits you set.** Each MCP URL says whether an agent may read, create, edit or delete. Deletes are off until you turn them on.
- **Hidden secrets.** Passwords, tokens and env values reach the agent as handles it can use but not read.
- **A record.** The Activity page shows who asked, which agent, why, what it called and what came back.
- **Separate access per person or agent.** Make one MCP URL for a teammate and another for a script, and turn either off without touching your Dokploy key.

## How a request flows {#how-it-works}

1. You ask your AI something, for example "Why did my last deploy fail?"
2. The AI searches Zeqqat for a matching tool. Zeqqat has all of Dokploy's API, so the agent searches instead of loading hundreds of tool definitions.
3. It reads what the tool needs, then runs it with a one-line reason.
4. Zeqqat checks the permissions, adds your key, calls your Dokploy, scrubs the answer and logs it.

## The words Zeqqat uses {#words}

| Word | What it means |
| --- | --- |
| Instance | One Dokploy server you added, with a name such as `prod` |
| Workspace | A group of instances, MCP URLs and people, for example one per team |
| MCP URL | The address an agent connects to. It decides which instances the agent reaches and what it may do |
| Policy | A list of exactly which tools an agent may run on an instance |
| Activity | The log of every request and call |

## Cloud or self-hosted {#editions}

Use [zeqqat.com](https://zeqqat.com) and there is nothing to install. Or run Zeqqat on your own [Dokploy](/i/docs/self-host) or [Coolify](/i/docs/self-host-coolify), so your keys never leave your server. Both are free and have the same features. The code is on [GitHub](https://github.com/zeqqat/zeqqat) under Apache 2.0.

## Where to go next {#next}

- [Get started](/i/docs/get-started): connect your AI and your Dokploy
- [Self-host](/i/docs/self-host): run Zeqqat on your own server
- [Self-host on Coolify](/i/docs/self-host-coolify): one file to paste, and the steps
- [Dokploy and other apps](/i/docs/apps): instances, and adding an app from its API spec
- [Tools](/i/docs/tools): what the agent sees
- [Permissions and MCP URLs](/i/docs/permissions): what it may do
- [Secrets](/i/docs/secrets): what it can't see
- [Troubleshooting](/i/docs/errors): what an error means and what to do
