import { createHash } from "node:crypto";
import { test, expect } from "bun:test";
import { GifEncoder } from "../src/app/gif_recorder.ts";

function decodeFirstGifFrame(gif: Uint8Array): Uint8Array {
  let o = 13;
  const packed = gif[10];
  if (packed & 0x80) o += 3 * (1 << ((packed & 7) + 1));
  while (o < gif.length) {
    const block = gif[o++];
    if (block === 0x3b) break;
    if (block === 0x21) {
      o++; // extension label
      while (true) {
        const size = gif[o++];
        if (size === 0) break;
        o += size;
      }
      continue;
    }
    if (block !== 0x2c) throw new Error(`unexpected block ${block}`);
    const width = gif[o + 4] | (gif[o + 5] << 8);
    const height = gif[o + 6] | (gif[o + 7] << 8);
    const imgFlags = gif[o + 8];
    o += 9;
    if (imgFlags & 0x80) o += 3 * (1 << ((imgFlags & 7) + 1));
    const minCodeSize = gif[o++];
    const data: number[] = [];
    while (true) {
      const size = gif[o++];
      if (size === 0) break;
      for (let i = 0; i < size; i++) data.push(gif[o + i]);
      o += size;
    }
    // LSB-first LZW decode
    let bitPos = 0;
    const readCode = (size: number) => {
      let value = 0;
      for (let i = 0; i < size; i++) {
        const byte = data[bitPos >> 3] ?? 0;
        value |= ((byte >> (bitPos & 7)) & 1) << i;
        bitPos++;
      }
      return value;
    };
    const clear = 1 << minCodeSize;
    const end = clear + 1;
    let codeSize = minCodeSize + 1;
    let next = clear + 2;
    let table: number[][] = [];
    const reset = () => {
      table = [];
      for (let i = 0; i < clear; i++) table.push([i]);
      table.push([]);
      table.push([]);
      next = clear + 2;
      codeSize = minCodeSize + 1;
    };
    reset();
    const out: number[] = [];
    let prev: number[] | null = null;
    while (true) {
      const code = readCode(codeSize);
      if (code === clear) {
        reset();
        prev = null;
        continue;
      }
      if (code === end) break;
      let entry: number[];
      if (code < table.length) entry = table[code];
      else if (code === next && prev) entry = [...prev, prev[0]];
      else throw new Error("bad lzw code");
      out.push(...entry);
      if (prev) {
        if (next < 4096) {
          table[next++] = [...prev, entry[0]];
          if (next >= 1 << codeSize && codeSize < 12) codeSize++;
        }
      }
      prev = entry;
    }
    if (out.length !== width * height) throw new Error("wrong pixel count");
    return new Uint8Array(out);
  }
  throw new Error("no frame");
}

test("GIF encoder writes valid, lossless LZW frames across dictionary growth/reset", async () => {
  const size = 64;
  const palette = new Uint8Array(768);
  for (let i = 0; i < 768; i++) palette[i] = i & 0xff;
  const indices = new Uint8Array(size * size);
  let s = 12345;
  for (let i = 0; i < indices.length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    indices[i] = (s >>> 16) & 0xff;
  }
  const enc = new GifEncoder(size, size, palette);
  enc.writeFrame(indices, 8);
  enc.writeFrame(indices, 8);
  const gif = enc.finish();
  expect(String.fromCharCode(...gif.slice(0, 6))).toBe("GIF89a");
  expect(gif[gif.length - 1]).toBe(0x3b);
  const decoded = decodeFirstGifFrame(gif);
  expect(Array.from(decoded)).toEqual(Array.from(indices));
});

test("GIF bytes match the Rust gif crate byte-for-byte", () => {
  const size = 64;
  const palette = new Uint8Array(768);
  for (let i = 0; i < 768; i++) palette[i] = i & 0xff;
  const indices = new Uint8Array(size * size);
  let s = 12345;
  for (let i = 0; i < indices.length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    indices[i] = (s >>> 16) & 0xff;
  }
  const enc = new GifEncoder(size, size, palette);
  enc.writeFrame(indices, 8);
  const gif = enc.finish();
  expect(createHash("sha256").update(gif).digest("hex")).toBe(
    "d8c40e7c9e8b23228f521dbefa2769c2170fc7e794c7d6c13bd544cce7ae3d6e",
  );
});

test("GIF encoder picks the dynamic minimum code size used by the Rust gif crate", async () => {
  const enc = new GifEncoder(16, 16, new Uint8Array(768));
  const indices = new Uint8Array(16 * 16);
  for (let i = 0; i < indices.length; i++) indices[i] = i % 4;
  enc.writeFrame(indices, 8);
  const gif = enc.finish();
  expect(Array.from(decodeFirstGifFrame(gif))).toEqual(Array.from(indices));
});
