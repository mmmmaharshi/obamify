/**
 * The task contract: `task()` declares one task's signature and `tasks()` gathers them, in
 * groups, under the names a runner maps and a caller offloads. The contract holds types and
 * names only, so importing it loads no task code.
 *
 * @author [Sergio Xalambrí](https://sergiodxa.com)
 * @copyright Sergio Xalambrí 2026
 */
/** Marks the leaves of a contract, so `tasks()` tells a task from a group. */
const DECLARATION = Symbol("@sdxc/threads/task");
/**
 * Declares a task by its signature; give it a name by placing it in {@link tasks}.
 *
 * @template F - What a caller passes and gets back, e.g. `(markdown: string) => string`
 * @template P - What the handler reports through `thread.progress()`, if anything
 * @example let render = task<(markdown: string) => string>();
 */
export function task() {
    return { name: "", [DECLARATION]: true };
}
/** Whether `value` came from {@link task}. */
function isDeclaration(value) {
    return DECLARATION in value;
}
/** Names every task under `group` by its path from the contract's root. */
function name(group, prefix) {
    for (let [key, value] of Object.entries(group)) {
        let path = prefix ? `${prefix}.${key}` : key;
        if (isDeclaration(value))
            Object.assign(value, { name: path });
        else
            name(value, path);
    }
}
/**
 * The contract: every task an application offloads, in nested groups. Each task's `name`
 * becomes its dotted path, which runners map and threads look handlers up by.
 *
 * @param definition - Tasks from {@link task}, and groups of them
 * @returns The same object, its tasks named
 * @template T - The contract's shape
 * @example export default tasks({ markdown: { render: task<(markdown: string) => string>() } });
 */
export function tasks(definition) {
    name(definition, "");
    return definition;
}
