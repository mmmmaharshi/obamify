// Pure TypeScript WebP decoder (vendored @sdxc/webp, MIT) matched against
// Rust image-webp 0.2.5 via parity fixtures.
import { decode } from "./vendor/sdxc/@sdxc/webp/dist/decode.js";
import type { RgbImage } from "./png.ts";

export async function decodeWebp(bytes: Uint8Array): Promise<RgbImage> {
  const result = await decode(bytes, { thread: false }).image();
  if (result.status !== "success") {
    const err: any = (result as any).error;
    throw new Error(`failed to decode webp: ${err?.message ?? err?.kind ?? "unknown error"}`);
  }
  const { width, height, data } = result.data as {
    width: number;
    height: number;
    data: Uint8ClampedArray | Uint8Array;
  };
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = data[i * 4];
    rgb[i * 3 + 1] = data[i * 4 + 1];
    rgb[i * 3 + 2] = data[i * 4 + 2];
  }
  return { width, height, data: rgb };
}
