/**
 * Why an image could not be read. The format detail sits in the message and `cause`, so a
 * caller branches on five codes and logs the rest.
 */
export class ImageError extends Error {
    name = "ImageError";
    /** The codec's `format`, or `"unknown"` when no codec claimed the bytes. */
    format;
    /** What went wrong, the field a caller branches on. */
    code;
    /**
     * @param format - The codec's `format`, or `"unknown"` when no codec claimed the bytes
     * @param code - What went wrong
     * @param message - A description for logs, naming the marker, chunk or stream at fault
     * @param options - The underlying error, as `cause`
     */
    constructor(format, code, message, options) {
        super(message, options);
        this.format = format;
        this.code = code;
    }
}
