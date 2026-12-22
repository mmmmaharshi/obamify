import { failure, isFailure, success } from "../../result/dist/index.js";
import { abortError, disposedReason } from "./abort.js";
import { iterate } from "./byte-stream.js";
import { cancelDecode, decoded, failedDecode, isDecodedImage } from "./decoded-image.js";
import { ImageEncodeProgressEvent, ImageErrorEvent, ProgressReporter } from "./events.js";
import { ImageError } from "./image.js";
/**
 * Passed as the source by an encode that writes a file it reads from elsewhere, such as a
 * transcode's input: its job holds no pixels, and progress counts bytes alone.
 */
export const NO_SOURCE = Symbol("no source");
/**
 * An encode, returned at once like a `Response` body. Readers may be called any number of
 * times in any order; `encoder` runs once, on the first call, and only for a source that keeps
 * the `Image` contract. An abort fails every reader with `"aborted"` and aborts the source too.
 *
 * @example return new EncodedImage(PNG_FORMAT, input, options, (job) => encodePNG(job, options));
 * @example for await (let chunk of png.encode(image)) socket.write(chunk);
 * @example let blob = await png.encode(image).blob();
 */
export class EncodedImage extends EventTarget {
    #chunks = [];
    #length = 0;
    #outcome;
    #bytes;
    #started = false;
    #waiters = [];
    #format;
    #mimeType;
    #source;
    #invalid;
    #decoding;
    #rows = 0;
    #height = 0;
    #progress = new ProgressReporter(this, () => this.#length + this.#rows, () => new ImageEncodeProgressEvent(this.#length, this.#rows, this.#height));
    #own = new AbortController();
    #signal;
    #budget;
    #thread;
    #encoder;
    #onAbort = () => {
        cancelDecode(this.#source, this.#signal.reason);
        this.#settle(failure(abortError(this.#format, this.#signal)));
    };
    /**
     * Holds what the encoder needs; nothing runs until a reader is called. An invalid source
     * fails every reader with a `"corrupt"` `ImageError` naming the field. A source with an
     * `image()` method is read as a decode, so another installed copy's `DecodedImage` encodes too.
     *
     * @param codec - The codec's `format`, which errors report, and its `mimeType`, which
     *   `blob()` is typed with; a bare format leaves the blob's type empty
     * @param source - The pixels, whole or still decoding
     * @param options - The caller's signal and budget
     * @param encoder - The codec's work
     */
    constructor(codec, source, options, encoder) {
        super();
        let format = typeof codec === "string" ? codec : codec.format;
        this.#format = format;
        this.#mimeType = typeof codec === "string" ? "" : codec.mimeType;
        let sourceless = source === NO_SOURCE;
        this.#invalid = sourceless ? undefined : invalidSource(format, source);
        this.#decoding = !sourceless && !this.#invalid && isDecodedImage(source);
        this.#source = sourceless
            ? failedDecode(new ImageError(format, "unsupported", "This encode reads no pixels"))
            : sourceOf(source, this.#invalid);
        if (!sourceless && !this.#invalid && !this.#decoding) {
            this.#height = source.height;
            this.#rows = this.#height;
        }
        this.#signal = options?.signal
            ? AbortSignal.any([options.signal, this.#own.signal])
            : this.#own.signal;
        this.#budget = options?.budget;
        this.#thread = options?.thread;
        this.#encoder = encoder;
    }
    addEventListener(type, listener, options) {
        super.addEventListener(type, listener, options);
    }
    removeEventListener(type, listener, options) {
        super.removeEventListener(type, listener, options);
    }
    /**
     * The file's chunks as the encoder writes them, replayed from the first byte by every
     * iteration; a failure rejects the loop with the `ImageError`.
     */
    [Symbol.asyncIterator]() {
        return iterate(this.stream());
    }
    /**
     * Aborts an unfinished encode with an `"AbortError"` `DOMException`, which fails the readers
     * with `"aborted"` and aborts a `DecodedImage` source. Once the encode has finished it
     * changes nothing.
     */
    async [Symbol.asyncDispose]() {
        if (this.#outcome)
            return;
        this.#own.abort(disposedReason());
        if (!this.#started) {
            this.#started = true;
            this.#onAbort();
        }
    }
    /**
     * The whole file as a `Blob` typed with the codec's MIME type, for `FormData`, object URLs
     * and storage APIs that take one; it holds the chunks the readers share, without a copy.
     */
    async blob() {
        let bytes = await this.bytes();
        if (isFailure(bytes))
            return bytes;
        return success(new Blob(this.#chunks, { type: this.#mimeType }));
    }
    /** The file's bytes as the encoder writes them; every call replays from the first byte. */
    stream() {
        this.#start();
        let index = 0;
        return new ReadableStream({
            pull: async (controller) => {
                while (true) {
                    let chunk = this.#chunks[index];
                    if (chunk) {
                        index += 1;
                        return controller.enqueue(chunk);
                    }
                    let outcome = this.#outcome;
                    if (outcome && isFailure(outcome))
                        return controller.error(outcome.error);
                    if (outcome)
                        return controller.close();
                    await this.#next();
                }
            },
        }, { highWaterMark: 0 });
    }
    /** The whole file once the encoder has finished, joined once and shared by every call. */
    async bytes() {
        this.#start();
        while (!this.#outcome)
            await this.#next();
        if (isFailure(this.#outcome))
            return this.#outcome;
        this.#bytes ??= join(this.#chunks, this.#length);
        return success(this.#bytes);
    }
    /**
     * Runs the encoder once; an already-aborted signal or an invalid source fails without
     * starting it, and an encoder that throws fails the readers with `"corrupt"`.
     */
    #start() {
        if (this.#started)
            return;
        this.#started = true;
        if (this.#signal.aborted)
            return this.#onAbort();
        if (this.#invalid)
            return this.#settle(failure(this.#invalid));
        this.#signal.addEventListener("abort", this.#onAbort, { once: true });
        this.#encode().then((result) => this.#settle(result), (error) => this.#settle(failure(new ImageError(this.#format, "corrupt", "The encoder threw", { cause: error }))));
    }
    /**
     * Hands the source to the encoder: an `Image` at once, a decode once its header has arrived
     * and declares a size an `Image` can have, so the encoder only ever sees a valid source.
     */
    async #encode() {
        let source = this.#source;
        if (this.#decoding) {
            let info = await source.info();
            if (isFailure(info))
                return info;
            let invalid = invalidSize(this.#format, info.data.width, info.data.height);
            if (invalid)
                return failure(invalid);
            if (this.#outcome)
                return this.#outcome;
            this.#height = info.data.height;
        }
        return await this.#encoder({
            info: () => source.info(),
            bands: () => this.#counted(source.bands()),
            image: async () => {
                let image = await source.image();
                if (!isFailure(image))
                    this.#read(image.data.height);
                return image;
            },
            write: (chunk) => this.#write(chunk),
            signal: this.#signal,
            budget: this.#budget,
            thread: this.#thread,
        });
    }
    /** `bands`, recording how far the encoder has read for `progress`. */
    #counted(bands) {
        let reader = bands.getReader();
        return new ReadableStream({
            pull: async (controller) => {
                try {
                    let next = await reader.read();
                    if (next.done)
                        return controller.close();
                    this.#read(next.value.y + next.value.height);
                    controller.enqueue(next.value);
                }
                catch (error) {
                    controller.error(error);
                }
            },
            cancel: (reason) => reader.cancel(reason),
        }, { highWaterMark: 0 });
    }
    /** Records that the encoder has read the source's first `rows` rows. */
    #read(rows) {
        if (rows <= this.#rows)
            return;
        this.#rows = rows;
        this.#progress.schedule();
    }
    /**
     * Keeps a chunk for every reader; writes after the outcome are dropped. A chunk on a
     * `SharedArrayBuffer` is copied, so every reader gets bytes `Response` and `Blob` accept.
     */
    #write(chunk) {
        if (this.#outcome || chunk.length === 0)
            return;
        this.#chunks.push(chunk.buffer instanceof ArrayBuffer
            ? chunk
            : new Uint8Array(chunk));
        this.#length += chunk.length;
        this.#wake();
        this.#progress.schedule();
    }
    /** Records the first outcome, wakes every reader, then dispatches `load` or `error`. */
    #settle(outcome) {
        if (this.#outcome)
            return;
        this.#outcome = outcome;
        this.#signal.removeEventListener("abort", this.#onAbort);
        this.#wake();
        this.#progress.flush();
        if (isFailure(outcome))
            this.dispatchEvent(new ImageErrorEvent(outcome.error));
        else
            this.dispatchEvent(new Event("load"));
    }
    /** Resolves on the next chunk or the outcome. */
    #next() {
        return new Promise((resolve) => this.#waiters.push(resolve));
    }
    /** Wakes every reader parked on {@link EncodedImage.next}. */
    #wake() {
        let waiters = this.#waiters;
        this.#waiters = [];
        for (let resolve of waiters)
            resolve();
    }
}
/** The source as a decode: itself, an `Image` wrapped, or a decode failing with `invalid`. */
function sourceOf(source, invalid) {
    if (invalid)
        return failedDecode(invalid);
    return isDecodedImage(source) ? source : decoded(source);
}
/**
 * Why `source` cannot be encoded, naming the first field that breaks the `Image` contract:
 * positive integer dimensions and a `Uint8ClampedArray` of `width * height * 4` bytes. A
 * decode is checked once its header arrives.
 */
function invalidSource(format, source) {
    if (typeof source !== "object" || source === null) {
        return new ImageError(format, "corrupt", "The source must be an Image or a DecodedImage");
    }
    if (isDecodedImage(source))
        return undefined;
    let { width, height, data } = source;
    let invalid = invalidSize(format, width, height);
    if (invalid)
        return invalid;
    if (!(data instanceof Uint8ClampedArray)) {
        return new ImageError(format, "corrupt", "Image data must be a Uint8ClampedArray");
    }
    let expected = width * height * 4;
    if (data.length === expected)
        return undefined;
    let message = `Image data holds ${data.length} bytes; a ${width}×${height} image needs ${expected}`;
    return new ImageError(format, "corrupt", message);
}
/** Why `width` and `height` cannot size an image, naming the first that is not valid. */
function invalidSize(format, width, height) {
    for (let [field, value] of [
        ["width", width],
        ["height", height],
    ]) {
        if (typeof value === "number" && Number.isInteger(value) && value >= 1)
            continue;
        let message = `Image ${field} must be a positive integer, got ${String(value)}`;
        return new ImageError(format, "corrupt", message);
    }
    return undefined;
}
/**
 * `chunks` as one buffer of `length` bytes, reusing a lone chunk that spans its whole buffer,
 * so the result's `buffer` holds the file and nothing else.
 */
function join(chunks, length) {
    let [only] = chunks;
    if (chunks.length === 1 && only && only.byteLength === only.buffer.byteLength)
        return only;
    let bytes = new Uint8Array(length);
    let offset = 0;
    for (let chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    return bytes;
}
