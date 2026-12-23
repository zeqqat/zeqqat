import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { McpOAuthError, refreshCredential, SignInEnded, type OAuthCredential } from "../../lib/mcp-oauth";
import { isOtherAccount } from "../../lib/oauth-account";

let server: Server;
let answer: { status: number; body: unknown } = { status: 200, body: {} };
let c: OAuthCredential;

beforeAll(async () => {
  server = createServer((_req, res) => {
    res.writeHead(answer.status, { "content-type": "application/json" });
    res.end(JSON.stringify(answer.body));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const tokenEndpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/token`;
  c = { accessToken: "at", refreshToken: "rt", expiresAt: 1, tokenEndpoint, clientId: "c", clientSecret: null, resource: "", provider: "github", account: ["42"] };
});
afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

describe("renewing a sign-in", () => {
  it("knows a sign-in that ended from an app that is only down", async () => {
    // Google, and most others.
    answer = { status: 400, body: { error: "invalid_grant", error_description: "Token has been expired or revoked." } };
    await expect(refreshCredential(c)).rejects.toBeInstanceOf(SignInEnded);
    // GitHub says so with a 200.
    answer = { status: 200, body: { error: "bad_refresh_token" } };
    await expect(refreshCredential(c)).rejects.toBeInstanceOf(SignInEnded);
    await expect(refreshCredential({ ...c, refreshToken: null })).rejects.toBeInstanceOf(SignInEnded);
    for (const status of [429, 500, 503]) {
      answer = { status, body: { error: "server_error" } };
      const err = await refreshCredential(c).catch((e) => e);
      expect(err).toBeInstanceOf(McpOAuthError);
      expect(err).not.toBeInstanceOf(SignInEnded);
    }
  });

  it("keeps which account signed in", async () => {
    answer = { status: 200, body: { access_token: "at-2", refresh_token: "rt-2", expires_in: 3600 } };
    expect(await refreshCredential(c)).toMatchObject({ accessToken: "at-2", refreshToken: "rt-2", provider: "github", account: ["42"] });
  });
});

describe("telling accounts apart", () => {
  it("only when nothing reached before is reached now", () => {
    expect(isOtherAccount(["accounts/1", "accounts/2"], ["accounts/2", "accounts/3"])).toBe(false);
    expect(isOtherAccount(["accounts/1"], ["accounts/9"])).toBe(true);
    expect(isOtherAccount(["accounts/1"], [])).toBe(true);
  });
  it("never when Zeqqat can't tell", () => {
    expect(isOtherAccount(undefined, ["accounts/1"])).toBe(false);
    expect(isOtherAccount([], ["accounts/1"])).toBe(false);
    expect(isOtherAccount(["accounts/1"], undefined)).toBe(false);
  });
});
