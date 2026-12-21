// Small dependency-free PNG decoder/encoder (non-interlaced, 8/16-bit).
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

export async function decodePng(bytes: Uint8Array): Promise<RgbImage> {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== sig[i]) throw new Error("not a png");
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  let o = 8;
  while (o + 8 <= bytes.length) {
    const len = u32be(bytes, o);
    const type = String.fromCharCode(
      bytes[o + 4],
      bytes[o + 5],
      bytes[o + 6],
      bytes[o + 7],
    );
    const start = o + 8;
    const chunk = bytes.subarray(start, start + len);
    if (type === "IHDR") {
      width = u32be(chunk, 0);
      height = u32be(chunk, 4);
      bitDepth = chunk[8];
      colorType = chunk[9];
      interlace = chunk[12];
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
  if (interlace !== 0) throw new Error("interlaced png not supported");
  if (bitDepth !== 8 && bitDepth !== 16) {
    throw new Error(`unsupported png bit depth ${bitDepth}`);
  }
  const channels =
    colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 4 ? 2 : 4;
  const bytesPerSample = bitDepth / 8;
  const bpp = channels * bytesPerSample;
  const stride = width * bpp;
  let compressedLen = 0;
  for (const part of idat) compressedLen += part.length;
  const compressed = new Uint8Array(compressedLen);
  let co = 0;
  for (const part of idat) {
    compressed.set(part, co);
    co += part.length;
  }
  const raw = await inflate(compressed);
  const pixels = new Uint8Array(stride * height);
  let ro = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[ro++];
    const rowStart = y * stride;
    const prevStart = rowStart - stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[ro++];
      const a = x >= bpp ? pixels[rowStart + x - bpp] : 0;
      const b = y > 0 ? pixels[prevStart + x] : 0;
      const c = x >= bpp && y > 0 ? pixels[prevStart + x - bpp] : 0;
      let out: number;
      if (filter === 0) out = v;
      else if (filter === 1) out = v + a;
      else if (filter === 2) out = v + b;
      else if (filter === 3) out = v + ((a + b) >> 1);
      else if (filter === 4) out = v + paeth(a, b, c);
      else throw new Error(`bad png filter ${filter}`);
      pixels[rowStart + x] = out & 0xff;
    }
  }

  const out = new Uint8Array(width * height * 3);
  const sample = (x: number, y: number, c: number): number => {
    const idx = y * stride + x * bpp + c * bytesPerSample;
    return pixels[idx];
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dst = (y * width + x) * 3;
      if (colorType === 0) {
        const g = sample(x, y, 0);
        out[dst] = g;
        out[dst + 1] = g;
        out[dst + 2] = g;
      } else if (colorType === 2) {
        out[dst] = sample(x, y, 0);
        out[dst + 1] = sample(x, y, 1);
        out[dst + 2] = sample(x, y, 2);
      } else if (colorType === 3) {
        const idx = sample(x, y, 0);
        const p = palette;
        if (!p) throw new Error("missing PLTE");
        out[dst] = p[idx * 3];
        out[dst + 1] = p[idx * 3 + 1];
        out[dst + 2] = p[idx * 3 + 2];
      } else if (colorType === 4) {
        const g = sample(x, y, 0);
        out[dst] = g;
        out[dst + 1] = g;
        out[dst + 2] = g;
      } else {
        out[dst] = sample(x, y, 0);
        out[dst + 1] = sample(x, y, 1);
        out[dst + 2] = sample(x, y, 2);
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
