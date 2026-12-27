<div align="center">
  <a href="https://zeqqat.com" target="_blank">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg">
      <img alt="Zeqqat" src=".github/assets/banner-light.svg" width="100%">
    </picture>
  </a>

  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache%202.0-blue.svg" alt="License"></a>
    <a href="https://github.com/zeqqat/zeqqat/releases"><img src="https://img.shields.io/github/v/release/zeqqat/zeqqat?include_prereleases" alt="Release"></a>
    <a href="https://github.com/zeqqat/zeqqat/pkgs/container/zeqqat"><img src="https://img.shields.io/badge/ghcr.io-zeqqat%2Fzeqqat-2e6fe0" alt="Docker image"></a>
    <a href="https://github.com/zeqqat/zeqqat/stargazers"><img src="https://img.shields.io/github/stars/zeqqat/zeqqat?style=flat" alt="Stars"></a>
  </p>

  <p><b>The open source MCP gateway for all your apps.</b></p>

  <p>
    <a href="https://zeqqat.com">Website</a> ·
    <a href="https://zeqqat.com/i/docs/self-host">Self-host guide</a> ·
    <a href="https://zeqqat.com/i/docs">Docs</a> ·
    <a href="https://zeqqat.com/blog">Blog</a> ·
    <a href="https://discord.gg/rY6H8Rjcxp">Discord</a>
  </p>

  <p><sub>Works with Claude, Claude Code, ChatGPT, Cursor, Gemini and any MCP client.</sub></p>
</div>

<br>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/diagram-dark.svg">
    <img alt="Claude, ChatGPT, Gemini, Cursor, Claude Code and Perplexity connect to Zeqqat, and Zeqqat connects to GitHub, Coolify, Dokploy, Umami and your other apps" src=".github/assets/diagram-light.svg" width="100%">
  </picture>
</p>

