import { failure, isFailure, success } from "../../result/dist/index.js";
import { abortError, cancelOnAbort } from "./abort.js";
import { ImageError } from "./image.js";
/**
 * Any input a decode accepts as a buffer or a stream: an `ArrayBuffer` as a view of the same
 * memory, a `Blob` through its own stream, and an async iterable as a stream pulled one chunk
 * at a time whose cancellation ends the iterator. Anything else reads as an empty file.
 */
export function toByteSource(input) {
    if (input instanceof Uint8Array || input instanceof ReadableStream)
        return input;
    if (input instanceof ArrayBuffer)
        return new Uint8Array(input);
    if (typeof Blob === "function" && input instanceof Blob)
        return input.stream();
    if (isAsyncIterable(input))
        return fromIterable(input);
    return new Uint8Array(0);
}
/** Whether `value` can be read with `for await`. */
function isAsyncIterable(value) {
    return (typeof value === "object" &&
        value !== null &&
        typeof value[Symbol.asyncIterator] === "function");
}
/**
 * A stream over `iterable` that asks for the next chunk only when read. Cancelling it returns
 * the iterator, and destroys a Node stream never read, whose iterator closes it only once
 * started, so a stream or a file handle closes even before the first read.
 */
function fromIterable(iterable) {
    let iterator;
    return new ReadableStream({
        async pull(controller) {
            iterator ??= iterable[Symbol.asyncIterator]();
            let next = await iterator.next();
            if (next.done)
                controller.close();
            else
                controller.enqueue(next.value);
        },
        async cancel(reason) {
            if (!iterator && isDestroyable(iterable))
                return void iterable.destroy();
            iterator ??= iterable[Symbol.asyncIterator]();
            await iterator.return?.(reason);
        },
    }, { highWaterMark: 0 });
}
/**
 * Whether `value` has a Node stream's `destroy()`, which releases what it holds. It is called
 * without an error, so the stream emits only `close`.
 */
function isDestroyable(value) {
    return typeof value.destroy === "function";
}
/**
 * An async iterator over `stream`, read through its own reader so it works where a
 * `ReadableStream` is not async iterable. Leaving a `for await` early cancels the stream; a
 * stream error rejects the next step.
 *
 * @template T - The chunk type
 */
export function iterate(stream) {
    let reader = stream.getReader();
    let iterator = {
        async next() {
            let next = await reader.read();
            if (!next.done)
                return { done: false, value: next.value };
            reader.releaseLock();
            return { done: true, value: undefined };
        },
        async return(value) {
            await reader.cancel().catch(() => undefined);
            return { done: true, value };
        },
        [Symbol.asyncIterator]: () => iterator,
    };
    return iterator;
}
/**
 * Reads chunks until at least `size` bytes arrived or the stream ended; a source that errors
 * fails with `"truncated"`, since the file ended before its bytes did. An abort, before or
 * during the read, cancels `input` with the signal's reason and fails with `"aborted"`.
 */
export async function readHead(input, size, signal) {
    if (signal?.aborted) {
        await input.cancel(signal.reason).catch(() => undefined);
        return failure(abortError("unknown", signal));
    }
    let reader = input.getReader();
    let read = await readChunks(reader, "unknown", signal, size);
    if (isFailure(read))
        return read;
    return success({ bytes: read.data.bytes, done: read.data.done, reader });
}
/**
 * Every byte of `input` as one buffer, for a decoder that needs the whole file. An abort
 * cancels `input` and fails with `"aborted"`, reported as `format`.
 */
export async function readAll(input, format, signal) {
    if (signal?.aborted)
        return failure(abortError(format, signal));
    let read = await readChunks(input.getReader(), format, signal, Infinity);
    if (isFailure(read))
        return read;
    return success(read.data.bytes);
}
/**
 * A stream that yields `head.bytes`, then the rest of the source one chunk per pull, and
 * cancels the source when it is cancelled, so a decoder that stops early releases the download.
 */
export function replay(head) {
    let pending = head.bytes.length > 0 ? head.bytes : undefined;
    return new ReadableStream({
        async pull(controller) {
            if (pending) {
                controller.enqueue(pending);
                pending = undefined;
                if (head.done)
                    controller.close();
                return;
            }
            if (head.done)
                return controller.close();
            let next = await head.reader.read();
            if (next.done)
                controller.close();
            else
                controller.enqueue(next.value);
        },
        cancel(reason) {
            if (head.done)
                return;
            return head.reader.cancel(reason);
        },
    }, { highWaterMark: 0 });
}
/**
 * Reads until `size` bytes arrived or the stream ended, watching the signal: an abort cancels
 * the reader, which ends a pending read, and fails with `"aborted"`.
 */
async function readChunks(reader, format, signal, size) {
    let stop = cancelOnAbort(reader, signal);
    let chunks = [];
    let length = 0;
    try {
        while (length < size) {
            let next = await readChunk(reader, format);
            if (signal?.aborted)
                return failure(abortError(format, signal));
            if (isFailure(next))
                return next;
            if (next.data === undefined)
                return success({ bytes: concat(chunks, length), done: true });
            chunks.push(next.data);
            length += next.data.length;
        }
    }
    finally {
        stop();
    }
    return success({ bytes: concat(chunks, length), done: false });
}
/**
 * One chunk, `undefined` at the end; a source error becomes a `"truncated"` failure, and an
 * `ImageError` the source raises (an abort, say) is kept as it is.
 */
async function readChunk(reader, format) {
    try {
        let next = await reader.read();
        return success(next.done ? undefined : next.value);
    }
    catch (error) {
        if (error instanceof ImageError)
            return failure(error);
        return failure(new ImageError(format, "truncated", "The byte stream failed before it ended", {
            cause: error,
        }));
    }
}
/** `chunks` joined into one buffer of `length` bytes, reusing a lone chunk. */
function concat(chunks, length) {
    if (chunks.length === 1 && chunks[0])
        return chunks[0];
    let bytes = new Uint8Array(length);
    let offset = 0;
    for (let chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    return bytes;
}
