---
title: "Umami vs Google Analytics: A Self-Hosted Google Analytics Alternative"
seoTitle: "Umami vs Google Analytics (2026): Self-Hosted GA Alternative"
description: "Umami is open source, cookie-free analytics you run yourself. How it compares with Google Analytics on privacy, data ownership, cost and AI access."
date: "2026-12-14"
keywords: "umami vs google analytics, google analytics alternatives, google analytics alternative, self hosted google analytics, umami analytics"
---

**Google Analytics** is free and everywhere. **Umami** is the open source analytics tool many people move to when they want something simpler, cookie-free, and on their own server. I run Umami for zeqqat.com, so this is a comparison from someone who uses it.

## The short answer

- **Stay on Google Analytics** if you rely on Google Ads, need its attribution and audiences, or want deep reports without running anything.
- **Move to Umami** if you want a clean dashboard, no cookie banner for analytics, and the data on a server you control.

## Side by side

| | Umami | Google Analytics 4 |
|---|---|---|
| License | Open source, MIT | Proprietary |
| Where data lives | Your server (self-hosted) or Umami Cloud | Google |
| Cookies | None, per Umami | Uses cookies |
| Price | Self-hosted free; Cloud Hobby $0 (100K events), Pro $20 a month | Free; GA4 360 is paid |
| Data retention | As long as you keep it (self-hosted); 6 months to 5 years on Cloud plans | 2 or 14 months for user-level data on free properties |
| Database | PostgreSQL | Google's |
| Funnels, goals, journeys | Yes | Yes, plus far more |
| Ads integration | No | Google Ads, audiences, attribution |
| Ask your AI | Through Zeqqat, or Umami's own MCP server | Google's Google Analytics MCP server |

Prices and limits are from Umami's pricing page and Google's help pages as of December 14, 2026.

## Where Google Analytics is better

**Depth.** Attribution models, audiences you can send to Google Ads, BigQuery export, and years of tutorials for every report.

**Nothing to run.** It's a script tag.

## Where Umami is better

**One screen you understand.** Visitors, pages, referrers, countries, devices and events on one page. No report builder.

**Your data on your server.** Self-hosted Umami keeps every event in your own Postgres, for as long as you like. Google's free properties keep user-level data for 2 or 14 months.

**No cookies.** Umami says it uses no cookies, which simplifies consent for analytics.

**Cheap to run.** Umami needs one container and Postgres. On a VPS with [Dokploy](/i/blog/alternatives/best-self-hosted-paas) it's a template.

## Ask your AI about your traffic

The part I use most: asking Claude "what were my top pages this week, and where did the visitors come from?" and getting the answer from my own Umami.

Zeqqat gives your AI all 179 of Umami's API tools, found by search. You add your Umami's address and an API key once, and your AI never sees the key. Reading stats is allowed by default, and anything that deletes a website or its data stays off until you turn it on. Setup is on the [Umami MCP page](/i/mcp-servers/umami).

Google has its own Google Analytics MCP server too. It runs on your computer and reads your GA data. If you stay on GA, that's the one to use.

## Moving from Google Analytics to Umami

1. Run Umami: self-host it with Docker, or [deploy a Compose file on a VPS](/i/blog/self-hosting/deploy-docker-compose-file-on-a-vps), or use Umami Cloud.
2. Add your website in Umami and copy its tracking script.
3. Put the script next to your GA tag and run both for a few weeks. The numbers won't match exactly, because the two count differently.
4. Remove the GA tag when you're happy.

Umami doesn't import your old GA history, so export the GA reports you want to keep first.

Also see [Umami vs Plausible](/i/blog/alternatives/umami-vs-plausible).

## FAQ

### Is Umami a good Google Analytics alternative?

For most blogs, small SaaS sites and side projects, yes. It covers visitors, pages, referrers, events, goals and funnels. It doesn't replace GA's advertising features.

### Is Umami free?

Self-hosted Umami is free and MIT licensed. Umami Cloud has a free Hobby plan for one website and up to 100K events a month.

### Does Umami use cookies?

Umami says it uses no cookies.

### Can I ask Claude about my Umami stats?

Yes. Connect Claude to Zeqqat, add your Umami, and ask in plain words. Zeqqat calls Umami's API with your key, which never reaches Claude.

## Sources

- [Umami docs](https://docs.umami.is/docs)
- [Umami on GitHub](https://github.com/umami-software/umami)
- [Google Analytics Help: Data retention](https://support.google.com/analytics/answer/7667196?hl=en)
