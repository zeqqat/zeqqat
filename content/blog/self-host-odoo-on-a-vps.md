---
title: "How to Self-Host Odoo on a VPS (with Dokploy)"
seoTitle: "Self Host Odoo on a VPS: HTTPS, Passwords and Backups"
description: "Deploy Odoo 19 with the Dokploy template, change the default passwords, set a master password, add your domain with HTTPS and back it up."
date: "2026-12-06"
keywords: "self host odoo, self hosted odoo, odoo vps, odoo docker compose, how to self host odoo, odoo dokploy, odoo community self hosted, odoo master password, odoo database manager, odoo backup"
---

If you want to self host Odoo on a VPS, here's the short answer: rent a small Linux server, install Dokploy on it, and deploy Odoo from Dokploy's template. You get your own Odoo (CRM, invoicing, inventory, website and the rest) on your own domain with HTTPS, and the only bill is the server.

Odoo Community is free and open source. Dokploy's template gets it running in a few clicks, but the template is a starting point. It ships with a database password of `odoo`, no master password of your own, and Odoo's database manager reachable by anyone who finds it. I'll go step by step for someone who has never self-hosted anything and fix all of that. Then I'll show the easier way, where I asked Claude to check what the template would create before I created anything.

## What you need

- **A VPS.** Dokploy asks for at least 2 GB of RAM and 30 GB of disk. Odoo and its Postgres database fit in that for a small team. Hetzner, DigitalOcean, Hostinger and others all work. Choose Ubuntu or Debian.
- **A domain** you can add a DNS record to, like `odoo.yourdomain.com`.

## Step 1: Install Dokploy

SSH into your server and run Dokploy's install script:

```bash
curl -sSL https://dokploy.com/install.sh | sh
```

Ports 80, 443 and 3000 must be free first, or the install fails. When it finishes, open `http://your-server-ip:3000` and create your admin account.

## Step 2: Create the Odoo template (don't deploy yet)

Dokploy has a gallery of one-click templates. My Dokploy lists 701 of them, and three are **Odoo**: versions 17, 18 and 19. Pick 19 unless you need an older version for a module you already use.

1. Create a project (call it anything, like "erp").
2. Inside it, click **Create Service**, choose **Template**, search for **Odoo** and create the 19 one.

The template is a Docker Compose service with two containers:

- `web`, the official `odoo:19.0` image. It has a volume `odoo-web-data` at `/var/lib/odoo`, where Odoo keeps your uploaded files and attachments. It also reads its config from `/etc/odoo` and extra modules from `/mnt/extra-addons`.
- `db`, the official `postgres:17` image, with a volume `odoo-db-data`. Your customers, invoices and everything else you type into Odoo live there.

The template also gives the service a free generated domain (an `sslip.io` address) on port 8069, Odoo's port, and creates one file: `config/odoo.conf`, which is what the `web` container reads as `/etc/odoo/odoo.conf`:

```ini
[options]
addons_path = /mnt/extra-addons
data_dir = /var/lib/odoo
proxy_mode = True
```

`proxy_mode = True` is right. Odoo's docs say to turn it on when Odoo runs behind a reverse proxy, and in Dokploy it does (Traefik).

Before you deploy, open the compose file and look at the passwords. Both containers have the database password written right into the file: `PASSWORD=odoo` on `web` and `POSTGRES_PASSWORD=odoo` on `db`. The Environment tab is empty.

## Step 3: Change the database password before the first deploy

This step has to come first. Postgres only sets its password the first time it starts on an empty volume. Deploy with `odoo` and change it later, and the old password stays in the database.

In the compose file, change both lines to read from a variable:

```yaml
      - PASSWORD=${DB_PASSWORD}
```

```yaml
      - POSTGRES_PASSWORD=${DB_PASSWORD}
```

Then in the **Environment** tab, add `DB_PASSWORD=` with a long random password. Dokploy passes the Environment tab to the compose file, so both containers get the same value.

## Step 4: Set a master password

This is the step people skip, and it's the one that matters most for Odoo.

Odoo has a built-in **database manager** at `/web/database/manager`. From that page you can create, copy, back up, restore and delete whole databases. It's protected by one password, the **master password**, which Odoo reads from `admin_passwd` in its config file. The template doesn't set one.

Open the service's **Advanced** tab, find the file mount for `config/odoo.conf`, and add a line:

```ini
[options]
addons_path = /mnt/extra-addons
data_dir = /var/lib/odoo
proxy_mode = True
admin_passwd = a-long-random-password-here
```

Use a different password from the database one, and keep it somewhere safe. You need it to restore a backup through the database manager.

## Step 5: Point your domain at it with HTTPS

1. At your DNS provider, add an **A record** for `odoo.yourdomain.com` pointing to your server's IP. If you use Cloudflare, set it to DNS only (grey cloud) so Let's Encrypt can reach your server.
2. In Dokploy, open the service's **Domains** tab and edit the domain: host `odoo.yourdomain.com`, service `web`, port `8069`, turn on **HTTPS**, and pick **Let's Encrypt**.

## Step 6: Deploy and create your database

Click **Deploy**. When it's up, open `https://odoo.yourdomain.com`. Odoo shows a form to create your first database. Fill in:

- **Master Password**: the one from Step 4.
- **Database Name**: something short, like `mycompany`. Write it down. You need it for backups.
- **Email** and **Password**: this is your Odoo admin login.
- **Language** and **Country**.
- Leave **Demo data** unticked, unless you want a test database full of fake customers.

Creating the database takes a minute or two. Then you're in, and you can install apps (CRM, Invoicing, Inventory and so on) from the Apps menu.

## Step 7: Lock the database manager

Now that your database exists, hide the database manager completely. Add one more line to `odoo.conf`:

