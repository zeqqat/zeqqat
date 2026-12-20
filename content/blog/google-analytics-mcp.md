---
title: "Google Analytics MCP: Connect GA4 to Claude, Cursor and ChatGPT"
seoTitle: "Google Analytics MCP Server: Setup for Claude and ChatGPT"
description: "Two ways to ask your AI about your GA4 data: Google's own MCP server, which runs on your computer, or Zeqqat, where you sign in with Google."
date: "2026-12-20"
keywords: "google analytics mcp, ga4 mcp, google analytics mcp server, google analytics claude, ga4 claude, google analytics chatgpt, google analytics cursor"
---

Short answer: **a Google Analytics MCP server lets an AI like Claude, Cursor or ChatGPT read your GA4 reports and answer questions about your traffic.** Which pages bring visitors, where they come from, what changed after a deploy. Google publishes one you run yourself, and Zeqqat offers one you sign in to.

I build Zeqqat, so keep that in mind. Zeqqat added Google Analytics this week.

## What you can ask

- Which pages got the most organic visitors in the last 28 days?
- How many people are on my site right now, and on which pages?
- Did traffic drop after last week's deploy? Compare the two weeks.
- Which countries and devices convert best?

## Option 1: Google's Google Analytics MCP server

Google's server is open source and runs on your computer. Your MCP client starts it with `pipx run analytics-mcp` (it's a Python package), and it signs in with Google Cloud's Application Default Credentials. That means installing the gcloud CLI, running `gcloud auth application-default login` with the Analytics read-only scope, and turning on the Analytics Admin and Data APIs in a Google Cloud project.

Its tools cover account summaries, property details, reports, realtime reports, funnels and conversions. It is read-only.

It fits if you're comfortable with Google Cloud and want it on your machine.

## Option 2: through Zeqqat

1. Connect your AI to `https://zeqqat.com/mcp` once.
2. In Zeqqat, open **Apps**, click **Add**, pick **Google Analytics** and sign in with Google.
3. Allow read-only access to your Analytics.
4. Ask.

No Python, no gcloud, no Cloud project of your own. It works from any AI that adds a remote MCP server, including ChatGPT and Claude on the web and phone, and it sits behind the same address as your other apps.

Zeqqat asks Google only for read-only access, the same as Google's server, so your AI can read reports and settings but can't change anything in Analytics. The Google token stays encrypted in Zeqqat and never reaches the AI, and every call lands in one activity log.

## Which to pick

- **You want it local and you already use gcloud:** Google's server.
- **You want to sign in once and use it from any AI, next to your other apps:** Zeqqat. Setup is on the [Google Analytics MCP page](/i/mcp-servers/google-analytics).
- **You'd rather your analytics lived on your own server:** Zeqqat also connects [Umami](/i/mcp-servers/umami), and you ask it the same questions.

## Sources

- [Google for Developers: Google Analytics MCP server](https://developers.google.com/analytics/devguides/MCP)
- [googleanalytics/google-analytics-mcp on GitHub](https://github.com/googleanalytics/google-analytics-mcp)
- [Google Analytics Data API](https://developers.google.com/analytics/devguides/reporting/data/v1)
- [Google Analytics Admin API](https://developers.google.com/analytics/devguides/config/admin/v1)
