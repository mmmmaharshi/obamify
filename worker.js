// src/core/f32.ts
var f32 = Math.fround;
var f32bitsBuf = new Float32Array(1);
var u32bitsBuf = new Uint32Array(f32bitsBuf.buffer);
function toU32(x) {
  if (!(x > 0))
    return 0;
  if (x >= 4294967296)
    return 4294967295;
  return Math.trunc(x) >>> 0;
}
function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

// src/core/frand.ts
var C_ADD_LO = 2826254505;
var C_ADD_HI = 3018626251;
var C_U32_XOR_LO = 3206263200;
var C_U32_XOR_HI = 4228697087;
var C_U64_XOR_LO = 1759910070;
var C_U64_XOR_HI = 34921970;
var HASH_MUL_LO = 2612415147;
var HASH_MUL_HI = 1163686686;
function mul64(alo, ahi, blo, bhi) {
  const a0 = alo & 65535;
  const a1 = alo >>> 16;
  const b0 = blo & 65535;
  const b1 = blo >>> 16;
  const p00 = a0 * b0;
  const p01 = a0 * b1;
  const p10 = a1 * b0;
  const p11 = a1 * b1;
  const mid = (p00 >>> 16) + (p01 & 65535) + (p10 & 65535);
  const lo = ((mid & 65535) << 16 | p00 & 65535) >>> 0;
  const hi = p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16) + Math.imul(alo, bhi) + Math.imul(ahi, blo) >>> 0;
  return [lo, hi];
}
function hash64(lo, hi) {
  lo = (lo ^ hi) >>> 0;
  let r = mul64(lo, hi, HASH_MUL_LO, HASH_MUL_HI);
  lo = r[0];
  hi = r[1];
  lo = (lo ^ hi) >>> 0;
  r = mul64(lo, hi, HASH_MUL_LO, HASH_MUL_HI);
  lo = r[0];
  hi = r[1];
  lo = (lo ^ hi) >>> 0;
  return [lo, hi];
}

class Rand {
  lo;
  hi;
  constructor(seed) {
    const lo = Number(BigInt(seed) & 0xffffffffn);
    const hi = Number(BigInt(seed) >> 32n & 0xffffffffn);
    const h = hash64(lo, hi);
    this.lo = h[0];
    this.hi = h[1];
  }
  static withSeed(seed) {
    return new Rand(seed);
  }
  nextU32() {
    let lo = this.lo + C_ADD_LO >>> 0;
    const carry = lo < this.lo ? 1 : 0;
    let hi = this.hi + C_ADD_HI + carry >>> 0;
    this.lo = lo;
    this.hi = hi;
    const xlo = (lo ^ C_U32_XOR_LO) >>> 0;
    const xhi = (hi ^ C_U32_XOR_HI) >>> 0;
    const a0 = lo & 65535;
    const a1 = lo >>> 16;
    const b0 = xlo & 65535;
    const b1 = xlo >>> 16;
    const p00 = a0 * b0;
    const p01 = a0 * b1;
    const p10 = a1 * b0;
    const p11 = a1 * b1;
    const mid = (p00 >>> 16) + (p01 & 65535) + (p10 & 65535);
    return p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16) + Math.imul(lo, xhi) + Math.imul(hi, xlo) >>> 0;
  }
  nextU64() {
    let lo = this.lo + C_ADD_LO >>> 0;
    const carry = lo < this.lo ? 1 : 0;
    let hi = this.hi + C_ADD_HI + carry >>> 0;
    this.lo = lo;
    this.hi = hi;
    const xlo = (lo ^ C_U64_XOR_LO) >>> 0;
    const xhi = (hi ^ C_U64_XOR_HI) >>> 0;
    const a0 = lo & 65535;
    const a1 = lo >>> 16;
    const b0 = xlo & 65535;
    const b1 = xlo >>> 16;
    const p00 = a0 * b0;
    const p01 = a0 * b1;
    const p10 = a1 * b0;
    const p11 = a1 * b1;
    const mid = (p00 >>> 16) + (p01 & 65535) + (p10 & 65535);
    const rlo = ((mid & 65535) << 16 | p00 & 65535) >>> 0;
    const rhi = p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16) + Math.imul(lo, xhi) + Math.imul(hi, xlo) >>> 0;
    return [(rlo ^ rhi) >>> 0, rhi];
  }
  nextU16() {
    return this.nextU32() & 65535;
  }
  genRangeU32(start, end) {
    const len = end - start >>> 0;
    if ((len & len - 1) === 0)
      return (this.nextU32() & len - 1) + start >>> 0;
    return this.nextU32() % len + start >>> 0;
  }
  genRangeU64(start, end) {
    const len = end - start & 0xffffffffffffffffn;
    const [lo, hi] = this.nextU64();
    const v = BigInt(hi) << 32n | BigInt(lo);
    return v % len + start & 0xffffffffffffffffn;
  }
  genRangeI16(start, end) {
    const s = start & 65535;
    const e = end & 65535;
    const len = e - s & 65535;
    const res = this.nextU16() % len + s & 65535;
    return res >= 32768 ? res - 65536 : res;
  }
  genF32Range01() {
    const bits = (this.nextU32() >>> 9 | 1065353216) >>> 0;
    const buf = new ArrayBuffer(4);
    new Uint32Array(buf)[0] = bits;
    return Math.fround(new Float32Array(buf)[0] - 1);
  }
}

