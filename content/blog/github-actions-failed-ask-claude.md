---
title: "I Connected Claude to GitHub and Asked Why My CI Failed. It Was My Own Fix"
seoTitle: "Connect Claude to GitHub: Why Did My CI Fail?"
description: "I connected Claude to GitHub and asked which Actions runs failed this week. One did. A security rule I added that day was blocking my own test users."
date: "2026-12-20"
keywords: "connect claude to github, claude github integration, chatgpt github, github actions failed, github actions logs, github mcp, github ai agent, why did my github action fail"
---

Short answer: **once Claude can read your GitHub, "why did CI fail" is one question instead of five tabs.** I asked which of my GitHub Actions runs failed this week. Out of the last 30, one failed and one was cancelled. The failure was the end-to-end test job, and the cause was a rule I'd added to sign-ups that same day. It blocked the test users my own test server creates.

I push to Zeqqat's main branch several times a day, and every push runs three workflows: CI, Release and a publish to the MCP Registry. I don't watch them. If one fails, I usually find out later, when something else is off.

This week I connected Claude to GitHub through Zeqqat and asked it to look for me.

## What I asked

"Which of my GitHub Actions runs failed this week, and why?"

Claude listed the workflow runs for the repository. The repo has 714 runs in total. It read the latest 30, which covers this week:

- 28 succeeded
- 1 was cancelled (a CI run I replaced with a newer push a few minutes later)
- 1 failed: CI on Dec 18 at 16:24 UTC

The cancelled one isn't a problem. GitHub cancels a run when a newer push to the same branch supersedes it, and the next run passed.

## Finding the failing step

The failed run had four jobs. Claude listed them:

| Job | Result |
| --- | --- |
| check (typecheck, lint, unit tests) | success |
| image (Docker build) | success |
| no-claude-md | success |
| e2e | failure |

Then the steps of the e2e job. Install, Playwright browsers and the production build all passed. The step that failed was `pnpm test:e2e`, four seconds after it started. A test suite that dies in four seconds isn't a slow or flaky test. Something stopped it at the door.

## The cause was in the next commit

Claude looked at the commit that ran next, eleven minutes later. The commit message said it straight: the invite rule on self-hosted installs should only check sign-ins.

Here's the story. That day I had closed sign-ups on self-hosted Zeqqat. Google, GitHub and email code sign-ups only make a new account for the first person or someone with an invite. Good rule. But the e2e tests start a self-hosted server that creates its own test users, and the new rule treated those as sign-ups and refused them. Every test that needed a user failed before it ran.

The fix was one condition in the auth code: only apply the rule when the account comes from a real sign-in request. Accounts the app creates itself don't come with one, so they pass.

```diff
-          if (edition() !== "cloud" && !(await socialSignUpAllowed(user.email, !!user.emailVerified))) {
+          if (edition() !== "cloud" && ctx?.path && !(await socialSignUpAllowed(user.email, !!user.emailVerified))) {
```

The next CI run passed, and every run since has too.

## What Claude did and didn't touch

Everything above was reading: list the runs, list the jobs, read the commit. It used three GitHub API calls through Zeqqat:

- `actions/list-workflow-runs-for-repo`
- `actions/list-jobs-for-workflow-run`
- `repos/get-commit`

It didn't re-run anything, comment on anything or push anything. My GitHub connection allows reading, creating and editing, with deletes off. Zeqqat's GitHub app has 1,307 tools: 680 read, 144 create, 280 edit and 203 delete. If I'd asked Claude to open a pull request with a fix, it could. If I'd asked it to delete a branch, Zeqqat would refuse before GitHub heard about it.

The GitHub App only sees the repositories I picked when I installed it. Claude can't wander into anything else.

## Claude, ChatGPT or Cursor

The same connection works in any AI that supports MCP. I asked in Claude, but the Zeqqat link is the same in ChatGPT, Cursor or Claude Code. That's the point of connecting GitHub once instead of setting it up in every tool.

If you want to try it, the [GitHub MCP server page](/i/mcp-servers/github) has the steps: sign in, install the Zeqqat GitHub App on the repositories you want, and ask. I also compared [GitHub's own MCP server with a gateway](/i/blog/mcp-gateways/github-mcp) if you're choosing between them.

## What I took from it

A failing test that dies in four seconds is almost never about the test. It's about setup. And the commit right after a failure often explains it better than the log does, because that's where whoever fixed it wrote down why. Claude found both in under a minute, without me opening a single Actions page.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## FAQ

### How do I connect Claude to GitHub?

Use a GitHub MCP server. GitHub runs its own remote server that you add to Claude with a GitHub token, or you can go through an MCP gateway like Zeqqat, which signs in with a GitHub App you install only on the repositories you choose.

### Can ChatGPT read my GitHub repository?

Yes, through an MCP connector. ChatGPT supports remote MCP servers, so the same GitHub MCP link you use in Claude works there too.

### Where do I find why a GitHub Action failed?

Open the run, then the failed job, then the failed step. The step's log has the error. Over the API, list the jobs for the run to find the failed step, then download that job's logs. If someone already fixed it, the next commit's message often says why.

### Why was my GitHub Actions run cancelled?

Usually because a newer push to the same branch replaced it, when the workflow uses a concurrency group with cancel-in-progress. Someone can also cancel a run by hand.

## Sources

- [GitHub REST API: Workflow runs](https://docs.github.com/en/rest/actions/workflow-runs)
- [GitHub REST API: Workflow jobs](https://docs.github.com/en/rest/actions/workflow-jobs)
- [GitHub REST API: Commits](https://docs.github.com/en/rest/commits/commits)
- [GitHub Docs: Set up the GitHub MCP server](https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp-in-your-ide/set-up-the-github-mcp-server)
