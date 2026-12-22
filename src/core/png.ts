// Small dependency-free PNG decoder/encoder (all standard PNG formats, Adam7).
// Browser and Bun both provide DecompressionStream/CompressionStream.

export interface RgbImage {
  width: number;
  height: number;
  data: Uint8Array; // RGB, row-major
}

function u32be(b: Uint8Array, o: number): number {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as unknown as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  const out = await new Response(stream).arrayBuffer();
  return new Uint8Array(out);
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as unknown as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream("deflate"));
  const out = await new Response(stream).arrayBuffer();
  return new Uint8Array(out);
}

const MAX_PNG_PIXELS = 100_000_000;
const MAX_PNG_DECODED_BYTES = 512 * 1024 * 1024;

interface PngPass {
  x0: number;
  y0: number;
  dx: number;
  dy: number;
}

const PNG_PASSES: PngPass[] = [
  { x0: 0, y0: 0, dx: 8, dy: 8 },
  { x0: 4, y0: 0, dx: 8, dy: 8 },
  { x0: 0, y0: 4, dx: 4, dy: 8 },
  { x0: 2, y0: 0, dx: 4, dy: 4 },
  { x0: 0, y0: 2, dx: 2, dy: 4 },
  { x0: 1, y0: 0, dx: 2, dy: 2 },
  { x0: 0, y0: 1, dx: 1, dy: 2 },
];

function pngChannels(colorType: number): number {
  if (colorType === 0) return 1;
  if (colorType === 2) return 3;
  if (colorType === 3) return 1;
  if (colorType === 4) return 2;
  if (colorType === 6) return 4;
  throw new Error(`unsupported png color type ${colorType}`);
}

function allowedBitDepths(colorType: number): number[] {
  if (colorType === 0) return [1, 2, 4, 8, 16];
  if (colorType === 3) return [1, 2, 4, 8];
  return [8, 16];
}

function unfilterPngRow(
  raw: Uint8Array,
  offset: number,
  rowBytes: number,
  prev: Uint8Array | null,
  bpp: number,
): { row: Uint8Array; next: number } {
  if (offset >= raw.length) throw new Error("truncated png image data");
  const filter = raw[offset++];
  if (offset + rowBytes > raw.length) throw new Error("truncated png image data");
  const row = new Uint8Array(rowBytes);
  for (let x = 0; x < rowBytes; x++) {
    const v = raw[offset + x];
    const a = x >= bpp ? row[x - bpp] : 0;
    const b = prev ? prev[x] : 0;
    const c = prev && x >= bpp ? prev[x - bpp] : 0;
    let out: number;
    if (filter === 0) out = v;
    else if (filter === 1) out = v + a;
    else if (filter === 2) out = v + b;
    else if (filter === 3) out = v + ((a + b) >> 1);
    else if (filter === 4) out = v + paeth(a, b, c);
    else throw new Error(`bad png filter ${filter}`);
    row[x] = out & 0xff;
  }
  return { row, next: offset + rowBytes };
}

function readPngSample(row: Uint8Array, sampleIndex: number, bitDepth: number): number {
  if (bitDepth === 8) return row[sampleIndex];
  if (bitDepth === 16) {
    const idx = sampleIndex * 2;
    return (row[idx] << 8) | row[idx + 1];
  }
  const bitPos = sampleIndex * bitDepth;
  const byte = row[bitPos >> 3];
  const shift = 8 - bitDepth - (bitPos & 7);
  return (byte >> shift) & ((1 << bitDepth) - 1);
}

function sampleTo8(value: number, bitDepth: number): number {
  if (bitDepth === 8) return value;
  if (bitDepth === 16) return Math.round((value * 255) / 65535);
  const max = (1 << bitDepth) - 1;
  return Math.round((value * 255) / max);
}