// src/core/calculate/heuristic.ts
function heuristic(aposX, aposY, bposX, bposY, ar, ag, ab, br, bg, bb, colorWeight, spatialWeight) {
  const dx = aposX - bposX;
  const dy = aposY - bposY;
  const spatial = dx * dx + dy * dy;
  const dr = ar - br;
  const dg = ag - bg;
  const db = ab - bb;
  const color = dr * dr + dg * dg + db * db;
  const sp = spatial * spatialWeight;
  return color * colorWeight + sp * sp;
}

// src/core/image.ts
var PI_F32 = f32(Math.PI);
var THREE_F32 = f32(3);
function sinc(t) {
  const a = f32(t * PI_F32);
  if (t === 0)
    return 1;
  return f32(f32(Math.sin(a)) / a);
}
function lanczos3(x) {
  if (Math.abs(x) < THREE_F32) {
    return f32(sinc(x) * sinc(f32(x / THREE_F32)));
  }
  return 0;
}
function sampleVerticalF32(img, newHeight, support, kernel) {
  const { width, height, data } = img;
  const out = new Float32Array(width * newHeight * 3);
  const ratio = f32(height / newHeight);
  const sratio = ratio < 1 ? 1 : ratio;
  const srcSupport = f32(support * sratio);
  const ws = [];
  for (let outy = 0;outy < newHeight; outy++) {
    const inputy0 = f32(f32(outy + 0.5) * ratio);
    let left = Math.floor(f32(inputy0 - srcSupport));
    left = left < 0 ? 0 : left > height - 1 ? height - 1 : left;
    let right = Math.ceil(f32(inputy0 + srcSupport));
    if (right < left + 1)
      right = left + 1;
    if (right > height)
      right = height;
    const inputy = f32(inputy0 - 0.5);
    ws.length = 0;
    let sum = 0;
    for (let i = left;i < right; i++) {
      const w = kernel(f32(f32(i - inputy) / sratio));
      ws.push(w);
      sum = f32(sum + w);
    }
    for (let i = 0;i < ws.length; i++)
      ws[i] = f32(ws[i] / sum);
    for (let x = 0;x < width; x++) {
      let t0 = 0;
      let t1 = 0;
      let t2 = 0;
      for (let i = 0;i < ws.length; i++) {
        const w = ws[i];
        const idx = ((left + i) * width + x) * 3;
        t0 = f32(t0 + f32(data[idx] * w));
        t1 = f32(t1 + f32(data[idx + 1] * w));
        t2 = f32(t2 + f32(data[idx + 2] * w));
      }
      const o = (outy * width + x) * 3;
      out[o] = t0;
      out[o + 1] = t1;
      out[o + 2] = t2;
    }
  }
  return out;
}
function sampleHorizontalToU8(src, width, height, newWidth, support, kernel) {
  const out = new Uint8Array(newWidth * height * 3);
  const ratio = f32(width / newWidth);
  const sratio = ratio < 1 ? 1 : ratio;
  const srcSupport = f32(support * sratio);
  const ws = [];
  for (let outx = 0;outx < newWidth; outx++) {
    const inputx0 = f32(f32(outx + 0.5) * ratio);
    let left = Math.floor(f32(inputx0 - srcSupport));
    left = left < 0 ? 0 : left > width - 1 ? width - 1 : left;
    let right = Math.ceil(f32(inputx0 + srcSupport));
    if (right < left + 1)
      right = left + 1;
    if (right > width)
      right = width;
    const inputx = f32(inputx0 - 0.5);
    ws.length = 0;
    let sum = 0;
    for (let i = left;i < right; i++) {
      const w = kernel(f32(f32(i - inputx) / sratio));
      ws.push(w);
      sum = f32(sum + w);
    }
    for (let i = 0;i < ws.length; i++)
      ws[i] = f32(ws[i] / sum);
    for (let y = 0;y < height; y++) {
      let t0 = 0;
      let t1 = 0;
      let t2 = 0;
      for (let i = 0;i < ws.length; i++) {
        const w = ws[i];
        const idx = (y * width + left + i) * 3;
        t0 = f32(t0 + f32(src[idx] * w));
        t1 = f32(t1 + f32(src[idx + 1] * w));
        t2 = f32(t2 + f32(src[idx + 2] * w));
      }
      const c0 = clamp(t0, 0, 255);
      const c1 = clamp(t1, 0, 255);
      const c2 = clamp(t2, 0, 255);
      const o = (y * newWidth + outx) * 3;
      out[o] = Math.round(c0) & 255;
      out[o + 1] = Math.round(c1) & 255;
      out[o + 2] = Math.round(c2) & 255;
    }
  }
  return { width: newWidth, height, data: out };
}
function resizeLanczos3(img, newWidth, newHeight) {
  if (img.width === 0 || img.height === 0) {
    return { width: newWidth, height: newHeight, data: new Uint8Array(newWidth * newHeight * 3) };
  }
  if (img.width === newWidth && img.height === newHeight) {
    return { width: img.width, height: img.height, data: img.data.slice() };
  }
  const tmp = sampleVerticalF32(img, newHeight, 3, lanczos3);
  return sampleHorizontalToU8(tmp, img.width, newHeight, newWidth, 3, lanczos3);
}
function cropImage(img, x, y, w, h) {
  const out = new Uint8Array(w * h * 3);
  for (let row = 0;row < h; row++) {
    const srcStart = ((y + row) * img.width + x) * 3;
    out.set(img.data.subarray(srcStart, srcStart + w * 3), row * w * 3);
  }
  return { width: w, height: h, data: out };
}
function applyCropScale(img, cs, sidelen) {
  const w = img.width;
  const h = img.height;
  const s = cs.scale < 1 ? 1 : f32(cs.scale);
  const baseSide = f32(Math.min(w, h));
  let cropSide = Math.max(Math.floor(f32(baseSide / s)), 1);
  cropSide = Math.min(cropSide, f32(w), f32(h));
  const maxXOff = Math.max(f32(f32(w) - cropSide), 0);
  const maxYOff = Math.max(f32(f32(h) - cropSide), 0);
  const xn = f32(f32(clamp(cs.x, -1, 1) + 1) * 0.5);
  const yn = f32(f32(clamp(cs.y, -1, 1) + 1) * 0.5);
  const x0 = toU32(Math.floor(f32(xn * maxXOff)));
  const y0 = toU32(Math.floor(f32(yn * maxYOff)));
  const size = toU32(cropSide);
  const cropped = cropImage(img, x0, y0, size, size);
  if (size === sidelen)
    return cropped;
  return resizeLanczos3(cropped, sidelen, sidelen);
}

