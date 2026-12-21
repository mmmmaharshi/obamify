import { BANDS, CATEGORY_PROBABILITIES, ZIGZAG } from "./tables.js";
import { inverseWalshHadamard } from "./transform.js";
/** Token probabilities per band: 3 contexts of 11. */
const BAND_SIZE = 33;
/** Token probabilities per block type: 8 bands. */
const TYPE_SIZE = 8 * BAND_SIZE;
/** Block types, which select the probability set. */
const TYPE_Y_AFTER_Y2 = 0;
const TYPE_Y2 = 1;
const TYPE_CHROMA = 2;
const TYPE_Y_WITH_DC = 3;
/**
 * Where each scan position's probabilities start, per block type: `type * 17 + n` gives the
 * offset of band `BANDS[n]` of `type`, so the token loop adds only the context.
 */
const BAND_OFFSETS = Int32Array.from({ length: 4 * 17 }, (_, index) => {
    let type = Math.floor(index / 17);
    return type * TYPE_SIZE + BANDS[index % 17] * BAND_SIZE;
});
/** The Y2 block's coefficients, cleared before every read. */
const Y2 = new Int16Array(16);
/**
 * Stores the token reader's local state into `decoder` and refills it from the partition's
 * last bytes, for the caller to read the state back.
 */
function loadFinal(decoder, position, value, bits) {
    decoder.position = position;
    decoder.value = value;
    decoder.bits = bits;
    decoder.load();
}
/** A coefficient magnitude of 2 or more, from the token tree past `DCT_1`. */
function readLargeValue(decoder, probabilities, p) {
    if (!decoder.read(probabilities[p + 3])) {
        if (!decoder.read(probabilities[p + 4]))
            return 2;
        return 3 + decoder.read(probabilities[p + 5]);
    }
    if (!decoder.read(probabilities[p + 6])) {
        if (!decoder.read(probabilities[p + 7]))
            return 5 + decoder.read(159);
        return 7 + 2 * decoder.read(165) + decoder.read(145);
    }
    let high = decoder.read(probabilities[p + 8]);
    let low = decoder.read(probabilities[p + 9 + high]);
    let category = 2 * high + low;
    let extra = 0;
    for (let probability of CATEGORY_PROBABILITIES[category]) {
        if (probability === 0)
            break;
        extra = extra * 2 + decoder.read(probability);
    }
    return extra + 3 + (8 << category);
}
/**
 * Reads one block's tokens into `out[offset..offset + 16]`, dequantized and in raster order.
 * The common reads (end of block, zero, one, sign) run inline on the decoder's state held in
 * locals, which is most of a lossy decode's time; larger values go through `readLargeValue`.
 *
 * @returns The scan position after the last token read: `first` when the block is empty
 */
