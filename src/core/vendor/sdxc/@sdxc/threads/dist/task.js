/**
 * Binds `declaration` to the function that runs it. Export the result as the default of a file
 * of its own, and pass that file's `import.meta.url`: a thread imports it to find the handler.
 *
 * @param url - This file's `import.meta.url`
 * @param declaration - The task from the contract
 * @param run - Runs the task; its parameters and return value are typed from the contract
 * @template D - The task's declaration
 * @example export default createTask(import.meta.url, taskset.markdown.render, (markdown) => toHTML(markdown));
 */
export function createTask(url, declaration, run) {
    return { url: String(url), name: declaration.name, run };
}
/**
 * Defers a handler file until its task is first offloaded; a static `import()` here is what
 * lets a bundler split the file into a chunk of its own.
 *
 * @param load - Imports the handler file, e.g. `() => import("./tasks/render.js")`
 * @template Target - What the file default-exports
 * @example threads.map(taskset.markdown.render, lazy(() => import("./tasks/markdown/render.js")));
 */
export function lazy(load) {
    return { load };
}
