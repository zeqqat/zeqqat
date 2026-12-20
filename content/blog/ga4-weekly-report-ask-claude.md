---
title: "I Asked Claude for My Weekly GA4 Report. Direct Traffic Was Up 20x, and It Wasn't Real"
seoTitle: "GA4 Weekly Report: How I Ask Claude to Build It"
description: "I asked Claude for a GA4 weekly report. Direct sessions went from 3 to 63. One more question showed 22 came on one day, from one country, in under a second."
date: "2026-12-20"
keywords: "ga4 report, ga4 reports, google analytics report template, claude google analytics, chatgpt google analytics, google analytics ai assistant, ga4 traffic sources, google analytics mcp"
---

Short answer: **a GA4 report is only as useful as the second question you ask it.** My weekly report said direct traffic went from 3 sessions to 63. When I asked Claude to break those down by day, country and engagement, 22 of them turned out to be one burst on one day, all from the United States, averaging a quarter of a second each, with no engaged sessions. That's not 20x growth.

I don't open Google Analytics much. The reports are fine, but every question takes five clicks and a date picker. So this week I connected Google Analytics to Claude through Zeqqat and asked for the report I'd want every Monday.

## The report I asked for

My prompt was roughly: compare this week with last week by channel, show sessions, engaged sessions and key events, then list the top landing pages for this week.

Claude ran two reports through the GA4 Data API (`runReport`), one with two date ranges and one sorted by sessions. Here's the channel table it came back with:

| Channel | Last week | This week | Engaged this week |
| --- | --- | --- | --- |
| Direct | 3 | 63 | 8 |
| Referral | 0 | 3 | 3 |
| Organic Social | 0 | 2 | 1 |
| Unassigned | 0 | 2 | 0 |
| Organic Search | 0 | 1 | 1 |

Key events were zero in both weeks. My site is young and I haven't set any up yet, so that one is on me.

The landing pages were mostly what I'd expect: the home page first, then a spread of blog posts with two or three sessions each, nearly all with zero engaged sessions.

## The second question

63 direct sessions with only 8 engaged is a strange shape. Real people who type your address in usually stay for more than a moment. So I asked Claude to break the direct sessions down by date, country and hostname, with average session length.

The top row answered it:

```
Dec 16   United States   zeqqat.com   22 sessions   0 engaged   avg 0.26s
Dec 17   United States   zeqqat.com    5 sessions   0 engaged   avg 2.4s
```

22 sessions on one day, from one country, each lasting about a quarter of a second, none engaged. Below that, the rest were one to three sessions each from Brazil, China, India, the UK, Indonesia and a few others, mostly also unengaged and a few seconds long.

GA4 can't tell me who that was. Something loaded a batch of my pages, ran the tag and left. A crawler that runs JavaScript, a link preview service or an uptime tool would all look like this. What it isn't is 20 times more readers.

Take that burst out and the week is roughly 40 sessions, with the referral and search visits being the ones people actually stayed for. That's the number I care about.

## Two smaller things it found

**My own dev servers showed up as referrers.** Two sessions came from links clicked on my laptop's local dev server and another server I test on. They're real clicks, just mine.

**"Unassigned" means GA4 couldn't match the visit to any channel.** Two sessions, with no source and no landing page recorded. Two is noise. If it were a big share, I'd check the tag setup and my UTM links.

## Why ask instead of clicking

Everything above is possible in the GA4 interface. Comparing two weeks is in the date picker, and an Exploration can break direct traffic down by country and engagement. But that's a report I'd have to build, save and remember. Asking is one sentence, and the follow-up question is another sentence instead of a new Exploration.

The other reason is the template problem. People search for a "Google Analytics report template" because they want the same report every week without building it every week. With Claude, the template is the prompt. Save it, paste it on Monday, and ask the second question when something looks off.

## What Claude could and couldn't do

My Google Analytics connection is read-only. When I connected it, Google asked only for permission to view my Analytics data, so Claude can run any report but can't change a property, a data stream or a key event. Zeqqat's Google Analytics app has 66 tools: 34 read, 11 create, 13 edit and 8 delete. With a read-only sign-in, only the reads work, and that's what I want for reporting.

If you want to try this on your own property, the [Google Analytics MCP server page](/i/mcp-servers/google-analytics) has the steps: sign in with Google, allow read-only access, and ask.

## What I took from it

The weekly numbers alone would have told me the wrong story. The useful part was asking why, and getting the answer in one more message instead of a new report. A spike with no engagement is almost never people.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat). If you'd rather not use Google Analytics at all, I also wrote about [Umami vs Google Analytics](/i/blog/alternatives/umami-vs-google-analytics).

## FAQ

### How do I make a weekly report in GA4?

In the GA4 interface, open Reports, pick Traffic acquisition and set the date range to compare with the previous period. For a report you can repeat, build an Exploration and save it, or ask an AI connected to GA4 with the same prompt each week.

### Can Claude or ChatGPT read my Google Analytics?

Yes, through an MCP server connected to the GA4 Data API. Google has its own Analytics MCP server you run locally, and gateways like Zeqqat let you sign in with Google and use it from Claude, ChatGPT or Cursor. Read-only access is enough for reports.

### Why is my direct traffic suddenly so high in GA4?

Check engagement and session length first. If the spike has near-zero engaged sessions and sessions under a second, it's usually automated traffic, not people. Break it down by date, country and landing page to see if it came in one burst.

### What is "Unassigned" traffic in GA4?

Sessions that don't match any of GA4's default channel rules, often because the visit arrived without source information or with unusual UTM values. A few are normal. A large share points to a tagging or UTM problem.

## Sources

- [Google Analytics Data API: runReport](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport)
- [Google Analytics Data API: dimensions and metrics](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema)
- [Google Analytics MCP server](https://github.com/googleanalytics/google-analytics-mcp)
