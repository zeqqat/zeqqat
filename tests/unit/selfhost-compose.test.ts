import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SELFHOST_COMPOSE } from "../../lib/selfhost-compose";

// The Dokploy template and the one-button install must run the same file,
// or template installs drift from what the button installs.
describe("self-host compose", () => {
  it("matches the Dokploy template's docker-compose.yml", () => {
    const file = readFileSync(join(__dirname, "../../deploy/dokploy/docker-compose.yml"), "utf8");
    expect(file).toBe(SELFHOST_COMPOSE);
  });

  it("follows latest and defaults to password sign-in", () => {
    expect(SELFHOST_COMPOSE).toContain("ghcr.io/zeqqat/zeqqat:${ZEQQAT_VERSION:-latest}");
    expect(SELFHOST_COMPOSE).toContain("pull_policy: always");
    expect(SELFHOST_COMPOSE).toContain("${ENABLED_AUTH_PROVIDERS:-password}");
  });

  // Dokploy writes a compose's environment to a .env file that only fills
  // in ${...} in the compose file: a variable the file doesn't name never
  // reaches the app. The seed missed this once, so the claim never showed.
  it("passes every variable the one-button install sets into the app", () => {
    for (const v of ["ZEQQAT_PUBLIC_URL", "POSTGRES_PASSWORD", "BETTER_AUTH_SECRET", "ZEQQAT_ENCRYPTION_KEY", "ZEQQAT_SEED", "ZEQQAT_SETUP_TOKEN"]) {
      expect(SELFHOST_COMPOSE).toContain(`\${${v}`);
    }
    expect(SELFHOST_COMPOSE).toMatch(/^\s+ZEQQAT_SEED: \$\{ZEQQAT_SEED:-\}$/m);
  });

  it("template meta says latest, not a number that goes stale", () => {
    const meta = JSON.parse(readFileSync(join(__dirname, "../../deploy/dokploy/meta.json"), "utf8"));
    expect(meta.version).toBe("latest");
  });
});

describe("first Dokploy template", () => {
  it("is recognised by its pinned 0.1.0 image, and the current file is not", async () => {
    const { isFirstTemplate } = await import("../../lib/self-update");
    const { SELFHOST_COMPOSE } = await import("../../lib/selfhost-compose");
    expect(isFirstTemplate("services:\n  zeqqat:\n    image: ghcr.io/zeqqat/zeqqat:0.1.0\n")).toBe(true);
    expect(isFirstTemplate(SELFHOST_COMPOSE)).toBe(false);
    expect(isFirstTemplate(undefined)).toBe(false);
  });
});

// Coolify treats the text after ":?" as a default value, so a file with
// "${BETTER_AUTH_SECRET:?set BETTER_AUTH_SECRET}" would deploy with that
// sentence as the secret. The Coolify file uses Coolify's generated values.
describe("Coolify compose", () => {
  const file = readFileSync(join(__dirname, "../../deploy/coolify/docker-compose.yml"), "utf8");

  it("is the file the guide shows", () => {
    const guide = readFileSync(join(__dirname, "../../content/docs/self-host-coolify.md"), "utf8");
    expect(guide).toContain("```yaml\n" + file.trimEnd() + "\n```");
  });

  it("leaves nothing for the reader to type", () => {
    expect(file).not.toContain(":?");
    for (const v of ["ZEQQAT_PUBLIC_URL=${SERVICE_URL_ZEQQAT}", "BETTER_AUTH_SECRET=${SERVICE_", "- SERVICE_URL_ZEQQAT_3000"]) {
      expect(file).toContain(v);
    }
  });

  // lib/crypto.ts needs base64 of exactly 32 bytes. Coolify's plain
  // SERVICE_BASE64_ is random text, not base64.
  it("asks Coolify for a real 32 byte encryption key", () => {
    expect(file).toContain("ZEQQAT_ENCRYPTION_KEY=${SERVICE_REALBASE64_32_ENCRYPTION}");
  });

  it("has Coolify make the setup token for the first account", () => {
    expect(file).toContain("ZEQQAT_SETUP_TOKEN=${SERVICE_PASSWORD_SETUP}");
  });
});
