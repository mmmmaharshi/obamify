import { failure, isFailure, success, wrap } from "../../result/dist/index.js";
import { ThreadError } from "./error.js";
import { pool as sharedPool, RUN } from "./pool.js";
/** Whether `target` is a {@link Lazy} wrapper rather than a handler. */
function isLazy(target) {
    return "load" in target;
}
/**
 * Runs a contract's tasks on a pool. Every task a caller offloads must be mapped first; an
 * unmapped one resolves to a `failed` error naming it.
 *
 * @template T - The contract
 */
export class Threads {
    /** The contract this runner was created with. */
    tasks;
    /** The pool jobs run on: the shared one unless `createThreads` was given another. */
    pool;
    #mapped = new Map();
    #loaded = new Map();
    /**
     * @param options - The contract, and optionally a pool of its own
     */
    constructor(options) {
        this.tasks = options.tasks;
        this.pool = options.pool ?? sharedPool;
    }
    /**
     * Attaches the handler that runs `declaration`. Pass `lazy(() => import("./task.js"))` so its
     * file loads only when the task is first offloaded; mapping a task again replaces its handler.
     *
     * @returns This runner, for chaining
     */
    map(declaration, handler) {
        this.#mapped.set(declaration.name, handler);
        this.#loaded.delete(declaration.name);
        return this;
    }
    /**
     * Runs `declaration`'s handler on a warm thread (inline on Cloudflare Workers) with
     * `options.args`, resolving to its value. Arguments and results are structured-cloned except
     * what `transfer` and `thread.transfer()` move.
     *
     * @returns The task's value, or a `ThreadError`; this never rejects
     * @template D - The task's declaration
     * @example let html = await threads.offload(taskset.markdown.render, { args: [markdown], signal });
     */
    async offload(declaration, ...[options]) {
        let request = (options ?? {});
        let handler = await this.#handler(declaration.name);
        if (isFailure(handler))
            return handler;
        let result = await this.pool[RUN](handler.data, {
            args: request.args ?? [],
            signal: request.signal,
            transfer: request.transfer,
            progress: request.progress,
        });
        return result;
    }
    /** The loaded handler for `name`, loading a lazy one once and sharing that load. */
    #handler(name) {
        let mapped = this.#mapped.get(name);
        if (!mapped) {
            return Promise.resolve(failure(new ThreadError("failed", `No handler is mapped for ${name}`)));
        }
        if (!isLazy(mapped))
            return Promise.resolve(success(mapped));
        let loading = this.#loaded.get(name);
        if (!loading) {
            loading = wrap(async () => (await mapped.load()).default);
            this.#loaded.set(name, loading);
        }
        return loading.then((loaded) => {
            if (!isFailure(loaded))
                return loaded;
            this.#loaded.delete(name);
            return failure(new ThreadError("failed", `The handler for ${name} could not load: ${loaded.error.message}`, {
                cause: loaded.error,
            }));
        });
    }
}
/**
 * Creates the runner for a contract; map each task to its handler before offloading it.
 *
 * @param options - The contract, and optionally a pool of its own
 * @template T - The contract
 * @example let threads = createThreads({ tasks: taskset }).map(taskset.markdown.render, lazy(() => import("./render.js")));
 */
export function createThreads(options) {
    return new Threads(options);
}
