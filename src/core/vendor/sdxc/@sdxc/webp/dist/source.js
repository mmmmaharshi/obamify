import { ImageError } from "../../image/dist/index.js";
import { failure, isFailure, success } from "../../result/dist/index.js";
import { truncated } from "./errors.js";
/** The buffer before any byte arrived. */
const EMPTY = new Uint8Array(0);
/** The smallest buffer a second chunk grows the first into. */
const MIN_CAPACITY = 4096;
/**
 * The file received so far. `bytes` holds `length` received bytes; it is replaced by a larger
 * buffer as chunks arrive, so a reader holding it must take the new one after every wait.
 * A lone chunk is used as is, so a whole file passed as one buffer is never copied.
 */
export class Source {
    bytes = EMPTY;
    length = 0;
    /** Whether the input has ended. */
    done = false;
    /** The size the file declares; no buffer grows past it, and bytes after it are left unread. */
    limit = Number.POSITIVE_INFINITY;
    #reader;
    /** Whether `bytes` was allocated here, rather than being the caller's first chunk. */
    #owned = false;
    /** @param reader - The input stream's reader, which this source alone reads */
    constructor(reader) {
        this.#reader = reader;
    }
    /**
     * Waits for one more chunk.
     *
     * @returns `false` once the input has ended or the declared size has arrived; a failure
     * with the stream's error, `"aborted"` included, when reading fails
     */
    async more() {
        if (this.done || this.length >= this.limit)
            return success(false);
        let next = await this.#reader.read().then(undefined, (error) => {
            if (error instanceof ImageError)
                return error;
            return truncated("WebP input stream failed before its end");
        });
        if (next instanceof ImageError)
            return failure(next);
        if (next.done) {
            this.done = true;
            return success(false);
        }
        this.#append(next.value);
        return success(true);
    }
    /**
     * Waits until the first `size` bytes have arrived.
     *
     * @returns Whether they did; `false` when the input ended first
     */
    async ensure(size) {
        while (this.length < size) {
            let more = await this.more();
            if (isFailure(more))
                return more;
            if (!more.data)
                return success(this.length >= size);
        }
        return success(true);
    }
    /** Waits for every byte up to the declared size, or the input's end. */
    async all() {
        let read = await this.ensure(this.limit);
        if (isFailure(read))
            return read;
        return success(this.bytes.subarray(0, Math.min(this.length, this.limit)));
    }
    /** Adds `chunk` after the received bytes, growing the buffer by doubling up to the limit. */
    #append(chunk) {
        if (chunk.length === 0)
            return;
        let needed = this.length + chunk.length;
        if (this.length === 0) {
            this.bytes = chunk;
            this.length = chunk.length;
            return;
        }
        if (!this.#owned || needed > this.bytes.length) {
            let capacity = Math.max(needed, this.bytes.length * 2, MIN_CAPACITY);
            if (Number.isFinite(this.limit))
                capacity = Math.max(needed, Math.min(capacity, this.limit));
            let grown = new Uint8Array(capacity);
            grown.set(this.bytes.subarray(0, this.length));
            this.bytes = grown;
            this.#owned = true;
        }
        this.bytes.set(chunk, this.length);
        this.length = needed;
    }
}
