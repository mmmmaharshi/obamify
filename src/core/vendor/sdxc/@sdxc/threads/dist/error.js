/**
 * The one error a job's result carries when it did not produce a value, with a code a caller
 * branches on: the caller gave up, the thread died, the job threw, or the pool shut down. The
 * job's own error, rebuilt on this side, is the `cause`.
 *
 * @author [Sergio Xalambrí](https://sergiodxa.com)
 * @copyright Sergio Xalambrí 2026
 */
/** Why a job has no value; `cause` holds the signal's reason, the crash or the job's error. */
export class ThreadError extends Error {
    name = "ThreadError";
    /** What went wrong, the field a caller branches on. */
    code;
    /**
     * @param code - What went wrong
     * @param message - A description for logs, naming the module and export
     * @param options - The underlying error or abort reason, as `cause`
     */
    constructor(code, message, options) {
        super(message, options);
        this.code = code;
    }
}
