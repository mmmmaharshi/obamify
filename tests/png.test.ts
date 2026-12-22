import { test, expect } from "bun:test";
import { join } from "node:path";
import { decodePng } from "../src/core/png.ts";

const dir = join(import.meta.dir, "fixtures/png");

function parseRaw(raw: Uint8Array) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  return {
    width: view.getUint32(0, true),
    height: view.getUint32(4, true),
    data: raw.subarray(8),
  };
}

for (const name of ["fix_1bit", "fix_2bit", "fix_4bit_gray", "fix_gray16", "fix_interlaced", "fix_rgb"]) {
  test(`PNG decoder matches Rust image byte-for-byte: ${name}`, async () => {
    const [bytes, rawBytes] = await Promise.all([
      Bun.file(join(dir, `${name}.png`)).bytes(),
      Bun.file(join(dir, `${name}.raw`)).bytes(),
    ]);
    const expected = parseRaw(new Uint8Array(rawBytes));
    const decoded = await decodePng(new Uint8Array(bytes));
    expect(decoded.width).toBe(expected.width);
    expect(decoded.height).toBe(expected.height);
    expect(Buffer.compare(Buffer.from(decoded.data), Buffer.from(expected.data))).toBe(0);
  });
}

function pngWithHeader(width: number, height: number): Uint8Array {
  const chunks: number[] = [137, 80, 78, 71, 13, 10, 26, 10];
  const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  // Minimal IHDR chunk (CRC is not needed before dimension limit validation).
  chunks.push(...u32(13), 73, 72, 68, 82, ...u32(width), ...u32(height), 8, 2, 0, 0, 0, 0, 0, 0, 0);
  chunks.push(...u32(0), 73, 69, 78, 68, 0, 0, 0, 0);
  return new Uint8Array(chunks);
}

test("PNG decoder rejects decompression-bomb dimensions before inflate", async () => {
  await expect(decodePng(pngWithHeader(20000, 20000))).rejects.toThrow(/max pixel limit/);
});

test("PNG decoder rejects truncated files", async () => {
  await expect(decodePng(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]))).rejects.toThrow();
});
