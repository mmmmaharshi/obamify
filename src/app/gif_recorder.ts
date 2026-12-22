// Port of color_quant 1.1.0 NeuQuant and the gif 0.13.3 indexed encoder path.
import type { SeedColor } from "./morph_sim.ts";

const CHANNELS = 4;
const RADIUS_DEC = 30;
const ALPHA_BIASSHIFT = 10;
const INIT_ALPHA = 1 << ALPHA_BIASSHIFT;
const GAMMA = 1024.0;
const BETA = 1.0 / GAMMA;
const BETAGAMMA = BETA * GAMMA;
const PRIMES = [499, 491, 478, 503];

interface Quad {
  r: number;
  g: number;
  b: number;
  a: number;
}

function colorClamp(a: number): number {
  return a < 0 ? 0 : a > 255 ? 255 : a;
}

export class NeuQuant {
  private network: Quad[];
  private colormap: Quad[];
  private netindex: number[];
  private bias: number[];
  private freq: number[];
  private samplefac: number;
  private netsize: number;

  constructor(samplefac: number, netsize: number, pixels: Uint8Array) {
    this.netsize = netsize;
    this.samplefac = samplefac;
    this.network = [];
    this.colormap = [];
    this.netindex = new Array(256).fill(0);
    this.bias = [];
    this.freq = [];
    this.init(pixels);
  }

  private init(pixels: Uint8Array): void {
    const freqInit = 1.0 / this.netsize;
    for (let i = 0; i < this.netsize; i++) {
      const tmp = (i * 256.0) / this.netsize;
      const a = i < 16 ? i * 16.0 : 255.0;
      this.network.push({ r: tmp, g: tmp, b: tmp, a });
      this.colormap.push({ r: 0, g: 0, b: 0, a: 255 });
      this.freq.push(freqInit);
      this.bias.push(0.0);
    }
    this.learn(pixels);
    this.buildColormap();
    this.buildNetindex();
  }

  private contest(b: number, g: number, r: number, a: number): number {
    let bestd = Number.MAX_VALUE;
    let bestbiasd = bestd;
    let bestpos = -1;
    let bestbiaspos = bestpos;
    for (let i = 0; i < this.netsize; i++) {
      const bestbiasdBiased = bestbiasd + this.bias[i];
      let dist: number;
      const n = this.network[i];
      dist = Math.abs(n.b - b);
      dist += Math.abs(n.r - r);
      if (dist < bestd || dist < bestbiasdBiased) {
        dist += Math.abs(n.g - g);
        dist += Math.abs(n.a - a);
        if (dist < bestd) {
          bestd = dist;
          bestpos = i;
        }
        const biasdist = dist - this.bias[i];
        if (biasdist < bestbiasd) {
          bestbiasd = biasdist;
          bestbiaspos = i;
        }
      }
      this.freq[i] -= BETA * this.freq[i];
      this.bias[i] += BETAGAMMA * this.freq[i];
    }
    this.freq[bestpos] += BETA;
    this.bias[bestpos] -= BETAGAMMA;
    return bestbiaspos;
  }

  private salterSingle(alpha: number, i: number, quad: Quad): void {
    const n = this.network[i];
    n.b -= alpha * (n.b - quad.b);
    n.g -= alpha * (n.g - quad.g);
    n.r -= alpha * (n.r - quad.r);
    n.a -= alpha * (n.a - quad.a);
  }

  private alterNeighbour(alpha: number, rad: number, i: number, quad: Quad): void {
    const lo = Math.max(i - rad, 0);
    const hi = Math.min(i + rad, this.netsize);
    let j = i + 1;
    let k = i - 1;
    let q = 0;
    const radSq = rad * rad;
    while (j < hi || k > lo) {
      const a = (alpha * (radSq - q * q)) / radSq;
      q += 1;
      if (j < hi) {
        const p = this.network[j];
        p.b -= a * (p.b - quad.b);
        p.g -= a * (p.g - quad.g);
        p.r -= a * (p.r - quad.r);
        p.a -= a * (p.a - quad.a);
        j += 1;
      }
      if (k > lo) {
        const p = this.network[k];
        p.b -= a * (p.b - quad.b);
        p.g -= a * (p.g - quad.g);
        p.r -= a * (p.r - quad.r);
        p.a -= a * (p.a - quad.a);
        k -= 1;
      }
    }
  }

