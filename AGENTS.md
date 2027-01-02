# Zeqqat

One MCP endpoint for every tool you've connected. An agent (Claude, or any
MCP-speaking client) signs in once via OAuth, then reaches every
integration (any app: GitHub, Coolify, Dokploy, an API link) through a few stable built-in
tools (`zeqqat_search`, `zeqqat_describe`, `zeqqat_read` / `zeqqat_create` /
`zeqqat_edit` / `zeqqat_delete`, `zeqqat_whoami`,
`zeqqat_policy`, `zeqqat_secret`, `zeqqat_docs`) instead of learning a new tool surface per
integration.

**No app is special.** Zeqqat started as a gateway for Dokploy and isn't
one any more. No label, empty page, banner, button, error or tool answer may
treat Dokploy, or any other app, as the default or as needed. Name an app only where the thing is really about that app (its
own connect form, its version, updating a Zeqqat that runs on it).

## Stack

- Next.js 16 (App Router, Turbopack), TypeScript, React 19
- Postgres via `drizzle-orm` (`node-postgres` driver)
- Better Auth (Google, GitHub, email and password sign-in for humans,
  accounts linked by email). `lib/auth-providers.ts` decides what renders.
  Email sign-in is a 6-digit code (`emailOTP` plugin), offered only when
  `email` is in `ENABLED_AUTH_PROVIDERS` and a mailer is set
  (`lib/mailer.ts`: `MAIL_FROM` plus `RESEND_API_KEY` or `SMTP_URL`).
  **Password is self-hosted only** (never on zeqqat.com) and the
  self-hosted default: the first account signs itself up and owns the
  install, always with the setup token (`lib/setup-token.ts`:
  `ZEQQAT_SETUP_TOKEN`, or one the install makes and logs on start; sent in
  `x-zeqqat-setup`, or the `zq_setup` cookie for the other sign-ins;
  `/auth.md` tells an AI where it is), then a
  password account can only be created from an invite link
  for that exact email (`x-zeqqat-invite` header, `lib/password-auth.ts`).
  Reset: emailed link with a mailer, else the install's owner (its first
  account) makes one on the Team page (`lib/actions/password.ts`).
  **Verified email is a zeqqat.com rule only:** cloud refuses accounts and
  sessions without one; self-hosted installs don't check.
  `pnpm exec tsx tests/e2e/password-flow.ts` runs the password flow.
- **http or https, sign-in works.** A self-hosted install is often served
  over plain http while `ZEQQAT_PUBLIC_URL` says https (Dokploy's template
  creates the domain with no certificate). `lib/auth.ts` builds the Better
  Auth setup per base URL and `authForRequest` picks the flipped-scheme
  one when a request reaches the install's own host on the other scheme
  (`lib/auth-scheme.ts`, from `X-Forwarded-Proto`). Anything reading the
  session goes through `getServerSession` or `authForRequest`, never
  `auth.api` directly. `pnpm exec tsx tests/e2e/http-https-signin.ts`.
- **Turn on HTTPS.** Over http on a self-hosted install, the app shows a
  banner (`components/HttpsBanner.tsx`): agents like Claude need https. A
  workspace admin whose Dokploy runs the install gets a button
  (`lib/actions/https.ts`, `lib/self-https.ts`): Let's Encrypt on the
  domain, `ZEQQAT_PUBLIC_URL` to https, redeploy, then the page waits for
  https and moves there. `lib/admin-targets.ts` (decrypted Dokploy keys)
  must stay out of "use server" files.
- pnpm — this repo enforces it (`preinstall: npx only-allow pnpm`)

- **Dev tools** (`ZEQQAT_DEV_TOOLS=1`, ignored on zeqqat.com,
  `lib/dev-tools.ts`): the account menu gets "Start over as a new user".
  It retires the signed-in user instead of deleting it (email and sign-in
  links rewritten so nothing matches them, originals kept inside), so the
  next sign-in with the same Google account or email is a brand new user.
  "Switch back to" restores an earlier one. Nothing is ever deleted. For
  email sign-in, `you+anything@gmail.com` also gives a new user each time.

## Commands

```
pnpm dev              # local dev server
pnpm build            # production build
pnpm check            # typecheck + lint + test — run before considering anything done
pnpm typecheck        # tsc --noEmit
pnpm test             # vitest unit + regression tests
pnpm test:e2e         # playwright, only meaningful against a real deploy
pnpm db:generate      # drizzle-kit generate, after editing db/schema.ts
pnpm db:migrate       # drizzle-kit migrate
```

## Domain model

Two worlds, kept deliberately separate:

- **Catalog (no credentials):** `integration` is a *kind* of system (e.g.
  "Dokploy"). It is org-scoped (`organization_id`, unique per org + slug),
  so any org can import its own copy; `official` marks the copy the app
  offers. `integration_api_spec_snapshot` is one immutable row per import,
  with `hash` (sha256 of the raw spec) and `release`. `api_endpoint` is one
  row per endpoint, upserted in place: `last_snapshot_id` is the import
  that last touched it, `import_warnings` records parse problems,
  `removed_at` flags endpoints gone from the latest spec (never deleted,
  never callable). Each endpoint has a hand-assigned `kind` (`read` /
  `create` / `edit` / `delete`), because HTTP verbs don't map cleanly onto
  Dokploy's tRPC-style API; permissions are checked against it.
- **Tenant (credentials):** `instance` is one server of an integration that
  a workspace added (a URL + an encrypted API key). Two independently
  hosted Dokploy servers are two instances of one integration.
  `pinned_snapshot_id` (null = follow latest) and `protected` (needs
  explicit confirmation, not enforced yet) come from the design doc.

