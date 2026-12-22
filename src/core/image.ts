import { f32, clamp, toU32 } from "./f32.ts";
import type { RgbImage } from "./png.ts";

export interface CropScale {
  x: number;
  y: number;
  scale: number;
}

export function identityCropScale(): CropScale {
  return { x: 0.0, y: 0.0, scale: 1.0 };
}

const PI_F32 = f32(Math.PI);
const THREE_F32 = f32(3.0);

function sinc(t: number): number {
  const a = f32(t * PI_F32);
  if (t === 0.0) return 1.0;
  return f32(f32(Math.sin(a)) / a);
}

function lanczos3(x: number): number {
  if (Math.abs(x) < THREE_F32) {
    return f32(sinc(x) * sinc(f32(x / THREE_F32)));
  }
  return 0.0;
}

function gaussianSigma(sigma: number): (x: number) => number {
  const s = f32(sigma);
  const norm = f32(f32(Math.sqrt(f32(f32(2.0) * PI_F32))) * s);
  const denom = f32(f32(2.0) * f32(s * s));
  return (x: number) => {
    const xx = f32(x * x);
    const e = f32(Math.exp(f32(-xx / denom)));
    return f32(f32(1.0 / norm) * e);
  };
}

function sampleVerticalF32(
  img: RgbImage,
  newHeight: number,
  support: number,
  kernel: (x: number) => number,
): Float32Array {
  const { width, height, data } = img;
  const out = new Float32Array(width * newHeight * 3);
  const ratio = f32(height / newHeight);
  const sratio = ratio < 1.0 ? 1.0 : ratio;
  const srcSupport = f32(support * sratio);
  const ws: number[] = [];
  for (let outy = 0; outy < newHeight; outy++) {
    const inputy0 = f32(f32(outy + 0.5) * ratio);
    let left = Math.floor(f32(inputy0 - srcSupport));
    left = left < 0 ? 0 : left > height - 1 ? height - 1 : left;
    let right = Math.ceil(f32(inputy0 + srcSupport));
    if (right < left + 1) right = left + 1;
    if (right > height) right = height;
    const inputy = f32(inputy0 - 0.5);
    ws.length = 0;
    let sum = 0.0;
    for (let i = left; i < right; i++) {
      const w = kernel(f32(f32(i - inputy) / sratio));
      ws.push(w);
      sum = f32(sum + w);
    }
    for (let i = 0; i < ws.length; i++) ws[i] = f32(ws[i] / sum);
    for (let x = 0; x < width; x++) {
      let t0 = 0.0;
      let t1 = 0.0;
      let t2 = 0.0;
      for (let i = 0; i < ws.length; i++) {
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

function sampleHorizontalToU8(
  src: Float32Array,
  width: number,
  height: number,
  newWidth: number,
  support: number,
  kernel: (x: number) => number,
): RgbImage {
  const out = new Uint8Array(newWidth * height * 3);
  const ratio = f32(width / newWidth);
  const sratio = ratio < 1.0 ? 1.0 : ratio;
  const srcSupport = f32(support * sratio);
  const ws: number[] = [];
  for (let outx = 0; outx < newWidth; outx++) {
    const inputx0 = f32(f32(outx + 0.5) * ratio);
    let left = Math.floor(f32(inputx0 - srcSupport));
    left = left < 0 ? 0 : left > width - 1 ? width - 1 : left;
    let right = Math.ceil(f32(inputx0 + srcSupport));
    if (right < left + 1) right = left + 1;
    if (right > width) right = width;
    const inputx = f32(inputx0 - 0.5);
    ws.length = 0;
    let sum = 0.0;
    for (let i = left; i < right; i++) {
      const w = kernel(f32(f32(i - inputx) / sratio));
      ws.push(w);
      sum = f32(sum + w);
    }
    for (let i = 0; i < ws.length; i++) ws[i] = f32(ws[i] / sum);
    for (let y = 0; y < height; y++) {
      let t0 = 0.0;
      let t1 = 0.0;
      let t2 = 0.0;
      for (let i = 0; i < ws.length; i++) {
        const w = ws[i];
        const idx = (y * width + left + i) * 3;
        t0 = f32(t0 + f32(src[idx] * w));
        t1 = f32(t1 + f32(src[idx + 1] * w));
        t2 = f32(t2 + f32(src[idx + 2] * w));
      }
      const c0 = clamp(t0, 0.0, 255.0);
      const c1 = clamp(t1, 0.0, 255.0);
      const c2 = clamp(t2, 0.0, 255.0);
      const o = (y * newWidth + outx) * 3;
      out[o] = Math.round(c0) & 0xff;
      out[o + 1] = Math.round(c1) & 0xff;
      out[o + 2] = Math.round(c2) & 0xff;
    }
  }
  return { width: newWidth, height, data: out };
}

export function resizeLanczos3(img: RgbImage, newWidth: number, newHeight: number): RgbImage {
  if (img.width === 0 || img.height === 0) {
    return { width: newWidth, height: newHeight, data: new Uint8Array(newWidth * newHeight * 3) };
  }
  if (img.width === newWidth && img.height === newHeight) {
    return { width: img.width, height: img.height, data: img.data.slice() };
  }
  const tmp = sampleVerticalF32(img, newHeight, 3.0, lanczos3);
  return sampleHorizontalToU8(tmp, img.width, newHeight, newWidth, 3.0, lanczos3);
}

export function blurImage(img: RgbImage, sigma: number): RgbImage {
  const s = sigma <= 0.0 ? 1.0 : f32(sigma);
  const kernel = gaussianSigma(s);
  const tmp = sampleVerticalF32(img, img.height, f32(2.0 * s), kernel);
  return sampleHorizontalToU8(tmp, img.width, img.height, img.width, f32(2.0 * s), kernel);
}

export function cropImage(
  img: RgbImage,
  x: number,
  y: number,
  w: number,
  h: number,
): RgbImage {
  const out = new Uint8Array(w * h * 3);
  for (let row = 0; row < h; row++) {
    const srcStart = ((y + row) * img.width + x) * 3;
    out.set(img.data.subarray(srcStart, srcStart + w * 3), row * w * 3);
  }
  return { width: w, height: h, data: out };
}

export function applyCropScale(img: RgbImage, cs: CropScale, sidelen: number): RgbImage {
  const w = img.width;
  const h = img.height;
  const s = cs.scale < 1.0 ? 1.0 : f32(cs.scale);
  const baseSide = f32(Math.min(w, h));
  let cropSide = Math.max(Math.floor(f32(baseSide / s)), 1.0);
  cropSide = Math.min(cropSide, f32(w), f32(h));
  const maxXOff = Math.max(f32(f32(w) - cropSide), 0.0);
  const maxYOff = Math.max(f32(f32(h) - cropSide), 0.0);
  const xn = f32(f32(clamp(cs.x, -1.0, 1.0) + 1.0) * 0.5);
  const yn = f32(f32(clamp(cs.y, -1.0, 1.0) + 1.0) * 0.5);
  const x0 = toU32(Math.floor(f32(xn * maxXOff)));
  const y0 = toU32(Math.floor(f32(yn * maxYOff)));
  const size = toU32(cropSide);
  const cropped = cropImage(img, x0, y0, size, size);
  if (size === sidelen) return cropped;
  return resizeLanczos3(cropped, sidelen, sidelen);
}

export function ensureReasonableSize(img: RgbImage): RgbImage {
  const maxSide = 512;
  const w = img.width;
  const h = img.height;
  if (w <= maxSide && h <= maxSide) return img;
  const scale = Math.min(f32(maxSide / w), f32(maxSide / h));
  const newW = toU32(Math.round(f32(f32(w) * scale)));
  const newH = toU32(Math.round(f32(f32(h) * scale)));
  return resizeLanczos3(img, newW, newH);
}

export function blendRgbImages(a: RgbImage, b: RgbImage, alpha: number): RgbImage {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error("Images must have same dimensions");
  }
  const w = a.width;
  const h = a.height;
  const k = f32(clamp(alpha, 0.0, 1.0));
  const sigma = f32(1.5);
  const aBlur = blurImage(a, sigma);
  const bBlur = blurImage(b, sigma);
  const out = new Uint8Array(w * h * 3);
  const half = f32(0.5);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) {
        const pa = a.data[idx + c];
        const pb = b.data[idx + c];
        const ga = aBlur.data[idx + c];
        const gb = bBlur.data[idx + c];
        const l = f32(half * f32(ga + gb));
        const ha = f32(pa - ga);
        const hb = f32(pb - gb);
        const r = f32(l + f32(k * f32(ha + hb)));
        out[idx + c] = Math.round(clamp(r, 0.0, 255.0)) & 0xff;
      }
    }
  }
  return { width: w, height: h, data: out };
}