  private learn(pixels: Uint8Array): void {
    const initrad = (this.netsize / 8) | 0;
    const radiusbiasshift = 6;
    const radiusbias = 1 << radiusbiasshift;
    let biasRadius = initrad * radiusbias;
    const alphadec = 30 + (((this.samplefac - 1) / 3) | 0);
    const lengthcount = (pixels.length / CHANNELS) | 0;
    const samplepixels = (lengthcount / this.samplefac) | 0;
    const half = this.netsize >> 1;
    const nCycles = half <= 100 ? 100 : half;
    const div = (samplepixels / nCycles) | 0;
    const delta = div === 0 ? 1 : div;
    let alpha = INIT_ALPHA;
    let rad = biasRadius >> radiusbiasshift;
    if (rad <= 1) rad = 0;
    let pos = 0;
    const step = PRIMES.find((p) => lengthcount % p !== 0) ?? PRIMES[3];
    let i = 0;
    while (i < samplepixels) {
      const p = CHANNELS * pos;
      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      const a = pixels[p + 3];
      const j = this.contest(b, g, r, a);
      const alpha_ = (1.0 * alpha) / INIT_ALPHA;
      const quad = { b, g, r, a };
      this.salterSingle(alpha_, j, quad);
      if (rad > 0) this.alterNeighbour(alpha_, rad, j, quad);
      pos += step;
      while (pos >= lengthcount) pos -= lengthcount;
      i += 1;
      if (i % delta === 0) {
        alpha -= (alpha / alphadec) | 0;
        biasRadius -= (biasRadius / RADIUS_DEC) | 0;
        rad = biasRadius >> radiusbiasshift;
        if (rad <= 1) rad = 0;
      }
    }
  }

  private buildColormap(): void {
    for (let i = 0; i < this.netsize; i++) {
      const n = this.network[i];
      this.colormap[i].b = colorClamp(Math.round(n.b));
      this.colormap[i].g = colorClamp(Math.round(n.g));
      this.colormap[i].r = colorClamp(Math.round(n.r));
      this.colormap[i].a = colorClamp(Math.round(n.a));
    }
  }

  private buildNetindex(): void {
    let previouscol = 0;
    let startpos = 0;
    for (let i = 0; i < this.netsize; i++) {
      let p = this.colormap[i];
      let smallpos = i;
      let smallval = p.g;
      for (let j = i + 1; j < this.netsize; j++) {
        const q = this.colormap[j];
        if (q.g < smallval) {
          smallpos = j;
          smallval = q.g;
        }
      }
      let q = this.colormap[smallpos];
      if (i !== smallpos) {
        const tmp = p;
        p = q;
        q = tmp;
        this.colormap[i] = p;
        this.colormap[smallpos] = q;
      }
      if (smallval !== previouscol) {
        this.netindex[previouscol] = (startpos + i) >> 1;
        for (let j = previouscol + 1; j < smallval; j++) this.netindex[j] = i;
        previouscol = smallval;
        startpos = i;
      }
    }
    const maxNetpos = this.netsize - 1;
    this.netindex[previouscol] = (startpos + maxNetpos) >> 1;
    for (let j = previouscol + 1; j < 256; j++) this.netindex[j] = maxNetpos;
  }

  paletteRgb(): Uint8Array {
    const map = new Uint8Array(this.netsize * 3);
    for (let i = 0; i < this.netsize; i++) {
      const e = this.colormap[i];
      map[i * 3] = e.r & 0xff;
      map[i * 3 + 1] = e.g & 0xff;
      map[i * 3 + 2] = e.b & 0xff;
    }
    return map;
  }

  indexOf(r: number, g: number, b: number, a: number): number {
    let bestd = 1 << 30;
    let best = 0;
    let i = this.netindex[g];
    let j = i > 0 ? i - 1 : 0;
    while (i < this.netsize || j > 0) {
      if (i < this.netsize) {
        const p = this.colormap[i];
        let e = p.g - g;
        let dist = e * e;
        if (dist >= bestd) break;
        e = p.b - b;
        dist += e * e;
        if (dist < bestd) {
          e = p.r - r;
          dist += e * e;
          if (dist < bestd) {
            e = p.a - a;
            dist += e * e;
            if (dist < bestd) {
              bestd = dist;
              best = i;
            }
          }
        }
        i += 1;
      }
      if (j > 0) {
        const p = this.colormap[j];
        let e = p.g - g;
        let dist = e * e;
        if (dist >= bestd) break;
        e = p.b - b;
        dist += e * e;
        if (dist < bestd) {
          e = p.r - r;
          dist += e * e;
          if (dist < bestd) {
            e = p.a - a;
            dist += e * e;
            if (dist < bestd) {
              bestd = dist;
              best = j;
            }
          }
        }
        j -= 1;
      }
    }
    return best;
  }
}

class BitWriter {
  bytes: number[] = [];
  private cur = 0;
  private bits = 0;

  write(code: number, size: number): void {
    this.cur |= code << this.bits;
    this.bits += size;
    while (this.bits >= 8) {
      this.bytes.push(this.cur & 0xff);
      this.cur >>>= 8;
      this.bits -= 8;
    }
  }

  finish(): void {
    if (this.bits > 0) {
      this.bytes.push(this.cur & 0xff);
      this.cur = 0;
      this.bits = 0;
    }
  }
}