Zeqqat is the open source MCP gateway for all your apps: GitHub, Google Analytics, Search Console, Coolify, Dokploy, Openship, Umami, OpenSEO, and any app with an OpenAPI spec or its own MCP server. Your agent connects to one Zeqqat URL instead of holding your API keys. Zeqqat decides what it may do, makes the call for it, and records everything. Self-host it on your own server for free, or use the hosted version at [zeqqat.com](https://zeqqat.com).

## ✨ Features

- **Keys stay out of the model**: API keys are encrypted at rest and never returned to an agent.
- **Scrubbed responses**: env vars, tokens and private keys are stripped from every response before the model sees it.
- **Permissions per MCP URL**: allow reading, creating, editing or deleting, one MCP URL at a time.
- **Policies**: allow exactly the tools you list, and share policies with others.
- **Activity log**: every request shows who asked, which agent, the reason it gave, what it called and what came back.
- **Teams**: organizations, workspaces and roles, so teammates get their own access instead of a shared key.
- **Whole APIs, found by search**: 1,307 tools for GitHub, 554 for Dokploy, 334 for Coolify, and your agent's context isn't flooded with their definitions.
- **Any API from its OpenAPI spec**: paste a link to an app's spec (Stripe, GitHub, your own) and every endpoint becomes a tool under your account, with read, create, edit and delete guessed for each. From the dashboard, from your agent with `zeqqat_import`, or with `POST /api/integrations/import`.
- **Standard OAuth sign-in**: agents connect with OAuth 2.1, and each token only works on the MCP URL it was issued for.
- **Self-hosted**: one container and Postgres, with migrations applied on startup.

## 🚀 Getting Started

The quickest way is the hosted version: sign up at [zeqqat.com](https://zeqqat.com) and connect your AI. To run your own, choose where:

### On your own server, with just Docker

```bash
git clone https://github.com/zeqqat/zeqqat.git
cd zeqqat
cp .env.example .env    # fill in the values
docker compose up -d
```

Uncomment the `ports` lines in `docker-compose.yml` to reach it on port 3000, and put a web server that handles HTTPS, such as Caddy, in front of it. Then open your address, create the first account with your setup token (it owns this Zeqqat) and connect your AI. The full walkthrough is at [zeqqat.com/i/docs/self-host](https://zeqqat.com/i/docs/self-host).

### On Coolify

1. Add a **Docker Compose** resource and paste [`deploy/coolify/docker-compose.yml`](deploy/coolify/docker-compose.yml). Coolify generates the passwords and keys.
2. In **Domains**, set your own domain with `https`, then deploy.
3. Copy `SERVICE_PASSWORD_SETUP` from **Environment Variables**, open that address, create the first account with it as the setup token (it owns this Zeqqat) and connect your AI.

The full walkthrough, with updates and backups, is at [zeqqat.com/i/docs/self-host-coolify](https://zeqqat.com/i/docs/self-host-coolify).

### On Dokploy

1. Create a **Docker Compose** service from this repository, or paste [`docker-compose.yml`](docker-compose.yml).
2. Set the environment variables listed under Configuration below.
3. In Domains, click **Generate** for a free address that already points at your server (or use your own domain), and add it to the `zeqqat` service on port **3000** with HTTPS on. Deploy.
4. Open that address, create the first account with your setup token (it owns this Zeqqat) and connect your AI.

### Connect an agent

Connecting your AI comes first, and needs no app. Paste this into an agent that can run commands, with your own address if you self-host:

```
Connect to Zeqqat at https://zeqqat.com/mcp. Follow https://zeqqat.com/auth.md to sign me in.
```

Or use an MCP URL like `https://your-zeqqat-address/you/mcp/deployment/a39f`. Add it to your agent as a remote MCP server and sign in when asked. Then add your apps in the dashboard, and your agent reaches them all through a few stable tools: `zeqqat_search`, `zeqqat_describe`, `zeqqat_read`, `zeqqat_create`, `zeqqat_edit`, `zeqqat_delete` (one per kind, so your agent can ask before edits and deletes but not reads), `zeqqat_whoami`, `zeqqat_policy`, `zeqqat_secret`, `zeqqat_import` and `zeqqat_docs`.

## ⚙️ Configuration

On Coolify, the four required values are filled in for you.

| Variable | Required | What it is |
| --- | --- | --- |
| `ZEQQAT_PUBLIC_URL` | yes | The address people and agents open your install at. On Coolify it follows the domain you set |
| `POSTGRES_PASSWORD` | yes | Password for the bundled Postgres, letters and numbers only: `openssl rand -hex 24` |
| `BETTER_AUTH_SECRET` | yes | Session secret: `openssl rand -base64 32` |
| `ZEQQAT_ENCRYPTION_KEY` | yes | Encrypts stored API keys: `openssl rand -base64 32`. Keep it safe, a new key makes stored keys unreadable |
| `ZEQQAT_SETUP_TOKEN` | recommended | The first account can only be made with it, using a password: `openssl rand -hex 24`. Without it, the first person to open the address owns the install |
| `ENABLED_AUTH_PROVIDERS` | no | Any of `password`, `github`, `google` and `email`, comma separated. Default `password`: the first account you create owns the install, and everyone else joins with an invite link |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | for GitHub sign-in | A GitHub OAuth app with callback `<your URL>/api/auth/callback/github` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for Google sign-in | A Google OAuth client with redirect URI `<your URL>/api/auth/callback/google` |
| `MAIL_FROM` plus `SMTP_URL` or `RESEND_API_KEY` | for email sign-in, optional with password | Sender address, and how to send: any SMTP server (`smtps://user:password@smtp.example.com:465`) or a Resend API key. With `email`, people sign in with a 6-digit code; with `password`, forgotten-password links go by email (without a mailer, the owner makes them on the Team page) |

Every option is documented in [`.env.example`](.env.example).

### Anonymous install ping

So we can tell how many self-hosted installs exist, which versions they run, whether they fail to start and whether they get used, a self-hosted install sends a small ping to `https://zeqqat.com/api/telemetry` when it begins starting, once it is up (or if startup fails), and once a day after that, plus 10 minutes, 1 hour and 6 hours after it starts. The ping is exactly this, and nothing else:

```json
{ "installId": "a UUID", "version": "0.9.12", "stage": "starting | ready | failed | usage", "failedStep": "database | migrations | startup (only when failed)",
  "usage": { "apps": ["github", "coolify"], "agent": true, "calls7d": "0 | 1-10 | 11-100 | 100+" }, "test": "true (only with ZEQQAT_TEST_INSTALL=1)" }
```

`usage` says which kinds of apps are connected (only apps Zeqqat ships; anything you added yourself is just `"other"`), whether any agent is connected, and a rough range of tool calls in the last 7 days.

The install ID is a one-way hash of your install's own `BETTER_AUTH_SECRET`, so it stays the same from the very first start; the secret can't be recovered from it. Installs from before 0.9.12 keep the random ID they already had.

No IP address, hostname, names, emails, app addresses, API keys, MCP URLs, or what any tool call was or returned is ever sent, and zeqqat.com doesn't store your IP. The code is in [`lib/telemetry.ts`](lib/telemetry.ts).

To turn it off, set `ZEQQAT_TELEMETRY=0` (`DO_NOT_TRACK=1` works too) and restart. Running a test build? `ZEQQAT_TEST_INSTALL=1` marks its pings so it isn't counted as a real install.

## ☁️ Cloud vs Self-hosted

| | Zeqqat Cloud | Self-hosted |
| --- | --- | --- |
| Setup | Sign up at [zeqqat.com](https://zeqqat.com) | One Docker Compose file on your own server, Coolify or Dokploy |
| Where your keys live | Encrypted on zeqqat.com | Encrypted on your own server |
| Features | Everything | Everything |
| Updates | Automatic | Pull a new image tag |

## 🛠️ Development

You need Node 22, pnpm 9 and Postgres.

```bash
pnpm install
cp .env.example .env
pnpm dev
```

`pnpm check` runs typecheck, lint and tests. [`AGENTS.md`](AGENTS.md) explains the architecture. Built with Next.js, Postgres, Drizzle and Better Auth.

### Contributors 🤝

<a href="https://github.com/zeqqat/zeqqat/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=zeqqat/zeqqat" alt="Contributors">
</a>

## 🤝 Contributing

Read the [Contributing Guide](CONTRIBUTING.md) before opening a pull request.

## 🔒 Security

Please report vulnerabilities privately. See [`SECURITY.md`](SECURITY.md).

## 📄 License

[Apache License 2.0](LICENSE)

---
