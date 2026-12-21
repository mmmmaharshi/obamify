import { createHash } from "node:crypto";
import { test, expect } from "bun:test";
import { renderReference } from "../src/core/render_reference.ts";

const seeds = [
  { x: 8, y: 8 },
  { x: 52, y: 12 },
  { x: 16, y: 50 },
  { x: 50, y: 48 },
  { x: 32, y: 32 },
];
const colors = [
  { rgba: [1, 0, 0, 1] as [number, number, number, number] },
  { rgba: [0, 1, 0, 1] as [number, number, number, number] },
  { rgba: [0, 0, 1, 1] as [number, number, number, number] },
  { rgba: [1, 1, 0, 1] as [number, number, number, number] },
  {
    rgba: [128 / 255, 64 / 255, 192 / 255, 1] as [
      number,
      number,
      number,
      number,
    ],
  },
];

test("JFA renderer reference matches the WebGL renderer output hash", () => {
  const rgba = renderReference(64, 64, seeds, colors);
  const hash = createHash("sha256").update(rgba).digest("hex");
  expect(hash).toBe("549f3d04be90a4d06d02cf76728703e103db4486fb307e2496efcf5776e06261");
});
