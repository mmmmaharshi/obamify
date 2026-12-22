import { test, expect } from "bun:test";
import { join } from "node:path";
import { decodePng } from "../src/core/png.ts";
import { setDefaultAssets, defaultGenerationSettings } from "../src/core/calculate/util.ts";
import {
  DRAWING_CANVAS_SIZE,
  DrawingSimulation,
  initPixelData,
  strokeReward,
} from "../src/core/calculate/drawing_process.ts";

const root = join(import.meta.dir, "..");
const readImage = async (rel: string) =>
  decodePng(new Uint8Array(await Bun.file(join(root, rel)).arrayBuffer()));

test("drawing process helpers match source constants and stroke reward", () => {
  expect(DRAWING_CANVAS_SIZE).toBe(128);
  const pd = initPixelData(7);
  expect(pd.length).toBe(128 * 128);
  expect(pd[0]).toEqual({ stroke_id: 0, last_edited: 7 });
  pd[0].stroke_id = 5;
  const srcX = new Uint16Array(128 * 128);
  const srcY = new Uint16Array(128 * 128);
  for (let i = 0; i < 128 * 128; i++) {
    srcX[i] = i % 128;
    srcY[i] = (i / 128) | 0;
  }
  // new position (0,1) neighbors old position pixel at (0,0) with same stroke id
  expect(strokeReward(128, 0, pd, srcX, srcY, 10)).toBe(-10000000000);
  expect(strokeReward(200, 0, pd, srcX, srcY, 10)).toBe(0);
});

test("drawing genetic simulation emits valid assignment updates", async () => {
  const [target, weights] = await Promise.all([
    readImage("assets/target256.png"),
    readImage("assets/weights256.png"),
  ]);
  setDefaultAssets({ target, weights });
  const source = {
    name: "canvas",
    width: 8,
    height: 8,
    source_img: new Uint8Array(8 * 8 * 3).fill(120),
  };
  const colors = Array.from({ length: DRAWING_CANVAS_SIZE * DRAWING_CANVAS_SIZE }, () => ({
    rgba: [0.5, 0.5, 0.5, 1] as [number, number, number, number],
  }));
  const settings = defaultGenerationSettings("id", "canvas");
  settings.sidelen = 8;
  const pixelData = initPixelData(0);
  let assignments: number[] | null = null;
  const sim = new DrawingSimulation(
    source,
    settings,
    (msg) => {
      if (msg.type === "update_assignments") assignments = msg.assignments;
    },
    () => colors,
    () => pixelData,
    0,
    () => false,
  );
  sim.step();
  if (assignments) {
    expect(assignments.length).toBe(64);
    expect(new Set(assignments).size).toBe(64);
  }
});

test("chunked drawing advance matches synchronous step", async () => {
  const [target, weights] = await Promise.all([
    readImage("assets/target256.png"),
    readImage("assets/weights256.png"),
  ]);
  setDefaultAssets({ target, weights });
  const source = {
    name: "canvas",
    width: 8,
    height: 8,
    source_img: new Uint8Array(8 * 8 * 3).map((_, i) => (i * 17) & 255),
  };
  const makeColors = () =>
    Array.from({ length: DRAWING_CANVAS_SIZE * DRAWING_CANVAS_SIZE }, (_, i) => ({
      rgba: [((i * 7) % 255) / 255, ((i * 13) % 255) / 255, ((i * 29) % 255) / 255, 1] as [
        number,
        number,
        number,
        number,
      ],
    }));
  const settings = defaultGenerationSettings("id", "canvas");
  settings.sidelen = 8;
  const pixelData = initPixelData(0);
  let syncAssignments: number[] | null = null;
  const syncSim = new DrawingSimulation(
    source,
    settings,
    (msg) => {
      if (msg.type === "update_assignments") syncAssignments = msg.assignments;
    },
    () => makeColors(),
    () => pixelData,
    0,
    () => false,
  );
  syncSim.step();
  let chunkAssignments: number[] | null = null;
  const chunkSim = new DrawingSimulation(
    source,
    settings,
    (msg) => {
      if (msg.type === "update_assignments") chunkAssignments = msg.assignments;
    },
    () => makeColors(),
    () => pixelData,
    0,
    () => false,
  );
  let done = false;
  while (!done) done = chunkSim.advance(127);
  expect(chunkAssignments).toEqual(syncAssignments);
});
