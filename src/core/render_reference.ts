// CPU reference implementation of the renderer's WGSL/GLSL JFA + shade pipeline.
// Used to verify WebGL rendering deterministically from Bun tests.

export interface RefSeedPos {
  x: number;
  y: number;
}

export interface RefSeedColor {
  rgba: [number, number, number, number];
}

const INVALID_ID = 0xffffffff;

function dist2(x1: number, y1: number, x2: number, y2: number): number {
  const dx = Math.fround(x1 - x2);
  const dy = Math.fround(y1 - y2);
  return Math.fround(Math.fround(dx * dx) + Math.fround(dy * dy));
}

export function renderReference(
  width: number,
  height: number,
  seeds: RefSeedPos[],
  colors: RefSeedColor[],
): Uint8Array {
  const n = width * height;
  const idsA = new Uint32Array(n).fill(INVALID_ID);
  const idsB = new Uint32Array(n).fill(INVALID_ID);

  // Seed splat points: fragment at floor(p + 0.5).
  for (let i = 0; i < seeds.length; i++) {
    const px = Math.floor(seeds[i].x + 0.5);
    const py = Math.floor(seeds[i].y + 0.5);
    if (px >= 0 && py >= 0 && px < width && py < height) {
      idsA[py * width + px] = i;
    }
  }

  const maxDim = Math.max(width, height);
  let step = 1;
  while (step < maxDim) step <<= 1;
  step >>= 1;
  let flip = false;
  const offsets = (s: number) => [
    [s, 0],
    [-s, 0],
    [0, s],
    [0, -s],
    [s, s],
    [s, -s],
    [-s, s],
    [-s, -s],
  ];
  while (step >= 1) {
    const src = flip ? idsB : idsA;
    const dst = flip ? idsA : idsB;
    const offs = offsets(step);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        let bestId = src[idx];
        let bestD2 = bestId === INVALID_ID ? 1e30 : dist2(x, y, seeds[bestId].x, seeds[bestId].y);
        for (const [dx, dy] of offs) {
          const qx = x + dx;
          const qy = y + dy;
          if (qx < 0 || qy < 0 || qx >= width || qy >= height) continue;
          const cand = src[qy * width + qx];
          if (cand === INVALID_ID) continue;
          const d2 = dist2(x, y, seeds[cand].x, seeds[cand].y);
          if (d2 < bestD2) {
            bestD2 = d2;
            bestId = cand;
          }
        }
        dst[idx] = bestId;
      }
    }
    flip = !flip;
    step >>= 1;
  }

  const ids = flip ? idsB : idsA;
  const out = new Uint8Array(n * 4);
  const clampByte = (v: number) => {
    const x = v < 0 ? 0 : v > 1 ? 1 : v;
    return Math.round(x * 255) & 0xff;
  };
  for (let i = 0; i < n; i++) {
    const id = ids[i];
    if (id === INVALID_ID) {
      out[i * 4] = 0;
      out[i * 4 + 1] = 0;
      out[i * 4 + 2] = 0;
      out[i * 4 + 3] = 255;
    } else {
      const rgba = colors[id].rgba;
      out[i * 4] = clampByte(rgba[0]);
      out[i * 4 + 1] = clampByte(rgba[1]);
      out[i * 4 + 2] = clampByte(rgba[2]);
      out[i * 4 + 3] = clampByte(rgba[3]);
    }
  }
  return out;
}
