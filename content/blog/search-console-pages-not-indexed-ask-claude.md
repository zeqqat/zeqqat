---
title: "I Asked Claude Which of My Pages Google Has Indexed. The Sitemap Report Said None"
seoTitle: "Discovered, Currently Not Indexed? Ask Claude to Check"
description: "Search Console said 0 of my 94 sitemap pages were indexed. I had Claude run the URL Inspection tool on them instead. Most were fine. Three were not."
date: "2026-12-20"
keywords: "url inspection tool, discovered currently not indexed, crawled currently not indexed, google not indexing my site, request indexing, submit sitemap to google, search console mcp, search console claude"
---

Short answer: **the sitemap report in Search Console doesn't tell you which pages are indexed. The URL Inspection tool does, one page at a time.** My sitemap showed 94 pages submitted and 0 indexed. When Claude inspected the pages one by one, my home page and most posts were indexed, one landing page was "Discovered - currently not indexed", and two new posts were unknown to Google.

I submitted zeqqat.com's sitemap to Google this morning. A few hours later I asked Claude, through the Search Console connection in Zeqqat, a simple question: which of my pages has Google actually indexed?

## The number that scared me

Claude started with the sitemaps list. Two entries came back:

```
https://zeqqat.com/sitemap.xml   submitted: 94   indexed: 0
https://zeqqat.com/rss.xml       submitted: 55   indexed: 0
```

Zero out of 94. If I'd stopped there, I'd have spent the evening rewriting my robots.txt.

Claude didn't stop there. Google's own API reference marks that `indexed` field as "Deprecated; do not use." It's still in the response, it just isn't filled in. So the number tells you nothing either way.

## What URL Inspection said instead

The URL Inspection tool is the one place Search Console gives a real per-page answer. In the web app you paste one URL at a time. Over the API, Claude can do the same thing for a list of pages, one call each.

Here's what came back for the pages it checked:

| Page | Google's answer | Last crawl |
| --- | --- | --- |
| Home page | Submitted and indexed | Dec 20 |
| Dokploy MCP landing page | Submitted and indexed | Dec 12 |
| Coolify vs Dokploy post | Submitted and indexed | Dec 12 |
| What is an MCP gateway post | Submitted and indexed | Dec 12 |
| Umami MCP landing page | Discovered - currently not indexed | never |
| Umami vs Plausible post | URL is unknown to Google | never |
| Dokploy deploy failed post | URL is unknown to Google | never |

So the real picture: the older pages are in, and the newest ones are either waiting in line or haven't been found yet.

The home page result had one nice detail. Under "referring URLs" it listed a directory that links to Zeqqat. That's how Google found the page, and it's the first time I'd seen it.

## What each status means

**Submitted and indexed.** The page is in Google's index. It can show up in search. Whether it ranks is a different question, and the Performance report answers that one.

**Discovered - currently not indexed.** Google knows the URL exists (my Umami page came from the sitemap) but hasn't crawled it yet. On a new site this usually means Google is pacing itself, not that something is broken. Better internal links to the page help it move up the queue.

**Crawled - currently not indexed.** None of my pages had this one, but it's the one to worry about. Google fetched the page and decided not to index it. That's usually about the page itself: thin, too close to another page, or not worth a spot yet.

**URL is unknown to Google.** Google hasn't seen the address anywhere. For posts I published days ago, that's expected. For older pages, it means nothing links to them and they aren't in a sitemap Google has read.

## The old addresses are still indexed

One more thing turned up. I moved the blog from `/blog/<post>` to `/i/blog/<hub>/<post>` a few weeks ago, with permanent redirects. Claude inspected one of the old addresses, and Google still lists it as "Submitted and indexed", last crawled Nov 4. That's before the move.

The Performance report agreed. Over the last 30 days, my impressions went to the old `/blog/` addresses, not the new ones. Google hasn't recrawled them since the redirect went in, so it hasn't noticed the move. Nothing to fix there, just something to expect: after a URL change, the old addresses keep showing up in Search Console for a while.

## Can Claude request indexing?

No, and that's not a Zeqqat limit. The "Request indexing" button in Search Console has no API. Google's URL Inspection API only reports status, and its own docs say it can't even test the live page, only what's in Google's index. Google's separate Indexing API is only for job postings and livestream pages.

What Claude can do through the API is submit or resubmit a sitemap, which is the same thing the Sitemaps page in Search Console does. For a page that's stuck, the request button in the web app is still on you.

## How I asked it

My Search Console connection in Zeqqat is read-only for anything that changes things. Search Console has 11 tools: seven read, one create (`sitemaps.submit`), one edit, two delete. Claude used three reads:

- `sitemaps.list` for the sitemap report
- `urlInspection.index.inspect` for each page
- `searchanalytics.query` with the page dimension for impressions

Every call carried the same reason, so they show up as one request in my activity log. If you want to try it on your own site, the [Search Console MCP server page](/i/mcp-servers/search-console) has the steps. You sign in with Google, allow read-only access and pick your property.

## What I took from it

The sitemap count is the wrong place to look. If you're worried Google isn't indexing your site, inspect your ten most important pages one by one. Doing that by hand means pasting each URL into a box and waiting. Asking Claude to do it means one sentence and a table.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## FAQ

### Why does Search Console say 0 pages indexed from my sitemap?

The sitemap report's indexed count isn't reliable. Google's API reference marks the field as deprecated. Use the Pages report or inspect your key URLs with the URL Inspection tool to see what's really in the index.

### What does "Discovered - currently not indexed" mean?

Google knows the URL exists but hasn't crawled it yet. It's common on new sites and new pages. Link to the page from pages that are already indexed, keep it in your sitemap and give it time.

### What's the difference between "crawled" and "discovered" currently not indexed?

"Discovered" means Google hasn't fetched the page yet. "Crawled" means it fetched it and chose not to index it, which usually points at the content: too thin, too similar to another page or not useful enough yet.

### Can I request indexing with the Search Console API?

No. The URL Inspection API only reports a URL's status. Request indexing is only in the Search Console web app. The Indexing API is limited to job posting and livestream pages.

## Sources

- [Search Console API: URL Inspection](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect)
- [Search Console API: Sitemaps resource](https://developers.google.com/webmaster-tools/v1/sitemaps)
- [Search Console API: Search Analytics query](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)
