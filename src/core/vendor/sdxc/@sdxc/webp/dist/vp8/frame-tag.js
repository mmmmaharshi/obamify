import { failure, success } from "../../../result/dist/index.js";
import { corrupt, truncated, unsupported } from "../errors.js";
/** Bytes of frame tag, start code and dimensions before the first partition. */
export const FRAME_HEADER_SIZE = 10;
/** Reads the frame tag, start code and dimensions, which `probe` needs alone. */
export function readFrameTag(data) {
    if (data.length < FRAME_HEADER_SIZE)
        return failure(truncated("VP8 frame header is shorter than 10 bytes"));
    let bits = (data[0] ?? 0) | ((data[1] ?? 0) << 8) | ((data[2] ?? 0) << 16);
    if (bits & 1)
        return failure(unsupported("VP8 interframes"));
    if (((bits >>> 1) & 7) > 3)
        return failure(corrupt("VP8 profile is above 3"));
    if (!((bits >>> 4) & 1))
        return failure(unsupported("VP8 frames marked not to be shown"));
    if (data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) {
        return failure(corrupt("VP8 start code is not 9d 01 2a"));
    }
    let width = ((data[6] ?? 0) | ((data[7] ?? 0) << 8)) & 0x3fff;
    let height = ((data[8] ?? 0) | ((data[9] ?? 0) << 8)) & 0x3fff;
    if (width === 0 || height === 0)
        return failure(corrupt("VP8 frame has a zero dimension"));
    return success({ width, height, partitionSize: bits >>> 5 });
}
