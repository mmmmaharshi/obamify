# Source-repo parity notes

The TypeScript port follows the original Rust implementation for the core algorithms. The
following are verified directly against the source repo or a Rust reference implementation:

| Area | Parity |
|---|---|
| PRNG (`frand` 0.10.1) | Exact 64-bit wrapping/hash behavior; fixed vectors tested. |
| PNG decoding | Exact for non-interlaced 8/16-bit PNGs used by the repo and tests. |
| Crop + Lanczos3 resize | Byte-for-byte match against `image` 0.25.6 (`tests/core.test.ts`). |
| Genetic search | Same heuristic, RNG order, swaps, max-distance decay, and termination. Matches source-repo fixture reference hashes (`tests/source_parity.test.ts`). |
| Optimal assignment | Same inlined Kuhn–Munkres implementation. Matches source-repo fixture reference hashes. |
| Morph simulation | Same f32 arithmetic and update order; bit-exact source-repo fixture positions. |
| NeuQuant palette / indices | Exact match against `color_quant` 1.1.0 (`tests/core.test.ts`). |
| GIF encoder | Byte-for-byte match against `gif` 0.13.3 + `weezl` for the fixed test frame, including the weezl simple-node conversion behavior (`tests/gif.test.ts`). |
| Drawing mode | Ported `drawing_process.rs` plus browser drawing UI; helpers and genetic step tested. |

## Intentional project differences

- **Modi target/mask/presets**: requested by the user; original Obama assets/presets are kept under
  `tests/fixtures/source-repo` so the algorithms can still be verified against the source-repo data.
- **Renderer**: GLSL ES 3.0/WebGL2 port of the WGSL JFA/shade pipeline. Initial-frame rendering was
  verified against the source blocks in Chromium; a byte-for-byte GPU comparison after arbitrary
  animation states is not covered by Bun tests because Bun has no WebGL context.
- **Custom image uploads**:
  - PNG uploads use the in-repo decoder and are deterministic.
  - Opaque WebP uploads decoded through Chromium matched Rust `image`/`image-webp` exactly in spot
    checks; transparent WebP hidden RGB under alpha can differ because Canvas premultiplies alpha.
  - JPEG uploads currently use the browser decoder. Rust `image` 0.25.6 uses `zune-jpeg`; Chromium's
    libjpeg-turbo output differs on some pixels by small rounding amounts (max observed 4/255 in spot
    checks). A pure-TS bit-exact zune-jpeg port was not added.
- **Worker transport / UI**: the original egui desktop/wasm UI is replaced by DOM + Web Worker in TS;
  command/message serialization differs while algorithm results match.
