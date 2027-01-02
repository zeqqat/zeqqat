---
title: "6 Open Source Tools That Make a Tiny Team Look Huge"
seoTitle: "6 Useful GitHub Repos for a Tiny Team or a Startup"
description: "Six open source repos that take a whole job off a small team: coding, security, demo videos, writing, chores and your app data. What each does, and its catch."
date: "2027-01-02"
keywords: "useful github repos, open source tools for startups, best open source ai tools, github repos for founders, t3 code, strix ai pentest, openscreen, humanizer skill, openmausbot, open source ai agents"
video: "tgOHlPHac6I"
videoTitle: "6 GitHub Repos That Make a Tiny Team Look Huge"
videoDescription: "Six open source repos, the one job each does for a small team, and the thing to change before you trust it."
videoDate: "2027-01-02T11:38:05Z"
videoLength: "PT2M19S"
---

[video]

**The short version**

- **To run several coding agents at once,** use [T3 Code](https://github.com/pingdotgg/t3code).
- **To find the holes in your app before somebody else does,** use [Strix](https://github.com/usestrix/strix).
- **To make a demo video,** use [OpenScreen](https://github.com/getopenscreen/openscreen). Check the name before you download, because there are two.
- **To fix writing that sounds like AI,** use [Humanizer](https://github.com/blader/humanizer).
- **To hand off small daily jobs,** use [OpenMausBot](https://github.com/milind-soni/OpenMausBot).
- **To let your AI see how the business is doing,** use [Zeqqat](https://github.com/zeqqat/zeqqat).
- **Don't install all six.** Pick the job you keep putting off.

The video is 2 minutes 18 seconds. Below is the same list, with how to start each one and the setting I'd change first.

I use T3 Code and Zeqqat, and I've tried OpenMausBot. The other three are here for what their own pages show, so try them on something small first.

## Each tool creates the next job

Lists like this are usually six things that have nothing to do with each other. These are in order, because that's how the work arrives:

1. You write more code, so you can't read all of it.
2. You can't read all of it, so something has to test it.
3. It works, so now people have to see it.
4. They see it, so the words on the page have to sound like you.
5. They come, so there's an inbox.
6. You're busy answering, so you stop looking at the numbers.

Find the step where you're stuck. Start there and skip the rest.

## 1. T3 Code: run three coding agents from your phone

[T3 Code](https://github.com/pingdotgg/t3code) is one window for the coding agents you already use, like Claude Code, Codex and Cursor. One agent builds the checkout, one fixes a bug, one writes the tests. When you start a thread, choose **New worktree**. That gives each agent its own copy of the project, so they don't write over each other. The phone app shows what they're doing and lets you answer them.

**To start:** get it from [t3.codes/download](https://t3.codes/download), or try it once without installing:

```
npx t3@latest
```

**Change this first:** new threads start in **Full access**, which means an agent can run commands and edit files without asking you. Open **Settings**, then **Threads**, then **New threads**, and set **Permissions** to **Supervised**.

| Mode | What it does |
| --- | --- |
| Supervised | Asks before commands and file changes |
| Auto-accept edits | Edits files, may still ask about the rest |
| Auto | Lets the agent's own check decide what's risky |
| Full access | Runs and edits without asking |

Supervised sounds slow, but the question comes to your phone. You say yes from wherever you are.

## 2. Strix: attack your own app first

[Strix](https://github.com/usestrix/strix) is a group of AI agents that try to break into your app the way a hacker would. Many scanners give you a long list of maybes. Strix tries the attack, and shows you the proof when it works.

Its own demo is a good example. It puts a negative number of items in a shop's cart and places the order. The shop accepts it, with a total of minus $149.90. Nobody would have found that by reading the code quickly, because every line looks fine.

**To start:** you need Docker running and a key for an AI model. Install it from the [quick start](https://docs.strix.ai/quickstart), then point it at your project:

```
strix --target ./my-app
```

**Be careful with this one:** only run it on something you own or have permission to test. Use a test copy and not the live site, because it really does try things. And you pay for the AI model it uses, so watch the cost of the first run.

## 3. OpenScreen: a demo video from one sentence

[OpenScreen](https://github.com/getopenscreen/openscreen) records your screen and adds the smooth zooms you see in good product videos. You can use it by hand like any screen recorder. Or you can paste this into Claude Code, Codex or Cursor:

```
Install the OpenScreen demo skill with `npx skills add getopenscreen/openscreen --skill openscreen-demo -y`, then follow it to make a demo video of this feature.
```

Your agent asks before it installs the app. Then you open a new session and say "continue the OpenScreen demo". From there it plans the video, records, adds the zooms and exports an MP4.

**Watch the name:** the OpenScreen with the most stars, `siddharthvaddem/openscreen`, is archived. Its own page says it's no longer maintained and sends you to `getopenscreen/openscreen`. That's the one you want.

This is worth doing with any repo. Stars tell you what was popular. Before you install something, look at two other things: the date of the last change, and whether there's an "archived" notice at the top.

## 4. Humanizer: take the AI out of your writing

[Humanizer](https://github.com/blader/humanizer) is a skill, which means a set of instructions your AI follows. You give it a draft, and it removes the patterns that make people stop reading. Here's one of its own examples:

| You give it | It gives you back |
| --- | --- |
| It's not just a 10-second delay, it's a smarter way to catch typos. | You have ten seconds after hitting send to pull an email back. |

The second one is better because it says what the thing does. You can use that test without any tool: if a sentence would fit any product, cut it.

**To start:**

```
npx skills add blader/humanizer
```

Then say "Humanize this:" and paste your text. If you also paste two or three paragraphs that you wrote yourself, it copies how you sound.

**Check this after:** it can add details that weren't in your draft. Its own page says so. Ask it to use only the facts you gave it, and read every number before you publish.

## 5. OpenMausBot: one bot for each daily job

[OpenMausBot](https://github.com/milind-soni/OpenMausBot) looks like a chat app, but every contact is an AI agent. You make one for the inbox, one that watches competitors, one that sorts bug reports. They run on your own computer and can use the Claude or ChatGPT plan you already pay for.

**To start:** download it from the [releases page](https://github.com/milind-soni/OpenMausBot/releases/latest). It does a lot, and that's the hard part. So make one bot, give it one job, and leave it alone for a week. Add the second one when you trust the first.

**Change this first:** like T3 Code, a new bot starts with **Full access**. Set it to **Ask**, above all if it can send email.

A good first job is one you can check in ten seconds, like "every morning, list the emails where someone is waiting for my answer". A bad first job is "handle my inbox", because you won't know when it's wrong.

## 6. Zeqqat: let your AI see your business

The five above do work. None of them knows how the business is doing, because your numbers are in Search Console, Analytics, GitHub and the rest. So you end up copying them into a chat.

Zeqqat connects all your apps to your AI with one link. You choose what your AI can do in each app, deleting is off until you turn it on, and every request is written down. It's [open source](https://github.com/zeqqat/zeqqat), so you can read what it does or run it on your own server.

**Here's how I use it.** My site has 80 pages, and Google didn't have most of them. Now, in the morning, Claude goes through Zeqqat and checks all 80. It picks the next six that are missing and asks Google to add them. Google only takes about six requests a day, so it has to be a small job that repeats. Claude writes down which pages it asked for, and the next morning starts from there.

| Check | Pages in Google, out of 80 |
| --- | --- |
| First | 6 |
| Second | 12 |
| Third | 18 |
| Fourth | 23 |
| Fifth | 29 |
| Sixth | 36 |

I can't say that all of it came from asking. Google finds pages by itself too. But I was never going to check 80 pages by hand every morning, and that's the kind of job to give away.

If you use Claude Code, Cursor or Codex, paste this to set it up:

```
Connect to Zeqqat at https://zeqqat.com/mcp. Follow https://zeqqat.com/auth.md to sign me in. Then help me add my apps and show me what you can do.
```

OpenMausBot and the agents inside T3 Code can use the same link. If you have one AI and one app, you don't need it yet. The [connectors you already have](/blog/what-is-mcp) are enough.

## How to choose the first one

| If this is you | Start with |
| --- | --- |
| I wait for one agent to finish before I start the next thing | T3 Code |
| I ship code that nobody has reviewed | Strix |
| The feature is done and nobody knows | OpenScreen |
| My website sounds like everyone else's | Humanizer |
| I do the same small thing every morning | OpenMausBot |
| I keep pasting numbers into a chat | Zeqqat |

Then do three things before you trust it:

1. **Find the permission setting.** Two of these six start with full access. Turn it down first and loosen it later.
2. **Give it one real job.** A test job tells you nothing, because you don't care about the answer.
3. **Check the result by hand the first few times.** If checking takes longer than doing it, it's the wrong job.

There's more on that first point in [how to see what your AI can reach in your apps](/blog/what-can-your-ai-access).

## FAQ

### Are these tools free?

The code of all six is open source, under the MIT or Apache 2.0 license. That doesn't mean they cost nothing to run. Strix needs a key for an AI model, which you pay for as you use it. T3 Code and OpenMausBot use the AI plan you already have.

### Do I need to know how to code?

Not for OpenScreen, OpenMausBot or Humanizer. They have an installer, or a prompt you can copy. T3 Code and Strix are for people who have a code project. Zeqqat has a hosted version, so you only need a server if you want to run it yourself.

### How do I know if a GitHub repo is safe to install?

You can't be certain, but a few checks help. Install from the link on the project's own page, look at when it was last changed, read the permissions it asks for, and try it on something you can afford to lose. Stars only show that many people noticed it.

### Can I use them together?

Yes. They don't depend on each other, so you can add one at a time. Claude Code, for example, can run inside T3 Code, use Humanizer and OpenScreen as skills, and reach your apps through Zeqqat.

## Sources

- [T3 Code: permission modes](https://github.com/pingdotgg/t3code/blob/main/docs/user/permission-modes.md)
- [Strix: README and demo](https://github.com/usestrix/strix)
- [OpenScreen: README](https://github.com/getopenscreen/openscreen) and the [archived original](https://github.com/siddharthvaddem/openscreen)
- [Humanizer: README](https://github.com/blader/humanizer)
- [OpenMausBot: README](https://github.com/milind-soni/OpenMausBot) and [adding your own MCP servers](https://github.com/milind-soni/OpenMausBot/blob/main/docs/custom-mcp-servers.md)
- [Zeqqat: README](https://github.com/zeqqat/zeqqat)
