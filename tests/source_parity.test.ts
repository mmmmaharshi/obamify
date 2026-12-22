import { createHash } from "node:crypto";
import { join } from "node:path";
import { test, expect } from "bun:test";
import { decodePng } from "../src/core/png.ts";
import { setDefaultAssets, defaultGenerationSettings } from "../src/core/calculate/util.ts";
import { processGenetic } from "../src/core/calculate/genetic.ts";
import { processOptimal } from "../src/core/calculate/optimal.ts";
import { initImage } from "../src/app/morph_sim.ts";

const root = join(import.meta.dir, "..");
const fixture = join(import.meta.dir, "fixtures/source-repo");
const sha = (data: Uint8Array | string) =>
  createHash("sha256").update(data).digest("hex");
const readImage = async (path: string) =>
  decodePng(new Uint8Array(await Bun.file(path).arrayBuffer()));

test("source-repo preset output is reproduced pixel-for-pixel", async () => {
  const [source, output, assignmentsText] = await Promise.all([
    readImage(join(fixture, "presets/cat/source.png")),
    readImage(join(fixture, "presets/cat/output.png")),
    Bun.file(join(fixture, "presets/cat/assignments.json")).text(),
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
});

test("genetic and optimal algorithms match source-repo reference outputs", async () => {
  const [currentTarget, currentWeights] = await Promise.all([
    readImage(join(root, "assets/target256.png")),
    readImage(join(root, "assets/weights256.png")),
  ]);
  const [target, weights, source] = await Promise.all([
    readImage(join(fixture, "assets/target256.png")),
    readImage(join(fixture, "assets/weights256.png")),
    readImage(join(fixture, "presets/cat/source.png")),
  ]);
  try {
    setDefaultAssets({ target, weights });
    const gs = defaultGenerationSettings("test", "cat");
    gs.sidelen = 32;
    gs.proximity_importance = 13;
    let genetic: number[] | null = null;
    processGenetic(
      {
        name: "cat",
        width: source.width,
        height: source.height,
        source_img: source.data,
      },
      gs,
      (msg) => {
        if (msg.type === "done") genetic = msg.preset.assignments;
      },
    );
    expect(sha(JSON.stringify(genetic))).toBe(
      "dcecb412c8043ae98decb5da6d45cd6df9c391c275f7ea695017fa23c19717ac",
    );

    const os = defaultGenerationSettings("test", "cat");
    os.sidelen = 8;
    os.proximity_importance = 13;
    os.algorithm = "optimal";
    let optimal: number[] | null = null;
    processOptimal(
      {
        name: "cat",
        width: source.width,
        height: source.height,
        source_img: source.data,
      },
      os,
      (msg) => {
        if (msg.type === "done") optimal = msg.preset.assignments;
      },
    );
    expect(sha(JSON.stringify(optimal))).toBe(
      "ccf054428eb9e5a3007aff1f07aa30292d1e3f516fb2f9bb71fb93b3af856593",
    );
  } finally {
    setDefaultAssets({ target: currentTarget, weights: currentWeights });
  }
});

test("morph simulation matches source-repo positions bit-for-bit", async () => {
  const source = await readImage(join(fixture, "presets/cat/source.png"));
  const assignments: number[] = JSON.parse(
    await Bun.file(join(fixture, "presets/cat/assignments.json")).text(),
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
