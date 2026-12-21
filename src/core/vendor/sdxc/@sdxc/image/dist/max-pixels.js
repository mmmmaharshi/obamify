import { failure, success } from "../../result/dist/index.js";
import { ImageError } from "./image.js";
/** The `maxPixels` a decode or transform applies unless the caller sets one: 100 megapixels. */
export const DEFAULT_MAX_PIXELS = 100_000_000;
/**
 * Whether a `width` × `height` image fits `maxPixels`, checked before its buffer is allocated.
 * A larger image fails with code `"unsupported"`, the message naming both sizes; a `maxPixels`
 * that is not a positive number fails the same way, naming the option.
 *
 * @param format - The `format` the failure reports
 * @param maxPixels - The caller's limit; `Infinity` lets every size through
 * @example let fits = checkMaxPixels("png", width, height, job.maxPixels); if (isFailure(fits)) return fits;
 */
export function checkMaxPixels(format, width, height, maxPixels = DEFAULT_MAX_PIXELS) {
    if (typeof maxPixels !== "number" || !(maxPixels > 0)) {
        let message = `maxPixels must be a positive number or Infinity, got ${String(maxPixels)}`;
        return failure(new ImageError(format, "unsupported", message));
    }
    if (width * height <= maxPixels)
        return success(undefined);
    let message = `${width}×${height} exceeds maxPixels ${maxPixels}`;
    return failure(new ImageError(format, "unsupported", message));
}
