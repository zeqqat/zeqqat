---
title: Permissions, policies and MCP URLs
nav: Permissions and MCP URLs
description: Decide what an agent may do on your Dokploy. MCP URLs, read, create, edit and delete, policies, roles, and why a call was denied.
---

Access belongs to the MCP URL an agent connected through, not to the agent. To give two agents different access, give them two MCP URLs.

## MCP URLs {#mcp-urls}

An MCP URL looks like `https://zeqqat.com/you/mcp/deployment/a39f` and belongs to one workspace. It decides which instances an agent reaches and what it may do on each.

- **Members only** URLs need a sign-in, and the person must be in the workspace.
- **Public** URLs need no sign-in and can only read. Treat the address as something anyone can use.

You can replace an MCP URL. Until the cutoff date the old one keeps working and every result tells the agent the new address. After the cutoff it lists no tools.

## Read, create, edit, delete {#kinds}

Every tool has a kind:

| Kind | Meaning |
| --- | --- |
| Read | Changes nothing |
| Create | Adds something new |
| Edit | Changes something that exists, or sends a message out |
| Delete | Removes something, or destroys data that can't be recovered |

A new MCP URL can read, create and edit. Delete is off until you turn it on.

## Policies {#policies}

When kinds are too broad, attach a policy. A policy is a list of exactly which tools may run, for example everything that reads plus deploy and redeploy. Anything not on the list is denied, including tools added by a later Dokploy version.

Policies belong to your account and are attached per instance inside an MCP URL. A policy can be public, so others can copy it. Their copy never changes when yours does.

## Roles {#roles}

The person connected also limits the agent. An admin can do everything, a member can't delete, and a viewer can only read. The stricter of the role and the MCP URL wins.

## Why a call was denied {#permissions}

A denied call was never sent to your server. It shows in Activity as blocked. To allow it, a workspace admin changes the MCP URL, or the policy's owner adds the tool to the policy. The agent can see what is allowed with `zeqqat_policy`.
