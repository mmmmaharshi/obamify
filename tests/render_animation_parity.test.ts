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
    "44922a75e41d1a4ba5fb574fb5b706e74811bbe3d5dc423c4fe475e4c88bc9ca",
    "44922a75e41d1a4ba5fb574fb5b706e74811bbe3d5dc423c4fe475e4c88bc9ca",
    "b74313f8544a68b660aeaa179add70b63d1045ff677b8b5d59b2eb091ff61aa7",
  ]);
});
