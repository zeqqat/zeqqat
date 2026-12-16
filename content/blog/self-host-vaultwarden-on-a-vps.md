---
title: "How to Self-Host Vaultwarden on a VPS (with Dokploy)"
seoTitle: "Self Host Vaultwarden on a VPS: HTTPS and Backups"
description: "How to self host Vaultwarden on a VPS: install Dokploy, deploy its Vaultwarden template, put it on your domain with HTTPS, close signups and back up the vault."
date: "2026-12-04"
keywords: "self host vaultwarden, self hosted vaultwarden, vaultwarden vps, vaultwarden docker compose, how to self host vaultwarden, vaultwarden dokploy, self hosted password manager, vaultwarden https"
---

If you want to self host Vaultwarden on a VPS, here's the short answer: rent a small Linux server, install Dokploy on it, and deploy Vaultwarden from Dokploy's template. You get your own password manager on your own domain with HTTPS, and the official Bitwarden apps and browser extensions work with it. The only bill is the server.

Vaultwarden is a free, open source server that speaks the same language as Bitwarden's apps. It's light: one container, with a SQLite database in a single folder. That makes it one of the easiest things you can self-host, as long as you get three things right. HTTPS, closing signups after you make your account, and backups. I'll go step by step for someone who has never self-hosted anything. Then I'll show the easier way, where I asked Claude to check what the template would create before I created anything.

## What you need

- **A VPS.** Dokploy asks for at least 2 GB of RAM and 30 GB of disk. Vaultwarden itself barely uses any of that. Hetzner, DigitalOcean, Hostinger and others all work. Choose Ubuntu or Debian.
- **A domain** you can add a DNS record to, like `vault.yourdomain.com`. This isn't optional for Vaultwarden. The web vault uses the browser's Web Crypto API, which browsers only allow on HTTPS pages, and HTTPS needs a domain.

## Step 1: Install Dokploy

SSH into your server and run Dokploy's install script:

```bash
curl -sSL https://dokploy.com/install.sh | sh
```

Ports 80, 443 and 3000 must be free first, or the install fails. When it finishes, open `http://your-server-ip:3000` and create your admin account.

## Step 2: Create the Vaultwarden template (don't deploy yet)

Dokploy has a gallery of one-click templates. My Dokploy lists 701 of them, and one is **Vaultwarden**.

1. Create a project (call it anything, like "passwords").
2. Inside it, click **Create Service**, choose **Template**, search for **Vaultwarden** and create it.

The template is small. It's a Docker Compose service with one container, the official `vaultwarden/server` image pinned to 1.37.5, and one volume, `vaultwarden`, mounted at `/data`. Everything Vaultwarden stores lives in that volume. It sets two settings in the **Environment** tab:

- `DOMAIN`, the address Vaultwarden thinks it lives at, used in emails and links.
- `SIGNUPS_ALLOWED=true`, so anyone who can reach the page can create an account.

Dokploy also gives the service a free generated domain (an `sslip.io` address) so you can try it right away. Don't use that one for real. It's plain HTTP, and the web vault won't work without HTTPS.

## Step 3: Point your domain at it with HTTPS

1. At your DNS provider, add an **A record** for `vault.yourdomain.com` pointing to your server's IP. If you use Cloudflare, set it to DNS only (grey cloud) so Let's Encrypt can reach your server.
2. In Dokploy, open the service's **Domains** tab and edit the domain: host `vault.yourdomain.com`, service `vaultwarden`, port `80`, turn on **HTTPS**, and pick **Let's Encrypt**.
3. In the **Environment** tab, change `DOMAIN` to `https://vault.yourdomain.com` so it matches.

Port 80 is right even though you want HTTPS. Traefik (the proxy Dokploy runs for you) handles the certificate and talks to Vaultwarden over port 80 inside the server.

## Step 4: Deploy and create your account

Click **Deploy**. The template's own comment warns that the web server can take a few minutes to answer the first time, so give it a moment. Then open `https://vault.yourdomain.com`, click **Create account**, and pick a strong master password. There's no way to recover it if you forget it. That's the point of a password manager.

## Step 5: Close signups

This is the step people skip. With `SIGNUPS_ALLOWED=true`, your vault's sign-up page is open to the whole internet. Once your account (and your family's, if you're sharing) exists:

1. In the **Environment** tab, set `SIGNUPS_ALLOWED=false`.
2. Click **Deploy** again. For Docker Compose services, Dokploy only applies environment changes on a redeploy.

Your existing accounts keep working. New people can't sign up.

If you want to add people later, Vaultwarden has an admin page at `/admin` that can invite users even with signups closed. It's switched off until you set an `ADMIN_TOKEN`, and the template doesn't set one, which is a safe default. If you want it, Vaultwarden's docs recommend storing a hashed token, not the plain one. Open a terminal on the container from the service in Dokploy and run:

```bash
/vaultwarden hash
```

It asks for a password twice and prints a string starting with `$argon2id$`. Put that string in the Environment tab as `ADMIN_TOKEN` and redeploy. Then you log in to `/admin` with the password you typed, not the long string.

## Step 6: Connect your apps

