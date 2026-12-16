---
title: "How to Self-Host Ghost on a VPS (with Dokploy)"
seoTitle: "Self Host Ghost on a VPS: HTTPS, Email and Backups"
description: "Deploy Ghost with the Dokploy template, fix the default database password, add your domain with HTTPS, set up email and back it up."
date: "2026-12-05"
keywords: "self host ghost, self hosted ghost, ghost vps, ghost docker compose, how to self host ghost, ghost dokploy, ghost cms self hosted, ghost staff device verification, ghost smtp docker"
---

If you want to self host Ghost on a VPS, here's the short answer: rent a small Linux server, install Dokploy on it, and deploy Ghost from Dokploy's template. You get your own blog and newsletter on your own domain with HTTPS, and the only bill is the server.

Ghost is a free, open source publishing platform for blogs, newsletters and paid memberships. Dokploy's template gets it running in a few clicks, but the template is a starting point, not a finished setup. It ships with a database password of `example`, an `http://` address, and no email. I'll go step by step for someone who has never self-hosted anything and fix all three. Then I'll show the easier way, where I asked Claude to check what the template would create before I created anything.

## What you need

- **A VPS.** Dokploy asks for at least 2 GB of RAM and 30 GB of disk. Ghost and its MySQL database fit in that. Hetzner, DigitalOcean, Hostinger and others all work. Choose Ubuntu or Debian.
- **A domain** you can add a DNS record to, like `blog.yourdomain.com`.
- **An email account that can send over SMTP**, like Mailgun, Postmark, Brevo or your own mail provider. Ghost emails you a code when you log in from a new device, so you want this working before you rely on the admin.

## Step 1: Install Dokploy

SSH into your server and run Dokploy's install script:

```bash
curl -sSL https://dokploy.com/install.sh | sh
```

Ports 80, 443 and 3000 must be free first, or the install fails. When it finishes, open `http://your-server-ip:3000` and create your admin account.

## Step 2: Create the Ghost template (don't deploy yet)

Dokploy has a gallery of one-click templates. My Dokploy lists 701 of them, and one is **Ghost**.

1. Create a project (call it anything, like "blog").
2. Inside it, click **Create Service**, choose **Template**, search for **Ghost** and create it.

The template is a Docker Compose service with two containers:

- `ghost`, the official `ghost:6-alpine` image, with a volume `ghost` mounted at `/var/lib/ghost/content`. Your images, themes and settings files live there.
- `db`, the official `mysql:8.0` image, with a volume `db` for the database. Your posts and members live there.

The template also gives the service a free generated domain (an `sslip.io` address) on port 2368, Ghost's port, and sets one value in the **Environment** tab: `GHOST_HOST`, which is that generated address.

Before you deploy, open the compose file in the service and look at two lines. The database password is written right into the file as `example`, for both MySQL and Ghost. And Ghost's address is `url: http://${GHOST_HOST}`, plain HTTP.

## Step 3: Change the database password before the first deploy

This step has to come first. MySQL only sets its root password the first time it starts on an empty volume. Deploy with `example` and change it later, and the old password stays in the database.

In the compose file, replace both `example` values with `${MYSQL_PASSWORD}`:

```yaml
      database__connection__password: ${MYSQL_PASSWORD}
```

```yaml
      MYSQL_ROOT_PASSWORD: ${MYSQL_PASSWORD}
```

Then in the **Environment** tab, add `MYSQL_PASSWORD=` with a long random password. Dokploy passes the Environment tab to the compose file, the same way the template already passes `GHOST_HOST`.

## Step 4: Point your domain at it with HTTPS

1. At your DNS provider, add an **A record** for `blog.yourdomain.com` pointing to your server's IP. If you use Cloudflare, set it to DNS only (grey cloud) so Let's Encrypt can reach your server.
2. In Dokploy, open the service's **Domains** tab and edit the domain: host `blog.yourdomain.com`, service `ghost`, port `2368`, turn on **HTTPS**, and pick **Let's Encrypt**.
3. In the **Environment** tab, change `GHOST_HOST` to `blog.yourdomain.com`.
4. In the compose file, change `url: http://${GHOST_HOST}` to `url: https://${GHOST_HOST}`.

That last change matters. Ghost's docs say that if your site uses SSL, always enter the URL with `https://`. Ghost builds every link, image address and email link from it, so a wrong `url` gives you broken links and "access denied from url" errors in the admin.

## Step 5: Set up email

Ghost uses email for two things. Transactional mail is staff invites, password resets, member sign-up links and the login codes. Newsletters to your members are bulk mail. Ghost's docs say plain SMTP is fine for the first, and Mailgun is required for the second.

The part that catches people: Ghost emails a code when you log in from a new device. With no email set up, that code never arrives, and you're locked out of your own admin.

Ghost reads any setting from an environment variable, with two underscores between nested keys. Add these to the `ghost` service's `environment` in the compose file:

```yaml
      mail__transport: SMTP
      mail__from: ${MAIL_FROM}
      mail__options__host: ${SMTP_HOST}
      mail__options__port: 465
      mail__options__secure: "true"
      mail__options__auth__user: ${SMTP_USER}
      mail__options__auth__pass: ${SMTP_PASS}
```

