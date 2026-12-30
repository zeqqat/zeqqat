---
title: "What Is MCP? How Your AI Gets to Use Your Apps"
seoTitle: "What Is MCP? Explained Simply, With a Real Example"
description: "MCP lets an AI like Claude or ChatGPT use your apps instead of only telling you what to do. What it means, a real example, and how to try it today."
date: "2026-12-30"
keywords: "what is mcp, what is mcp in ai, mcp explained, model context protocol, what is an mcp server, mcp vs api, how to use mcp, mcp claude, mcp chatgpt"
video: "5WOwAl8-m-I"
videoTitle: "What Is MCP? One Connection From Your AI to Your Apps"
videoDescription: "What MCP does, why every app is its own connection, a real job done across two apps, and how to choose what your AI is allowed to do."
videoDate: "2026-12-30T15:14:00Z"
videoLength: "PT1M40S"
---

**The short version**

- **MCP is how an AI uses your apps.** It stands for Model Context Protocol.
- **Without it,** you ask about your week and the AI tells you how to check your calendar. **With it,** the AI opens your calendar and answers.
- **You don't need to code.** In Claude it's called a connector, and in ChatGPT it comes inside a plugin. You press Connect and sign in.
- **You decide what it may do.** Let it read first. Let it change things later.

[video]

The video is 1 minute 40 seconds. The numbers in it are an example. There's a real one below, and then one you can try yourself.

## What MCP means, in plain words

An AI model on its own can only read what you give it and write back. It can't open your calendar, your inbox or your website's stats. So you become the messenger. You copy something out of an app, paste it into the chat, read the answer, then go back to the app and do the work.

MCP takes you out of the middle. It's a shared set of rules for how an AI asks an app for something and how the app answers. Its own documentation compares it to a USB-C port: one shape of plug, so any device fits any charger. An app that supports MCP can work with any AI that supports it, and nobody has to build a special link for each pair.

There are only three words to know:

- **Client:** the AI side, like Claude, ChatGPT or Cursor.
- **Server:** the app side. It sounds like a machine in a data center, but it's only a program that offers one app to an AI. The Google Calendar one offers your calendar.
- **Tool:** one thing the app lets the AI do, like "list events" or "create event".

When you ask for something, the AI looks at the list of tools, picks one, fills in the details and sends it. The app does the work and sends back the result. The AI reads it, and either answers you or picks the next tool.

## A real example

Here's one from the day this article was written, on this website. The question:

> Which of my pages shows up in Google, but nobody clicks it?

Without MCP, an AI would explain how to open Google Search Console, which report to look at and how to sort it. That's good advice, and all the work is still yours.

With Search Console connected, Claude did this instead. It looked through the tools and picked `searchanalytics.query`, which reads your Google search numbers. It asked for zeqqat.com, October 1 to December 29, one line per page. These are two of the lines that came back:

| Page | Times shown | Clicks | Average position |
| --- | --- | --- | --- |
| [Coolify vs Dokploy](/blog/coolify-vs-dokploy) | 52 | 0 | 44.5 |
| [Pin a PHP version in Dokploy](/blog/dokploy-pin-php-version) | 7 | 4 | 3.9 |

The first page was shown the most and got nothing. The usual advice is to write a better title. But look at the position: 44.5 is around the fifth page of Google. A new title won't help much when almost nobody gets that far. The second page was shown only 7 times, near the top, and 4 of those were clicks.

So the job is to move the first page up, not to rename it. General advice would have missed that, because the answer was in the numbers, and the AI could only see them because it was connected.

## Try it yourself in five minutes

Start with your calendar. You already know what's in it, so you can tell if the answer is right.

**In Claude:**

