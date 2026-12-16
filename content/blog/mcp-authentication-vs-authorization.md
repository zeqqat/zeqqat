---
title: "MCP Authentication vs Authorization, Explained With a Real Gateway"
seoTitle: "MCP Authentication vs Authorization, With an Example"
description: "MCP authentication proves who your AI acts for. Authorization decides what it may do. How the MCP spec handles both with OAuth."
date: "2026-12-11"
keywords: "mcp authentication, mcp authorization, mcp auth, mcp authentication and authorization, mcp oauth, mcp authorization server, mcp server authentication, mcp permissions"
---

Short answer: **MCP authentication answers "who is this AI acting for?" MCP authorization answers "what is it allowed to do?"** The MCP spec covers both with OAuth 2.1. Your AI signs in, gets a token, and sends it on every request. But the spec only gets you as far as "this token is valid for this server". Which tools the AI may actually call is left to the server, and that's the part that protects you.

I build Zeqqat, one connection from your AI to your apps, so I had to implement both sides. Here's how they work, in plain words, and what it looks like on a real server.

## MCP authentication vs authorization, side by side

| | Authentication | Authorization |
| --- | --- | --- |
| The question | Who is this? | What may they do? |
| In MCP | Your AI signs in through OAuth and gets a token for one server | The server checks every request against rules |
| What the spec says | A lot: OAuth 2.1, PKCE, discovery, how the AI registers | A little: the token must be for this server, scopes can be checked |
| When it happens | Once, then the token gets refreshed | On every call |
| If it fails | 401, sign in again | 403, or the call is refused |

People mix the two up because the MCP spec calls the whole thing "authorization". It's named after OAuth, and in OAuth terms you're authorizing the AI app to act for you. So when someone says "MCP auth", they usually mean the sign-in.

## How MCP authentication works

The spec is the [MCP authorization specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization). It's optional, and it's only for MCP servers you reach over HTTP. A local server you run on your machine (stdio) doesn't use it. It reads its key from the environment instead, which is why so many guides tell you to paste an API key into a config file.

For a remote server, this is what happens when you add it to Claude, ChatGPT or Cursor:

1. **The AI calls the server with no token.** The server answers 401 and points to a small document that says where to sign in.
2. **The AI finds the sign-in server.** That document lists the authorization server. It can be the MCP server itself or something separate.
3. **The AI says who it is.** The newest spec prefers Client ID Metadata Documents: the AI app's ID is a URL to a JSON file about itself, which the server fetches. The older way, Dynamic Client Registration, where the app registers itself first, is now deprecated but still allowed.
4. **You sign in and approve.** A browser opens, you log in, you see which app is asking, you click allow.
5. **The AI gets a token for that one server.** The request names the exact server the token is for (the `resource` parameter). PKCE stops someone who grabs the code halfway from using it.
6. **Every request carries the token.** In the `Authorization` header, never in the URL.

The rule I find most important is in the token handling part. The server must only accept tokens issued for it, and must never pass the token on to another API. Your Google token doesn't get forwarded to Google. A token for one MCP server doesn't work on another.

## How MCP authorization works

Here the spec is thin on purpose. A server can check scopes. If the token doesn't have the scope a call needs, the server answers 403 with `insufficient_scope`, and the AI can ask you to approve more.

That's it. Nothing in the spec says "this AI can read logs but not delete databases". Scopes are names a server makes up, and most servers have one or two. So in practice, an MCP server that only does authentication gives the AI everything its API key can do.

This is the gap. Signing in proves the AI is acting for you. It doesn't stop it from doing something you'd never do.

## What it looks like on a real gateway

My apps run on [Dokploy](https://dokploy.com), an open source tool that deploys apps and databases on your own server. I connect it to Claude through Zeqqat. Here's where each part happens.

**Authentication.** Every MCP URL in Zeqqat has its own address, and its own sign-in document. When Claude asks where to sign in, Zeqqat answers with that exact URL as the `resource`. So the token Claude gets works on that one MCP URL and nowhere else. If I make a second URL for a different job, Claude signs in to it separately. Access tokens last an hour and get refreshed for up to 30 days of no use.

Zeqqat has one scope, `mcp`. I don't use scopes for permissions, for the reason above: the AI asks for them, and it asks before it knows what it'll need.

**Authorization.** This happens on every call, after the token checks out. I asked Claude what it's allowed to do on my Dokploy, and this is what Zeqqat said:

```
production: Allowed: read, create, edit. Not allowed: delete.
```

Every one of Zeqqat's 554 Dokploy tools has a kind: read, create, edit or delete. Each call is checked against:

- **The MCP URL's rules.** Either whole kinds (like above) or a policy, which is a list of exact tools. Anything not on the list is refused, including tools Dokploy adds later.
- **Your role.** A viewer can only read, even if the URL allows more. A member can't delete.

Both are checked fresh on every call, not when the AI signed in. Change a policy and the next call follows it, without the AI reconnecting.

A delete on this URL is refused by Zeqqat before anything reaches Dokploy, and it shows as blocked in my activity log, with the reason the AI gave. The Dokploy API key behind it can delete everything. The AI can't.

And the API key itself never goes to the AI. Zeqqat holds it encrypted. That's the other half of the token rule above: the AI has a token for Zeqqat, Zeqqat has a key for Dokploy, and neither one leaves where it belongs.

## If you're building an MCP server

What I'd do, in order:

- **Use OAuth for anything remote.** Pasting a static API key into a header works, but you can't see which app is using it or switch one off.
- **Bind tokens to the server.** Check the token was issued for your URL. That's the rule that stops a token for one server being used on another.
- **Do permissions at call time.** Keep scopes simple, and check each tool call against rules you can change without anyone signing in again.
- **Log the "who" with every call.** Authentication gives you a person and an app. Write both down with each call, or you'll never know which AI did what.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## FAQ

### What is the difference between MCP authentication and authorization?

Authentication proves who the AI is acting for, through an OAuth sign-in that gives it a token for one MCP server. Authorization decides what that AI may do once it's in, like which tools it can call. The MCP spec defines the sign-in in detail and leaves most of the permissions to each server.

### Does MCP use OAuth?

Yes, for remote MCP servers reached over HTTP. The spec is based on OAuth 2.1 with PKCE, and clients must say which server a token is for. Local MCP servers that run on your machine don't use OAuth. They read credentials from the environment.

### Do MCP scopes control which tools an AI can use?

Only if the server makes a scope per tool, and few do. Most servers have one or two scopes, so the token gives the AI everything the server's API key can do. Per-tool rules have to be checked by the server, or by a gateway in front of it, on every call.

## Sources

- [MCP specification: Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
- [MCP docs: Security best practices](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices)
