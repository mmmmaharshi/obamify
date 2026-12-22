import { JOB_LOOP } from "./types.js";
/** The worker's whole program: the job loop on the worker's global scope. */
const SOURCE = `${JOB_LOOP}
self.onmessage = (event) => handle(event.data, (reply, transfer) => self.postMessage(reply, transfer));
`;
/** Whether this runtime has module workers, checked once when the module loads. */
const HAS_WORKERS = typeof Worker === "function";
/** The program's `blob:` URL, created once per page or process that can start workers. */
const SOURCE_URL = HAS_WORKERS
    ? URL.createObjectURL(new Blob([SOURCE], { type: "text/javascript" }))
    : "";
/**
 * Starts a module worker. An uncaught error inside it counts as a crash: browsers keep such a
 * worker running, but its job will never answer, so it is terminated and reported once.
 */
function spawnWorker(listener) {
    let worker = new Worker(SOURCE_URL, { type: "module" });
    let ended = false;
    let crash = (error) => {
        if (ended)
            return;
        ended = true;
        worker.terminate();
        listener.exit(error);
    };
    worker.addEventListener("message", (event) => listener.message(event.data));
    worker.addEventListener("error", (event) => {
        event.preventDefault();
        crash(event.error instanceof Error ? event.error : new Error(event.message || "The thread crashed"));
    });
    worker.addEventListener("messageerror", () => crash(new Error("A message from the thread could not be read")));
    return {
        post: (request, transfer) => worker.postMessage(request, transfer),
        ref: () => worker.ref?.(),
        unref: () => worker.unref?.(),
        terminate() {
            ended = true;
            worker.terminate();
        },
    };
}
/** Module workers, or inline jobs where the runtime has no `Worker`. */
export default {
    variant: "web",
    spawn: HAS_WORKERS ? spawnWorker : undefined,
};
