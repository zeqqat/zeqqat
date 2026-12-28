import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  authorizeUrl,
  decodeOAuthCredential,
  discoverSignIn,
  encodeOAuthCredential,
  exchangeCode,
  isOAuthSecret,
  newPkce,
  openPending,
  refreshCredential,
  registerClient,
  sealPending,
  type PendingSignIn,
} from "../../lib/mcp-oauth";

process.env.ZEQQAT_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");

// A stand-in for an OpenSEO install: its MCP server at /mcp answers 401 with
// resource metadata, and its sign-in lives under /api/auth/oauth2, as the
// real one does.
let server: Server;
let base = "";
const seen: { register?: Record<string, unknown>; token: URLSearchParams[] } = { token: [] };
let challenge = "";

function body(req: IncomingMessage): Promise<string> {
  return new Promise((ok) => {
    let s = "";
    req.on("data", (c) => (s += c));
    req.on("end", () => ok(s));
  });
}

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const json = (status: number, v: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(v));
    };
    const path = new URL(req.url ?? "/", base).pathname;
    if (path === "/mcp") {
      res.writeHead(401, { "www-authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"` });
      return res.end();
    }
    if (path === "/.well-known/oauth-protected-resource/mcp") {
      return json(200, { resource: `${base}/mcp`, authorization_servers: [base], scopes_supported: ["mcp"] });
    }
    if (path === "/.well-known/oauth-authorization-server") {
      return json(200, {
        issuer: base,
        authorization_endpoint: `${base}/api/auth/oauth2/authorize`,
        token_endpoint: `${base}/api/auth/oauth2/token`,
        registration_endpoint: `${base}/api/auth/oauth2/register`,
        scopes_supported: ["offline_access", "mcp"],
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (path === "/api/auth/oauth2/register") {
      seen.register = JSON.parse(await body(req));
      return json(201, { client_id: "client-1" });
    }
    if (path === "/api/auth/oauth2/token") {
      const p = new URLSearchParams(await body(req));
      seen.token.push(p);
      if (p.get("grant_type") === "authorization_code") {
        const ok = createHash("sha256").update(p.get("code_verifier") ?? "").digest("base64url") === challenge;
        if (!ok || p.get("code") !== "the-code") return json(400, { error: "invalid_grant" });
        return json(200, { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, token_type: "Bearer" });
      }
      if (p.get("grant_type") === "refresh_token" && p.get("refresh_token") === "rt-1") {
        return json(200, { access_token: "at-2", expires_in: 3600, token_type: "Bearer" });
      }
      return json(400, { error: "invalid_grant" });
    }
    json(404, {});
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

describe("signing in to an MCP server", () => {
  it("finds the sign-in from the MCP link, registers, and trades the code", async () => {
    const s = await discoverSignIn(`${base}/mcp`);
    expect(s.resource).toBe(`${base}/mcp`);
    expect(s.tokenEndpoint).toBe(`${base}/api/auth/oauth2/token`);
    expect(s.scopes).toEqual(["mcp", "offline_access"]);

    const client = await registerClient(s, "https://zeqqat.example/api/mcp-oauth/callback");
    expect(client).toEqual({ clientId: "client-1", clientSecret: null });
    expect(seen.register).toMatchObject({ logo_uri: "https://zeqqat.com/zeqqat-square-512.png", token_endpoint_auth_method: "none", redirect_uris: ["https://zeqqat.example/api/mcp-oauth/callback"] });

    const pkce = newPkce();
    challenge = pkce.challenge;
    const u = new URL(authorizeUrl(s, { clientId: "client-1", redirectUri: "https://zeqqat.example/cb", challenge: pkce.challenge, state: "st" }));
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("resource")).toBe(`${base}/mcp`);
    expect(u.searchParams.get("scope")).toBe("mcp offline_access");

    const c = await exchangeCode({
      tokenEndpoint: s.tokenEndpoint,
      code: "the-code",
      redirectUri: "https://zeqqat.example/cb",
      verifier: pkce.verifier,
      clientId: "client-1",
      clientSecret: null,
      resource: s.resource,
    });
    expect(c.accessToken).toBe("at-1");
    expect(c.refreshToken).toBe("rt-1");
    expect(c.expiresAt).toBeGreaterThan(Date.now());

    // A wrong verifier is refused.
    await expect(
      exchangeCode({ tokenEndpoint: s.tokenEndpoint, code: "the-code", redirectUri: "x", verifier: "wrong", clientId: "client-1", clientSecret: null, resource: s.resource }),
    ).rejects.toThrow(/didn't finish/);

    // Refreshing keeps the refresh token when the server doesn't send a new one.
    const r = await refreshCredential(c);
    expect(r.accessToken).toBe("at-2");
    expect(r.refreshToken).toBe("rt-1");
  });

  it("stores tokens apart from API keys", () => {
    const c = { accessToken: "a", refreshToken: "r", expiresAt: 1, tokenEndpoint: "t", clientId: "c", clientSecret: null, resource: "x" };
    const s = encodeOAuthCredential(c);
    expect(isOAuthSecret(s)).toBe(true);
    expect(decodeOAuthCredential(s)).toEqual(c);
    expect(isOAuthSecret("oseo_abc")).toBe(false);
    expect(decodeOAuthCredential("oseo_abc")).toBeNull();
  });

  it("keeps the sign-in in progress sealed and short-lived", () => {
    const p: PendingSignIn = {
      state: "s",
      verifier: "v",
      userId: "u",
      organizationId: "o",
      workspaceId: null,
      alias: "production",
      mcpUrl: "https://seo.example.com/mcp",
      name: "",
      integrationId: "",
      preset: "openseo",
      appSlug: "openseo",
      clientId: "c",
      clientSecret: null,
      tokenEndpoint: "t",
      resource: "r",
      redirectUri: "cb",
      at: Date.now(),
    };
    const sealed = sealPending(p);
    expect(sealed).not.toContain("verifier");
    expect(openPending(sealed)).toEqual(p);
    expect(openPending(sealPending({ ...p, at: Date.now() - 16 * 60_000 }))).toBeNull();
    expect(openPending("garbage")).toBeNull();
    expect(openPending(undefined)).toBeNull();
  });
});
