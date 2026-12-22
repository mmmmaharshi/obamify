import { f32 } from "../f32.ts";
import type { UnprocessedPreset } from "../preset.ts";
import { heuristic } from "./heuristic.ts";
import { solveLAP } from "./lap.ts";
import type { ProgressMsg } from "./messages.ts";
import type { GenerationSettings } from "./util.ts";
import { getImages } from "./util.ts";

function makeNewImg(
  sourcePixels: Uint8Array,
  assignments: ArrayLike<number>,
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

// Optimal assignment. The exact Hungarian/JV solver runs on a precomputed
// Float64 cost matrix; the result is the same optimum as the bigint
// Kuhn-Munkres port, far faster.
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

  // C[targetCell][sourceCell], same value the heuristic gives per pair.
  const C = new Float64Array(n * n);
  for (let row = 0; row < n; row++) {
    const x1 = row % sidelen;
    const y1 = (row / sidelen) | 0;
    const t = row * 3;
    const w = weights[row];
    const tr = targetPixels[t];
    const tg = targetPixels[t + 1];
    const tb = targetPixels[t + 2];
    const base = row * n;
    for (let col = 0; col < n; col++) {
      const x2 = col % sidelen;
      const y2 = (col / sidelen) | 0;
      const s = col * 3;
      C[base + col] = heuristic(
        x1,
        y1,
        x2,
        y2,
        tr,
        tg,
        tb,
        sourcePixels[s],
        sourcePixels[s + 1],
        sourcePixels[s + 2],
        w,
        prox,
      );
    }
  }

  const assignments = solveLAP(C, n, n, ({ done, total, partial }) => {
    send({ type: "progress", value: f32(done / total) });
    for (let i = 0; i < partial.length; i++) if (partial[i] < 0) partial[i] = 0;
    send({
      type: "update_preview",
      width: sidelen,
      height: sidelen,
      data: makeNewImg(sourcePixels, partial, sidelen),
    });
  });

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
    },
  });
}
