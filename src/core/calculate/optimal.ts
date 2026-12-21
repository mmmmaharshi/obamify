import { f32 } from "../f32.ts";
import type { UnprocessedPreset } from "../preset.ts";
import { heuristic } from "./heuristic.ts";
import type { ProgressMsg } from "./messages.ts";
import type { GenerationSettings } from "./util.ts";
import { getImages, getTargetPhoto } from "./util.ts";

const I64_MAX = 9223372036854775807n;

function makeNewImg(
  sourcePixels: Uint8Array,
  assignments: number[],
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

// Port of the inlined pathfinding::kuhn_munkres in process_optimal.
export function processOptimal(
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
  const prox = settings.proximity_importance;
  const targetPhoto = getTargetPhoto(settings);

  const at = (row: number, col: number): bigint => {
    const x1 = row % sidelen;
    const y1 = (row / sidelen) | 0;
    const x2 = col % sidelen;
    const y2 = (col / sidelen) | 0;
    const t = row * 3;
    const s = col * 3;
    const val = heuristic(
      x1,
      y1,
      x2,
      y2,
      targetPixels[t],
      targetPixels[t + 1],
      targetPixels[t + 2],
      sourcePixels[s],
      sourcePixels[s + 1],
      sourcePixels[s + 2],
      Number(weights[row]),
      prox,
    );
    return -BigInt(val);
  };

  const nx = n;
  const ny = n;
  if (nx > ny) throw new Error("number of rows must not be larger than number of columns");

  const xy: (number | null)[] = new Array(nx).fill(null);
  const yx: (number | null)[] = new Array(ny).fill(null);
  const lx: bigint[] = new Array(nx);
  for (let row = 0; row < nx; row++) {
    let best = at(row, 0);
    for (let col = 1; col < ny; col++) {
      const v = at(row, col);
      if (v > best) best = v;
    }
    lx[row] = best;
  }
  const ly: bigint[] = new Array(ny).fill(0n);
  const s = new Set<number>();
  const alternating: (number | null)[] = new Array(ny).fill(null);
  const slack: bigint[] = new Array(ny).fill(0n);
  const slackx: number[] = new Array(ny).fill(0);

  for (let root = 0; root < nx; root++) {
    alternating.fill(null);
    let y: number | null;
    {
      s.clear();
      s.add(root);
      for (let yy = 0; yy < ny; yy++) {
        slack[yy] = lx[root] + ly[yy] - at(root, yy);
      }
      slackx.fill(root);
      for (;;) {
        let delta = I64_MAX;
        let x = 0;
        let yyFound = 0;
        for (let yy = 0; yy < ny; yy++) {
          if (alternating[yy] === null && slack[yy] < delta) {
            delta = slack[yy];
            x = slackx[yy];
            yyFound = yy;
          }
        }
        const y2 = yyFound;
        if (delta > 0n) {
          for (const xx of s) {
            lx[xx] -= delta;
          }
          for (let yy = 0; yy < ny; yy++) {
            if (alternating[yy] !== null) {
              ly[yy] += delta;
            } else {
              slack[yy] -= delta;
            }
          }
        }
        alternating[y2] = x;
        if (yx[y2] === null) {
          y = y2;
          break;
        }
        const x2 = yx[y2]!;
        s.add(x2);
        for (let yy = 0; yy < ny; yy++) {
          if (alternating[yy] === null) {
            const alternateSlack = lx[x2] + ly[yy] - at(x2, yy);
            if (slack[yy] > alternateSlack) {
              slack[yy] = alternateSlack;
              slackx[yy] = x2;
            }
          }
        }
      }
    }
    while (y !== null) {
      const x = alternating[y]!;
      const prec = xy[x];
      yx[y] = x;
      xy[x] = y;
      y = prec;
    }
    if (root % 100 === 0) {
      send({ type: "progress", value: f32(root / nx) });
      const assignments = xy.map((a) => (a === null ? 0 : a));
      send({
        type: "update_preview",
        width: sidelen,
        height: sidelen,
        data: makeNewImg(sourcePixels, assignments, sidelen),
      });
    }
  }

  const assignments = xy.map((a) => a!);
  send({
    type: "done",
    preset: {
      inner: {
        name: unprocessed.name,
        width: sidelen,
        height: sidelen,
        source_img: sourcePixels.slice(),
      },
      assignments,
      target_photo: {
        width: targetPhoto.width,
        height: targetPhoto.height,
        source_img: targetPhoto.data.slice(),
      },
    },
  });
}
