import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOGO_SIZES, LOGO_VARIANTS, logoManifest, logoPng, logoSvg } from "../../lib/logos";

// Every address the logos page and /i/logo.json hand out must be a real file.
describe("logos", () => {
  const pub = (p: string) => join(__dirname, "../../public", p);
  it("every listed file exists", () => {
    for (const v of LOGO_VARIANTS) {
      expect(existsSync(pub(logoSvg(v.id))), logoSvg(v.id)).toBe(true);
      for (const s of LOGO_SIZES) expect(existsSync(pub(logoPng(v.id, s))), logoPng(v.id, s)).toBe(true);
    }
  });
  it("the JSON lists every style and size as a full address", () => {
    const m = logoManifest();
    expect(m.styles.map((s) => s.style)).toEqual(LOGO_VARIANTS.map((v) => v.id));
    for (const s of m.styles) {
      expect(Object.keys(s.png)).toEqual(LOGO_SIZES.map(String));
      expect(s.svg).toMatch(/^https?:\/\/.+\/i\/logo\/zeqqat-.+\.svg$/);
    }
  });
});