**The official catalog** is owned by the `@zeqqat` organization and bundled
in `catalog/<slug>/`: `openapi.json` (the spec as fetched), `kinds.json`
(the hand-assigned kind of every endpoint, with a reason where it isn't
obvious from the name), `summaries.json` (a one-line summary per endpoint,
written once and bundled, because Dokploy's spec has none; search matches
on it, and the spec's own summary wins when it has one) and
`manifest.json` (name, source, release, and `nameFrom`). `lib/official-catalog.ts` imports it on startup (after
migrations; `ZEQQAT_CATALOG_SYNC=0` skips it) and before an instance is
added, so every install has it with no manual step. Re-running is a
no-op unless the spec or kinds changed.

**zeqqat.com is the source of truth, self-hosted installs are local.**
@zeqqat exists on every install, but it means zeqqat.com's @zeqqat: the
catalog a self-hosted install has came from (and will be pulled from)
zeqqat.com. So `zeqqat` is reserved everywhere (no sign-up or new org can
take it), and the org is only created by `lib/official-catalog.ts`. On
zeqqat.com it is owned by the operator. On a self-hosted install it is a
system org with **no owner and no members** (`organization.owner_user_id`
is null only there), so nobody on someone else's install ever holds
@zeqqat; older installs that gave it to their first user have that taken
back on start. Every other org name on a self-hosted install is local to
that install. Publishing anything (policies, integrations) for others will
need an org on zeqqat.com, not a local one (planned, not built).
`pnpm exec tsx tests/e2e/system-org-flow.ts` checks the ownership rules.

- `lib/importer/openapi.ts` is pure (spec in, rows out) and tested against
  the bundled spec. `lib/catalog-import.ts` persists: one snapshot per
  distinct file (sha256), endpoints upserted by name, `removed_at` for
  endpoints gone from the spec. Import never erases a hand-written summary
  or description, and never replaces an observed output schema.
- Dokploy endpoints are named by **path** (`application.stop`, the tRPC
  procedure), not by the spec's operationId (`application-stop`). Agents,
  policies and call logs use the dotted name. Paths carry the spec
  server's base path (`/api/application.stop`), which the executor needs.
- **Kinds:** read = changes nothing and sends nothing; create = adds a new
  object; edit = changes something that exists, or sends a message out;
  delete = removes something or destroys data Dokploy can't recover
  (database `rebuild` wipes data, so it is delete). An endpoint missing
  from `kinds.json` imports as `delete` with an import warning, and
  `tests/unit/openapi-import.test.ts` fails until it is classified.
- **Updating the Dokploy spec:** replace `catalog/dokploy/openapi.json`,
  classify any new endpoints in `kinds.json` and summarize them in
  `summaries.json`, update `kinds.json`'s `specSha256` and the manifest's
  `release`, run `pnpm test` (it fails while an endpoint lacks either).
- **Umami** (`catalog/umami/`, 179 endpoints, named by operationId) is
  rebuilt from Umami's own sources, because Umami builds its
  `public/openapi.json` at build time and doesn't commit it: the typed API
  client (`packages/api-client/src/generated/types.ts`, generated from that
  file) plus each route's contract for auth. A pasted `umami_` API key is
  sent as Bearer; Umami refuses API keys on `/api/auth`, `/api/2fa`,
  `/api/users`, `/api/admin`, `/api/me/password` and `/api/me/api-keys`
  (`catalog/umami/rules.ts` says so on a 403). Connecting checks the key
  against `/api/me`. The manifest's `logo` and `docsUrl` set the
  integration's logo and docs link.
- **Coolify** (`catalog/coolify/`, 334 endpoints) is Coolify's committed
  `openapi.json` at its latest stable release tag (v4.7.13). Read that
  version from `release.json` (`stable`) on Coolify's main branch, not from
  a sorted tag list: the old `v4.0.0-beta.*` tags are easy to pick by
  mistake. Tools live under `/api/v1` of the user's own Coolify; the API
  token goes as Bearer and is checked on `/api/v1/version`. Start, stop,
  restart and deploy are POST and count as edits; current Coolify answers
  405 to the GET they used to be. Restoring a backup and handing a server
  to another Coolify count as deletes.
- **Openship** (`catalog/openship/`, 617 tools, `manifest.mcpPath`
  `/api/mcp`) is bundled like the others but reached through Openship's own
  MCP server. Openship publishes no OpenAPI file; its MCP tools are the
  routes it lets an AI reach, never its token or sign-in routes, and only
  MCP carries what some of them need (a body on DELETE, the workspace).
  `scripts/openship-catalog.ts` writes `openapi.json` from a running
  Openship. Connecting one (`saveOfficialInstance` in
  `lib/mcp-app-save.ts`) checks the key or sign-in and saves only the
  instance: what one person's token lists never changes the shared tools.
  Kinds are by hand: running commands, handing out credentials and approving
  code to run count as deletes. `catalog/openship/rules.ts` explains its
  error codes. `pnpm exec tsx tests/e2e/openship-flow.ts` runs it against a
  stand-in, or a real one with `OPENSHIP_URL` and `OPENSHIP_TOKEN`.
- **Monid** (`catalog/monid/`, 19 tools, `manifest.mcpPath` `/v1`) is reached
  through its own MCP server, like Openship; people sign in with their Monid
  account and pay from its wallet. Its one `monid_run` runs thousands of
  endpoints, so Zeqqat offers it twice: `monid_run` (create), and
  `monid_run_delete` (delete) for the endpoints with delete or release in
  their path, sent on as `monid_run` (`sendAs` in its rules).
- **Treg** (`catalog/treg/`, 14 tools, `manifest.mcpPath` `/mcp/`) is the same
  kind of app: its own MCP server, the person's own Treg account and balance.
  Its one `call` also writes to accounts people connected to Treg, so Zeqqat
  offers it three times: `call` (create), `call_edit` and `call_delete`.
  `callKind` in its rules decides from the endpoint's id, and from the method
  for a team's own tools. Its descriptions are Zeqqat's words, and none of
  Treg's code is in here: its license doesn't allow that in a hosted service.
  Treg answers a failed call like one that worked, so `failed` in its rules
  says which failed; a pasted key is checked with `balance` (`keyCheck`).
- **GitHub** (`catalog/github/`, 1307 endpoints) is GitHub's REST
  description (github/rest-api-description), slimmed: examples, long
  descriptions and unused schemas dropped, tags set to GitHub's category.
  Kinds come from the method and the verb in the operationId.
- **Google Analytics and Search Console** (`catalog/google_analytics/`,
  `catalog/search_console/`) are built from Google's API discovery
  documents (Data API + Admin API v1beta; Search Console v1). Admin API
  operations carry their own `servers` (another host); the importer then
  stores `//host/path` as the path, and the executor sends to that host
  only for the `@zeqqat` copy and only to hosts listed in
  `lib/oauth-apps.ts` (`extraOrigins`).
- **YouTube** (`catalog/youtube/`, 9 tools, built by
  `scripts/youtube-catalog.mjs` from Google's discovery document) is only
  there where `ZEQQAT_YOUTUBE_CLIENT_ID` and `_SECRET` are set (`youtubeOn` in
  `lib/oauth-apps.ts`). **Until Google approves its permission, set them on no
  Zeqqat that other people use**, never give it the other Google apps' client,
  and keep it out of `lib/app-grid.ts` and the public pages. Google shares 100
  uploads a day among everyone on one client.
  - `videos.insert`, `uploads.get`, `videos.update` and `thumbnails.set` run
    themselves (`run` in `catalog/youtube/rules.ts`): each is several requests.
    An update reads the video first, because Google wipes what is left out.
  - A video comes in from a link (`lib/fetch-link.ts`, for any link an AI gives:
    https only, no private address, every redirect checked, 2 GB at most, never
    kept) or from the AI, which gets the upload session's own address and sends
    the file straight to YouTube (`catalog/youtube/upload.ts`).
  - `privacyStatus` has to be said: YouTube makes a video public without it.
  - Uploads are remembered in memory for a day, so the same inputs never put a
    video up twice. That holds for one server process.
  - `pnpm exec tsx tests/e2e/youtube-flow.ts` runs it against a stand-in.
- **OpenRouter** (`catalog/openrouter/`, 202 tools) is OpenRouter's own
  OpenAPI file, slimmed by `scripts/openrouter-catalog.mjs`. Videos, images
  and voices are jobs: a create tool starts one, a read tool polls it, and the
  finished file is a link OpenRouter keeps for 24 hours. People sign in with
  OpenRouter, which gives Zeqqat a key of theirs (`givesKey` in
  `lib/oauth-apps.ts`), or paste one. Anything that makes a key or lifts a
  spending limit counts as delete.
- **Vercel AI Gateway** (`catalog/vercel_ai_gateway/`, 11 tools) publishes no
  OpenAPI file, so its tools are Zeqqat's own: `makeVideo`, `makeImage`,
  `makeVoiceover`... `catalog/vercel_ai_gateway/rules.ts` turns their inputs
  into the gateway's requests (the model in a header; Google's image models
  through chat completions) and every answer into one small shape. The wire
  format is `packages/gateway` in github.com/vercel/ai. No text models on
  purpose. Key only: Vercel's sign-in can carry a right to use the gateway,
  but only for apps it let into a private beta.
- **Each person's own account** pays for both. Zeqqat has no key of its own
  in either, and neither app is ever given one.
- **Files an app makes** (`lib/made-files.ts`, `made_file`,
  `app/files/[name]`): an app that writes a picture or a sound into its answer
  gets it kept for a day and replaced by a link (`files` in its rules), before
  anything logs or reads the answer. The link needs no sign-in; only a hash of
  it is stored. At most 500 MB a workspace, oldest out first.
  `pnpm exec tsx tests/e2e/openrouter-flow.ts` and
  `pnpm exec tsx tests/e2e/vercel-ai-gateway-flow.ts` run both apps against
  stand-ins, a loop included.
- **Paid by Zeqqat** (`lib/paid`, `catalog/zeqqat_studio`): a balance per
  account, filled on Paystack, that pays for the tools of
  `@zeqqat/zeqqat_studio` (makeVideo, makeImage, makeVoiceover, getWork,
  getBalance). Off unless `ZEQQAT_PAID=1` and every setting is there
  (`settings.ts`, `.env.example`); then the app, the Balance page and the
  Paystack routes don't exist. The top bar shows the balance of the account in
  the path (`pill.ts`, `components/BalancePill.tsx`): a wallet with no number
  until it is used, amber when an ordinary video may be refused, "Adding $5"
  while Paystack is still working on a payment. `ledger.ts` is the only code that changes a
  balance: money is set aside before the provider is asked, and work ends
  once, charged or given back. `products.ts` holds what is sold, with which
  model, and the providers' prices: update them when they change. People pick
  a result, never a model: selling access to the providers' APIs is against
  their terms. The executor hands its calls to `studio.ts`; nothing of the
  person's own keys is involved. `paystack.ts` believes only what Paystack
  answers when asked. `pnpm exec tsx tests/e2e/studio-flow.ts` runs all of it
  against stand-ins.
- **Signing in with GitHub or Google** (`lib/oauth-apps.ts`,
  `lib/actions/app-oauth.ts`, `app/api/app-oauth/callback/route.ts`):
  Zeqqat is the OAuth client, registered once by the operator (env:
  `ZEQQAT_GITHUB_APP_CLIENT_ID`, `_SECRET`, `_SLUG` for a GitHub App;
  Google uses `ZEQQAT_GOOGLE_APPS_CLIENT_ID`/`_SECRET`, else the
  `GOOGLE_CLIENT_ID`/`_SECRET` of Zeqqat's own Google sign-in). The token
  is saved like an MCP sign-in (`zq-oauth:v1:` in lib/mcp-oauth.ts) with
  `provider` set, so refreshing reads the client secret from the
  environment. GitHub also takes a pasted fine-grained token.
- **Signing in again** (`lib/sign-in-again.ts`, `lib/actions/sign-in-again.ts`,
  `components/SignInRow.tsx`), for every signed-in instance (GitHub, Google,
  MCP apps with a sign-in). When the app refuses to renew the token, or
  answers 401 and then refuses, `lib/mcp-oauth.ts` sets `last_status` to
  `signed_out`: amber ring, a dot on Manage, and the agent's error names who
  signs in again and links the page. An app that is only down (5xx, 429)
  never counts. Account owners press "Sign in again" on Manage; both
  callbacks then replace only the instance's credential (`instanceId` in the
  pending cookie), so its id and everything pointing at it stay. A renewal
  still under way for the old sign-in can't overwrite the new one
  (`stillHolds`). If GitHub's user, or everything Google's sign-in reaches,
  differs from last time (`lib/oauth-account.ts`), nothing is saved until the
  owner presses "Use the other account". Tests:
  `tests/e2e/sign-in-again.spec.ts` (browser) and
  `pnpm exec tsx tests/e2e/sign-in-again-flow.ts` (Google stood in for).
- **Which account a connection is** (`lib/instance-account.ts`,
  `lib/account-line.ts`): the name on an instance is only what the owner
  typed, so Zeqqat asks the app whose key or sign-in it is and shows that
  wherever the instance shows, right after connecting too, and to the AI
  (`account` in the context; never on a public MCP URL). Kept in
  `instance.account_name`, asked again after a day when a page shows it.
  Every ask is a read. `lib/who-am-i.ts` says how each app is asked and which
  field names the account: **add a line there with every new app.** One whose
  API can't say (OpenRouter, Vercel AI Gateway) shows its key's ends on the
  pages, as Manage does; that is never kept as its account or sent to an AI.
  An AI gets email addresses cut short (`accountForAi`). **One account is
  connected once**: every way of connecting an app or changing what a
  connection is connected to calls `takenBy` before saving, and the refusal
  names the connection that has the account (`lib/same-account.ts`). An app
  is told apart by `id` in `lib/who-am-i.ts`, never by a name alone, and one
  that can't say is only refused the very same key. The Apps list shows every
  account of an app, one to a line. `pnpm exec tsx
  tests/e2e/account-flow.ts`.
- **PostHog** is an MCP preset at `https://mcp.posthog.com/mcp` (sign-in
  or a personal API key). `lib/mcp-proxy.ts` sends
  `x-posthog-mcp-mode: tools` there, since PostHog's server otherwise
  lists one command-line tool instead of its tools.
- **Field labels** for apps Zeqqat knows (Umami, OpenSEO, PostHog,
  Coolify, Openship, Monid, Treg, GitHub, Google, OpenRouter, Vercel AI Gateway) live in `lib/app-presets.ts`; any other app
  gets the generic form.

**Apps reached through MCP** (`lib/mcp-proxy.ts`). OpenSEO has no REST
API, only an MCP server at `/mcp`. Adding such an app (a preset in
`lib/app-presets.ts`, or "Another app, from its MCP link") lists the
server's tools with the pasted key (initialize, then tools/list), writes
them as an OpenAPI document of Zeqqat's own (one POST per tool, marked
`x-zeqqat-mcp`) and imports it into the account's own catalog as
`@<account>/<slug>`, with `integration.mcp_path` set. Each tool's kind
comes from its annotations (readOnlyHint, destructiveHint), then its name.
At run time those endpoints have `body_encoding = 'mcp'`: the executor
opens an MCP session to the instance and sends `tools/call`; a tool result
with `isError` counts as a failed call. The key is sent as Bearer.
Connecting another instance lists the tools again.

**Whose catalog a new app goes into** (`lib/catalog-owner.ts`). Normally
the adding account's (`@<account>/<slug>`). On zeqqat.com, apps the
operator (owner of `@zeqqat`) adds from their personal account go into
`@zeqqat` by default: Zeqqat's own integrations live under the Zeqqat org,
never under a person's name. The instance (address, key) still belongs to
the account. The forms (MCP link, preset, OpenAPI link) show the operator a
choice to keep a private tool under their own name; `zeqqat_import` and
`POST /api/integrations/import` use the default. An app already added stays
in its catalog when another instance is connected. On start,
`adoptOperatorPresetApps` moves the operator's personal copies of the MCP
presets (OpenSEO, PostHog) into `@zeqqat`, keeping their ids, so instances,
MCP URLs, policies and past calls keep working. Self-hosted installs never
do any of this (their `@zeqqat` has no owner). Tested by
`pnpm exec tsx tests/e2e/zeqqat-catalog-flow.ts`.

