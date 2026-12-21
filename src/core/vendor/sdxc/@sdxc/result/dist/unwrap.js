/**
 * Extracts the success value from a Result or computes a fallback on
 * failure.
 *
 * @author [Sergio Xalambrí](https://sergiodxa.com)
 * @copyright Sergio Xalambrí 2026
 */
import { isSuccess } from "./is-success.js";
export function unwrap(result, fallback) {
    if (result instanceof Promise)
        return result.then((res) => unwrap(res, fallback));
    if (isSuccess(result))
        return result.data;
    if (fallback)
        return fallback(result.error);
    throw result.error;
}
