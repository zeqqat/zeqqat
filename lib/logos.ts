import { SITE_URL } from "./blog";

// Zeqqat's logo files (public/i/logo), listed once for the /i/logo page and
// for agents at /i/logo.json. The PNGs are rendered from the SVGs with
// rsvg-convert; regenerate them and keep this list in step when the logo
// changes (tests/unit/logos.test.ts checks every file exists).
export const LOGO_VARIANTS = [
  { id: "square", name: "Square", use: "Full-bleed square, for apps that round the corners themselves (ChatGPT, Claude)", bg: "plain" },
  { id: "rounded", name: "Rounded", use: "Corners already rounded, for pages and posts", bg: "plain" },
  { id: "mark", name: "Mark", use: "The Z alone on a clear background, for light backgrounds", bg: "light" },
  { id: "mark-white", name: "White mark", use: "The Z alone in white, for dark backgrounds", bg: "dark" },
] as const;

export const LOGO_SIZES = [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024] as const;

export const logoSvg = (id: string) => `/i/logo/zeqqat-${id}.svg`;
export const logoPng = (id: string, size: number) => `/i/logo/zeqqat-${id}-${size}.png`;

// The list agents read: every style, with its SVG and each PNG size as a
// full address, plus the pattern so a missing size is easy to spot.
export function logoManifest() {
  return {
    name: "Zeqqat logos",
    page: `${SITE_URL}/i/logo`,
    pattern: `${SITE_URL}/i/logo/zeqqat-{style}-{size}.png and ${SITE_URL}/i/logo/zeqqat-{style}.svg`,
    color: "#2e6fe0",
    styles: LOGO_VARIANTS.map((v) => ({
      style: v.id,
      name: v.name,
      use: v.use,
      svg: `${SITE_URL}${logoSvg(v.id)}`,
      png: Object.fromEntries(LOGO_SIZES.map((s) => [String(s), `${SITE_URL}${logoPng(v.id, s)}`])),
    })),
  };
}
