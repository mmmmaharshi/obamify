/**
 * Pattern-matching dispatch for `Result`, unifying the sync and async cases
 * behind a single call.
 *
 * @author [Sergio Xalambrí](https://sergiodxa.com)
 * @copyright Sergio Xalambrí 2026
 */
import { isSuccess } from "./is-success.js";
export function match(result, handlers) {
    if (result instanceof Promise)
        return result.then((res) => match(res, handlers));
    if (isSuccess(result))
        return handlers.success(result.data);
    return handlers.failure(result.error);
}
