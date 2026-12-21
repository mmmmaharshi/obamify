import { SUBBLOCK_MODE_PROBABILITIES, SUBBLOCK_MODE_TREE } from "./tables.js";
/**
 * Prediction modes, numbered as the sub-block modes are; the four 16×16 and chroma modes share
 * the numbers of their 4×4 counterparts.
 */
export const DC_PRED = 0;
export const TM_PRED = 1;
export const VE_PRED = 2;
export const HE_PRED = 3;
/** Storage for one row of `columns` macroblocks' modes. */
export function createRowModes(columns) {
    return {
        segment: new Uint8Array(columns),
        skip: new Uint8Array(columns),
        split: new Uint8Array(columns),
        luma: new Uint8Array(columns),
        subblocks: new Uint8Array(columns * 16),
        chroma: new Uint8Array(columns),
    };
}
/** The 16×16 luma mode, from its fixed key-frame tree. */
function readLumaMode(decoder) {
    if (decoder.read(156))
        return decoder.read(128) ? TM_PRED : HE_PRED;
    return decoder.read(163) ? VE_PRED : DC_PRED;
}
/** The chroma mode, from its fixed key-frame tree. */
function readChromaMode(decoder) {
    if (!decoder.read(142))
        return DC_PRED;
    if (!decoder.read(114))
        return VE_PRED;
    return decoder.read(183) ? TM_PRED : HE_PRED;
}
/** One sub-block mode in the context of the modes above and to the left of it. */
function readSubblockMode(decoder, above, left) {
    let base = (above * 10 + left) * 9;
    let node = 0;
    do {
        node = SUBBLOCK_MODE_TREE[node + decoder.read(SUBBLOCK_MODE_PROBABILITIES[base + (node >> 1)])];
    } while (node > 0);
    return -node;
}
/** Reads the 16 sub-block modes of macroblock column `x` into `modes` at `x * 16`. */
function readSubblockModes(decoder, context, x, modes) {
    let above = context.above;
    let leftModes = context.left;
    for (let row = 0; row < 4; row++) {
        let left = leftModes[row];
        for (let column = 0; column < 4; column++) {
            let mode = readSubblockMode(decoder, above[x * 4 + column], left);
            above[x * 4 + column] = mode;
            modes[x * 16 + row * 4 + column] = mode;
            left = mode;
        }
        leftModes[row] = left;
    }
}
/** Reads the modes of every macroblock in the next row into `modes`. */
export function readRowModes(header, context, modes, columns) {
    let decoder = header.modes;
    let { segmentation, skipProbability } = header;
    let probabilities = segmentation.probabilities;
    context.left.fill(DC_PRED);
    for (let x = 0; x < columns; x++) {
        let segment = 0;
        if (segmentation.updateMap) {
            segment = decoder.read(probabilities[0])
                ? 2 + decoder.read(probabilities[2])
                : decoder.read(probabilities[1]);
        }
        modes.segment[x] = segment;
        modes.skip[x] = skipProbability === undefined ? 0 : decoder.read(skipProbability);
        let split = decoder.read(145) === 0;
        modes.split[x] = split ? 1 : 0;
        if (split) {
            readSubblockModes(decoder, context, x, modes.subblocks);
        }
        else {
            let luma = readLumaMode(decoder);
            modes.luma[x] = luma;
            context.above.fill(luma, x * 4, x * 4 + 4);
            context.left.fill(luma);
        }
        modes.chroma[x] = readChromaMode(decoder);
    }
}
