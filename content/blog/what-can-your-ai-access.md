---
title: "How to See What Your AI Can Reach in Your Apps"
seoTitle: "What Can Claude and ChatGPT Access? How to Check"
description: "See which apps Claude and ChatGPT can open, what they can do there without asking you, and how to limit or remove it. Steps for both, and for Google."
date: "2026-12-30"
keywords: "what can chatgpt access, what can claude access, claude connectors, chatgpt connectors, claude connector permissions, chatgpt permissions, is it safe to connect gmail to chatgpt, is it safe to connect gmail to claude, disconnect chatgpt from gmail, remove claude connector"
video: "ztVRFOZGfJk"
videoTitle: "Claude Secretly Checked Computers. What Is Your AI Doing?"
videoDescription: "What Claude's desktop app checked on some computers in December 2026, what your own AI can open because you connected it, and how to see and limit what it does in your apps."
videoDate: "2026-12-30T16:29:00Z"
videoLength: "PT1M16S"
---

**The short version**

- **To see what your AI can reach,** open its list of connected apps. In Claude it's [your connectors](https://claude.ai/customize/connectors/yours). In ChatGPT it's **Settings**, then **Plugins**.
- **To see what it can do there,** open each app on the list and look at its permissions. Let it read. Make it ask before it sends, changes or deletes anything.
- **To take access away,** disconnect the app there, then remove your AI on the app's side too, for example in your Google Account.
- **Watch out for Claude's Auto mode.** A tool marked "Needs approval" can run in Auto without asking you.

[video]

The video is 1 minute 16 seconds. It starts with something that happened in December 2026, and I come back to that at the end. The check below is useful whichever AI you use, and whenever you read this.

## Three questions to answer

Most of us connected our apps one at a time, on different days, each time to get one thing done. Nobody goes back to look at the whole list. So ask three things:

1. What is connected?
2. What can it do there without asking me?
3. What has it done?

I last checked the menu names below on December 30, 2026, on Claude's and OpenAI's own help pages. Menus move, so if yours looks different, look for the words connectors, plugins or apps.

## How to check in Claude

