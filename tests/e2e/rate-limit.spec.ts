import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { E2E_BASE_URL, E2E_POSTGRES } from "./constants";

// One call in a hundred clears old windows for every limit (lib/rate-limit.ts).
// Run by a one-minute limit, that must leave the hourly ones alone.
test("clearing old windows never resets an hourly limit early", async ({ request }) => {
  const db = new Client({ connectionString: E2E_POSTGRES });
  await db.connect();
  try {
    const put = (key: string, start: string, count: number) =>
      db.query(`insert into rate_limit_bucket (key, window_start, count) values ($1, ${start}, $2)`, [key, count]);
    const there = async (key: string) => (await db.query("select 1 from rate_limit_bucket where key = $1", [key])).rowCount === 1;
    await put("register:10.79.0.1", "date_trunc('hour', now())", 10);
    // The next hour too, should the test run across it.
    await put("register:10.79.0.1", "date_trunc('hour', now()) + interval '1 hour'", 10);
    await put("e2e-hour", "now() - interval '59 minutes'", 1);
    await put("e2e-old", "now() - interval '5 hours'", 1);

    // Minute-limited calls until one of them has cleared the old window.
    for (let i = 0; i < 100 && (await there("e2e-old")); i++) {
      await Promise.all(
        Array.from({ length: 30 }, (_, j) => request.post(`${E2E_BASE_URL}/oauth/revoke`, { headers: { "x-forwarded-for": `10.79.${i + 1}.${j}` }, form: { token: "none" } })),
      );
    }
    expect(await there("e2e-old")).toBe(false);
    expect(await there("e2e-hour")).toBe(true);

    const register = await request.post(`${E2E_BASE_URL}/oauth/register`, {
      headers: { "x-forwarded-for": "10.79.0.1" },
      data: { client_name: "My App", redirect_uris: ["http://127.0.0.1:4000/callback"] },
    });
    expect(register.status()).toBe(429);
  } finally {
    await db.query("delete from rate_limit_bucket where key in ('e2e-hour', 'e2e-old')");
    await db.end();
  }
});
