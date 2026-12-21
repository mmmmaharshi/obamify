import { createHash } from "node:crypto";
import { join } from "node:path";
import { test, expect } from "bun:test";
import { decodePng } from "../src/core/png.ts";
import { initImage } from "../src/app/morph_sim.ts";
import { renderReference } from "../src/core/render_reference.ts";

const root = join(import.meta.dir, "..");

test("animated JFA renderer reference matches WebGL frame hashes across sim steps", async () => {
  const [source, assignmentsText] = await Promise.all([
    decodePng(new Uint8Array(await Bun.file(join(root, "presets/cat/source.png")).arrayBuffer())),
    Bun.file(join(root, "presets/cat/assignments.json")).text(),
  ]);
  const assignments: number[] = JSON.parse(assignmentsText);
  const [, seeds, colors, sim] = initImage(512, {
    inner: {
      name: "cat",
      width: source.width,
      height: source.height,
      source_img: source.data,
    },
    assignments,
  });
  sim.preparePlay(seeds, false);
  const hashes: string[] = [];
  for (let frame = 0; frame <= 6; frame++) {
    if (frame % 3 === 0) {
      const rgba = renderReference(512, 512, seeds, colors);
      hashes.push(createHash("sha256").update(rgba).digest("hex"));
    }
    if (frame < 6) sim.update(seeds, 512);
  }
  expect(hashes).toEqual([
    "001bed8a561f7ce719732e8df10caa57cfedad6afc7b1da187b343c1b9ed0e3c",
    "1c3acf518e06952d5f8e657949a38f7dd59e5a9639894a7effc034fc4f5a18ec",
    "714ba95f06edbb254a5a09bc489292cec1c915f08838223f2cd10decebb43135",
  ]);
});
