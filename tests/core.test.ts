import { createHash } from "node:crypto";
import { join } from "node:path";
import { test, expect } from "bun:test";

import { decodePng, encodePng } from "../src/core/png.ts";
import { applyCropScale, resizeLanczos3 } from "../src/core/image.ts";
import { Rand } from "../src/core/frand.ts";
import {
  defaultGenerationSettings,
  setDefaultAssets,
} from "../src/core/calculate/util.ts";
import { processGenetic } from "../src/core/calculate/genetic.ts";
import { processOptimal } from "../src/core/calculate/optimal.ts";
import { initImage } from "../src/app/morph_sim.ts";
import { encodeActiveColors, NeuQuant } from "../src/app/gif_recorder.ts";

const root = join(import.meta.dir, "..");
const sha = (data: Uint8Array | string) =>
  createHash("sha256").update(data).digest("hex");
const readBytes = async (rel: string) =>
  new Uint8Array(await Bun.file(join(root, rel)).arrayBuffer());
const readImage = async (rel: string) => decodePng(await readBytes(rel));

let assetsLoaded = false;
async function ensureAssets() {
  if (assetsLoaded) return;
  const [target, weights] = await Promise.all([
    readImage("assets/target256.png"),
    readImage("assets/weights256.png"),
  ]);
  setDefaultAssets({ target, weights });
  assetsLoaded = true;
}

test("frand matches reference vectors", () => {
  let r = Rand.withSeed(12345);
  expect(Array.from({ length: 5 }, () => r.nextU32())).toEqual([
    3359148605, 2361349905, 2190490873, 4039224151, 3266820449,
  ]);
  r = Rand.withSeed(12345);
  const u64s = Array.from({ length: 5 }, () => {
    const [lo, hi] = r.nextU64();
    return ((BigInt(hi) << 32n) | BigInt(lo)).toString();
  });
  expect(u64s).toEqual([
    "4403653575428080080",
    "123953051081178523",
    "12832346294563061951",
    "14704357167306697424",
    "17509688524813530673",
  ]);
  r = Rand.withSeed(12345);
  expect(Array.from({ length: 10 }, () => r.genRangeU32(0, 100))).toEqual([
    5, 5, 73, 51, 49, 92, 26, 18, 88, 18,
  ]);
  r = Rand.withSeed(12345);
  expect(Array.from({ length: 10 }, () => r.genRangeI16(-128, 129))).toEqual([
    52, 59, 61, 45, 41, -39, -35, 61, -73, 96,
  ]);
});

test("Lanczos3 resize matches Rust image crate byte-for-byte", async () => {
  const target = await readImage("assets/target256.png");
  const weights = await readImage("assets/weights256.png");
  expect(sha(resizeLanczos3(target, 128, 128).data)).toBe(
    "5a406ede55e4a305a3689b2cf706a986d0a6d22ace3512d09e2109d23963b7d3",
  );
  expect(sha(resizeLanczos3(weights, 128, 128).data)).toBe(
    "f416dfee1335109bdfd4f399527f02f9c431bdefd682ce573ac9bcb6e5df6383",
  );
});

test("crop + Lanczos3 scaling matches Rust imageops", async () => {
  const source = await readImage("presets/cat/source.png");
  expect(sha(applyCropScale(source, { x: 0.3, y: -0.4, scale: 1.7 }, 64).data)).toBe(
    "a993a0428df0a82e29441894a32cc747b3ab80950063578a063ed9b531b83158",
  );
  const target = await readImage("assets/target256.png");
  expect(sha(applyCropScale(target, { x: -0.75, y: 0.6, scale: 2.3 }, 128).data)).toBe(
    "831031bcb5ec480cd2236eb35bb1b32d3af972e7b6b75d8f9e28547b0e07da24",
  );
});

test("png encode/decode roundtrip", async () => {
  const w = 7;
  const h = 5;
  const data = new Uint8Array(w * h * 3);
  for (let i = 0; i < data.length; i++) data[i] = (i * 37 + 11) & 0xff;
  const decoded = await decodePng(await encodePng({ width: w, height: h, data }));
  expect(decoded.width).toBe(w);
  expect(decoded.height).toBe(h);
  expect(Array.from(decoded.data)).toEqual(Array.from(data));
});

