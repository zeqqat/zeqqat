// A throwaway zeqqat.com: the cloud edition with sign-in by emailed code,
// open to new accounts, for tests that need a brand-new person. Its own
// Postgres and an inbox that keeps the last code sent to each address
// (GET http://localhost:<INBOX_PORT>/<email>). Runs the production build,
// so `pnpm build` first. Nothing here reaches a real address.
//   pnpm exec tsx tests/e2e/cloud-server.ts

import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer as createHttp } from "node:http";
import { createServer as createTcp } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { CLOUD_BASE_URL, CLOUD_PORT, INBOX_PORT } from "./constants";

export const CLOUD_DB_PORT = 54351;
const SMTP_PORT = INBOX_PORT + 1;
const root = join(__dirname, "../..");

// Just enough SMTP for nodemailer: takes any mail, keeps its 6-digit code.
function startInbox(codes: Map<string, string>) {
  const smtp = createTcp((sock) => {
    let data = false;
    let to = "";
    let buf = "";
    sock.on("error", () => {});
    sock.write("220 test\r\n");
    sock.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      for (;;) {
        if (data) {
          const end = buf.indexOf("\r\n.\r\n");
          if (end < 0) return;
          const code = /^Subject:.*?\b(\d{6})\b/im.exec(buf.slice(0, end))?.[1];
          if (code) codes.set(to, code);
          buf = buf.slice(end + 5);
          data = false;
          sock.write("250 ok\r\n");
          continue;
        }
        const nl = buf.indexOf("\r\n");
        if (nl < 0) return;
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 2);
        const rcpt = /^RCPT TO:<([^>]+)>/i.exec(line);
        if (rcpt) to = rcpt[1].toLowerCase();
        if (/^DATA/i.test(line)) {
          data = true;
          sock.write("354 go\r\n");
        } else if (/^QUIT/i.test(line)) {
          sock.end("221 bye\r\n");
        } else sock.write("250 ok\r\n");
      }
    });
  }).listen(SMTP_PORT, "127.0.0.1");
  const http = createHttp((req, res) => {
    res.end(codes.get(decodeURIComponent((req.url ?? "/").slice(1))) ?? "");
  }).listen(INBOX_PORT, "127.0.0.1");
  return () => {
    smtp.close();
    http.close();
  };
}

// `extra` changes the app's environment, e.g. for a self-hosted install.
export async function startCloud(opts: { port?: number; dbPort?: number; inbox?: boolean; extra?: Record<string, string>; onLog?: (s: string) => void } = {}) {
  const port = opts.port ?? CLOUD_PORT;
  const dbPort = opts.dbPort ?? CLOUD_DB_PORT;
  const standalone = join(root, ".next/standalone");
  if (!existsSync(join(standalone, "server.js"))) throw new Error("Run pnpm build first.");
  if (!existsSync(join(standalone, ".next/static"))) cpSync(join(root, ".next/static"), join(standalone, ".next/static"), { recursive: true });
  if (!existsSync(join(standalone, "public"))) cpSync(join(root, "public"), join(standalone, "public"), { recursive: true });

  // Postgres refuses to run as root, and its own user must reach the folder.
  const dataDir = mkdtempSync(join(tmpdir(), "zeqqat-cloud-pg-"));
  chmodSync(dataDir, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(dataDir, "data"), port: dbPort, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("zeqqat");
  const closeInbox = opts.inbox === false ? () => {} : startInbox(new Map());
  const env = {
    DATABASE_URL: `postgresql://postgres:postgres@localhost:${dbPort}/zeqqat`,
    ZEQQAT_PUBLIC_URL: `http://localhost:${port}`,
    ZEQQAT_EDITION: "cloud",
    BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
    ZEQQAT_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    ENABLED_AUTH_PROVIDERS: "email",
    MAIL_FROM: "Zeqqat <test@example.com>",
    SMTP_URL: `smtp://127.0.0.1:${SMTP_PORT}`,
    ZEQQAT_TELEMETRY: "0",
    ZEQQAT_UPDATE_CHECK: "0",
    ...opts.extra,
  };
  const app: ChildProcess = spawn("node", [join(standalone, "server.js")], {
    env: { ...process.env, NODE_ENV: "production", ...env, PORT: String(port), HOSTNAME: "localhost" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const out of [app.stdout, app.stderr]) out?.on("data", (b: Buffer) => (opts.onLog ?? ((s) => process.stdout.write(s)))(b.toString()));
  const stop = async () => {
    app.kill("SIGTERM");
    closeInbox();
    await pg.stop().catch(() => {});
    rmSync(dataDir, { recursive: true, force: true });
  };
  for (let i = 0; i < 240; i++) {
    if (await fetch(`http://localhost:${port}/api/health`).then((r) => r.ok, () => false)) return { env, stop };
    await new Promise((r) => setTimeout(r, 250));
  }
  await stop();
  throw new Error("The app didn't start.");
}

if (process.argv[1]?.endsWith("cloud-server.ts")) {
  startCloud().then(
    ({ stop }) => {
      console.log(`ready on ${CLOUD_BASE_URL}`);
      const end = () => void stop().finally(() => process.exit(0));
      process.on("SIGINT", end);
      process.on("SIGTERM", end);
    },
    (err) => {
      console.error(err);
      process.exit(1);
    },
  );
}
