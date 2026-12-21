import { failure, isFailure, success } from "../../../result/dist/index.js";
import { abortError } from "../abort.js";
import { ImageError } from "../image.js";
import { deserializeError, serializeError } from "./protocol.js";
/** The job never reached its handler, so nothing was consumed and it can run inline instead. */
export const UNAVAILABLE = Symbol("unavailable");
/**
 * Runs the session to its outcome, once the thread is free for the next job. Resolves to
 * `UNAVAILABLE` when the thread failed before its handler ran (a handler file it could not
 * import), so the caller can run the job inline.
 */
export async function runSession(session) {
    let { port1, port2 } = new MessageChannel();
    let ready = false;
    let closed = false;
    let send = (message, transfer = []) => {
        if (!closed)
            port1.postMessage(message, transfer);
    };
    let outcome = new Promise((resolve) => {
        port1.onmessage = (event) => {
            let message = event.data;
            if (message.type === "ready") {
                ready = true;
                return session.feed(send);
            }
            if (message.type === "done") {
                session.done(message.fields);
                return resolve(success(undefined));
            }
            if (message.type === "error")
                return resolve(failure(asImageError(message.error)));
            session.output(message, send);
        };
    });
    let offloaded = session.runner.offload(session.declaration, {
        args: [port2, session.request],
        transfer: [port2, ...session.transfer],
        signal: session.signal,
    });
    try {
        let result = await offloaded;
        if (!isFailure(result))
            return await outcome;
        if (!ready && result.error.code === "failed") {
            if (!isCloneError(result.error.cause))
                session.disable();
            return UNAVAILABLE;
        }
        return failure(fromThreadError(session, result.error));
    }
    finally {
        closed = true;
        port1.onmessage = null;
        port1.close();
    }
}
/** Whether `cause` is a value that could not cross to the thread, rather than a missing handler. */
function isCloneError(cause) {
    return cause instanceof Error && cause.name === "DataCloneError";
}
/** The `ImageError` a failed job sent, rebuilt with its format and code. */
function asImageError(serialized) {
    let error = deserializeError(serialized);
    if (error instanceof ImageError)
        return error;
    return new ImageError("unknown", "corrupt", error.message, { cause: error });
}
/** The `ImageError` for a job the thread ended: aborted, closed, crashed or thrown. */
function fromThreadError(session, error) {
    let { format, role, signal } = session;
    if (error.code === "aborted")
        return abortError(format, signal);
    if (error.code === "closed") {
        return new ImageError(format, "aborted", `The pool closed before the ${format} work finished`, {
            cause: error,
        });
    }
    if (error.code === "crashed") {
        return new ImageError(format, "corrupt", `The thread running the ${role} crashed`, {
            cause: error,
        });
    }
    return new ImageError(format, "corrupt", `The ${role} threw`, { cause: error.cause ?? error });
}
/** Sends why the caller's side stopped feeding, so the job ends the way an inline one would. */
export function sendFailure(send, error) {
    send({ type: "fail", error: serializeError(error) });
}
