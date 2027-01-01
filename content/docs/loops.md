---
title: Loops
nav: Loops
description: A loop is a job your AI repeats to move one number. How laps, workflow steps, lessons, versions and sharing work in Zeqqat.
---

A loop is a job that repeats and moves one number. "Every week, find the pages Google shows but nobody clicks, rewrite their titles, ship them" is a loop, and clicks from Google is its number. Each time it runs, it reads what it learned before, does the work, checks the number and writes down what it learned.

## How a loop works {#loops}

A loop has these parts:

- **Steps.** What happens each time, in order.
- **KPI.** The one number it tries to move. Zeqqat can read it from one of your apps after each lap.
- **Laps.** One run of the loop is a lap. The Laps tab shows what each one did, and everything it changed in your apps: what was sent, where, and what came back.
- **Lessons.** What your AI learned. The next lap starts with them.
- **Versions.** Every change to the loop, who or which AI made it, and why.

There are three kinds. A **growth** loop keeps moving its number. A **goal** loop stops when it reaches a target. A **guard** loop keeps a number where it is and acts when it slips.

## Run a loop {#run-a-loop}

Press play on a loop and paste the prompt into your AI. It is one line, like this:

```
Run the Zeqqat loop "Weekly SEO loop": https://zeqqat.com/loops/you/weekly_seo_loop
```

Zeqqat gives your AI the full instructions when it opens the loop, and says which apps still have to be connected.

## Run a loop on a schedule {#schedule}

Zeqqat can run a loop by itself, so nothing of yours has to be open. Open the loop and press **Set a schedule**:

1. Pick when it runs: every few hours, on some days at a time, or once a month.
2. Pick which AI does the steps that need thinking, and how it is paid. A loop with only workflow steps needs no AI and costs nothing.
3. Say what a lap and a month may cost at most.

To pay for the AI, connect your own [OpenRouter](https://openrouter.ai) account under Apps. Any model there that can use tools works: a cheap one such as DeepSeek for reading and counting, a dearer one such as Claude Sonnet for writing and finding causes. Free models work too, but they can be slow, and some keep what they are sent. What the steps read goes to the model you pick.

A lap runs with the access of whoever saved the schedule, through the MCP URL they picked, under the same [permissions](/i/docs/permissions) as everything else. Every call shows in Activity.

What Zeqqat does when nobody is there:

- **It never deletes anything.**
- **It asks before a new change.** The first time an AI step wants to change something in an app, the lap stops and the loop's page shows what would be sent. Say yes once, or for every lap. A check asks there too, when its rule is true.
- **It hands over what it can't do.** A step that needs your browser or your files waits for your own AI. Paste the loop's prompt, and it picks the lap up where Zeqqat stopped.
- **It stays under your limits.** Before each question to the AI, the most it can cost has to fit in what is left of the lap's limit. If it doesn't, the lap stops and says so. Once a month's laps reach its limit, no more start until the next month.
- **It shows what didn't run.** A lap that couldn't start says why on the loop's card. When Zeqqat was off at the time, one lap starts as soon as it is back. Two laps in a row that fail or make the number worse pause the loop, unless the loop says another number.

While a lap waits for you, it costs nothing and no other lap starts. After two weeks without an answer it ends. What a lap read in your apps is removed when it ends; its summary, its lessons and Activity stay.

You can also leave the schedule off and put the same one-line prompt in your AI's own schedule.

## The three kinds of steps {#steps}

| Step | Who does it |
| --- | --- |
| Workflow | Zeqqat, with no AI. The same calls every lap |
| AI | Your AI, for work that needs judgment. On a schedule, the model you picked |
| Check | You, and only when the step's rule is true |

## Workflow steps {#workflow-steps}

A workflow step passes data from one app to another. For example, it takes last week's most visited pages from Umami and has another app check them in Google. Zeqqat makes each call itself, so no AI copies numbers by hand.

- Every call goes through the same [permissions](/i/docs/permissions) as a call your AI makes, and shows in Activity.
- The first time a loop is about to change something, Zeqqat asks you once.
- A read that fails for a moment is tried again. A call that may have changed something is never sent twice. If Zeqqat can't tell whether it went through, it stops and asks you.
- When a step fails, you see what was done, what wasn't and what is unsure.
- A run is saved, so it carries on after Zeqqat restarts.
- Everything a lap changes is kept with the lap, and the same call opens in Activity. Secrets are left out.

## Make your own {#make-a-loop}

Tell your AI what you want to repeat and which number should move. It asks Zeqqat how a loop is written, agrees on the steps with you and saves it. You can also write one yourself under Loops, New loop. Changing a loop saves a new version.

A loop belongs to one workspace, whose Loops page lists it. Your account's Loops page lists every loop with its workspace. Search looks in a loop's name, its description and its apps, and the filter next to it narrows by workspace, type, and private or public. To move a loop, edit it and pick another workspace.

## Share a loop {#sharing-loops}

A loop is private until you make it public. The public page shows the steps, the KPI and the instructions. It never shows your values, your instances, your laps or your lessons. Text you wrote into a step is shown as you wrote it, so read it before you share.

Public loops are listed in the [Loops directory](/loops), which anyone can search. Anyone can copy a public loop. Their copy is private, runs only on their own apps and follows their own permissions.