test("presets output.png is reproduced pixel-for-pixel from source + assignments", async () => {
  for (const name of ["wisetree", "blackhole", "cat", "cat2", "colorful"]) {
    const [source, output, assignmentsText] = await Promise.all([
      readImage(`presets/${name}/source.png`),
      readImage(`presets/${name}/output.png`),
      Bun.file(join(root, `presets/${name}/assignments.json`)).text(),
    ]);
    const assignments: number[] = JSON.parse(assignmentsText);
    const out = new Uint8Array(source.data.length);
    for (let i = 0; i < assignments.length; i++) {
      const s = assignments[i] * 3;
      const d = i * 3;
      out[d] = source.data[s];
      out[d + 1] = source.data[s + 1];
      out[d + 2] = source.data[s + 2];
    }
    expect(sha(out)).toBe(sha(output.data));
  }
});

test("genetic algorithm matches Rust reference assignments", async () => {
  await ensureAssets();
  const source = await readImage("presets/cat/source.png");
  const settings = defaultGenerationSettings("test", "cat");
  settings.sidelen = 32;
  settings.proximity_importance = 13;
  let done: number[] | null = null;
  processGenetic(
    {
      name: "cat",
      width: source.width,
      height: source.height,
      source_img: source.data,
    },
    settings,
    (msg) => {
      if (msg.type === "done") done = msg.preset.assignments;
    },
  );
  expect(done).not.toBeNull();
  expect(sha(JSON.stringify(done))).toBe(
    "dcecb412c8043ae98decb5da6d45cd6df9c391c275f7ea695017fa23c19717ac",
  );
});

test("optimal algorithm matches Rust reference assignments", async () => {
  await ensureAssets();
  const source = await readImage("presets/cat/source.png");
  const settings = defaultGenerationSettings("test", "cat");
  settings.sidelen = 8;
  settings.proximity_importance = 13;
  settings.algorithm = "optimal";
  let done: number[] | null = null;
  processOptimal(
    {
      name: "cat",
      width: source.width,
      height: source.height,
      source_img: source.data,
    },
    settings,
    (msg) => {
      if (msg.type === "done") done = msg.preset.assignments;
    },
  );
  expect(done).not.toBeNull();
  expect(sha(JSON.stringify(done))).toBe(
    "ccf054428eb9e5a3007aff1f07aa30292d1e3f516fb2f9bb71fb93b3af856593",
  );
});

test("morph simulation matches Rust f32 positions bit-for-bit", async () => {
  const source = await readImage("presets/cat/source.png");
  const assignments: number[] = JSON.parse(
    await Bun.file(join(root, "presets/cat/assignments.json")).text(),
  );
  const [, seeds, , sim] = initImage(256, {
    inner: {
      name: "cat",
      width: source.width,
      height: source.height,
      source_img: source.data,
    },
    assignments,
  });
  sim.preparePlay(seeds, false);
  for (let i = 0; i < 10; i++) sim.update(seeds, 256);
  const out = new Float32Array(seeds.length * 2);
  seeds.forEach((p, i) => {
    out[i * 2] = p.x;
    out[i * 2 + 1] = p.y;
  });
  expect(sha(new Uint8Array(out.buffer))).toBe(
    "b7df8b3068da42dcd0eedbabb2e850838738c92f1a2404c93910e2fb572d98a0",
  );
});

test("NeuQuant palette and indices match Rust color_quant", async () => {
  const source = await readImage("presets/cat/source.png");
  const colors = [];
  for (let i = 0; i < source.width * source.height; i++) {
    colors.push({
      rgba: [
        Math.fround(source.data[i * 3] / 255),
        Math.fround(source.data[i * 3 + 1] / 255),
        Math.fround(source.data[i * 3 + 2] / 255),
        1,
      ] as [number, number, number, number],
    });
  }
  const nq = new NeuQuant(1, 256, encodeActiveColors(colors));
  expect(sha(nq.paletteRgb())).toBe(
    "6e8900cc4eb99a0fa51643789c70a3758534bb164769c563d53d597f73aea79c",
  );
  const indices = new Uint8Array(source.width * source.height);
  for (let i = 0; i < indices.length; i++) {
    indices[i] = nq.indexOf(
      source.data[i * 3],
      source.data[i * 3 + 1],
      source.data[i * 3 + 2],
      255,
    );
  }
  expect(sha(indices)).toBe(
    "64e13afe6c547047ae8e94a650b0b213446dedb40487955c058e52967d82c959",
  );
});
