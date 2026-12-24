---
title: Self-host Zeqqat on Coolify
nav: Self-host on Coolify
description: Run Zeqqat on your own Coolify. Paste one Docker Compose file, set your domain and deploy. Coolify makes the passwords and keys for you.
---

Zeqqat is one connection from your AI to your apps. It runs as one container with a Postgres database, so on Coolify it is a single Docker Compose resource. Your API keys then stay on your own server.

You need a Coolify server and a domain or subdomain you can point at it. You don't have to make any password or key: Coolify generates them.

## Install it {#install}

1. At your DNS provider, point the domain you want to use, for example `zeqqat.example.com`, at your server with an **A record**. Ports 80 and 443 must be open: Coolify gets the HTTPS certificate through the first and serves Zeqqat on the second.
2. In Coolify, open a project, click **New resource** and pick **Docker Compose**, the one without a Git repository.
3. Paste the file below and click **Create service**.
4. Open **Domains**. Coolify has already put a generated `http` address there. Open the menu at the end of its row and choose **Edit**. Set **Protocol** to `https` and **Domain** to yours, leave the rest as it is, and click **Save**.
5. Click **Deploy** and wait until both containers are running. The first start takes a minute or two.
6. Open your domain and create the first account. That account owns the install, so do this right after the deploy.

```yaml
# Zeqqat for Coolify. Paste it as a Docker Compose resource.
# Guide: https://zeqqat.com/i/docs/self-host-coolify
#
# Coolify fills in every SERVICE_ value: the address from the domain you set,
# and a password and two keys it generates once and keeps.
services:
  zeqqat:
    image: ghcr.io/zeqqat/zeqqat:${ZEQQAT_VERSION:-latest}
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      - SERVICE_URL_ZEQQAT_3000
      - ZEQQAT_PUBLIC_URL=${SERVICE_URL_ZEQQAT}
      - DATABASE_URL=postgresql://zeqqat:${SERVICE_PASSWORD_POSTGRES}@postgres:5432/zeqqat
      - BETTER_AUTH_SECRET=${SERVICE_REALBASE64_32_AUTH}
      - ZEQQAT_ENCRYPTION_KEY=${SERVICE_REALBASE64_32_ENCRYPTION}
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:3000/api/health"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 30s

  postgres:
    image: postgres:17-alpine
    environment:
      - POSTGRES_USER=zeqqat
      - POSTGRES_PASSWORD=${SERVICE_PASSWORD_POSTGRES}
      - POSTGRES_DB=zeqqat
    volumes:
      - zeqqat-postgres:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U zeqqat -d zeqqat"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  zeqqat-postgres:
```

The same file is [on GitHub](https://github.com/zeqqat/zeqqat/blob/main/deploy/coolify/docker-compose.yml).

Use this file and not the `docker-compose.yml` at the top of the repository. That one expects you to type the values yourself.

## What Coolify fills in {#values}

You can see these under **Environment Variables** after you create the service. They stay the same across deploys.

| Variable | What it is |
| --- | --- |
| `SERVICE_URL_ZEQQAT` | Your install's address. It follows the domain you set, so change it in **Domains**, not here |
| `SERVICE_PASSWORD_POSTGRES` | The password of the bundled Postgres. Postgres only reads it on its first start, so don't change it later |
| `SERVICE_REALBASE64_32_AUTH` | Signs people's sessions. A new value signs everyone out |
| `SERVICE_REALBASE64_32_ENCRYPTION` | Encrypts the API keys you store in Zeqqat |

Copy `SERVICE_REALBASE64_32_ENCRYPTION` somewhere safe now. With a new key, the stored API keys can't be read and you have to add them again.

## Connect your AI and your apps {#connect}

A new Zeqqat opens on a setup page that asks for a Dokploy. Without one, start with your AI instead:

1. Add your address followed by `/mcp`, for example `https://zeqqat.example.com/mcp`, to your AI as a remote MCP server. [Get started](/i/docs/get-started#connect) has the ways to do it.
2. Your AI opens a sign-in page. Sign in with the account you just made, click **Make my MCP URL**, then allow it. That also finishes setup.
3. Open Zeqqat again. Its address now ends in your username. Add `/default/apps/add` to it, for example `https://zeqqat.example.com/YOUR-USERNAME/default/apps/add`, and pick **Coolify** or any other app. Until your first app is connected, the menu in your workspace still asks for a Dokploy, so open this page by its address. After that, use **Apps** and **Add**.

To let your AI work on this same Coolify, paste the address you open Coolify at and an API token:

1. In Coolify, open **Keys & Tokens**, then **API Tokens**.
2. If it says API access is turned off, click **Enable API access**, set **API access** to **Enabled** on the page that opens, and go back.
3. Click **New token**. A new token can only read and stops working after 30 days, unless you change its permissions and expiry before you create it.

Zeqqat's [Coolify page](https://zeqqat.com/i/mcp-servers/coolify) shows what your AI can do with it.

## Other settings {#settings}

Sign-in with a password works with nothing else to set. For GitHub, Google or email sign-in, add the variables from the [settings table](/i/docs/self-host#settings) under **Environment Variables** and restart. You don't need to edit the Compose file, because Coolify passes every variable there to the container.

## Update {#update}

Open the menu beside **Restart current version** and choose **Pull latest and restart**. Database changes are applied when Zeqqat starts. The file follows the newest version. To stay on one version, add `ZEQQAT_VERSION` under **Environment Variables**, for example `0.14.4`, and restart.

The **Update now** button inside Zeqqat works through Dokploy only, so on Coolify update from Coolify.

## Back up {#backups}

Two things matter: the database and the encryption key. The database holds your accounts, policies, encrypted keys and activity log.

1. Open **Backups** in the service, click **Add backup** and choose **Database backup**. Type `daily` as the frequency and click **Add schedule**.
2. In the window that opens, click **Back up now** once to see that it works.
3. Send the backups to S3 storage too, so they survive losing the server. Coolify's [backup guide](https://coolify.io/docs/databases/backups) shows how.
4. Keep the copy of `SERVICE_REALBASE64_32_ENCRYPTION` apart from the backups. A backup without it brings back everything except your stored API keys.

## If something is wrong {#troubleshooting}

- **The page doesn't load, or the certificate is not valid.** Check that the domain points at your server and that ports 80 and 443 are open. Coolify's [certificate guide](https://coolify.io/docs/troubleshoot/dns-and-domains/lets-encrypt-not-working) goes through the rest.
- **It says "This site is not available at the moment" or "no available server".** Zeqqat is still starting, its health check fails, or you opened a domain that isn't the one saved in **Domains**. If it stays, open the `zeqqat` container's logs. The line `database migrations are up to date` means it reached its database.
- **You changed the domain and the new one doesn't work.** Restart the service, so Coolify's proxy and Zeqqat both get the new address.
- **A banner says Zeqqat isn't on HTTPS.** The domain in **Domains** still starts with `http`. Agents such as Claude need `https`.

A self-hosted install also sends a small anonymous ping. The [self-host page](/i/docs/self-host#ping) says exactly what is in it and how to turn it off.
