---
title: What Zeqqat is
nav: What Zeqqat is
description: Zeqqat is one connection from your AI to your apps. How it sits between your AI and your apps, and where to go next in the docs.
---

Zeqqat is one connection from your AI to your apps. You connect Claude, ChatGPT, Cursor or any other MCP client to Zeqqat once. Then you add your apps to Zeqqat, and your AI can work in all of them: read why a build failed, look up last week's traffic, deploy a fix.

The AI never gets your apps' keys. Zeqqat makes each call for it, checks that the call is allowed, takes secrets out of the answer and writes down what happened.

## Why not give the agent the API key {#why}

An app's API key can usually do everything you can do there. On a server, that includes deleting databases and reading every password in the env vars. An agent holding that key is limited only by what it decides to do.

With Zeqqat in the middle you get four things the key alone can't give you:

- **Limits you set.** Each MCP URL says whether an agent may read, create, edit or delete. Deletes are off until you turn them on.
- **Hidden secrets.** Passwords, tokens and env values reach the agent as handles it can use but not read.
- **A record.** The Activity page shows who asked, which agent, why, what it called and what came back.
- **Separate access per person or agent.** Make one MCP URL for a teammate and another for a script, and turn either off without touching your apps' keys.

## How a request flows {#how-it-works}

1. You ask your AI something, for example "Why did my last deploy fail?"
2. The AI searches Zeqqat for a matching tool. One app can have hundreds of tools, so the agent searches instead of loading them all.
3. It reads what the tool needs, then runs it with a one-line reason.
4. Zeqqat checks the permissions, adds your key, calls the app, scrubs the answer and logs it.

## The words Zeqqat uses {#words}

| Word | What it means |
| --- | --- |
| Instance | One account or server of an app you added, with a name such as `prod` |
| Workspace | A group of instances, MCP URLs and people, for example one per team |
| MCP URL | The address an agent connects to. It decides which instances the agent reaches and what it may do |
| Policy | A list of exactly which tools an agent may run on an instance |
| Activity | The log of every request and call |

## Cloud or self-hosted {#editions}

Use [zeqqat.com](https://zeqqat.com) and there is nothing to install. Or [run Zeqqat on your own server](/i/docs/self-host), with just Docker or on a platform such as [Coolify](/i/docs/self-host-coolify) or Dokploy, so your keys never leave it. Both are free and have the same features. The code is on [GitHub](https://github.com/zeqqat/zeqqat) under Apache 2.0.

## Where to go next {#next}

- [Get started](/i/docs/get-started): connect your AI, then your apps
- [Self-host](/i/docs/self-host): run Zeqqat on your own server
- [Self-host on Coolify](/i/docs/self-host-coolify): one file to paste, and the steps
- [Apps](/i/docs/apps): adding an app, instances, and apps from an API spec
- [Tools](/i/docs/tools): what the agent sees
- [Permissions and MCP URLs](/i/docs/permissions): what it may do
- [Secrets](/i/docs/secrets): what it can't see
- [Troubleshooting](/i/docs/errors): what an error means and what to do
