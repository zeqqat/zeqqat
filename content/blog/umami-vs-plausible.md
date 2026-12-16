---
title: "Umami vs Plausible: Which Open Source Analytics Should You Self-Host?"
seoTitle: "Umami vs Plausible (2026): Self-Hosted Analytics Compared"
description: "Umami and Plausible are the best known open source Google Analytics alternatives. License, self-hosting, features, pricing and AI access compared."
date: "2026-12-14"
keywords: "umami vs plausible, plausible vs umami, plausible analytics, umami analytics, self hosted analytics"
---

**Umami** and **Plausible** are the two names that come up first when people leave Google Analytics. Both are open source, both are light, and both show your traffic on one simple page. They differ most in license, in what the self-hosted version includes, and in price.

## The short answer

- **Pick Umami** if you want to self-host everything, including funnels and journeys, under a permissive license.
- **Pick Plausible** if you'd rather pay for a polished hosted service and don't mind that some features are cloud-only.

## Side by side

| | Umami | Plausible |
|---|---|---|
| License | MIT | AGPL v3 (Community Edition) |
| Self-hosted version | Same app as Cloud, minus email reports and streaming API | Community Edition, released twice a year |
| Cloud-only features | Email reports, streaming API | Funnels, user journeys, ecommerce revenue goals, SSO, sites API |
| Cloud price | Hobby $0 (100K events), Pro $20 a month | From $9 a month for 10K pageviews |
| Database | PostgreSQL | PostgreSQL and ClickHouse |
| Cookies | None, per Umami | None, per Plausible |
| Ask your AI | Through Zeqqat (179 tools) or Umami's own MCP server | Community MCP servers built on its Stats API |

Facts are from each project's own pricing and self-hosting pages as of December 14, 2026.

## Where Plausible is better

**Polish and focus.** Plausible's cloud ships updates several times a week, and its team is focused on one product.

**Small script.** Plausible says its script is 2.5 KB.

## Where Umami is better

**Self-hosting is the full product.** Plausible's Community Edition leaves out funnels, user journeys, ecommerce revenue goals, SSO and the sites API, and gets a release twice a year. Umami's self-hosted app has funnels, journeys, retention and goals.

**MIT license.** Use it, change it and embed it with no copyleft obligations.

**Lighter to run.** Umami needs Postgres only. Plausible Community Edition also runs ClickHouse.

**A free cloud plan.** Umami Cloud's Hobby plan costs nothing for one site.

## Asking your AI about your traffic

With Umami, you can connect Claude, ChatGPT or Cursor through Zeqqat and ask "which pages got the most visitors from Google this month?" Zeqqat calls Umami's API with your key, which the AI never sees, and blocks anything that deletes data unless you allow it. See the [Umami MCP page](/i/mcp-servers/umami).

Also read [Umami vs Google Analytics](/i/blog/alternatives/umami-vs-google-analytics) and [how to deploy a Docker Compose app on a VPS](/i/blog/self-hosting/deploy-docker-compose-file-on-a-vps).

## FAQ

### Is Umami better than Plausible?

For self-hosting, Umami gives you more of the product for free under a looser license. For a hosted service, Plausible is a strong paid choice.

### Is Plausible free to self-host?

Yes. Plausible Community Edition is free under the AGPL, with some features held back for the paid cloud.

### Which uses less server resources?

Umami needs one container and Postgres. Plausible Community Edition adds ClickHouse.

## Sources

- [Umami docs](https://docs.umami.is/docs)
- [Umami on GitHub](https://github.com/umami-software/umami)
- [Plausible docs](https://plausible.io/docs)
- [Plausible Community Edition on GitHub](https://github.com/plausible/community-edition)