function lzwEncode(data: Uint8Array): Uint8Array {
  let maxByte = 0;
  for (let i = 0; i < data.length; i++) {
    const byte = data[i];
    if (byte > maxByte) {
      maxByte = byte;
      if (byte > 127) break;
    }
  }
  const paletteMinLen = Math.max(maxByte + 1, 4);
  let minCodeSize = 0;
  let size = 1;
  while (size < paletteMinLen) {
    size <<= 1;
    minCodeSize++;
  }
  if (minCodeSize < 2) minCodeSize = 2;
  const clearCode = 1 << minCodeSize;
  const eoi = clearCode + 1;
  let next = clearCode + 2;
  let codeSize = minCodeSize + 1;
  const writer = new BitWriter();
  let dict = new Map<number, number>();
  // weezl stores up to 16 successors per prefix in a small node, then drops
  // the 17th while converting to its full table. Mirror that for byte parity.
  const childCount = new Uint16Array(4097);
  writer.write(clearCode, codeSize);
  if (data.length > 0) {
    let prefix = data[0];
    for (let i = 1; i < data.length; i++) {
      const k = data[i];
      const key = prefix * 256 + k;
      const existing = dict.get(key);
      if (existing !== undefined) {
        prefix = existing;
        continue;
      }
      writer.write(prefix, codeSize);
      if (next <= 4096) {
        const count = childCount[prefix];
        if (count < 16) {
          dict.set(key, next);
          childCount[prefix] = count + 1;
        } else if (count === 16) {
          childCount[prefix] = 17;
        } else {
          dict.set(key, next);
        }
        next++;
        if (next > 1 << codeSize && codeSize < 12) codeSize++;
        if (next > 4096) {
          writer.write(clearCode, codeSize);
          dict = new Map();
          childCount.fill(0);
          next = clearCode + 2;
          codeSize = minCodeSize + 1;
        }
      }
      prefix = k;
    }
    writer.write(prefix, codeSize);
  }
  writer.write(eoi, codeSize);
  writer.finish();
  const out = new Uint8Array(writer.bytes.length + 1);
  out[0] = minCodeSize;
  out.set(writer.bytes, 1);
  return out;
}

export class GifEncoder {
  private bytes: number[] = [];
  private width: number;
  private height: number;

  constructor(width: number, height: number, paletteRgb: Uint8Array) {
    this.width = width;
    this.height = height;
    const out = this.bytes;
    out.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // GIF89a
    out.push(width & 0xff, (width >> 8) & 0xff, height & 0xff, (height >> 8) & 0xff);
    out.push(0xf7, 0, 0); // global color table, 256 colors
    for (let i = 0; i < 768; i++) out.push(i < paletteRgb.length ? paletteRgb[i] : 0);
    // Netscape infinite loop
    out.push(
      0x21,
      0xff,
      11,
      78,
      69,
      84,
      83,
      67,
      65,
      80,
      69,
      50,
      46,
      48,
      3,
      1,
      0,
      0,
      0,
    );
  }

  get length(): number {
    return this.bytes.length;
  }

  writeFrame(indices: Uint8Array, delay: number): void {
    const out = this.bytes;
    // Graphic control extension (dispose: Keep = 1)
    out.push(0x21, 0xf9, 4, 0x04, delay & 0xff, (delay >> 8) & 0xff, 0, 0);
    // Image descriptor
    out.push(0x2c, 0, 0, 0, 0);
    out.push(this.width & 0xff, (this.width >> 8) & 0xff);
    out.push(this.height & 0xff, (this.height >> 8) & 0xff, 0);
    const encoded = lzwEncode(indices);
    // Split into 255-byte sub-blocks (encoded[0] is min code size)
    out.push(encoded[0]);
    let pos = 1;
    while (pos < encoded.length) {
      const chunk = Math.min(255, encoded.length - pos);
      out.push(chunk);
      for (let i = 0; i < chunk; i++) out.push(encoded[pos + i]);
      pos += chunk;
    }
    out.push(0);
  }

  finish(): Uint8Array {
    this.bytes.push(0x3b);
    return new Uint8Array(this.bytes);
  }
}

export const GIF_FRAMERATE = 8;
export const GIF_RESOLUTION = 400;
export const GIF_MAX_FRAMES = 140;
export const GIF_MIN_FRAMES = 100;
export const GIF_MAX_SIZE = 10 * 1024 * 1024;
export const GIF_SPEED = 1.5;
export const GIF_PALETTE_SAMPLEFAC = 1;

export function encodeActiveColors(activeColors: SeedColor[]): Uint8Array {
  const colors = new Uint8Array(activeColors.length * 4);
  for (let i = 0; i < activeColors.length; i++) {
    const rgba = activeColors[i].rgba;
    for (let c = 0; c < 4; c++) {
      const f = rgba[c];
      colors[i * 4 + c] = Math.trunc(f === 1.0 ? 255.0 : Math.fround(f * 256.0)) & 0xff;
    }
  }
  return colors;
}
