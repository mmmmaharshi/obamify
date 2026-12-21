import { failure, isFailure, success } from "../../../result/dist/index.js";
import { truncated } from "../errors.js";
import { BoolDecoder } from "./bool-decoder.js";
import { FRAME_HEADER_SIZE, readFrameTag } from "./frame-tag.js";
import { AC_QUANTIZERS, COEFFICIENT_UPDATE_PROBABILITIES, DC_QUANTIZERS, DEFAULT_COEFFICIENT_PROBABILITIES, } from "./tables.js";
/** Segments a frame may divide its macroblocks into. */
const SEGMENTS = 4;
/** Reads the segmentation header. */
function readSegmentation(decoder) {
    let segmentation = {
        enabled: decoder.read(128) === 1,
        updateMap: false,
        absolute: true,
        quantizer: new Int32Array(SEGMENTS),
        filterLevel: new Int32Array(SEGMENTS),
        probabilities: Uint8Array.of(255, 255, 255),
    };
    if (!segmentation.enabled)
        return segmentation;
    segmentation.updateMap = decoder.read(128) === 1;
    if (decoder.read(128)) {
        segmentation.absolute = decoder.read(128) === 1;
        for (let index = 0; index < SEGMENTS; index++)
            segmentation.quantizer[index] = decoder.optionalSigned(7);
        for (let index = 0; index < SEGMENTS; index++)
            segmentation.filterLevel[index] = decoder.optionalSigned(6);
    }
    if (segmentation.updateMap) {
        for (let index = 0; index < 3; index++) {
            segmentation.probabilities[index] = decoder.read(128) ? decoder.literal(8) : 255;
        }
    }
    return segmentation;
}
/** Reads the loop filter header. Only the first reference and mode deltas apply to key frames. */
function readFilter(decoder) {
    let filter = {
        simple: decoder.read(128) === 1,
        level: decoder.literal(6),
        sharpness: decoder.literal(3),
        referenceDelta: 0,
        modeDelta: 0,
        useDeltas: decoder.read(128) === 1,
    };
    if (filter.useDeltas && decoder.read(128)) {
        let deltas = [];
        for (let index = 0; index < 8; index++)
            deltas.push(decoder.read(128) ? decoder.signed(6) : undefined);
        filter.referenceDelta = deltas[0] ?? 0;
        filter.modeDelta = deltas[4] ?? 0;
    }
    return filter;
}
/**
 * Lays out the token partitions after the first one: 3-byte sizes for all but the last, which
 * takes the rest of the frame. A size past the frame's end is clipped to what remains. The
 * decoders read `bytes`, of which `available` have arrived.
 *
 * @param start - Where the partition sizes begin in `bytes`
 * @param end - Where the frame ends in `bytes`
 */
function readPartitions(decoder, bytes, start, end, available) {
    let last = (1 << decoder.literal(2)) - 1;
    if (end - start < 3 * last || available < start + 3 * last) {
        return failure(truncated("VP8 partition sizes are cut short"));
    }
    let offset = start + 3 * last;
    let partitions = [];
    for (let index = 0; index < last; index++) {
        let at = start + index * 3;
        let size = bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
        size = Math.min(size, end - offset);
        partitions.push(new BoolDecoder(bytes, offset, offset + size, available));
        offset += size;
    }
    if (offset >= end)
        return failure(truncated("VP8 token partitions are cut short"));
    partitions.push(new BoolDecoder(bytes, offset, end, available));
    return success(partitions);
}
/** `value` clamped to `0..max`. */
function clip(value, max) {
    if (value < 0)
        return 0;
    return value > max ? max : value;
}
/** Reads the quantizer indexes and turns them into dequantization factors per segment. */
function readQuantizers(decoder, segmentation) {
    let base = decoder.literal(7);
    let [y1Dc, y2Dc, y2Ac, uvDc, uvAc] = [0, 0, 0, 0, 0].map(() => decoder.optionalSigned(4));
    let quantizers = [];
    for (let segment = 0; segment < SEGMENTS; segment++) {
        let q = base;
        if (segmentation.enabled) {
            q = segmentation.quantizer[segment] ?? 0;
            if (!segmentation.absolute)
                q += base;
        }
        let y2AcFactor = Math.max(8, ((AC_QUANTIZERS[clip(q + y2Ac, 127)] ?? 0) * 101581) >> 16);
        quantizers.push(Int32Array.of(DC_QUANTIZERS[clip(q + y1Dc, 127)] ?? 0, AC_QUANTIZERS[clip(q, 127)] ?? 0, (DC_QUANTIZERS[clip(q + y2Dc, 127)] ?? 0) * 2, y2AcFactor, DC_QUANTIZERS[clip(q + uvDc, 117)] ?? 0, AC_QUANTIZERS[clip(q + uvAc, 127)] ?? 0));
    }
    return quantizers;
}
/** Reads the token probabilities, each either updated in the header or kept at its default. */
function readProbabilities(decoder) {
    let probabilities = new Uint8Array(DEFAULT_COEFFICIENT_PROBABILITIES.length);
    for (let index = 0; index < probabilities.length; index++) {
        probabilities[index] = decoder.read(COEFFICIENT_UPDATE_PROBABILITIES[index] ?? 0)
            ? decoder.literal(8)
            : (DEFAULT_COEFFICIENT_PROBABILITIES[index] ?? 0);
    }
    return probabilities;
}
/**
 * Where the first partition and the partition sizes after it end, relative to the payload:
 * the bytes `readFrameHeader` needs, whatever the number of token partitions.
 */
export function headerLength(tag) {
    return FRAME_HEADER_SIZE + tag.partitionSize + 21;
}
/**
 * Reads every header of a `VP8 ` chunk payload at `start` in `bytes`, `size` bytes long, of
 * which the bytes before `available` have arrived: at least the first partition and the
 * partition sizes, or all of them.
 */
export function readFrameHeader(bytes, start, size, available) {
    let end = start + size;
    let tag = readFrameTag(bytes.subarray(start, Math.min(end, available)));
    if (isFailure(tag))
        return tag;
    let partitionEnd = start + FRAME_HEADER_SIZE + tag.data.partitionSize;
    if (partitionEnd > Math.min(end, available)) {
        return failure(truncated("VP8 first partition is cut short"));
    }
    let decoder = new BoolDecoder(bytes, start + FRAME_HEADER_SIZE, partitionEnd);
    decoder.literal(2);
    let segmentation = readSegmentation(decoder);
    let filter = readFilter(decoder);
    let partitions = readPartitions(decoder, bytes, partitionEnd, end, available);
    if (isFailure(partitions))
        return partitions;
    let quantizers = readQuantizers(decoder, segmentation);
    decoder.read(128);
    let probabilities = readProbabilities(decoder);
    let skipProbability = decoder.read(128) ? decoder.literal(8) : undefined;
    if (decoder.eof)
        return failure(truncated("VP8 frame header ends early"));
    return success({
        ...tag.data,
        segmentation,
        filter,
        quantizers,
        probabilities,
        skipProbability,
        modes: decoder,
        partitions: partitions.data,
    });
}