Install the Bitwarden app, browser extension or desktop app. On the login screen, change where you're logging in to **self-hosted**, enter `https://vault.yourdomain.com` as the server URL, and log in with your account. Everything syncs through your server from then on.

## Step 7: Back it up

Your whole vault is in the `vaultwarden` volume: the `db.sqlite3` database, attachments, Sends, and the `rsa_key` files that sign logins. Lose that volume and you lose your passwords. Vaultwarden's own docs recommend keeping at least one copy somewhere other than the server.

Dokploy can back up a Docker volume on a schedule to any S3-compatible storage. Set up a destination once (under **Settings > S3 Destinations**), then add a volume backup for the `vaultwarden` volume on your service. Dokploy's volume backups have an option to turn the container off while the backup runs. Use it here. SQLite is a single file that's written to all the time, and a copy taken while the app is stopped is a clean one. Your vault is offline for a few seconds during the backup, which is fine at 3am.

Then do one restore test, before you need it.

## No template? The Docker Compose route

If you'd rather start from your own file, choose **Create Service**, then **Compose**, and paste this. It's the same file the template uses:

```yaml
services:
  vaultwarden:
    image: vaultwarden/server:1.37.5
    restart: always
    environment:
      DOMAIN: ${DOMAIN}
      SIGNUPS_ALLOWED: ${SIGNUPS_ALLOWED}
    volumes:
      - vaultwarden:/data
    expose:
      - 80

volumes:
  vaultwarden:
```

In the Environment tab, set `DOMAIN=https://vault.yourdomain.com` and `SIGNUPS_ALLOWED=true`, add your domain on port 80 like in Step 3, deploy, create your account, then flip signups to `false` and redeploy. There's no `ports:` line on purpose. Traefik sends traffic from your domain to the container, so nothing is published to the internet directly.

## The easier way: just ask Claude

Everything above is clicking through Dokploy. You can skip learning Dokploy by connecting it to Claude (or any AI that speaks MCP) through Zeqqat. You add your Dokploy URL and an API key to Zeqqat once, then paste Zeqqat's MCP URL into Claude as a connector. After that you say what you want.

Here's what I asked:

> Does my Dokploy have a Vaultwarden template? Check what it would create, without creating anything.

Here's what happened, call by call:

1. Claude searched Zeqqat for "template" and found Dokploy's template tools: list templates, preview a template, deploy a template.
2. It listed the templates: 701 of them, one Vaultwarden (id `vaultwarden`). That's where the count in Step 2 came from.
3. It packed the Vaultwarden template into Dokploy's preview, which is read only. Dokploy worked out what it would create without saving anything:

```
domains: vaultwarden, port 80, <generated>.sslip.io
envs:
  SIGNUPS_ALLOWED=true
  DOMAIN=https://<generated>.sslip.io
mounts: (none)
```

Reading that preview is how the two catches in this post came up. `DOMAIN` says `https://`, but the generated domain is plain HTTP, so you need your own domain before the web vault works (Step 3). And `SIGNUPS_ALLOWED=true` means the sign-up page is open until you change it (Step 5). There were no secrets in this one, so nothing to hide. On templates that do generate passwords, Zeqqat swaps them for `{{zq_secret_...}}` handles before Claude sees them.

4. To write the backup step, I asked Claude whether Dokploy can stop the container during a volume backup. It looked up Dokploy's volume backup tool and found a `turnOff` setting. That's the option in Step 7.

I stopped there. Deploying is one more call, and my Zeqqat connection allows it because it creates something new. Delete is switched off on that connection, so Claude can set things up but can't remove anything. Every call carried the same one-line reason, so in Zeqqat's activity log the whole thing shows up as one request I can read back.

## What I took from it

Self-hosting Vaultwarden on a VPS is a template, a domain with HTTPS, one setting flipped after you make your account, and one volume to back up. That gets you a password manager you control, working with the Bitwarden apps you may already use. And if you'd rather not learn where all of that lives in Dokploy, you can ask your AI to check it for you.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## FAQ

### Why does Vaultwarden say the browser requires HTTPS to use the web vault?

The web vault encrypts your passwords in the browser with the Web Crypto API, and browsers only allow that on HTTPS pages (or localhost). Put Vaultwarden on your own domain with a Let's Encrypt certificate, as in Step 3, and the message goes away.

### Is Vaultwarden the same as Bitwarden?

No. Vaultwarden is a separate, unofficial server written to be compatible with Bitwarden's apps. It's lighter than Bitwarden's own self-hosted server, which is why it's popular on small VPSs. You use the official Bitwarden apps and extensions with it and point them at your server.

### Is self-hosted Vaultwarden free?

Yes. Vaultwarden is open source and free to run on your own VPS. You pay for the server, your domain, and wherever you store your backups.

## Sources

- [Vaultwarden on GitHub](https://github.com/dani-garcia/vaultwarden)
- [Dokploy docs: Docker Compose](https://docs.dokploy.com/docs/core/docker-compose)
- [Dokploy docs: Domains](https://docs.dokploy.com/docs/core/domains)
- [Dokploy docs: Backups](https://docs.dokploy.com/docs/core/backups)