**MCP servers on someone's own computer** (`lib/local-relay.ts`,
`lib/local-servers.ts`, `app/api/cli/`, the CLI at github.com/zeqqat/cli).
A stdio MCP server such as Blender's runs on the person's machine, so
Zeqqat can't open a session to it. The Zeqqat CLI starts the servers listed
in its own config file and dials out; it opens no port, and Zeqqat can only
name a configured server and one of its tools, never a command.
- Sign-in is RFC 8628 style: `zeqqat login` gets a device code and a short
  user code (`cli_login`), the person approves at `/oauth/device`, picking a
  workspace they own, and the CLI's poll mints a `zqd_` token once. Only
  hashes are kept (`cli_device.token_hash`). `zeqqat logout` revokes it.
- On `zeqqat start` the CLI reports each server's tools
  (`POST /api/cli/servers`). Each becomes `@<account>/<server>` in the
  account's catalog, like an app added from its MCP link, plus one instance
  per computer and server with `local_device_id` and `local_server` set and
  `base_url` `zeqqat-local://<computer>/<server>` (display only). A new
  instance is given to the device's workspace and its first MCP URL.
- A run on such an instance goes through `runLocal` in the executor:
  policy and the `call_log` row first, as for any tool, then a `relay_call`
  row (arguments encrypted) that the CLI picks up with a long poll
  (`POST /api/cli/poll`, held 25s) and answers on `/api/cli/result`. Rows
  are deleted once answered or given up on. With no poll in the last 60s
  the computer counts as offline and the agent is told to run
  `zeqqat start`.
- Tools that run code they are given (`runsCode`: exec, eval, shell,
  python... in the name, or "arbitrary code" in the description) are kind
  `delete`, so no MCP URL allows them until someone turns delete on for that
  instance. Blender's `execute_blender_code` is one.
- Tested end to end by `tests/e2e/local-relay-flow.ts` (needs a built CLI,
  see its header).

**MCP URL, not connection.** What the code calls a `connection` (table,
files, `lib/connections.ts`) is an **MCP URL** everywhere a person or an
agent reads it: the dashboard (`<ws>/mcp-urls`), tool descriptions, errors, the context (`mcpUrl`), the docs
and the plugin. "Connection" was misleading: a URL is not connected to
anything until someone pastes it into an agent. People whose agent signed
in through one are "connected".

