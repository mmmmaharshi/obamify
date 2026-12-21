/**
 * VP8's inverse transforms in the bit-exact integer form RFC 6386 defines (section 14): the
 * Walsh–Hadamard transform that recovers the 16 luma DC values from the Y2 block, the 4×4
 * inverse DCT whose output is added to a prediction, and its shortcut for a lone DC value.
 *
 * @author [Sergio Xalambrí](https://sergiodxa.com)
 * @copyright Sergio Xalambrí 2026
 */
/** Intermediate rows of one transform, reused by every call since a call never nests. */
const SCRATCH = new Int32Array(16);
/**
 * Inverts the Y2 block's Walsh–Hadamard transform, writing each result into the DC position
 * of the matching luma block (`out[base + block * 16]`).
 */
export function inverseWalshHadamard(input, out, base) {
    let temp = SCRATCH;
    for (let i = 0; i < 4; i++) {
        let a0 = input[i] + input[12 + i];
        let a1 = input[4 + i] + input[8 + i];
        let a2 = input[4 + i] - input[8 + i];
        let a3 = input[i] - input[12 + i];
        temp[i] = a0 + a1;
        temp[8 + i] = a0 - a1;
        temp[4 + i] = a3 + a2;
        temp[12 + i] = a3 - a2;
    }
    for (let i = 0; i < 4; i++) {
        let dc = temp[i * 4] + 3;
        let a0 = dc + temp[i * 4 + 3];
        let a1 = temp[i * 4 + 1] + temp[i * 4 + 2];
        let a2 = temp[i * 4 + 1] - temp[i * 4 + 2];
        let a3 = dc - temp[i * 4 + 3];
        out[base + i * 64] = (a0 + a1) >> 3;
        out[base + i * 64 + 16] = (a3 + a2) >> 3;
        out[base + i * 64 + 32] = (a0 - a1) >> 3;
        out[base + i * 64 + 48] = (a3 - a2) >> 3;
    }
}
/**
 * Inverse-transforms the 4×4 block at `input[offset..offset + 16]`, adds it to the pixels at
 * `out[at]` (rows `stride` apart, each clamped to a byte by the array), then clears the block
 * so the coefficient buffer is zero for the next macroblock.
 */
export function inverseDct(input, offset, out, at, stride) {
    let temp = SCRATCH;
    for (let i = 0; i < 4; i++) {
        let i0 = input[offset + i];
        let i4 = input[offset + 4 + i];
        let i8 = input[offset + 8 + i];
        let i12 = input[offset + 12 + i];
        let a = i0 + i8;
        let b = i0 - i8;
        let c = ((i4 * 35468) >> 16) - (((i12 * 20091) >> 16) + i12);
        let d = ((i4 * 20091) >> 16) + i4 + ((i12 * 35468) >> 16);
        temp[i * 4] = a + d;
        temp[i * 4 + 1] = b + c;
        temp[i * 4 + 2] = b - c;
        temp[i * 4 + 3] = a - d;
    }
    for (let i = 0; i < 4; i++) {
        let dc = temp[i] + 4;
        let t4 = temp[4 + i];
        let t8 = temp[8 + i];
        let t12 = temp[12 + i];
        let a = dc + t8;
        let b = dc - t8;
        let c = ((t4 * 35468) >> 16) - (((t12 * 20091) >> 16) + t12);
        let d = ((t4 * 20091) >> 16) + t4 + ((t12 * 35468) >> 16);
        let row = at + i * stride;
        out[row] = out[row] + ((a + d) >> 3);
        out[row + 1] = out[row + 1] + ((b + c) >> 3);
        out[row + 2] = out[row + 2] + ((b - c) >> 3);
        out[row + 3] = out[row + 3] + ((a - d) >> 3);
    }
    input.fill(0, offset, offset + 16);
}
/** Adds a block whose only coefficient is its DC to the pixels at `out[at]`, then clears it. */
export function inverseDc(input, offset, out, at, stride) {
    let dc = (input[offset] + 4) >> 3;
    for (let row = at; row < at + 4 * stride; row += stride) {
        out[row] = out[row] + dc;
        out[row + 1] = out[row + 1] + dc;
        out[row + 2] = out[row + 2] + dc;
        out[row + 3] = out[row + 3] + dc;
    }
    input[offset] = 0;
}
