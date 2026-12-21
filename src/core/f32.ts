// Helpers that reproduce Rust's f32 arithmetic and casts exactly.
export const f32 = Math.fround;

export function f32bits(x: number): number {
  const buf = f32bitsBuf;
  buf[0] = x;
  return buf[1];
}

const f32bitsBuf = new Float32Array(1);
const u32bitsBuf = new Uint32Array(f32bitsBuf.buffer);

export function f32FromBits(bits: number): number {
  u32bitsBuf[0] = bits >>> 0;
  return f32bitsBuf[0];
}

export function toU32(x: number): number {
  if (!(x > 0)) return 0;
  if (x >= 4294967296) return 4294967295;
  return Math.trunc(x) >>> 0;
}

export function toI64(x: number): number {
  if (Number.isNaN(x)) return 0;
  if (x >= 9223372036854775807) return 9223372036854775807;
  if (x <= -9223372036854775808) return -9223372036854775808;
  return Math.trunc(x);
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function rustMin(a: number, b: number): number {
  return a < b ? a : b;
}

export function rustMax(a: number, b: number): number {
  return a > b ? a : b;
}

export function hypotf(a: number, b: number): number {
  return f32(Math.hypot(a, b));
}
