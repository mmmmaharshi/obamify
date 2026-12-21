# Source-repo parity notes

The TypeScript port follows the original Rust implementation for the core algorithms. The
following are verified directly against the source repo or a Rust reference implementation:

| Area | Parity |
|---|---|
| PRNG (`frand` 0.10.1) | Exact 64-bit wrapping/hash behavior; fixed vectors tested. |
| PNG decoding | Exact for non-interlaced 8/16-bit PNGs used by the repo and tests. |
| JPEG decoding | Pure-TS vendored JPEG decoder with zune-jpeg-compatible integer IDCT, fancy chroma upsampling and YCbCr conversion. Byte-for-byte match on baseline 4:2:0, baseline 4:4:4, progressive and grayscale fixtures (`tests/jpeg.test.ts`). |
| WebP decoding | Browser WebP decode uploaded through WebGL2 without alpha premultiplication, preserving hidden RGB. Verified byte-exact against Rust `image-webp` for lossy, lossless and transparent fixtures by the repeatable `bun run parity:browser` Chromium check (`tests/fixtures/images`). |
| Crop + Lanczos3 resize | Byte-for-byte match against `image` 0.25.6 (`tests/core.test.ts`). |
| Genetic search | Same heuristic, RNG order, swaps, max-distance decay, and termination. Matches source-repo fixture reference hashes (`tests/source_parity.test.ts`). |
| Optimal assignment | Same inlined Kuhn–Munkres implementation. Matches source-repo fixture reference hashes. |
| Morph simulation | Same f32 arithmetic and update order; bit-exact source-repo fixture positions. |
| NeuQuant palette / indices | Exact match against `color_quant` 1.1.0 (`tests/core.test.ts`). |
| GIF encoder | Byte-for-byte match against `gif` 0.13.3 + `weezl` for the fixed test frame, including the weezl simple-node conversion behavior (`tests/gif.test.ts`). |
| Drawing mode | Ported `drawing_process.rs` plus browser drawing UI; helpers and genetic step tested. |
| Renderer | CPU JFA/shade reference matches WebGL2 hashes for synthetic and animated frames at simulation steps 0, 3, and 6 (`tests/render_parity.test.ts`, `tests/render_animation_parity.test.ts`, and `bun run parity:browser`). |

## Intentional project differences

- **Modi target/mask/presets**: accepted as an intentional data customization requested by the user;
  they are not restored to the original Obama data. Original Obama assets/presets are kept under
  `tests/fixtures/source-repo` so the algorithms remain verifiable against source-repo data.
- **Renderer**: GLSL ES 3.0/WebGL2 port of the WGSL JFA/shade pipeline. Initial-frame rendering and
  animated-state CPU-reference parity are checked; Bun itself has no WebGL context, so browser checks
  are repeatable through the render reference tests/script.
- **Custom image uploads**:
  - PNG uploads use the in-repo decoder and are deterministic.
  - JPEG uploads use the in-repo pure-TS zune-jpeg-compatible decoder, matching Rust `image` 0.25.6
    byte-for-byte on tested baseline, progressive, 4:4:4 and grayscale fixtures.
  - WebP uploads use browser WebP decoding via a WebGL2 upload/readback path so alpha is not
    premultiplied, matching Rust `image-webp` byte-for-byte on tested lossy, lossless and transparent
    fixtures. If WebGL2 is unavailable, the Canvas fallback can differ on hidden RGB under transparent
    alpha.
- **Worker transport / UI**: the original egui desktop/wasm UI is replaced by DOM + Web Worker in TS;
  command/message serialization differs while algorithm results match.
