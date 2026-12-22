import { test, expect } from "bun:test";
import { join } from "node:path";
import { decodeWebp } from "../src/core/webp.ts";

const dir = join(import.meta.dir, "fixtures/images");

function parseRaw(raw: Uint8Array) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  return {
    width: view.getUint32(0, true),
    height: view.getUint32(4, true),
    data: raw.subarray(8),
  };
}

for (const [webp, raw] of [
  ["fix.webp", "fix_webp.raw"],
  ["fix_lossy.webp", "fix_lossy_webp.raw"],
  ["fix_alpha.webp", "fix_alpha.raw"],
]) {
  test(`pure-TS WebP decoder matches image-webp byte-for-byte: ${webp}`, async () => {
    const [bytes, rawBytes] = await Promise.all([
      Bun.file(join(dir, webp)).bytes(),
      Bun.file(join(dir, raw)).bytes(),
    ]);
    const expected = parseRaw(new Uint8Array(rawBytes));
    const decoded = await decodeWebp(new Uint8Array(bytes));
    expect(decoded.width).toBe(expected.width);
    expect(decoded.height).toBe(expected.height);
    expect(Buffer.compare(Buffer.from(decoded.data), Buffer.from(expected.data))).toBe(0);
  });
}
