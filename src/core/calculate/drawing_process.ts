import { f32, toU32 } from "../f32.ts";
import { Rand } from "../frand.ts";
import type { SeedColor } from "../../app/morph_sim.ts";
import type { UnprocessedPreset } from "../preset.ts";
import { heuristic } from "./heuristic.ts";
import type { ProgressMsg } from "./messages.ts";
import type { GenerationSettings } from "./util.ts";
import { getImages } from "./util.ts";

export const DRAWING_CANVAS_SIZE = 128;
export const STROKE_REWARD = -10000000000;

export interface PixelData {
  stroke_id: number;
  last_edited: number;
}

export function initPixelData(frameCount: number): PixelData[] {
  return Array.from({ length: DRAWING_CANVAS_SIZE * DRAWING_CANVAS_SIZE }, () => ({
    stroke_id: 0,
    last_edited: frameCount,
  }));
}

function toU8Sat(x: number): number {
  if (!(x > 0)) return 0;
  if (x >= 255) return 255;
  return Math.trunc(x) & 0xff;
}

function colorByte(rgba: [number, number, number, number], channel: number): number {
  return toU8Sat(f32(f32(rgba[channel]) * f32(256.0)));
}

function maxDist(age: number): number {
  const exp = Math.trunc(age / 30);
  const value = f32(f32(DRAWING_CANVAS_SIZE / 4) * f32(Math.pow(f32(0.99), exp)));
  return toU32(Math.round(value));
}

export function strokeReward(
  newPos: number,
  oldPos: number,
  pixelData: PixelData[],
  srcX: Uint16Array,
  srcY: Uint16Array,
  frameCount: number,
): number {
  const x = newPos % DRAWING_CANVAS_SIZE;
  const y = (newPos / DRAWING_CANVAS_SIZE) | 0;
  const data =
    pixelData[srcX[oldPos] + srcY[oldPos] * DRAWING_CANVAS_SIZE];
  const strokeId = data.stroke_id;
  void frameCount - data.last_edited;

  const offsets: [number, number][] = [
    [0, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
  ];
  for (const [dx, dy] of offsets) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= DRAWING_CANVAS_SIZE || ny < 0 || ny >= DRAWING_CANVAS_SIZE) {
      continue;
    }
    const npos = ny * DRAWING_CANVAS_SIZE + nx;
    if (
      pixelData[srcX[npos] + srcY[npos] * DRAWING_CANVAS_SIZE].stroke_id === strokeId
    ) {
      return STROKE_REWARD;
    }
  }
  return 0;
}

export class DrawingSimulation {
  private settings: GenerationSettings;
  private send: (msg: ProgressMsg) => void;
  private getColors: () => SeedColor[];
  private getPixelData: () => PixelData[];
  private frameCount: number;
  private isCancelled: () => boolean;
  private srcX: Uint16Array;
  private srcY: Uint16Array;
  private h: Float64Array;
  private targetPixels: Uint8Array;
  private weights: Float64Array;
  private rng: Rand;
  private n: number;
  private swapsPerGeneration: number;
  private colorSnapshot: SeedColor[] = [];
  private pixelDataSnapshot: PixelData[] = [];
  private stepActive = false;
  private stepIndex = 0;
  private stepSwapsMade = 0;

  constructor(
    source: UnprocessedPreset,
    settings: GenerationSettings,
    send: (msg: ProgressMsg) => void,
    getColors: () => SeedColor[],
    getPixelData: () => PixelData[],
    frameCount: number,
    isCancelled: () => boolean,
  ) {
    this.settings = settings;
    this.send = send;
    this.getColors = getColors;
    this.getPixelData = getPixelData;
    this.frameCount = frameCount;
    this.isCancelled = isCancelled;
    const sourceImg = {
      width: source.width,
      height: source.height,
      data: source.source_img,
    };
    const { targetPixels, weights } = getImages(sourceImg, settings);
    this.targetPixels = targetPixels;
    this.weights = weights;
    const sidelen = settings.sidelen;
    this.n = sidelen * sidelen;
    this.srcX = new Uint16Array(this.n);
    this.srcY = new Uint16Array(this.n);
    this.h = new Float64Array(this.n);
    const readColors = this.cloneColors();
    const prox = settings.proximity_importance;
    for (let i = 0; i < this.n; i++) {
      const x = i % sidelen;
      const y = (i / sidelen) | 0;
      this.srcX[i] = x;
      this.srcY[i] = y;
      this.h[i] =
        this.calcDrawingHeuristic(i, x, y, targetPixels[i * 3], targetPixels[i * 3 + 1], targetPixels[i * 3 + 2], weights[i], readColors, prox) +
        STROKE_REWARD;
    }
    this.rng = Rand.withSeed(12345);
    this.swapsPerGeneration = 128 * this.n;
  }

  private cloneColors(): SeedColor[] {
    return this.getColors().map((c) => ({
      rgba: [c.rgba[0], c.rgba[1], c.rgba[2], c.rgba[3]] as [number, number, number, number],
    }));
  }

