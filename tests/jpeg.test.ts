import { test, expect } from "bun:test";
import { join } from "node:path";
import { decodeJpeg } from "../src/core/jpeg.ts";

const dir = join(import.meta.dir, "fixtures/jpeg");

function parseRaw(raw: Uint8Array) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const width = view.getUint32(0, true);
  const height = view.getUint32(4, true);
  return { width, height, data: raw.subarray(8) };
}

for (const name of ["fix", "fix_prog", "fix_444", "fix_gray", "fix_cmyk"]) {
  test(`pure-TS JPEG decoder matches zune-jpeg byte-for-byte: ${name}`, async () => {
    const [jpeg, raw] = await Promise.all([
      Bun.file(join(dir, `${name}.jpg`)).bytes(),
      Bun.file(join(dir, `${name}.raw`)).bytes(),
    ]);
    const expected = parseRaw(new Uint8Array(raw));
    const decoded = decodeJpeg(new Uint8Array(jpeg));
    expect(decoded.width).toBe(expected.width);
    expect(decoded.height).toBe(expected.height);
    expect(Buffer.compare(Buffer.from(decoded.data), Buffer.from(expected.data))).toBe(0);
  });
}
