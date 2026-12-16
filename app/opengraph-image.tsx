import { ogImage, OG_SIZE } from "../lib/og-image";

export const alt = "Zeqqat: one connection from your AI to your apps";
export const size = OG_SIZE;
export const contentType = "image/png";

// The card shown when zeqqat.com is pasted into Discord, X, Slack or LinkedIn.
export default function Image() {
  return ogImage({ label: "One connection from your AI to your apps", title: "Your AI, your apps." });
}
