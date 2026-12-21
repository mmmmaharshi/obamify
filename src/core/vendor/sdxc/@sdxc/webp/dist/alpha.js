import { failure, isFailure, success } from "../../result/dist/index.js";
import { corrupt } from "./errors.js";
import { decodeLosslessStream } from "./vp8l/decode.js";
/** Filtering methods in the order of their 2-bit codes. */
const HORIZONTAL = 1;
const VERTICAL = 2;
const GRADIENT = 3;
/** The plane's bytes as stored, before unfiltering. */
async function readPlane(data, method, width, height, slicer) {
    let size = width * height;
    if (method === 0) {
        if (data.length - 1 < size)
            return failure(corrupt(`ALPH holds ${data.length - 1} of ${size} raw bytes`));
        return success(data.slice(1, 1 + size));
    }
    let pixels = await decodeLosslessStream(data.subarray(1), width, height, slicer);
    if (isFailure(pixels))
        return pixels;
    let plane = new Uint8Array(size);
    for (let index = 0; index < size; index++)
        plane[index] = (pixels.data[index] >>> 8) & 0xff;
    return success(plane);
}
/** `a + b - c` clamped to a byte. */
function gradient(a, b, c) {
    let value = a + b - c;
    if (value < 0)
        return 0;
    return value > 255 ? 255 : value;
}
/**
 * Reverses `filter` in place. Every filter predicts the first row from the left (its first
 * pixel from zero) and the first column from above.
 */
function unfilter(plane, filter, width, height) {
    for (let x = 1; x < width; x++)
        plane[x] = (plane[x] + plane[x - 1]) & 0xff;
    for (let y = 1; y < height; y++) {
        let row = y * width;
        let above = row - width;
        plane[row] = (plane[row] + plane[above]) & 0xff;
        for (let x = 1; x < width; x++) {
            let left = plane[row + x - 1];
            let top = plane[above + x];
            let prediction = left;
            if (filter === VERTICAL)
                prediction = top;
            else if (filter === GRADIENT)
                prediction = gradient(left, top, plane[above + x - 1]);
            plane[row + x] = (plane[row + x] + prediction) & 0xff;
        }
    }
}
/**
 * Decodes an `ALPH` payload for a `width` by `height` image into one byte per pixel, in slices.
 *
 * @returns The plane, or `"corrupt"` for a reserved method, filter or bit
 */
export async function decodeAlpha(data, width, height, slicer) {
    let header = data[0];
    if (header === undefined)
        return failure(corrupt("ALPH chunk is empty"));
    let method = header & 3;
    let filter = (header >>> 2) & 3;
    let preprocessing = (header >>> 4) & 3;
    if (method > 1 || preprocessing > 1 || header >>> 6 !== 0) {
        return failure(corrupt(`ALPH header 0x${header.toString(16)} uses reserved values`));
    }
    let plane = await readPlane(data, method, width, height, slicer);
    if (isFailure(plane))
        return plane;
    if (filter === HORIZONTAL || filter === VERTICAL || filter === GRADIENT) {
        unfilter(plane.data, filter, width, height);
    }
    return plane;
}
