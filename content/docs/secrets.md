---
title: Secrets
nav: Secrets
description: How Zeqqat keeps API keys, env vars and passwords away from the AI, using handles it can pass along but never read.
---

Apps are full of secrets: database passwords, env vars, tokens and private keys. An agent often needs to move them around, but it never needs to read them.

## Secret handles {#secret-handles}

When a result contains a secret, the agent gets a handle instead, such as `{{zq_secret_ab12cd34ef56gh78}}`. To use it, the agent puts the handle in a later input, alone or inside a string, and Zeqqat fills in the real value just before the request goes to the app.

For example, to copy a database URL into an app, the agent sets `DATABASE_URL=postgresql://app:{{zq_secret_...}}@db:5432/app`. Handles expire after 30 minutes. Reading the value again gives a fresh one.

You never need to paste a password into the chat.

## Creating new secrets {#new-secrets}

For a new database password or signing key, the agent calls `zeqqat_secret` and gets a handle to a fresh random value. It can use the same handle in two places, such as the database's password and the app's env, so they match. Zeqqat deletes its copy when the handle expires.

## Where handles work {#secret-rules}

A handle only turns into a value in places meant for secrets: env blocks and fields whose name says they hold a password, token, key or secret. Putting one in a webhook URL or a description is refused, so a handle can't be used to send a value somewhere else.

A handle also works only on the MCP URL it came from and on one instance.

## What secrets don't cover {#limits}

Zeqqat hides secrets in what passes through it. It can't hide a value you type into the chat yourself, or one an agent reads some other way, for example from a `.env` file on your own computer. Keep those out of the agent's reach, and if a key has already been pasted into a chat, replace it in the app that issued it.

## What Zeqqat stores {#stored}

Your apps' API keys and sign-ins are encrypted before they are stored and are never returned to an agent. Secrets are removed from responses before the agent or the activity log see them.
