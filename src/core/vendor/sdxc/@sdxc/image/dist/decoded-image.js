import { failure, isFailure, isSuccess, success } from "../../result/dist/index.js";
import { abortable, abortError, disposedReason, settle } from "./abort.js";
import { iterate, readAll, toByteSource } from "./byte-stream.js";
import { ImageErrorEvent, ImageHeaderEvent, ImageProgressEvent, ProgressReporter, } from "./events.js";
import { ImageError } from "./image.js";
import { DEFAULT_MAX_PIXELS } from "./max-pixels.js";
/** How to stop a decode from outside, for an encode whose caller aborted while reading it. */
const CANCELLERS = new WeakMap();
/** Lets {@link cancelDecode} stop `target`; `cancel` aborts its work with `reason`. */
export function registerCanceller(target, cancel) {
    CANCELLERS.set(target, cancel);
}
/** Aborts the decode behind `target` with `reason`, when this package created it. */
export function cancelDecode(target, reason) {
    CANCELLERS.get(target)?.(reason);
}
/** How to reach the buffer a decode writes its rows into, once its header is reported. */
const BUFFERS = new WeakMap();
/**
 * The full-size image `target` publishes its rows into, so a step that changes no pixel can
 * report the same buffer and stream its rows as they land; `undefined` before the header, or
 * for a decode another installed copy of this package created.
 */
export function decodeBuffer(target) {
    return BUFFERS.get(target)?.();
}
/**
 * Whether `input` is a decode rather than pixels in memory, told by its `image()` method so a
 * `DecodedImage` from another installed copy of this package is recognised too.
 */
export function isDecodedImage(input) {
    return "image" in input && typeof input.image === "function";
}
/**
 * An `Image` already in memory as a `DecodedImage`, for a codec whose rows all arrive at once
 * and for tests. The header reports `format` (default `"rgba"`), `alpha` (default `true`), and
 * any `orientation` and `metadata` given.
 *
 * @template Decoded - The pixels plus any fields they carry
 * @example let source = decoded({ width, height, data });
 */
export function decoded(image, info = {}) {
    let format = info.format ?? "rgba";
    let { width, height } = image;
    return new DecodedImage(format, undefined, undefined, async (job) => {
        let header = { ...info, format, width, height, alpha: info.alpha ?? true };
        let resumed = await job.header(header, image);
        if (isFailure(resumed))
            return resumed;
        job.rows(height);
        return success(undefined);
    });
}
/** A `DecodedImage` whose every reader fails with `error`. */
export function failedDecode(error) {
    return new DecodedImage(error.format, undefined, undefined, async () => failure(error));
}
/**
 * A decode, returned at once like a `Response` body: the caller awaits the reader it wants,
 * iterates its bands, or listens for its events. Readers may be called any number of times in
 * any order; `decoder` runs once, on the first call, and a failure reaches every reader.
 *
 * @template Decoded - The pixels plus any fields the format reports, such as JPEG's orientation
 * @example return new DecodedImage("png", input, options, (job) => decodePNG(job));
 * @example for await (let band of jpeg.decode(response.body)) draw(band);
 * @example await using decoding = images.decode(request.body, { signal: request.signal });
 */
