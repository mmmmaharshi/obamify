import { task, tasks } from "../../threads/dist/index.js";
export default tasks({
    webp: {
        decode: task(),
        encode: task(),
    },
});
