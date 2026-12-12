import { headers } from "next/headers";
import { connection } from "next/server";
import { gaConfigScript, gaMeasurementId, isPublicPage } from "../lib/google-analytics";
import { signupToReport } from "../lib/signup-report";
import { PATH_HEADER } from "../lib/workspace";
import { GoogleAnalyticsGuard } from "./GoogleAnalyticsGuard";
import { SignupBeacon } from "./SignupBeacon";

/**
 * The analytics tags: Umami, Google Analytics, both or neither.
 */
export async function Analytics({ nonce }: { nonce?: string }) {
  await connection();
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
 */
async function UmamiTag({ nonce }: { nonce?: string }) {
  const src = process.env.UMAMI_SCRIPT_URL?.trim();
  const websiteId = process.env.UMAMI_WEBSITE_ID?.trim();
  if (!src || !websiteId) return null;

  // A plain deferred tag, matching Umami's own install snippet. The nonce lets
  // it past the Content-Security-Policy set in proxy.ts.
  const report = await signupToReport();
  return (
    <>
      <script defer src={src} data-website-id={websiteId} nonce={nonce} />
      <SignupBeacon report={report} />
    </>
  );
}
