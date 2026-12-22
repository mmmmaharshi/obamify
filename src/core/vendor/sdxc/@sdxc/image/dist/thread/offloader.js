import { createThreads, Pool } from "../../../threads/dist/index.js";
/** One runner per pool, shared by every codec's tasks; task names are unique per contract. */
const RUNNERS = new WeakMap();
/** The runner on the shared pool, created on the first job that may run on a thread. */
let sharedRunner;
/**
 * The pool `thread` names: the given one, or the one every runner shares. Creating it starts
 * no thread; the first job sent to it does.
 */
export function poolOf(thread) {
    if (thread instanceof Pool)
        return thread;
    sharedRunner ??= createThreads({ tasks: {} });
    return sharedRunner.pool;
}
/**
 * Whether a job of `pixels` goes to a thread: never for `false`, always for `true` or a pool,
 * and when unset, once it holds `minPixels` or more.
 */
export function wantsThread(thread, pixels, minPixels) {
    if (thread === false)
        return false;
    if (thread === undefined)
        return pixels >= minPixels;
    return true;
}
/** The runner for `pool`, created once. */
function runnerOf(pool) {
    let runner = RUNNERS.get(pool);
    if (!runner) {
        runner = createThreads({ tasks: {}, pool });
        RUNNERS.set(pool, runner);
    }
    return runner;
}
/**
 * One codec task and the file that handles it. The handler loads on the first job that wants
 * a thread; it is used only when it sits in a module of its own, since a thread imports it by
 * URL and a bundle that folded it into the caller's file would run the caller's whole bundle.
 *
 * @template D - The task's declaration
 * @example const DECODE = new Offloader(taskset.jpeg.decode, () => import("./decode.task.js"), import.meta.url);
 */
export class Offloader {
    /** The task the handler runs. */
    declaration;
    #load;
    #caller;
    #handler;
    #broken = false;
    /**
     * @param declaration - The codec's task
     * @param load - Imports the handler file, e.g. `() => import("./decode.task.js")`
     * @param caller - The `import.meta.url` of the module that offloads
     */
    constructor(declaration, load, caller) {
        this.declaration = declaration;
        this.#load = load;
        this.#caller = String(caller);
    }
    /**
     * The runner for `pool` with the handler mapped, or `undefined` when the job runs inline:
     * the pool has no threads, the handler shares the caller's file, or a thread failed to load it.
     */
    async runner(pool) {
        if (!pool.threaded || this.#broken)
            return undefined;
        let handler = await this.#loadHandler();
        if (!handler)
            return undefined;
        let runner = runnerOf(pool);
        return runner.map(this.declaration, handler);
    }
    /** Sends this codec's later jobs inline, after a thread could not load the handler. */
    disable() {
        this.#broken = true;
    }
    /** The handler, once; `undefined` when it cannot be imported or shares the caller's file. */
    #loadHandler() {
        this.#handler ??= this.#load().then((module) => (module.default.url === this.#caller ? undefined : module.default), () => undefined);
        return this.#handler;
    }
}
