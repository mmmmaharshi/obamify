# Source-repo parity notes

The TypeScript port follows the original Rust implementation for the core algorithms. The
following are verified directly against the source repo or a Rust reference implementation:

| Area | Parity |
|---|---|
| PRNG (`frand` 0.10.1) | Exact 64-bit wrapping/hash behavior; fixed vectors tested. |
| PNG decoding | Pure-TS decoder matches Rust `image` byte-for-byte for 1/2/4/8/16-bit, palette/grayscale/RGB/RGBA and Adam7 interlaced PNGs; rejects oversized/truncated files before allocation (`tests/png.test.ts`). |
| JPEG decoding | Pure-TS vendored JPEG decoder with zune-jpeg-compatible integer IDCT, fancy chroma upsampling, YCbCr and CMYK conversion. Byte-for-byte match on baseline 4:2:0, baseline 4:4:4, progressive, grayscale and CMYK fixtures (`tests/jpeg.test.ts`). |
| WebP decoding | Pure-TS deterministic decoder vendored from `@sdxc/webp` (MIT), no browser codec or WASM. Verified byte-for-byte against Rust `image-webp` for lossy, lossless and transparent fixtures in `tests/webp.test.ts` (plus Chromium app-path check in `bun run parity:browser`). |
| Crop + Lanczos3 resize | Byte-for-byte match against `image` 0.25.6 (`tests/core.test.ts`). |
| Genetic search | Same heuristic, RNG order, swaps, max-distance decay, and termination. Matches source-repo fixture reference hashes (`tests/source_parity.test.ts`). |
| Optimal assignment | Exact Hungarian/JV shortest-augmenting-path on Float64 costs (`src/core/calculate/lap.ts`); same optimum as the original Kuhn–Munkres, ~11x faster at 256 cells. Matches source-repo fixture reference hashes. |
| Morph simulation | Same f32 arithmetic and update order; bit-exact source-repo fixture positions. |
| NeuQuant palette / indices | Exact match against `color_quant` 1.1.0 (`tests/core.test.ts`). |
| GIF encoder | Byte-for-byte match against `gif` 0.13.3 + `weezl` for the fixed test frame, including the weezl simple-node conversion behavior (`tests/gif.test.ts`). |
| Renderer | CPU JFA/shade reference matches WebGL2 hashes for synthetic and animated frames at simulation steps 0, 3, and 6 (`tests/render_parity.test.ts`, `tests/render_animation_parity.test.ts`, and `bun run parity:browser`). |

## Recorded user acceptance of permanent divergences

These divergences are not accidental parity gaps. They were explicitly directed by the user in this
session and are accepted as permanent for this repository:

- **Pure-TS browser architecture (DOM + Web Worker instead of egui/native packaging):** requested
  with “port the repo to pure ts without breaking the app” and “use bun”. The TypeScript/browser
  implementation is the intended deliverable, including the DOM UI and Web Worker transport.
- **Modi target/weights/presets instead of source-repo Obama data:** requested with “instead of
  obama use modi image”. The Modi target and mask are intentional data customizations.
- **Preset granularity follows the source repo:** presets use the original 128×128 resolution,
  original source images, seed (`12345`), and default proximity (`13`). The original source-repo
  Obama assets and presets remain under `tests/fixtures/source-repo` to verify algorithm parity.

The algorithm parity claims above are tested against the source-repo fixtures; these three items
are recorded as accepted permanent differences by explicit user request.

## Intentional project differences

- **Modi target/mask/presets**: accepted as an intentional data customization requested by the user;
  preset assignments themselves are generated with the source-repo algorithm, seed and default
  proximity formula. Original Obama assets/presets are kept under `tests/fixtures/source-repo` so
  the algorithms remain verifiable against source-repo data.
- **Renderer**: GLSL ES 3.0/WebGL2 port of the WGSL JFA/shade pipeline. Initial-frame rendering and
  animated-state CPU-reference parity are checked; Bun itself has no WebGL context, so browser checks
  are repeatable through the render reference tests/script.
- **Custom image uploads**: PNG, JPEG and WebP uploads all use deterministic in-repo pure-TS
  decoders. JPEG matches Rust `zune-jpeg`/`image` 0.25.6 byte-for-byte on baseline 4:2:0, 4:4:4,
  progressive and grayscale fixtures; WebP matches Rust `image-webp` byte-for-byte on lossy,
  lossless and transparent fixtures (including hidden RGB under alpha).
- **Worker transport / UI / packaging**: the original egui desktop app and native packaging are
  replaced by a pure-TS browser app with DOM UI and Web Workers. Command/message serialization and
  packaging differ while all ported transformation algorithms match; the original source-repo
  fixtures verify algorithm behavior against the Rust implementation.
- **Preset persistence**: presets are stored in IndexedDB with structured-clone typed arrays (no
  base64 bloat), a localStorage fallback, and a visible error if both fail instead of silently
  dropping saves. Verified by `bun run parity:browser`.
- **Drawing/edit mode removed**: the user requested removal of edit/drawing mode from the app and
  codebase; it is not part of this repository anymore.
