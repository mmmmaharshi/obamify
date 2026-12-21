/**
 * Converts throwing functions into Result-returning functions.
 *
 * @author [Sergio Xalambrí](https://sergiodxa.com)
 * @copyright Sergio Xalambrí 2026
 */
import { failure } from "./failure.js";
import { success } from "./success.js";
export function wrap(fn) {
    try {
        let result = fn();
        if (result instanceof Promise)
            return result.then(success).catch(failure);
        return success(result);
    }
    catch (error) {
        if (error instanceof Error)
            return failure(error);
        return failure(new Error(String(error)));
    }
}
