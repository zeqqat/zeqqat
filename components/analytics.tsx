import { headers } from "next/headers";
import { connection } from "next/server";
import { gaConfigScript, gaMeasurementId, isPublicPage } from "../lib/google-analytics";
import { umamiViewer } from "../lib/signup-report";
import { umamiDistinctId } from "../lib/umami";
import { isRecordedPage } from "../lib/umami-pages";
import { PATH_HEADER } from "../lib/workspace";
import { GoogleAnalyticsGuard } from "./GoogleAnalyticsGuard";
import { SignupBeacon } from "./SignupBeacon";

/**
 * The analytics tags: Umami, Google Analytics, both or neither.
 */
export async function Analytics({ nonce }: { nonce?: string }) {
  await connection();
  // A page loaded inside a frame is Umami's heatmap view showing it (see
  // lib/umami-pages.ts), not a visit, so it reports nothing.
  if ((await headers()).get("sec-fetch-dest") === "iframe") return null;
  return (
    <>
      <UmamiTag nonce={nonce} />
      <GoogleAnalyticsTag nonce={nonce} />
    </>
  );
}

/**
 * Google Analytics 4, on public pages only (lib/google-analytics.ts).
 *
 * GA_MEASUREMENT_ID is read at runtime like the Umami values. Unset means no
 * tag, so a self-hosted install never reports to zeqqat.com's Google
 * account. Search Console and GA4 together are what the SEO work reads.
 */
async function GoogleAnalyticsTag({ nonce }: { nonce?: string }) {
  const id = gaMeasurementId();
  if (!id) return null;
  const path = (await headers()).get(PATH_HEADER);
  if (!isPublicPage(path)) return null;
  return (
    <>
      <script async src={`https://www.googletagmanager.com/gtag/js?id=${id}`} nonce={nonce} />
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: gaConfigScript(id) }} />
      <GoogleAnalyticsGuard id={id} />
    </>
  );
}

/**
 * The Umami tracker tag, or nothing at all.
 *
 * zeqqat.com runs its own Umami, so no visitor data leaves infrastructure
 * the project already runs. No cookies and no cross-site identifier, which is
 * why there is no consent banner.
 *
 * Both values are read at runtime and neither is a secret (both are visible
 * in the page source of any Umami site). `connection()` keeps them from being
 * baked into a build that never had them. Unset means no tag, so a local or
 * self-hosted install reports nothing.
 *
 * With the tag comes SignupBeacon: it sends one "signup" event, carrying
 * where the person first came from and the page they landed on, the first
 * time a new account loads any page. That is how Umami counts sign-ups by
 * source.
 *
 * A signed-in person's pages carry data-distinct-id, a hash of their account
 * id (lib/umami.ts), so Umami can tie their visits to the first_tool_call
 * event the server sends for them. Public pages also load Umami's recorder,
 * which feeds its heatmaps and session replays (lib/umami-pages.ts).
 */
async function UmamiTag({ nonce }: { nonce?: string }) {
  const src = process.env.UMAMI_SCRIPT_URL?.trim();
  const websiteId = process.env.UMAMI_WEBSITE_ID?.trim();
  if (!src || !websiteId) return null;

  // A plain deferred tag, matching Umami's own install snippet. The nonce lets
  // it past the Content-Security-Policy set in proxy.ts.
  const { report, userId } = await umamiViewer();
  const path = (await headers()).get(PATH_HEADER);
  let recorder: string | null = null;
  if (isRecordedPage(path)) {
    try {
      recorder = `${new URL(src).origin}/recorder.js`;
    } catch {}
  }
  return (
    <>
      <script defer src={src} data-website-id={websiteId} data-distinct-id={userId ? umamiDistinctId(userId) : undefined} nonce={nonce} />
      {recorder && <script defer src={recorder} data-website-id={websiteId} nonce={nonce} />}
      <SignupBeacon report={report} />
    </>
  );
}