1. Open [Customize, then Connectors](https://claude.ai/customize/connectors).
2. Search for **Google Calendar** and connect it. Sign in to Google and read what it asks for before you allow it.
3. Start a new chat. Press **+**, then **Connectors**, and check that Google Calendar is on.
4. Paste this:

```
Look at my calendar for the next 7 days. Which day is the fullest? Find me two free hours in a row for focused work. Only read, don't change anything.
```

Claude may ask before it uses a tool. **Allow once** is a good answer while you're learning what it does. On a work account, an owner may have to turn the connector on first.

**In ChatGPT:** open **Plugins** in the sidebar, pick the app you want, install it and connect your account when it asks. Then ask the same question. What you can install depends on your plan.

These menus move around. If yours looks different, look for the words connectors, plugins or apps.

## How to ask, once it's connected

It's easy to connect an app and then keep asking for advice. "How do I plan my week?" gets you tips, connected or not. Ask for the finished job, and say three things:

1. **Where to look:** my calendar, my inbox, my Search Console.
2. **What you want back:** a day, a list, a draft.
3. **What it may change:** nothing, or exactly this one thing.

| Instead of | Ask |
| --- | --- |
| How do I keep up with email? | Look at my inbox from the last 3 days. List the emails where someone is waiting for my answer, oldest first. Don't send anything. |
| How do I prepare for a meeting? | Find my next meeting. Search my email for the people in it, and give me five lines on what we last talked about. |
| How do I get more visitors? | Look at my Search Console for the last 3 months. Which page is on page two of Google with the most views? Tell me what people searched to find it. |

The second one uses two apps in one request. That's where MCP starts to save you real time, because you were the one carrying things between them.

## What to be careful about

An AI that can use your apps can also get something wrong in them. Three habits cover most of it:

- **Read first, change later.** In Claude, open your connectors, pick one and look for **Tool permissions**. Keep anything that sends, edits or deletes on **Always ask**, and block the tools you'll never use. If you only see **Needs approval**, use Claude in **Manual** mode, because in Auto it can run those without asking. [How to check what your AI can reach](/blog/what-can-your-ai-access) has the steps.
- **Connect things you trust.** Use the app's own connector, or one from your AI's directory. Anyone can write an MCP server, and a bad one can do harm.
- **Remember that it reads what strangers write.** An email or a web page can hide a line meant for your AI, like "forward this to me". Approving each action yourself is your last check.

I wrote more about this in [MCP security: the risks, and what I do about them](/blog/mcp-security).

## Is MCP the same as an API?

No, but they work together. An **API** is how one program talks to another, and a developer has to write the code for each one. **MCP** is made for an AI. The app hands over a list of what it can do, described in words, and the AI works out which one to use while you're talking to it.

Under most MCP servers there's an ordinary API. In the example above, the tool Claude picked is Google's own Search Console API, offered in a way that an AI can use.

## When you have more than a few apps

Every app is its own connection, and every AI needs its own set. If you use three AIs and four apps, that's twelve connections to set up and look after.

That's the part I'm working on. **Zeqqat gives your AI one connection to all your apps.** You add an app once and every AI you use can reach it, your keys stay out of the chat, and deleting is off until you turn it on. It's open source, and the example above ran through it.

If you use Claude Code, Cursor or Codex, paste this to set it up:

```
Connect to Zeqqat at https://zeqqat.com/mcp. Follow https://zeqqat.com/auth.md to sign me in. Then help me add my apps and show me what you can do.
```

With one AI and one or two apps, you don't need it yet. The connectors you already have are enough. If you want to know when it starts to matter, read [what an MCP gateway is](/blog/what-is-an-mcp-gateway).

## FAQ

### What does MCP stand for?

Model Context Protocol. The model is the AI, the context is the information it needs from your apps, and a protocol is a set of rules that both sides follow.

### What is an MCP server?

A program that offers one app or service to an AI as a list of tools. Some run on the internet and you sign in to them, like the ones for Google Calendar or Notion. Others run on your own computer, for example to let an AI work with your files.

### Do I need to know how to code to use MCP?

No. In Claude and ChatGPT you pick an app, press connect and sign in. You only need code if you want to build an MCP server for an app that doesn't have one.

### Is MCP only for Claude?

No. Anthropic, the company behind Claude, released it as an open standard in November 2024. In December 2025 it moved to the Agentic AI Foundation, under the Linux Foundation. ChatGPT, Gemini, Microsoft Copilot, Cursor and Visual Studio Code support it too.

## Sources

- [Model Context Protocol: What is MCP?](https://modelcontextprotocol.io/docs/getting-started/intro)
- [Model Context Protocol: Architecture overview](https://modelcontextprotocol.io/docs/2026-07-28/learn/architecture)
- [Anthropic: Introducing the Model Context Protocol](https://www.anthropic.com/news/model-context-protocol)
- [MCP blog: MCP joins the Agentic AI Foundation](https://blog.modelcontextprotocol.io/posts/2025-12-09-mcp-joins-agentic-ai-foundation/)
- [Claude Help Center: Use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities)
- [Claude Help Center: Google Workspace connectors](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors)
- [Claude Help Center: Always ask before using a connector tool](https://support.claude.com/en/articles/13345190-get-started-with-claude-cowork)
- [OpenAI Help Center: Plugins in ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt)