export async function decodePng(bytes: Uint8Array): Promise<RgbImage> {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8) throw new Error("not a png");
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== sig[i]) throw new Error("not a png");
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let seenIhdr = false;
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  let o = 8;
  while (o + 8 <= bytes.length) {
    const len = u32be(bytes, o);
    if (o + 12 + len > bytes.length) throw new Error("truncated png chunk");
    const type = String.fromCharCode(
      bytes[o + 4],
      bytes[o + 5],
      bytes[o + 6],
      bytes[o + 7],
    );
    const start = o + 8;
    const chunk = bytes.subarray(start, start + len);
    if (type === "IHDR") {
      if (len < 13) throw new Error("bad png IHDR");
      width = u32be(chunk, 0);
      height = u32be(chunk, 4);
      bitDepth = chunk[8];
      colorType = chunk[9];
      interlace = chunk[12];
      seenIhdr = true;
    } else if (type === "PLTE") {
      palette = chunk.slice();
    } else if (type === "tRNS") {
      trns = chunk.slice();
    } else if (type === "IDAT") {
      idat.push(chunk);
    } else if (type === "IEND") {
      break;
    }
    o = start + len + 4;
  }
  if (!seenIhdr) throw new Error("missing png IHDR");
  if (width <= 0 || height <= 0) throw new Error("bad png dimensions");
  if (width * height > MAX_PNG_PIXELS) throw new Error("png exceeds max pixel limit");
  if (interlace !== 0 && interlace !== 1) throw new Error("bad png interlace method");
  if (!allowedBitDepths(colorType).includes(bitDepth)) {
    throw new Error(`unsupported png bit depth ${bitDepth} for color type ${colorType}`);
  }
  const channels = pngChannels(colorType);
  if (colorType === 3 && !palette) throw new Error("missing PLTE");
  const bitsPerPixel = channels * bitDepth;
  const filterBpp = Math.max(1, Math.ceil(bitsPerPixel / 8));

  const passes = interlace === 1 ? PNG_PASSES : [{ x0: 0, y0: 0, dx: 1, dy: 1 }];
  let expectedRawBytes = 0;
  for (const pass of passes) {
    const pw = Math.ceil((width - pass.x0) / pass.dx);
    const ph = Math.ceil((height - pass.y0) / pass.dy);
    if (pw <= 0 || ph <= 0) continue;
    const rowBytes = Math.ceil((pw * bitsPerPixel) / 8);
    expectedRawBytes += (rowBytes + 1) * ph;
  }
  const estimatedBytes = Math.ceil((width * bitsPerPixel) / 8) * height;
  if (estimatedBytes > MAX_PNG_DECODED_BYTES || expectedRawBytes > MAX_PNG_DECODED_BYTES) {
    throw new Error("png exceeds max decoded size");
  }

  let compressedLen = 0;
  for (const part of idat) compressedLen += part.length;
  const compressed = new Uint8Array(compressedLen);
  let co = 0;
  for (const part of idat) {
    compressed.set(part, co);
    co += part.length;
  }
  const raw = await inflate(compressed);
  if (raw.length < expectedRawBytes) throw new Error("truncated png image data");

  const out = new Uint8Array(width * height * 3);
  let ro = 0;
  for (const pass of passes) {
    const pw = Math.ceil((width - pass.x0) / pass.dx);
    const ph = Math.ceil((height - pass.y0) / pass.dy);
    if (pw <= 0 || ph <= 0) continue;
    const rowBytes = Math.ceil((pw * bitsPerPixel) / 8);
    let prev: Uint8Array | null = null;
    for (let py = 0; py < ph; py++) {
      const unfiltered = unfilterPngRow(raw, ro, rowBytes, prev, filterBpp);
      ro = unfiltered.next;
      const row = unfiltered.row;
      prev = row;
      const y = pass.y0 + py * pass.dy;
      for (let px = 0; px < pw; px++) {
        const x = pass.x0 + px * pass.dx;
        const dst = (y * width + x) * 3;
        if (colorType === 0) {
          const g = sampleTo8(readPngSample(row, px, bitDepth), bitDepth);
          out[dst] = g;
          out[dst + 1] = g;
          out[dst + 2] = g;
        } else if (colorType === 2) {
          out[dst] = sampleTo8(readPngSample(row, px * 3, bitDepth), bitDepth);
          out[dst + 1] = sampleTo8(readPngSample(row, px * 3 + 1, bitDepth), bitDepth);
          out[dst + 2] = sampleTo8(readPngSample(row, px * 3 + 2, bitDepth), bitDepth);
        } else if (colorType === 3) {
          const idx = readPngSample(row, px, bitDepth);
          const p = palette!;
          if (idx * 3 + 2 >= p.length) throw new Error("png palette index out of range");
          out[dst] = p[idx * 3];
          out[dst + 1] = p[idx * 3 + 1];
          out[dst + 2] = p[idx * 3 + 2];
        } else if (colorType === 4) {
          const g = sampleTo8(readPngSample(row, px * 2, bitDepth), bitDepth);
          out[dst] = g;
          out[dst + 1] = g;
          out[dst + 2] = g;
        } else {
          out[dst] = sampleTo8(readPngSample(row, px * 4, bitDepth), bitDepth);
          out[dst + 1] = sampleTo8(readPngSample(row, px * 4 + 1, bitDepth), bitDepth);
          out[dst + 2] = sampleTo8(readPngSample(row, px * 4 + 2, bitDepth), bitDepth);
        }
      }
    }
  }
  void trns;
  return { width, height, data: out };
}

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c ^= data[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

export async function encodePng(img: RgbImage): Promise<Uint8Array> {
  const { width, height, data } = img;
  const stride = width * 3;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const compressed = await deflate(raw);
  const chunks: Uint8Array[] = [];
  const chunk = (type: string, payload: Uint8Array) => {
    const out = new Uint8Array(12 + payload.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, payload.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(payload, 8);
    dv.setUint32(8 + payload.length, crc32(out.subarray(4, 8 + payload.length)));
    chunks.push(out);
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 2;
  chunk("IHDR", ihdr);
  chunk("IDAT", compressed);
  chunk("IEND", new Uint8Array(0));
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  let total = sig.length;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  out.set(sig, 0);
  let o = 8;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
