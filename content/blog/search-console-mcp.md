---
title: "Search Console MCP: Ask Your AI How Your Site Does on Google"
seoTitle: "Search Console MCP Server: Setup for Claude and ChatGPT"
description: "Connect Google Search Console to Claude, Cursor or ChatGPT: a community MCP server you run yourself, or Zeqqat, where you sign in with Google."
date: "2026-12-20"
keywords: "search console mcp, google search console mcp, gsc mcp, search console mcp server, search console claude, search console chatgpt, seo mcp"
---

Short answer: **a Search Console MCP server lets an AI like Claude, Cursor or ChatGPT read your Google search data.** Which queries show your site, where you rank, why a page isn't indexed, and it can submit your sitemap after you publish. Google doesn't publish one, so you either run a community server or use a gateway like Zeqqat.

I build Zeqqat, so keep that in mind. Zeqqat added Search Console this week.

## What you can ask

- Which queries show my site on Google, and where do I rank?
- Which pages get impressions but almost no clicks?
- Is my new blog post indexed? If not, why?
- I just published five pages. Submit my sitemap.

## Option 1: a community server

The most complete one I found is [mcp-gsc by AminForou](https://github.com/AminForou/mcp-gsc). It runs on your computer with Python (or `uvx`) and has about 20 tools: search analytics, period comparisons, URL inspection in batches, and sitemaps.

To sign in, you create an OAuth client in your own Google Cloud project and download its secrets file, or you make a service account and add it as a user on each Search Console property. That setup is the main cost, and you redo it on each computer.

## Option 2: through Zeqqat

1. Connect your AI to `https://zeqqat.com/mcp` once.
2. In Zeqqat, open **Apps**, click **Add**, pick **Search Console** and sign in with Google.
3. Ask.

No Cloud project, no secrets file, nothing to install. Your AI gets every endpoint of Google's Search Console API: search analytics, URL inspection, sites and sitemaps.

Every tool is labeled read, create, edit or delete. Submitting a sitemap is edit, and removing a site or sitemap is delete, which is off on a new MCP URL. The Google token stays encrypted in Zeqqat and never reaches the AI, and every call lands in one activity log.

## Which to pick

- **You want batch URL inspection and ready-made comparisons, and don't mind the Google Cloud setup:** a community server.
- **You want to sign in once and use it from any AI, next to Google Analytics and your other apps:** Zeqqat. Setup is on the [Search Console MCP page](/i/mcp-servers/search-console).

## Sources

- [Google Search Console API](https://developers.google.com/webmaster-tools)
- [Search Console API: URL Inspection](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect)
- [mcp-gsc on GitHub](https://github.com/AminForou/mcp-gsc)
