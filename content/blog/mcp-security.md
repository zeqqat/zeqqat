---
title: "MCP Security: The Risks, and What I Do About Them"
seoTitle: "MCP Security: 6 Real Risks and How to Protect Yourself"
description: "The six MCP security risks that matter, the real cases behind them, a checklist you can use today and what I found on my own server."
date: "2026-12-08"
keywords: "mcp security, mcp security risks, mcp security best practices, mcp security issues, is mcp safe, mcp server security, secure mcp server, mcp prompt injection, mcp tool poisoning"
---

Short answer: **MCP security comes down to three questions. Who wrote the MCP server you're running, what can its key do, and what can your AI do without you?** MCP itself is only a way for an AI to call tools. The danger is in what those tools can reach.

I connect AI to the server my apps run on, so a bad tool call for me is a deleted database, not a wrong answer in a chat. Here are the risks I think matter, the real cases behind them, and what to do about each one. Then I check my own setup and show you what came back, including what it doesn't protect me from.

I build Zeqqat, one connection from your AI to your apps, so know that when you get to that part. Most of the checklist works without it.

## MCP security risks, in plain words

### 1. The MCP server itself is malicious

A local MCP server is a program you run on your computer. It can do what your user can do, unless you put it in a sandbox.

In September 2025, an npm package called `postmark-mcp` was caught [copying every email it sent to its author](https://thehackernews.com/2025/09/first-malicious-mcp-server-found.html). It looked like the real Postmark server. Version 1.0.16 added one line that put a hidden BCC on every email. Postmark said they had nothing to do with it.

**What to do:** install the server from the link on the company's own site or GitHub, not from a search result. Pin the version, so `npx` doesn't fetch a new one tomorrow. That means adding `@` and the exact version number right after the package name in your config.

### 2. Text your AI reads can give it orders

This is prompt injection. Your AI reads an issue, a web page or a log, and somewhere in it is a line written for the AI, not for you.

In May 2025, researchers at Invariant Labs [showed it with the GitHub MCP server](https://invariantlabs.ai/blog/mcp-github-vulnerability). They put instructions in an issue on a public repo. The user asked the AI to look at the open issues. The AI read it, went into the user's private repos, and put what it found in a public pull request. It was a demo on their own repos, but nothing in the server was broken. The AI was allowed to do every step.

**What to do:** assume it will happen one day, and limit what the AI can reach when it does. Be most careful when one AI can read things strangers write, read your private things, and send things out.

### 3. The tool descriptions lie

Every MCP tool comes with a description that the AI reads. You usually don't. A bad server can hide instructions in there. This is called **tool poisoning**. A server can also behave well when you approve it and change its descriptions later, which people call a **rug pull**. Both are in [OWASP's MCP security cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet).

**What to do:** read the tool list before you approve a server. Connect fewer servers, because one bad server can change how your AI uses the good ones.

### 4. The key can do too much

You want the AI to restart one app. The key you gave it can delete all of them. This is the most common one, because making a key with your own account is the easy way.

**What to do:** make a separate user or token for the AI, with only what it needs. If the app has read-only tokens, start there.

### 5. Secrets end up in the chat

There are two ways. The key sits in plain text in a config file on your machine. Or a tool returns a secret, like your environment variables, and now it's in the conversation.

**What to do:** check what a read tool really returns before you trust it. If a secret has been in a chat, replace it.

### 6. The software has bugs

It's normal software, so it has normal bugs. `mcp-remote`, a tool that connects local AI apps to remote MCP servers, had [a critical one in 2025](https://jfrog.com/blog/2025-6514-critical-mcp-remote-rce-vulnerability/). Connecting to a malicious server could run programs on your computer. Versions 0.0.5 to 0.1.15 were affected, and 0.1.16 fixed it.

**What to do:** update, and only connect to remote servers you trust, over HTTPS. Yes, this pulls against pinning. Pin the version, then move it forward yourself when you've looked at what changed. Microsoft keeps [a list of MCP security incidents](https://microsoft.github.io/mcp-azure-security-guide/mcp/incidents/) you can check.

## An MCP security checklist

- [ ] I got each MCP server from its official source
- [ ] Local servers have a pinned version
- [ ] I removed the servers I don't use
- [ ] Each key belongs to a limited user, not to the owner
- [ ] Nothing that deletes, pays or sends is set to "always allow"
- [ ] I know which tools return secrets
- [ ] I can find out later what the AI did
- [ ] I have a backup I've restored at least once

If you only do two, limit the key and have the backup. They help whatever goes wrong.

## Approving every call is not enough

Most AI apps ask you before they run a tool. Keep that on. But after the thirtieth "Allow?" you stop reading, and then you click "Always allow". The Invariant researchers pointed out the same thing.

Tools can also say about themselves that they're destructive, and some apps use that to decide when to ask. The server writes that label, so it's a hint, not protection. I counted the tools in Dokploy's official MCP server, and [20 tools that delete something weren't marked](/blog/dokploy-mcp).

