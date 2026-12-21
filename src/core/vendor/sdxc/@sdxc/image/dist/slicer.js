import { failure, success } from "../../result/dist/index.js";
import { abortError } from "./abort.js";
/**
 * Pixels a codec is assumed to finish per millisecond when the clock cannot tell. Kept below
 * the slowest measured codec (a 2400 × 1029 WebP at about 35 000 per ms), so a slice on a
 * frozen clock ends at or before its budget.
 */
const DEFAULT_PIXELS_PER_MS = 20_000;
/** Milliseconds of work between yields: half a 60 Hz frame, leaving the rest to the page. */
const DEFAULT_BUDGET_MS = 8;
/** The one `MessageChannel` every slicer posts through, and the yields waiting on it. */
const CHANNEL = { waiting: [] };
/**
 * One turn of the event loop, chosen once at load by feature checks alone: `scheduler.yield()`,
 * then workerd's `scheduler.wait(0)` or `setTimeout(0)`, then `setImmediate`, then a
 * `MessageChannel` message, each of which lets pending timers and I/O run first.
 */
const TICK = pickTick();
/**
 * A slicer for one decode or encode. `budget: Infinity` never yields, though an aborted
 * signal still ends the work at the next unit.
 *
 * @param format - The codec's `format`, which an `"aborted"` error reports
 * @example let slicer = createSlicer("jpeg", { signal, budget: 8 });
 * @example if (slicer.due(width * 16)) { let resumed = await slicer.yield(); if (isFailure(resumed)) return resumed; }
 */
export function createSlicer(format, options = {}) {
    let signal = options.signal;
    let budget = options.budget ?? DEFAULT_BUDGET_MS;
    let limit = budget * (options.pixelsPerMs ?? DEFAULT_PIXELS_PER_MS);
    let unbounded = budget === Infinity;
    let start = performance.now();
    let pixels = 0;
    /** The failure for an aborted signal, carrying its reason as `cause`. */
    function aborted() {
        return failure(abortError(format, signal));
    }
    return {
        due(covered) {
            if (signal?.aborted)
                return true;
            if (unbounded)
                return false;
            pixels += covered;
            if (pixels >= limit)
                return true;
            return performance.now() - start >= budget;
        },
        async yield() {
            if (signal?.aborted)
                return aborted();
            await TICK();
            if (signal?.aborted)
                return aborted();
            start = performance.now();
            pixels = 0;
            return success(undefined);
        },
    };
}
/**
 * Picks the yield that lets timers and network I/O run before the next slice. Bun, Node and
 * workerd run a `MessageChannel` message ahead of their I/O, so it serves only browsers, where
 * it is a real task and nested `setTimeout` is clamped.
 */
function pickTick() {
    let scheduler = globalThis.scheduler;
    if (typeof scheduler?.yield === "function")
        return scheduler.yield.bind(scheduler);
    if (typeof scheduler?.wait === "function") {
        let wait = scheduler.wait.bind(scheduler);
        return () => wait(0);
    }
    if (globalThis.navigator?.userAgent === "Cloudflare-Workers")
        return timeout;
    if (typeof globalThis.setImmediate === "function") {
        return () => new Promise((resolve) => setImmediate(resolve));
    }
    if (typeof MessageChannel === "function")
        return post;
    return timeout;
}
/** Resolves once timers get their next turn. */
function timeout() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}
/** Resolves on the shared channel's next message. */
function post() {
    let channel = CHANNEL.channel ?? open();
    return new Promise((resolve) => {
        CHANNEL.waiting.push(resolve);
        channel.port2.postMessage(null);
    });
}
/** Creates the shared channel; each message resolves the oldest waiting yield. */
function open() {
    let channel = new MessageChannel();
    channel.port1.onmessage = () => {
        CHANNEL.waiting.shift()?.();
    };
    CHANNEL.channel = channel;
    return channel;
}
