// Draws the README picture, in the landing page diagram's style: your AIs on
// the left, Zeqqat in the middle, your apps on the right. Writes a light and a
// dark copy to .github/assets. Run: node scripts/readme-diagram.mjs
import { readFileSync, writeFileSync } from "node:fs";

const logo = (f) => {
  const b = readFileSync(`public/logos/${f}`);
  return `data:image/${f.endsWith(".png") ? "png" : "svg+xml"};base64,${b.toString("base64")}`;
};

const AIS = [
  ["Claude", "claude.svg"],
  ["ChatGPT", "chatgpt.svg"],
  ["Gemini", "gemini.svg"],
  ["Cursor", "cursor.svg"],
  ["Claude Code", "claude-code.svg"],
  ["Perplexity", "perplexity.svg"],
];
const APPS = [
  ["GitHub", "github-app.svg", "Code and CI"],
  ["Coolify", "coolify-app.svg", "Deploys and servers"],
  ["Dokploy", "dokploy-dark.svg", "Deploys and servers"],
  ["Umami", "umami.png", "Web analytics"],
  ["Your apps", "apps.svg", "via OpenAPI or MCP"],
];

const THEMES = {
  light: { bg: "#f7f8fa", panel: "#ffffff", fg: "#0d141a", dim: "#5a6b78", line: "#e1e7ec", dot: "#cfd8e0", cobalt: "#2e6fe0", wire: "#9fb0bd" },
  dark: { bg: "#0c1116", panel: "#111a21", fg: "#f2f5f7", dim: "#7b8c99", line: "#1c262e", dot: "#28343e", cobalt: "#5c9bff", wire: "#4a5a66" },
};

const W = 1200;
const ROW = 72;
const CARD_W = 220;
const CARD_H = 52;
const TOP = 44;
const H = TOP * 2 + ROW * (AIS.length - 1) + CARD_H;
const MID = H / 2;
const AX = 44;
const ZW = 210;
const ZH = 92;
const ZX = W / 2 - ZW / 2;
const ZY = MID - ZH / 2;
const PW = 240;
const PH = 64;
const PX = W - 44 - PW;
const GAP = 88;
const font = `font-family="-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"`;

const curve = (x1, y1, x2, y2) => {
  const m = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${m} ${y1} ${m} ${y2} ${x2} ${y2}`;
};
const tile = (x, y, file) =>
  `<rect x="${x}" y="${y}" width="28" height="28" rx="7" fill="#ffffff"/><image x="${x + 4}" y="${y + 4}" width="20" height="20" href="${logo(file)}"/>`;

function draw(t) {
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Your AIs connect to Zeqqat, and Zeqqat connects to all your apps">`);
  out.push(`<defs><pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="${t.dot}"/></pattern></defs>`);
  out.push(`<rect width="${W}" height="${H}" rx="14" fill="${t.bg}"/><rect width="${W}" height="${H}" rx="14" fill="url(#dots)" stroke="${t.line}"/>`);
  // Wires: every AI into Zeqqat, Zeqqat out to every app.
  AIS.forEach((_, i) => {
    const y = TOP + ROW * i + CARD_H / 2;
    const ey = ZY + 14 + ((ZH - 28) / (AIS.length - 1)) * i;
    out.push(`<path d="${curve(AX + CARD_W, y, ZX, ey)}" fill="none" stroke="${t.wire}" stroke-width="2"/>`);
    out.push(`<circle cx="${ZX}" cy="${ey}" r="4" fill="${t.panel}" stroke="${t.wire}" stroke-width="2"/>`);
  });
  APPS.forEach((_, j) => {
    const y = MID + (j - (APPS.length - 1) / 2) * GAP;
    out.push(`<path d="${curve(ZX + ZW, MID, PX, y)}" fill="none" stroke="${t.cobalt}" stroke-width="2.5"/>`);
  });
  // The AIs.
  AIS.forEach(([name, file], i) => {
    const y = TOP + ROW * i;
    out.push(`<rect x="${AX}" y="${y}" width="${CARD_W}" height="${CARD_H}" rx="9" fill="${t.panel}" stroke="${t.line}"/>`);
    out.push(tile(AX + 12, y + 12, file));
    out.push(`<text x="${AX + 52}" y="${y + 31}" ${font} font-size="15" font-weight="600" fill="${t.fg}">${name}</text>`);
  });
  // Zeqqat.
  out.push(`<rect x="${ZX}" y="${ZY}" width="${ZW}" height="${ZH}" rx="12" fill="${t.panel}" stroke="${t.cobalt}" stroke-width="2"/>`);
  out.push(`<g transform="translate(${ZX + 18} ${ZY + 25})"><rect width="42" height="42" rx="9" fill="#2e6fe0"/><path d="M12.5 11.8h17v3.9L18.4 26.2h11.1v3.9h-17v-3.9l11.1-10.5H12.5z" fill="#f7f8fa"/></g>`);
  out.push(`<text x="${ZX + 74}" y="${ZY + 43}" ${font} font-size="17" font-weight="700" fill="${t.fg}">Zeqqat</text>`);
  out.push(`<text x="${ZX + 74}" y="${ZY + 63}" ${font} font-size="13" fill="${t.dim}">MCP gateway</text>`);
  // The apps.
  APPS.forEach(([name, file, sub], j) => {
    const y = MID + (j - (APPS.length - 1) / 2) * GAP - PH / 2;
    out.push(`<rect x="${PX}" y="${y}" width="${PW}" height="${PH}" rx="12" fill="${t.panel}" stroke="${t.line}"/>`);
    out.push(tile(PX + 14, y + 18, file));
    out.push(`<text x="${PX + 56}" y="${y + 29}" ${font} font-size="15" font-weight="600" fill="${t.fg}">${name}</text>`);
    out.push(`<text x="${PX + 56}" y="${y + 47}" ${font} font-size="12.5" fill="${t.dim}">${sub}</text>`);
  });
  out.push(`</svg>`);
  return out.join("\n") + "\n";
}

for (const [name, t] of Object.entries(THEMES)) writeFileSync(`.github/assets/diagram-${name}.svg`, draw(t));
