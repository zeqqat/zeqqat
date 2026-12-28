---
title: Add your apps to Zeqqat
nav: Apps
description: Add an app Zeqqat knows by signing in or with its key, add any other app from its OpenAPI spec or MCP link, and what an instance is.
---

Once your AI is connected, everything it can do comes from the apps you add. An app's tools and your account on it are two different things in Zeqqat. The tool set is called an **integration**, for example `@zeqqat/github`. Your account or server is an **instance** of it.

## Add an app {#add}

Open **Apps** in your workspace and press **Add**. Pick the app, then give its address and a key, or sign in, depending on the app. Paste keys there, never in a chat with your AI.

Ready to add: GitHub, Google Analytics, Search Console, Coolify, Dokploy, Openship, Umami, OpenSEO, Monid and Treg. The [MCP servers page](https://zeqqat.com/i/mcp-servers) has a page for most of them, with where to find its key.

An app that isn't listed can be added from its OpenAPI spec (below) or from the link to its MCP server.

## Instances {#instances}

An integration is a tool set owned by an account, usually imported from an API spec. An instance is one account or server of that integration with its own credentials, named by you. A staging server and a production server are two instances of the same integration, so you can let an agent change staging while it can only read production.

Each instance uses exactly one tool set, chosen by a person when it is added. An agent never picks whose tools run against your server.

Add it from **Apps**. The page shows one card per app, and **Instances & accounts** shows each instance with its calls, its version and whether it is reachable. Where Zeqqat can tell that an app's server has a newer release, it shows on the instance.

## What Zeqqat does extra for Dokploy {#dokploy}

Every app gets the same permissions, hidden secrets and log, and most get their error messages explained. Dokploy also gets this, because its raw answers are hard for an agent to read:

- Long results are cut to what matters, and the result says what was left out and which tool has the rest.
- Dokploy's status words are replaced with plain ones. A deploy that is still building reads as "deploying", not "running".
- Common Dokploy errors are explained, with what to do next.
- `zeqqat_check` can test from the internet whether your domain loads or whether a port on your server is open.

All of it is in one file, [`catalog/dokploy/rules.ts`](https://github.com/zeqqat/zeqqat/blob/main/catalog/dokploy/rules.ts), so you can read exactly what changes. It only changes what the agent reads. The call log keeps Dokploy's full answer.

## Add another app from its API spec {#import}

If an app publishes an OpenAPI spec, Zeqqat can turn each endpoint into a tool under your account. Paste the link to the spec from the dashboard, or ask your agent, which uses `zeqqat_import`. Only a workspace admin can add apps.

Zeqqat guesses whether each tool reads, creates, edits or deletes. Check those guesses before you let an agent write, because permissions are decided by them. Apps you add this way get the same permissions, hidden secrets and log, but no error explanations written for them.

## Tool descriptions {#summaries}

If a description makes a tool hard to find, the agent can suggest a better one with `zeqqat_feedback`. The integration's publisher reviews it before anything changes.