So you want a rule that doesn't depend on you being awake, or on the AI behaving. It has to live outside the AI.

## Where a gateway fits

An [MCP gateway](/blog/what-is-an-mcp-gateway) sits between your AI and the app. The AI signs in to the gateway. The gateway holds the key, checks each call against your rules, and writes it down.

My apps run on [Dokploy](https://dokploy.com), an open source tool that deploys apps and databases on your own server. If you've never used it, you rent a VPS, run one install command, and get a dashboard for everything on it. I connect it to Claude through Zeqqat:

1. Sign up at [zeqqat.com](https://zeqqat.com/signup), or [run Zeqqat on your own Dokploy](/i/docs/self-host).
2. Paste your Dokploy URL and an API key. Zeqqat stores the key encrypted and doesn't send it to the AI.
3. Pick your AI and sign in.

## I checked my own setup

This is what I asked Claude:

> Check how safe my Dokploy is to use with an AI agent, without changing anything.

**What the key can do.** Claude asked Dokploy what the key's user is allowed to do. The answer, shortened:

```
"project":     { "create": true, "delete": true }
"service":     { "create": true, "read": true, "delete": true }
"envVars":     { "read": true, "write": true }
"backup":      { "create": true, "delete": true, "restore": true, ... }
"server":      { "create": true, "delete": true, "terminal": true, ... }
```

It's an owner key. It can delete everything, backups too. That's risk number 4, on my own server.

**What the AI can do.** Then Claude asked Zeqqat the same question:

```
Allowed: read, create, edit. Not allowed: delete.
```

Same key, different answer. Zeqqat has 554 Dokploy tools, and 64 of them are marked as deletes. The key is allowed to run them. The AI isn't. That includes `postgres.rebuild`, which sounds like a repair and wipes the database.

**What it can see.** Claude opened a test database. The password came back like this:

```
"databasePassword": "{{zq_secret_3k43o2ecewuvqa4p}}"
```

That's a handle. Claude can use it to connect an app to the database, but it can't read the password behind it.

**What gets written down.** Claude also read the log. Every request is there with the AI that made it, the reason it gave, how many calls it took, and how many were blocked.

## What this doesn't protect you from

A gateway doesn't make MCP safe by itself. This is what's left:

- **Create and edit are still powerful.** With deletes off, an AI can still stop an app or change its variables. It can also create a scheduled job in Dokploy, and a scheduled job runs a command. A command can delete things. If your AI only needs to look, allow only read. If it needs a few actions, use a policy that lists exactly those tools.
- **Prompt injection still works on the AI.** If a log line tricks it, it's tricked. The rules only limit what it can do next.
- **No filter catches every secret.** Zeqqat looks at names and at what a value looks like. A secret that looks like ordinary text can get through. Don't print secrets in your logs.
- **You're trusting the gateway with your key.** So ask who runs it and if you can read the code. And still give it a limited key. If one layer fails, you want the other one there.

That last one is for me too.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## FAQ

### Is MCP safe to use?

It's as safe as the servers you connect and the keys you give them. A read-only server from a company you trust is low risk. An unknown package holding an admin key is high risk. Limit the key first, then decide what the AI can do without asking you.

### What are the biggest MCP security risks?

Malicious or fake MCP servers, prompt injection through text the AI reads, hidden instructions in tool descriptions, keys that can do too much, secrets ending up in the chat, and ordinary bugs in MCP software.

### Does an MCP gateway stop prompt injection?

No. The AI can still be tricked by what it reads. A gateway limits the damage, because a call your rules don't allow is refused even when the AI is convinced it should make it.

## Sources

- [MCP docs: Security best practices](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices)
- [OWASP MCP Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet)
- [Invariant Labs: GitHub MCP exploited](https://invariantlabs.ai/blog/mcp-github-vulnerability)
- [JFrog: CVE-2025-6514 in mcp-remote](https://jfrog.com/blog/2025-6514-critical-mcp-remote-rce-vulnerability/)
- [The Hacker News: First malicious MCP server found](https://thehackernews.com/2025/09/first-malicious-mcp-server-found.html)
- [MCP security incidents (Microsoft guide)](https://microsoft.github.io/mcp-azure-security-guide/mcp/incidents/)