**Apps, not integrations, in the UI.** The menu item is "Apps"
(`<username>/apps` and `<ws>/apps`; the old `dokploy-instances` addresses
redirect). "Integration" is the code's word for a published tool set
(`@zeqqat/dokploy`), not a menu label. The page is
`components/AppsView.tsx`: the app count on the left, "Add" on the
right, an eye toggle "Instances & accounts" (off by default, kept in the
`zq_apps_all` cookie), then one card per app summed over its instances.
MCP URLs and people on an app card are distinct counts, not sums. The ring
around the logo is whole for one instance and split into one arc each for
more. Under an app's name is what it does (`APP_ABOUT` in
`lib/app-presets.ts`, empty for apps not listed), never its instances'
names. Over the cards are a search and the sliders filter with tags (DevOps,
Social...: `APP_TAGS` in `lib/app-presets.ts`, rules in `lib/app-find.ts`,
`components/AppFind.tsx`), kept in the address (`?q=`, `?tag=`); the Add page
has the same. Give a new app its tags. Toggle on, every instance is listed under its app. An app card opens
`?app=<slug>`: the app's card, then tabs (`components/AppTabs.tsx`, links
with `?tab=`): Instances (default, "+ Add an instance" on top), Tools (the
integration page's search and filter), Calls and Connected (all its
instances together). No MCP URLs tab: an MCP URL reaches an instance, not
an app. The account-level page has Instances and Tools only. An instance's page is
`apps/<id>` (breadcrumb Apps / app / instance). Each app keeps its own code
in `catalog/<slug>/` (see `lib/integration-rules.ts`).
"Add" opens its own page, `apps/add` at both levels
(`components/AddApp.tsx`): pick an app (`?app=<slug>`) for its connect form,
or `?from=link` for an OpenAPI spec link. In a workspace it also offers the
account's instances the workspace can't use yet. The forms say which level
they're on with `next` (`apps` or `account`).
**One instance's page**
(`components/InstancePage.tsx`, data in `lib/instance-page.ts`) opens with
the same card (its period switch drives the whole page), then four tabs:
MCP URLs (the URL cards that reach it, each with a shield-tick line naming
the policy it applies there, or "Default policy"), Calls (one card per call:
person, tool with kind and duration, then agent, MCP URL and outcome as
pills; "All" plus a sliders filter of Status, MCP URLs and People, chosen
filters shown as pills that merge into icon + count when they don't fit),
Connected (people through any of those URLs) and Manage (added by, URL,
version with Update via Dokploy's `settings.updateServer`, key, last checked,
secrets, disconnect with the name typed to confirm). Access belongs to an MCP
URL, so there is no per-instance "what agents can do". Lines shrink only when
they would overflow, never at a fixed width. A card pairs three rows per side:
name / calls graph, domain / calls with the period switch, MCP URLs and
people connected / a grey version pill. Health is the ring around the app's
logo (mint, or amber with a warning mark). When Dokploy's own update check
(`settings.getUpdateData`) has a newer release, a faint amber line sits
under the changed part of the version (`lib/version-diff.ts`) and a click
says one line ("Dokploy v0.31.4 is out"); updating belongs on the
instance's page, never on the list. The page re-checks a Dokploy older than
10 minutes and its latest release (cached 30 minutes), but never waits more
than 3 seconds for them. Tabs (`.zq-mu-tabs`, `.zq-tabbar`) never wrap onto a
second line or squeeze into each other: they stay on one line and scroll
sideways. Never label anything "Service": Dokploy uses "service" for an
app or database inside a project, so the word is ambiguous to users and
agents.

**Disconnecting an app** (`disconnectInstances` in `lib/instance-ops.ts`, the
only way to delete an instance) ends Zeqqat's access and nothing else. The
`instance` row goes, with its key and grants, so it leaves every list and no
query can reach it; a `disconnected_instance` row keeps its id, name, app and
who connected and disconnected it when. `call_log.instance_id` has no foreign
key and keeps that id, so `<ws>/apps/<id>` still opens and lists every request
that used it. Its history goes on when the same app, name and address is
connected again: `idForInstance` gives a new instance its old id (use it for
every insert), and each stretch has its own `disconnected_instance` row.
Activity shows Connected, Disconnected and Reconnected with the date and who
did it (`lib/app-events.ts`, `AppEventCard`). `tests/e2e/activity-seed.ts`
and `tests/e2e/apps-list.spec.ts` check it.

**Deleting a workspace** (`deleteWorkspace` in `lib/deleted-workspaces.ts`,
the only way to delete one, besides deleting its whole organization) ends
everything it could do at once and keeps its activity for 90 days. The
`workspace` row goes, with its MCP URLs, sign-ins and people; a
`deleted_workspace` row keeps its id, name, MCP URL names and who deleted it
when. `call_log` and `loop_lap` have no foreign key to `workspace` and keep the
id, so nothing cascades to them: whatever deletes a workspace or an
organization has to call `forgetActivity` itself when the activity should go.
The account's owners (nobody else) still see it in Activity of the workspaces
that are left, with a card for the deletion and a "Deleted workspaces" filter
(`?workspace=<id>`). `startDeletedWorkspaceCleanup` removes the activity and the
row after 90 days, on start and once a day, on self-hosted installs too.
`tests/e2e/deleted-workspace.spec.ts` checks it.

**Integrations.** An integration is the list of tools that reach an
instance (`@zeqqat/coolify`), so its pages never show an instance name on
the card: several instances can use one. The workspace's page
(`<ws>/integrations`) lists the integrations its own
instances use; the account level (`/<username>/integrations`) lists
those of every workspace the viewer can open, plus any the account
published, with "+ Add integration". Both use `components/IntegrationViews.tsx`
(data in `lib/integrations.ts`, scope in `lib/integration-scope.ts`). A card
is the logo, `@org/slug`, the version far right (the newest snapshot's
`release`), the tool count and the kind counts. One integration's page has
Tools (search, a sliders filter of kinds shown as coloured pills with
counts, under the search after All), Instances (each instance in scope, its
version, and how its own API compares) and About (published by, and
"Built from", which opens the saved spec at `.../<id>/spec`). The publisher
(an owner of the integration's org) edits a tool's description and kind in
place (`kind_source` / `summary_source` = `accepted`, which imports never
overwrite); anyone else's edit becomes a suggestion in the publisher's
review queue (`<ws>/feedback`). `<ws>/tools` redirects to the workspace page.

**An instance's own API.** Dokploy builds its OpenAPI document at runtime
(`settings.getOpenApiDocument`), and it can list operations the spec file
in Dokploy's repo doesn't (v0.31.2 serves `application.deployNginxQuickstart`;
the repo file at the same tag, which is byte for byte the bundled catalog
spec, doesn't). `freshDokploy` reads it every few hours or when the version
changes (`lib/instance-spec.ts`, `instance.spec_ops`). The Instances tab
and the instance's Manage tab compare it with the integration: tools the
instance has that the integration doesn't stay off until the publisher
reviews them (the publisher sees "N new tools ... not activated. Review
them first", listed at `?tab=new`); tools the integration has that an
older Dokploy doesn't get an "Update Dokploy" link. Nothing here makes a
tool callable: activating one still means adding it to the catalog.

**The first screens.** Setup (`/<username>/setup`, `lib/setup.ts`) is one
step: connect your AI. Nobody is asked for an app, a workspace name or where
Zeqqat runs. `firstWorkspace` makes the account's first workspace
("default"). Then they're in, and nothing in the workspace is locked: its
overview offers any app to add (`FirstApp` in `components/Onboarding.tsx`,
the Add page's list with `first`) until there is one. An AI whose MCP URL
reaches no app is told so, with the link that adds one (`noAppsYet`,
`lib/mcp-context.ts`). `lib/connect-place.ts` says which workspace an app
joins and which page comes next, for every way of connecting one, sign-ins
included. `components/AppShell.tsx` still holds pages back for two people:
someone in Setup ("Finish setup first") and a member who hasn't connected
their own AI. It is a nudge, not access control: the server actions keep
their own checks. Tests: `tests/e2e/setup.spec.ts`, `tests/e2e/no-app.spec.ts`.

**Accounts and the path switcher.** An account is a personal account
(`organization.kind = 'personal'`, created at sign-up, its slug is the
user's username, one owner forever) or an organization. **An account can
have no workspace.** Sign-up and "+ New organization" make the account
only; its first workspace comes from Setup (`/<username>/setup`) or the
account page. `requireAccount` (`lib/guard.ts`) serves account pages
whether or not a workspace exists; never create a placeholder workspace
to satisfy a check. The top bar's path
is the switcher (`components/PathSwitch.tsx`): `@username` and the workspace
are links to their own pages, and only the arrow beside each opens its list:
the ones to switch to, then + New. Your own account is first, with a "you"
pill, then "Organizations". People are circles, organizations rounded
squares. Each account has its own level at `/<username>` (Workspaces,
Settings, `lib/accounts.ts`), with its own side menu; everything
under `/<username>/<workspace>` is one workspace (see **Dashboard URLs**).
Switching (`openAccountAction`, `switchWorkspaceAction`) just goes to the
other URL; the `zq_org` / `zq_ws` cookies are only a fallback. A personal
account has members too (people in its workspaces), but nobody else can
ever be its owner.
`pnpm exec tsx tests/e2e/accounts-seed.ts` runs it locally with three accounts.
A workspace's Settings (`app/[org]/[ws]/settings/page.tsx`, head in
`components/SettingsHead.tsx`, `.zq-st-*` CSS) is one card: workspace name,
`@account / workspace` (the lowercase address part) and icon counts
(instances, MCP URLs, people, policies used; no graphs), then tabs: General
(Workspace name, Address), Members, Transfer (personal accounts only) and Delete
(owners, when the account has another workspace). The top path shows the
workspace's address part (`slug`), not its display name.
An account's Settings (`app/[org]/(account)/settings/page.tsx`) uses the same
card (avatar, name, @username, counts of workspaces, people, instances, MCP
URLs, policies). Organization owners get Organization name, Username (old
one kept as a `username_alias`) and a Delete tab (`lib/actions/org-settings.ts`);
delete is refused while the organization publishes integrations or other
accounts' MCP URLs use its policies. A personal account's name and username
link to /account.

**Members is a tab in Settings**, not a menu item, at both levels. It keeps
its own address (`/members`, a page per person under it): both pages draw the
same head and tabs (`components/SettingsFrame.tsx`). Settings on zeqqat.com
never suggests self-hosting; its Self-host tab shows only to someone with an
install made from there. The gear on a workspace's card opens its settings.

**Members pages** (`components/Members.tsx`, `components/members.css`,
`lib/members.ts`, `lib/actions/members.ts`). A workspace member is always
someone in the account given access to that workspace. Lists are for
recognizing and opening a person; roles, Owner and removal live on the
person's page. `/<username>/members`: everyone in the account (you, then
owners, then the rest) with their workspaces (owners show "Owner": they're
admins everywhere), then open invites. `/<username>/members/<them>`:
Workspaces (role per workspace, a select that saves on change, "Remove" as
its last option; "+ Add to a workspace") and Manage (who added them, from
the invite they accepted; Owner toggle, organizations only, the creator
stays one; Remove from the account). `<ws>/members`: role, calls this week
and connected agents per person; ⓘ explains roles; "+ Add member" adds
someone from the account or creates an invite link. `<ws>/members/<them>`:
Calls (the Activity `RequestCard`s, used as they are), MCP URLs (connected
through, calls this week), Manage (role, "In @account ›", remove from the
workspace). Every action names its workspace or person and re-checks the
caller: workspace admins for a workspace's members, owners for the account.

**Dashboard URLs** (`lib/paths.ts`), like Twitter and GitHub. Below, `<ws>`
means `/<username>/<workspace>`.

- `/<username>`: one URL for everyone. Someone in the account sees its
  workspaces (the account level, `app/[org]/page.tsx` +
  `app/[org]/account-home.tsx`); anyone else, signed in or not, sees the
  public page (what it publishes).
- `/<username>/members`, `/settings`, `/integrations`, `/policies`:
  the account's own pages (`app/[org]/(account)/`).
- `<ws>` and `<ws>/...`: one workspace's pages (`app/[org]/[ws]/`). A dotted
  second segment is a tool or policy page instead (`app/[org]/[ws]/page.tsx`
  dispatches to `tool-page.tsx`); workspace slugs never have dots.
- `/account`: your own profile.
- There is no `/app`. Signed in, you start on your own account page,
  `/<username>` (`homePathFor` in `lib/workspace.ts`): after sign-in (with
  no `?next=`, `/signin` sends a signed-in person there), from a self-hosted
  install's home page, and from every "Dashboard" link.
- MCP URLs stay `/<username>/mcp/<name>/<id>`, never with a workspace in
  them, because an MCP URL can move between workspaces.

`proxy.ts` reads the account and workspace off the path (`placeOf`) and
passes them on as `x-zq-org` / `x-zq-ws` (always overwritten, never taken
from the client). `requireWorkspace` uses them: a workspace the person can't
open is a 404, an old username redirects to the new one. Pages and actions
build links with `here("/policies")` / `hrefIn(ws, ...)` (`lib/guard.ts`);
client components with `useBase().ws` (`components/DashboardBase.tsx`).
Never hard-code a dashboard path in a link. Workspace slugs can't be an account
page's name or another reserved word (`RESERVED_WORKSPACE_SLUGS`).

**Org → workspace → connection** is the access model:

- **`organization`** owns members (`membership`, `owner` | `member`) and
  gives every URL its brand. Its slug is lowercase snake_case
  (`acme_corp`), globally unique, and never one of the reserved words in
  `lib/username.ts` (they are the app's own top-level routes). Org owners
  are admins of every workspace.
- **`workspace`** splits an org by team (Engineering gets deploy tools,
  Marketing gets social). It holds its own instances (keys), connections
  and members (`workspace_member`, `admin` | `member` | `viewer`).
  Workspaces never appear in an MCP URL or tool name (the token decides
  which workspace a caller is in); they are the second part of the
  dashboard's page URLs.
- **`connection`** is one MCP URL, `/<org>/mcp/<name>/<shortId>`, owned by
  the org and belonging to exactly one workspace, plus a per-instance
  ceiling (`connection_grant`). Names are snake_case, immutable, and **not
  unique**: the short id tells same-named connections apart, and
  (org, name, short id) is unique. Rows are soft-deleted (`deleted_at`),
  never removed, so a short id is never reused for the same name.
  `auth_mode` is `members` (OAuth, caller must be in the workspace) or
  `public` (no sign-in, always capped at read).
- **Replacing and sunsetting.** To replace a connection, create a new one
  (usually the same name, new short id, policy copied:
  `replaceConnection`); the old one points at it via
  `replaced_by_connection_id`. `sunset_at` is the cutoff. Before it
  (warning) everything works, and the server's `instructions` and every
  tool result carry the new URL and the date. From it on (cutoff),
  connecting still works so the model can explain, but `tools/list` is
  empty. Zeqqat has no mailer yet, so the dashboard lists the people to
  tell instead of emailing them.

**Connection URL = page + MCP.** `proxy.ts` (Next 16's renamed
middleware) looks at method and `Accept` on every connection path:
POST is rewritten to `app/mcp-internal/...` (which can't be requested
directly); GET asking for `text/html` gets the page in
`app/[org]/mcp/[name]/[id]`; any other GET (`text/event-stream`, `*/*`) and
every other method is 405, never HTML. MCP and 405 responses carry
`Vary: Accept`. The page is 404 unless you're signed in and in the
connection's workspace; admins also see who uses it. The MCP branch checks
`Origin` (403 if it's a browser on another origin; extra origins via
`ZEQQAT_ALLOWED_ORIGINS`), and answers the **same 401** for a connection
that doesn't exist as for one without a token.

**Page URLs** are org-first, like GitHub: `/<org>` (org page),
`/<org>/<target.type.action>` (tool page; tool names always have two dots,
so this never collides with `/<org>/mcp/...` or a future `/<org>/c/...`).
In-app names keep the `@` (`@gaita/...`), URLs drop it. HTTP tools aren't
versioned in URLs: an `@x.y.z` pin redirects to the latest.

Effective permission on every call (`accessFor` / `toolAllowed` in
`lib/policies.ts`, checked fresh on every call): if the connection grant
for the instance has a **policy** attached, only the operationIds on its
allow list may run; otherwise the grant's booleans allow whole kinds.
Either way the caller's role cap (`ROLE_CAP` in `lib/connections.ts`)
applies on top, by kind.

**Policies** (`policy`, `policy_revision`, `workspace_policy`;
`connection_grant.policy_id`): owned by a namespace, written for one
integration (canonical `@ns/integration.policy.name`), attached to one
instance per connection, usable on any instance whose integration has the
same slug. Explicit allow list: anything not listed is denied, including
tools a later spec adds; kinds only help fill the list in the editor.
Every save bumps `version` and writes a revision (history, restore).
`spec_release` records the spec reviewed; the dashboard warns, never
blocks. **Policies pages** (`components/PolicyViews.tsx`, `components/PolicyClient.tsx`,
data in `lib/policy-pages.ts`): policies belong to the account, so they are
made and edited at `/<username>/policies` (every policy the account owns,
used or not, plus "+ New policy" for owners); `<ws>/policies` lists only the
ones used in that workspace, and each opens in the workspace
(`<ws>/policies/<id>`, Map limited to that workspace's MCP URLs; the same
page as the account's, `components/PolicyPage.tsx`, and edits return there). A card is the
full name (`@acme/dokploy.policy.` dim, the name bold, opening scrolled to
its end when it doesn't fit) with the version, the Read / Create / Edit /
Delete pills as allowed/total (they scroll sideways on a phone, never shrink),
and "2 MCP URLs · 1 instance". Default policy is always first and has its own
page (`/policies/default`: Map, read-only MCP tools). A policy's page has Map
(each MCP URL → shield + calls in the last 7 days under this policy, from
`call_log.policy_name` → instance), MCP tools (search plus a "Show" filter:
All stands alone, Allowed / New / kinds add up, removing the last pick
brings All back; toggles for owners, a save bar "Save as vN") and Manage
(new MCP tools to review first, with a blue dot on the tab; created by,
name, what agents read, public, workspaces, integration, delete).
Public policies are listed on `/<ns>` and at
`/<ns>/<integration>.policy.<name>`; copying makes the installer's own copy
(`copied_from_*`), which only gets an "update available" note. Only org
owners write policies. A policy attached to a grant can't be deleted.
**New policy** (`/<username>/policies/new`) is two steps: pick the app, then
(`?app=<slug>`) name it and allow that app's tools. The half-written form is
kept per app in the browser (`components/NewPolicy.tsx`) until it's created.

**Personal accounts** (`organization.kind = 'personal'`, the user's
`@username`; the other kind is `'organization'`, never "team") have exactly one owner, forever: nobody can be invited or
promoted to owner there, and only the owner invites. Others help inside a
workspace (`workspace_member`). To share ownership, the owner transfers
the workspace to an organization (`lib/transfer.ts`): connections move and get
new URLs; the old URL stays as a `connection_alias`, keeps working, and
every result carries a "moved" notice. Policies the workspace uses are
copied into the organization.
OAuth binds a sign-in to a connection through RFC 8707 `resource`: each
connection has its own protected resource document at
`/.well-known/oauth-protected-resource/<org>/mcp/<name>/<id>`, whose
`resource` is exactly the connection URL, so a token only works on the URL
it was issued for. A workspace's first connection is created automatically
with its first instance (`primaryConnection`).

**`/mcp` is the front door** (`app/mcp/route.ts`, `lib/fixed-mcp.ts`):
one address every public page gives out, so people connect their AI
before they've made anything. Its resource document's `resource` is
`/mcp`; signing in there asks which MCP URL to use (or makes the first
one: personal account, workspace `default`), and the grant is bound to
that one MCP URL as always. Calls to `/mcp` run as the grant's MCP URL.
`pnpm exec tsx tests/e2e/fixed-mcp-flow.ts`. The old `/c/<org>/...`
connection URL is gone (`/c/` is reserved for collections). Every token
belongs to exactly one connection. `instance_grant` (the old per-agent permissions)
is no longer consulted by the MCP path; the `<ws>/permissions` matrix is a
leftover to remove.

**Per-integration rules.** Zeqqat's own logic for one app (trims of big
reads, paged twins named when a result is cut, plain words for its status
fields, errors explained with what to do next) lives in
`catalog/<slug>/rules.ts` (Dokploy: `catalog/dokploy/rules.ts`), run by
`lib/integration-rules.ts` from the executor. Add a new app's fixes there,
never in the executor. `lib/trim.ts` is only the generic 8,000-character
limit on the text an AI reads. Gemini reads only that text (Claude Code reads `structuredContent`),
so a list over the limit is never cut in the middle: `cutJson` shortens its
items until all of them fit, and says so.

**Activity: requests and calls.**
`zeqqat_search`, `zeqqat_describe` and the run tools require a one-line
`reason` (what the user asked for, worded the same on every call for one
request); without it the call is refused and nothing is logged. whoami,
policy and docs take it optionally. Search, describe and
the run tools also ask for `model` (required in the schema, but a call without
it still runs, for agents on an old list): the LLM the agent says it runs on (`normalizeModel`, `agent_request.model`). MCP names the app, never the
LLM, so it is a label shown as reported, never used for access; its
description names no model, because models repeat names they read.
`lib/requests.ts` groups calls into an
`agent_request` row by person + agent (OAuth client) + exact reason within
30 minutes (public connections: by connection), not by MCP session, so one
request can span connections. `call_log` is append-only: a call to an app is
inserted as `running` before the request goes out and updated once with
its outcome. Each row also records, at call time, the instance alias, the
caller's role, the policy name and version, the spec release and the
outbound request (`describeOutbound`: method, url, query or body, headers
with the credential's value never stored). The dashboard reads it through
`lib/activity.ts`, per viewer (only workspaces they can open in the current
org): `<ws>/activity` (request cards), `<ws>/activity/<requestId>` (the
request's calls, lookups as quiet lines), `<ws>/activity/call/<callId>`
(one call: request, response, details), `<ws>/activity/<id>/export` (JSON).
Rows from before reasons existed show as single-call cards.
`tests/e2e/activity-seed.ts` runs the whole flow locally against a
throwaway Postgres and a stand-in Dokploy.

**Install telemetry** (`lib/telemetry.ts`): a self-hosted install sends
`{ installId, version, stage, failedStep?, usage?, test? }` to
`https://zeqqat.com/api/telemetry`: `starting` before migrations (not
awaited, so it never holds startup back), then `ready` or `failed` with the
step (`database`, `migrations`, `startup`, from `runMigrations` and
`instrumentation.ts`), then the same daily. `usage` (`lib/telemetry-usage.ts`: kinds of apps
Zeqqat ships, else "other"; whether an agent is connected; a range of calls in
7 days) goes with every `ready`, and as a `usage` ping 10 minutes, 1 hour and
6 hours after start, since many installs last less than a day. The receiver
keeps the first time each step was reached (`first_app_at` ...).
`ZEQQAT_TEST_INSTALL=1` marks a test build. A new install's id is a one-way
hash of `BETTER_AUTH_SECRET` (`derivedInstallId`, else `DATABASE_URL`), so
the first ping has it before the database exists; `install_identity` keeps
it, and older installs keep their random id. Only the cloud edition
accepts pings (`app/api/telemetry`, into `telemetry_install`, no IP stored):
`status` and `failed_step` record the last stage, a `starting` ping never
overwrites a status, and `ping_count` counts `ready` pings only.
Off with `ZEQQAT_TELEMETRY=0` or `DO_NOT_TRACK=1`, and never in dev or the
cloud edition. Never add a field to the ping without updating the README's
"Anonymous install ping" section: what is sent is a promise to self-hosters.
The **operator stats API** (`/api/operator/*`, `lib/operator.ts`) serves
read-only sign-up, usage and install numbers to the operator's dashboard,
which reads it through Zeqqat itself (import `/api/operator/openapi.json`
as an app). Off (404) unless `ZEQQAT_OPERATOR_KEY` (32+ chars) is set;
every call but the spec needs it as a Bearer token. No dashboard UI lives
in the app.
`pnpm exec tsx tests/e2e/telemetry-flow.ts` runs the ping loop end to end.

**Public site** (cloud edition only; a self-hosted install's `/` goes to `/signin`, which takes a signed-in person to `/<username>`):
The landing page (`/`, `app/page.tsx`, in `SiteFrame` with `home`) names no
single app, and a signed-in visitor gets "Go to dashboard" in place of "Sign
in" and "Get started". The AI logos on every page open that AI's steps on
the general page (`/i/mcp-gateway#<ai>`, `components/ipages/AiPicker.tsx`).
Nothing on the public site treats one app as the default: connecting the AI
comes first, apps after, and self-hosting is a choice of Docker, Coolify or
Dokploy. Dokploy's own pages and posts stay about Dokploy. The list of apps a
workspace has lives in the dashboard (`<ws>/apps`); the public
`/i/mcp-servers` directory lists what Zeqqat connects and what people ask for. A link can fill the import form in
(`<ws>/apps/add?from=link&spec=...`), through `/signup?next=...` when signed
out (`lib/next-path.ts` keeps `next` on-site).

**Guide pages under `/i`** (cloud only, `app/i/(site)/`, styles in
`site.css`, data in `lib/ipages.ts`): `/i/mcp-gateway` (pillar: connect
bar, `AiPicker`, the apps, `GatewayDiagram`, `ReplayDemo`; the diagram, also
on the landing page, shows every connectable app from `lib/app-grid.ts`: add a
new app there too, a unit test checks), `/i/mcp-servers/dokploy` and
`/i/mcp-servers/dokploy/<ai>` (one page per AI). `/i/mcp-servers` is the
MCP server directory (`lib/mcp-directory.ts`): the apps Zeqqat connects
today (`BUILT_IN`, each with its own page) and the most searched apps it
doesn't (`REQUESTABLE`, one page each at `/i/mcp-servers/<slug>` from the
`[app]` route). Those pages say plainly the app is not on Zeqqat yet, cite
the app's own MCP docs, and have a Request button
(`components/ipages/RequestIntegration.tsx`) that sends
`integration_request` / `integration_request_removed` to Umami with the
slug. When an app gets built, move it from `REQUESTABLE` to `BUILT_IN` and
give it its own page. Docs are `/i/docs`, one
Markdown file each in `content/docs`, served on self-hosted installs too and
as Markdown at `/i/docs/<page>.md`; every `AGENT_DOCS` section needs a
heading with its id there (a unit test checks).
Every guide page starts with connecting the AI to `zeqqat.com/mcp` (a prompt to
paste), never with adding Dokploy. The blog is `/i/blog/<hub>/<slug>`
(`lib/blog-hubs.ts`; every post needs a hub, a unit test checks); old
`/blog` addresses redirect permanently.

**SEO:** every public page gets its title, description, canonical URL and
share card from `pageMeta()` in `lib/seo.ts`, and is listed in
`app/sitemap.ts`. A sitemap date is when the page itself last changed:
posts use `date` (or `updated` in frontmatter), other pages
`content/lastmod.json` (`lib/lastmod.ts`, refreshed by `pnpm bump`; a
unit test fails while it is stale). `/rss.xml` is the blog feed, also
listed in robots.txt as a sitemap. Share images come from `lib/og-image.tsx` (one for the
site, one per blog post). Sign-in, password, invite and consent pages are
noindex. A post shows its YouTube video where the body has a line that says
only `[video]`; `video` in its frontmatter is the YouTube id, and `videoTitle`,
`videoDescription`, `videoDate` and `videoLength` fill the page's
`VideoObject`. `proxy.ts` allows that player on blog pages only. Blog posts never name the author's own hostnames, projects or
databases.

**Being found by agents (ARD).** `lib/ai-catalog.ts` builds what Agentic
Resource Discovery registries read (spec 1.0,
github.com/ards-project/ard-spec): one document at
`/.well-known/ai-catalog.json` and `/.well-known/ard.json` (the spec
prefers the first, Chrome's Lighthouse audit the second), with Zeqqat's MCP
server and its skill. The server's entry points to its MCP Server Card at
`/mcp/server-card`, which takes its name, description and version from
`server.json`. zeqqat.com only: a self-hosted install answers 404 (`proxy.ts`).
The front page's `Link` header points there. `representativeQueries` are what
registries match a search on: only things Zeqqat does today, 2 to 5 an entry.
No `Agentmap:` line in robots.txt: it adds nothing to the well-known paths.

**Agent docs** live in `lib/agent-docs.ts`: `zeqqat_docs` ranks them with
Postgres full-text search, and they're public at `/docs/agents/<page>`
(each passage links to its `#section`).

**Scope right now:** apps reached over HTTP or MCP, and MCP
servers on a person's computer through the CLI. Workflows,
collections, other integrations, custom connection domains, community
tools and guest access are planned but not built. Open an issue to
discuss one before starting on it.

**OAuth-as-provider**: Zeqqat is itself an OAuth 2.1 authorization server
for connecting agents (RFC 7591-adjacent, but see the CIMD note below), not
just an OAuth *client* of Google. `oauth_client` / `oauth_grant` /
`oauth_token` / `oauth_authorization_code` model that. `call_log` records
every tool invocation — request args and response body (capped, and
already scrubbed — see below) — for the Activity/Agents/Instances detail
views.

## MCP tool naming

`lib/tool-names.ts` is the single source of truth for
building and parsing names. Two kinds of names exist:

**Built-in tools** are the only tools in `tools/list`: `zeqqat_search`,
`zeqqat_describe`, `zeqqat_read`, `zeqqat_create`, `zeqqat_edit`,
`zeqqat_delete`, `zeqqat_whoami`, `zeqqat_loop`, `zeqqat_docs`. **One run tool per kind**
(`RUN_KINDS` in `lib/mcp-tools.ts`), so an agent's own per-tool settings
("always allow" reads, "ask" for edits) line up with Zeqqat's kinds and each
tool's annotations are true (read is read only, delete destructive).
`tools/list` lists read, create and edit only where the caller may use them
somewhere on the MCP URL (`allowedKinds` in `lib/mcp-context.ts`), and
`zeqqat_delete` always: a delete the policy doesn't allow is tried, refused
by the executor and logged as blocked, so the person sees it in Activity. Search and describe give each tool's
`runWith`; the executor refuses a tool sent through another kind's run tool
and names the right one. The old `zeqqat_run` answers with that explanation.
Claude's
web/desktop clients call them as `mcp__<connector>__<name>` and validate
that against `^[a-zA-Z0-9_-]{1,64}$`; a name outside it is silently
dropped (the connector shows as connected with zero tools). Build them with
`builtinToolName`, which keeps them short. The `zeqqat_` prefix is needed
because the connector name is user-chosen ("deployment" says nothing).

**Catalog tools** (imported endpoints) are never listed. Agents find them
with `zeqqat_search` and pass the raw **operationId** (`application.deploy`,
stored in `api_endpoint.name`) plus an **instance** to the run tool for its kind. The
instance fixes the integration, so the operationId is enough. No client
name rule, length budget or hash applies. Their human-facing name is the
canonical `@org/target.type.action` (e.g.
`@zeqqat/dokploy.http.application_deploy`), used in the DB, UI, logs and
page URLs, and accepted by `zeqqat_describe` and the run tools too (workflows
will run by canonical name, since they have no instance).

- Segments are lowercase snake_case; `-` and `.` never appear inside one.
- `type` is `http` or `workflow` (only `http` is in scope). For HTTP tools
  `target` is the integration's slug (`dokploy`).
- No version in names agents pass. Catalog names are looked up fresh each
  session; breaking changes surface through the instance's spec
  (`pinned_snapshot_id`).
- `api_endpoint.action` is the sanitized operationId, written once at
  import by `compileEndpointName`, never shortened. Collisions get `_2`,
  `_3` at import.
- `lib/catalog.ts` resolves the operationId, canonical and dotted forms.
  `zeqqat_describe` without an instance errors if two integrations share an
  operationId and lists the canonical names to choose from.

**Security:** each instance is tied to exactly one integration (tool set),
chosen by a person when the instance is added. The agent never picks whose
tool definitions run against a server.

## Loops and workflows

A loop is a job the user's own agent repeats to move one KPI. One run is a
**lap**. The agent opens the loop with `zeqqat_loop` and Zeqqat serves the
instructions for that lap, or Zeqqat runs the lap itself on a schedule
(below).

- `lib/loops/definition.ts` parses and checks a definition; `store.ts` saves
  loops, versions, laps and lessons; `runtime.ts` is `zeqqat_loop`'s actions;
  `guide.ts` is how to write one (action `guide`, its example is unit tested);
  `pages.ts` feeds the pages (`components/loops`).
- A loop belongs to one workspace of its account (`loop.workspace_id`, null
  once that workspace is deleted): whose Loops page lists it, and whose
  counts it is in. The account's Loops page lists all of them, each with a
  workspace pill (`inWorkspaces`; never in public). It still runs through any
  of the account's MCP URLs. The edit form moves it.
- Lists (`LoopBrowser.tsx`, rules in `lib/loops/find.ts`) search and filter in
  the browser and keep both in the address. The whole card opens the loop
  (`.zq-lp-go` lies under the parts with a click of their own). `/loops` is the
  Loops directory: public loops, never called "shared".
- Both overviews show loops and laps (`loopStats`), and Activity lists laps
  among the requests (`recentLaps`, `ActivityFeed.tsx`), except under a
  filter that only fits calls.
- Steps are `workflow` (Zeqqat runs it, no AI), `ai` (the agent does it) or
  `check` (ask the person when the rule is true).
- `lib/workflows` is the engine for workflow steps. Runs live in
  `workflow_run` and `workflow_step_run`; a poller started in
  `instrumentation.ts` picks up runs whose process died.
- **Every call goes through `lib/executor.ts`** with the caller rebuilt by
  `caller.ts` right before it, so a revoked grant or changed policy counts at
  once. Never call an app from the engine any other way.
- **A write is never sent twice.** It is marked as sent before the request
  leaves. If the answer doesn't say whether it went through, the step is
  `unsure` and the person decides. Executor errors carry `sent` for this.
- `changes.ts` lists what a lap changed (every call that wasn't a read), from
  `call_log`, for the Laps tab, `finish` and `view`. Only for workspaces the
  reader can open, and always through `scrubSecrets`.
- The public page and a copy hold the definition with `vars` emptied. Never
  add instances, laps, lessons or values to either.
- **Laps on a schedule** are `lib/loops/auto`: `when.ts` (times), `start.ts`
  (starts what is due, from `instrumentation.ts`), `lap.ts` (runs one),
  `chat.ts` and `models.ts` (OpenRouter), `pay.ts` (own key or credits). It
  goes through the same `zeqqat_loop` actions and executor as an agent, as the
  person who saved the schedule, rebuilt before every move.
  - State is in `loop_auto_lap` and saved before each move, so a restart goes
    on. A change that was going out is called unclear, never sent again.
  - A question to the model is only sent when the most it can cost fits the
    lap's limit. Keep `affordable` on the safe side.
  - A change outside `loop.ok_changes` waits for that person on the loop's
    page. Deletes are never offered to the model.
  - A lap that waits costs nothing, holds no money, and keeps others from
    starting. The same person's agent can pick it up with action `open`.
- Tests: `tests/unit/loop-schedule.test.ts` and
  `tests/e2e/scheduled-loops.spec.ts` (laps on a schedule, against a made-up
  OpenRouter), `tests/unit/workflows.test.ts`, `tests/e2e/loops.spec.ts` (a
  loop's pages), `tests/e2e/loops-everywhere.spec.ts` (lists, directory,
  overviews, Activity) and
  `pnpm exec tsx tests/e2e/loops-flow.ts` (two laps over real OAuth and MCP
  with stand-in apps, failures, restarts, a second account copying).

## What the model sees (context delivery)

Clients differ: some drop server `instructions`; some show a result's
`content`, others its `structuredContent` (Claude Code: structuredContent on
success, content on errors). So the context object (`lib/mcp-context.ts`:
`currentAccount` (`username` + `type`: `personal` | `organization`, the
account that owns the MCP URL, not necessarily the caller; inside it
`workspace` with its `name` and the `mcpUrl` as `name`, `id` (short id)
and `url`), integrations as
`@author/slug` with `toolCount`, their instances and a `policySummary`, a
"not connected" hint, the sunset notice) goes in `instructions`, in the first `content` block of every
result, and in `structuredContent.context`, but results other than
zeqqat_whoami carry only the slim version (`resultContext` / `contextLine`
in `lib/mcp-server.ts`): account, workspace, MCP URL, integrations with
their instance names, and a `more` line naming zeqqat_whoami and
zeqqat_policy. Policies and the "not connected" hint stay in
`instructions` and whoami. Every tool description points
to `zeqqat_whoami`, whose result is the full context: every instance, plus
each integration's `categories` (distinct first spec tag of its live
endpoints). It also leads with `zeqqat` (`version`, `latest`,
`updateAvailable`, from `releaseStatus` in `lib/changelog.ts`), then
`currentUser` (the caller's `name` and `username`, never their email; null
on a public MCP URL), `currentAccount.dashboard` (the account's page) and
`currentAccount.workspace.dashboard` (the workspace's page), full
addresses so the agent can hand the person a link.
**Tool list changes are announced.** Zeqqat declares `tools.listChanged`.
With no standing stream to push on (GET is 405), the answer to an agent's
next `tools/call` after its list changed (an update, a policy change)
becomes an event stream: `notifications/tools/list_changed` first, then the
result (`lib/tools-changed.ts`, `tools_seen` keyed by MCP URL + person +
agent). Once per change; clients that don't accept `text/event-stream` just
get the result.
**Agents on an old list are shown and nagged, never blocked.** Every
`tools/call` notes the list the agent would get now (`tools_seen.current`);
when it differs from the list it last fetched, the agent is behind. Its
result then carries a context `notice` telling it to have the person
reconnect Zeqqat in that agent. The person sees a banner on every dashboard
page ("Your agent has an old Zeqqat tool list", a click lists which agent on
which MCP URL: `components/StaleToolsBanner.tsx`), and the MCP URL page's
Connected tab marks that agent with a faint amber line and a one-line tip.
Tracked per MCP URL + person + agent; it clears once the agent fetches the
new list. The list's fingerprint leaves tool `icons` out, so a new icon
never nags anyone. Calls still run: only the person can reconnect.
`tools_seen` also keeps the Zeqqat version and a hash per tool part
(description, inputs, outputs, title and hints) for the list the agent has
and the one it would get, so the notice says the versions and what changed
(new, removed, which part of which tool) and links the agent's Tools tab.
When only descriptions or titles changed, the agent is told reconnecting
can wait and the person sees no banner or amber line (the Tools tab still
shows it). The banner reads "Your agent has an old Zeqqat tool list
(v0.9.5). Reconnect Zeqqat to get the new tools (v0.9.6).", with "the new
tools" a link to `<ws>/agents/<id>?tab=tools` (old version left out when a
policy change altered the list within one version). Only connected agents
count (below).
Other results and `instructions` leave categories, `currentUser` and
`dashboard` out to stay small. Field descriptions live in the context's
JSON Schema (`CONTEXT_SCHEMA` in `lib/mcp-server.ts`), but clients don't
reliably show `outputSchema` to the model, so whoami's tool description
also says what `currentUser` and `currentAccount` are. Every built-in declares an `outputSchema`
(`{ context, result }`; the run tools' result is any JSON). JSON keys the
agent sees are camelCase; Postgres columns stay snake_case.

## Auth for connecting agents: CIMD first, DCR too

Client identification prefers [Client ID Metadata
Documents](https://datatracker.ietf.org/doc/draft-ietf-oauth-client-id-metadata-document/)
— a client's `client_id` is an `https://` URL to its own self-hosted
registration document, fetched and validated live on every
`/oauth/authorize` request. Claude's surfaces and Claude Code use it.

Clients that don't do CIMD (Gemini, Perplexity and most others) register
first through Dynamic Client Registration, `POST /oauth/register` (RFC
7591, `lib/oauth-register.ts`, listed as `registration_endpoint`). Every
client is public: the answer always says `token_endpoint_auth_method:
"none"` whatever was asked, and PKCE is required either way. Limits:
10 registrations per IP per hour, at most 10 redirect URIs, each https,
http on a loopback host, or an app's own scheme (with a dot, or a known
app's like `cursor://`); never `javascript:`, `data:` or a fragment.
Issued ids start `zq_dcr_`; one with no grant a day after it registered
is deleted on the next registration.

Things a naive implementation gets wrong:
- A client's own `client_name` is self-asserted and never the
  relying-party identity. For CIMD the consent screen shows the
  `client_id` URL's **host**, computed server-side. For DCR, when every
  redirect goes to one https host, that host is the name; several https
hosts under one domain give that domain (Gemini registers as "Google"
with `oauth-redirect*.googleusercontent.com`, so it shows as
`googleusercontent.com`, which `AGENT_LOGOS` in `components/Marks.tsx`
maps to Gemini, like `google.com`; Antigravity shows as
`antigravity.google`); only a native
  app (loopback or its own scheme) keeps its name, capped at 40.
- Native clients (Claude Code) use loopback redirect URIs with no fixed
  port (RFC 8252 §7.3) — `validateRedirectUri` matches loopback host+path
  with the port ignored, in addition to exact match.
- Not every loopback client listens. T3 Code has the person paste the
  address back, so the consent page shows it with a copy button instead of
  opening it (`lib/paste-back.ts`, `components/PasteBack.tsx`), and a code
  lives 10 minutes, not one. The app never calls that page, so the page asks
  Zeqqat every 2 seconds, and on Done, whether the app got in (`signInDone`,
  `lib/oauth.ts`). It goes by the sign-in's own `code_challenge`, kept on the
  connected event, not by the code: a refreshed page shows a second code, and
  an older or disconnected sign-in must never count. When that app is still
  connected from an earlier sign-in (`connectedBefore`), the page says so
  first, with "Sign in again" second, and never that the new one worked.
  `tests/e2e/paste-back.spec.ts`.

## Signing up from a prompt (`/auth.md`)

An AI that can run commands signs its person up, or in, and connects itself
(`lib/agent-signup.ts`, the auth.md standard's `service_auth`,
github.com/workos/auth.md v0.6.0). The prompt is `connectPrompt()`
(`lib/connect-prompt.ts`: the site, Agents > Connect, Setup), the page the AI
follows is `/auth.md` (`lib/auth-md.ts`), always with this install's address.

1. `POST /agent/identity` with the email: a claim token for the AI, a code
   like ABCD-EFGH and a link (`agent_registration`, only hashes).
2. The person opens the link (`/oauth/agent`), signs in or up, types the code,
   allows. Someone with no MCP URL gets their first one then. The code only
   ever goes from the AI to the page; never build the other direction.
3. The AI polls `/oauth/token` (claim grant). The poll that finds the approval
   makes the grant and tokens, once. An approval waits an hour, so an AI that
   stopped waiting can come back.

- Only the account with the email the AI gave can approve. The endpoints and
  the signed-out page say the same whether or not that email has an account.
- The code is 8 letters and numbers, not the standard's 6 digits: zeqqat.com
  emails 6-digit sign-in codes, and nobody should mix the two up. 10 minutes,
  5 tries; `POST /agent/identity/claim` gives a new code and link.
- The AI's name is its own claim: no logo on the page, "It calls itself", and
  `cleanAgentName` takes out dots so it can't look like a checked host.
- What comes out is an ordinary grant. Its access token (`oauth_token.kind`
  `agent`) sits in the AI's own settings, where nothing refreshes it, so it
  lasts 30 days from its last use. The `assertion` trades for a new one.
- Closed self-hosted installs stay closed: the page only signs in.
- `pnpm exec tsx tests/e2e/agent-signup-flow.ts` (endpoints, codes, limits,
  revocation) and `tests/e2e/agent-signup.spec.ts` (browser).

## Agents pages

**Icons are full-bleed squares** (`public/zeqqat-square*.{svg,png}`,
`app/icon.svg`, `app/favicon.ico`, `mcpIcons()` in `lib/mcp-server.ts`):
agents round the corners themselves, and a rounded icon shows white
corners. ChatGPT only shows an icon uploaded in its own form, so its steps
link `/zeqqat-square-256.png`.

An **agent** is one person's agent (Claude, Cursor, Gemini...) signed in
through one MCP URL: the same Claude on two MCP URLs is two agents, since
each URL gives it different access (`lib/agent-list.ts`, grouped from
`oauth_grant` by MCP URL + person + client). Workspace admins see
everyone's agents, everyone else only their own; the card is the same for
both. `<ws>/agents` and `/<username>/agents` (every workspace the viewer can
open in the account, each card naming its workspace when there are several)
list them: count head with "Connect an agent", then a card per agent: the
owner's avatar with three lines beside it (name and @username, with a "you"
pill on your own; the MCP URL; the agent, with its calls graph and number on
the right). Nothing sits right of the first two lines. Each card has its own
period switch ("this week ▾"); on a narrow card (container query, 460px) the
number itself opens it ("Calls today", "Calls this week", "Calls this
month") and the words go. An old Zeqqat tool list is a
faint amber line under the agent's name. `<ws>/agents/<id>` is the same
card, then Calls (its requests), Tools (its tool list against the newest:
versions, new, removed and changed tools), History (`agent_event`:
connected, reconnected, got a new tool list, disconnected by whom) and
Manage (connected, MCP URL, last seen, sign-in, app, what it is known as,
Disconnect: revokes its grants and tokens on that URL).
**Connected means it can still get in** (`liveGrant` in
`lib/agent-live.ts`): a grant not disconnected in Zeqqat that holds an
unexpired refresh token (30 days, renewed on each refresh). Agents never
say goodbye (removing Zeqqat in ChatGPT only drops its tokens), so an
unused sign-in running out is the only sure sign; the agents list, the
connect page ticks, the MCP URL and instance counts, the overview count and
the banner all use it (setup gating does not: an unused agent never locks
the app again). **Last seen** (`oauth_grant.last_seen_at`, any request or
token refresh, written at most every 5 minutes) is an estimate. The app
name, its version and the MCP version come from `initialize`
(`clientInfo`, `protocolVersion`): the agent's own claim. Agents that
register again on reconnect (DCR, ChatGPT) get a new `oauth_client`, so
cards group by MCP URL + person + agent host, not client: a reconnect is
one card (History says reconnected), and its tool list is judged by the
registration it used last. `pnpm exec tsx tests/e2e/agent-state-flow.ts`.
**Apps that run other agents** (`lib/harness.ts`): T3 Code signs in once and
passes each agent's messages on untouched, so every agent in it still says
its own name (`clientInfo`). Zeqqat keeps each name the sign-in gave
(`oauth_grant.apps`) and puts it on the request (`agent_request.client_app`);
the chat id carries it from `initialize` to later calls
(`lib/chat-session.ts`), and MCP 2026-07-28 sends it on every request. The
card lists those agents under the app with their own calls, and Activity says
"Claude Code in T3 Code". It is a label, never used for access. An agent in
such an app that uses its own settings signs in by itself and can't be told
apart from the same agent outside it. Another app like it: one line in
`HARNESSES`. `tests/e2e/harness.spec.ts`.
`.../agents/connect` is centered: the MCP URL (a dropdown when the person
may use more than one; admins all, members the ones they were given,
public ones for all) and a tile per agent (`AGENTS` in `lib/agents.ts`,
steps in `components/AgentPanel.tsx`), ticked when the person already
connected that agent through the chosen URL. A connected agent Zeqqat
doesn't know gets its own ticked tile (its mark and name); "Another agent"
is always last and never ticked. Perplexity has no URL field outside paid
plans, so its panel offers a plugin download: `GET
/api/agent-plugin/<mcp-url-id>` (signed in, a URL the person may use)
returns a zip with `plugin.json` and `mcp.json` (streamable-http to that
MCP URL), built by `lib/zip.ts`; the person uploads it under Plugins, Add
custom. Onboarding's Connect step
still uses the button list (`components/AgentPicker.tsx`).

**Activity filters.** `<ws>/activity` opens with today's calls per hour,
then the filter row (`components/activity/ActivityFilters.tsx`, the
instance Calls tab's pattern): All, the picks as removable pills, and the
sliders icon with Show (Calls, or Lookups only), Status (Blocked, Failed,
Secrets hidden), Agents, MCP URLs, People and, when there are any, Deleted
workspaces. Picks live in the address (`?type=`, `?status=`, `?agent=` by name,
`?url=`, `?person=` by username, `?workspace=`, comma separated) and `listRequests` filters in SQL: a request shows when
one of its calls matches every group with picks; Lookups only is a request
made only of Zeqqat's own tools.

## Secret handles

Agents never see secrets, and still have to move them (a new database's
password into an app's `DATABASE_URL`). `lib/secret-handles.ts` does it:

- A secret found while scrubbing a response becomes `{{zq_secret_<16>}}`
  instead of `[redacted by zeqqat]` (`HandleMinter`, passed to
  `scrubSecrets` by the executor). Same value, same handle.
- `zeqqat_secret` mints a handle for a fresh random value (`password`,
  `base64` or `hex`). Read-only callers can't.
- A handle in a run tool input, alone or inside a string, is filled in
  by `resolveHandles` right before the request goes out. The call log,
  Activity and the outbound record keep the handle, never the value.
- Rules: the handle's connection only; one instance (its source, or the
  first one a generated handle is used on); only in env blocks or
  secret-named fields (`secretField`), never in URLs, descriptions or
  notification targets; 30 minute TTL (`HANDLE_TTL_MS`), after which the
  `secret_handle` row is deleted. Values are stored AES-256-GCM encrypted.
- `tests/unit/secret-handles.test.ts` covers the pure parts;
  `pnpm exec tsx tests/e2e/secret-handles-flow.ts` runs the whole loop
  (mint, create a database, wire its URL into an app) against a real
  Postgres and a stand-in Dokploy.

## One-button self-host install

`/<username>/self-host` (account owners) first asks where to run it: your own
server (Docker) and Coolify open their guides, Dokploy (`?on=dokploy`) is the one-button
install (`components/SelfHostChoice.tsx`). It installs Zeqqat into the account's Dokploy with the key the
instance already holds: no agent, because the steps never change.
`lib/selfhost-install.ts` is the steps (project, compose service from
`lib/selfhost-compose.ts`, a Dokploy API key of the install's own
(`user.createApiKey`, prefix `zqself_`, null on a Dokploy that can't, then
the install gets a copy of the same key), Dokploy's free sslip.io address,
fresh secrets straight to Dokploy, deploy, poll, then `checkAddress`);
`lib/actions/selfhost.ts` wraps them with `requireOrgOwner`; the page runs
them in order and shows each one. Secrets never reach the browser (the new
key travels between steps sealed with this site's encryption key).
The page is centered: the headline, then one card listing what gets
installed (Dokploy instance and its URL, Project, Installs, Address,
Comes with you, Takes) and the button. The address is asked from Dokploy when the page
opens (`installPreview`, `domain.generateDomain` creates nothing), the
project is named after it (`projectNameFor` in `lib/selfhost-names.ts`:
"Zeqqat | ....ab12cd-13-53-192-23.sslip.io") and the install uses exactly
that address. "the key it already has" opens the key's summary: its
prefix and last 4 characters (`instance.key_hint`, `lib/key-hint.ts`, set
whenever a key is saved and filled in on start for older keys), never more.

**The handoff (seed and claim).** Self-hosting from zeqqat.com only exists
to get someone started fast; the self-hosted install is a separate account
and nothing on zeqqat.com is moved or deleted. `installConfigure` writes
`ZEQQAT_SEED` (`lib/selfhost-seed.ts`) into the new install's env: the
owner (email, name, their personal username), the workspace(s) using the
instance, the instance with its new key encrypted with the install's own
`ZEQQAT_ENCRYPTION_KEY`, the compose id, and only the SHA-256 of a claim
token. Never MCP URLs (they are new URLs, made there) or policies. "Open
your Zeqqat" is `<address>/claim/<token>` (`app/claim/[token]`): while the
install has no users and a seed, the owner account can only be made with
that token and the seeded email (`x-zeqqat-claim`, `passwordSignUpAllowed`),
so nobody who finds the fresh address first takes it. The claim form is
email, setup token and password (no name: it comes from the seed). From the
link the email and token are filled in; opened any other way, `/signin`
shows the same form empty, with a link to the owner's Self-host page on
zeqqat.com where the token is copied (`components/AuthCard.tsx`).
**Own domains while unclaimed:** people often add their own domain in
Dokploy (their server doesn't take ports 80/443), so while the install waits
to be claimed it accepts sign-up on any domain its compose has in Dokploy
(`lib/own-domains.ts` asks its own Dokploy with the seed's key, cached 30 s;
`authForRequestAsync` in `lib/auth.ts` builds a sign-in setup for that
origin). Claiming on such a domain makes it the install's address: the
claim sets `ZEQQAT_PUBLIC_URL` to it in the compose's env and redeploys. Making it runs `applySeed` (`lib/seed-claim.ts`):
username, instance, workspace(s) with the instance, so Setup only
asks for their AI; then the seed is removed from the compose's env in
Dokploy. Once anyone exists the seed is ignored.
`pnpm exec tsx tests/e2e/selfhost-claim-flow.ts` runs it.

**The page after the install.** The install card folds into one line
("Installed on production", click to open), then one card: the owner (avatar;
name and @username on one line, the Owner pill under them), every address the
install has (its compose's domains in Dokploy, each checked from the
internet, asked again every few seconds while the page is on screen:
`installAddresses`, `lib/selfhost-addresses.ts`), the setup token with Copy,
and Open your Zeqqat, which opens the first address that loads (its
`/claim/<token>`) and waits while none does. Not reachable never stops the
flow.

**The old key.** Asked only after the claim, because deleting it before the
owner is in their own Zeqqat would cut them off. The seed carries a hint of
zeqqat.com's key (`cloudKey`); the claim saves a `cloud_handoff` row on the
install, and the first thing the owner sees after signing in there (Setup)
is "The key zeqqat.com uses" (`components/CloudKeyCard.tsx`): Keep it (the
default: people staying on zeqqat.com is what we want) or Delete the key.
The install sends the choice with the claim token to zeqqat.com
(`app/api/selfhost/key`, `lib/cloud-key.ts`), which does the work with its
own key. The same choice sits in zeqqat.com's Settings, Self-host tab, for
claimed installs (`CloudKeyPanel`). Dokploy can't switch a key off, only delete it, and
never says which key is calling, so `lib/dokploy-keys.ts` finds it: Dokploy
stores each key's SHA-256 (base64url, no padding: `@better-auth/api-key`
1.6.23's `defaultKeyHasher`) and `user.getBackups` returns it, so we hash
the key we hold and match exactly; without hashes (non-admin keys), the
longest prefix the key starts with; still ambiguous, the owner picks. The
key then deletes itself (`user.deleteApiKey`). This is Zeqqat's own code
with the owner clicking, so no agent policy applies. The instance stays:
its stored key is wiped, `instance.key_deleted_at` / `key_deleted_for` keep
the log on its Manage tab ("Deleted from your Dokploy on <date>, when you
moved to <host>"), the ring says "Key deleted", calls are refused, and
Replace key brings it back.

**The saved install.** Every install is a `selfhost_install` row
(`lib/selfhost-installs.ts`): the address, the claim token encrypted (and
its hash), whether it got its own key, and the key choice. The page shows
the latest one again after a reload (claim link while unclaimed). On claim,
the install posts only the token to `<zeqqat.com>/api/selfhost/claimed`
(`seed.report`), which sets `claimed_at` and always answers 204. The account
menu shows Self-host while an install is unclaimed and for 7 days after its
claim; the account's Settings then has a Self-host tab with every install (the
claim link for unclaimed ones, Open for the rest).
`pnpm exec tsx tests/e2e/selfhost-saved-flow.ts` covers it.
`deploy/dokploy/docker-compose.yml` (the Dokploy template) must equal
`SELFHOST_COMPOSE` (a unit test checks), and the template follows `latest`,
so a release needs no template PR. The first template (still on
templates.dokploy.com until Dokploy redeploys that site) pinned `0.1.0`
with GitHub sign-in and empty keys: the release workflow moves `0.1.0`
along with `latest`, a self-hosted install with no usable sign-in method
falls back to password, and Update now swaps that old compose file for
`SELFHOST_COMPOSE` before deploying.
`pnpm exec tsx tests/e2e/selfhost-install-flow.ts` runs the steps against a
stand-in Dokploy.

**Coolify** has no button: people paste `deploy/coolify/docker-compose.yml`,
which `content/docs/self-host-coolify.md` shows word for word (a unit test
checks). It uses Coolify's generated `SERVICE_` values, never `${VAR:?text}`:
Coolify takes that text as the value and deploys with it. Variables not in
the file still reach the app, because Coolify passes its whole `.env` to
every container.

## Versions, What's new and in-app updates

**Bump with `pnpm bump "What changed" ["Another line"]`** (`--minor` or
`--major` for those). It sets the new version in every file that holds it
(`package.json`, `plugin/plugin.json`, `server.json`) and adds the entry on
top of `content/changelog.json` (version, date, `at` = the UTC time of
the bump, your lines). The Releases pages (not the modal) show `at` as a
time in the reader's own time zone. It refuses to
run without a changelog line or with an em dash, and warns about any other
file still naming the old version. Never bump by hand or with `npm version`.
A unit test fails while the top changelog entry isn't `package.json`'s
version. The same entry becomes the GitHub release notes (`release.yml`).

The side menu footer shows only `v<version>` and one pill: `Latest`, or
`Update available` (never the newer number; that's inside the modal).
`components/VersionPill.tsx` opens the What's new modal (every version,
newest first, scrolls) with a link to `<ws>/releases`. Tags: Latest (the
newest), New (newer than yours), Your version. The public `/releases` shows
the same list with no Your version. zeqqat.com serves
its changelog at `/api/releases`; a self-hosted install fetches it at most
every ten minutes, and right away from the Check for updates pill in the
modal and on `<ws>/releases` (`components/CheckUpdates.tsx`, `checkNow`)
(`lib/changelog.ts`, `ZEQQAT_RELEASES_URL` to point elsewhere,
`ZEQQAT_UPDATE_CHECK=0` to stop) to learn about newer versions. Cloud is
always Latest.

Update now (self-hosted, workspace admins): `lib/self-update.ts` looks
through the admin's Dokploy instances for the compose whose
`ZEQQAT_PUBLIC_URL` or domain is this install's own host, then
`compose.deploy`s it; the image is `latest` with `pull_policy: always`, so
that is the update. A compose pinned with `ZEQQAT_VERSION` is reported, not
deployed. The same Update now block (`SelfUpdate`) is in the modal and on
`<ws>/releases`. It then polls `/api/health` (which returns `version`)
until the new version answers and reloads. While it waits it shows three
real steps with a spinner and a timer (asked Dokploy, Dokploy deploying
from `composeStatus` via `getUpdateDeploy`, Zeqqat restarting), never a
percentage, and fails early when Dokploy reports the deploy as `error`.
The list of changes stays scrollable throughout. Only forward to latest: no
version picker, because an older build can break on a database a newer one
already migrated.

## Reachability check

`zeqqat_check` (`lib/reachability.ts`) answers what an agent's sandbox
can't: does an address load from the internet (`live`,
`certificate_not_ready`, `error_page`, `unreachable`, `not_found`), or is a
port open on a Dokploy instance's public IP (from `server.publicIp`; only
22, 80, 443 and 3000, so it never becomes a port scanner). It returns an
outcome, never a page body, and never touches private, loopback or
link-local addresses: the IP is resolved once, checked, and the connection
pinned to it. On zeqqat.com it's the open internet; on a self-hosted
install it may be the very server being checked, and the result says so.
The self-host guide's agent note depends on it: never report "live"
without a `live` check.

## Security posture

- Credentials are AES-256-GCM encrypted (`lib/crypto.ts`) before they ever
  reach a database row, and never returned by any read path.
- Every response from an upstream API is scrubbed (`lib/scrub.ts`) for
  secret-shaped values before it reaches an agent or gets logged —
  upstream APIs sometimes return more than they should (see
  `lib/scrub.ts`'s own comment for the concrete example this was built
  for). Check `scripts` via `pnpm test` — `tests/unit/scrub.test.ts` is the
  regression guard; it checks both directions (secrets caught, ordinary
  identifiers survive).
- Rate limiting is Postgres-backed (`rate_limit_bucket`, fixed-window,
  atomic upsert) — durable across replicas and deploys, not an in-memory
  `Map`. All limits share one sweep of old windows, which goes by the longest
  window, never by the caller's.
- CSP is nonce-based per request (`proxy.ts`), not `'unsafe-inline'`.
- Connection URLs require a valid bearer token on **every** method,
  `initialize` included (public connections and cut-off ones excepted) — there is no free preview, since every tool needs
  real workspace context to mean anything. A `401` with a proper
  `WWW-Authenticate` header is what makes Claude's client show "sign in
  required" at all; a `200` wrapping a JSON-RPC error is invisible to that
  detection.

## Contributing

- Read `db/schema.ts` end to end before touching the domain model — the
  comments explain *why*, not just *what*.
- New tool names must go through `lib/tool-names.ts`. Anything else gets
  silently dropped by Claude's clients (this happened once already).
- Run `pnpm check` before opening a PR.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