// src/core/calculate/util.ts
var defaultAssets = null;
function setDefaultAssets(assets) {
  defaultAssets = assets;
}
function getDefaultAssets() {
  if (!defaultAssets)
    throw new Error("default assets not loaded");
  return defaultAssets;
}
function getRawTarget(settings) {
  if (settings.custom_target) {
    const { width, height, data } = settings.custom_target;
    return { width, height, data };
  }
  return getDefaultAssets().target;
}
function loadWeights(source) {
  const weights = new Float64Array(source.width * source.height);
  const { width, height, data } = source;
  for (let i = 0;i < width * height; i++) {
    weights[i] = data[i * 3];
  }
  return weights;
}
function getTarget(settings) {
  const raw = getRawTarget(settings);
  const target = applyCropScale(raw, settings.target_crop_scale, settings.sidelen);
  let weights;
  if (settings.custom_target) {
    weights = new Float64Array(settings.sidelen * settings.sidelen).fill(255);
  } else {
    const targetWeights = applyCropScale(getDefaultAssets().weights, settings.target_crop_scale, settings.sidelen);
    weights = loadWeights(targetWeights);
  }
  return { target, weights };
}
function getImages(source, settings) {
  const src = applyCropScale(source, settings.source_crop_scale, settings.sidelen);
  const sourcePixels = src.data;
  const { target, weights } = getTarget(settings);
  const targetPixels = target.data;
  if (sourcePixels.length !== targetPixels.length) {
    throw new Error("source and target size mismatch");
  }
  return { sourcePixels, targetPixels, weights };
}

