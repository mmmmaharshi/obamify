import { failure, isFailure, success } from "../../../result/dist/index.js";
import { abortError } from "../abort.js";
import { ImageError } from "../image.js";
import { poolOf, wantsThread } from "./offloader.js";
import { deserializeError, serializeError } from "./protocol.js";
import { UNAVAILABLE, runSession, sendFailure } from "./session.js";
/** The run options every codec takes, which stay on the caller's side. */
const RUN_OPTIONS = new Set(["signal", "budget", "maxPixels", "thread"]);
/** A signal that never aborts: a job on a thread is terminated instead. */
const NEVER = new AbortController().signal;
/**
 * The encoder a codec hands `EncodedImage`: inline for `thread: false`, on runtimes without
 * threads and for small images, and otherwise on a thread, fed the source's rows as they decode.
 *
 * @example return new EncodedImage(FORMAT, input, options, threadedEncoder({ ... }));
 */
export function threadedEncoder(spec) {
    return async (job) => {
        if (job.thread === false)
            return await spec.encoder(job);
        let pool = poolOf(job.thread);
        if (!pool.threaded)
            return await spec.encoder(job);
        let info = await job.info();
        if (isFailure(info))
            return await spec.encoder(job);
        let pixels = info.data.width * info.data.height;
        if (!wantsThread(job.thread, pixels, spec.minPixels))
            return await spec.encoder(job);
        let runner = await spec.offloader.runner(pool);
        if (!runner)
            return await spec.encoder(job);
        let bands = await producing(job.bands().getReader(), job.signal);
        if (!bands)
            return failure(abortError(spec.format, job.signal));
        let request = {
            format: spec.format,
            info: info.data,
            whole: spec.whole ?? false,
            options: codecOptions(spec.options),
        };
        let outcome = await runSession({
            format: spec.format,
            role: "encoder",
            runner,
            declaration: spec.offloader.declaration,
            request,
            transfer: [],
            signal: job.signal,
            feed: (send) => void pump(bands, send),
            output: (message) => {
                if (message.type === "chunk")
                    job.write(message.data);
            },
            done: () => undefined,
            disable: () => spec.offloader.disable(),
        });
        if (outcome !== UNAVAILABLE)
            return outcome;
        bands.cancel().catch(() => undefined);
        return await spec.encoder(job);
    };
}
/** The caller's options without the run options, which cannot or need not cross. */
export function codecOptions(options) {
    let codec = {};
    for (let [key, value] of Object.entries(options)) {
        if (!RUN_OPTIONS.has(key) && value !== undefined)
            codec[key] = value;
    }
    return codec;
}
/**
 * `reader` once its first band, end or failure has arrived, replaying it to the next read; a
 * job waits here before it takes a thread, so every job holding a thread has a source already
 * producing on a thread or inline, and concurrent chains never fill the pool with jobs waiting
 * on sources queued behind them. Resolves `undefined` once `signal` aborts first.
 */
export async function producing(reader, signal) {
    let first = reader.read().then((result) => ({ result }), (error) => ({ error }));
    let onAbort = () => undefined;
    let aborted = new Promise((resolve) => {
        onAbort = () => resolve(undefined);
        if (signal.aborted)
            onAbort();
        signal.addEventListener("abort", onAbort, { once: true });
    });
    let arrived = await Promise.race([first, aborted]);
    signal.removeEventListener("abort", onAbort);
    if (!arrived) {
        reader.cancel(signal.reason).catch(() => undefined);
        return undefined;
    }
    let held = arrived;
    return {
        read: async () => {
            let next = held;
            held = undefined;
            if (!next)
                return await reader.read();
            if ("error" in next)
                throw next.error;
            return next.result;
        },
        cancel: (reason) => reader.cancel(reason),
    };
}
/** Sends the source's bands to the job as they decode, each copied out of the source's buffer. */
export async function pump(reader, send) {
    try {
        while (true) {
            let next = await reader.read();
            if (next.done)
                return send({ type: "end" });
            let { y, height } = next.value;
            let data = next.value.data.slice();
            send({ type: "band", y, height, data }, [data.buffer]);
        }
    }
    catch (error) {
        sendFailure(send, error);
    }
}
/**
 * Runs a codec's encoder on the thread for one job: the source arrives as bands on the port,
 * the file goes back in chunks, then the outcome. Call it from the codec's task handler; the
 * encoder runs unsliced, since nothing else waits on this thread.
 *
 * @param port - The job's port, the first argument of the task
 * @param request - The second argument of the task
 * @param encoder - Runs the codec's encoder with its options and the request
 * @example export default createTask(import.meta.url, taskset.jpeg.encode, (port, request) => serveEncode(port, request, (job, options) => encodeJPEG(job, options)));
 */
export async function serveEncode(port, request, encoder) {
    let source = new BandSource(request);
    port.onmessage = (event) => source.receive(event.data);
    let send = (message, transfer = []) => port.postMessage(message, transfer);
    let job = {
        info: async () => success(request.info),
        bands: () => source.bands(),
        image: () => source.image(),
        write: (chunk) => {
            if (chunk.length === 0)
                return;
            let data = chunk.slice();
            send({ type: "chunk", data }, [data.buffer]);
        },
        signal: NEVER,
        budget: Infinity,
        thread: false,
    };
    send({ type: "ready" });
    let result = await encoder(job, request.options, request);
    if (isFailure(result))
        send({ type: "error", error: serializeError(result.error) });
    else
        send({ type: "done", fields: {} });
    port.close();
}
/** The source's bands as they arrive on the thread, replayed to every reader. */
export class BandSource {
    #bands = [];
    #ended = false;
    #error;
    #waiters = [];
    #request;
    /** @param request - The job's request, whose header sizes the image */
    constructor(request) {
        this.#request = request;
    }
    /** Records a band, the end of the source, or why it failed. */
    receive(message) {
        let { width } = this.#request.info;
        if (message.type === "band") {
            this.#bands.push({ y: message.y, width, height: message.height, data: message.data });
        }
        else if (message.type === "end")
            this.#ended = true;
        else if (message.type === "fail")
            this.#error = deserializeError(message.error);
        else
            return;
        let waiters = this.#waiters;
        this.#waiters = [];
        for (let wake of waiters)
            wake();
    }
    /** The bands from the top, as they arrive. */
    bands() {
        let index = 0;
        return new ReadableStream({
            pull: async (controller) => {
                while (true) {
                    let band = this.#bands[index];
                    if (band) {
                        index += 1;
                        return controller.enqueue(band);
                    }
                    if (this.#error)
                        return controller.error(this.#error);
                    if (this.#ended)
                        return controller.close();
                    await this.#next();
                }
            },
        }, { highWaterMark: 0 });
    }
    /** Every pixel, once the last band has arrived; a lone band is the image itself. */
    async image() {
        while (!this.#ended && !this.#error)
            await this.#next();
        let { format, info } = this.#request;
        if (this.#error) {
            if (this.#error instanceof ImageError)
                return failure(this.#error);
            return failure(new ImageError(format, "corrupt", "The source failed", { cause: this.#error }));
        }
        let { width, height } = info;
        let [first] = this.#bands;
        if (this.#bands.length === 1 && first && first.y === 0 && first.height === height) {
            return success({ width, height, data: first.data });
        }
        let data = new Uint8ClampedArray(width * height * 4);
        for (let band of this.#bands)
            data.set(band.data, band.y * width * 4);
        return success({ width, height, data });
    }
    /** Resolves on the next band, the end or a failure. */
    #next() {
        return new Promise((resolve) => this.#waiters.push(resolve));
    }
}