1. Open [your connectors](https://claude.ai/customize/connectors/yours). Everything on that list is an app Claude can reach.
2. Click one and find **Tool permissions**. Each tool is one thing Claude can do, like "search email" or "send email".
3. Set the ones you'll never need to **Blocked**.
4. If you don't use the app at all, choose **Disconnect**. It's on the app's page or in its three-dot menu.

Then look at the message box where you type. If it shows a permission mode, check which one you're in, because the mode changes what those settings mean:

| Tool set to | In Manual mode | In Auto mode |
| --- | --- | --- |
| Always allow | Runs | Runs, and skips Claude's safety check, except for tools marked as destructive |
| Needs approval | Asks you | **Can run without asking,** unless a safety check flags it |
| Always ask | Asks you | Asks you |
| Blocked | Never runs | Never runs |

Look at the second row. "Needs approval" sounds like a promise, but in Auto the approval can come from an automated check, and Anthropic's own help page says that check can miss risky actions. Auto is also becoming the mode that new chats start in on most paid plans. There's a third mode called Skip, and that one doesn't even do the check.

So if you want to be the one who says yes, use **Manual**, or set the tool to **Always ask**. "Always ask" is still being rolled out, so you may not have it yet.

Scheduled tasks have their own approval setting. If you have any, open them and check those too.

## How to check in ChatGPT

1. Open your profile menu, then **Settings**, then **Plugins**. Some accounts say **Apps** instead.
2. Open **Permissions** to see the default for everything.
3. Then click each app and look at its own permission, because it can be different from the default.
4. To remove one, open the three-dot menu next to the connected account and choose **Disconnect**.

There are four levels:

| Setting | What ChatGPT does |
| --- | --- |
| Always ask | Asks before it reads or changes anything |
| Allow read-only tools | Reads freely, asks before it changes anything |
| Allow low-risk tools | Also does what it judges to be low risk |
| Allow all tools | Does everything it can without asking. OpenAI marks this one as elevated risk |

The default is **low-risk**, which means ChatGPT decides what counts as low risk. I'd move it to **read-only** and loosen it later. If you'd rather watch someone click through it, [Kevin Stratvert's channel has a good 6 minute tutorial](https://www.youtube.com/watch?v=HsLFoeOF6aw), and it recommends the same setting.

## Check the other side too

Your AI's settings are one end of the connection. The app keeps its own list, and that list also shows things you connected years ago and forgot.

- **Google (Gmail, Calendar, Drive):** open [your linked apps](https://myaccount.google.com/linkedapps) and choose **Access to your Google Account**. Click the AI, then **See details**. To remove it, press **Remove access**.
- **GitHub:** open **Settings**, then **Applications**. Look at both **Authorized GitHub Apps** and **Authorized OAuth Apps**, and revoke what you don't use.
- **Anything else:** look in its settings for connected apps, integrations or API keys. If you once gave your AI a key, delete the key.

I'd do it on both sides. Then you don't have to wonder if one button did everything.

Disconnecting only stops what happens next. OpenAI says it doesn't delete your old chats or what ChatGPT has already saved to memory. If something private is in there, delete it separately.

## Is it safe to connect Gmail to ChatGPT or Claude?

I think it can be, if it only reads and has to ask before it sends. But know what you're handing over.

**In ChatGPT,** the permission OpenAI lists for Gmail is one that [Google describes](https://developers.google.com/workspace/gmail/api/auth/scopes) as reading, writing and sending your email. It can't permanently delete a message without it going through the trash first. That's everything the permission allows, even if you only ever ask it to find a receipt.

**In Claude,** the Gmail connector can search, read, draft, send, reply, forward and move email to the trash. By default it searches and reads without asking you each time.

There's one risk that no setting removes completely. Your AI reads email from strangers, and a stranger can write a line that's meant for your AI and not for you. In 2025, security researchers at Radware [sent one email with hidden instructions](https://www.radware.com/blog/threat-intelligence/shadowleak/), and ChatGPT's research agent took private details out of the test inbox and sent them to a server the researchers controlled. OpenAI has fixed that one. The trick itself still exists, and that's why sending should always wait for your yes. There's more on this in [MCP security: the risks, and what I do about them](/blog/mcp-security).

## Ask your AI what it can reach

This is a quick way to start. Paste it into a new chat:

```
List every app and tool you can reach from this chat. For each app, tell me what you can read, and what you can send, change or delete. Which of those would you do without asking me first? Don't open or change anything.
```

Then compare the answer with your settings. It only knows what's switched on in that chat, and an AI can be wrong about itself. If the two disagree, believe the settings.

## What I found when I checked mine

I use Claude, and I connect my apps to it through Zeqqat, the tool I'm building. So I did the same check on my own account.

**What's connected:** nine apps, including GitHub, Google Analytics, Search Console and the tools that run my servers. One of them was for a server I had switched off six days earlier. The connection was still there.

**What it can do without asking:** read, create and edit. Delete is off on all nine.

**What it did:** I read my last 50 requests, which covered six days. In 49 of them nothing was refused. In the other one, Claude tried to put one of my secrets in an ordinary text field, twice. Zeqqat didn't send it, because from a field like that a secret can end up somewhere else.

That third question is the hard one to answer in most setups. Claude and ChatGPT show you what they did inside each chat, but the help pages I read for this don't mention one list across all your chats.

## Where Zeqqat fits

Zeqqat is one connection from your AI to your apps. You add your apps once, and every AI you use goes through the same place. You choose what it can do in each app, deleting is off until you turn it on, and every request is written down with the reason, what was called and what was refused. It's [open source](https://github.com/zeqqat/zeqqat), so you can read what it does or run it on your own server.

If you use Claude Code, Cursor or Codex, paste this to set it up:

```
Connect to Zeqqat at https://zeqqat.com/mcp. Follow https://zeqqat.com/auth.md to sign me in. Then help me add my apps and show me what you can do.
```

If you have one AI and two apps, you don't need it. The settings above are enough. If you're not sure what a connection between an AI and an app even is, start with [What is MCP?](/blog/what-is-mcp)

## Why I wrote this

On December 27, 2026, a developer called [@WildVariable01 posted on X](https://x.com/WildVariable01/status/2137028909870858703) that Claude's desktop app had a hidden part that checked the computer it was running on.

Anthropic, the company behind Claude, [confirmed it](https://support.claude.com/en/articles/19289096-removing-a-fraud-prevention-test-from-claude). It says this was a test to catch fake accounts, that it ran from December 15 to 27, and that it reached fewer than 10% of personal accounts on the desktop app. It collected things like scrambled device IDs, antivirus status and whether a VPN was in use. Anthropic says it didn't read chats, documents or typing. It also says the code was broader than the test needed. The test is off, the code is out of the latest version, and Addy Osmani, who works on Claude Code there, [apologized on X](https://x.com/addyosmani/status/2137782466043654191): "That wasn't okay at all."

Not everyone tells it the same way. [BleepingComputer](https://www.bleepingcomputer.com/news/security/anthropic-removes-claude-app-system-scanner-after-backlash/) reports 153 system queries and a report with 136 fields. [Mo Bitar's video](https://www.youtube.com/watch?v=l86856vWoec) says 185 details and calls it spyware (he swears a lot, and it ends with an ad for his own agent). [Dr. Josh C. Simmons](https://www.youtube.com/watch?v=jqF_-rxXHkE) looked for it on his own Mac and calls it malware. Both go further than what Anthropic has confirmed.

**The list of connected apps would not have shown you that check, and Zeqqat would not have caught it.** It ran inside Claude's own app, not in the apps you connect. The choice you have there is whether to install the app at all, because you can use the same AI in your browser. Folders you've shared with a desktop app and browser extensions aren't connected apps either, so look at those separately.

But it made people ask what their AI can see, and for your email, your files and your website, you can answer that yourself in five minutes. Put a reminder in your calendar to do it again in three months.

## FAQ

### Can ChatGPT read my emails?

Only if you connected Gmail or another email app to it, or let it use a browser where you're signed in to your email. To check, open **Settings**, then **Plugins**, and look for your email app on the list.

### Can Claude access my files?

It can open the ones you give it: files you upload, files in apps you connect such as Google Drive, and folders you share with the desktop app. If you let it use your browser or your computer, it can also see what's open there. Drive is on your list of connectors. Shared folders are not, so check them in the desktop app.

### Does disconnecting an app delete what the AI already saw?

No. It stops future access. In ChatGPT, old chats and saved memories stay until you delete them. In any AI, delete the chat if you don't want it kept.

### Can I let an AI read an app but not change it?

Usually, yes. In ChatGPT choose **Allow read-only tools**. In Claude, set the tools that send, change or delete to **Blocked**. In Zeqqat, allow only **Read**.

## Sources

- [Claude Help Center: Use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities)
- [Claude Help Center: permission modes and "Always ask"](https://support.claude.com/en/articles/13345190-get-started-with-claude-cowork)
- [Claude docs: Gmail connector](https://claude.com/docs/connectors/google/gmail)
- [OpenAI Help Center: Managing app permissions in ChatGPT](https://help.openai.com/en/articles/20001495-managing-app-permissions-in-chatgpt)
- [OpenAI Help Center: Connecting and managing app accounts](https://help.openai.com/en/articles/20001494-connecting-and-managing-app-accounts)
- [OpenAI Help Center: Google app data controls](https://help.openai.com/en/articles/10408842-google-app-data-controls-faq)
- [Google: Manage links between your Google Account and other apps](https://support.google.com/accounts/answer/13533235?hl=en)
- [GitHub Docs: Reviewing your authorized GitHub Apps](https://docs.github.com/en/apps/using-github-apps/reviewing-your-authorized-integrations) and [OAuth apps](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/reviewing-your-authorized-oauth-apps)
- [Anthropic: Removing a fraud prevention test from Claude](https://support.claude.com/en/articles/19289096-removing-a-fraud-prevention-test-from-claude)
- [Radware: ShadowLeak](https://www.radware.com/blog/threat-intelligence/shadowleak/)
