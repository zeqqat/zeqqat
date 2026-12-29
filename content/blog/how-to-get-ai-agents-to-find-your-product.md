---
title: "How to Get AI Agents to Find Your Product"
seoTitle: "How to Get AI Agents to Find Your Product (ARD)"
description: "I published the file AI agents use to find tools, then searched four public finders for my own product. It was in none of them. Here's what gets you listed."
date: "2026-12-29"
keywords: "agentic resource discovery, ard.json, ai-catalog.json, github agent finder, mcp server card, get listed ai agents, mcp server discovery"
---

Short answer: **put one small file on your domain that lists what an AI can use, then get into the lists AI agents actually search.** I did the first part, then searched for my own product. It was nowhere.

I read [Google's post about ARD](https://developers.googleblog.com/connecting-the-agentic-web-with-ard-and-ai-catalog/) and had one question. When someone asks their AI for a tool like mine, does mine come up?

So I checked. It didn't. Here's what I found, and what gets you listed.

## Your product, not your website

This isn't SEO. Google sends a person to your page. This is about an AI looking for something it can use to finish a job.

So the first question is: what can an AI actually use from you?

- **An MCP server.** The AI connects to it and calls your tools.
- **A skill.** A text file that teaches the AI how to do something with your product.
- **An agent** that other agents can talk to.

If you only have a website, you don't have much to list yet. Build one of those first. A skill is the easiest, because at its simplest [it's one Markdown file](https://agentskills.io).

## What ARD is

ARD stands for Agentic Resource Discovery. It's [an open spec](https://github.com/ards-project/ard-spec), and [GitHub says](https://github.blog/changelog/2026-06-17-agent-finder-for-github-copilot-now-available/) it was developed with Google, GoDaddy, Hugging Face and Microsoft.

It has two halves. You publish a file that says what you have. Search services, called finders, collect entries and let AIs search them.

## Step 1: publish the file

It goes at `/.well-known/ai-catalog.json` on your domain. Here's a short one:

```json
{
  "specVersion": "1.0",
  "host": { "displayName": "My App" },
  "entries": [
    {
      "identifier": "urn:air:example.com:my-app:mcp",
      "displayName": "My App",
      "type": "application/mcp-server-card+json",
      "url": "https://example.com/mcp/server-card",
      "description": "What it does, in one or two sentences.",
      "representativeQueries": [
        "show my website traffic this week",
        "which pages lost visitors since last month"
      ]
    }
  ]
}
```

You can also look at [the one I published](https://zeqqat.com/.well-known/ai-catalog.json).

Three things that are easy to get wrong:

**Serve it at two addresses.** [The spec](https://github.com/ards-project/ard-spec/blob/main/spec/ard.md) tells new publishers to use `ai-catalog.json`. [Chrome's Lighthouse audit](https://developer.chrome.com/docs/lighthouse/agentic-browsing/ard) looks for `/.well-known/ard.json` and gives you a warning if it only finds the other one. Serve the same file at both and neither complains.

**Don't skip `representativeQueries`.** They are example requests, and finders match searches against them. The spec says an entry without them can't be found by search. Write what a person would really type, 2 to 5 for each entry. "Show my website traffic this week" is good. "Best analytics platform" is not, because that's not a job for a tool.

**An MCP server needs a card.** That's a second small file with its name, version and address. [The Server Card docs](https://github.com/modelcontextprotocol/experimental-ext-server-card/blob/main/docs/discovery.md) put it at your MCP address with `/server-card` on the end. It's still marked experimental, so expect it to change.

## Step 2: check it

The ARD project has [a free checker](https://github.com/ards-project/ard-spec/tree/main/conformance). Clone the repo and run this from the `conformance` folder:

```
./bin/conformance-test publisher example.com
```

My file passed with 0 errors and 0 warnings. That only means the file is right. It doesn't mean anyone has read it.

## Step 3: search for yourself

Then I searched four public finders for my own product by name. This is where it stood on December 29, 2026, the day after the file went live:

| Finder | Was I there? |
| --- | --- |
| GitHub Agent Finder | No |
| Hugging Face Discover | No |
| Ora | No |
| Desvela | No |

Zero out of four. One day is early, so that's fair. But when I looked at how each one fills its list, I saw that waiting wouldn't fix all of them.

## Step 4: get into the lists

**GitHub Agent Finder** is the one Copilot uses. Its list is [a public repo](https://github.com/github/agentfinder-catalog), not a crawl of your site. You add a skill by [opening a pull request](https://github.com/github/agentfinder-catalog/blob/main/CONTRIBUTING.md) with one JSON file. MCP servers come in from GitHub's own MCP registry instead, and the repo says it doesn't read the general public one.

**[Desvela](https://registry.desvela.dev/)** does read the file on your domain, but its weekly crawl covers the 100,000 most visited sites. Most of us aren't on that list. You can ask it to read yours at `registry.desvela.dev/check?domain=example.com`. It's free, with no account.

**Hugging Face Discover** [searches what's on the Hugging Face Hub](https://huggingface.co/blog/agentic-resource-discovery-launch), its Spaces and skills. A file on your own domain isn't what fills it.

**[Ora](https://ora.ai/)** [scans products by itself](https://agenticresourcediscovery.org/ref_implementations/). I didn't find a way to submit one.

## The part I didn't expect

While I was in GitHub's finder I searched for other apps too. Umami, Coolify and Dokploy are well known open source tools, and not one of the 2,481 entries in GitHub's list mentions any of them.

That's how early this is. For a lot of apps, the first person to list something useful will be the only one there.

## The short version

- List something an AI can use, not just your website.
- Publish the file at both addresses.
- Write the example requests the way people really ask.
- Then add yourself to the finders. The file alone isn't enough.

If you don't have an MCP server yet, start with [how to host one on a VPS](/i/blog/mcp-gateways/how-to-host-an-mcp-server-on-a-vps).

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## Sources

- [Google Developers Blog: Connecting the agentic web with ARD and AI Catalog](https://developers.googleblog.com/connecting-the-agentic-web-with-ard-and-ai-catalog/)
- [ARD specification](https://github.com/ards-project/ard-spec/blob/main/spec/ard.md)
- [ARD: list of finders](https://agenticresourcediscovery.org/ref_implementations/)
- [Chrome Lighthouse: ARD audit](https://developer.chrome.com/docs/lighthouse/agentic-browsing/ard)
- [MCP Server Card: discovery](https://github.com/modelcontextprotocol/experimental-ext-server-card/blob/main/docs/discovery.md)
- [GitHub: Agent finder for GitHub Copilot now available](https://github.blog/changelog/2026-06-17-agent-finder-for-github-copilot-now-available/)
- [GitHub: Agent Finder catalog](https://github.com/github/agentfinder-catalog)
- [Hugging Face: Agentic Resource Discovery launch](https://huggingface.co/blog/agentic-resource-discovery-launch)