Then put the real values in the **Environment** tab. Use port 587 with `secure: "false"` if your provider says so. Some hosts block outbound mail ports (Ghost's docs name DigitalOcean), so check yours.

If you really can't set up email yet, Ghost's forum gives a way out: `security__staffDeviceVerification: "false"` turns off the new-device codes. You lose that protection, and invites and password resets still won't send, so treat it as temporary.

Newsletters come later: once you have a Mailgun account, you add it in Ghost's own settings.

## Step 6: Deploy and claim your site

Click **Deploy**. The first start takes a minute while MySQL creates the database. Then go straight to `https://blog.yourdomain.com/ghost` and create the owner account.

Don't wait on this. Until someone creates the owner account, that setup page is open to anyone who finds it.

## Step 7: Back it up

Your blog is in two places, and you need both:

- **The database** (`db`): posts, pages, members, settings. In the compose service, open **Backups** and add one for the `db` service with database type **MySQL** and database `ghost`. Set up an S3-compatible destination first, under **Settings > S3 Destinations**.
- **The content volume** (`ghost`): every image you upload and your themes. Add a volume backup for it on the same service.

Then do one restore test, before you need it.

## No template? The Docker Compose route

If you'd rather start from your own file, choose **Create Service**, then **Compose**, choose **Raw**, and paste this. It's the template with Steps 3 to 5 already done:

```yaml
services:
  ghost:
    image: ghost:6-alpine
    restart: always
    environment:
      url: https://${GHOST_HOST}
      database__client: mysql
      database__connection__host: db
      database__connection__user: root
      database__connection__password: ${MYSQL_PASSWORD}
      database__connection__database: ghost
      mail__transport: SMTP
      mail__from: ${MAIL_FROM}
      mail__options__host: ${SMTP_HOST}
      mail__options__port: 465
      mail__options__secure: "true"
      mail__options__auth__user: ${SMTP_USER}
      mail__options__auth__pass: ${SMTP_PASS}
    volumes:
      - ghost:/var/lib/ghost/content

  db:
    image: mysql:8.0
    restart: always
    environment:
      MYSQL_ROOT_PASSWORD: ${MYSQL_PASSWORD}
    volumes:
      - db:/var/lib/mysql

volumes:
  ghost:
  db:
```

Fill in `GHOST_HOST`, `MYSQL_PASSWORD`, `MAIL_FROM`, `SMTP_HOST`, `SMTP_USER` and `SMTP_PASS` in the Environment tab, add your domain on port 2368 like in Step 4, and deploy. There's no `ports:` line on purpose. Traefik (the proxy Dokploy runs for you) sends traffic from your domain to the container, so neither Ghost nor MySQL is published to the internet directly.

## The easier way: just ask Claude

Everything above is clicking through Dokploy. You can skip learning Dokploy by connecting it to Claude (or any AI that speaks MCP) through Zeqqat. You add your Dokploy URL and an API key to Zeqqat once, then paste Zeqqat's MCP URL into Claude as a connector. After that you say what you want.

Here's what I asked:

> Does my Dokploy have a Ghost template? Check what it would create, without creating anything.

Here's what happened, call by call:

1. Claude searched Zeqqat for "template" and found Dokploy's template tools: list templates, preview a template, deploy a template.
2. It listed the templates: 701 of them, and one Ghost (id `ghost`). That's where the count in Step 2 came from.
3. It packed the Ghost template into Dokploy's preview, which is read only. Dokploy worked out what it would create without saving anything:

```
domains: ghost, port 2368, <generated>.sslip.io
envs:
  GHOST_HOST=<generated>.sslip.io
mounts: (none)
compose:
  database__connection__password: example
  MYSQL_ROOT_PASSWORD: example
  url: http://${GHOST_HOST}
```

Reading that preview is where Steps 3 and 4 came from. The password `example` sits in the compose file itself, not in the Environment tab, so it's easy to miss if you only look there. And the `url` is `http://`, which is wrong as soon as you turn on HTTPS. Templates that generate their passwords put them in the Environment tab, and Zeqqat swaps those for `{{zq_secret_...}}` handles before Claude sees them. This one has no generated secrets at all, only a fixed one.

4. To write the backup step, I asked Claude whether Dokploy can back up a database that lives inside a compose service. It looked up Dokploy's backup tool and found a `compose` backup type that takes a service name and a database type, with MySQL in the list. That's Step 7.

I stopped there. Deploying is one more call, and my Zeqqat connection allows it because it creates something new. Delete is switched off on that connection, so Claude can set things up but can't remove anything. Every call carried the same one-line reason, so in Zeqqat's activity log the whole thing shows up as one request I can read back.

## What I took from it

Self-hosting Ghost on a VPS is a template plus four fixes: a real database password before the first deploy, an `https://` address, working email, and backups of both the database and the content volume. That gets you a blog and newsletter you control. And if you'd rather not learn where all of that lives in Dokploy, you can ask your AI to check it for you.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## FAQ

### Why can't I log in to my self-hosted Ghost admin?

Most often, Ghost is trying to email you a code because it sees a login from a new device, and email isn't set up, so the code never arrives. Set up SMTP as in Step 5. If you can't yet, setting `security__staffDeviceVerification` to `false` turns the codes off.

### Do I need Mailgun to self-host Ghost?

Not to run it. Any SMTP provider works for logins, invites and password resets. Ghost's docs say Mailgun is required only for sending newsletters to your members.

### Is self-hosted Ghost free?

Yes. Ghost is open source and free to run on your own VPS. You pay for the server, your domain, an email provider if you send newsletters, and wherever you store your backups.

## Sources

- [Ghost docs: Install with Docker](https://docs.ghost.org/install/docker)
- [Dokploy docs: Docker Compose](https://docs.dokploy.com/docs/core/docker-compose)
- [Dokploy docs: Domains](https://docs.dokploy.com/docs/core/domains)
- [Dokploy docs: Backups](https://docs.dokploy.com/docs/core/backups)
