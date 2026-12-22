// Exact TypeScript port of frand 0.10.1 (64-bit state, wrapping arithmetic).
// The 64-bit state is kept in two 32-bit halves so hot loops avoid BigInt.

const C_ADD_LO = 0xa87538a9; // 12964901029718341801
const C_ADD_HI = 0xb3ec94cb;
const C_U32_XOR_LO = 0xbf1bb1a0; // 18162115696561729952
const C_U32_XOR_HI = 0xfc0ccbff;
const C_U64_XOR_LO = 0x68e618b6; // 149988720821803190
const C_U64_XOR_HI = 0x0214ddf2;
const HASH_MUL_LO = 0x9bb64aab; // 4997996261773036203
const HASH_MUL_HI = 0x455c731e;

function mul64(
  alo: number,
  ahi: number,
  blo: number,
  bhi: number,
): [number, number] {
  const a0 = alo & 0xffff;
  const a1 = alo >>> 16;
  const b0 = blo & 0xffff;
  const b1 = blo >>> 16;
  const p00 = a0 * b0;
  const p01 = a0 * b1;
  const p10 = a1 * b0;
  const p11 = a1 * b1;
  const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
  const lo = (((mid & 0xffff) << 16) | (p00 & 0xffff)) >>> 0;
  const hi =
    (p11 +
      (p01 >>> 16) +
      (p10 >>> 16) +
      (mid >>> 16) +
      Math.imul(alo, bhi) +
      Math.imul(ahi, blo)) >>>
    0;
  return [lo, hi];
}

function hash64(lo: number, hi: number): [number, number] {
  // hash ^= hash >> 32
  lo = (lo ^ hi) >>> 0;
  let r = mul64(lo, hi, HASH_MUL_LO, HASH_MUL_HI);
  lo = r[0];
  hi = r[1];
  lo = (lo ^ hi) >>> 0;
  r = mul64(lo, hi, HASH_MUL_LO, HASH_MUL_HI);
  lo = r[0];
  hi = r[1];
  lo = (lo ^ hi) >>> 0;
  return [lo, hi];
}

export class Rand {
  private lo: number;
  private hi: number;

  constructor(seed: bigint | number) {
    const lo = Number(BigInt(seed) & 0xffffffffn);
    const hi = Number((BigInt(seed) >> 32n) & 0xffffffffn);
    const h = hash64(lo, hi);
    this.lo = h[0];
    this.hi = h[1];
  }

  static withSeed(seed: number | bigint): Rand {
    return new Rand(seed);
  }

  nextU32(): number {
    let lo = (this.lo + C_ADD_LO) >>> 0;
    const carry = lo < this.lo ? 1 : 0;
    let hi = (this.hi + C_ADD_HI + carry) >>> 0;
    this.lo = lo;
    this.hi = hi;
    // (value * (C_U32_XOR ^ value)) >> 32, computed without allocating.
    const xlo = (lo ^ C_U32_XOR_LO) >>> 0;
    const xhi = (hi ^ C_U32_XOR_HI) >>> 0;
    const a0 = lo & 0xffff;
    const a1 = lo >>> 16;
    const b0 = xlo & 0xffff;
    const b1 = xlo >>> 16;
    const p00 = a0 * b0;
    const p01 = a0 * b1;
    const p10 = a1 * b0;
    const p11 = a1 * b1;
    const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
    return (
      (p11 +
        (p01 >>> 16) +
        (p10 >>> 16) +
        (mid >>> 16) +
        Math.imul(lo, xhi) +
        Math.imul(hi, xlo)) >>>
      0
    );
  }

  nextU64(): [number, number] {
    let lo = (this.lo + C_ADD_LO) >>> 0;
    const carry = lo < this.lo ? 1 : 0;
    let hi = (this.hi + C_ADD_HI + carry) >>> 0;
    this.lo = lo;
    this.hi = hi;
    const xlo = (lo ^ C_U64_XOR_LO) >>> 0;
    const xhi = (hi ^ C_U64_XOR_HI) >>> 0;
    const a0 = lo & 0xffff;
    const a1 = lo >>> 16;
    const b0 = xlo & 0xffff;
    const b1 = xlo >>> 16;
    const p00 = a0 * b0;
    const p01 = a0 * b1;
    const p10 = a1 * b0;
    const p11 = a1 * b1;
    const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
    const rlo = (((mid & 0xffff) << 16) | (p00 & 0xffff)) >>> 0;
    const rhi =
      (p11 +
        (p01 >>> 16) +
        (p10 >>> 16) +
        (mid >>> 16) +
        Math.imul(lo, xhi) +
        Math.imul(hi, xlo)) >>>
      0;
    return [(rlo ^ rhi) >>> 0, rhi];
  }

  nextU16(): number {
    return this.nextU32() & 0xffff;
  }

  genRangeU32(start: number, end: number): number {
    const len = (end - start) >>> 0;
    if ((len & (len - 1)) === 0) return ((this.nextU32() & (len - 1)) + start) >>> 0;
    return ((this.nextU32() % len) + start) >>> 0;
  }

  genRangeU64(start: bigint, end: bigint): bigint {
    const len = (end - start) & 0xffffffffffffffffn;
    const [lo, hi] = this.nextU64();
    const v = (BigInt(hi) << 32n) | BigInt(lo);
    return ((v % len) + start) & 0xffffffffffffffffn;
  }

  // frand implements signed ranges by casting to unsigned and wrapping.
  genRangeI16(start: number, end: number): number {
    const s = start & 0xffff;
    const e = end & 0xffff;
    const len = (e - s) & 0xffff;
    const res = ((this.nextU16() % len) + s) & 0xffff;
    return res >= 0x8000 ? res - 0x10000 : res;
  }

  genF32Range01(): number {
    const bits = ((this.nextU32() >>> 9) | 0x3f800000) >>> 0;
    const buf = new ArrayBuffer(4);
    new Uint32Array(buf)[0] = bits;
    return Math.fround(new Float32Array(buf)[0] - 1);
  }
}

export function genRangeI16(rng: Rand, start: number, end: number): number {
  return rng.genRangeI16(start, end);
}
