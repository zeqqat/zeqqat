import { describe, expect, it } from "vitest";
import { DEFAULT_TELEMETRY_URL, derivedInstallId, pingSchema, telemetryEnabled, telemetryUrl } from "../../lib/telemetry";
import { callRange, publicAppName } from "../../lib/telemetry-usage";

const prodSelfHosted = { NODE_ENV: "production", DATABASE_URL: "postgres://x" };

describe("telemetryEnabled", () => {
  it("is on for a production self-hosted install by default", () => {
    expect(telemetryEnabled(prodSelfHosted)).toBe(true);
  });

  it.each(["0", "false", "off", "no", "FALSE", " 0 "])("is off with ZEQQAT_TELEMETRY=%j", (v) => {
    expect(telemetryEnabled({ ...prodSelfHosted, ZEQQAT_TELEMETRY: v })).toBe(false);
  });

  it("respects DO_NOT_TRACK=1", () => {
    expect(telemetryEnabled({ ...prodSelfHosted, DO_NOT_TRACK: "1" })).toBe(false);
  });

  it("can send with only a secret, so an install whose database is broken is still counted", () => {
    expect(telemetryEnabled({ NODE_ENV: "production", BETTER_AUTH_SECRET: "s" })).toBe(true);
  });

  it("never sends from the hosted edition, dev servers or without a secret or database", () => {
    expect(telemetryEnabled({ ...prodSelfHosted, ZEQQAT_EDITION: "cloud" })).toBe(false);
    expect(telemetryEnabled({ ...prodSelfHosted, NODE_ENV: "development" })).toBe(false);
    expect(telemetryEnabled({ NODE_ENV: "production" })).toBe(false);
  });
});

describe("telemetryUrl", () => {
  it("defaults to zeqqat.com and can be overridden", () => {
    expect(telemetryUrl({})).toBe(DEFAULT_TELEMETRY_URL);
    expect(telemetryUrl({ ZEQQAT_TELEMETRY_URL: "https://example.test/ping" })).toBe("https://example.test/ping");
  });
});

describe("pingSchema", () => {
  const ok = { installId: "01a1a70f-9c22-7929-8dc9-fc87cd691514", version: "0.2.1" };

  it("accepts exactly an install id and a version", () => {
    expect(pingSchema.safeParse(ok).success).toBe(true);
  });

  it("rejects extra fields, so nothing else can ride along", () => {
    expect(pingSchema.safeParse({ ...ok, email: "a@b.c" }).success).toBe(false);
  });

  it("rejects malformed ids and versions", () => {
    expect(pingSchema.safeParse({ ...ok, installId: "not-a-uuid" }).success).toBe(false);
    expect(pingSchema.safeParse({ ...ok, version: "<script>" }).success).toBe(false);
    expect(pingSchema.safeParse({ ...ok, version: "x".repeat(33) }).success).toBe(false);
  });
});

describe("derivedInstallId", () => {
  it("is a stable UUID from the secret that the schema accepts", () => {
    const a = derivedInstallId({ BETTER_AUTH_SECRET: "secret-one" });
    expect(a).toBe(derivedInstallId({ BETTER_AUTH_SECRET: "secret-one" }));
    expect(a).not.toBe(derivedInstallId({ BETTER_AUTH_SECRET: "secret-two" }));
    expect(pingSchema.safeParse({ installId: a, version: "0.9.12" }).success).toBe(true);
  });

  it("never contains the secret and is null with nothing to derive from", () => {
    expect(derivedInstallId({ BETTER_AUTH_SECRET: "abcdef0123" })).not.toContain("abcdef0123");
    expect(derivedInstallId({})).toBeNull();
  });
});

describe("ping stages", () => {
  const ok = { installId: "01a1a70f-9c22-7929-8dc9-fc87cd691514", version: "0.9.12" };

  it("accepts starting, ready, and failed with the step that failed", () => {
    expect(pingSchema.safeParse({ ...ok, stage: "starting" }).success).toBe(true);
    expect(pingSchema.safeParse({ ...ok, stage: "ready" }).success).toBe(true);
    expect(pingSchema.safeParse({ ...ok, stage: "failed", failedStep: "migrations" }).success).toBe(true);
  });

  it("rejects a failed ping without a step, a step without failed, and unknown values", () => {
    expect(pingSchema.safeParse({ ...ok, stage: "failed" }).success).toBe(false);
    expect(pingSchema.safeParse({ ...ok, stage: "ready", failedStep: "database" }).success).toBe(false);
    expect(pingSchema.safeParse({ ...ok, stage: "crashed" }).success).toBe(false);
    expect(pingSchema.safeParse({ ...ok, stage: "failed", failedStep: "stack trace here" }).success).toBe(false);
  });
});

describe("usage in a ping", () => {
  const ok = { installId: "01a1a70f-9c22-7929-8dc9-fc87cd691514", version: "0.12.0" };
  const usage = { apps: ["dokploy", "other"], agent: true, calls7d: "1-10" };

  it("accepts kinds of apps, an agent yes or no, and a range of calls", () => {
    expect(pingSchema.safeParse({ ...ok, stage: "ready", usage }).success).toBe(true);
    expect(pingSchema.safeParse({ ...ok, stage: "usage", usage, test: true }).success).toBe(true);
  });

  it("rejects exact counts, addresses and anything extra", () => {
    expect(pingSchema.safeParse({ ...ok, usage: { ...usage, calls7d: "37" } }).success).toBe(false);
    expect(pingSchema.safeParse({ ...ok, usage: { ...usage, apps: ["https://dokploy.example.com"] } }).success).toBe(false);
    expect(pingSchema.safeParse({ ...ok, usage: { ...usage, email: "a@b.c" } }).success).toBe(false);
    expect(pingSchema.safeParse({ ...ok, stage: "usage" }).success).toBe(false);
  });

  it("never names an app someone added themselves", () => {
    expect(publicAppName({ slug: "dokploy", official: true, mcpPath: null })).toBe("dokploy");
    expect(publicAppName({ slug: "openseo", official: false, mcpPath: "/mcp" })).toBe("openseo");
    expect(publicAppName({ slug: "acme_internal", official: false, mcpPath: "/mcp" })).toBe("other");
  });

  it("rounds calls to a range", () => {
    expect([0, 1, 10, 11, 100, 101].map(callRange)).toEqual(["0", "1-10", "1-10", "11-100", "11-100", "100+"]);
  });
});
