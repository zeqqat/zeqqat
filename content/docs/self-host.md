---
title: Self-host Zeqqat on Dokploy or Coolify
nav: Self-host
description: Run Zeqqat on your own Dokploy or Coolify, or anywhere with Docker Compose. The ways to install it, every setting, updates and backups.
---

Zeqqat is one container and a Postgres database. If you run Dokploy or Coolify, you have everything it needs. Your API keys then stay on your own server.

## Choose how to install {#ways}

| Way | Good for |
| --- | --- |
| [Coolify](/i/docs/self-host-coolify) | Your own Coolify. Paste one file, and Coolify makes the passwords and keys |
| Set up from zeqqat.com | The least work on Dokploy. Zeqqat installs itself there |
| Dokploy template | Installing from inside Dokploy. The template is pinned to an old version, so update after installing |
| Docker Compose | Dokploy, or any server with Docker, with full control of the settings |

## Coolify {#coolify}

Coolify has [a page of its own](/i/docs/self-host-coolify), with the file to paste, the domain, updates and backups.

## Set up from zeqqat.com {#from-cloud}

1. [Create an account](https://zeqqat.com/signup) and add your Dokploy.
2. Open **Self-host** in your account and follow the steps. Zeqqat creates the project, sets the variables, adds a domain and deploys.
3. Open the claim link to create the first account on your new install. That account owns it.

## Dokploy template {#template}

Open [the Zeqqat template](https://dokploy.com/templates/zeqqat) in Dokploy and deploy it. It is still pinned to version 0.1.0, so change the image tag to the latest [release](/releases) and redeploy.

## Docker Compose {#compose}

1. In Dokploy, create a **Docker Compose** service from `https://github.com/zeqqat/zeqqat`, or paste its `docker-compose.yml`.
2. Set the variables below.
3. In **Domains**, click **Generate** for a free address that points at your server, or use your own domain. Point it at the `zeqqat` service, port `3000`, with HTTPS on.
4. Deploy, open the address and create the first account.

Without Dokploy or Coolify, the same file works with `docker compose up -d` after you copy `.env.example` to `.env` and fill it in.

## Settings {#settings}

| Variable | Needed | What it is |
| --- | --- | --- |
| `ZEQQAT_PUBLIC_URL` | yes | The address people and agents use to reach your install |
| `POSTGRES_PASSWORD` | yes | Password for the bundled Postgres |
| `BETTER_AUTH_SECRET` | yes | Session secret: `openssl rand -base64 32` |
| `ZEQQAT_ENCRYPTION_KEY` | yes | Encrypts stored API keys: `openssl rand -base64 32` |
| `ENABLED_AUTH_PROVIDERS` | no | Any of `password`, `github`, `google`, `email`. Default `password` |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | for GitHub sign-in | A GitHub OAuth app |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for Google sign-in | A Google OAuth client |
| `MAIL_FROM` with `SMTP_URL` or `RESEND_API_KEY` | for email sign-in | How Zeqqat sends mail |
| `ZEQQAT_GITHUB_APP_CLIENT_ID`, `ZEQQAT_GITHUB_APP_CLIENT_SECRET`, `ZEQQAT_GITHUB_APP_SLUG` | for connecting GitHub by signing in | A GitHub App, apart from the sign-in app. Callback URL: your address + `/api/app-oauth/callback` |
| `ZEQQAT_GOOGLE_APPS_CLIENT_ID`, `ZEQQAT_GOOGLE_APPS_CLIENT_SECRET` | for connecting Google Analytics and Search Console | A Google OAuth client with your address + `/api/app-oauth/callback` as a redirect URI. Without these, the Google sign-in client is used |

Keep `ZEQQAT_ENCRYPTION_KEY` somewhere safe and include it in your backups. With a new key, the stored API keys can't be read and you have to add them again.

## Use HTTPS {#https}

Agents such as Claude need an `https` address. If your install is on plain `http`, the app shows a banner, and a workspace admin whose Dokploy runs the install can turn on a Let's Encrypt certificate from it. On Coolify, set the domain to `https` in **Domains**.

## Invite your team {#team}

The first account owns the install. Everyone else joins with an invite link from the **Members** page. That holds for every sign-in method: with Google, GitHub or email codes turned on, only the first person and people with an open invite can make an account. An invite matched this way needs an email the provider has verified. Without a mail server, that page is also where the owner makes a password reset link.

## Updates and backups {#updates}

Update by pulling a newer image tag and redeploying. Database changes are applied when the app starts. Back up the Postgres volume: it holds your accounts, policies, encrypted keys and activity log.

## The install ping {#ping}

A self-hosted install sends zeqqat.com a small ping when it starts, a few times on its first day, and once a day after that: a random looking install ID, the version, whether it started, which kinds of apps are connected (such as Dokploy), whether an agent is connected, and a rough range of how many calls were made that week. No names, emails, addresses, keys or the content of any call are sent. Set `ZEQQAT_TELEMETRY=0` to turn it off.
