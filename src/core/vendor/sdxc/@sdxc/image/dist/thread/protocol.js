import { ImageError } from "../image.js";
/** `error` flattened for `postMessage`, keeping an `ImageError`'s format and code. */
export function serializeError(error) {
    if (error instanceof ImageError) {
        return {
            name: error.name,
            message: error.message,
            image: { format: error.format, code: error.code },
        };
    }
    if (error instanceof Error)
        return { name: error.name, message: error.message };
    return { name: "Error", message: String(error) };
}
/** The error `serializeError` flattened, an `ImageError` again when it was one. */
export function deserializeError(serialized) {
    if (serialized.image) {
        return new ImageError(serialized.image.format, serialized.image.code, serialized.message);
    }
    let error = new Error(serialized.message);
    error.name = serialized.name;
    return error;
}