export class DecodedImage extends EventTarget {
    #run;
    #own = new AbortController();
    #signal;
    #format;
    #input;
    #budget;
    #maxPixels;
    #thread;
    #decoder;
    /**
     * Watches the caller's signal from the start, so an abort before any reader frees `input`;
     * nothing is read until a reader is called.
     *
     * @param format - The codec's `format`, which errors report
     * @param input - What the decoder reads through its job
     * @param options - The caller's signal, budget and pixel limit
     * @param decoder - The codec's work
     */
    constructor(format, input, options, decoder) {
        super();
        this.#format = format;
        this.#input = input === undefined ? undefined : toByteSource(input);
        this.#budget = options?.budget;
        this.#maxPixels = options?.maxPixels ?? DEFAULT_MAX_PIXELS;
        this.#thread = options?.thread;
        this.#decoder = decoder;
        this.#signal = options?.signal
            ? AbortSignal.any([options.signal, this.#own.signal])
            : this.#own.signal;
        registerCanceller(this, (reason) => this.#own.abort(reason));
        BUFFERS.set(this, () => this.#run?.image);
        if (this.#input instanceof ReadableStream)
            this.#cancelInputOnEarlyAbort(this.#input);
    }
    addEventListener(type, listener, options) {
        super.addEventListener(type, listener, options);
    }
    removeEventListener(type, listener, options) {
        super.removeEventListener(type, listener, options);
    }
    /**
     * The bands from the top as they decode, replayed from the first row by every iteration;
     * a failure rejects the loop with the `ImageError`, and leaving early stops nothing else.
     */
    [Symbol.asyncIterator]() {
        return iterate(this.bands());
    }
    /**
     * Aborts unfinished work with an `"AbortError"` `DOMException`, which fails the readers with
     * `"aborted"` and cancels the input, releasing a decode paused after its header. Once the
     * decode has finished it changes nothing.
     */
    async [Symbol.asyncDispose]() {
        cancelDecode(this, disposedReason());
    }
    /**
     * The header's facts, as soon as the header has arrived. Read alone, the decode pauses after
     * the header, holding its input until `bands()` or `image()` resumes it or the signal aborts.
     */
    info() {
        return this.#ensure(false).header();
    }
    /**
     * Rows from the top as they decode, as views of the one full-size buffer; every call replays
     * from the first row, and a failure errors the stream with the `ImageError`.
     */
    bands() {
        return this.#ensure(true).bands();
    }
    /** Every pixel, once the last row has decoded. */
    image() {
        return this.#ensure(true).finished();
    }
    /** The run that serves a reader, started and told whether pixels are wanted. */
    #ensure(pixels) {
        let run = this.#run;
        if (!run) {
            run = new DecodeRun(this, this.#format, this.#input, this.#signal, { budget: this.#budget, maxPixels: this.#maxPixels, thread: this.#thread }, this.#decoder);
            this.#run = run;
        }
        if (pixels)
            run.wantPixels();
        run.start();
        return run;
    }
    /** Cancels `input` with the signal's reason if the caller aborts before any reader starts. */
    #cancelInputOnEarlyAbort(input) {
        let signal = this.#signal;
        let cancel = () => {
            if (!this.#run)
                settle(input.cancel(signal.reason));
        };
        if (signal.aborted)
            cancel();
        else
            signal.addEventListener("abort", cancel, { once: true });
    }
}
/**
 * One execution of a decoder: the header, the rows published so far and the outcome, with the
 * waiters every reader parks on until one of them changes.
 *
 * @template Decoded - The pixels plus the format's own fields
 */
class DecodeRun {
    info;
    image;
    rows = 0;
    outcome;
    #wantsPixels = false;
    #started = false;
    #waiters = [];
    #inner = new AbortController();
    #input;
    #target;
    #progress;
    #format;
    #source;
    #signal;
    #limits;
    #decoder;
    #onAbort = () => this.fail(abortError(this.#format, this.#signal), this.#signal.reason);
    /**
     * Holds what the decoder needs; nothing runs until {@link DecodeRun.start}.
     *
     * @param target - The decode its events are dispatched on
     */
    constructor(target, format, source, signal, limits, decoder) {
        this.#target = target;
        this.#progress = new ProgressReporter(target, () => this.rows, () => new ImageProgressEvent(this.rows, this.image?.height ?? 0));
        this.#format = format;
        this.#source = source;
        this.#signal = signal;
        this.#limits = limits;
        this.#decoder = decoder;
    }
    /** Marks that a reader needs rows, which resumes a decoder paused at its header. */
    wantPixels() {
        if (this.#wantsPixels)
            return;
        this.#wantsPixels = true;
        this.#wake();
    }
    /** Runs the decoder once; an already-aborted signal fails the run without starting it. */
    start() {
        if (this.#started)
            return;
        this.#started = true;
        if (this.#signal.aborted)
            return this.#onAbort();
        this.#signal.addEventListener("abort", this.#onAbort, { once: true });
        let decoding;
        try {
            decoding = this.#decoder(this.#job());
        }
        catch (error) {
            decoding = Promise.reject(error);
        }
        decoding.then((result) => this.#finish(result), (error) => this.fail(new ImageError(this.#format, "corrupt", "The decoder threw", { cause: error })));
    }
    /** The header once it arrives, or the failure that came first. */
    header() {
        return this.#until(() => {
            if (this.info)
                return success(this.info);
            if (this.outcome && isFailure(this.outcome))
                return this.outcome;
            return undefined;
        });
    }
    /** The outcome once the run ends. */
    finished() {
        return this.#until(() => this.outcome);
    }
    /**
     * A fresh stream over the rows: what is final now as one band, then each later batch; a
     * failure errors it once the rows that were final are out.
     */
    bands() {
        let emitted = 0;
        return new ReadableStream({
            pull: async (controller) => {
                while (true) {
                    let outcome = this.outcome;
                    let image = this.image;
                    if (image && this.rows > emitted) {
                        controller.enqueue(band(image, emitted, this.rows));
                        emitted = this.rows;
                        if (outcome && isSuccess(outcome) && emitted >= image.height)
                            controller.close();
                        return;
                    }
                    if (outcome && isFailure(outcome))
                        return controller.error(outcome.error);
                    if (outcome)
                        return controller.close();
                    await this.#next();
                }
            },
        }, { highWaterMark: 0 });
    }
    /**
     * Ends the run with `error` and cancels the input with `reason`; the first outcome wins.
     *
     * @param reason - What the input stream is cancelled with; the error itself by default
     */
    fail(error, reason = error) {
        if (this.outcome)
            return;
        this.outcome = failure(error);
        this.#release(reason);
        this.#wake();
        this.#progress.flush();
        this.#target.dispatchEvent(new ImageErrorEvent(error));
    }
    /** The job the decoder reads its input through and reports progress to. */
    #job() {
        return {
            input: this.#stream(),
            bytes: () => this.#bytes(),
            signal: this.#inner.signal,
            budget: this.#limits.budget,
            maxPixels: this.#limits.maxPixels,
            thread: this.#limits.thread,
            header: (info, image) => this.#header(info, image),
            rows: (count) => this.#rows(count),
        };
    }
    /** The input as a stream behind the run's signal, created once when the decoder starts. */
    #stream() {
        if (this.#input)
            return this.#input;
        let source = this.#source;
        let raw = source instanceof ReadableStream
            ? source
            : new ReadableStream({
                start(controller) {
                    if (source && source.length > 0)
                        controller.enqueue(source);
                    controller.close();
                },
            });
        this.#input = abortable(raw, this.#format, this.#inner.signal);
        return this.#input;
    }
    /** The whole input, without a copy when it was a buffer. */
    async #bytes() {
        if (!(this.#source instanceof ReadableStream)) {
            return success(this.#source ?? new Uint8Array(0));
        }
        return await readAll(this.#stream(), this.#format, this.#inner.signal);
    }
    /**
     * Publishes the header, which resolves `info()` at once, then holds the decoder until a
     * reader wants pixels; resolves to the failure that ended the run instead, such as an abort.
     */
    async #header(info, image) {
        if (!this.outcome && !this.info) {
            let problem = headerProblem(info, image);
            if (problem)
                this.fail(new ImageError(this.#format, "corrupt", problem));
            else {
                this.info = info;
                this.image = image;
                this.#wake();
                this.#target.dispatchEvent(new ImageHeaderEvent(info));
            }
        }
        return await this.#until(() => {
            if (this.outcome && isFailure(this.outcome))
                return this.outcome;
            if (this.outcome || this.#wantsPixels)
                return success(undefined);
            return undefined;
        });
    }
    /** Publishes the rows final so far, ignoring a count that goes backwards or past the end. */
    #rows(count) {
        let image = this.image;
        if (!image || this.outcome)
            return;
        let rows = Math.min(Math.floor(count), image.height);
        if (rows <= this.rows)
            return;
        this.rows = rows;
        this.#wake();
        this.#progress.schedule();
    }
    /** Settles the run from the decoder's result, unless it already ended. */
    #finish(result) {
        if (this.outcome)
            return;
        if (isFailure(result))
            return this.fail(result.error);
        let image = this.image;
        if (!image) {
            return this.fail(new ImageError(this.#format, "corrupt", "The decoder finished without a header"));
        }
        this.rows = image.height;
        this.outcome = success(image);
        this.#release(undefined);
        this.#wake();
        this.#progress.flush();
        this.#target.dispatchEvent(new Event("load"));
    }
    /** Stops watching the caller's signal and cancels whatever input is left. */
    #release(reason) {
        this.#signal.removeEventListener("abort", this.#onAbort);
        if (!this.#inner.signal.aborted)
            this.#inner.abort(reason);
        if (!this.#input && this.#source instanceof ReadableStream) {
            settle(this.#source.cancel(reason));
        }
    }
    /**
     * The first value `read` returns, rechecked after every change.
     *
     * @template T - What the reader waits for
     */
    async #until(read) {
        while (true) {
            let value = read();
            if (value !== undefined)
                return value;
            await this.#next();
        }
    }
    /** Resolves on the run's next change. */
    #next() {
        return new Promise((resolve) => this.#waiters.push(resolve));
    }
    /** Wakes every reader parked on {@link DecodeRun.next}. */
    #wake() {
        let waiters = this.#waiters;
        this.#waiters = [];
        for (let resolve of waiters)
            resolve();
    }
}
/** Rows `from` to `to` of `image` as a band viewing its buffer. */
function band(image, from, to) {
    let stride = image.width * 4;
    return {
        y: from,
        width: image.width,
        height: to - from,
        data: image.data.subarray(from * stride, to * stride),
    };
}
/** Why a reported header cannot describe `image`, or `undefined` when they agree. */
function headerProblem(info, image) {
    if (info.width !== image.width || info.height !== image.height) {
        return `The header says ${info.width}×${info.height}, the image is ${image.width}×${image.height}`;
    }
    if (image.data.length !== image.width * image.height * 4) {
        return `The image holds ${image.data.length} bytes, expected ${image.width * image.height * 4}`;
    }
    return undefined;
}
