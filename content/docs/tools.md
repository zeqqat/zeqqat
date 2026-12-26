---
title: The tools your agent sees
nav: Tools
description: Zeqqat gives an agent a few built-in tools to search, describe and run every tool of your apps. What each one does and why calls need a reason.
---

An app's API can have hundreds of endpoints. Loading them all into an agent would fill its context before you asked anything, so Zeqqat gives it a few built-in tools that find the rest.

## The built-in tools {#overview}

| Tool | What it does |
| --- | --- |
| `zeqqat_search` | Finds tools for a task |
| `zeqqat_describe` | Shows one tool's inputs and outputs |
| `zeqqat_read`, `zeqqat_create`, `zeqqat_edit`, `zeqqat_delete` | Runs a tool of that kind on one instance |
| `zeqqat_whoami` | Says which account, workspace and instances it has |
| `zeqqat_policy` | Shows what is allowed on each instance |
| `zeqqat_secret` | Creates a random secret the agent never sees |
| `zeqqat_check` | Tests whether an address loads, or whether a port on a Dokploy server is open |
| `zeqqat_activity` | Reads the activity log |
| `zeqqat_loop` | Runs a [loop](/i/docs/loops), or helps you make one |
| `zeqqat_docs` | Answers questions about Zeqqat from these docs |
| `zeqqat_import` | Adds an app from its OpenAPI spec |
| `zeqqat_feedback` | Suggests a better summary for a tool |

## Search, describe, run {#run}

The agent searches for a task such as "deploy", describes the tool it picked, then runs it with the run tool for its kind. It passes the tool's name (for example `application.deploy`), the instance name and the inputs.

There is one run tool per kind so that your AI app can treat them differently: let reads go through and ask you before edits or deletes. A tool sent through the wrong one is refused, and the error names the right one.

If a required input is missing, the call fails and lists what is missing.

## Every call needs a reason {#reason}

Search, describe and run each take a `reason`: one line saying what you asked for. Calls with the same reason are grouped into one request in Activity, so you read your history as things you asked for, not as a list of API calls. A call without a reason is refused.

They also ask which `model` the agent runs on, and Activity shows it next to the agent. MCP has no way to check that, so read it as what the agent reported. An agent that isn't told its model says `unknown`.

## Context on every result {#context}

Each result starts with the account, the workspace, the MCP URL and the instances it reaches, plus any notice you should know about, such as an MCP URL that is about to be turned off. `zeqqat_whoami` adds who is connected, dashboard links and the Zeqqat version, so the agent can tell you when your install is behind.

## How search learns {#feedback}

Search matches the words of a query against each tool's name, summary, path and tags. When a search misses a tool that the agent then runs for the same request, Zeqqat remembers the words, so the next search finds it.
