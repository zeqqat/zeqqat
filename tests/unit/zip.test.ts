import { describe, expect, it } from "vitest";
import { crc32, zipFiles } from "../../lib/zip";

describe("zipFiles", () => {
  it("computes CRC-32 like zip tools do", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("writes local headers, a central directory and the end record", () => {
    const z = zipFiles([{ path: "plugin.json", content: "{}" }]);
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50);
    expect(v.getUint16(z.length - 22 + 10, true)).toBe(1);
  });
});
