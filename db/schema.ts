import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ---------- Better Auth owns these four tables' shape. ----------
// Field names match Better Auth's Drizzle adapter defaults so no field
// mapping config is needed. Do not rename or wrap them (spec section 4).

export const user = pgTable("user", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // When zeqqat.com's Umami got this person's "signup" event (see
  // components/SignupBeacon.tsx). Null until then; set once, so a sign-up
  // is counted exactly once whatever device or tab they come back on.
  signupReportedAt: timestamp("signup_reported_at", { withTimezone: true }),
  // When zeqqat.com's Umami got this person's "first_tool_call" event: their
  // first call to an app through Zeqqat that worked (lib/umami.ts). Set once.
  firstToolCallReportedAt: timestamp("first_tool_call_reported_at", { withTimezone: true }),
});

export const session = pgTable("session", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const account = pgTable("account", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: uuid("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Namespace: organization, workspace, membership ----------

export const organization = pgTable("organization", {
  id: uuid("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  displayName: text("display_name").notNull(),
  kind: text("kind").notNull(), // 'personal' | 'organization'
  // Null only for the system @zeqqat org on a self-hosted install, which
  // holds the bundled catalog and has no owner or members
  // (lib/official-catalog.ts). Every other org has an owner.
  ownerUserId: uuid("owner_user_id").references(() => user.id),
  // When the account finished Setup (connected a Dokploy, named a
  // workspace, connected an agent). Until then its owner sees only Setup,
  // unless they joined someone else's organization through an invite.
  setupCompletedAt: timestamp("setup_completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("organization_kind_check", sql`${t.kind} in ('personal','organization')`),
  // Naming doc v2, section 1: lowercase snake_case. The slug is the first
  // segment of every wire tool name and the first path segment of every
  // page URL, so `-` (the wire separator) is never allowed in it.
  check("organization_slug_check", sql`${t.slug} ~ '^[a-z0-9]+(_[a-z0-9]+)*$'`),
]);

export const workspace = pgTable("workspace", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  // Set once the owner has answered "keep using this site or self-host"
  // after first setup. Null means that screen hasn't been answered yet.
  setupCompletedAt: timestamp("setup_completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("workspace_org_slug_unique").on(t.organizationId, t.slug),
]);

// A workspace someone deleted (lib/deleted-workspaces.ts). Its own row goes,
// and with it its MCP URLs and every way in; this keeps its id, which call_log
// and loop_lap still have, so its activity can be seen for 90 days. Then the
// activity goes, and this row with it. urls: its MCP URLs' names, for the
// calls that came through them. Never a key.
export const deletedWorkspace = pgTable("deleted_workspace", {
  id: uuid("id").primaryKey(), // the workspace's
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  urls: jsonb("urls").notNull().$type<{ id: string; name: string; shortId: string }[]>(),
  deletedByUserId: uuid("deleted_by_user_id").references(() => user.id, { onDelete: "set null" }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("deleted_workspace_org_idx").on(t.organizationId, t.deletedAt)]);

export const membership = pgTable("membership", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // 'owner' | 'member'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("membership_user_org_unique").on(t.userId, t.organizationId),
  check("membership_role_check", sql`${t.role} in ('owner','member')`),
]);

// Who is in a workspace and what they may do there. Org membership says
// "belongs to this team"; workspace membership says "works in this part of
// it" (marketing vs engineering). Org owners are implicitly admins of every
// workspace in their org and need no row here.
//   admin  — manages services (keys), connections, members; every action
//   member — read, create and edit through any connection they can use
//   viewer — read only
// A caller's effective permission on a call is the connection's policy
// intersected with their role, so one connection URL serves a whole team.
export const workspaceMember = pgTable("workspace_member", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // 'admin' | 'member' | 'viewer'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("workspace_member_ws_user_unique").on(t.workspaceId, t.userId),
  check("workspace_member_role_check", sql`${t.role} in ('admin','member','viewer')`),
]);

// An invite is bound to one email address (the Google account that may
// accept it) and one organization. Only the token's hash is stored, the
// same way OAuth tokens are, so a database read never yields a usable link.
// It also names the workspace the person joins and their role there (null
// workspace means the org's first workspace).
export const invitation = pgTable("invitation", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id").references(() => workspace.id, { onDelete: "cascade" }),
  workspaceRole: text("workspace_role").notNull().default("member"),
  email: text("email").notNull(), // stored lowercased
  role: text("role").notNull(), // 'owner' | 'member'
  tokenHash: text("token_hash").notNull().unique(),
  // The MCP URL the invited person's agent will use. Accepting adds them
  // to that URL's people (connection_member).
  connectionId: uuid("connection_id").references((): AnyPgColumn => connection.id, { onDelete: "set null" }),
  invitedByUserId: uuid("invited_by_user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  declinedAt: timestamp("declined_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("invitation_role_check", sql`${t.role} in ('owner','member')`),
]);

// ---------- OAuth as provider, to agents ----------

export const oauthClient = pgTable("oauth_client", {
  id: uuid("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  clientSecretHash: text("client_secret_hash"),
  clientName: text("client_name").notNull(),
  redirectUris: jsonb("redirect_uris").notNull().$type<string[]>(),
  registeredAt: timestamp("registered_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  softwareId: text("software_id"),
});

export const oauthGrant = pgTable("oauth_grant", {
  id: uuid("id").primaryKey(),
  oauthClientId: uuid("oauth_client_id")
    .notNull()
    .references(() => oauthClient.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  // The connection URL this grant was issued for. A token only works on
  // that URL. Null for legacy grants made through the bare /mcp endpoint.
  connectionId: uuid("connection_id").references(() => connection.id, { onDelete: "cascade" }),
  scope: text("scope").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  // What the agent says about itself in `initialize` (clientInfo and the MCP
  // version it asked for), and the last time it showed any sign of life (a
  // request or a token refresh). Last seen is an estimate: agents only call
  // when someone uses them (lib/agent-live.ts).
  clientApp: text("client_app"),
  clientAppVersion: text("client_app_version"),
  protocolVersion: text("protocol_version"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  // Every name this sign-in has given itself. An app that runs several
  // agents (T3 Code) signs in once, and each agent in it then says its own
  // name here (lib/harness.ts).
  apps: jsonb("apps").$type<Record<string, { version: string | null; protocol: string | null; at: string }>>(),
});

// What happened to an agent (one grant): connected, reconnected, fetched a
// new tool list, disconnected (and by whom). Expiry isn't stored: it is
// read from the refresh token (lib/agent-live.ts).
export const agentEvent = pgTable("agent_event", {
  id: uuid("id").primaryKey(),
  grantId: uuid("grant_id")
    .notNull()
    .references(() => oauthGrant.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  byUserId: uuid("by_user_id").references(() => user.id, { onDelete: "set null" }),
  detail: jsonb("detail"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

export const oauthToken = pgTable("oauth_token", {
  id: uuid("id").primaryKey(),
  grantId: uuid("grant_id")
    .notNull()
    .references(() => oauthGrant.id, { onDelete: "cascade" }),
  // 'access' | 'refresh', or for an agent that signed a person up from a
  // prompt (lib/agent-signup.ts): 'agent' (its access token, 30 days from
  // last use) | 'assertion' (what it trades for a new one)
  kind: text("kind").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (t) => [
  check("oauth_token_kind_check", sql`${t.kind} in ('access','refresh','agent','assertion')`),
]);

// Authorization codes: short lived, PKCE challenge stored, single use.
// Rows are deleted on exchange rather than marked used.
export const oauthAuthorizationCode = pgTable("oauth_authorization_code", {
  id: uuid("id").primaryKey(),
  codeHash: text("code_hash").notNull().unique(),
  oauthClientId: uuid("oauth_client_id")
    .notNull()
    .references(() => oauthClient.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  connectionId: uuid("connection_id").references(() => connection.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  codeChallengeMethod: text("code_challenge_method").notNull().default("S256"),
  scope: text("scope").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("oauth_code_challenge_method_check", sql`${t.codeChallengeMethod} = 'S256'`),
]);

// ---------- Catalog: integration, spec snapshot, endpoints, instances ----------
// Shapes follow section 8 of the Project context doc ("Zeqqat: Project
// Context"). The catalog is org-scoped: any org can import its own copy of
// an integration. `official` marks the copy Zeqqat offers by default; it is
// a flag, not a lock.

export const integration = pgTable("integration", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  slug: text("slug").notNull(), // e.g. "dokploy"
  name: text("name").notNull(), // e.g. "Dokploy"
  official: boolean("official").notNull().default(false),
  // Set when the integration was imported from a URL (lib/spec-import.ts):
  // where its spec and docs live, the logo the UI shows for its calls, and
  // the API's own address from the spec, offered when adding an instance.
  specUrl: text("spec_url"),
  docsUrl: text("docs_url"),
  logoUrl: text("logo_url"),
  defaultBaseUrl: text("default_base_url"),
  // Set for an app reached through its MCP server instead of a REST API
  // (lib/mcp-proxy.ts): the path of its MCP endpoint, e.g. /mcp. Its tools
  // are listed again each time an instance is connected.
  mcpPath: text("mcp_path"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("integration_org_slug_unique").on(t.organizationId, t.slug),
  // The slug is the `target` segment of its tools' names.
  check("integration_slug_check", sql`${t.slug} ~ '^[a-z0-9]+(_[a-z0-9]+)*$'`),
]);

// Immutable: one row per import, never updated or deleted. `hash` (sha256
// of the raw spec) tells a re-import of the same file from a real change;
// `release` is the upstream version or git sha when known.
export const integrationApiSpecSnapshot = pgTable("integration_api_spec_snapshot", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  integrationId: uuid("integration_id")
    .notNull()
    .references(() => integration.id, { onDelete: "cascade" }),
  release: text("release"),
  hash: text("hash").notNull(),
  sourceUrl: text("source_url"),
  rawSpec: jsonb("raw_spec"),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("integration_api_spec_snapshot_hash_unique").on(t.integrationId, t.hash),
]);

// One row per endpoint, upserted in place: current state only, history
// lives in the snapshots. `lastSnapshotId` is the import that last touched
// the row. `removedAt` flags an endpoint that is gone from the latest spec
// instead of deleting it, so old call logs keep resolving.
export const apiEndpoint = pgTable("api_endpoint", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  integrationId: uuid("integration_id")
    .notNull()
    .references(() => integration.id, { onDelete: "cascade" }),
  lastSnapshotId: uuid("last_snapshot_id").references(() => integrationApiSpecSnapshot.id, {
    onDelete: "set null",
  }),
  // The raw operationId exactly as the spec has it, e.g. "application.stop"
  // (Dokploy tRPC-style). This is what agents see in zeqqat_search and pass
  // to zeqqat_<kind> (with an instance, which fixes the integration), and what
  // policies list.
  name: text("name").notNull(),
  // The action segment of the canonical name @org/target.http.action,
  // written once at import: the operationId sanitized to snake_case, never
  // shortened (catalog names never reach an MCP client's name check, so
  // there is no length budget). org = the integration's org, target = the
  // integration's slug.
  action: text("action").notNull(),
  major: integer("major").notNull().default(1),
  method: text("method").notNull(),
  path: text("path").notNull(),
  summary: text("summary"),
  // Where summary came from: 'spec' (the spec or the bundled
  // summaries.json) or 'accepted' (the publisher accepted a suggestion,
  // lib/feedback.ts). Imports never overwrite an accepted summary.
  summarySource: text("summary_source").notNull().default("spec"),
  description: text("description"),
  tags: jsonb("tags").notNull().default(sql`'[]'::jsonb`).$type<string[]>(),
  inputSchema: jsonb("input_schema").notNull(),
  outputSchema: jsonb("output_schema"),
  outputSchemaSource: text("output_schema_source").notNull().default("declared"),
  pathParams: jsonb("path_params").notNull().default(sql`'[]'::jsonb`).$type<string[]>(),
  // Inputs the spec puts in the query string. On GET/DELETE every input
  // that isn't a path param goes there anyway; on POST/PUT/PATCH only these.
  queryParams: jsonb("query_params").notNull().default(sql`'[]'::jsonb`).$type<string[]>(),
  // How a request body is sent: JSON, form-encoded (Stripe and others), or
  // as an MCP tools/call for apps that came in through their MCP link.
  bodyEncoding: text("body_encoding").notNull().default("json"),
  credentialScheme: jsonb("credential_scheme").notNull(),
  // Assigned by hand in catalog/<slug>/kinds.json and applied on every
  // import, never derived from `method` — Dokploy's tRPC-style API doesn't
  // map HTTP verbs to read/write semantics reliably. An endpoint the kind
  // map doesn't cover yet is imported as `delete` (lib/importer/openapi.ts).
  kind: text("kind").notNull(),
  // Where kind came from: 'spec' (kinds.json or the import) or 'accepted'
  // (the publisher set it on the integration's page). Imports never
  // overwrite an accepted kind.
  kindSource: text("kind_source").notNull().default("spec"),
  // Problems the importer hit on this endpoint. Imports never abort over
  // one bad endpoint; they record it here.
  importWarnings: jsonb("import_warnings").notNull().default(sql`'[]'::jsonb`).$type<string[]>(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("api_endpoint_integration_name_unique").on(t.integrationId, t.name),
  unique("api_endpoint_integration_action_major_unique").on(t.integrationId, t.action, t.major),
  check("api_endpoint_action_check", sql`${t.action} ~ '^[a-z0-9]+(_[a-z0-9]+)*$'`),
  check("api_endpoint_major_check", sql`${t.major} >= 1`),
  check("api_endpoint_method_check", sql`${t.method} in ('GET','POST','PUT','PATCH','DELETE')`),
  check("api_endpoint_path_check", sql`${t.path} like '/%'`),
  check("api_endpoint_input_schema_check", sql`jsonb_typeof(${t.inputSchema}) = 'object'`),
  check("api_endpoint_output_schema_source_check", sql`${t.outputSchemaSource} in ('declared','observed')`),
  check("api_endpoint_body_encoding_check", sql`${t.bodyEncoding} in ('json','form','mcp')`),
  check("api_endpoint_kind_check", sql`${t.kind} in ('read','create','edit','delete')`),
  check("api_endpoint_summary_source_check", sql`${t.summarySource} in ('spec','accepted')`),
  check("api_endpoint_kind_source_check", sql`${t.kindSource} in ('spec','accepted')`),
]);

// An instance belongs to the account (personal or organization) that
// connected it. Workspaces only use the instances the account gives them
// (workspace_instance), so a new workspace never asks for the key again.
export const instance = pgTable("instance", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  integrationId: uuid("integration_id")
    .notNull()
    .references(() => integration.id),
  alias: text("alias").notNull(),
  baseUrl: text("base_url").notNull(),
  // AES-256-GCM ciphertext + iv + tag, base64. Never returned by any read path.
  credential: jsonb("credential").notNull().$type<{
    ciphertext: string;
    iv: string;
    tag: string;
  }>(),
  // Enough of the key to tell keys apart, never enough to use one: its
  // prefix (as set in Dokploy, up to the first _ or -) and its last 4
  // characters (lib/key-hint.ts). Shown on hover on the self-host page.
  keyHint: jsonb("key_hint").$type<{ start: string; end: string }>(),
  // Set when the owner deleted this key from their Dokploy after moving to
  // their own Zeqqat (the self-host page's "Delete the key"). The stored
  // key is wiped then; key_hint and these stay as a log of what zeqqat.com
  // used and when it stopped. key_deleted_for is the self-hosted address.
  // Calls are refused until Replace key gives the instance a new key.
  keyDeletedAt: timestamp("key_deleted_at", { withTimezone: true }),
  keyDeletedFor: text("key_deleted_for"),
  lastValidatedAt: timestamp("last_validated_at", { withTimezone: true }),
  // What the last connection test found: the upstream version string and
  // whether the key was accepted. Display only, never used for access.
  lastVersion: text("last_version"),
  // 'ok' | 'bad_key' | 'unreachable' | 'not_dokploy' | 'key_deleted' |
  // 'signed_out' (the app no longer accepts the sign-in, lib/mcp-oauth.ts)
  lastStatus: text("last_status"),
  // Which account the app says the key or sign-in belongs to (a YouTube
  // channel, a Coolify team) and its picture, beside the name the owner typed
  // (lib/instance-account.ts). account_at: when the app last said so; null,
  // never asked or never answered. Never a key or part of one.
  accountName: text("account_name"),
  accountImage: text("account_image"),
  accountAt: timestamp("account_at", { withTimezone: true }),
  // The API this instance serves, read from its own OpenAPI document
  // (Dokploy: settings.getOpenApiDocument) on the same check as the version.
  // Compared with its integration's endpoints to show tools the instance has
  // that the integration doesn't, and the other way round. Display only:
  // a tool missing from the integration is never callable from here.
  specVersion: text("spec_version"),
  specOps: jsonb("spec_ops").$type<{ name: string; method: string }[]>(),
  specCheckedAt: timestamp("spec_checked_at", { withTimezone: true }),
  // Null follows the latest import; set, the instance stays on that spec.
  pinnedSnapshotId: uuid("pinned_snapshot_id").references(() => integrationApiSpecSnapshot.id, {
    onDelete: "set null",
  }),
  // A protected instance (usually production) needs explicit confirmation
  // before changes run on it.
  protected: boolean("protected").notNull().default(false),
  // Set for an MCP server that runs on someone's own computer and is
  // reached through the Zeqqat CLI (lib/local-relay.ts), not over the
  // network: the computer it runs on and the server's name in that
  // computer's CLI config. base_url is then zeqqat-local://<computer>/<server>,
  // for display only. Calls go down the CLI's own connection.
  localDeviceId: uuid("local_device_id").references((): AnyPgColumn => cliDevice.id, { onDelete: "set null" }),
  localServer: text("local_server"),
  createdByUserId: uuid("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // Names are unique within one app, so a Dokploy and an OpenSEO can both be
  // called "production". Calls pick the instance by name and tool.
  unique("instance_org_integration_alias_unique").on(t.organizationId, t.integrationId, t.alias),
]);

// One stretch of time an app instance was connected, written when someone
// disconnects it (lib/instance-ops.ts). Its instance row goes, and with it
// the key and every way to reach it; this keeps what it was, and who
// connected and disconnected it when. call_log rows keep the instance's id,
// so everything it was used for can still be opened. Connecting it again
// (same app, name and address) gives it the same id back, so an instance can
// have several rows here and one history. Never the key. Names are copied,
// since the app itself can leave the catalog later.
export const disconnectedInstance = pgTable("disconnected_instance", {
  id: uuid("id").primaryKey(),
  instanceId: uuid("instance_id").notNull(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  // The workspaces that could use it at the end: whose pages still show it.
  workspaceIds: jsonb("workspace_ids").notNull().$type<string[]>(),
  alias: text("alias").notNull(),
  baseUrl: text("base_url").notNull(),
  appSlug: text("app_slug").notNull(),
  appName: text("app_name").notNull(),
  appLogo: text("app_logo"),
  connectedByUserId: uuid("connected_by_user_id").references(() => user.id, { onDelete: "set null" }),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull(),
  disconnectedByUserId: uuid("disconnected_by_user_id").references(() => user.id, { onDelete: "set null" }),
  disconnectedAt: timestamp("disconnected_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("disconnected_instance_org_idx").on(t.organizationId, t.disconnectedAt),
  index("disconnected_instance_instance_idx").on(t.instanceId),
]);

// Which workspaces may use which of the account's instances. The account
// owner decides; no row means the workspace can't reach that instance.
export const workspaceInstance = pgTable("workspace_instance", {
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  instanceId: uuid("instance_id")
    .notNull()
    .references(() => instance.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("workspace_instance_unique").on(t.workspaceId, t.instanceId),
]);

// ---------- Permissions: who may reach what ----------
// Per (workspace, instance, agent) — null oauthClientId is the workspace
// default, a client row overrides it. Four independent booleans instead of
// the spec's original binary allow/deny: new grants allow read/create/edit
// and deny delete by default (agreed decision, not in the original spec).

export const instanceGrant = pgTable("instance_grant", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  instanceId: uuid("instance_id")
    .notNull()
    .references(() => instance.id, { onDelete: "cascade" }),
  oauthClientId: uuid("oauth_client_id").references(() => oauthClient.id, {
    onDelete: "cascade",
  }),
  allowRead: boolean("allow_read").notNull().default(true),
  allowCreate: boolean("allow_create").notNull().default(true),
  allowEdit: boolean("allow_edit").notNull().default(true),
  allowDelete: boolean("allow_delete").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("instance_grant_scope_unique").on(t.workspaceId, t.instanceId, t.oauthClientId),
]);

// ---------- Connections: the MCP URLs a workspace hands to agents ----------
// A connection is one URL, /<org>/mcp/<name>/<shortId> (naming doc v2,
// section 6), plus a policy saying what can be reached through it. The URL
// carries the org's brand. Names say what the connection is for and do
// NOT have to be unique: replacing a connection means creating a new one,
// usually with the same name, which gets a new short id. A short id is
// never reused for the same name in the same org: rows are soft-deleted
// (`deletedAt`), never removed, so the (org, name, shortId) unique
// constraint keeps holding forever.
//
// authMode 'members': OAuth required; the caller must be in the workspace,
//   and their role narrows the policy further.
// authMode 'public': no sign-in. Every call runs with the workspace's own
//   credentials, so public callers are capped at read no matter what the
//   policy says.

export const connection = pgTable("connection", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  name: text("name").notNull(), // snake_case, immutable, not unique
  shortId: text("short_id").notNull(),
  authMode: text("auth_mode").notNull().default("members"),
  description: text("description"),
  // The sunset cutoff. Before it (the warning period) everything works and
  // the server's instructions and every result carry the replacement URL
  // and this date. From it on, connecting still works so the model can
  // explain, but no tools are listed. Null = not being sunset.
  sunsetAt: timestamp("sunset_at", { withTimezone: true }),
  sunsetMessage: text("sunset_message"),
  // The connection that takes over, when there is one. Its URL is what the
  // warning and cutoff messages point clients to.
  replacedByConnectionId: uuid("replaced_by_connection_id").references((): AnyPgColumn => connection.id, {
    onDelete: "set null",
  }),
  // Soft delete: the URL stops answering (it looks exactly like a URL that
  // never existed), but the row stays so its short id is never reused.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdByUserId: uuid("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("connection_org_name_short_id_unique").on(t.organizationId, t.name, t.shortId),
  check("connection_auth_mode_check", sql`${t.authMode} in ('members','public')`),
  check("connection_name_check", sql`${t.name} ~ '^[a-z0-9]+(_[a-z0-9]+)*$'`),
]);

// Who may use a members-only MCP URL. Account owners and workspace admins
// always may (they manage it); everyone else needs a row here. Invites add
// one for the MCP URL the invite names.
export const connectionMember = pgTable("connection_member", {
  connectionId: uuid("connection_id")
    .notNull()
    .references(() => connection.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("connection_member_unique").on(t.connectionId, t.userId),
]);

// The connection's ceiling per instance. No row means the instance is not
// reachable through this connection at all. With `policyId` set, the
// policy's explicit allow list decides which tools run (project doc
// mcp-context-and-policy-v1, section 5) and the four booleans are ignored;
// without one, the booleans allow tools by kind, as before policies existed.
export const connectionGrant = pgTable("connection_grant", {
  id: uuid("id").primaryKey(),
  connectionId: uuid("connection_id")
    .notNull()
    .references(() => connection.id, { onDelete: "cascade" }),
  instanceId: uuid("instance_id")
    .notNull()
    .references(() => instance.id, { onDelete: "cascade" }),
  // Restrict: a policy in use can't be deleted out from under a connection.
  policyId: uuid("policy_id").references((): AnyPgColumn => policy.id, { onDelete: "restrict" }),
  allowRead: boolean("allow_read").notNull().default(true),
  allowCreate: boolean("allow_create").notNull().default(true),
  allowEdit: boolean("allow_edit").notNull().default(true),
  allowDelete: boolean("allow_delete").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("connection_grant_unique").on(t.connectionId, t.instanceId),
]);

// A connection URL that moved when its workspace was transferred to another
// namespace (personal namespace to team org). The old URL keeps working,
// and every result tells the client the new one.
export const connectionAlias = pgTable("connection_alias", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  shortId: text("short_id").notNull(),
  connectionId: uuid("connection_id")
    .notNull()
    .references(() => connection.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("connection_alias_org_name_short_id_unique").on(t.organizationId, t.name, t.shortId),
]);

// A username an account used to have. Renaming keeps the old one pointing at
// the account: old connection URLs keep working (with a notice telling the
// agent to update), old public pages redirect, and nobody else can take the
// old name. Renaming back to it removes the row.
export const usernameAlias = pgTable("username_alias", {
  slug: text("slug").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Policies (project doc mcp-context-and-policy-v1, section 5) ----------
// A policy is owned by a namespace (personal or team), written for one
// integration's spec, and attached to an instance inside a connection
// (connection_grant.policy_id). It is an explicit allow list of
// operationIds: anything not listed is denied, so a spec update that adds
// tools never grants them by itself, and an author's kind labels can't
// grant anything. It works on any instance whose integration has the same
// slug, whichever namespace imported it, because operationIds come from
// the spec. Canonical name: @<namespace>/<integration slug>.policy.<name>.
export const policy = pgTable("policy", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  // The integration the policy was written against; its slug decides which
  // instances can use it.
  integrationId: uuid("integration_id")
    .notNull()
    .references(() => integration.id),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  allow: jsonb("allow").notNull().default(sql`'[]'::jsonb`).$type<string[]>(),
  // The spec release the allow list was last reviewed against.
  specRelease: text("spec_release"),
  // Bumped on every save. Copies record which version they came from.
  version: integer("version").notNull().default(1),
  // 'public' policies are listed on the namespace's page and can be copied.
  visibility: text("visibility").notNull().default("private"),
  // Copy on install: a copy is the installer's own policy and never changes
  // when the source does; it only gets an "update available" note.
  copiedFromPolicyId: uuid("copied_from_policy_id").references((): AnyPgColumn => policy.id, { onDelete: "set null" }),
  copiedFromName: text("copied_from_name"),
  copiedFromVersion: integer("copied_from_version"),
  createdByUserId: uuid("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
  updatedByUserId: uuid("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("policy_org_integration_name_unique").on(t.organizationId, t.integrationId, t.name),
  check("policy_name_check", sql`${t.name} ~ '^[a-z0-9]+(_[a-z0-9]+)*$'`),
  check("policy_visibility_check", sql`${t.visibility} in ('public','private')`),
  check("policy_allow_check", sql`jsonb_typeof(${t.allow}) = 'array'`),
]);

// Every saved version of a policy, for audit and undo.
export const policyRevision = pgTable("policy_revision", {
  id: uuid("id").primaryKey(),
  policyId: uuid("policy_id")
    .notNull()
    .references(() => policy.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  description: text("description").notNull(),
  allow: jsonb("allow").notNull().$type<string[]>(),
  specRelease: text("spec_release"),
  changedByUserId: uuid("changed_by_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("policy_revision_policy_version_unique").on(t.policyId, t.version),
]);

// Which of a namespace's workspaces may pick a policy.
export const workspacePolicy = pgTable("workspace_policy", {
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  policyId: uuid("policy_id")
    .notNull()
    .references(() => policy.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.workspaceId, t.policyId] }),
]);

// ---------- Rate limiting ----------
// Fixed-window counters, one row per (key, window). Durable and shared
// across replicas, unlike the per-process Map this replaced. The tradeoff
// of a fixed window over a sliding one is a burst of up to 2x the limit
// straddling a window boundary — acceptable here, and far better than a
// limiter that resets to zero on every deploy.

export const rateLimitBucket = pgTable("rate_limit_bucket", {
  key: text("key").notNull(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull().default(0),
}, (t) => [
  primaryKey({ columns: [t.key, t.windowStart] }),
]);

// ---------- Secret handles ----------

// A secret an agent can use without seeing it (lib/secret-handles.ts).
// When a response carries a secret, the agent gets {{zq_secret_...}} in
// its place; passing that handle in a later zeqqat_<kind> input has Zeqqat
// fill the value in server-side. zeqqat_secret mints one from a fresh
// random value. Bound to the connection it was issued on and, once used
// or when it came from a response, to one instance. Rows expire after
// HANDLE_TTL_MS and are deleted; the value lives on only where it was
// written (an app's env, a database).
export const secretHandle = pgTable("secret_handle", {
  id: text("id").primaryKey(), // zq_secret_<16 chars>
  connectionId: uuid("connection_id")
    .notNull()
    .references(() => connection.id, { onDelete: "cascade" }),
  instanceId: uuid("instance_id").references(() => instance.id, { onDelete: "cascade" }),
  value: jsonb("value").notNull().$type<{ ciphertext: string; iv: string; tag: string }>(),
  // "response" (taken from an upstream result) or "generated" (zeqqat_secret).
  source: text("source").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [
  index("secret_handle_expires_idx").on(t.expiresAt),
]);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

// A file an app made and handed over inside its answer (a picture, a voice),
// kept for a day behind a link (lib/made-files.ts). Only a hash of the
// link's token is stored, so the table alone opens nothing.
export const madeFile = pgTable("made_file", {
  tokenHash: text("token_hash").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  instanceId: uuid("instance_id")
    .notNull()
    .references(() => instance.id, { onDelete: "cascade" }),
  mediaType: text("media_type").notNull(),
  size: integer("size").notNull(),
  bytes: bytea("bytes").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [
  index("made_file_expires_idx").on(t.expiresAt),
  index("made_file_workspace_idx").on(t.workspaceId, t.createdAt),
]);

// ---------- Paid by Zeqqat (lib/paid) ----------

// Money is counted in millionths of a US dollar, as whole numbers. None of
// these rows hang on the account's own row: what was paid and spent stays on
// record when an account is deleted.
const micros = (name: string) => bigint(name, { mode: "number" });

// What an account has left to spend, and what is set aside for work that
// is still being made. Changed only by lib/paid/ledger.ts.
export const paidBalance = pgTable("paid_balance", {
  organizationId: uuid("organization_id").primaryKey(),
  available: micros("available_micros").notNull().default(0),
  held: micros("held_micros").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("paid_balance_held_check", sql`${t.held} >= 0`)]);

// A payment into the balance, made on Paystack.
export const paidTopup = pgTable("paid_topup", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  userId: uuid("user_id").notNull(),
  // Ours, sent to Paystack, so one payment is never counted twice.
  reference: text("reference").notNull().unique(),
  credit: micros("credit_micros").notNull(),
  // What is paid, in the currency's smallest unit (cents).
  payAmount: integer("pay_amount").notNull(),
  currency: text("currency").notNull(),
  status: text("status").notNull(), // started | paid | reversed
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
}, (t) => [
  check("paid_topup_status_check", sql`${t.status} in ('started','paid','reversed')`),
  index("paid_topup_org_idx").on(t.organizationId, t.createdAt),
]);

// One video, image or voiceover, from the money set aside to its links.
export const paidWork = pgTable("paid_work", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  workspaceId: uuid("workspace_id").notNull(),
  instanceId: uuid("instance_id").notNull(),
  userId: uuid("user_id"),
  kind: text("kind").notNull(), // video | image | voice | loop (a lap; instance_id is the loop's)
  // What was made, in words: "8-second video, best".
  title: text("title").notNull(),
  provider: text("provider").notNull(), // vercel | openrouter
  model: text("model").notNull(),
  // The provider's own job, once it has one.
  jobId: text("job_id"),
  // starting (asked, no answer yet) | working | done | failed
  status: text("status").notNull(),
  hold: micros("hold_micros").notNull(),
  // What the provider took, and what the person paid. Set when it ends.
  cost: micros("cost_micros"),
  charged: micros("charged_micros"),
  links: jsonb("links").$type<{ url: string; mediaType?: string }[]>(),
  linksUntil: timestamp("links_until", { withTimezone: true }),
  error: text("error"),
  nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [
  check("paid_work_status_check", sql`${t.status} in ('starting','working','done','failed')`),
  index("paid_work_open_idx").on(t.nextCheckAt).where(sql`${t.status} in ('starting','working')`),
  index("paid_work_org_idx").on(t.organizationId, t.createdAt),
]);

// Every change to what an account owns, never edited. Added up it is
// always available + held.
export const paidEntry = pgTable("paid_entry", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  kind: text("kind").notNull(), // topup | reversal | work
  // The payment or the work it is for: at most one entry of a kind for each.
  forId: uuid("for_id").notNull(),
  amount: micros("amount_micros").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("paid_entry_kind_check", sql`${t.kind} in ('topup','reversal','work')`),
  unique("paid_entry_once").on(t.kind, t.forId),
  index("paid_entry_org_idx").on(t.organizationId, t.createdAt),
]);

// ---------- The log ----------

// One request: one thing a person asked their agent to do, grouping every
// call the agent made for it (Activity design, project doc
// activity-request-card-v1). The agent passes the same `reason` on every
// call it makes for one request; calls with the same person, agent and
// reason within REQUEST_WINDOW_MS (lib/requests.ts) of the last one join
// the same row. Not grouped by MCP session: each connection is a separate
// MCP server to the agent, and one request can use several connections.
// A public connection has no person, so its calls group by connection.
export const agentRequest = pgTable("agent_request", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id").references(() => user.id),
  oauthClientId: uuid("oauth_client_id").references(() => oauthClient.id),
  // Only set for public connections, where there is no user to group by.
  connectionId: uuid("connection_id").references(() => connection.id, { onDelete: "set null" }),
  reason: text("reason").notNull(),
  // The MCP session the request came in on (the Mcp-Session-Id Zeqqat hands
  // out at initialize, lib/chat-session.ts). Requests that share it came
  // from one chat with the agent, even when the agent changed its reason.
  // Null for agents that never send it back.
  chatId: text("chat_id"),
  // The LLM the agent says it runs on (lib/requests.ts). Its own claim, so
  // only ever a label: nothing is allowed or refused because of it. Null
  // when the agent didn't say. The latest answer wins within a request.
  model: text("model"),
  // The name the agent gave itself (clientInfo), which says which agent
  // inside an app like T3 Code asked (lib/harness.ts). Its own claim.
  clientApp: text("client_app"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  lastCallAt: timestamp("last_call_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("agent_request_lookup_idx").on(t.userId, t.oauthClientId, t.reason, t.lastCallAt),
  index("agent_request_chat_idx").on(t.chatId),
]);

// Append-only: rows are inserted, and a running call's row is updated once
// when it finishes. Nothing edits history, and only deleting the account, or
// 90 days after deleting the workspace (lib/deleted-workspaces.ts), removes it.
export const callLog = pgTable("call_log", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  // No foreign key on these two: a deleted workspace's calls keep its id and
  // its MCP URLs' ids, which are then in deleted_workspace.
  workspaceId: uuid("workspace_id").notNull(),
  oauthClientId: uuid("oauth_client_id").references(() => oauthClient.id),
  userId: uuid("user_id").references(() => user.id),
  connectionId: uuid("connection_id"),
  toolName: text("tool_name").notNull(),
  // No foreign key: a disconnected instance's calls keep its id, which is
  // then in disconnected_instance.
  instanceId: uuid("instance_id"),
  apiEndpointId: uuid("api_endpoint_id").references(() => apiEndpoint.id),
  // 'running' while Zeqqat waits on the upstream API; the row is updated
  // to its final outcome when the call returns.
  outcome: text("outcome").notNull(), // 'running' | 'ok' | 'error' | 'blocked'
  requestId: uuid("request_id").references(() => agentRequest.id),
  // The loop lap this call was part of (lib/loops), when an agent was
  // running one: Zeqqat's own workflow calls, and the agent's calls while
  // its lap is open.
  loopLapId: uuid("loop_lap_id").references((): AnyPgColumn => loopLap.id, { onDelete: "set null" }),
  // The agent's one-line reason, scrubbed. Required on search, describe
  // and run; null on rows from before it was.
  reason: text("reason"),
  // Copied at call time, because they can change or disappear later and
  // the log has to say what was true when the call ran.
  instanceAlias: text("instance_alias"),
  callerRole: text("caller_role"),
  policyName: text("policy_name"), // canonical, e.g. @gaita/dokploy.policy.read_plus_deploy
  policyVersion: integer("policy_version"),
  specRelease: text("spec_release"),
  // What Zeqqat sent upstream: method, url, query or body, headers. The
  // credential header's value is never stored, only its name.
  outboundRequest: jsonb("outbound_request"),
  httpStatus: integer("http_status"),
  durationMs: integer("duration_ms").notNull(),
  requestSummary: jsonb("request_summary"), // legacy, superseded by requestArgs below
  // Full request/response, for the per-call detail view — capped before
  // insert (capJson in lib/call-log.ts) so one huge upstream response can't
  // bloat the table. responseBody is already scrubbed by the caller before
  // it gets here (executor.ts/mcp-tools.ts both scrub before returning to
  // the agent) — this stores exactly what the agent saw, never the raw
  // pre-scrub payload.
  requestArgs: jsonb("request_args"),
  responseBody: jsonb("response_body"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("call_log_loop_lap_idx").on(t.loopLapId),
  check("call_log_outcome_check", sql`${t.outcome} in ('running','ok','error','blocked')`),
  index("call_log_request_idx").on(t.requestId, t.createdAt),
  index("call_log_org_created_idx").on(t.organizationId, t.createdAt),
]);

// ---------- Install telemetry (lib/telemetry.ts) ----------

// This install's anonymous id: one row, created on first start. It is the
// only thing that ties one install's pings together; it is random and says
// nothing about who runs the install.
export const installIdentity = pgTable("install_identity", {
  id: uuid("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Received pings, one row per install. Only the hosted zeqqat.com
// (ZEQQAT_EDITION=cloud) accepts pings, so on a self-hosted install this
// stays empty. No IP address, hostname or user data is stored. `apps`,
// `agent` and `calls_7d` are the usage part of a ping (lib/telemetry-usage.ts);
// the first_* times are when this install first reported each step, kept
// even if the app or agent is removed later.
export const telemetryInstall = pgTable("telemetry_install", {
  installId: uuid("install_id").primaryKey(),
  version: text("version").notNull(),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  // Counts "ready" pings only (install up, then daily), so ping_count > 1
  // still means "ran for more than a day".
  pingCount: integer("ping_count").notNull().default(1),
  // Last reported stage: starting (never came up yet), ready, or failed.
  status: text("status").notNull().default("ready"),
  // With status failed: database, migrations or startup.
  failedStep: text("failed_step"),
  lastFailedAt: timestamp("last_failed_at", { withTimezone: true }),
  // Null until the install reports usage (versions before 0.11.44 never do).
  usageAt: timestamp("usage_at", { withTimezone: true }),
  apps: jsonb("apps").$type<string[]>(),
  agent: boolean("agent"),
  calls7d: text("calls_7d"), // '0' | '1-10' | '11-100' | '100+'
  firstAppAt: timestamp("first_app_at", { withTimezone: true }),
  firstAgentAt: timestamp("first_agent_at", { withTimezone: true }),
  firstCallAt: timestamp("first_call_at", { withTimezone: true }),
  // The install said it is a test build (ZEQQAT_TEST_INSTALL=1).
  test: boolean("test").notNull().default(false),
}, (t) => [
  index("telemetry_install_last_seen_idx").on(t.lastSeenAt),
]);

// Search words agents used before finding a tool (lib/keywords.ts). When
// an agent searched, the search missed a tool, and the agent then ran that
// tool in the same request, each new plain word of the search is recorded
// here, once per request. A word becomes a keyword of the tool (matched by
// zeqqat_search, never shown to agents) once KEYWORD_MIN_REQUESTS
// different requests recorded it. Only the word is stored: never the
// query, inputs or results.
export const endpointKeywordHit = pgTable("endpoint_keyword_hit", {
  id: uuid("id").primaryKey(),
  apiEndpointId: uuid("api_endpoint_id")
    .notNull()
    .references(() => apiEndpoint.id, { onDelete: "cascade" }),
  word: text("word").notNull(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => agentRequest.id, { onDelete: "cascade" }),
  // Who the request belonged to, so a threshold can later require several
  // organizations before a word counts for everyone.
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("endpoint_keyword_hit_unique").on(t.apiEndpointId, t.word, t.requestId),
  index("endpoint_keyword_hit_word_idx").on(t.word),
  check("endpoint_keyword_hit_word_check", sql`${t.word} ~ '^[a-z]{3,20}$'`),
]);

// A better one-line summary for a tool, proposed by an agent through
// zeqqat_feedback (lib/feedback.ts). Owners of the org that publishes the
// integration accept or reject it in the dashboard; an accepted one
// becomes the tool's summary for everyone using that integration.
// Summaries are read by models, so none goes live without a person.
export const summarySuggestion = pgTable("summary_suggestion", {
  id: uuid("id").primaryKey(),
  apiEndpointId: uuid("api_endpoint_id")
    .notNull()
    .references(() => apiEndpoint.id, { onDelete: "cascade" }),
  // The org that publishes the integration: its owners review.
  publisherOrganizationId: uuid("publisher_organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  // Where it came from. Shown to the publisher as the account's username.
  fromOrganizationId: uuid("from_organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
  requestId: uuid("request_id").references(() => agentRequest.id, { onDelete: "set null" }),
  currentSummary: text("current_summary"),
  suggestedSummary: text("suggested_summary").notNull(),
  note: text("note"),
  status: text("status").notNull().default("pending"),
  reviewedBy: uuid("reviewed_by").references(() => user.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("summary_suggestion_publisher_status_idx").on(t.publisherOrganizationId, t.status),
  check("summary_suggestion_status_check", sql`${t.status} in ('pending','accepted','rejected')`),
  check("summary_suggestion_length_check", sql`char_length(${t.suggestedSummary}) between 10 and 120`),
]);

// One Zeqqat installed from zeqqat.com into someone's Dokploy (the account's
// Self-host page, lib/actions/selfhost.ts). Kept so the claim link survives
// a reload and can be found again in Settings until the owner account is
// made on the new install, which reports back with the claim token
// (app/api/selfhost/claimed). claim_hash is the token's SHA-256, for that
// lookup; claim_token is the token itself, encrypted, to show the link.
export const selfhostInstall = pgTable(
  "selfhost_install",
  {
    id: uuid("id").primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    instanceId: uuid("instance_id").references(() => instance.id, { onDelete: "set null" }),
    composeId: text("compose_id").notNull(),
    address: text("address").notNull(),
    claimHash: text("claim_hash").notNull(),
    claimToken: jsonb("claim_token").$type<{ ciphertext: string; iv: string; tag: string }>().notNull(),
    // The install got a Dokploy key of its own, so zeqqat.com's can go.
    ownKey: boolean("own_key").notNull().default(false),
    // "kept" or "deleted": what the owner chose for zeqqat.com's key.
    keyChoice: text("key_choice"),
    createdByUserId: uuid("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("selfhost_install_claim_hash_uq").on(t.claimHash), index("selfhost_install_org_idx").on(t.organizationId)],
);

// On a self-hosted install made from zeqqat.com: what the claim brought
// along to ask its owner about zeqqat.com's key (lib/cloud-handoff.ts).
// One row, written when the owner account is made. The first thing the
// owner sees after signing in is "The key zeqqat.com uses": keep it or
// delete it, sent to zeqqat.com with the claim token (encrypted here with
// this install's own key). `choice` is set once they've answered.
export const cloudHandoff = pgTable("cloud_handoff", {
  id: uuid("id").primaryKey(),
  ownerUserId: uuid("owner_user_id").references(() => user.id, { onDelete: "cascade" }),
  report: text("report").notNull(),
  cloudHost: text("cloud_host").notNull(),
  claimToken: jsonb("claim_token").$type<{ ciphertext: string; iv: string; tag: string }>().notNull(),
  cloudKeyHint: jsonb("cloud_key_hint").$type<{ start: string; end: string }>(),
  instanceAlias: text("instance_alias").notNull(),
  choice: text("choice"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// What tool list each agent last fetched, so Zeqqat can tell it when the
// list changes (lib/tools-changed.ts). One row per MCP URL + person + agent
// (OAuth client), or per MCP URL + IP on a public one. `fingerprint` is a
// hash of the list it fetched; `notified` the hash it was last told about,
// so each change is announced once.
export const toolsSeen = pgTable("tools_seen", {
  key: text("key").primaryKey(),
  fingerprint: text("fingerprint").notNull(),
  notified: text("notified"),
  // The list Zeqqat would give it now, as of its last call. When it differs
  // from `fingerprint` the agent is working from an old list, and the
  // dashboard says so (MCP URL page, Connected; and to the person).
  current: text("current"),
  // The Zeqqat version and tools behind `fingerprint` and `current`, so the
  // dashboard and the agent can be told what changed (tool name to a hash
  // per part: description, inputs, outputs, title and annotations).
  seenVersion: text("seen_version"),
  seenTools: jsonb("seen_tools").$type<Record<string, Record<string, string>>>(),
  currentVersion: text("current_version"),
  currentTools: jsonb("current_tools").$type<Record<string, Record<string, string>>>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// A computer running the Zeqqat CLI (github.com/zeqqat/cli), signed in to
// one workspace through the device sign-in (/oauth/device). The CLI starts
// the MCP servers configured on that computer and keeps an outbound
// long-poll open to Zeqqat, so no port is opened on the computer
// (lib/local-relay.ts). Only the token's sha256 is kept. A revoked device
// keeps its row so its instances and call history still name it.
export const cliDevice = pgTable("cli_device", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  // Who approved the sign-in. The CLI acts for them when it registers servers.
  userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
  // The computer's name, as the CLI reported it (its hostname by default).
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  tokenHint: text("token_hint").notNull(),
  cliVersion: text("cli_version"),
  platform: text("platform"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// One device sign-in in progress (RFC 8628 style). The CLI holds the device
// code (only its sha256 is kept here) and polls; the person types or opens
// the user code at /oauth/device, picks the workspace and approves. The
// token is minted when the CLI collects it, so it is never stored.
export const cliLogin = pgTable("cli_login", {
  id: uuid("id").primaryKey(),
  deviceCodeHash: text("device_code_hash").notNull().unique(),
  userCode: text("user_code").notNull().unique(),
  deviceName: text("device_name").notNull(),
  // 'pending' | 'approved' | 'denied' | 'claimed'
  status: text("status").notNull().default("pending"),
  userId: uuid("user_id").references(() => user.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id").references(() => workspace.id, { onDelete: "cascade" }),
  deviceId: uuid("device_id").references(() => cliDevice.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// An AI asking to connect for the person who pasted it a prompt
// (lib/agent-signup.ts, the auth.md standard's `service_auth`). The AI holds
// the claim token, the person's link holds the attempt token, and the code
// goes from the AI to the page through the person. Only hashes are kept.
export const agentRegistration = pgTable("agent_registration", {
  id: uuid("id").primaryKey(),
  claimTokenHash: text("claim_token_hash").notNull().unique(),
  attemptTokenHash: text("attempt_token_hash").notNull().unique(),
  // Hashed together with the row's id, so equal codes don't look equal.
  userCodeHash: text("user_code_hash").notNull(),
  // The email the AI gave (lowercase). Only that account can approve.
  email: text("email").notNull(),
  // What the AI calls itself: its own claim, always shown as one.
  clientName: text("client_name").notNull(),
  // 'pending' | 'approved' | 'denied' | 'claimed' (its token was collected)
  status: text("status").notNull().default("pending"),
  // Codes typed for the current code, right or wrong.
  attempts: integer("attempts").notNull().default(0),
  codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  lastPolledAt: timestamp("last_polled_at", { withTimezone: true }),
  // Set by the person's approval.
  userId: uuid("user_id").references(() => user.id, { onDelete: "cascade" }),
  connectionId: uuid("connection_id").references(() => connection.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("agent_registration_status_check", sql`${t.status} in ('pending','approved','denied','claimed')`),
  index("agent_registration_expires_idx").on(t.expiresAt),
]);

// A tool call on its way to a computer and back (lib/local-relay.ts). The
// executor inserts it after the policy check, the computer's CLI claims it
// on its next poll, runs it on the local MCP server and posts the result.
// Transient: the executor deletes the row once it has the answer or gives
// up; call_log is the record. Arguments are encrypted because secret
// handles are already filled in by then.
export const relayCall = pgTable("relay_call", {
  id: uuid("id").primaryKey(),
  deviceId: uuid("device_id")
    .notNull()
    .references(() => cliDevice.id, { onDelete: "cascade" }),
  server: text("server").notNull(),
  tool: text("tool").notNull(),
  arguments: jsonb("arguments").notNull().$type<{ ciphertext: string; iv: string; tag: string }>(),
  // 'pending' | 'claimed' | 'done'
  status: text("status").notNull().default("pending"),
  // What the tool answered, as the executor reads it (lib/mcp-proxy.ts
  // toolCallOutput): ok and the text. Not scrubbed yet; the executor scrubs.
  result: jsonb("result").$type<{ ok: boolean; text: string }>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [
  index("relay_call_device_status_idx").on(t.deviceId, t.status),
]);

// ---------- Loops (lib/loops) ----------
// A loop is a goal the user's AI agent works on again and again: a trigger,
// steps (workflows Zeqqat runs itself, AI steps the agent does, human
// checks that ask only when their rule fires), a KPI it tries to move, and
// lessons it keeps between runs. One run is a lap. The agent drives a lap
// through zeqqat_loop and Zeqqat records it, or Zeqqat drives it itself on a
// schedule (loop_schedule below). Owned by an account, like policies; public loops can
// be copied by anyone (the copy is theirs, and only gets "update
// available"). A loop names app types (integration slugs), never anyone's
// instances or keys, so a copy runs on the copier's own apps.
export const loop = pgTable("loop", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  // The workspace it belongs to: whose Loops page lists it. Null once that
  // workspace is deleted, or while the account has none. It still runs
  // through whichever of the account's MCP URLs the AI is on.
  workspaceId: uuid("workspace_id").references(() => workspace.id, { onDelete: "set null" }),
  slug: text("slug").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  kind: text("kind").notNull(), // 'growth' | 'goal' | 'guard'
  visibility: text("visibility").notNull().default("private"),
  // 'active' | 'paused' | 'done' (a goal loop that reached its target)
  status: text("status").notNull().default("active"),
  pausedReason: text("paused_reason"),
  // When a person last resumed it: bad laps before that no longer count
  // toward the safety pause.
  resumedAt: timestamp("resumed_at", { withTimezone: true }),
  // The current definition (lib/loops/definition.ts). Every save bumps
  // version and writes a loop_version row.
  definition: jsonb("definition").notNull(),
  // Integration slugs the loop needs, from the definition, for listing.
  apps: jsonb("apps").notNull().default(sql`'[]'::jsonb`).$type<string[]>(),
  version: integer("version").notNull().default(1),
  lapCount: integer("lap_count").notNull().default(0),
  lastLapAt: timestamp("last_lap_at", { withTimezone: true }),
  copyCount: integer("copy_count").notNull().default(0),
  // The create, edit and delete tools ("app.tool") the user said this loop's
  // workflows may run. One that isn't here stops the workflow and asks.
  okChanges: jsonb("ok_changes").notNull().default(sql`'[]'::jsonb`).$type<string[]>(),
  copiedFromLoopId: uuid("copied_from_loop_id").references((): AnyPgColumn => loop.id, { onDelete: "set null" }),
  copiedFromName: text("copied_from_name"), // @ns/slug at copy time
  copiedFromVersion: integer("copied_from_version"),
  createdByUserId: uuid("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("loop_org_slug_unique").on(t.organizationId, t.slug),
  check("loop_slug_check", sql`${t.slug} ~ '^[a-z0-9]+(_[a-z0-9]+)*$'`),
  check("loop_kind_check", sql`${t.kind} in ('growth','goal','guard')`),
  check("loop_visibility_check", sql`${t.visibility} in ('public','private')`),
  check("loop_status_check", sql`${t.status} in ('active','paused','done')`),
]);

// A version is a change to the loop itself (laps are runs). Made by a
// person, or by the AI after a lap, with what changed and why.
export const loopVersion = pgTable("loop_version", {
  id: uuid("id").primaryKey(),
  loopId: uuid("loop_id")
    .notNull()
    .references(() => loop.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  kind: text("kind").notNull(),
  definition: jsonb("definition").notNull(),
  whatChanged: text("what_changed").notNull(),
  why: text("why").notNull().default(""),
  madeByUserId: uuid("made_by_user_id").references(() => user.id, { onDelete: "set null" }),
  // Set when an AI agent made the change through zeqqat_loop: the model it
  // says it is, and the lap it changed the loop after.
  madeByModel: text("made_by_model"),
  afterLap: integer("after_lap"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("loop_version_loop_version_unique").on(t.loopId, t.version),
]);

// One trip round a loop. Opened by zeqqat_loop (action open), closed by
// action finish. steps holds what each step did (Zeqqat's workflow results,
// capped; the agent's notes).
export const loopLap = pgTable("loop_lap", {
  id: uuid("id").primaryKey(),
  loopId: uuid("loop_id")
    .notNull()
    .references(() => loop.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  version: integer("version").notNull(),
  // 'running' | 'done' | 'failed' | 'stopped' | 'abandoned'
  status: text("status").notNull().default("running"),
  // No foreign key, like call_log: Activity still shows a deleted
  // workspace's laps. Null once its 90 days are over.
  workspaceId: uuid("workspace_id"),
  connectionId: uuid("connection_id").references(() => connection.id, { onDelete: "set null" }),
  userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
  oauthClientId: uuid("oauth_client_id").references(() => oauthClient.id, { onDelete: "set null" }),
  // The agent app (its OAuth client's name or host) and the model the agent
  // said it is.
  agent: text("agent"),
  model: text("model"),
  steps: jsonb("steps").notNull().default(sql`'{}'::jsonb`).$type<Record<string, unknown>>(),
  kpiValue: text("kpi_value"), // numeric text, so no float rounding
  kpiSource: text("kpi_source"), // 'zeqqat' (read by a workflow) | 'agent'
  kpiNote: text("kpi_note"),
  summary: text("summary"),
  humanCheck: jsonb("human_check").$type<{ fired: boolean; question?: string; answer?: string }>(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [
  unique("loop_lap_loop_number_unique").on(t.loopId, t.number),
  check("loop_lap_status_check", sql`${t.status} in ('running','done','failed','stopped','abandoned')`),
  index("loop_lap_running_idx").on(t.userId, t.status),
]);

// What the AI learned, kept for the next lap: a title, and the full note.
export const loopLesson = pgTable("loop_lesson", {
  id: uuid("id").primaryKey(),
  loopId: uuid("loop_id")
    .notNull()
    .references(() => loop.id, { onDelete: "cascade" }),
  lapId: uuid("lap_id").references(() => loopLap.id, { onDelete: "set null" }),
  lapNumber: integer("lap_number"),
  title: text("title").notNull(),
  note: text("note").notNull(),
  model: text("model"),
  agent: text("agent"),
  // Set when a later lesson replaces it; retired lessons aren't sent to the agent.
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("loop_lesson_loop_idx").on(t.loopId, t.createdAt)]);

// Laps Zeqqat starts itself (lib/loops/auto). One schedule a loop: when, as
// whom, through which MCP URL, on which model, who pays, and the most a lap
// and a month may cost. Kept beside the loop, never in its definition, so a
// shared copy starts without one.
export const loopSchedule = pgTable("loop_schedule", {
  loopId: uuid("loop_id")
    .primaryKey()
    .references(() => loop.id, { onDelete: "cascade" }),
  // Whoever saved it: its laps have this person's access, looked up again
  // before every call.
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  connectionId: uuid("connection_id")
    .notNull()
    .references(() => connection.id, { onDelete: "cascade" }),
  active: boolean("active").notNull().default(true),
  every: jsonb("every").notNull(), // When, lib/loops/auto/when.ts
  timeZone: text("time_zone").notNull(),
  // none: the loop has no step for an AI. key: the OpenRouter account
  // connected as instance_id. credits: the account's Zeqqat balance.
  payWith: text("pay_with").notNull(),
  instanceId: uuid("instance_id").references(() => instance.id, { onDelete: "set null" }),
  model: text("model"),
  // The model as it was listed when this was saved: its name and its prices,
  // for when the list can't be read.
  modelInfo: jsonb("model_info"),
  // AI steps left to the person's own AI, by id: they need its browser, or
  // files on a computer.
  leave: jsonb("leave").notNull().default(sql`'[]'::jsonb`).$type<string[]>(),
  lapLimit: micros("lap_limit_micros").notNull(),
  monthLimit: micros("month_limit_micros").notNull(),
  // When to act next. due_at is the time a lap being started was due.
  nextAt: timestamp("next_at", { withTimezone: true }).notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }),
  // Why the last one didn't start, for a person. Cleared by one that does.
  problem: text("problem"),
  problemAt: timestamp("problem_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("loop_schedule_pay_check", sql`${t.payWith} in ('none','key','credits')`),
  index("loop_schedule_due_idx").on(t.nextAt).where(sql`${t.active}`),
]);

// How a lap that Zeqqat runs itself stands. Everything it needs to go on is
// here, the talk with the model too, so a restart carries on with it.
export const loopAutoLap = pgTable("loop_auto_lap", {
  lapId: uuid("lap_id")
    .primaryKey()
    .references(() => loopLap.id, { onDelete: "cascade" }),
  loopId: uuid("loop_id")
    .notNull()
    .references(() => loop.id, { onDelete: "cascade" }),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  // Times before this one that went by while Zeqqat was off.
  missed: integer("missed").notNull().default(0),
  // working | waiting (for the person, or for their own AI) | handed (their
  // own AI took it over) | over
  status: text("status").notNull().default("working"),
  step: integer("step").notNull().default(0),
  told: integer("told").notNull().default(-1), // the step the model was last told about
  messages: jsonb("messages").notNull().default(sql`'[]'::jsonb`),
  ask: jsonb("ask"),
  leave: jsonb("leave").notNull().default(sql`'[]'::jsonb`).$type<string[]>(), // as on the schedule
  // Calls that change something the person said yes to, by the model's id.
  approved: jsonb("approved").notNull().default(sql`'[]'::jsonb`).$type<string[]>(),
  // A change that was going out. Found after a restart, it is unclear.
  sending: text("sending"),
  payWith: text("pay_with").notNull(),
  instanceId: uuid("instance_id"),
  model: text("model"),
  modelInfo: jsonb("model_info"),
  limit: micros("limit_micros").notNull(),
  // What the person paid so far; pending is the most a model call under way
  // can cost; charged is the part already taken from the Zeqqat balance.
  spent: micros("spent_micros").notNull().default(0),
  pending: micros("pending_micros").notNull().default(0),
  charged: micros("charged_micros").notNull().default(0),
  workId: uuid("work_id"),
  turns: integer("turns").notNull().default(0),
  nudges: integer("nudges").notNull().default(0),
  lockId: uuid("lock_id"),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
  activeSince: timestamp("active_since", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [
  check("loop_auto_lap_status_check", sql`${t.status} in ('working','waiting','handed','over')`),
  index("loop_auto_lap_loop_idx").on(t.loopId, t.createdAt),
  index("loop_auto_lap_due_idx").on(t.nextCheckAt).where(sql`${t.status} = 'working'`),
]);

// ---------- Workflow runs (lib/workflows) ----------
// One run of a workflow step in a lap. Zeqqat runs it from start to finish
// with no AI in between, so everything it needs to go on is in the row: a
// restart or a deploy in the middle picks it up where it was. steps, picks
// and scope are copies taken when it started, so a change to the loop never
// changes a run that is under way. The caller columns say whose access it
// uses; that access is checked again before every call.
export const workflowRun = pgTable("workflow_run", {
  id: uuid("id").primaryKey(),
  loopId: uuid("loop_id")
    .notNull()
    .references(() => loop.id, { onDelete: "cascade" }),
  lapId: uuid("lap_id")
    .notNull()
    .references(() => loopLap.id, { onDelete: "cascade" }),
  stepId: text("step_id").notNull(), // the loop step
  steps: jsonb("steps").notNull(),
  onFailure: text("on_failure").notNull(),
  picks: jsonb("picks").notNull().$type<Record<string, string>>(),
  scope: jsonb("scope").notNull(),
  // running, undoing: Zeqqat is on it. needs_ok: the user has to say yes
  // first. unsure: a call that changes something may have gone through, so
  // nothing is sent again until someone says which. done, failed, stopped:
  // over.
  status: text("status").notNull().default("running"),
  next: integer("next").notNull().default(0),
  // Steps with requires_approval the user said yes to in this run.
  approved: jsonb("approved").notNull().default(sql`'[]'::jsonb`).$type<number[]>(),
  question: text("question"),
  error: text("error"),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" }),
  connectionId: uuid("connection_id")
    .notNull()
    .references(() => connection.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  oauthClientId: uuid("oauth_client_id").references(() => oauthClient.id, { onDelete: "set null" }),
  // Not a foreign key: a grant that is gone has to stop the run, not turn
  // into "no grant to check".
  grantId: uuid("grant_id"),
  reason: text("reason"),
  requestId: uuid("request_id").references(() => agentRequest.id, { onDelete: "set null" }),
  // Whoever is working on the run holds it until lockedUntil and keeps
  // pushing that ahead. One left behind by a stopped server runs out, and
  // the next server takes the run over.
  lockId: uuid("lock_id"),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [
  check("workflow_run_status_check", sql`${t.status} in ('running','undoing','needs_ok','unsure','done','failed','stopped')`),
  check("workflow_run_on_failure_check", sql`${t.onFailure} in ('cascade','silent')`),
  // One open run per loop step and lap, so two calls can't run it twice.
  uniqueIndex("workflow_run_open_unique").on(t.lapId, t.stepId).where(sql`${t.status} in ('running','undoing','needs_ok','unsure')`),
  index("workflow_run_due_idx").on(t.nextCheckAt).where(sql`${t.status} in ('running','undoing')`),
  index("workflow_run_lap_idx").on(t.lapId, t.startedAt),
]);

// What each step of a run did. Written as "sending" before the call goes
// out, so after a crash it is known which call may have gone through.
export const workflowStepRun = pgTable("workflow_step_run", {
  id: uuid("id").primaryKey(),
  runId: uuid("run_id")
    .notNull()
    .references(() => workflowRun.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  stepId: text("step_id").notNull(),
  // sending | waiting (polling) | ok | skipped | failed | unsure |
  // let_go (failed, and the step says carry on) | undoing | undone | undo_failed
  status: text("status").notNull(),
  kind: text("kind"),
  tool: text("tool"),
  instanceAlias: text("instance_alias"),
  tries: integer("tries").notNull().default(0),
  output: jsonb("output").$type<Record<string, unknown>>(),
  // The start of the answer, for the agent, when the step names no outputs.
  preview: text("preview"),
  note: text("note"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [
  unique("workflow_step_run_position_unique").on(t.runId, t.position),
  check("workflow_step_run_status_check", sql`${t.status} in ('sending','waiting','ok','skipped','failed','unsure','let_go','undoing','undone','undo_failed')`),
]);