```ini
list_db = False
```

and redeploy. Odoo's docs recommend this for any server on the internet: it stops Odoo listing your databases and blocks the database management screens. Do it after Step 6, because with `list_db = False` you can't create a database from the browser.

## Step 8: Back it up

Your Odoo is in two places, and you need both:

- **The database** (`db`): every record you've entered. In the compose service, open **Backups** and add one for the `db` service with database type **Postgres** and the database name from Step 6 (not `postgres`). Set up an S3-compatible destination first, under **Settings > S3 Destinations**.
- **The file store** (`odoo-web-data`): attachments, product images and documents. Odoo keeps these on disk, not in the database, so a database backup alone restores records with missing files. Add a volume backup for it on the same service.

If you add custom modules to `addons`, keep them in Git too. Then do one restore test, before you need it.

## No template? The Docker Compose route

If you'd rather start from your own file, choose **Create Service**, then **Compose**, choose **Raw**, and paste this. It's the template with Step 3 already done:

```yaml
services:
  web:
    image: odoo:19.0
    restart: always
    depends_on:
      - db
    environment:
      - HOST=db
      - USER=odoo
      - PASSWORD=${DB_PASSWORD}
    volumes:
      - odoo-web-data:/var/lib/odoo
      - ../files/config:/etc/odoo
      - ../files/addons:/mnt/extra-addons

  db:
    image: postgres:17
    restart: always
    environment:
      - POSTGRES_DB=postgres
      - POSTGRES_USER=odoo
      - POSTGRES_PASSWORD=${DB_PASSWORD}
    volumes:
      - odoo-db-data:/var/lib/postgresql/data

volumes:
  odoo-web-data:
  odoo-db-data:
```

Then add a file mount at `config/odoo.conf` in the **Advanced** tab with the config from Step 4, set `DB_PASSWORD` in the Environment tab, add your domain on port 8069 like in Step 5, and deploy. There's no `ports:` line on purpose. Traefik (the proxy Dokploy runs for you) sends traffic from your domain to the container, so neither Odoo nor Postgres is published to the internet directly.

## The easier way: just ask Claude

Everything above is clicking through Dokploy. You can skip learning Dokploy by connecting it to Claude (or any AI that speaks MCP) through Zeqqat. You add your Dokploy URL and an API key to Zeqqat once, then paste Zeqqat's MCP URL into Claude as a connector. After that you say what you want.

Here's what I asked:

> Does my Dokploy have an Odoo template? Check what it would create, without creating anything.

Here's what happened, call by call:

1. Claude searched Zeqqat for "template" and found Dokploy's template tools: list templates, preview a template, deploy a template.
2. It listed the templates: 701 of them, and three Odoo (`odoo_17`, `odoo_18`, `odoo_19`). That's where the count in Step 2 came from.
3. Dokploy's preview needs the template's files, and the list only gives names. So Claude took the `odoo_19` files from Dokploy's public templates repo and handed them to the preview, which is read only. Dokploy worked out what it would create without saving anything:

```
domains: web, port 8069, <generated>.sslip.io
envs: (none)
mounts:
  config/odoo.conf:
    addons_path = /mnt/extra-addons
    data_dir = /var/lib/odoo
    proxy_mode = True
compose:
  web: PASSWORD=odoo
  db:  POSTGRES_PASSWORD=odoo
```

Reading that preview is where Steps 3 and 4 came from. The database password is fixed in the compose file, and the config has no `admin_passwd`, so the database manager would start with no master password of your own. Templates that generate their passwords put them in the Environment tab, and Zeqqat swaps those for `{{zq_secret_...}}` handles before Claude sees them. This one has no generated secrets at all, only a fixed one.

4. To write the backup step, I asked whether Dokploy can back up a Postgres database that lives inside a compose service. Claude looked up Dokploy's backup tool and found a `compose` backup type that takes a service name and a database type, with Postgres in the list. That's Step 8.

I stopped there. Deploying is one more call, and my Zeqqat connection allows it because it creates something new. Delete is switched off on that connection, so Claude can set things up but can't remove anything. Every call carried the same one-line reason, so in Zeqqat's activity log the whole thing shows up as one request I can read back.

## What I took from it

Self-hosting Odoo on a VPS is a template plus four fixes: a real database password before the first deploy, a master password, the database manager locked after setup, and backups of both the database and the file store. That gets you an ERP you control. And if you'd rather not learn where all of that lives in Dokploy, you can ask your AI to check it for you.

Zeqqat is one connection from your AI to your apps, free and open source. Self-host it or use [zeqqat.com](https://zeqqat.com). The code is on [GitHub](https://github.com/zeqqat/zeqqat).

## FAQ

### Is self-hosted Odoo free?

Odoo Community is. It's open source and free to run on your own VPS, and that's what the official Docker image and Dokploy's template give you. Odoo Enterprise adds more apps and needs a paid subscription. You pay for the server, your domain and wherever you store your backups.

### What is the Odoo master password?

It's the password that protects Odoo's database manager, the page where whole databases are created, backed up, restored and deleted. Odoo reads it from `admin_passwd` in its config file. It's separate from your Odoo login, and on a server on the internet you should always set it.

### How much RAM does self-hosted Odoo need?

For a small team, a 2 GB VPS (Dokploy's minimum) runs Odoo and its Postgres database. Give it more as users and installed apps grow.

## Sources

- [Odoo official image on Docker Hub](https://hub.docker.com/_/odoo)
- [Dokploy docs: Docker Compose](https://docs.dokploy.com/docs/core/docker-compose)
- [Dokploy docs: Domains](https://docs.dokploy.com/docs/core/domains)
- [Dokploy docs: Backups](https://docs.dokploy.com/docs/core/backups)