  private calcDrawingHeuristic(
    pixelIndex: number,
    targetX: number,
    targetY: number,
    tr: number,
    tg: number,
    tb: number,
    weight: number,
    colors: SeedColor[],
    proximity: number,
  ): number {
    const sx = this.srcX[pixelIndex];
    const sy = this.srcY[pixelIndex];
    const rgba = colors[sy * DRAWING_CANVAS_SIZE + sx].rgba;
    return heuristic(
      sx,
      sy,
      targetX,
      targetY,
      colorByte(rgba, 0),
      colorByte(rgba, 1),
      colorByte(rgba, 2),
      tr,
      tg,
      tb,
      weight,
      proximity,
    );
  }

  private beginStep(): void {
    this.colorSnapshot = this.cloneColors();
    this.pixelDataSnapshot = this.getPixelData().map((p) => ({
      stroke_id: p.stroke_id,
      last_edited: p.last_edited,
    }));
    this.stepIndex = 0;
    this.stepSwapsMade = 0;
    this.stepActive = true;
  }

  // Runs up to maxSwaps swaps of the current generation. Returns true when the
  // generation is complete and progress has been sent. This lets the browser UI
  // yield between chunks so drawing mode stays responsive.
  advance(maxSwaps: number): boolean {
    if (!this.stepActive) this.beginStep();
    const colors = this.colorSnapshot;
    const pixelData = this.pixelDataSnapshot;
    const settings = this.settings;
    const sidelen = settings.sidelen;
    const sidelenU16 = sidelen;
    const maxPos = sidelen - 1;
    const prox = settings.proximity_importance;
    const srcX = this.srcX;
    const srcY = this.srcY;
    const h = this.h;
    const targetPixels = this.targetPixels;
    const weights = this.weights;
    const rng = this.rng;
    const end = Math.min(this.swapsPerGeneration, this.stepIndex + Math.max(1, maxSwaps));

    for (let s = this.stepIndex; s < end; s++) {
      const aposBig = rng.genRangeU64(0n, BigInt(this.n));
      const apos = Number(aposBig) & 0xffff;
      const ax = apos % sidelenU16;
      const ay = (apos / sidelenU16) | 0;
      const lastA = pixelData[apos].last_edited;
      const maxDistA = maxDist(Math.max(0, this.frameCount - lastA));
      let bx = ax + rng.genRangeI16(-maxDistA, maxDistA + 1);
      if (bx < 0) bx = 0;
      else if (bx > maxPos) bx = maxPos;
      let by = ay + rng.genRangeI16(-maxDistA, maxDistA + 1);
      if (by < 0) by = 0;
      else if (by > maxPos) by = maxPos;
      const bpos = by * sidelen + bx;

      const lastB = pixelData[bpos].last_edited;
      const maxDistB = maxDist(Math.max(0, this.frameCount - lastB));
      if (Math.abs(bx - ax) > maxDistB || Math.abs(by - ay) > maxDistB) {
        continue;
      }

      const ta = apos * 3;
      const tb = bpos * 3;
      const aOnBH =
        this.calcDrawingHeuristic(
          apos,
          bx,
          by,
          targetPixels[tb],
          targetPixels[tb + 1],
          targetPixels[tb + 2],
          weights[bpos],
          colors,
          prox,
        ) +
        strokeReward(bpos, apos, pixelData, srcX, srcY, this.frameCount);
      const bOnAH =
        this.calcDrawingHeuristic(
          bpos,
          ax,
          ay,
          targetPixels[ta],
          targetPixels[ta + 1],
          targetPixels[ta + 2],
          weights[apos],
          colors,
          prox,
        ) +
        strokeReward(apos, bpos, pixelData, srcX, srcY, this.frameCount);

      const improvementA = h[apos] - bOnAH;
      const improvementB = h[bpos] - aOnBH;
      if (improvementA + improvementB > 0) {
        const tx = srcX[apos];
        const ty = srcY[apos];
        srcX[apos] = srcX[bpos];
        srcY[apos] = srcY[bpos];
        srcX[bpos] = tx;
        srcY[bpos] = ty;
        h[apos] = bOnAH;
        h[bpos] = aOnBH;
        this.stepSwapsMade++;
      }
    }
    this.stepIndex = end;
    if (this.stepIndex >= this.swapsPerGeneration) {
      if (this.stepSwapsMade > 0) {
        const assignments = new Array<number>(this.n);
        for (let i = 0; i < this.n; i++) {
          assignments[i] = srcY[i] * sidelen + srcX[i];
        }
        this.send({ type: "update_assignments", assignments });
      }
      if (this.isCancelled()) {
        this.send({ type: "cancelled" });
      }
      this.stepActive = false;
      return true;
    }
    return false;
  }

  step(): void {
    this.beginStep();
    this.advance(this.swapsPerGeneration);
  }

  run(): void {
    for (;;) {
      this.step();
      if (this.isCancelled()) return;
    }
  }
}

export function drawingProcessGenetic(
  source: UnprocessedPreset,
  settings: GenerationSettings,
  send: (msg: ProgressMsg) => void,
  getColors: () => SeedColor[],
  getPixelData: () => PixelData[],
  frameCount: number,
  isCancelled: () => boolean,
): void {
  new DrawingSimulation(
    source,
    settings,
    send,
    getColors,
    getPixelData,
    frameCount,
    isCancelled,
  ).run();
}
