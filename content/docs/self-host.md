---
title: Self-host Zeqqat on your own server
nav: Self-host
description: Run Zeqqat on your own server with just Docker, on Coolify or on Dokploy. The ways to install it, every setting, updates and backups.
---

Zeqqat is one container and a Postgres database. Any server with Docker can run it, and you choose how: with just Docker, on Coolify or on Dokploy. Your API keys then stay on your own server. If you would rather not run anything, use [zeqqat.com](https://zeqqat.com), which has the same features and is free too.

## Choose how to install {#ways}

| Way | Good for |
| --- | --- |
| [Your own server](#docker) | Any server with Docker and no platform on it |
| [Coolify](/i/docs/self-host-coolify) | Your own Coolify. Paste one file, and Coolify makes the passwords and keys |
| [Dokploy](#dokploy) | Your own Dokploy. Install it from zeqqat.com, from the template or as a Docker Compose service |

## Your own server {#docker}

You need Docker with Compose, and a domain that points at the server.

1. Get the files:

```bash
git clone https://github.com/zeqqat/zeqqat.git
cd zeqqat
cp .env.example .env
```

2. In `.env`, set the four values marked as needed in [Settings](#settings), and `ZEQQAT_SETUP_TOKEN` to a value of your own (without it, Zeqqat makes a [setup token](#setup-token) and prints it in its log). `ZEQQAT_PUBLIC_URL` is your domain, for example `https://zeqqat.example.com`.
3. In `docker-compose.yml`, uncomment `ports` and the line under it, and change that line to `- "127.0.0.1:3000:3000"`. Only the server itself can then reach that port.
4. Start it:

```bash
docker compose up -d
```

5. Put a web server that handles HTTPS in front of port 3000. With [Caddy](https://caddyserver.com), this is the whole config, and it gets the certificate for you:

```
zeqqat.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

6. Open your address, create the first account with your setup token (it owns the install) and [connect your AI](/i/docs/get-started#connect).

To try it on your own computer first, keep `ZEQQAT_PUBLIC_URL=http://localhost:3000` and skip step 5. AI apps that run in the cloud, such as Claude on the web, can't reach it there.

## Coolify {#coolify}

Coolify has [a page of its own](/i/docs/self-host-coolify), with the file to paste, the domain, updates and backups.

## Dokploy {#dokploy}

There are three ways to install it on Dokploy. All of them give you the same Zeqqat.

### From zeqqat.com {#from-cloud}

1. [Create an account](https://zeqqat.com/signup) and connect your Dokploy under **Apps**.
2. In your account's **Settings**, open **Self-host**, click **Choose where** and pick **Dokploy**. Zeqqat creates the project, sets the variables, adds a domain and deploys.
3. Open the claim link to create the first account on your new install. That account owns it.

### From the template {#template}

Open [the Zeqqat template](https://dokploy.com/templates/zeqqat) in Dokploy and deploy it. Its image tag says 0.1.0, which always gets the latest [release](/releases). Open the `zeqqat` service's logs, copy the [setup token](#setup-token) and create the first account with it.

### As a Docker Compose service {#compose}

1. In Dokploy, create a **Docker Compose** service from `https://github.com/zeqqat/zeqqat`, or paste its `docker-compose.yml`.
2. Set the variables below.
3. In **Domains**, click **Generate** for a free address that points at your server, or use your own domain. Point it at the `zeqqat` service, port `3000`, with HTTPS on.
4. Deploy, open the address and create the first account with your setup token.

## The setup token {#setup-token}

The first account on an install owns it. To make sure that is you and not a stranger who found the address first, creating it takes a setup token. Every new install has one:

| How you installed it | Where the token is |
| --- | --- |
| You set `ZEQQAT_SETUP_TOKEN` | The value you set |
| Coolify, with the file from the guide | `SERVICE_PASSWORD_SETUP` under **Environment Variables** |
| From zeqqat.com | Your **Self-host** page on zeqqat.com. The claim link fills it in |
| Anything else | The `zeqqat` container's log, on the line that says `Setup token:` |

With Docker Compose, this shows it:

```bash
docker compose logs zeqqat | grep 'Setup token'
```

You paste it into the sign-in page once. After the first account exists the token does nothing, Zeqqat stops printing it, and everyone else joins with an [invite](#team). Installs that already have an account never ask for it.

If an AI sets Zeqqat up for you, it tells you where the token is. Paste it into the page yourself, not into the chat.

## Settings {#settings}

| Variable | Needed | What it is |
| --- | --- | --- |
| `ZEQQAT_PUBLIC_URL` | yes | The address people and agents use to reach your install |
| `POSTGRES_PASSWORD` | yes | Password for the bundled Postgres, letters and numbers only: `openssl rand -hex 24` |
| `BETTER_AUTH_SECRET` | yes | Session secret: `openssl rand -base64 32` |
| `ZEQQAT_ENCRYPTION_KEY` | yes | Encrypts stored API keys: `openssl rand -base64 32` |
| `ZEQQAT_SETUP_TOKEN` | no | The [setup token](#setup-token) the first account needs: `openssl rand -hex 24`. Without it, Zeqqat makes one and prints it in its log |
| `ENABLED_AUTH_PROVIDERS` | no | Any of `password`, `github`, `google`, `email`. Default `password` |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | for GitHub sign-in | A GitHub OAuth app |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for Google sign-in | A Google OAuth client |
| `MAIL_FROM` with `SMTP_URL` or `RESEND_API_KEY` | for email sign-in | How Zeqqat sends mail |
| `ZEQQAT_GITHUB_APP_CLIENT_ID`, `ZEQQAT_GITHUB_APP_CLIENT_SECRET`, `ZEQQAT_GITHUB_APP_SLUG` | for connecting GitHub by signing in | A GitHub App, apart from the sign-in app. Callback URL: your address + `/api/app-oauth/callback` |
| `ZEQQAT_GOOGLE_APPS_CLIENT_ID`, `ZEQQAT_GOOGLE_APPS_CLIENT_SECRET` | for connecting Google Analytics and Search Console | A Google OAuth client with your address + `/api/app-oauth/callback` as a redirect URI. Without these, the Google sign-in client is used |

Keep `ZEQQAT_ENCRYPTION_KEY` somewhere safe and include it in your backups. With a new key, the stored API keys can't be read and you have to add them again.

## Use HTTPS {#https}

Agents such as Claude need an `https` address. On your own server, the web server in front of Zeqqat gets the certificate. On Coolify, set the domain to `https` in **Domains**. If your install is on plain `http`, the app shows a banner. On Dokploy, a workspace admin can turn on a Let's Encrypt certificate from it.

## Invite your team {#team}

The first account owns the install. Everyone else joins with an invite link from the **Members** page. That holds for every sign-in method: with Google, GitHub or email codes turned on, only the first person, with the setup token, and people with an open invite can make an account. An invite matched this way needs an email the provider has verified. Without a mail server, that page is also where the owner makes a password reset link.

## Updates and backups {#updates}

On your own server, run `docker compose pull`, then `docker compose up -d`. On Coolify or Dokploy, redeploy, which pulls the newest image. If you set `ZEQQAT_VERSION`, change it first. Database changes are applied when the app starts. Back up the Postgres volume: it holds your accounts, policies, encrypted keys and activity log.

## The install ping {#ping}

A self-hosted install sends zeqqat.com a small ping when it starts, a few times on its first day, and once a day after that: a random looking install ID, the version, whether it started, which kinds of apps are connected (such as GitHub), whether an agent is connected, and a rough range of how many calls were made that week. No names, emails, addresses, keys or the content of any call are sent. Set `ZEQQAT_TELEMETRY=0` to turn it off.
