import { f32, toU32 } from "../f32.ts";
import { Rand } from "../frand.ts";
import type { UnprocessedPreset } from "../preset.ts";
import type { ProgressMsg } from "./messages.ts";
import { heuristic } from "./heuristic.ts";
import type { GenerationSettings } from "./util.ts";
import { getImages, getTargetPhoto } from "./util.ts";

export const SWAPS_PER_GENERATION_PER_PIXEL = 128;
const F32_099 = f32(0.99);

function makeNewImg(
  sourcePixels: Uint8Array,
  assignments: Int32Array,
  sidelen: number,
): Uint8Array {
  const img = new Uint8Array(sidelen * sidelen * 3);
  for (let i = 0; i < assignments.length; i++) {
    const s = assignments[i] * 3;
    const d = i * 3;
    img[d] = sourcePixels[s];
    img[d + 1] = sourcePixels[s + 1];
    img[d + 2] = sourcePixels[s + 2];
  }
  return img;
}

export function processGenetic(
  unprocessed: UnprocessedPreset,
  settings: GenerationSettings,
  send: (msg: ProgressMsg) => void,
): void {
  const sourceImg = {
    width: unprocessed.width,
    height: unprocessed.height,
    data: unprocessed.source_img,
  };
  const { sourcePixels, targetPixels, weights } = getImages(sourceImg, settings);
  const sidelen = settings.sidelen;
  const n = sidelen * sidelen;
  const targetPhoto = getTargetPhoto(settings);

  // Each cell only needs to know which source pixel it currently holds.
  const srcIdx = new Int32Array(n);
  const h = new Float64Array(n);
  const srcX = new Uint16Array(n);
  const srcY = new Uint16Array(n);
  const srcR = new Uint8Array(n);
  const srcG = new Uint8Array(n);
  const srcB = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    srcIdx[i] = i;
    srcX[i] = i % sidelen;
    srcY[i] = (i / sidelen) | 0;
    srcR[i] = sourcePixels[i * 3];
    srcG[i] = sourcePixels[i * 3 + 1];
    srcB[i] = sourcePixels[i * 3 + 2];
  }
  for (let i = 0; i < n; i++) {
    const x = srcX[i];
    const y = srcY[i];
    const t = i * 3;
    h[i] = heuristic(
      x,
      y,
      x,
      y,
      srcR[i],
      srcG[i],
      srcB[i],
      targetPixels[t],
      targetPixels[t + 1],
      targetPixels[t + 2],
      weights[i],
      settings.proximity_importance,
    );
  }

  const rng = Rand.withSeed(12345);
  const swapsPerGeneration = SWAPS_PER_GENERATION_PER_PIXEL * n;
  let maxDist = sidelen;
  const sidelenU16 = sidelen;
  const maxPos = sidelen - 1;
  const prox = settings.proximity_importance;

  for (;;) {
    let swapsMade = 0;
    let maxDistI = maxDist | 0;
    for (let s = 0; s < swapsPerGeneration; s++) {
      const apos = rng.genRangeU32(0, n) & 0xffff;
      const ax = apos % sidelenU16;
      const ay = (apos / sidelenU16) | 0;
      let bx = ax + rng.genRangeI16(-maxDistI, maxDistI + 1);
      if (bx < 0) bx = 0;
      else if (bx > maxPos) bx = maxPos;
      let by = ay + rng.genRangeI16(-maxDistI, maxDistI + 1);
      if (by < 0) by = 0;
      else if (by > maxPos) by = maxPos;
      const bpos = by * sidelen + bx;

      const ta = apos * 3;
      const tb = bpos * 3;
      const aIdx = srcIdx[apos];
      const bIdx = srcIdx[bpos];
      const aOnBH = heuristic(
        srcX[aIdx],
        srcY[aIdx],
        bx,
        by,
        srcR[aIdx],
        srcG[aIdx],
        srcB[aIdx],
        targetPixels[tb],
        targetPixels[tb + 1],
        targetPixels[tb + 2],
        weights[bpos],
        prox,
      );
      const bOnAH = heuristic(
        srcX[bIdx],
        srcY[bIdx],
        ax,
        ay,
        srcR[bIdx],
        srcG[bIdx],
        srcB[bIdx],
        targetPixels[ta],
        targetPixels[ta + 1],
        targetPixels[ta + 2],
        weights[apos],
        prox,
      );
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
            source_img: sourcePixels.slice(),
          },
          assignments: Array.from(srcIdx),
          target_photo: {
            width: targetPhoto.width,
            height: targetPhoto.height,
            source_img: targetPhoto.data.slice(),
          },
        },
      });
      return;
    }

    const data = makeNewImg(sourcePixels, srcIdx, sidelen);
    send({ type: "update_preview", width: sidelen, height: sidelen, data });
    send({ type: "progress", value: f32(1.0 - f32(f32(maxDist) / f32(sidelen))) });

    maxDist = toU32(Math.max(f32(f32(maxDist) * F32_099), 2.0));
  }
}