function readCoefficients(decoder, probabilities, type, context, dc, ac, first, out, offset) {
    let bytes = decoder.bytes;
    let end = decoder.end;
    let position = decoder.position;
    let value = decoder.value;
    let range = decoder.range;
    let bits = decoder.bits;
    let bands = type * 17;
    let p = BAND_OFFSETS[bands + first] + context * 11;
    let n = first;
    let split = 0;
    let shift = 0;
    while (n < 16) {
        if (bits < 0) {
            if (position + 3 <= end) {
                value =
                    (value << 24) |
                        (bytes[position] << 16) |
                        (bytes[position + 1] << 8) |
                        bytes[position + 2];
                position += 3;
                bits += 24;
            }
            else {
                loadFinal(decoder, position, value, bits);
                position = decoder.position;
                value = decoder.value;
                bits = decoder.bits;
            }
        }
        split = (range * probabilities[p]) >>> 8;
        if (value >>> bits > split) {
            range -= split;
            value -= (split + 1) << bits;
        }
        else {
            range = split + 1;
            shift = Math.clz32(range) - 24;
            range = (range << shift) - 1;
            bits -= shift;
            break;
        }
        shift = Math.clz32(range) - 24;
        range = (range << shift) - 1;
        bits -= shift;
        let zero = true;
        while (zero) {
            if (bits < 0) {
                if (position + 3 <= end) {
                    value =
                        (value << 24) |
                            (bytes[position] << 16) |
                            (bytes[position + 1] << 8) |
                            bytes[position + 2];
                    position += 3;
                    bits += 24;
                }
                else {
                    loadFinal(decoder, position, value, bits);
                    position = decoder.position;
                    value = decoder.value;
                    bits = decoder.bits;
                }
            }
            split = (range * probabilities[p + 1]) >>> 8;
            if (value >>> bits > split) {
                range -= split;
                value -= (split + 1) << bits;
                zero = false;
            }
            else {
                range = split + 1;
            }
            shift = Math.clz32(range) - 24;
            range = (range << shift) - 1;
            bits -= shift;
            if (zero) {
                n += 1;
                if (n === 16) {
                    decoder.position = position;
                    decoder.value = value;
                    decoder.range = range;
                    decoder.bits = bits;
                    return 16;
                }
                p = BAND_OFFSETS[bands + n];
            }
        }
        let next = BAND_OFFSETS[bands + n + 1];
        if (bits < 0) {
            if (position + 3 <= end) {
                value =
                    (value << 24) |
                        (bytes[position] << 16) |
                        (bytes[position + 1] << 8) |
                        bytes[position + 2];
                position += 3;
                bits += 24;
            }
            else {
                loadFinal(decoder, position, value, bits);
                position = decoder.position;
                value = decoder.value;
                bits = decoder.bits;
            }
        }
        split = (range * probabilities[p + 2]) >>> 8;
        let magnitude = 1;
        if (value >>> bits > split) {
            range -= split;
            value -= (split + 1) << bits;
            shift = Math.clz32(range) - 24;
            range = (range << shift) - 1;
            bits -= shift;
            decoder.position = position;
            decoder.value = value;
            decoder.range = range;
            decoder.bits = bits;
            magnitude = readLargeValue(decoder, probabilities, p);
            position = decoder.position;
            value = decoder.value;
            range = decoder.range;
            bits = decoder.bits;
            p = next + 22;
        }
        else {
            range = split + 1;
            shift = Math.clz32(range) - 24;
            range = (range << shift) - 1;
            bits -= shift;
            p = next + 11;
        }
        if (bits < 0) {
            if (position + 3 <= end) {
                value =
                    (value << 24) |
                        (bytes[position] << 16) |
                        (bytes[position + 1] << 8) |
                        bytes[position + 2];
                position += 3;
                bits += 24;
            }
            else {
                loadFinal(decoder, position, value, bits);
                position = decoder.position;
                value = decoder.value;
                bits = decoder.bits;
            }
        }
        split = range >>> 1;
        if (value >>> bits > split) {
            range -= split;
            value -= (split + 1) << bits;
            magnitude = -magnitude;
        }
        else {
            range = split + 1;
        }
        shift = Math.clz32(range) - 24;
        range = (range << shift) - 1;
        bits -= shift;
        out[offset + ZIGZAG[n]] = magnitude * (n > 0 ? ac : dc);
        n += 1;
    }
    decoder.position = position;
    decoder.value = value;
    decoder.range = range;
    decoder.bits = bits;
    return n;
}
/** Clears the macroblock's flags when it codes no coefficients; Y2 keeps its context if split. */
export function clearContext(context, x, split) {
    let above = context.above;
    let left = context.left;
    for (let index = 0; index < 8; index++) {
        above[x * 8 + index] = 0;
        left[index] = 0;
    }
    if (!split) {
        context.aboveY2[x] = 0;
        context.leftY2 = 0;
    }
}
/** Reads the Y2 block and spreads its inverse transform into the 16 luma DC positions. */
function readY2(decoder, probabilities, context, x, quantizer, coefficients, base) {
    let y2 = Y2;
    y2.fill(0);
    let ctx = context.aboveY2[x] + context.leftY2;
    let count = readCoefficients(decoder, probabilities, TYPE_Y2, ctx, quantizer[2], quantizer[3], 0, y2, 0);
    let flag = count > 0 ? 1 : 0;
    context.aboveY2[x] = flag;
    context.leftY2 = flag;
    if (count > 1) {
        inverseWalshHadamard(y2, coefficients, base);
        return;
    }
    let dc = (y2[0] + 3) >> 3;
    for (let block = 0; block < 16; block++)
        coefficients[base + block * 16] = dc;
}
/** Two bits for one block: full transform, DC only or nothing, from its last scan position. */
function blockKind(count, dc) {
    if (count > 3)
        return 3;
    if (count > 1)
        return 2;
    return dc !== 0 ? 1 : 0;
}
/**
 * Reads the macroblock in column `x` into `coefficients[base..base + 384]` (24 blocks of 16),
 * which must be zero. Sets `kinds` for the transforms; a skipped macroblock reads nothing.
 *
 * @returns Whether any block holds a non-zero coefficient, which decides inner-edge filtering
 */
export function readResiduals(decoder, probabilities, context, x, split, quantizer, coefficients, base, kinds) {
    let first = 0;
    let type = TYPE_Y_WITH_DC;
    if (!split) {
        readY2(decoder, probabilities, context, x, quantizer, coefficients, base);
        first = 1;
        type = TYPE_Y_AFTER_Y2;
    }
    let luma = 0;
    let above = context.above;
    let left = context.left;
    let dc = quantizer[0];
    let ac = quantizer[1];
    for (let block = 0; block < 16; block++) {
        let row = block >> 2;
        let column = x * 8 + (block & 3);
        let offset = base + block * 16;
        let ctx = left[row] + above[column];
        let count = readCoefficients(decoder, probabilities, type, ctx, dc, ac, first, coefficients, offset);
        let flag = count > first ? 1 : 0;
        left[row] = flag;
        above[column] = flag;
        luma |= blockKind(count, coefficients[offset]) << (block * 2);
    }
    let chroma = 0;
    dc = quantizer[4];
    ac = quantizer[5];
    for (let block = 0; block < 8; block++) {
        let plane = block >> 2;
        let row = 4 + plane * 2 + ((block >> 1) & 1);
        let column = x * 8 + 4 + plane * 2 + (block & 1);
        let offset = base + (16 + block) * 16;
        let ctx = left[row] + above[column];
        let count = readCoefficients(decoder, probabilities, TYPE_CHROMA, ctx, dc, ac, 0, coefficients, offset);
        let flag = count > 0 ? 1 : 0;
        left[row] = flag;
        above[column] = flag;
        chroma |= blockKind(count, coefficients[offset]) << (block * 2);
    }
    kinds.luma = luma;
    kinds.chroma = chroma;
    return (luma | chroma) !== 0;
}