// src/core/calculate/genetic.ts
var SWAPS_PER_GENERATION_PER_PIXEL = 128;
var F32_099 = f32(0.99);
function makeNewImg(sourcePixels, assignments, sidelen) {
  const img = new Uint8Array(sidelen * sidelen * 3);
  for (let i = 0;i < assignments.length; i++) {
    const s = assignments[i] * 3;
    const d = i * 3;
    img[d] = sourcePixels[s];
    img[d + 1] = sourcePixels[s + 1];
    img[d + 2] = sourcePixels[s + 2];
  }
  return img;
}
function processGenetic(unprocessed, settings, send) {
  const sourceImg = {
    width: unprocessed.width,
    height: unprocessed.height,
    data: unprocessed.source_img
  };
  const { sourcePixels, targetPixels, weights } = getImages(sourceImg, settings);
  const sidelen = settings.sidelen;
  const n = sidelen * sidelen;
  const srcIdx = new Int32Array(n);
  const h = new Float64Array(n);
  const w = new Int32Array(n);
  for (let i = 0;i < n; i++)
    w[i] = weights[i];
  const srcX = new Uint16Array(n);
  const srcY = new Uint16Array(n);
  const srcR = new Uint8Array(n);
  const srcG = new Uint8Array(n);
  const srcB = new Uint8Array(n);
  for (let i = 0;i < n; i++) {
    srcIdx[i] = i;
    srcX[i] = i % sidelen;
    srcY[i] = i / sidelen | 0;
    srcR[i] = sourcePixels[i * 3];
    srcG[i] = sourcePixels[i * 3 + 1];
    srcB[i] = sourcePixels[i * 3 + 2];
  }
  for (let i = 0;i < n; i++) {
    const x = srcX[i];
    const y = srcY[i];
    const t = i * 3;
    h[i] = heuristic(x, y, x, y, srcR[i], srcG[i], srcB[i], targetPixels[t], targetPixels[t + 1], targetPixels[t + 2], w[i], settings.proximity_importance);
  }
  const rng = Rand.withSeed(12345);
  const swapsPerGeneration = SWAPS_PER_GENERATION_PER_PIXEL * n;
  let maxDist = sidelen;
  const sidelenU16 = sidelen;
  const maxPos = sidelen - 1;
  const prox = settings.proximity_importance;
  for (;; ) {
    let swapsMade = 0;
    let maxDistI = maxDist | 0;
    for (let s = 0;s < swapsPerGeneration; s++) {
      const apos = rng.genRangeU32(0, n) & 65535;
      const ax = apos % sidelenU16;
      const ay = apos / sidelenU16 | 0;
      let bx = ax + rng.genRangeI16(-maxDistI, maxDistI + 1);
      if (bx < 0)
        bx = 0;
      else if (bx > maxPos)
        bx = maxPos;
      let by = ay + rng.genRangeI16(-maxDistI, maxDistI + 1);
      if (by < 0)
        by = 0;
      else if (by > maxPos)
        by = maxPos;
      const bpos = by * sidelen + bx;
      const ta = apos * 3;
      const tb = bpos * 3;
      const aIdx = srcIdx[apos];
      const bIdx = srcIdx[bpos];
      let dx = srcX[aIdx] - bx;
      let dy = srcY[aIdx] - by;
      let spatial = dx * dx + dy * dy;
      let dr = srcR[aIdx] - targetPixels[tb];
      let dg = srcG[aIdx] - targetPixels[tb + 1];
      let db = srcB[aIdx] - targetPixels[tb + 2];
      let sp = spatial * prox;
      const aOnBH = (dr * dr + dg * dg + db * db) * w[bpos] + sp * sp;
      dx = srcX[bIdx] - ax;
      dy = srcY[bIdx] - ay;
      spatial = dx * dx + dy * dy;
      dr = srcR[bIdx] - targetPixels[ta];
      dg = srcG[bIdx] - targetPixels[ta + 1];
      db = srcB[bIdx] - targetPixels[ta + 2];
      sp = spatial * prox;
      const bOnAH = (dr * dr + dg * dg + db * db) * w[apos] + sp * sp;
      const improvementA = h[apos] - bOnAH;
      const improvementB = h[bpos] - aOnBH;
      if (improvementA + improvementB > 0) {
        srcIdx[apos] = bIdx;
        srcIdx[bpos] = aIdx;
        h[apos] = bOnAH;
        h[bpos] = aOnBH;
        swapsMade++;
      }
    }
    if (maxDist < 4 && swapsMade < 10) {
      send({
        type: "done",
        preset: {
          inner: {
            name: unprocessed.name,
            width: sidelen,
            height: sidelen,
            source_img: sourcePixels.slice()
          },
          assignments: Array.from(srcIdx)
        }
      });
      return;
    }
    const data = makeNewImg(sourcePixels, srcIdx, sidelen);
    send({ type: "update_preview", width: sidelen, height: sidelen, data });
    send({ type: "progress", value: f32(1 - f32(f32(maxDist) / f32(sidelen))) });
    maxDist = toU32(Math.max(f32(f32(maxDist) * F32_099), 2));
  }
}

// src/core/calculate/lap.ts
function solveLAP(C, n, m, onProgress) {
  const INF = Infinity;
  const u = new Float64Array(n + 1);
  const v = new Float64Array(m + 1);
  const p = new Int32Array(m + 1);
  const way = new Int32Array(m + 1);
  const minv = new Float64Array(m + 1);
  const used = new Uint8Array(m + 1);
  const partial = new Int32Array(n).fill(-1);
  for (let i = 1;i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    minv.fill(INF);
    used.fill(0);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = INF;
      let j1 = 0;
      const rowBase = (i0 - 1) * m;
      for (let j = 1;j <= m; j++) {
        if (used[j])
          continue;
        const cur = C[rowBase + (j - 1)] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0;j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
    if (onProgress && i % 100 === 0) {
      partial.fill(-1);
      for (let j = 1;j <= m; j++) {
        if (p[j] !== 0)
          partial[p[j] - 1] = j - 1;
      }
      onProgress({ done: i, total: n, partial });
    }
  }
  const a = new Array(n);
  for (let j = 1;j <= m; j++) {
    if (p[j] !== 0)
      a[p[j] - 1] = j - 1;
  }
  return a;
}

// src/core/calculate/optimal.ts
function makeNewImg2(sourcePixels, assignments, sidelen) {
  const img = new Uint8Array(sidelen * sidelen * 3);
  for (let i = 0;i < assignments.length; i++) {
    const s = assignments[i] * 3;
    const d = i * 3;
    img[d] = sourcePixels[s];
    img[d + 1] = sourcePixels[s + 1];
    img[d + 2] = sourcePixels[s + 2];
  }
  return img;
}
function processOptimal(unprocessed, settings, send) {
  const sourceImg = {
    width: unprocessed.width,
    height: unprocessed.height,
    data: unprocessed.source_img
  };
  const { sourcePixels, targetPixels, weights } = getImages(sourceImg, settings);
  const sidelen = settings.sidelen;
  const n = sidelen * sidelen;
  const prox = settings.proximity_importance;
  const C = new Float64Array(n * n);
  for (let row = 0;row < n; row++) {
    const x1 = row % sidelen;
    const y1 = row / sidelen | 0;
    const t = row * 3;
    const w = weights[row];
    const tr = targetPixels[t];
    const tg = targetPixels[t + 1];
    const tb = targetPixels[t + 2];
    const base = row * n;
    for (let col = 0;col < n; col++) {
      const x2 = col % sidelen;
      const y2 = col / sidelen | 0;
      const s = col * 3;
      C[base + col] = heuristic(x1, y1, x2, y2, tr, tg, tb, sourcePixels[s], sourcePixels[s + 1], sourcePixels[s + 2], w, prox);
    }
  }
  const assignments = solveLAP(C, n, n, ({ done, total, partial }) => {
    send({ type: "progress", value: f32(done / total) });
    for (let i = 0;i < partial.length; i++)
      if (partial[i] < 0)
        partial[i] = 0;
    send({
      type: "update_preview",
      width: sidelen,
      height: sidelen,
      data: makeNewImg2(sourcePixels, partial, sidelen)
    });
  });
  send({
    type: "done",
    preset: {
      inner: {
        name: unprocessed.name,
        width: sidelen,
        height: sidelen,
        source_img: sourcePixels.slice()
      },
      assignments
    }
  });
}

// src/core/calculate/mod.ts
function process(unprocessed, settings, send) {
  if (settings.algorithm === "optimal") {
    processOptimal(unprocessed, settings, send);
  } else {
    processGenetic(unprocessed, settings, send);
  }
}

// src/core/png.ts
function u32be(b, o) {
  return (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
}
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
async function inflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"));
  const out = await new Response(stream).arrayBuffer();
  return new Uint8Array(out);
}
var MAX_PNG_PIXELS = 1e8;
var MAX_PNG_DECODED_BYTES = 512 * 1024 * 1024;
var PNG_PASSES = [
  { x0: 0, y0: 0, dx: 8, dy: 8 },
  { x0: 4, y0: 0, dx: 8, dy: 8 },
  { x0: 0, y0: 4, dx: 4, dy: 8 },
  { x0: 2, y0: 0, dx: 4, dy: 4 },
  { x0: 0, y0: 2, dx: 2, dy: 4 },
  { x0: 1, y0: 0, dx: 2, dy: 2 },
  { x0: 0, y0: 1, dx: 1, dy: 2 }
];
function pngChannels(colorType) {
  if (colorType === 0)
    return 1;
  if (colorType === 2)
    return 3;
  if (colorType === 3)
    return 1;
  if (colorType === 4)
    return 2;
  if (colorType === 6)
    return 4;
  throw new Error(`unsupported png color type ${colorType}`);
}
function allowedBitDepths(colorType) {
  if (colorType === 0)
    return [1, 2, 4, 8, 16];
  if (colorType === 3)
    return [1, 2, 4, 8];
  return [8, 16];
}
function unfilterPngRow(raw, offset, rowBytes, prev, bpp) {
  if (offset >= raw.length)
    throw new Error("truncated png image data");
  const filter = raw[offset++];
  if (offset + rowBytes > raw.length)
    throw new Error("truncated png image data");
  const row = new Uint8Array(rowBytes);
  for (let x = 0;x < rowBytes; x++) {
    const v = raw[offset + x];
    const a = x >= bpp ? row[x - bpp] : 0;
    const b = prev ? prev[x] : 0;
    const c = prev && x >= bpp ? prev[x - bpp] : 0;
    let out;
    if (filter === 0)
      out = v;
    else if (filter === 1)
      out = v + a;
    else if (filter === 2)
      out = v + b;
    else if (filter === 3)
      out = v + (a + b >> 1);
    else if (filter === 4)
      out = v + paeth(a, b, c);
    else
      throw new Error(`bad png filter ${filter}`);
    row[x] = out & 255;
  }
  return { row, next: offset + rowBytes };
}
function readPngSample(row, sampleIndex, bitDepth) {
  if (bitDepth === 8)
    return row[sampleIndex];
  if (bitDepth === 16) {
    const idx = sampleIndex * 2;
    return row[idx] << 8 | row[idx + 1];
  }
  const bitPos = sampleIndex * bitDepth;
  const byte = row[bitPos >> 3];
  const shift = 8 - bitDepth - (bitPos & 7);
  return byte >> shift & (1 << bitDepth) - 1;
}
function sampleTo8(value, bitDepth) {
  if (bitDepth === 8)
    return value;
  if (bitDepth === 16)
    return Math.round(value * 255 / 65535);
  const max = (1 << bitDepth) - 1;
  return Math.round(value * 255 / max);
}
async function decodePng(bytes) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8)
    throw new Error("not a png");
  for (let i = 0;i < 8; i++) {
    if (bytes[i] !== sig[i])
      throw new Error("not a png");
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let seenIhdr = false;
  let palette = null;
  let trns = null;
  const idat = [];
  let o = 8;
  while (o + 8 <= bytes.length) {
    const len = u32be(bytes, o);
    if (o + 12 + len > bytes.length)
      throw new Error("truncated png chunk");
    const type = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    const start = o + 8;
    const chunk = bytes.subarray(start, start + len);
    if (type === "IHDR") {
      if (len < 13)
        throw new Error("bad png IHDR");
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
  if (!seenIhdr)
    throw new Error("missing png IHDR");
  if (width <= 0 || height <= 0)
    throw new Error("bad png dimensions");
  if (width * height > MAX_PNG_PIXELS)
    throw new Error("png exceeds max pixel limit");
  if (interlace !== 0 && interlace !== 1)
    throw new Error("bad png interlace method");
  if (!allowedBitDepths(colorType).includes(bitDepth)) {
    throw new Error(`unsupported png bit depth ${bitDepth} for color type ${colorType}`);
  }
  const channels = pngChannels(colorType);
  if (colorType === 3 && !palette)
    throw new Error("missing PLTE");
  const bitsPerPixel = channels * bitDepth;
  const filterBpp = Math.max(1, Math.ceil(bitsPerPixel / 8));
  const passes = interlace === 1 ? PNG_PASSES : [{ x0: 0, y0: 0, dx: 1, dy: 1 }];
  let expectedRawBytes = 0;
  for (const pass of passes) {
    const pw = Math.ceil((width - pass.x0) / pass.dx);
    const ph = Math.ceil((height - pass.y0) / pass.dy);
    if (pw <= 0 || ph <= 0)
      continue;
    const rowBytes = Math.ceil(pw * bitsPerPixel / 8);
    expectedRawBytes += (rowBytes + 1) * ph;
  }
  const estimatedBytes = Math.ceil(width * bitsPerPixel / 8) * height;
  if (estimatedBytes > MAX_PNG_DECODED_BYTES || expectedRawBytes > MAX_PNG_DECODED_BYTES) {
    throw new Error("png exceeds max decoded size");
  }
  let compressedLen = 0;
  for (const part of idat)
    compressedLen += part.length;
  const compressed = new Uint8Array(compressedLen);
  let co = 0;
  for (const part of idat) {
    compressed.set(part, co);
    co += part.length;
  }
  const raw = await inflate(compressed);
  if (raw.length < expectedRawBytes)
    throw new Error("truncated png image data");
  const out = new Uint8Array(width * height * 3);
  let ro = 0;
  for (const pass of passes) {
    const pw = Math.ceil((width - pass.x0) / pass.dx);
    const ph = Math.ceil((height - pass.y0) / pass.dy);
    if (pw <= 0 || ph <= 0)
      continue;
    const rowBytes = Math.ceil(pw * bitsPerPixel / 8);
    let prev = null;
    for (let py = 0;py < ph; py++) {
      const unfiltered = unfilterPngRow(raw, ro, rowBytes, prev, filterBpp);
      ro = unfiltered.next;
      const row = unfiltered.row;
      prev = row;
      const y = pass.y0 + py * pass.dy;
      for (let px = 0;px < pw; px++) {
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
          const p = palette;
          if (idx * 3 + 2 >= p.length)
            throw new Error("png palette index out of range");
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
  return { width, height, data: out };
}

// src/worker.ts
var scope = self;
var assetsReady = null;
function ensureAssets() {
  if (!assetsReady) {
    assetsReady = (async () => {
      const [targetBytes, weightsBytes] = await Promise.all([
        fetch(new URL("assets/target256.png", scope.location.href)).then((r) => r.arrayBuffer()),
        fetch(new URL("assets/weights256.png", scope.location.href)).then((r) => r.arrayBuffer())
      ]);
      const target = await decodePng(new Uint8Array(targetBytes));
      const weights = await decodePng(new Uint8Array(weightsBytes));
      setDefaultAssets({ target, weights });
    })();
  }
  return assetsReady;
}
scope.onmessage = async (e) => {
  const req = e.data;
  try {
    if (!req || req.type !== "process") {
      scope.postMessage({ type: "error", message: "bad req" });
      return;
    }
    await ensureAssets();
    const send = (msg) => scope.postMessage(msg);
    try {
      process(req.source, req.settings, send);
    } catch (err) {
      send({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
  } catch (err) {
    scope.postMessage({
      type: "error",
      message: err instanceof Error ? err.message : String(err)
    });
  }
};
