var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {
      get: all[name],
      enumerable: true,
      configurable: true
    });
};
var __esm = (fn, res, err) => () => {
  if (fn)
    try {
      res = fn(fn = 0);
    } catch (e) {
      err = [e];
    }
  if (err)
    throw err[0];
  return res;
};

// src/core/vendor/sdxc/@sdxc/result/dist/success.js
function success(data) {
  return { status: "success", data };
}

// src/core/vendor/sdxc/@sdxc/result/dist/failure.js
function failure(error) {
  return { status: "failure", error };
}

// src/core/vendor/sdxc/@sdxc/result/dist/is-success.js
function isSuccess(result) {
  return result.status === "success";
}

// src/core/vendor/sdxc/@sdxc/result/dist/is-failure.js
function isFailure(result) {
  return result.status === "failure";
}

// src/core/vendor/sdxc/@sdxc/result/dist/succeeded.js
var init_succeeded = () => {};

// src/core/vendor/sdxc/@sdxc/result/dist/failed.js
var init_failed = () => {};

// src/core/vendor/sdxc/@sdxc/result/dist/unwrap.js
var init_unwrap = () => {};

// src/core/vendor/sdxc/@sdxc/result/dist/match.js
var init_match = () => {};

// src/core/vendor/sdxc/@sdxc/result/dist/retry.js
var init_retry = () => {};

// src/core/vendor/sdxc/@sdxc/result/dist/wrap.js
function wrap(fn) {
  try {
    let result = fn();
    if (result instanceof Promise)
      return result.then(success).catch(failure);
    return success(result);
  } catch (error) {
    if (error instanceof Error)
      return failure(error);
    return failure(new Error(String(error)));
  }
}
var init_wrap = () => {};

// src/core/vendor/sdxc/@sdxc/result/dist/partition.js
var init_partition = () => {};

// src/core/vendor/sdxc/@sdxc/result/dist/index.js
var init_dist = __esm(() => {
  init_succeeded();
  init_failed();
  init_unwrap();
  init_match();
  init_retry();
  init_wrap();
  init_partition();
});

// src/core/vendor/sdxc/@sdxc/image/dist/image.js
var ImageError;
var init_image = __esm(() => {
  ImageError = class ImageError extends Error {
    name = "ImageError";
    format;
    code;
    constructor(format, code, message, options) {
      super(message, options);
      this.format = format;
      this.code = code;
    }
  };
});

// src/core/vendor/sdxc/@sdxc/image/dist/abort.js
function abortError(format, signal) {
  return new ImageError(format, "aborted", `The ${format} work was aborted`, {
    cause: signal?.reason
  });
}
function cancelOnAbort(reader, signal) {
  if (!signal)
    return () => {
      return;
    };
  let onAbort = () => settle(reader.cancel(signal.reason));
  signal.addEventListener("abort", onAbort, { once: true });
  return () => signal.removeEventListener("abort", onAbort);
}
function abortable(stream, format, signal) {
  if (!signal)
    return stream;
  let reader = stream.getReader();
  let onAbort = () => {
    return;
  };
  return new ReadableStream({
    start(controller) {
      onAbort = () => {
        controller.error(abortError(format, signal));
        settle(reader.cancel(signal.reason));
      };
      if (signal.aborted)
        onAbort();
      else
        signal.addEventListener("abort", onAbort, { once: true });
    },
    async pull(controller) {
      try {
        let next = await reader.read();
        if (signal.aborted)
          return;
        if (!next.done)
          return controller.enqueue(next.value);
        signal.removeEventListener("abort", onAbort);
        controller.close();
      } catch (error) {
        signal.removeEventListener("abort", onAbort);
        controller.error(error);
      }
    },
    cancel(reason) {
      signal.removeEventListener("abort", onAbort);
      return reader.cancel(reason);
    }
  }, { highWaterMark: 0 });
}
function disposedReason() {
  return new DOMException("The image was disposed before its work finished", "AbortError");
}
function settle(promise) {
  promise.then(undefined, () => {
    return;
  });
}
var init_abort = __esm(() => {
  init_image();
});

// src/core/vendor/sdxc/@sdxc/image/dist/byte-stream.js
function toByteSource(input) {
  if (input instanceof Uint8Array || input instanceof ReadableStream)
    return input;
  if (input instanceof ArrayBuffer)
    return new Uint8Array(input);
  if (typeof Blob === "function" && input instanceof Blob)
    return input.stream();
  if (isAsyncIterable(input))
    return fromIterable(input);
  return new Uint8Array(0);
}
function isAsyncIterable(value) {
  return typeof value === "object" && value !== null && typeof value[Symbol.asyncIterator] === "function";
}
function fromIterable(iterable) {
  let iterator;
  return new ReadableStream({
    async pull(controller) {
      iterator ??= iterable[Symbol.asyncIterator]();
      let next = await iterator.next();
      if (next.done)
        controller.close();
      else
        controller.enqueue(next.value);
    },
    async cancel(reason) {
      if (!iterator && isDestroyable(iterable))
        return void iterable.destroy();
      iterator ??= iterable[Symbol.asyncIterator]();
      await iterator.return?.(reason);
    }
  }, { highWaterMark: 0 });
}
function isDestroyable(value) {
  return typeof value.destroy === "function";
}
function iterate(stream) {
  let reader = stream.getReader();
  let iterator = {
    async next() {
      let next = await reader.read();
      if (!next.done)
        return { done: false, value: next.value };
      reader.releaseLock();
      return { done: true, value: undefined };
    },
    async return(value) {
      await reader.cancel().catch(() => {
        return;
      });
      return { done: true, value };
    },
    [Symbol.asyncIterator]: () => iterator
  };
  return iterator;
}
async function readAll(input, format, signal) {
  if (signal?.aborted)
    return failure(abortError(format, signal));
  let read = await readChunks(input.getReader(), format, signal, Infinity);
  if (isFailure(read))
    return read;
  return success(read.data.bytes);
}
async function readChunks(reader, format, signal, size) {
  let stop = cancelOnAbort(reader, signal);
  let chunks = [];
  let length = 0;
  try {
    while (length < size) {
      let next = await readChunk(reader, format);
      if (signal?.aborted)
        return failure(abortError(format, signal));
      if (isFailure(next))
        return next;
      if (next.data === undefined)
        return success({ bytes: concat(chunks, length), done: true });
      chunks.push(next.data);
      length += next.data.length;
    }
  } finally {
    stop();
  }
  return success({ bytes: concat(chunks, length), done: false });
}
async function readChunk(reader, format) {
  try {
    let next = await reader.read();
    return success(next.done ? undefined : next.value);
  } catch (error) {
    if (error instanceof ImageError)
      return failure(error);
    return failure(new ImageError(format, "truncated", "The byte stream failed before it ended", {
      cause: error
    }));
  }
}
function concat(chunks, length) {
  if (chunks.length === 1 && chunks[0])
    return chunks[0];
  let bytes = new Uint8Array(length);
  let offset = 0;
  for (let chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
var init_byte_stream = __esm(() => {
  init_dist();
  init_abort();
  init_image();
});

// src/core/vendor/sdxc/@sdxc/image/dist/events.js
class ProgressReporter {
  #reported = 0;
  #pending = false;
  #target;
  #key;
  #event;
  constructor(target, key, event) {
    this.#target = target;
    this.#key = key;
    this.#event = event;
  }
  schedule() {
    if (this.#pending)
      return;
    this.#pending = true;
    queueMicrotask(() => {
      if (this.#pending)
        this.flush();
    });
  }
  flush() {
    this.#pending = false;
    let key = this.#key();
    if (key <= this.#reported)
      return;
    this.#reported = key;
    this.#target.dispatchEvent(this.#event());
  }
}
var ImageHeaderEvent, ImageProgressEvent, ImageErrorEvent;
var init_events = __esm(() => {
  ImageHeaderEvent = class ImageHeaderEvent extends Event {
    info;
    constructor(info) {
      super("header");
      this.info = info;
    }
  };
  ImageProgressEvent = class ImageProgressEvent extends Event {
    rows;
    height;
    constructor(rows, height) {
      super("progress");
      this.rows = rows;
      this.height = height;
    }
  };
  ImageErrorEvent = class ImageErrorEvent extends Event {
    error;
    constructor(error) {
      super("error");
      this.error = error;
    }
  };
});

// src/core/vendor/sdxc/@sdxc/image/dist/max-pixels.js
function checkMaxPixels(format, width, height, maxPixels = DEFAULT_MAX_PIXELS) {
  if (typeof maxPixels !== "number" || !(maxPixels > 0)) {
    let message = `maxPixels must be a positive number or Infinity, got ${String(maxPixels)}`;
    return failure(new ImageError(format, "unsupported", message));
  }
  if (width * height <= maxPixels)
    return success(undefined);
  let message = `${width}×${height} exceeds maxPixels ${maxPixels}`;
  return failure(new ImageError(format, "unsupported", message));
}
var DEFAULT_MAX_PIXELS = 1e8;
var init_max_pixels = __esm(() => {
  init_dist();
  init_image();
});

// src/core/vendor/sdxc/@sdxc/image/dist/decoded-image.js
function registerCanceller(target, cancel) {
  CANCELLERS.set(target, cancel);
}
function cancelDecode(target, reason) {
  CANCELLERS.get(target)?.(reason);
}

class DecodeRun {
  info;
  image;
  rows = 0;
  outcome;
  #wantsPixels = false;
  #started = false;
  #waiters = [];
  #inner = new AbortController;
  #input;
  #target;
  #progress;
  #format;
  #source;
  #signal;
  #limits;
  #decoder;
  #onAbort = () => this.fail(abortError(this.#format, this.#signal), this.#signal.reason);
  constructor(target, format, source, signal, limits, decoder) {
    this.#target = target;
    this.#progress = new ProgressReporter(target, () => this.rows, () => new ImageProgressEvent(this.rows, this.image?.height ?? 0));
    this.#format = format;
    this.#source = source;
    this.#signal = signal;
    this.#limits = limits;
    this.#decoder = decoder;
  }
  wantPixels() {
    if (this.#wantsPixels)
      return;
    this.#wantsPixels = true;
    this.#wake();
  }
  start() {
    if (this.#started)
      return;
    this.#started = true;
    if (this.#signal.aborted)
      return this.#onAbort();
    this.#signal.addEventListener("abort", this.#onAbort, { once: true });
    let decoding;
    try {
      decoding = this.#decoder(this.#job());
    } catch (error) {
      decoding = Promise.reject(error);
    }
    decoding.then((result) => this.#finish(result), (error) => this.fail(new ImageError(this.#format, "corrupt", "The decoder threw", { cause: error })));
  }
  header() {
    return this.#until(() => {
      if (this.info)
        return success(this.info);
      if (this.outcome && isFailure(this.outcome))
        return this.outcome;
      return;
    });
  }
  finished() {
    return this.#until(() => this.outcome);
  }
  bands() {
    let emitted = 0;
    return new ReadableStream({
      pull: async (controller) => {
        while (true) {
          let outcome = this.outcome;
          let image = this.image;
          if (image && this.rows > emitted) {
            controller.enqueue(band(image, emitted, this.rows));
            emitted = this.rows;
            if (outcome && isSuccess(outcome) && emitted >= image.height)
              controller.close();
            return;
          }
          if (outcome && isFailure(outcome))
            return controller.error(outcome.error);
          if (outcome)
            return controller.close();
          await this.#next();
        }
      }
    }, { highWaterMark: 0 });
  }
  fail(error, reason = error) {
    if (this.outcome)
      return;
    this.outcome = failure(error);
    this.#release(reason);
    this.#wake();
    this.#progress.flush();
    this.#target.dispatchEvent(new ImageErrorEvent(error));
  }
  #job() {
    return {
      input: this.#stream(),
      bytes: () => this.#bytes(),
      signal: this.#inner.signal,
      budget: this.#limits.budget,
      maxPixels: this.#limits.maxPixels,
      thread: this.#limits.thread,
      header: (info, image) => this.#header(info, image),
      rows: (count) => this.#rows(count)
    };
  }
  #stream() {
    if (this.#input)
      return this.#input;
    let source = this.#source;
    let raw = source instanceof ReadableStream ? source : new ReadableStream({
      start(controller) {
        if (source && source.length > 0)
          controller.enqueue(source);
        controller.close();
      }
    });
    this.#input = abortable(raw, this.#format, this.#inner.signal);
    return this.#input;
  }
  async #bytes() {
    if (!(this.#source instanceof ReadableStream)) {
      return success(this.#source ?? new Uint8Array(0));
    }
    return await readAll(this.#stream(), this.#format, this.#inner.signal);
  }
  async #header(info, image) {
    if (!this.outcome && !this.info) {
      let problem = headerProblem(info, image);
      if (problem)
        this.fail(new ImageError(this.#format, "corrupt", problem));
      else {
        this.info = info;
        this.image = image;
        this.#wake();
        this.#target.dispatchEvent(new ImageHeaderEvent(info));
      }
    }
    return await this.#until(() => {
      if (this.outcome && isFailure(this.outcome))
        return this.outcome;
      if (this.outcome || this.#wantsPixels)
        return success(undefined);
      return;
    });
  }
  #rows(count) {
    let image = this.image;
    if (!image || this.outcome)
      return;
    let rows = Math.min(Math.floor(count), image.height);
    if (rows <= this.rows)
      return;
    this.rows = rows;
    this.#wake();
    this.#progress.schedule();
  }
  #finish(result) {
    if (this.outcome)
      return;
    if (isFailure(result))
      return this.fail(result.error);
    let image = this.image;
    if (!image) {
      return this.fail(new ImageError(this.#format, "corrupt", "The decoder finished without a header"));
    }
    this.rows = image.height;
    this.outcome = success(image);
    this.#release(undefined);
    this.#wake();
    this.#progress.flush();
    this.#target.dispatchEvent(new Event("load"));
  }
  #release(reason) {
    this.#signal.removeEventListener("abort", this.#onAbort);
    if (!this.#inner.signal.aborted)
      this.#inner.abort(reason);
    if (!this.#input && this.#source instanceof ReadableStream) {
      settle(this.#source.cancel(reason));
    }
  }
  async #until(read) {
    while (true) {
      let value = read();
      if (value !== undefined)
        return value;
      await this.#next();
    }
  }
  #next() {
    return new Promise((resolve) => this.#waiters.push(resolve));
  }
  #wake() {
    let waiters = this.#waiters;
    this.#waiters = [];
    for (let resolve of waiters)
      resolve();
  }
}
function band(image, from, to) {
  let stride = image.width * 4;
  return {
    y: from,
    width: image.width,
    height: to - from,
    data: image.data.subarray(from * stride, to * stride)
  };
}
function headerProblem(info, image) {
  if (info.width !== image.width || info.height !== image.height) {
    return `The header says ${info.width}×${info.height}, the image is ${image.width}×${image.height}`;
  }
  if (image.data.length !== image.width * image.height * 4) {
    return `The image holds ${image.data.length} bytes, expected ${image.width * image.height * 4}`;
  }
  return;
}
var CANCELLERS, BUFFERS, DecodedImage;
var init_decoded_image = __esm(() => {
  init_dist();
  init_abort();
  init_byte_stream();
  init_events();
  init_image();
  init_max_pixels();
  CANCELLERS = new WeakMap;
  BUFFERS = new WeakMap;
  DecodedImage = class DecodedImage extends EventTarget {
    #run;
    #own = new AbortController;
    #signal;
    #format;
    #input;
    #budget;
    #maxPixels;
    #thread;
    #decoder;
    constructor(format, input, options, decoder) {
      super();
      this.#format = format;
      this.#input = input === undefined ? undefined : toByteSource(input);
      this.#budget = options?.budget;
      this.#maxPixels = options?.maxPixels ?? DEFAULT_MAX_PIXELS;
      this.#thread = options?.thread;
      this.#decoder = decoder;
      this.#signal = options?.signal ? AbortSignal.any([options.signal, this.#own.signal]) : this.#own.signal;
      registerCanceller(this, (reason) => this.#own.abort(reason));
      BUFFERS.set(this, () => this.#run?.image);
      if (this.#input instanceof ReadableStream)
        this.#cancelInputOnEarlyAbort(this.#input);
    }
    addEventListener(type, listener, options) {
      super.addEventListener(type, listener, options);
    }
    removeEventListener(type, listener, options) {
      super.removeEventListener(type, listener, options);
    }
    [Symbol.asyncIterator]() {
      return iterate(this.bands());
    }
    async [Symbol.asyncDispose]() {
      cancelDecode(this, disposedReason());
    }
    info() {
      return this.#ensure(false).header();
    }
    bands() {
      return this.#ensure(true).bands();
    }
    image() {
      return this.#ensure(true).finished();
    }
    #ensure(pixels) {
      let run = this.#run;
      if (!run) {
        run = new DecodeRun(this, this.#format, this.#input, this.#signal, { budget: this.#budget, maxPixels: this.#maxPixels, thread: this.#thread }, this.#decoder);
        this.#run = run;
      }
      if (pixels)
        run.wantPixels();
      run.start();
      return run;
    }
    #cancelInputOnEarlyAbort(input) {
      let signal = this.#signal;
      let cancel = () => {
        if (!this.#run)
          settle(input.cancel(signal.reason));
      };
      if (signal.aborted)
        cancel();
      else
        signal.addEventListener("abort", cancel, { once: true });
    }
  };
});

// src/core/vendor/sdxc/@sdxc/image/dist/encoded-image.js
var init_encoded_image = __esm(() => {
  init_dist();
  init_abort();
  init_byte_stream();
  init_decoded_image();
  init_events();
  init_image();
});

// src/core/vendor/sdxc/@sdxc/image/dist/exif.js
function exifTiff(exif) {
  let tiff = EXIF_PREFIX.every((byte, index) => exif[index] === byte) ? exif.subarray(EXIF_PREFIX.length) : exif;
  return openTiff(tiff) ? tiff : undefined;
}
function readExifOrientation(exif) {
  let bytes = exifTiff(exif);
  let tiff = bytes && openTiff(bytes);
  if (!tiff)
    return;
  let entry = findEntry(tiff, ORIENTATION_TAG);
  if (entry === undefined || tiff.view.getUint16(entry + 2, tiff.little) !== 3)
    return;
  let value = tiff.view.getUint16(entry + 8, tiff.little);
  return isOrientation(value) ? value : undefined;
}
function openTiff(bytes) {
  if (bytes.length < 8)
    return;
  let little = bytes[0] === 73 && bytes[1] === 73;
  let big = bytes[0] === 77 && bytes[1] === 77;
  if (!little && !big)
    return;
  let view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(2, little) !== 42)
    return;
  let directory = view.getUint32(4, little);
  if (directory < 8 || directory + 2 > bytes.length)
    return;
  let entries = view.getUint16(directory, little);
  if (entries > MAX_ENTRIES || directory + 2 + entries * 12 > bytes.length)
    return;
  return { bytes, view, little, directory, entries };
}
function findEntry(tiff, tag) {
  for (let index = 0;index < tiff.entries; index++) {
    let entry = tiff.directory + 2 + index * 12;
    if (tiff.view.getUint16(entry, tiff.little) === tag)
      return entry;
  }
  return;
}
function isOrientation(value) {
  return Number.isInteger(value) && value >= 1 && value <= 8;
}
var EXIF_PREFIX, ORIENTATION_TAG = 274, MAX_ENTRIES = 1024;
var init_exif = __esm(() => {
  EXIF_PREFIX = [69, 120, 105, 102, 0, 0];
});

// src/core/vendor/sdxc/@sdxc/image/dist/images.js
var init_images = __esm(() => {
  init_dist();
  init_abort();
  init_byte_stream();
  init_decoded_image();
  init_events();
  init_image();
});

// src/core/vendor/sdxc/@sdxc/image/dist/slicer.js
function createSlicer(format, options = {}) {
  let signal = options.signal;
  let budget = options.budget ?? DEFAULT_BUDGET_MS;
  let limit = budget * (options.pixelsPerMs ?? DEFAULT_PIXELS_PER_MS);
  let unbounded = budget === Infinity;
  let start = performance.now();
  let pixels = 0;
  function aborted() {
    return failure(abortError(format, signal));
  }
  return {
    due(covered) {
      if (signal?.aborted)
        return true;
      if (unbounded)
        return false;
      pixels += covered;
      if (pixels >= limit)
        return true;
      return performance.now() - start >= budget;
    },
    async yield() {
      if (signal?.aborted)
        return aborted();
      await TICK();
      if (signal?.aborted)
        return aborted();
      start = performance.now();
      pixels = 0;
      return success(undefined);
    }
  };
}
function pickTick() {
  let scheduler = globalThis.scheduler;
  if (typeof scheduler?.yield === "function")
    return scheduler.yield.bind(scheduler);
  if (typeof scheduler?.wait === "function") {
    let wait = scheduler.wait.bind(scheduler);
    return () => wait(0);
  }
  if (globalThis.navigator?.userAgent === "Cloudflare-Workers")
    return timeout;
  if (typeof globalThis.setImmediate === "function") {
    return () => new Promise((resolve) => setImmediate(resolve));
  }
  if (typeof MessageChannel === "function")
    return post;
  return timeout;
}
function timeout() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
function post() {
  let channel = CHANNEL.channel ?? open();
  return new Promise((resolve) => {
    CHANNEL.waiting.push(resolve);
    channel.port2.postMessage(null);
  });
}
function open() {
  let channel = new MessageChannel;
  channel.port1.onmessage = () => {
    CHANNEL.waiting.shift()?.();
  };
  CHANNEL.channel = channel;
  return channel;
}
var DEFAULT_PIXELS_PER_MS = 20000, DEFAULT_BUDGET_MS = 8, CHANNEL, TICK;
var init_slicer = __esm(() => {
  init_dist();
  init_abort();
  CHANNEL = { waiting: [] };
  TICK = pickTick();
});

// src/core/vendor/sdxc/@sdxc/image/dist/index.js
var init_dist2 = __esm(() => {
  init_decoded_image();
  init_encoded_image();
  init_exif();
  init_events();
  init_image();
  init_images();
  init_max_pixels();
  init_slicer();
});

// src/core/vendor/sdxc/@sdxc/threads/dist/contract.js
function task() {
  return { name: "", [DECLARATION]: true };
}
function isDeclaration(value) {
  return DECLARATION in value;
}
function name(group, prefix) {
  for (let [key, value] of Object.entries(group)) {
    let path = prefix ? `${prefix}.${key}` : key;
    if (isDeclaration(value))
      Object.assign(value, { name: path });
    else
      name(value, path);
  }
}
function tasks(definition) {
  name(definition, "");
  return definition;
}
var DECLARATION;
var init_contract = __esm(() => {
  DECLARATION = /* @__PURE__ */ Symbol("@sdxc/threads/task");
});

// src/core/vendor/sdxc/@sdxc/threads/dist/error.js
var ThreadError;
var init_error = __esm(() => {
  ThreadError = class ThreadError extends Error {
    name = "ThreadError";
    code;
    constructor(code, message, options) {
      super(message, options);
      this.code = code;
    }
  };
});

// src/core/vendor/sdxc/@sdxc/threads/dist/platform/types.js
var JOB_LOOP = `
let modules = new Map();
let never = new AbortController().signal;
let fail = (id, error, post) => {
	let failure = error instanceof Error ? error : new Error(String(error));
	post({ id, type: "error", error: { name: failure.name, message: failure.message, stack: failure.stack } }, []);
	settled();
};
let settled = () => undefined;
let send = (id, value, transfer, post) => {
	try {
		post({ id, type: "result", value }, transfer);
	} catch (error) {
		return fail(id, error, post);
	}
	settled();
};
let find = (module, name) => {
	if (module.default?.name === name && typeof module.default.run === "function") return module.default;
	return Object.values(module).find((value) => value?.name === name && typeof value.run === "function");
};
let call = (module, { id, url, name, args }, post) => {
	let transfer = [];
	let thread = {
		signal: never,
		progress: (value) => post({ id, type: "progress", value }, []),
		transfer: (...items) => { transfer.push(...items); },
	};
	try {
		let handler = find(module, name);
		if (!handler) throw new TypeError(url + " exports no handler for the task " + name);
		let value = handler.run(...args, thread);
		if (typeof value?.then !== "function") return send(id, value, transfer, post);
		value.then((settled) => send(id, settled, transfer, post), (error) => fail(id, error, post));
	} catch (error) {
		fail(id, error, post);
	}
};
let handle = (request, post) => {
	let module = modules.get(request.url);
	if (module) return call(module, request, post);
	import(request.url).then(
		(loaded) => {
			modules.set(request.url, loaded);
			call(loaded, request, post);
		},
		(error) => fail(request.id, error, post),
	);
};
`;

// src/core/vendor/sdxc/@sdxc/threads/dist/platform/worker.web.js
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
    }
  };
}
var SOURCE, HAS_WORKERS, SOURCE_URL, worker_web_default;
var init_worker_web = __esm(() => {
  SOURCE = `${JOB_LOOP}
self.onmessage = (event) => handle(event.data, (reply, transfer) => self.postMessage(reply, transfer));
`;
  HAS_WORKERS = typeof Worker === "function";
  SOURCE_URL = HAS_WORKERS ? URL.createObjectURL(new Blob([SOURCE], { type: "text/javascript" })) : "";
  worker_web_default = {
    variant: "web",
    spawn: HAS_WORKERS ? spawnWorker : undefined
  };
});

// src/core/vendor/sdxc/@sdxc/threads/dist/progress.js
var PUSH, END;
var init_progress = __esm(() => {
  PUSH = /* @__PURE__ */ Symbol("push");
  END = /* @__PURE__ */ Symbol("end");
});

// src/core/vendor/sdxc/@sdxc/threads/dist/pool.js
function defaultSize() {
  let cores = globalThis.navigator?.hardwareConcurrency ?? 2;
  return Math.max(1, Math.min(4, cores - 1));
}
function rebuild(serialized) {
  let error = new Error(serialized.message);
  error.name = serialized.name;
  if (serialized.stack)
    error.stack = serialized.stack;
  return error;
}
function describe(task) {
  return `${task.name} from ${task.url}`;
}
var RUN, Pool, pool;
var init_pool = __esm(() => {
  init_dist();
  init_worker_web();
  init_error();
  init_progress();
  RUN = /* @__PURE__ */ Symbol("@sdxc/threads/run");
  Pool = class Pool {
    size;
    threaded = worker_web_default.spawn !== undefined;
    sharedMemory = typeof SharedArrayBuffer === "function" && globalThis.crossOriginIsolated !== false;
    #threads = new Set;
    #queue = [];
    #nextId = 1;
    constructor(options = {}) {
      this.size = Math.max(1, Math.floor(options.size ?? defaultSize()));
    }
    [RUN](handler, request) {
      let { url, name } = handler;
      let { signal, progress } = request;
      if (signal?.aborted) {
        progress?.[END]();
        return Promise.resolve(failure(new ThreadError("aborted", `${name} from ${url} was aborted before it started`, {
          cause: signal.reason
        })));
      }
      if (worker_web_default.spawn === undefined)
        return this.#inline(handler, request);
      return new Promise((resolve) => {
        let queued = {
          id: this.#nextId++,
          url,
          name,
          args: request.args,
          transfer: request.transfer ?? [],
          progress,
          signal,
          resolve,
          release: () => signal?.removeEventListener("abort", onAbort)
        };
        let onAbort = () => this.#abort(queued);
        signal?.addEventListener("abort", onAbort, { once: true });
        this.#queue.push(queued);
        this.#dispatch();
      });
    }
    close() {
      for (let thread of this.#threads) {
        thread.port.terminate();
        if (thread.task) {
          this.#settle(thread.task, failure(new ThreadError("closed", `The pool closed while ${describe(thread.task)} ran`)));
        }
      }
      this.#threads.clear();
      for (let task of this.#queue.splice(0)) {
        this.#settle(task, failure(new ThreadError("closed", `The pool closed before ${describe(task)} started`)));
      }
    }
    #dispatch() {
      while (this.#queue.length > 0) {
        let thread = this.#idle() ?? this.#start();
        if (!thread)
          return;
        let task = this.#queue.shift();
        thread.task = task;
        thread.port.ref();
        let request = { id: task.id, url: task.url, name: task.name, args: task.args };
        let posted = wrap(() => thread.port.post(request, task.transfer));
        if (isFailure(posted)) {
          this.#finish(thread, failure(new ThreadError("failed", `The arguments of ${describe(task)} could not be sent`, {
            cause: posted.error
          })));
        }
      }
    }
    #idle() {
      for (let thread of this.#threads)
        if (!thread.task)
          return thread;
      return;
    }
    #start() {
      let { spawn } = worker_web_default;
      if (!spawn || this.#threads.size >= this.size)
        return;
      let thread = {
        task: undefined,
        port: spawn({
          message: (reply) => this.#reply(thread, reply),
          exit: (error) => this.#crash(thread, error)
        })
      };
      thread.port.unref();
      this.#threads.add(thread);
      return thread;
    }
    #reply(thread, reply) {
      let task = thread.task;
      if (!task || task.id !== reply.id)
        return;
      if (reply.type === "progress")
        return task.progress?.[PUSH](reply.value);
      if (reply.type === "result")
        return this.#finish(thread, success(reply.value));
      let cause = rebuild(reply.error);
      this.#finish(thread, failure(new ThreadError("failed", `${describe(task)} failed: ${cause.message}`, { cause })));
    }
    #finish(thread, result) {
      let task = thread.task;
      thread.task = undefined;
      thread.port.unref();
      if (task)
        this.#settle(task, result);
      this.#dispatch();
    }
    #crash(thread, error) {
      this.#threads.delete(thread);
      let task = thread.task;
      if (task) {
        this.#settle(task, failure(new ThreadError("crashed", `The thread running ${describe(task)} crashed`, {
          cause: error
        })));
      }
      this.#replace();
    }
    #abort(task) {
      let reason = task.signal?.reason;
      let queued = this.#queue.indexOf(task);
      if (queued !== -1) {
        this.#queue.splice(queued, 1);
        this.#settle(task, failure(new ThreadError("aborted", `${describe(task)} was aborted before it started`, {
          cause: reason
        })));
        return;
      }
      for (let thread of this.#threads) {
        if (thread.task !== task)
          continue;
        thread.port.terminate();
        this.#threads.delete(thread);
        this.#settle(task, failure(new ThreadError("aborted", `${describe(task)} was aborted while it ran`, {
          cause: reason
        })));
        this.#replace();
        return;
      }
    }
    #replace() {
      this.#start();
      this.#dispatch();
    }
    #settle(task, result) {
      task.release();
      task.progress?.[END]();
      task.resolve(result);
    }
    async #inline(handler, request) {
      let { url, name } = handler;
      let { signal, progress } = request;
      let controller = new AbortController;
      let thread = {
        signal: controller.signal,
        progress: (value) => progress?.[PUSH](value),
        transfer: () => {
          return;
        }
      };
      let onAbort = () => {
        return;
      };
      let aborted = new Promise((resolve) => {
        onAbort = () => {
          controller.abort(signal?.reason);
          resolve(failure(new ThreadError("aborted", `${name} from ${url} was aborted while it ran`, {
            cause: signal?.reason
          })));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
      });
      let run = handler.run;
      let work = wrap(async () => await run(...request.args, thread)).then((called) => isFailure(called) ? failure(new ThreadError("failed", `${name} from ${url} failed: ${called.error.message}`, {
        cause: called.error
      })) : called);
      let result = await Promise.race([work, aborted]);
      signal?.removeEventListener("abort", onAbort);
      progress?.[END]();
      return result;
    }
  };
  pool = new Pool;
});

// src/core/vendor/sdxc/@sdxc/threads/dist/task.js
function createTask(url, declaration, run) {
  return { url: String(url), name: declaration.name, run };
}

// src/core/vendor/sdxc/@sdxc/threads/dist/threads.js
function isLazy(target) {
  return "load" in target;
}

class Threads {
  tasks;
  pool;
  #mapped = new Map;
  #loaded = new Map;
  constructor(options) {
    this.tasks = options.tasks;
    this.pool = options.pool ?? pool;
  }
  map(declaration, handler) {
    this.#mapped.set(declaration.name, handler);
    this.#loaded.delete(declaration.name);
    return this;
  }
  async offload(declaration, ...[options]) {
    let request = options ?? {};
    let handler = await this.#handler(declaration.name);
    if (isFailure(handler))
      return handler;
    let result = await this.pool[RUN](handler.data, {
      args: request.args ?? [],
      signal: request.signal,
      transfer: request.transfer,
      progress: request.progress
    });
    return result;
  }
  #handler(name) {
    let mapped = this.#mapped.get(name);
    if (!mapped) {
      return Promise.resolve(failure(new ThreadError("failed", `No handler is mapped for ${name}`)));
    }
    if (!isLazy(mapped))
      return Promise.resolve(success(mapped));
    let loading = this.#loaded.get(name);
    if (!loading) {
      loading = wrap(async () => (await mapped.load()).default);
      this.#loaded.set(name, loading);
    }
    return loading.then((loaded) => {
      if (!isFailure(loaded))
        return loaded;
      this.#loaded.delete(name);
      return failure(new ThreadError("failed", `The handler for ${name} could not load: ${loaded.error.message}`, {
        cause: loaded.error
      }));
    });
  }
}
function createThreads(options) {
  return new Threads(options);
}
var init_threads = __esm(() => {
  init_dist();
  init_error();
  init_pool();
});

// src/core/vendor/sdxc/@sdxc/threads/dist/index.js
var init_dist3 = __esm(() => {
  init_contract();
  init_error();
  init_pool();
  init_progress();
  init_threads();
});

// src/core/vendor/sdxc/@sdxc/image/dist/thread/offloader.js
function poolOf(thread) {
  if (thread instanceof Pool)
    return thread;
  sharedRunner ??= createThreads({ tasks: {} });
  return sharedRunner.pool;
}
function wantsThread(thread, pixels, minPixels) {
  if (thread === false)
    return false;
  if (thread === undefined)
    return pixels >= minPixels;
  return true;
}
function runnerOf(pool) {
  let runner = RUNNERS.get(pool);
  if (!runner) {
    runner = createThreads({ tasks: {}, pool });
    RUNNERS.set(pool, runner);
  }
  return runner;
}

class Offloader {
  declaration;
  #load;
  #caller;
  #handler;
  #broken = false;
  constructor(declaration, load, caller) {
    this.declaration = declaration;
    this.#load = load;
    this.#caller = String(caller);
  }
  async runner(pool) {
    if (!pool.threaded || this.#broken)
      return;
    let handler = await this.#loadHandler();
    if (!handler)
      return;
    let runner = runnerOf(pool);
    return runner.map(this.declaration, handler);
  }
  disable() {
    this.#broken = true;
  }
  #loadHandler() {
    this.#handler ??= this.#load().then((module) => module.default.url === this.#caller ? undefined : module.default, () => {
      return;
    });
    return this.#handler;
  }
}
var RUNNERS, sharedRunner;
var init_offloader = __esm(() => {
  init_dist3();
  RUNNERS = new WeakMap;
});

// src/core/vendor/sdxc/@sdxc/image/dist/thread/protocol.js
function serializeError(error) {
  if (error instanceof ImageError) {
    return {
      name: error.name,
      message: error.message,
      image: { format: error.format, code: error.code }
    };
  }
  if (error instanceof Error)
    return { name: error.name, message: error.message };
  return { name: "Error", message: String(error) };
}
function deserializeError(serialized) {
  if (serialized.image) {
    return new ImageError(serialized.image.format, serialized.image.code, serialized.message);
  }
  let error = new Error(serialized.message);
  error.name = serialized.name;
  return error;
}
var init_protocol = __esm(() => {
  init_image();
});

// src/core/vendor/sdxc/@sdxc/image/dist/thread/session.js
async function runSession(session) {
  let { port1, port2 } = new MessageChannel;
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
    signal: session.signal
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
  } finally {
    closed = true;
    port1.onmessage = null;
    port1.close();
  }
}
function isCloneError(cause) {
  return cause instanceof Error && cause.name === "DataCloneError";
}
function asImageError(serialized) {
  let error = deserializeError(serialized);
  if (error instanceof ImageError)
    return error;
  return new ImageError("unknown", "corrupt", error.message, { cause: error });
}
function fromThreadError(session, error) {
  let { format, role, signal } = session;
  if (error.code === "aborted")
    return abortError(format, signal);
  if (error.code === "closed") {
    return new ImageError(format, "aborted", `The pool closed before the ${format} work finished`, {
      cause: error
    });
  }
  if (error.code === "crashed") {
    return new ImageError(format, "corrupt", `The thread running the ${role} crashed`, {
      cause: error
    });
  }
  return new ImageError(format, "corrupt", `The ${role} threw`, { cause: error.cause ?? error });
}
function sendFailure(send, error) {
  send({ type: "fail", error: serializeError(error) });
}
var UNAVAILABLE;
var init_session = __esm(() => {
  init_dist();
  init_abort();
  init_image();
  init_protocol();
  UNAVAILABLE = /* @__PURE__ */ Symbol("unavailable");
});

// src/core/vendor/sdxc/@sdxc/image/dist/thread/decode.js
function threadedDecoder(spec) {
  return async (job) => {
    if (job.thread === false)
      return await spec.decoder(job);
    let pool = poolOf(job.thread);
    if (!pool.threaded)
      return await spec.decoder(job);
    let reader = job.input.getReader();
    let read = await readHeader(reader, spec.header(job.maxPixels));
    let { header } = read;
    let pixels = header ? header.info.width * header.info.height : 0;
    let runner = header && wantsThread(job.thread, pixels, spec.minPixels) ? await spec.offloader.runner(pool) : undefined;
    if (!header || !runner)
      return await spec.decoder(replayJob(job, read, reader, spec.format));
    let image = header.image();
    let info = header.complete ? await header.complete() : header.info;
    let wanted = await job.header(info, image);
    if (isFailure(wanted)) {
      reader.cancel(wanted.error).catch(() => {
        return;
      });
      return wanted;
    }
    let stride = image.width * 4;
    let copies = read.chunks.map((chunk) => chunk.slice());
    let request = {
      format: spec.format,
      chunks: copies,
      ended: read.ended,
      maxPixels: job.maxPixels
    };
    let outcome = await runSession({
      format: spec.format,
      role: "decoder",
      runner,
      declaration: spec.offloader.declaration,
      request,
      transfer: copies.map((chunk) => chunk.buffer),
      signal: job.signal,
      feed: () => {
        return;
      },
      output: (message, send) => {
        if (message.type === "pull")
          return void forward(reader, send);
        if (message.type !== "rows")
          return;
        image.data.set(message.data, message.y * stride);
        job.rows(message.y + message.rows);
      },
      done: (fields) => Object.assign(image, fields),
      disable: () => spec.offloader.disable()
    });
    if (outcome !== UNAVAILABLE) {
      if (isFailure(outcome))
        reader.cancel(outcome.error).catch(() => {
          return;
        });
      return outcome;
    }
    return await spec.decoder(intoImage(replayJob(job, read, reader, spec.format), image));
  };
}
async function readHeader(reader, header) {
  let read = { chunks: [], ended: false };
  while (true) {
    let next;
    try {
      next = await reader.read();
    } catch (error) {
      read.error = error;
      return read;
    }
    if (next.done) {
      read.ended = true;
      return read;
    }
    read.chunks.push(next.value);
    let status = header.push(next.value);
    if (status.status === "inline")
      return read;
    if (status.status === "header") {
      read.header = status;
      return read;
    }
  }
}
function replayJob(job, read, reader, format) {
  let pending = [...read.chunks];
  let input = new ReadableStream({
    async pull(controller) {
      let chunk = pending.shift();
      if (chunk)
        return controller.enqueue(chunk);
      if (read.error !== undefined)
        return controller.error(read.error);
      if (read.ended)
        return controller.close();
      try {
        let next = await reader.read();
        if (next.done)
          controller.close();
        else
          controller.enqueue(next.value);
      } catch (error) {
        controller.error(error);
      }
    },
    cancel: (reason) => reader.cancel(reason)
  }, { highWaterMark: 0 });
  let whole = read.ended && read.chunks.length === 1 ? read.chunks[0] : undefined;
  return {
    ...job,
    input,
    bytes: async () => whole ? success(whole) : await readAll(input, format, job.signal)
  };
}
function intoImage(job, image) {
  let source;
  let copied = 0;
  return {
    ...job,
    header: async (_info, decoded) => {
      source = decoded;
      return success(undefined);
    },
    rows: (count) => {
      if (!source)
        return;
      let rows = Math.min(count, image.height);
      let stride = image.width * 4;
      image.data.set(source.data.subarray(copied * stride, rows * stride), copied * stride);
      copied = Math.max(copied, rows);
      Object.assign(image, fields(source));
      job.rows(rows);
    }
  };
}
async function forward(reader, send) {
  try {
    let next = await reader.read();
    if (next.done)
      return send({ type: "end" });
    let copy = next.value.slice();
    send({ type: "chunk", data: copy }, [copy.buffer]);
  } catch (error) {
    sendFailure(send, error);
  }
}
function fields(image) {
  let rest = {};
  for (let [key, value] of Object.entries(image)) {
    if (key !== "width" && key !== "height" && key !== "data")
      rest[key] = value;
  }
  return rest;
}
async function serveDecode(port, request, decoder) {
  let rows = new RowSender(port);
  let input = inputStream(port, request, () => rows.flush());
  let whole = request.ended && request.chunks.length === 1 ? request.chunks[0] : undefined;
  let job = {
    input,
    bytes: async () => whole ? success(whole) : await readAll(input, request.format),
    signal: NEVER,
    budget: Infinity,
    maxPixels: request.maxPixels,
    thread: false,
    header: async (_info, decoded) => {
      rows.image = decoded;
      return success(undefined);
    },
    rows: (count) => rows.rows(count)
  };
  rows.ready();
  rows.finish(request.format, await decoder(job));
}

class RowSender {
  image;
  #port;
  #ready = 0;
  #sent = 0;
  #flushed = performance.now();
  #timer;
  constructor(port) {
    this.#port = port;
  }
  ready() {
    this.#send({ type: "ready" });
  }
  rows(count) {
    if (!this.image)
      return;
    this.#ready = Math.max(this.#ready, Math.min(Math.floor(count), this.image.height));
    if (performance.now() - this.#flushed >= BATCH_MS)
      this.flush();
    else
      this.#timer ??= setTimeout(() => this.flush(), 0);
  }
  flush(last = false) {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    let { image } = this;
    if (!image || this.#ready <= this.#sent)
      return;
    let stride = image.width * 4;
    let from = this.#sent * stride;
    let to = this.#ready * stride;
    let data = last ? image.data.subarray(from, to) : image.data.slice(from, to);
    let message = { type: "rows", y: this.#sent, rows: this.#ready - this.#sent, data };
    this.#send(message, [data.buffer]);
    this.#sent = this.#ready;
    this.#flushed = performance.now();
  }
  finish(format, result) {
    let { image } = this;
    if (isFailure(result))
      this.#send({ type: "error", error: serializeError(result.error) });
    else if (!image) {
      let missing = new ImageError(format, "corrupt", "The decoder finished without a header");
      this.#send({ type: "error", error: serializeError(missing) });
    } else {
      this.#ready = image.height;
      this.flush(true);
      this.#send({ type: "done", fields: fields(image) });
    }
    this.#port.close();
  }
  #send(message, transfer = []) {
    this.#port.postMessage(message, transfer);
  }
}
function inputStream(port, request, waiting) {
  let pending = [...request.chunks];
  let arrived;
  return new ReadableStream({
    start(controller) {
      port.onmessage = (event) => {
        let message = event.data;
        if (message.type === "chunk")
          controller.enqueue(message.data);
        else if (message.type === "end")
          controller.close();
        else if (message.type === "fail")
          controller.error(deserializeError(message.error));
        arrived?.();
      };
    },
    pull(controller) {
      let chunk = pending.shift();
      if (chunk)
        return controller.enqueue(chunk);
      if (request.ended)
        return controller.close();
      waiting();
      port.postMessage({ type: "pull" });
      return new Promise((resolve) => {
        arrived = resolve;
      });
    }
  }, { highWaterMark: 0 });
}
var BATCH_MS = 2, NEVER;
var init_decode = __esm(() => {
  init_dist();
  init_byte_stream();
  init_image();
  init_offloader();
  init_protocol();
  init_session();
  NEVER = new AbortController().signal;
});

// src/core/vendor/sdxc/@sdxc/image/dist/thread/encode.js
var RUN_OPTIONS, NEVER2;
var init_encode = __esm(() => {
  init_dist();
  init_abort();
  init_image();
  init_offloader();
  init_protocol();
  init_session();
  RUN_OPTIONS = new Set(["signal", "budget", "maxPixels", "thread"]);
  NEVER2 = new AbortController().signal;
});

// src/core/vendor/sdxc/@sdxc/image/dist/transform/run.js
var MAX_PIXELS;
var init_run = __esm(() => {
  init_dist();
  init_decoded_image();
  init_image();
  init_max_pixels();
  init_slicer();
  MAX_PIXELS = 2 ** 28;
});

// src/core/vendor/sdxc/@sdxc/image/dist/thread/operation.js
var BAND_PIXELS, OFFLOADERS;
var init_operation = __esm(() => {
  init_dist();
  init_abort();
  init_decoded_image();
  init_image();
  init_slicer();
  init_run();
  init_decode();
  init_encode();
  init_offloader();
  init_session();
  BAND_PIXELS = 1 << 20;
  OFFLOADERS = new WeakMap;
});

// src/core/vendor/sdxc/@sdxc/image/dist/thread/index.js
var init_thread = __esm(() => {
  init_decode();
  init_encode();
  init_offloader();
  init_operation();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/errors.js
function corrupt(message) {
  return new ImageError(FORMAT, "corrupt", message);
}
function truncated(message) {
  return new ImageError(FORMAT, "truncated", message);
}
function unsupported(message) {
  return new ImageError(FORMAT, "unsupported", message);
}
function notWebP() {
  return new ImageError(FORMAT, "format", "Not a RIFF WEBP file");
}
var FORMAT = "webp", MAX_PIXELS2;
var init_errors = __esm(() => {
  init_dist2();
  MAX_PIXELS2 = 2 ** 28;
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8l/bit-reader.js
class BitReader {
  bytes;
  position = 0;
  window = 0;
  count = 0;
  padded = 0;
  constructor(bytes) {
    this.bytes = bytes;
    this.fill();
  }
  get eos() {
    return this.count < this.padded;
  }
  fill() {
    let bytes = this.bytes;
    while (this.count <= 24) {
      if (this.position < bytes.length) {
        this.window |= bytes[this.position] << this.count;
        this.position += 1;
      } else {
        this.padded += 8;
      }
      this.count += 8;
    }
  }
  peek(count) {
    if (this.count < count)
      this.fill();
    return this.window & (1 << count) - 1;
  }
  skip(count) {
    this.window = this.window >>> count | 0;
    this.count -= count;
  }
  read(count) {
    if (this.count < count)
      this.fill();
    let value = this.window & (1 << count) - 1;
    this.window = this.window >>> count | 0;
    this.count -= count;
    return value;
  }
}

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8l/header.js
function readLosslessHeader(bytes) {
  if (bytes.length < 5)
    return failure(truncated("VP8L header is shorter than 5 bytes"));
  if (bytes[0] !== SIGNATURE)
    return failure(corrupt("VP8L stream does not start with 0x2f"));
  let bits = ((bytes[1] ?? 0) | (bytes[2] ?? 0) << 8 | (bytes[3] ?? 0) << 16 | (bytes[4] ?? 0) << 24) >>> 0;
  if (bits >>> 29 !== 0)
    return failure(corrupt("VP8L version is not 0"));
  return success({
    width: (bits & 16383) + 1,
    height: (bits >>> 14 & 16383) + 1,
    alpha: (bits >>> 28 & 1) === 1
  });
}
var SIGNATURE = 47;
var init_header = __esm(() => {
  init_dist();
  init_errors();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8l/huffman.js
function nextKey(key, length) {
  let step = 1 << length - 1;
  while (key & step)
    step >>= 1;
  return step ? (key & step - 1) + step : key;
}
function replicate(table, start, step, end, entry) {
  for (let index = start;index < end; index += step)
    table[index] = entry;
}
function secondLevelBits(count, length) {
  let left = 1 << length - ROOT_BITS;
  let current = length;
  while (current < MAX_LENGTH) {
    left -= count[current] ?? 0;
    if (left <= 0)
      break;
    current += 1;
    left <<= 1;
  }
  return current - ROOT_BITS;
}
function isComplete(count) {
  let open = 1;
  for (let length = 1;length <= MAX_LENGTH; length++) {
    open = open * 2 - (count[length] ?? 0);
    if (open < 0)
      return false;
  }
  return open === 0;
}
function sortSymbols(lengths, count) {
  let offsets = new Int32Array(MAX_LENGTH + 1);
  for (let length = 1;length < MAX_LENGTH; length++) {
    offsets[length + 1] = (offsets[length] ?? 0) + (count[length] ?? 0);
  }
  let sorted = new Int32Array(lengths.length - (count[0] ?? 0));
  for (let symbol = 0;symbol < lengths.length; symbol++) {
    let length = lengths[symbol] ?? 0;
    if (length === 0)
      continue;
    let slot = offsets[length];
    sorted[slot] = symbol;
    offsets[length] = slot + 1;
  }
  return sorted;
}
function buildPrefixCode(lengths) {
  let count = new Int32Array(MAX_LENGTH + 1);
  for (let length of lengths)
    count[length] = count[length] + 1;
  let used = lengths.length - (count[0] ?? 0);
  if (used === 0)
    return;
  let sorted = sortSymbols(lengths, count);
  if (used === 1)
    return new Int32Array(1 << ROOT_BITS).fill(sorted[0] ?? 0);
  if (!isComplete(count))
    return;
  return Int32Array.from(fillTable(count, sorted));
}
function fillTable(count, sorted) {
  let rootSize = 1 << ROOT_BITS;
  let table = Array.from({ length: rootSize }, () => 0);
  let key = 0;
  let index = 0;
  for (let length = 1;length <= ROOT_BITS; length++) {
    for (;(count[length] ?? 0) > 0; count[length] = count[length] - 1) {
      replicate(table, key, 1 << length, rootSize, length << 16 | (sorted[index++] ?? 0));
      key = nextKey(key, length);
    }
  }
  let low = -1;
  let start = 0;
  let size = rootSize;
  for (let length = ROOT_BITS + 1;length <= MAX_LENGTH; length++) {
    for (;(count[length] ?? 0) > 0; count[length] = count[length] - 1) {
      if ((key & rootSize - 1) !== low) {
        start += size;
        let bits = secondLevelBits(count, length);
        size = 1 << bits;
        for (let fill = table.length;fill < start + size; fill++)
          table.push(0);
        low = key & rootSize - 1;
        table[low] = bits + ROOT_BITS << 16 | start - low;
      }
      let entry = length - ROOT_BITS << 16 | (sorted[index++] ?? 0);
      replicate(table, start + (key >>> ROOT_BITS), 1 << length - ROOT_BITS, start + size, entry);
      key = nextKey(key, length);
    }
  }
  return table;
}
function readSymbol(code, reader) {
  let bits = reader.peek(MAX_LENGTH);
  let entry = code[bits & 255] ?? 0;
  let length = entry >>> 16;
  if (length > ROOT_BITS) {
    reader.skip(ROOT_BITS);
    let extra = bits >>> ROOT_BITS & (1 << length - ROOT_BITS) - 1;
    entry = code[(bits & 255) + (entry & 65535) + extra] ?? 0;
    length = entry >>> 16;
  }
  reader.skip(length);
  return entry & 65535;
}
function readSimpleLengths(reader, lengths) {
  let symbols = reader.read(1) + 1;
  let first = reader.read(reader.read(1) === 0 ? 1 : 8);
  if (first < lengths.length)
    lengths[first] = 1;
  if (symbols === 2) {
    let second = reader.read(8);
    if (second < lengths.length)
      lengths[second] = 1;
  }
}
function readNormalLengths(reader, lengths) {
  let codeLengths = new Uint8Array(CODE_LENGTH_ORDER.length);
  let stored = reader.read(4) + 4;
  for (let index = 0;index < stored; index++) {
    codeLengths[CODE_LENGTH_ORDER[index] ?? 0] = reader.read(3);
  }
  let lengthCode = buildPrefixCode(codeLengths);
  if (!lengthCode)
    return corrupt("VP8L code-length code is not a valid prefix code");
  let limit = lengths.length;
  if (reader.read(1)) {
    limit = 2 + reader.read(2 + 2 * reader.read(3));
    if (limit > lengths.length)
      return corrupt("VP8L prefix code declares more symbols than its alphabet");
  }
  return readLengthSymbols(reader, lengthCode, lengths, limit);
}
function readLengthSymbols(reader, lengthCode, lengths, limit) {
  let symbol = 0;
  let previous = 8;
  let remaining = limit;
  while (symbol < lengths.length && remaining > 0) {
    remaining -= 1;
    let code = readSymbol(lengthCode, reader);
    if (code < 16) {
      lengths[symbol++] = code;
      if (code !== 0)
        previous = code;
      continue;
    }
    let repeat = repeatCount(code, reader);
    if (symbol + repeat > lengths.length)
      return corrupt("VP8L code-length run overflows its alphabet");
    lengths.fill(code === 16 ? previous : 0, symbol, symbol + repeat);
    symbol += repeat;
  }
  return;
}
function repeatCount(code, reader) {
  if (code === 16)
    return 3 + reader.read(2);
  if (code === 17)
    return 3 + reader.read(3);
  return 11 + reader.read(7);
}
function readPrefixCode(reader, size) {
  let lengths = new Uint8Array(size);
  if (reader.read(1)) {
    readSimpleLengths(reader, lengths);
  } else {
    let error = readNormalLengths(reader, lengths);
    if (error)
      return failure(error);
  }
  if (reader.eos)
    return failure(truncated("VP8L stream ends inside a prefix code"));
  let code = buildPrefixCode(lengths);
  if (!code)
    return failure(corrupt("VP8L prefix code lengths do not form a complete code"));
  return success(code);
}
var ROOT_BITS = 8, MAX_LENGTH = 15, CODE_LENGTH_ORDER;
var init_huffman = __esm(() => {
  init_dist();
  init_errors();
  CODE_LENGTH_ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8l/image-data.js
function subsample(size, bits) {
  return size + (1 << bits) - 1 >>> bits;
}
function startCodedImage(reader, width, height, spatial) {
  let codes = readCodes(reader, width, height, spatial);
  if (isFailure(codes))
    return codes;
  let cacheBits = codes.data.cacheBits;
  return success({
    codes: codes.data,
    pixels: new Uint32Array(width * height),
    width,
    position: 0,
    x: 0,
    y: 0,
    cached: 0,
    cache: cacheBits > 0 ? new Uint32Array(1 << cacheBits) : undefined
  });
}
function readCodedImage(reader, width, height, spatial) {
  let run = startCodedImage(reader, width, height, spatial);
  if (isFailure(run))
    return run;
  let error = readPixels(reader, run.data, run.data.pixels.length);
  if (error)
    return failure(error);
  return success(run.data.pixels);
}
function readCodes(reader, width, height, spatial) {
  let cacheBits = 0;
  if (reader.read(1)) {
    cacheBits = reader.read(4);
    if (cacheBits < 1 || cacheBits > 11)
      return failure(corrupt(`VP8L color cache of ${cacheBits} bits`));
  }
  let entropy;
  let entropyBits = 0;
  let entropyWidth = 0;
  let groupCount = 1;
  if (spatial && reader.read(1)) {
    entropyBits = reader.read(3) + 2;
    entropyWidth = subsample(width, entropyBits);
    let image = readCodedImage(reader, entropyWidth, subsample(height, entropyBits), false);
    if (isFailure(image))
      return image;
    entropy = image.data;
    for (let index = 0;index < entropy.length; index++) {
      let group = entropy[index] >>> 8 & 65535;
      entropy[index] = group;
      if (group >= groupCount)
        groupCount = group + 1;
    }
  }
  let groups = readGroups(reader, groupCount, cacheBits, entropy);
  if (isFailure(groups))
    return groups;
  return success({ groups: groups.data, entropy, entropyBits, entropyWidth, cacheBits });
}
function readGroups(reader, count, cacheBits, entropy) {
  let referenced = new Uint8Array(count);
  if (entropy)
    for (let group of entropy)
      referenced[group] = 1;
  else
    referenced[0] = 1;
  let sizes = [
    LITERALS + LENGTH_CODES + (cacheBits > 0 ? 1 << cacheBits : 0),
    LITERALS,
    LITERALS,
    LITERALS,
    DISTANCE_CODES
  ];
  let groups = [];
  for (let index = 0;index < count; index++) {
    let codes = [];
    for (let size of sizes) {
      let code = readPrefixCode(reader, size);
      if (isFailure(code))
        return code;
      codes.push(code.data);
    }
    let [green, red, blue, alpha, distance] = codes;
    groups.push(referenced[index] ? { green, red, blue, alpha, distance, literal: trivialLiteral(red, blue, alpha) } : undefined);
  }
  return success(groups);
}
function trivialLiteral(red, blue, alpha) {
  let r = red[0];
  let b = blue[0];
  let a = alpha[0];
  if ((r | b | a) >>> 16 !== 0)
    return -1;
  if (red.length !== 256 || blue.length !== 256 || alpha.length !== 256)
    return -1;
  for (let index = 1;index < 256; index++) {
    if (red[index] !== r || blue[index] !== b || alpha[index] !== a)
      return -1;
  }
  return (a << 24 | r << 16 | b) >>> 0;
}
function groupAt(codes, x, y) {
  if (!codes.entropy)
    return codes.groups[0];
  let block = (y >>> codes.entropyBits) * codes.entropyWidth + (x >>> codes.entropyBits);
  return codes.groups[codes.entropy[block]];
}
function planeDistance(width, code) {
  if (code > 120)
    return code - 120;
  let dx = NEIGHBORS[(code - 1) * 2];
  let dy = NEIGHBORS[(code - 1) * 2 + 1];
  let distance = dy * width + dx;
  return distance >= 1 ? distance : 1;
}
function readCode(table, reader) {
  if (reader.count < 15)
    reader.fill();
  let window2 = reader.window;
  let root = window2 & 255;
  let entry = table[root];
  let length = entry >>> 16;
  if (length > ROOT_BITS) {
    window2 >>>= ROOT_BITS;
    reader.count -= ROOT_BITS;
    entry = table[root + (entry & 65535) + (window2 & (1 << length - ROOT_BITS) - 1)];
    length = entry >>> 16;
  }
  reader.window = window2 >>> length | 0;
  reader.count -= length;
  return entry & 65535;
}
function prefixValue(symbol, reader) {
  if (symbol < 4)
    return symbol + 1;
  let extra = symbol - 2 >>> 1;
  let offset = 2 + (symbol & 1) << extra;
  return offset + reader.read(extra) + 1;
}
function copyBack(pixels, start, length, distance) {
  if (distance >= length) {
    pixels.copyWithin(start, start - distance, start - distance + length);
    return;
  }
  for (let index = start;index < start + length; index++) {
    pixels[index] = pixels[index - distance];
  }
}
function store(reader, at, window2, count, padded) {
  reader.position = at;
  reader.window = window2;
  reader.count = count;
  reader.padded = padded;
}
function fillCache(cache, shift, pixels, from, to) {
  for (let index = from;index < to; index++) {
    let color = pixels[index];
    cache[Math.imul(color, 506832829) >>> shift] = color;
  }
  return to;
}
function readPixels(reader, run, stop) {
  let { codes, pixels, width, cache } = run;
  let total = pixels.length;
  let end = Math.min(stop, total);
  let mask = codes.entropy ? (1 << codes.entropyBits) - 1 : -1;
  let shift = 32 - codes.cacheBits;
  let cached = run.cached;
  let bytes = reader.bytes;
  let size = bytes.length;
  let at = reader.position;
  let window2 = reader.window;
  let count = reader.count;
  let padded = reader.padded;
  let position = run.position;
  let x = run.x;
  let y = run.y;
  let group = groupAt(codes, x, y);
  let root = 0;
  let entry = 0;
  let length = 0;
  while (position < end) {
    if ((x & mask) === 0)
      group = groupAt(codes, x, y);
    if (count < 15) {
      do {
        if (at < size)
          window2 |= bytes[at++] << count;
        else
          padded += 8;
        count += 8;
      } while (count <= 24);
    }
    root = window2 & 255;
    entry = group.green[root];
    length = entry >>> 16;
    if (length > ROOT_BITS) {
      window2 >>>= ROOT_BITS;
      count -= ROOT_BITS;
      entry = group.green[root + (entry & 65535) + (window2 & (1 << length - ROOT_BITS) - 1)];
      length = entry >>> 16;
    }
    window2 = window2 >>> length | 0;
    count -= length;
    let symbol = entry & 65535;
    if (symbol < LITERALS) {
      let literal = group.literal;
      if (literal >= 0) {
        pixels[position] = literal | symbol << 8;
      } else {
        if (count < 15) {
          do {
            if (at < size)
              window2 |= bytes[at++] << count;
            else
              padded += 8;
            count += 8;
          } while (count <= 24);
        }
        root = window2 & 255;
        entry = group.red[root];
        length = entry >>> 16;
        if (length > ROOT_BITS) {
          window2 >>>= ROOT_BITS;
          count -= ROOT_BITS;
          entry = group.red[root + (entry & 65535) + (window2 & (1 << length - ROOT_BITS) - 1)];
          length = entry >>> 16;
        }
        window2 = window2 >>> length | 0;
        count -= length;
        let red = entry & 65535;
        if (count < 15) {
          do {
            if (at < size)
              window2 |= bytes[at++] << count;
            else
              padded += 8;
            count += 8;
          } while (count <= 24);
        }
        root = window2 & 255;
        entry = group.blue[root];
        length = entry >>> 16;
        if (length > ROOT_BITS) {
          window2 >>>= ROOT_BITS;
          count -= ROOT_BITS;
          entry = group.blue[root + (entry & 65535) + (window2 & (1 << length - ROOT_BITS) - 1)];
          length = entry >>> 16;
        }
        window2 = window2 >>> length | 0;
        count -= length;
        let blue = entry & 65535;
        if (count < 15) {
          do {
            if (at < size)
              window2 |= bytes[at++] << count;
            else
              padded += 8;
            count += 8;
          } while (count <= 24);
        }
        root = window2 & 255;
        entry = group.alpha[root];
        length = entry >>> 16;
        if (length > ROOT_BITS) {
          window2 >>>= ROOT_BITS;
          count -= ROOT_BITS;
          entry = group.alpha[root + (entry & 65535) + (window2 & (1 << length - ROOT_BITS) - 1)];
          length = entry >>> 16;
        }
        window2 = window2 >>> length | 0;
        count -= length;
        pixels[position] = entry << 24 | red << 16 | symbol << 8 | blue;
      }
    } else if (symbol < LITERALS + LENGTH_CODES) {
      store(reader, at, window2, count, padded);
      let copy = prefixValue(symbol - LITERALS, reader);
      let distance = planeDistance(width, prefixValue(readCode(group.distance, reader), reader));
      at = reader.position;
      window2 = reader.window;
      count = reader.count;
      padded = reader.padded;
      if (count < padded)
        break;
      if (distance > position || copy > total - position) {
        return corrupt("VP8L backward reference points outside the image");
      }
      copyBack(pixels, position, copy, distance);
      position += copy;
      x += copy;
      while (x >= width) {
        x -= width;
        y += 1;
      }
      if (x & mask)
        group = groupAt(codes, x, y);
      continue;
    } else {
      if (!cache)
        return corrupt("VP8L color cache index without a color cache");
      cached = fillCache(cache, shift, pixels, cached, position);
      pixels[position] = cache[symbol - LITERALS - LENGTH_CODES];
    }
    position += 1;
    x += 1;
    if (x === width) {
      x = 0;
      y += 1;
      if (count < padded)
        break;
    }
  }
  store(reader, at, window2, count, padded);
  run.position = position;
  run.x = x;
  run.y = y;
  run.cached = cached;
  if (reader.eos)
    return truncated("VP8L stream ends before its last pixel");
  return;
}
var LITERALS = 256, LENGTH_CODES = 24, DISTANCE_CODES = 40, NEIGHBORS;
var init_image_data = __esm(() => {
  init_dist();
  init_errors();
  init_huffman();
  NEIGHBORS = [
    0,
    1,
    1,
    0,
    1,
    1,
    -1,
    1,
    0,
    2,
    2,
    0,
    1,
    2,
    -1,
    2,
    2,
    1,
    -2,
    1,
    2,
    2,
    -2,
    2,
    0,
    3,
    3,
    0,
    1,
    3,
    -1,
    3,
    3,
    1,
    -3,
    1,
    2,
    3,
    -2,
    3,
    3,
    2,
    -3,
    2,
    0,
    4,
    4,
    0,
    1,
    4,
    -1,
    4,
    4,
    1,
    -4,
    1,
    3,
    3,
    -3,
    3,
    2,
    4,
    -2,
    4,
    4,
    2,
    -4,
    2,
    0,
    5,
    3,
    4,
    -3,
    4,
    4,
    3,
    -4,
    3,
    5,
    0,
    1,
    5,
    -1,
    5,
    5,
    1,
    -5,
    1,
    2,
    5,
    -2,
    5,
    5,
    2,
    -5,
    2,
    4,
    4,
    -4,
    4,
    3,
    5,
    -3,
    5,
    5,
    3,
    -5,
    3,
    0,
    6,
    6,
    0,
    1,
    6,
    -1,
    6,
    6,
    1,
    -6,
    1,
    2,
    6,
    -2,
    6,
    6,
    2,
    -6,
    2,
    4,
    5,
    -4,
    5,
    5,
    4,
    -5,
    4,
    3,
    6,
    -3,
    6,
    6,
    3,
    -6,
    3,
    0,
    7,
    7,
    0,
    1,
    7,
    -1,
    7,
    5,
    5,
    -5,
    5,
    7,
    1,
    -7,
    1,
    4,
    6,
    -4,
    6,
    6,
    4,
    -6,
    4,
    2,
    7,
    -2,
    7,
    7,
    2,
    -7,
    2,
    3,
    7,
    -3,
    7,
    7,
    3,
    -7,
    3,
    5,
    6,
    -5,
    6,
    6,
    5,
    -6,
    5,
    8,
    0,
    4,
    7,
    -4,
    7,
    7,
    4,
    -7,
    4,
    8,
    1,
    8,
    2,
    6,
    6,
    -6,
    6,
    8,
    3,
    5,
    7,
    -5,
    7,
    7,
    5,
    -7,
    5,
    8,
    4,
    6,
    7,
    -6,
    7,
    7,
    6,
    -7,
    6,
    8,
    5,
    7,
    7,
    -7,
    7,
    8,
    6,
    8,
    7
  ];
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8l/transforms.js
function addPixels(a, b) {
  return (a & 4278255360) + (b & 4278255360) & 4278255360 | (a & 16711935) + (b & 16711935) & 16711935;
}
function average(a, b) {
  return (((a ^ b) & 4278124286) >>> 1) + (a & b) | 0;
}
function clamp2(value) {
  if ((value & ~255) === 0)
    return value;
  return value < 0 ? 0 : 255;
}
function clampAddSubtractFull(a, b, c) {
  return clamp2((a >>> 24) + (b >>> 24) - (c >>> 24)) << 24 | clamp2((a >>> 16 & 255) + (b >>> 16 & 255) - (c >>> 16 & 255)) << 16 | clamp2((a >>> 8 & 255) + (b >>> 8 & 255) - (c >>> 8 & 255)) << 8 | clamp2((a & 255) + (b & 255) - (c & 255));
}
function halfStep(a, b) {
  let difference = a - b;
  return clamp2(a + (difference + (difference >>> 31) >> 1));
}
function clampAddSubtractHalf(a, b) {
  return halfStep(a >>> 24, b >>> 24) << 24 | halfStep(a >>> 16 & 255, b >>> 16 & 255) << 16 | halfStep(a >>> 8 & 255, b >>> 8 & 255) << 8 | halfStep(a & 255, b & 255);
}
function abs(value) {
  let sign = value >> 31;
  return (value ^ sign) - sign;
}
function select(left, top, topLeft) {
  let toLeft = abs((top >>> 24) - (topLeft >>> 24)) + abs((top >>> 16 & 255) - (topLeft >>> 16 & 255)) + abs((top >>> 8 & 255) - (topLeft >>> 8 & 255)) + abs((top & 255) - (topLeft & 255));
  let toTop = abs((left >>> 24) - (topLeft >>> 24)) + abs((left >>> 16 & 255) - (topLeft >>> 16 & 255)) + abs((left >>> 8 & 255) - (topLeft >>> 8 & 255)) + abs((left & 255) - (topLeft & 255));
  return toLeft < toTop ? left : top;
}
function addSpan(pixels, start, end, width, mode) {
  let left = pixels[start - 1];
  let i = start;
  switch (mode) {
    case 1:
      for (;i < end; i++)
        left = pixels[i] = addPixels(pixels[i], left);
      return;
    case 2:
      for (;i < end; i++)
        pixels[i] = addPixels(pixels[i], pixels[i - width]);
      return;
    case 3:
      for (;i < end; i++)
        pixels[i] = addPixels(pixels[i], pixels[i - width + 1]);
      return;
    case 4:
      for (;i < end; i++)
        pixels[i] = addPixels(pixels[i], pixels[i - width - 1]);
      return;
    case 5:
      for (;i < end; i++) {
        let top = i - width;
        let predicted = average(average(left, pixels[top + 1]), pixels[top]);
        left = pixels[i] = addPixels(pixels[i], predicted);
      }
      return;
    case 6:
      for (;i < end; i++) {
        left = pixels[i] = addPixels(pixels[i], average(left, pixels[i - width - 1]));
      }
      return;
    case 7:
      for (;i < end; i++) {
        left = pixels[i] = addPixels(pixels[i], average(left, pixels[i - width]));
      }
      return;
    default:
      addSpanGradient(pixels, start, end, width, mode);
  }
}
function addSpanGradient(pixels, start, end, width, mode) {
  let left = pixels[start - 1];
  let i = start;
  switch (mode) {
    case 8:
      for (;i < end; i++) {
        let top = i - width;
        pixels[i] = addPixels(pixels[i], average(pixels[top - 1], pixels[top]));
      }
      return;
    case 9:
      for (;i < end; i++) {
        let top = i - width;
        pixels[i] = addPixels(pixels[i], average(pixels[top], pixels[top + 1]));
      }
      return;
    case 10:
      for (;i < end; i++) {
        let top = i - width;
        let predicted = average(average(left, pixels[top - 1]), average(pixels[top], pixels[top + 1]));
        left = pixels[i] = addPixels(pixels[i], predicted);
      }
      return;
    case 11:
      for (;i < end; i++) {
        let top = i - width;
        let predicted = select(left, pixels[top], pixels[top - 1]);
        left = pixels[i] = addPixels(pixels[i], predicted);
      }
      return;
    case 12:
      for (;i < end; i++) {
        let top = i - width;
        let predicted = clampAddSubtractFull(left, pixels[top], pixels[top - 1]);
        left = pixels[i] = addPixels(pixels[i], predicted);
      }
      return;
    case 13:
      for (;i < end; i++) {
        let top = i - width;
        let predicted = clampAddSubtractHalf(average(left, pixels[top]), pixels[top - 1]);
        left = pixels[i] = addPixels(pixels[i], predicted);
      }
      return;
    default:
      for (;i < end; i++)
        pixels[i] = addPixels(pixels[i], BLACK);
  }
}
function inversePredictor(pixels, width, height, bits, modes) {
  let blocksWide = width + (1 << bits) - 1 >>> bits;
  let block = 1 << bits;
  pixels[0] = addPixels(pixels[0], BLACK);
  addSpan(pixels, 1, width, width, 1);
  for (let y = 1;y < height; y++) {
    let row = y * width;
    let blockRow = (y >>> bits) * blocksWide;
    pixels[row] = addPixels(pixels[row], pixels[row - width]);
    for (let x = 0;x < width; x += block) {
      let mode = modes[blockRow + (x >>> bits)] >>> 8 & 15;
      addSpan(pixels, row + Math.max(x, 1), row + Math.min(x + block, width), width, mode);
    }
  }
}
function colorDelta(t, c) {
  return t * (c << 24 >> 24) >> 5;
}
function inverseColor(pixels, width, height, bits, elements) {
  let blocksWide = width + (1 << bits) - 1 >>> bits;
  let block = 1 << bits;
  for (let y = 0;y < height; y++) {
    let blockRow = (y >>> bits) * blocksWide;
    let row = y * width;
    for (let x = 0;x < width; x += block) {
      let element = elements[blockRow + (x >>> bits)];
      let greenToRed = element << 24 >> 24;
      let greenToBlue = element << 16 >> 24;
      let redToBlue = element << 8 >> 24;
      let end = row + Math.min(x + block, width);
      for (let index = row + x;index < end; index++) {
        let argb = pixels[index];
        let green = argb >>> 8 & 255;
        let red = (argb >>> 16) + colorDelta(greenToRed, green) & 255;
        let blue = (argb & 255) + colorDelta(greenToBlue, green) + colorDelta(redToBlue, red) & 255;
        pixels[index] = argb & 4278255360 | red << 16 | blue;
      }
    }
  }
}
function inverseSubtractGreen(pixels) {
  for (let index = 0;index < pixels.length; index++) {
    let argb = pixels[index];
    let green = argb >>> 8 & 255;
    pixels[index] = argb & 4278255360 | (argb & 16711935) + (green << 16 | green) & 16711935;
  }
}
function inverseColorIndexing(packed, width, height, bits, palette) {
  let colors = new Uint32Array(256);
  colors.set(palette.subarray(0, 256));
  let packedWidth = width + (1 << bits) - 1 >>> bits;
  let indexBits = 8 >>> bits;
  let indexMask = (1 << indexBits) - 1;
  let perPixel = (1 << bits) - 1;
  let pixels = new Uint32Array(width * height);
  let out = 0;
  for (let y = 0;y < height; y++) {
    let source = y * packedWidth;
    for (let x = 0;x < width; x++) {
      let green = packed[source + (x >>> bits)] >>> 8 & 255;
      pixels[out++] = colors[green >>> (x & perPixel) * indexBits & indexMask];
    }
  }
  return pixels;
}
var BLACK = 4278190080;

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8l/decode.js
function readPalette(reader, size) {
  let palette = readCodedImage(reader, size, 1, false);
  if (isFailure(palette))
    return palette;
  let colors = palette.data;
  for (let index = 1;index < colors.length; index++) {
    let a = colors[index];
    let b = colors[index - 1];
    let alphaGreen = (a & 4278255360) + (b & 4278255360) & 4278255360;
    let redBlue = (a & 16711935) + (b & 16711935) & 16711935;
    colors[index] = (alphaGreen | redBlue) >>> 0;
  }
  return success(colors);
}
function bundleBits(size) {
  if (size > 16)
    return 0;
  if (size > 4)
    return 1;
  return size > 2 ? 2 : 3;
}
function readTransform(reader, type, width, height) {
  if (type === SUBTRACT_GREEN)
    return success({ type, bits: 0, width, data: new Uint32Array(0) });
  if (type === COLOR_INDEXING) {
    let size = reader.read(8) + 1;
    let palette = readPalette(reader, size);
    if (isFailure(palette))
      return palette;
    return success({ type, bits: bundleBits(size), width, data: palette.data });
  }
  let bits = reader.read(3) + 2;
  let data = readCodedImage(reader, subsample(width, bits), subsample(height, bits), false);
  if (isFailure(data))
    return data;
  return success({ type, bits, width, data: data.data });
}
function invert(transform, pixels, height) {
  let { type, bits, width, data } = transform;
  if (type === PREDICTOR)
    inversePredictor(pixels, width, height, bits, data);
  else if (type === CROSS_COLOR)
    inverseColor(pixels, width, height, bits, data);
  else if (type === SUBTRACT_GREEN)
    inverseSubtractGreen(pixels);
  else
    return inverseColorIndexing(pixels, width, height, bits, data);
  return pixels;
}
async function decodeLosslessStream(bytes, width, height, slicer) {
  if (width * height > MAX_PIXELS2)
    return failure(unsupported(`${width}×${height} exceeds ${MAX_PIXELS2} pixels`));
  let reader = new BitReader(bytes);
  let transforms = readTransforms(reader, width, height);
  if (isFailure(transforms))
    return transforms;
  let codedWidth = transforms.data.width;
  let run = startCodedImage(reader, codedWidth, height, true);
  if (isFailure(run))
    return run;
  let total = codedWidth * height;
  while (run.data.position < total) {
    let error = readPixels(reader, run.data, run.data.position + codedWidth * BAND_ROWS);
    if (error)
      return failure(error);
    let resumed = await pause(slicer, codedWidth * BAND_ROWS);
    if (isFailure(resumed))
      return resumed;
  }
  let pixels = run.data.pixels;
  let list = transforms.data.list;
  for (let index = list.length - 1;index >= 0; index--) {
    pixels = invert(list[index], pixels, height);
    let resumed = await pause(slicer, width * height);
    if (isFailure(resumed))
      return resumed;
  }
  return success(pixels);
}
function readTransforms(reader, width, height) {
  let list = [];
  let seen = 0;
  let codedWidth = width;
  while (reader.read(1)) {
    let type = reader.read(2);
    if (seen & 1 << type)
      return failure(corrupt(`VP8L repeats transform ${type}`));
    seen |= 1 << type;
    let transform = readTransform(reader, type, codedWidth, height);
    if (isFailure(transform))
      return transform;
    list.push(transform.data);
    if (type === COLOR_INDEXING)
      codedWidth = subsample(codedWidth, transform.data.bits);
  }
  if (reader.eos)
    return failure(truncated("VP8L stream ends inside its transforms"));
  return success({ list, width: codedWidth });
}
async function pause(slicer, pixels) {
  if (!slicer.due(pixels))
    return success(undefined);
  return await slicer.yield();
}
function argbToRgba(pixels, out) {
  if (LITTLE_ENDIAN) {
    for (let index = 0;index < pixels.length; index++) {
      let argb = pixels[index];
      out[index] = argb & 4278255360 | argb >>> 16 & 255 | (argb & 255) << 16;
    }
  } else {
    for (let index = 0;index < pixels.length; index++) {
      let argb = pixels[index];
      out[index] = argb << 8 | argb >>> 24;
    }
  }
}
async function decodeLossless(bytes, slicer) {
  let header = readLosslessHeader(bytes);
  if (isFailure(header))
    return header;
  let { width, height } = header.data;
  let pixels = await decodeLosslessStream(bytes.subarray(5), width, height, slicer);
  if (isFailure(pixels))
    return pixels;
  return success({ header: header.data, pixels: pixels.data });
}
var PREDICTOR = 0, CROSS_COLOR = 1, SUBTRACT_GREEN = 2, COLOR_INDEXING = 3, BAND_ROWS = 16, LITTLE_ENDIAN;
var init_decode2 = __esm(() => {
  init_dist();
  init_errors();
  init_header();
  init_image_data();
  LITTLE_ENDIAN = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;
});

// src/core/vendor/sdxc/@sdxc/webp/dist/alpha.js
async function readPlane(data, method, width, height, slicer) {
  let size = width * height;
  if (method === 0) {
    if (data.length - 1 < size)
      return failure(corrupt(`ALPH holds ${data.length - 1} of ${size} raw bytes`));
    return success(data.slice(1, 1 + size));
  }
  let pixels = await decodeLosslessStream(data.subarray(1), width, height, slicer);
  if (isFailure(pixels))
    return pixels;
  let plane = new Uint8Array(size);
  for (let index = 0;index < size; index++)
    plane[index] = pixels.data[index] >>> 8 & 255;
  return success(plane);
}
function gradient(a, b, c) {
  let value = a + b - c;
  if (value < 0)
    return 0;
  return value > 255 ? 255 : value;
}
function unfilter(plane, filter, width, height) {
  for (let x = 1;x < width; x++)
    plane[x] = plane[x] + plane[x - 1] & 255;
  for (let y = 1;y < height; y++) {
    let row = y * width;
    let above = row - width;
    plane[row] = plane[row] + plane[above] & 255;
    for (let x = 1;x < width; x++) {
      let left = plane[row + x - 1];
      let top = plane[above + x];
      let prediction = left;
      if (filter === VERTICAL)
        prediction = top;
      else if (filter === GRADIENT)
        prediction = gradient(left, top, plane[above + x - 1]);
      plane[row + x] = plane[row + x] + prediction & 255;
    }
  }
}
async function decodeAlpha(data, width, height, slicer) {
  let header = data[0];
  if (header === undefined)
    return failure(corrupt("ALPH chunk is empty"));
  let method = header & 3;
  let filter = header >>> 2 & 3;
  let preprocessing = header >>> 4 & 3;
  if (method > 1 || preprocessing > 1 || header >>> 6 !== 0) {
    return failure(corrupt(`ALPH header 0x${header.toString(16)} uses reserved values`));
  }
  let plane = await readPlane(data, method, width, height, slicer);
  if (isFailure(plane))
    return plane;
  if (filter === HORIZONTAL || filter === VERTICAL || filter === GRADIENT) {
    unfilter(plane.data, filter, width, height);
  }
  return plane;
}
var HORIZONTAL = 1, VERTICAL = 2, GRADIENT = 3;
var init_alpha = __esm(() => {
  init_dist();
  init_errors();
  init_decode2();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/yuv.js
function pixel(y, uv) {
  let u = uv & 255;
  let v = uv >>> 16;
  let luma = LUMA[y];
  let red = CLIP[(luma + RED_V[v] >> 6) + CLIP_OFFSET];
  let green = CLIP[(luma - GREEN_U[u] - GREEN_V[v] >> 6) + CLIP_OFFSET];
  let blue = CLIP[(luma + BLUE_U[u] >> 6) + CLIP_OFFSET];
  return OPAQUE | red << RED_SHIFT | green << GREEN_SHIFT | blue << BLUE_SHIFT;
}
function convertPair(planes, out, top, bottom, near, far) {
  let { width, stride, y: luma, u, v } = planes;
  let chromaStride = stride >> 1;
  let topY = top * stride;
  let bottomY = bottom * stride;
  let topOut = top * width;
  let bottomOut = bottom * width;
  let n = near * chromaStride;
  let f = far * chromaStride;
  let nearLeft = u[n] | v[n] << 16;
  let farLeft = u[f] | v[f] << 16;
  out[topOut] = pixel(luma[topY], 3 * nearLeft + farLeft + 131074 >> 2);
  if (bottom >= 0) {
    out[bottomOut] = pixel(luma[bottomY], 3 * farLeft + nearLeft + 131074 >> 2);
  }
  let last = width - 1 >> 1;
  for (let x = 1;x <= last; x++) {
    let nearUv = u[n + x] | v[n + x] << 16;
    let farUv = u[f + x] | v[f + x] << 16;
    let sum = nearLeft + nearUv + farLeft + farUv + 524296;
    let diagonal12 = sum + 2 * (nearUv + farLeft) >> 3;
    let diagonal03 = sum + 2 * (nearLeft + farUv) >> 3;
    out[topOut + 2 * x - 1] = pixel(luma[topY + 2 * x - 1], diagonal12 + nearLeft >> 1);
    out[topOut + 2 * x] = pixel(luma[topY + 2 * x], diagonal03 + nearUv >> 1);
    if (bottom >= 0) {
      out[bottomOut + 2 * x - 1] = pixel(luma[bottomY + 2 * x - 1], diagonal03 + farLeft >> 1);
      out[bottomOut + 2 * x] = pixel(luma[bottomY + 2 * x], diagonal12 + farUv >> 1);
    }
    nearLeft = nearUv;
    farLeft = farUv;
  }
  if ((width & 1) === 0) {
    out[topOut + width - 1] = pixel(luma[topY + width - 1], 3 * nearLeft + farLeft + 131074 >> 2);
    if (bottom >= 0) {
      out[bottomOut + width - 1] = pixel(luma[bottomY + width - 1], 3 * farLeft + nearLeft + 131074 >> 2);
    }
  }
}
function convertRows(planes, out, from, to) {
  let chromaRows = planes.height + 1 >> 1;
  let row = from;
  if (row === 0 && to > 0) {
    convertPair(planes, out, 0, -1, 0, 0);
    row = 1;
  }
  for (;row < to; row += 2) {
    let near = row >> 1;
    let far = Math.min(near + 1, chromaRows - 1);
    convertPair(planes, out, row, row + 1 < to ? row + 1 : -1, near, far);
  }
}
var LITTLE_ENDIAN2, RED_SHIFT, GREEN_SHIFT, BLUE_SHIFT, OPAQUE, CLIP_OFFSET = 512, CLIP, LUMA, RED_V, GREEN_U, GREEN_V, BLUE_U;
var init_yuv = __esm(() => {
  LITTLE_ENDIAN2 = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1;
  RED_SHIFT = LITTLE_ENDIAN2 ? 0 : 24;
  GREEN_SHIFT = LITTLE_ENDIAN2 ? 8 : 16;
  BLUE_SHIFT = LITTLE_ENDIAN2 ? 16 : 8;
  OPAQUE = LITTLE_ENDIAN2 ? 4278190080 : 255;
  CLIP = Uint8Array.from({ length: 1100 }, (_, index) => {
    let value = index - CLIP_OFFSET;
    if (value < 0)
      return 0;
    return value > 255 ? 255 : value;
  });
  LUMA = Int32Array.from({ length: 256 }, (_, y) => y * 19077 >> 8);
  RED_V = Int32Array.from({ length: 256 }, (_, v) => (v * 26149 >> 8) - 14234);
  GREEN_U = Int32Array.from({ length: 256 }, (_, u) => u * 6419 >> 8);
  GREEN_V = Int32Array.from({ length: 256 }, (_, v) => (v * 13320 >> 8) - 8708);
  BLUE_U = Int32Array.from({ length: 256 }, (_, u) => (u * 33050 >> 8) - 17685);
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/filter.js
function filter2(plane, p, across, p0, q0, outer) {
  let a = 3 * (q0 - p0) + SIGNED_CLIP[outer + SIGNED_OFFSET];
  plane[p - across] = p0 + ADJUSTMENT_CLIP[(a + 3 >> 3) + ADJUSTMENT_OFFSET];
  plane[p] = q0 - ADJUSTMENT_CLIP[(a + 4 >> 3) + ADJUSTMENT_OFFSET];
}
function simpleEdge(plane, start, across, along, length, limit) {
  let threshold = 2 * limit + 1;
  let end = start + length * along;
  for (let p = start;p < end; p += along) {
    let p1 = plane[p - 2 * across];
    let p0 = plane[p - across];
    let q0 = plane[p];
    let q1 = plane[p + across];
    let d = p0 - q0;
    let e = p1 - q1;
    let sd = d >> 31;
    let se = e >> 31;
    if (threshold - 4 * ((d ^ sd) - sd) - ((e ^ se) - se) < 0)
      continue;
    filter2(plane, p, across, p0, q0, e);
  }
}
function normalEdge(plane, start, across, along, length, strength, limit, outer) {
  let threshold = 2 * limit + 1;
  let interior = strength.interior;
  let hev = strength.hevThreshold;
  let end = start + length * along;
  for (let p = start;p < end; p += along) {
    let p1 = plane[p - 2 * across];
    let p0 = plane[p - across];
    let q0 = plane[p];
    let q1 = plane[p + across];
    let d = p0 - q0;
    let e = p1 - q1;
    let sd = d >> 31;
    let se = e >> 31;
    if (threshold - 4 * ((d ^ sd) - sd) - ((e ^ se) - se) < 0)
      continue;
    let p3 = plane[p - 4 * across];
    let p2 = plane[p - 3 * across];
    let q2 = plane[p + 2 * across];
    let q3 = plane[p + 3 * across];
    let p10 = p1 - p0;
    let q10 = q1 - q0;
    let d32 = p3 - p2;
    let d21 = p2 - p1;
    let e32 = q3 - q2;
    let e21 = q2 - q1;
    let sp = p10 >> 31;
    let sq = q10 >> 31;
    let ap = (p10 ^ sp) - sp;
    let aq = (q10 ^ sq) - sq;
    let s32 = d32 >> 31;
    let s21 = d21 >> 31;
    let t32 = e32 >> 31;
    let t21 = e21 >> 31;
    let within = interior - ap | interior - aq | interior - ((d32 ^ s32) - s32) | interior - ((d21 ^ s21) - s21) | interior - ((e32 ^ t32) - t32) | interior - ((e21 ^ t21) - t21);
    if (within < 0)
      continue;
    if ((hev - ap | hev - aq) < 0) {
      filter2(plane, p, across, p0, q0, e);
    } else if (outer) {
      let a = SIGNED_CLIP[3 * (q0 - p0) + SIGNED_CLIP[e + SIGNED_OFFSET] + SIGNED_OFFSET];
      let a1 = 27 * a + 63 >> 7;
      let a2 = 18 * a + 63 >> 7;
      let a3 = 9 * a + 63 >> 7;
      plane[p - 3 * across] = p2 + a3;
      plane[p - 2 * across] = p1 + a2;
      plane[p - across] = p0 + a1;
      plane[p] = q0 - a1;
      plane[p + across] = q1 - a2;
      plane[p + 2 * across] = q2 - a3;
    } else {
      let a = 3 * (q0 - p0);
      let a1 = ADJUSTMENT_CLIP[(a + 4 >> 3) + ADJUSTMENT_OFFSET];
      let a3 = a1 + 1 >> 1;
      plane[p - 2 * across] = p1 + a3;
      plane[p - across] = p0 + ADJUSTMENT_CLIP[(a + 3 >> 3) + ADJUSTMENT_OFFSET];
      plane[p] = q0 - a1;
      plane[p + across] = q1 - a3;
    }
  }
}
var SIGNED_OFFSET = 1020, SIGNED_CLIP, ADJUSTMENT_OFFSET = 128, ADJUSTMENT_CLIP;
var init_filter = __esm(() => {
  SIGNED_CLIP = Int8Array.from({ length: 2 * SIGNED_OFFSET + 1 }, (_, index) => Math.min(127, Math.max(-128, index - SIGNED_OFFSET)));
  ADJUSTMENT_CLIP = Int8Array.from({ length: 2 * ADJUSTMENT_OFFSET }, (_, index) => Math.min(15, Math.max(-16, index - ADJUSTMENT_OFFSET)));
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/frame-tag.js
function readFrameTag(data) {
  if (data.length < FRAME_HEADER_SIZE)
    return failure(truncated("VP8 frame header is shorter than 10 bytes"));
  let bits = (data[0] ?? 0) | (data[1] ?? 0) << 8 | (data[2] ?? 0) << 16;
  if (bits & 1)
    return failure(unsupported("VP8 interframes"));
  if ((bits >>> 1 & 7) > 3)
    return failure(corrupt("VP8 profile is above 3"));
  if (!(bits >>> 4 & 1))
    return failure(unsupported("VP8 frames marked not to be shown"));
  if (data[3] !== 157 || data[4] !== 1 || data[5] !== 42) {
    return failure(corrupt("VP8 start code is not 9d 01 2a"));
  }
  let width = ((data[6] ?? 0) | (data[7] ?? 0) << 8) & 16383;
  let height = ((data[8] ?? 0) | (data[9] ?? 0) << 8) & 16383;
  if (width === 0 || height === 0)
    return failure(corrupt("VP8 frame has a zero dimension"));
  return success({ width, height, partitionSize: bits >>> 5 });
}
var FRAME_HEADER_SIZE = 10;
var init_frame_tag = __esm(() => {
  init_dist();
  init_errors();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/bool-decoder.js
class BoolDecoder {
  bytes;
  position;
  end;
  limit;
  value = 0;
  range = 254;
  bits = -8;
  eof = false;
  constructor(bytes, start = 0, limit = bytes.length, end = limit) {
    this.bytes = bytes;
    this.position = start;
    this.limit = limit;
    this.end = Math.min(end, limit);
  }
  extend(bytes, available) {
    this.bytes = bytes;
    this.end = Math.min(available, this.limit);
  }
  get starved() {
    return this.eof && this.end < this.limit;
  }
  load() {
    let position = this.position;
    if (position + 3 <= this.end) {
      let bytes = this.bytes;
      this.value = this.value << 24 | bytes[position] << 16 | bytes[position + 1] << 8 | bytes[position + 2];
      this.position = position + 3;
      this.bits += 24;
      return;
    }
    if (position < this.end) {
      this.value = this.value << 8 | this.bytes[position];
      this.position = position + 1;
      this.bits += 8;
    } else if (!this.eof) {
      this.value <<= 8;
      this.bits += 8;
      this.eof = true;
    } else {
      this.bits = 0;
    }
  }
  read(probability) {
    if (this.bits < 0)
      this.load();
    let range = this.range;
    let position = this.bits;
    let split = range * probability >>> 8;
    let bit = 0;
    if (this.value >>> position > split) {
      range -= split;
      this.value -= split + 1 << position;
      bit = 1;
    } else {
      range = split + 1;
    }
    let shift = Math.clz32(range) - 24;
    this.range = (range << shift) - 1;
    this.bits = position - shift;
    return bit;
  }
  literal(bits) {
    let value = 0;
    for (let index = bits - 1;index >= 0; index--)
      value |= this.read(128) << index;
    return value;
  }
  signed(bits) {
    let value = this.literal(bits);
    return this.read(128) ? -value : value;
  }
  optionalSigned(bits) {
    return this.read(128) ? this.signed(bits) : 0;
  }
}

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/tables.js
var COEFFICIENT_UPDATE_PROBABILITIES, DEFAULT_COEFFICIENT_PROBABILITIES, SUBBLOCK_MODE_PROBABILITIES, DC_QUANTIZERS, AC_QUANTIZERS, ZIGZAG, BANDS, CATEGORY_PROBABILITIES, SUBBLOCK_MODE_TREE;
var init_tables = __esm(() => {
  COEFFICIENT_UPDATE_PROBABILITIES = Uint8Array.of(255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 176, 246, 255, 255, 255, 255, 255, 255, 255, 255, 255, 223, 241, 252, 255, 255, 255, 255, 255, 255, 255, 255, 249, 253, 253, 255, 255, 255, 255, 255, 255, 255, 255, 255, 244, 252, 255, 255, 255, 255, 255, 255, 255, 255, 234, 254, 254, 255, 255, 255, 255, 255, 255, 255, 255, 253, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 246, 254, 255, 255, 255, 255, 255, 255, 255, 255, 239, 253, 254, 255, 255, 255, 255, 255, 255, 255, 255, 254, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 248, 254, 255, 255, 255, 255, 255, 255, 255, 255, 251, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 253, 254, 255, 255, 255, 255, 255, 255, 255, 255, 251, 254, 254, 255, 255, 255, 255, 255, 255, 255, 255, 254, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 253, 255, 254, 255, 255, 255, 255, 255, 255, 250, 255, 254, 255, 254, 255, 255, 255, 255, 255, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 217, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 225, 252, 241, 253, 255, 255, 254, 255, 255, 255, 255, 234, 250, 241, 250, 253, 255, 253, 254, 255, 255, 255, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 223, 254, 254, 255, 255, 255, 255, 255, 255, 255, 255, 238, 253, 254, 254, 255, 255, 255, 255, 255, 255, 255, 255, 248, 254, 255, 255, 255, 255, 255, 255, 255, 255, 249, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 253, 255, 255, 255, 255, 255, 255, 255, 255, 255, 247, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 253, 254, 255, 255, 255, 255, 255, 255, 255, 255, 252, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 254, 255, 255, 255, 255, 255, 255, 255, 255, 253, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 253, 255, 255, 255, 255, 255, 255, 255, 255, 250, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 186, 251, 250, 255, 255, 255, 255, 255, 255, 255, 255, 234, 251, 244, 254, 255, 255, 255, 255, 255, 255, 255, 251, 251, 243, 253, 254, 255, 254, 255, 255, 255, 255, 255, 253, 254, 255, 255, 255, 255, 255, 255, 255, 255, 236, 253, 254, 255, 255, 255, 255, 255, 255, 255, 255, 251, 253, 253, 254, 254, 255, 255, 255, 255, 255, 255, 255, 254, 254, 255, 255, 255, 255, 255, 255, 255, 255, 254, 254, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 248, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 250, 254, 252, 254, 255, 255, 255, 255, 255, 255, 255, 248, 254, 249, 253, 255, 255, 255, 255, 255, 255, 255, 255, 253, 253, 255, 255, 255, 255, 255, 255, 255, 255, 246, 253, 253, 255, 255, 255, 255, 255, 255, 255, 255, 252, 254, 251, 254, 254, 255, 255, 255, 255, 255, 255, 255, 254, 252, 255, 255, 255, 255, 255, 255, 255, 255, 248, 254, 253, 255, 255, 255, 255, 255, 255, 255, 255, 253, 255, 254, 254, 255, 255, 255, 255, 255, 255, 255, 255, 251, 254, 255, 255, 255, 255, 255, 255, 255, 255, 245, 251, 254, 255, 255, 255, 255, 255, 255, 255, 255, 253, 253, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 251, 253, 255, 255, 255, 255, 255, 255, 255, 255, 252, 253, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 252, 255, 255, 255, 255, 255, 255, 255, 255, 255, 249, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 253, 255, 255, 255, 255, 255, 255, 255, 255, 250, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 254, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255);
  DEFAULT_COEFFICIENT_PROBABILITIES = Uint8Array.of(128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 253, 136, 254, 255, 228, 219, 128, 128, 128, 128, 128, 189, 129, 242, 255, 227, 213, 255, 219, 128, 128, 128, 106, 126, 227, 252, 214, 209, 255, 255, 128, 128, 128, 1, 98, 248, 255, 236, 226, 255, 255, 128, 128, 128, 181, 133, 238, 254, 221, 234, 255, 154, 128, 128, 128, 78, 134, 202, 247, 198, 180, 255, 219, 128, 128, 128, 1, 185, 249, 255, 243, 255, 128, 128, 128, 128, 128, 184, 150, 247, 255, 236, 224, 128, 128, 128, 128, 128, 77, 110, 216, 255, 236, 230, 128, 128, 128, 128, 128, 1, 101, 251, 255, 241, 255, 128, 128, 128, 128, 128, 170, 139, 241, 252, 236, 209, 255, 255, 128, 128, 128, 37, 116, 196, 243, 228, 255, 255, 255, 128, 128, 128, 1, 204, 254, 255, 245, 255, 128, 128, 128, 128, 128, 207, 160, 250, 255, 238, 128, 128, 128, 128, 128, 128, 102, 103, 231, 255, 211, 171, 128, 128, 128, 128, 128, 1, 152, 252, 255, 240, 255, 128, 128, 128, 128, 128, 177, 135, 243, 255, 234, 225, 128, 128, 128, 128, 128, 80, 129, 211, 255, 194, 224, 128, 128, 128, 128, 128, 1, 1, 255, 128, 128, 128, 128, 128, 128, 128, 128, 246, 1, 255, 128, 128, 128, 128, 128, 128, 128, 128, 255, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 198, 35, 237, 223, 193, 187, 162, 160, 145, 155, 62, 131, 45, 198, 221, 172, 176, 220, 157, 252, 221, 1, 68, 47, 146, 208, 149, 167, 221, 162, 255, 223, 128, 1, 149, 241, 255, 221, 224, 255, 255, 128, 128, 128, 184, 141, 234, 253, 222, 220, 255, 199, 128, 128, 128, 81, 99, 181, 242, 176, 190, 249, 202, 255, 255, 128, 1, 129, 232, 253, 214, 197, 242, 196, 255, 255, 128, 99, 121, 210, 250, 201, 198, 255, 202, 128, 128, 128, 23, 91, 163, 242, 170, 187, 247, 210, 255, 255, 128, 1, 200, 246, 255, 234, 255, 128, 128, 128, 128, 128, 109, 178, 241, 255, 231, 245, 255, 255, 128, 128, 128, 44, 130, 201, 253, 205, 192, 255, 255, 128, 128, 128, 1, 132, 239, 251, 219, 209, 255, 165, 128, 128, 128, 94, 136, 225, 251, 218, 190, 255, 255, 128, 128, 128, 22, 100, 174, 245, 186, 161, 255, 199, 128, 128, 128, 1, 182, 249, 255, 232, 235, 128, 128, 128, 128, 128, 124, 143, 241, 255, 227, 234, 128, 128, 128, 128, 128, 35, 77, 181, 251, 193, 211, 255, 205, 128, 128, 128, 1, 157, 247, 255, 236, 231, 255, 255, 128, 128, 128, 121, 141, 235, 255, 225, 227, 255, 255, 128, 128, 128, 45, 99, 188, 251, 195, 217, 255, 224, 128, 128, 128, 1, 1, 251, 255, 213, 255, 128, 128, 128, 128, 128, 203, 1, 248, 255, 255, 128, 128, 128, 128, 128, 128, 137, 1, 177, 255, 224, 255, 128, 128, 128, 128, 128, 253, 9, 248, 251, 207, 208, 255, 192, 128, 128, 128, 175, 13, 224, 243, 193, 185, 249, 198, 255, 255, 128, 73, 17, 171, 221, 161, 179, 236, 167, 255, 234, 128, 1, 95, 247, 253, 212, 183, 255, 255, 128, 128, 128, 239, 90, 244, 250, 211, 209, 255, 255, 128, 128, 128, 155, 77, 195, 248, 188, 195, 255, 255, 128, 128, 128, 1, 24, 239, 251, 218, 219, 255, 205, 128, 128, 128, 201, 51, 219, 255, 196, 186, 128, 128, 128, 128, 128, 69, 46, 190, 239, 201, 218, 255, 228, 128, 128, 128, 1, 191, 251, 255, 255, 128, 128, 128, 128, 128, 128, 223, 165, 249, 255, 213, 255, 128, 128, 128, 128, 128, 141, 124, 248, 255, 255, 128, 128, 128, 128, 128, 128, 1, 16, 248, 255, 255, 128, 128, 128, 128, 128, 128, 190, 36, 230, 255, 236, 255, 128, 128, 128, 128, 128, 149, 1, 255, 128, 128, 128, 128, 128, 128, 128, 128, 1, 226, 255, 128, 128, 128, 128, 128, 128, 128, 128, 247, 192, 255, 128, 128, 128, 128, 128, 128, 128, 128, 240, 128, 255, 128, 128, 128, 128, 128, 128, 128, 128, 1, 134, 252, 255, 255, 128, 128, 128, 128, 128, 128, 213, 62, 250, 255, 255, 128, 128, 128, 128, 128, 128, 55, 93, 255, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 128, 202, 24, 213, 235, 186, 191, 220, 160, 240, 175, 255, 126, 38, 182, 232, 169, 184, 228, 174, 255, 187, 128, 61, 46, 138, 219, 151, 178, 240, 170, 255, 216, 128, 1, 112, 230, 250, 199, 191, 247, 159, 255, 255, 128, 166, 109, 228, 252, 211, 215, 255, 174, 128, 128, 128, 39, 77, 162, 232, 172, 180, 245, 178, 255, 255, 128, 1, 52, 220, 246, 198, 199, 249, 220, 255, 255, 128, 124, 74, 191, 243, 183, 193, 250, 221, 255, 255, 128, 24, 71, 130, 219, 154, 170, 243, 182, 255, 255, 128, 1, 182, 225, 249, 219, 240, 255, 224, 128, 128, 128, 149, 150, 226, 252, 216, 205, 255, 171, 128, 128, 128, 28, 108, 170, 242, 183, 194, 254, 223, 255, 255, 128, 1, 81, 230, 252, 204, 203, 255, 192, 128, 128, 128, 123, 102, 209, 247, 188, 196, 255, 233, 128, 128, 128, 20, 95, 153, 243, 164, 173, 255, 203, 128, 128, 128, 1, 222, 248, 255, 216, 213, 128, 128, 128, 128, 128, 168, 175, 246, 252, 235, 205, 255, 255, 128, 128, 128, 47, 116, 215, 255, 211, 212, 255, 255, 128, 128, 128, 1, 121, 236, 253, 212, 214, 255, 255, 128, 128, 128, 141, 84, 213, 252, 201, 202, 255, 219, 128, 128, 128, 42, 80, 160, 240, 162, 185, 255, 205, 128, 128, 128, 1, 1, 255, 128, 128, 128, 128, 128, 128, 128, 128, 244, 1, 255, 128, 128, 128, 128, 128, 128, 128, 128, 238, 1, 255, 128, 128, 128, 128, 128, 128, 128, 128);
  SUBBLOCK_MODE_PROBABILITIES = Uint8Array.of(231, 120, 48, 89, 115, 113, 120, 152, 112, 152, 179, 64, 126, 170, 118, 46, 70, 95, 175, 69, 143, 80, 85, 82, 72, 155, 103, 56, 58, 10, 171, 218, 189, 17, 13, 152, 144, 71, 10, 38, 171, 213, 144, 34, 26, 114, 26, 17, 163, 44, 195, 21, 10, 173, 121, 24, 80, 195, 26, 62, 44, 64, 85, 170, 46, 55, 19, 136, 160, 33, 206, 71, 63, 20, 8, 114, 114, 208, 12, 9, 226, 81, 40, 11, 96, 182, 84, 29, 16, 36, 134, 183, 89, 137, 98, 101, 106, 165, 148, 72, 187, 100, 130, 157, 111, 32, 75, 80, 66, 102, 167, 99, 74, 62, 40, 234, 128, 41, 53, 9, 178, 241, 141, 26, 8, 107, 104, 79, 12, 27, 217, 255, 87, 17, 7, 74, 43, 26, 146, 73, 166, 49, 23, 157, 65, 38, 105, 160, 51, 52, 31, 115, 128, 87, 68, 71, 44, 114, 51, 15, 186, 23, 47, 41, 14, 110, 182, 183, 21, 17, 194, 66, 45, 25, 102, 197, 189, 23, 18, 22, 88, 88, 147, 150, 42, 46, 45, 196, 205, 43, 97, 183, 117, 85, 38, 35, 179, 61, 39, 53, 200, 87, 26, 21, 43, 232, 171, 56, 34, 51, 104, 114, 102, 29, 93, 77, 107, 54, 32, 26, 51, 1, 81, 43, 31, 39, 28, 85, 171, 58, 165, 90, 98, 64, 34, 22, 116, 206, 23, 34, 43, 166, 73, 68, 25, 106, 22, 64, 171, 36, 225, 114, 34, 19, 21, 102, 132, 188, 16, 76, 124, 62, 18, 78, 95, 85, 57, 50, 48, 51, 193, 101, 35, 159, 215, 111, 89, 46, 111, 60, 148, 31, 172, 219, 228, 21, 18, 111, 112, 113, 77, 85, 179, 255, 38, 120, 114, 40, 42, 1, 196, 245, 209, 10, 25, 109, 100, 80, 8, 43, 154, 1, 51, 26, 71, 88, 43, 29, 140, 166, 213, 37, 43, 154, 61, 63, 30, 155, 67, 45, 68, 1, 209, 142, 78, 78, 16, 255, 128, 34, 197, 171, 41, 40, 5, 102, 211, 183, 4, 1, 221, 51, 50, 17, 168, 209, 192, 23, 25, 82, 125, 98, 42, 88, 104, 85, 117, 175, 82, 95, 84, 53, 89, 128, 100, 113, 101, 45, 75, 79, 123, 47, 51, 128, 81, 171, 1, 57, 17, 5, 71, 102, 57, 53, 41, 49, 115, 21, 2, 10, 102, 255, 166, 23, 6, 38, 33, 13, 121, 57, 73, 26, 1, 85, 41, 10, 67, 138, 77, 110, 90, 47, 114, 101, 29, 16, 10, 85, 128, 101, 196, 26, 57, 18, 10, 102, 102, 213, 34, 20, 43, 117, 20, 15, 36, 163, 128, 68, 1, 26, 138, 31, 36, 171, 27, 166, 38, 44, 229, 67, 87, 58, 169, 82, 115, 26, 59, 179, 63, 59, 90, 180, 59, 166, 93, 73, 154, 40, 40, 21, 116, 143, 209, 34, 39, 175, 57, 46, 22, 24, 128, 1, 54, 17, 37, 47, 15, 16, 183, 34, 223, 49, 45, 183, 46, 17, 33, 183, 6, 98, 15, 32, 183, 65, 32, 73, 115, 28, 128, 23, 128, 205, 40, 3, 9, 115, 51, 192, 18, 6, 223, 87, 37, 9, 115, 59, 77, 64, 21, 47, 104, 55, 44, 218, 9, 54, 53, 130, 226, 64, 90, 70, 205, 40, 41, 23, 26, 57, 54, 57, 112, 184, 5, 41, 38, 166, 213, 30, 34, 26, 133, 152, 116, 10, 32, 134, 75, 32, 12, 51, 192, 255, 160, 43, 51, 39, 19, 53, 221, 26, 114, 32, 73, 255, 31, 9, 65, 234, 2, 15, 1, 118, 73, 88, 31, 35, 67, 102, 85, 55, 186, 85, 56, 21, 23, 111, 59, 205, 45, 37, 192, 55, 38, 70, 124, 73, 102, 1, 34, 98, 102, 61, 71, 37, 34, 53, 31, 243, 192, 69, 60, 71, 38, 73, 119, 28, 222, 37, 68, 45, 128, 34, 1, 47, 11, 245, 171, 62, 17, 19, 70, 146, 85, 55, 62, 70, 75, 15, 9, 9, 64, 255, 184, 119, 16, 37, 43, 37, 154, 100, 163, 85, 160, 1, 63, 9, 92, 136, 28, 64, 32, 201, 85, 86, 6, 28, 5, 64, 255, 25, 248, 1, 56, 8, 17, 132, 137, 255, 55, 116, 128, 58, 15, 20, 82, 135, 57, 26, 121, 40, 164, 50, 31, 137, 154, 133, 25, 35, 218, 51, 103, 44, 131, 131, 123, 31, 6, 158, 86, 40, 64, 135, 148, 224, 45, 183, 128, 22, 26, 17, 131, 240, 154, 14, 1, 209, 83, 12, 13, 54, 192, 255, 68, 47, 28, 45, 16, 21, 91, 64, 222, 7, 1, 197, 56, 21, 39, 155, 60, 138, 23, 102, 213, 85, 26, 85, 85, 128, 128, 32, 146, 171, 18, 11, 7, 63, 144, 171, 4, 4, 246, 35, 27, 10, 146, 174, 171, 12, 26, 128, 190, 80, 35, 99, 180, 80, 126, 54, 45, 85, 126, 47, 87, 176, 51, 41, 20, 32, 101, 75, 128, 139, 118, 146, 116, 128, 85, 56, 41, 15, 176, 236, 85, 37, 9, 62, 146, 36, 19, 30, 171, 255, 97, 27, 20, 71, 30, 17, 119, 118, 255, 17, 18, 138, 101, 38, 60, 138, 55, 70, 43, 26, 142, 138, 45, 61, 62, 219, 1, 81, 188, 64, 32, 41, 20, 117, 151, 142, 20, 21, 163, 112, 19, 12, 61, 195, 128, 48, 4, 24);
  DC_QUANTIZERS = Uint16Array.of(4, 5, 6, 7, 8, 9, 10, 10, 11, 12, 13, 14, 15, 16, 17, 17, 18, 19, 20, 20, 21, 21, 22, 22, 23, 23, 24, 25, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 93, 95, 96, 98, 100, 101, 102, 104, 106, 108, 110, 112, 114, 116, 118, 122, 124, 126, 128, 130, 132, 134, 136, 138, 140, 143, 145, 148, 151, 154, 157);
  AC_QUANTIZERS = Uint16Array.of(4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 60, 62, 64, 66, 68, 70, 72, 74, 76, 78, 80, 82, 84, 86, 88, 90, 92, 94, 96, 98, 100, 102, 104, 106, 108, 110, 112, 114, 116, 119, 122, 125, 128, 131, 134, 137, 140, 143, 146, 149, 152, 155, 158, 161, 164, 167, 170, 173, 177, 181, 185, 189, 193, 197, 201, 205, 209, 213, 217, 221, 225, 229, 234, 239, 245, 249, 254, 259, 264, 269, 274, 279, 284);
  ZIGZAG = Uint8Array.of(0, 1, 4, 8, 5, 2, 3, 6, 9, 12, 13, 10, 7, 11, 14, 15);
  BANDS = Uint8Array.of(0, 1, 2, 3, 6, 4, 5, 6, 6, 6, 6, 6, 6, 6, 6, 7, 0);
  CATEGORY_PROBABILITIES = [
    Uint8Array.of(173, 148, 140, 0),
    Uint8Array.of(176, 155, 140, 135, 0),
    Uint8Array.of(180, 157, 141, 134, 130, 0),
    Uint8Array.of(254, 254, 243, 230, 196, 177, 153, 140, 133, 130, 129, 0)
  ];
  SUBBLOCK_MODE_TREE = Int8Array.of(0, 2, -1, 4, -2, 6, 8, 12, -3, 10, -5, -6, -4, 14, -7, 16, -8, -9);
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/header.js
function readSegmentation(decoder) {
  let segmentation = {
    enabled: decoder.read(128) === 1,
    updateMap: false,
    absolute: true,
    quantizer: new Int32Array(SEGMENTS),
    filterLevel: new Int32Array(SEGMENTS),
    probabilities: Uint8Array.of(255, 255, 255)
  };
  if (!segmentation.enabled)
    return segmentation;
  segmentation.updateMap = decoder.read(128) === 1;
  if (decoder.read(128)) {
    segmentation.absolute = decoder.read(128) === 1;
    for (let index = 0;index < SEGMENTS; index++)
      segmentation.quantizer[index] = decoder.optionalSigned(7);
    for (let index = 0;index < SEGMENTS; index++)
      segmentation.filterLevel[index] = decoder.optionalSigned(6);
  }
  if (segmentation.updateMap) {
    for (let index = 0;index < 3; index++) {
      segmentation.probabilities[index] = decoder.read(128) ? decoder.literal(8) : 255;
    }
  }
  return segmentation;
}
function readFilter(decoder) {
  let filter = {
    simple: decoder.read(128) === 1,
    level: decoder.literal(6),
    sharpness: decoder.literal(3),
    referenceDelta: 0,
    modeDelta: 0,
    useDeltas: decoder.read(128) === 1
  };
  if (filter.useDeltas && decoder.read(128)) {
    let deltas = [];
    for (let index = 0;index < 8; index++)
      deltas.push(decoder.read(128) ? decoder.signed(6) : undefined);
    filter.referenceDelta = deltas[0] ?? 0;
    filter.modeDelta = deltas[4] ?? 0;
  }
  return filter;
}
function readPartitions(decoder, bytes, start, end, available) {
  let last = (1 << decoder.literal(2)) - 1;
  if (end - start < 3 * last || available < start + 3 * last) {
    return failure(truncated("VP8 partition sizes are cut short"));
  }
  let offset = start + 3 * last;
  let partitions = [];
  for (let index = 0;index < last; index++) {
    let at = start + index * 3;
    let size = bytes[at] | bytes[at + 1] << 8 | bytes[at + 2] << 16;
    size = Math.min(size, end - offset);
    partitions.push(new BoolDecoder(bytes, offset, offset + size, available));
    offset += size;
  }
  if (offset >= end)
    return failure(truncated("VP8 token partitions are cut short"));
  partitions.push(new BoolDecoder(bytes, offset, end, available));
  return success(partitions);
}
function clip(value, max) {
  if (value < 0)
    return 0;
  return value > max ? max : value;
}
function readQuantizers(decoder, segmentation) {
  let base = decoder.literal(7);
  let [y1Dc, y2Dc, y2Ac, uvDc, uvAc] = [0, 0, 0, 0, 0].map(() => decoder.optionalSigned(4));
  let quantizers = [];
  for (let segment = 0;segment < SEGMENTS; segment++) {
    let q = base;
    if (segmentation.enabled) {
      q = segmentation.quantizer[segment] ?? 0;
      if (!segmentation.absolute)
        q += base;
    }
    let y2AcFactor = Math.max(8, (AC_QUANTIZERS[clip(q + y2Ac, 127)] ?? 0) * 101581 >> 16);
    quantizers.push(Int32Array.of(DC_QUANTIZERS[clip(q + y1Dc, 127)] ?? 0, AC_QUANTIZERS[clip(q, 127)] ?? 0, (DC_QUANTIZERS[clip(q + y2Dc, 127)] ?? 0) * 2, y2AcFactor, DC_QUANTIZERS[clip(q + uvDc, 117)] ?? 0, AC_QUANTIZERS[clip(q + uvAc, 127)] ?? 0));
  }
  return quantizers;
}
function readProbabilities(decoder) {
  let probabilities = new Uint8Array(DEFAULT_COEFFICIENT_PROBABILITIES.length);
  for (let index = 0;index < probabilities.length; index++) {
    probabilities[index] = decoder.read(COEFFICIENT_UPDATE_PROBABILITIES[index] ?? 0) ? decoder.literal(8) : DEFAULT_COEFFICIENT_PROBABILITIES[index] ?? 0;
  }
  return probabilities;
}
function headerLength(tag) {
  return FRAME_HEADER_SIZE + tag.partitionSize + 21;
}
function readFrameHeader(bytes, start, size, available) {
  let end = start + size;
  let tag = readFrameTag(bytes.subarray(start, Math.min(end, available)));
  if (isFailure(tag))
    return tag;
  let partitionEnd = start + FRAME_HEADER_SIZE + tag.data.partitionSize;
  if (partitionEnd > Math.min(end, available)) {
    return failure(truncated("VP8 first partition is cut short"));
  }
  let decoder = new BoolDecoder(bytes, start + FRAME_HEADER_SIZE, partitionEnd);
  decoder.literal(2);
  let segmentation = readSegmentation(decoder);
  let filter = readFilter(decoder);
  let partitions = readPartitions(decoder, bytes, partitionEnd, end, available);
  if (isFailure(partitions))
    return partitions;
  let quantizers = readQuantizers(decoder, segmentation);
  decoder.read(128);
  let probabilities = readProbabilities(decoder);
  let skipProbability = decoder.read(128) ? decoder.literal(8) : undefined;
  if (decoder.eof)
    return failure(truncated("VP8 frame header ends early"));
  return success({
    ...tag.data,
    segmentation,
    filter,
    quantizers,
    probabilities,
    skipProbability,
    modes: decoder,
    partitions: partitions.data
  });
}
var SEGMENTS = 4;
var init_header2 = __esm(() => {
  init_dist();
  init_errors();
  init_frame_tag();
  init_tables();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/modes.js
function createRowModes(columns) {
  return {
    segment: new Uint8Array(columns),
    skip: new Uint8Array(columns),
    split: new Uint8Array(columns),
    luma: new Uint8Array(columns),
    subblocks: new Uint8Array(columns * 16),
    chroma: new Uint8Array(columns)
  };
}
function readLumaMode(decoder) {
  if (decoder.read(156))
    return decoder.read(128) ? TM_PRED : HE_PRED;
  return decoder.read(163) ? VE_PRED : DC_PRED;
}
function readChromaMode(decoder) {
  if (!decoder.read(142))
    return DC_PRED;
  if (!decoder.read(114))
    return VE_PRED;
  return decoder.read(183) ? TM_PRED : HE_PRED;
}
function readSubblockMode(decoder, above, left) {
  let base = (above * 10 + left) * 9;
  let node = 0;
  do {
    node = SUBBLOCK_MODE_TREE[node + decoder.read(SUBBLOCK_MODE_PROBABILITIES[base + (node >> 1)])];
  } while (node > 0);
  return -node;
}
function readSubblockModes(decoder, context, x, modes) {
  let above = context.above;
  let leftModes = context.left;
  for (let row = 0;row < 4; row++) {
    let left = leftModes[row];
    for (let column = 0;column < 4; column++) {
      let mode = readSubblockMode(decoder, above[x * 4 + column], left);
      above[x * 4 + column] = mode;
      modes[x * 16 + row * 4 + column] = mode;
      left = mode;
    }
    leftModes[row] = left;
  }
}
function readRowModes(header, context, modes, columns) {
  let decoder = header.modes;
  let { segmentation, skipProbability } = header;
  let probabilities = segmentation.probabilities;
  context.left.fill(DC_PRED);
  for (let x = 0;x < columns; x++) {
    let segment = 0;
    if (segmentation.updateMap) {
      segment = decoder.read(probabilities[0]) ? 2 + decoder.read(probabilities[2]) : decoder.read(probabilities[1]);
    }
    modes.segment[x] = segment;
    modes.skip[x] = skipProbability === undefined ? 0 : decoder.read(skipProbability);
    let split = decoder.read(145) === 0;
    modes.split[x] = split ? 1 : 0;
    if (split) {
      readSubblockModes(decoder, context, x, modes.subblocks);
    } else {
      let luma = readLumaMode(decoder);
      modes.luma[x] = luma;
      context.above.fill(luma, x * 4, x * 4 + 4);
      context.left.fill(luma);
    }
    modes.chroma[x] = readChromaMode(decoder);
  }
}
var DC_PRED = 0, TM_PRED = 1, VE_PRED = 2, HE_PRED = 3;
var init_modes = __esm(() => {
  init_tables();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/predict.js
function fill(work, at, size, value) {
  for (let row = at;row < at + size * STRIDE; row += STRIDE) {
    for (let x = row;x < row + size; x++)
      work[x] = value;
  }
}
function predictDc(work, at, size, hasTop, hasLeft) {
  let shift = size === 16 ? 4 : 3;
  let top = 0;
  let left = 0;
  for (let i = 0;i < size; i++) {
    top += work[at - STRIDE + i];
    left += work[at + i * STRIDE - 1];
  }
  let value = 128;
  if (hasTop && hasLeft)
    value = top + left + size >> shift + 1;
  else if (hasTop)
    value = top + (size >> 1) >> shift;
  else if (hasLeft)
    value = left + (size >> 1) >> shift;
  fill(work, at, size, value);
}
function predictTrueMotion(work, at, size) {
  let corner = work[at - STRIDE - 1];
  let top = at - STRIDE;
  for (let row = at;row < at + size * STRIDE; row += STRIDE) {
    let left = work[row - 1] - corner;
    for (let x = 0;x < size; x++)
      work[row + x] = work[top + x] + left;
  }
}
function predictBlock(work, at, size, mode, x, y) {
  if (mode === DC_PRED) {
    predictDc(work, at, size, y > 0, x > 0);
  } else if (mode === TM_PRED) {
    predictTrueMotion(work, at, size);
  } else if (mode === VE_PRED) {
    let top = at - STRIDE;
    for (let row = at;row < at + size * STRIDE; row += STRIDE) {
      for (let x = 0;x < size; x++)
        work[row + x] = work[top + x];
    }
  } else if (mode === HE_PRED) {
    for (let row = at;row < at + size * STRIDE; row += STRIDE) {
      let left = work[row - 1];
      for (let x = row;x < row + size; x++)
        work[x] = left;
    }
  }
}
function avg3(a, b, c) {
  return a + 2 * b + c + 2 >> 2;
}
function avg2(a, b) {
  return a + b + 1 >> 1;
}
function row4(work, at, a, b, c, d) {
  work[at] = a;
  work[at + 1] = b;
  work[at + 2] = c;
  work[at + 3] = d;
}
function predictFromTop(work, at, mode) {
  let t = at - STRIDE;
  let x = work[t - 1];
  let a = work[t];
  let b = work[t + 1];
  let c = work[t + 2];
  let d = work[t + 3];
  let e = work[t + 4];
  let f = work[t + 5];
  let g = work[t + 6];
  let h = work[t + 7];
  let s = STRIDE;
  if (mode === VE_PRED) {
    let v0 = avg3(x, a, b);
    let v1 = avg3(a, b, c);
    let v2 = avg3(b, c, d);
    let v3 = avg3(c, d, e);
    for (let row = at;row < at + 4 * s; row += s)
      row4(work, row, v0, v1, v2, v3);
  } else if (mode === LD_PRED) {
    let abc = avg3(a, b, c);
    let bcd = avg3(b, c, d);
    let cde = avg3(c, d, e);
    let def = avg3(d, e, f);
    let efg = avg3(e, f, g);
    let fgh = avg3(f, g, h);
    let ghh = avg3(g, h, h);
    row4(work, at, abc, bcd, cde, def);
    row4(work, at + s, bcd, cde, def, efg);
    row4(work, at + 2 * s, cde, def, efg, fgh);
    row4(work, at + 3 * s, def, efg, fgh, ghh);
  } else {
    let ab = avg2(a, b);
    let bc = avg2(b, c);
    let cd = avg2(c, d);
    let de = avg2(d, e);
    row4(work, at, ab, bc, cd, de);
    row4(work, at + s, avg3(a, b, c), avg3(b, c, d), avg3(c, d, e), avg3(d, e, f));
    row4(work, at + 2 * s, bc, cd, de, avg3(e, f, g));
    row4(work, at + 3 * s, avg3(b, c, d), avg3(c, d, e), avg3(d, e, f), avg3(f, g, h));
  }
}
function predictFromLeft(work, at, mode) {
  let s = STRIDE;
  let x = work[at - s - 1];
  let i = work[at - 1];
  let j = work[at + s - 1];
  let k = work[at + 2 * s - 1];
  let l = work[at + 3 * s - 1];
  if (mode === HE_PRED) {
    let v0 = avg3(x, i, j);
    let v1 = avg3(i, j, k);
    let v2 = avg3(j, k, l);
    let v3 = avg3(k, l, l);
    row4(work, at, v0, v0, v0, v0);
    row4(work, at + s, v1, v1, v1, v1);
    row4(work, at + 2 * s, v2, v2, v2, v2);
    row4(work, at + 3 * s, v3, v3, v3, v3);
    return;
  }
  let jk = avg2(j, k);
  let kl = avg2(k, l);
  let jkl = avg3(j, k, l);
  let kll = avg3(k, l, l);
  row4(work, at, avg2(i, j), avg3(i, j, k), jk, jkl);
  row4(work, at + s, jk, jkl, kl, kll);
  row4(work, at + 2 * s, kl, kll, l, l);
  row4(work, at + 3 * s, l, l, l, l);
}
function predictFromCorner(work, at, mode) {
  let s = STRIDE;
  let t = at - s;
  let x = work[t - 1];
  let a = work[t];
  let b = work[t + 1];
  let c = work[t + 2];
  let d = work[t + 3];
  let i = work[at - 1];
  let j = work[at + s - 1];
  let k = work[at + 2 * s - 1];
  let l = work[at + 3 * s - 1];
  if (mode === RD_PRED) {
    let jkl = avg3(j, k, l);
    let ijk = avg3(i, j, k);
    let xij = avg3(x, i, j);
    let axi = avg3(a, x, i);
    let bax = avg3(b, a, x);
    let cba = avg3(c, b, a);
    row4(work, at, axi, bax, cba, avg3(d, c, b));
    row4(work, at + s, xij, axi, bax, cba);
    row4(work, at + 2 * s, ijk, xij, axi, bax);
    row4(work, at + 3 * s, jkl, ijk, xij, axi);
  } else if (mode === VR_PRED) {
    let xa = avg2(x, a);
    let ab = avg2(a, b);
    let bc = avg2(b, c);
    let ixa = avg3(i, x, a);
    let xab = avg3(x, a, b);
    let abc = avg3(a, b, c);
    row4(work, at, xa, ab, bc, avg2(c, d));
    row4(work, at + s, ixa, xab, abc, avg3(b, c, d));
    row4(work, at + 2 * s, avg3(j, i, x), xa, ab, bc);
    row4(work, at + 3 * s, avg3(k, j, i), ixa, xab, abc);
  } else {
    let ix = avg2(i, x);
    let ji = avg2(j, i);
    let kj = avg2(k, j);
    let ixa = avg3(i, x, a);
    let jix = avg3(j, i, x);
    let kji = avg3(k, j, i);
    row4(work, at, ix, ixa, avg3(x, a, b), avg3(a, b, c));
    row4(work, at + s, ji, jix, ix, ixa);
    row4(work, at + 2 * s, kj, kji, ji, jix);
    row4(work, at + 3 * s, avg2(l, k), avg3(l, k, j), kj, kji);
  }
}
function predictSubblock(work, at, mode) {
  if (mode === DC_PRED) {
    let s = STRIDE;
    let t = at - s;
    let sum = 4 + work[t] + work[t + 1] + work[t + 2] + work[t + 3] + work[at - 1] + work[at + s - 1] + work[at + 2 * s - 1] + work[at + 3 * s - 1];
    fill(work, at, 4, sum >> 3);
  } else if (mode === TM_PRED) {
    predictTrueMotion(work, at, 4);
  } else if (mode === VE_PRED || mode === LD_PRED || mode === VL_PRED) {
    predictFromTop(work, at, mode);
  } else if (mode === HE_PRED || mode > HD_PRED) {
    predictFromLeft(work, at, mode);
  } else {
    predictFromCorner(work, at, mode);
  }
}
var STRIDE = 32, Y_OFFSET, U_OFFSET, V_OFFSET, WORK_SIZE, LD_PRED = 4, RD_PRED = 5, VR_PRED = 6, VL_PRED = 7, HD_PRED = 8;
var init_predict = __esm(() => {
  init_modes();
  Y_OFFSET = STRIDE + 8;
  U_OFFSET = Y_OFFSET + 17 * STRIDE;
  V_OFFSET = U_OFFSET + 16;
  WORK_SIZE = 26 * STRIDE;
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/transform.js
function inverseWalshHadamard(input, out, base) {
  let temp = SCRATCH;
  for (let i = 0;i < 4; i++) {
    let a0 = input[i] + input[12 + i];
    let a1 = input[4 + i] + input[8 + i];
    let a2 = input[4 + i] - input[8 + i];
    let a3 = input[i] - input[12 + i];
    temp[i] = a0 + a1;
    temp[8 + i] = a0 - a1;
    temp[4 + i] = a3 + a2;
    temp[12 + i] = a3 - a2;
  }
  for (let i = 0;i < 4; i++) {
    let dc = temp[i * 4] + 3;
    let a0 = dc + temp[i * 4 + 3];
    let a1 = temp[i * 4 + 1] + temp[i * 4 + 2];
    let a2 = temp[i * 4 + 1] - temp[i * 4 + 2];
    let a3 = dc - temp[i * 4 + 3];
    out[base + i * 64] = a0 + a1 >> 3;
    out[base + i * 64 + 16] = a3 + a2 >> 3;
    out[base + i * 64 + 32] = a0 - a1 >> 3;
    out[base + i * 64 + 48] = a3 - a2 >> 3;
  }
}
function inverseDct(input, offset, out, at, stride) {
  let temp = SCRATCH;
  for (let i = 0;i < 4; i++) {
    let i0 = input[offset + i];
    let i4 = input[offset + 4 + i];
    let i8 = input[offset + 8 + i];
    let i12 = input[offset + 12 + i];
    let a = i0 + i8;
    let b = i0 - i8;
    let c = (i4 * 35468 >> 16) - ((i12 * 20091 >> 16) + i12);
    let d = (i4 * 20091 >> 16) + i4 + (i12 * 35468 >> 16);
    temp[i * 4] = a + d;
    temp[i * 4 + 1] = b + c;
    temp[i * 4 + 2] = b - c;
    temp[i * 4 + 3] = a - d;
  }
  for (let i = 0;i < 4; i++) {
    let dc = temp[i] + 4;
    let t4 = temp[4 + i];
    let t8 = temp[8 + i];
    let t12 = temp[12 + i];
    let a = dc + t8;
    let b = dc - t8;
    let c = (t4 * 35468 >> 16) - ((t12 * 20091 >> 16) + t12);
    let d = (t4 * 20091 >> 16) + t4 + (t12 * 35468 >> 16);
    let row = at + i * stride;
    out[row] = out[row] + (a + d >> 3);
    out[row + 1] = out[row + 1] + (b + c >> 3);
    out[row + 2] = out[row + 2] + (b - c >> 3);
    out[row + 3] = out[row + 3] + (a - d >> 3);
  }
  input.fill(0, offset, offset + 16);
}
function inverseDc(input, offset, out, at, stride) {
  let dc = input[offset] + 4 >> 3;
  for (let row = at;row < at + 4 * stride; row += stride) {
    out[row] = out[row] + dc;
    out[row + 1] = out[row + 1] + dc;
    out[row + 2] = out[row + 2] + dc;
    out[row + 3] = out[row + 3] + dc;
  }
  input[offset] = 0;
}
var SCRATCH;
var init_transform = __esm(() => {
  SCRATCH = new Int32Array(16);
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/residuals.js
function loadFinal(decoder, position, value, bits) {
  decoder.position = position;
  decoder.value = value;
  decoder.bits = bits;
  decoder.load();
}
function readLargeValue(decoder, probabilities, p) {
  if (!decoder.read(probabilities[p + 3])) {
    if (!decoder.read(probabilities[p + 4]))
      return 2;
    return 3 + decoder.read(probabilities[p + 5]);
  }
  if (!decoder.read(probabilities[p + 6])) {
    if (!decoder.read(probabilities[p + 7]))
      return 5 + decoder.read(159);
    return 7 + 2 * decoder.read(165) + decoder.read(145);
  }
  let high = decoder.read(probabilities[p + 8]);
  let low = decoder.read(probabilities[p + 9 + high]);
  let category = 2 * high + low;
  let extra = 0;
  for (let probability of CATEGORY_PROBABILITIES[category]) {
    if (probability === 0)
      break;
    extra = extra * 2 + decoder.read(probability);
  }
  return extra + 3 + (8 << category);
}
function readCoefficients(decoder, probabilities, type, context, dc, ac, first, out, offset) {
  let bytes = decoder.bytes;
  let end = decoder.end;
  let position = decoder.position;
  let value = decoder.value;
  let range = decoder.range;
  let bits = decoder.bits;
  let bands = type * 17;
  let p = BAND_OFFSETS[bands + first] + context * 11;
  let n = first;
  let split = 0;
  let shift = 0;
  while (n < 16) {
    if (bits < 0) {
      if (position + 3 <= end) {
        value = value << 24 | bytes[position] << 16 | bytes[position + 1] << 8 | bytes[position + 2];
        position += 3;
        bits += 24;
      } else {
        loadFinal(decoder, position, value, bits);
        position = decoder.position;
        value = decoder.value;
        bits = decoder.bits;
      }
    }
    split = range * probabilities[p] >>> 8;
    if (value >>> bits > split) {
      range -= split;
      value -= split + 1 << bits;
    } else {
      range = split + 1;
      shift = Math.clz32(range) - 24;
      range = (range << shift) - 1;
      bits -= shift;
      break;
    }
    shift = Math.clz32(range) - 24;
    range = (range << shift) - 1;
    bits -= shift;
    let zero = true;
    while (zero) {
      if (bits < 0) {
        if (position + 3 <= end) {
          value = value << 24 | bytes[position] << 16 | bytes[position + 1] << 8 | bytes[position + 2];
          position += 3;
          bits += 24;
        } else {
          loadFinal(decoder, position, value, bits);
          position = decoder.position;
          value = decoder.value;
          bits = decoder.bits;
        }
      }
      split = range * probabilities[p + 1] >>> 8;
      if (value >>> bits > split) {
        range -= split;
        value -= split + 1 << bits;
        zero = false;
      } else {
        range = split + 1;
      }
      shift = Math.clz32(range) - 24;
      range = (range << shift) - 1;
      bits -= shift;
      if (zero) {
        n += 1;
        if (n === 16) {
          decoder.position = position;
          decoder.value = value;
          decoder.range = range;
          decoder.bits = bits;
          return 16;
        }
        p = BAND_OFFSETS[bands + n];
      }
    }
    let next = BAND_OFFSETS[bands + n + 1];
    if (bits < 0) {
      if (position + 3 <= end) {
        value = value << 24 | bytes[position] << 16 | bytes[position + 1] << 8 | bytes[position + 2];
        position += 3;
        bits += 24;
      } else {
        loadFinal(decoder, position, value, bits);
        position = decoder.position;
        value = decoder.value;
        bits = decoder.bits;
      }
    }
    split = range * probabilities[p + 2] >>> 8;
    let magnitude = 1;
    if (value >>> bits > split) {
      range -= split;
      value -= split + 1 << bits;
      shift = Math.clz32(range) - 24;
      range = (range << shift) - 1;
      bits -= shift;
      decoder.position = position;
      decoder.value = value;
      decoder.range = range;
      decoder.bits = bits;
      magnitude = readLargeValue(decoder, probabilities, p);
      position = decoder.position;
      value = decoder.value;
      range = decoder.range;
      bits = decoder.bits;
      p = next + 22;
    } else {
      range = split + 1;
      shift = Math.clz32(range) - 24;
      range = (range << shift) - 1;
      bits -= shift;
      p = next + 11;
    }
    if (bits < 0) {
      if (position + 3 <= end) {
        value = value << 24 | bytes[position] << 16 | bytes[position + 1] << 8 | bytes[position + 2];
        position += 3;
        bits += 24;
      } else {
        loadFinal(decoder, position, value, bits);
        position = decoder.position;
        value = decoder.value;
        bits = decoder.bits;
      }
    }
    split = range >>> 1;
    if (value >>> bits > split) {
      range -= split;
      value -= split + 1 << bits;
      magnitude = -magnitude;
    } else {
      range = split + 1;
    }
    shift = Math.clz32(range) - 24;
    range = (range << shift) - 1;
    bits -= shift;
    out[offset + ZIGZAG[n]] = magnitude * (n > 0 ? ac : dc);
    n += 1;
  }
  decoder.position = position;
  decoder.value = value;
  decoder.range = range;
  decoder.bits = bits;
  return n;
}
function clearContext(context, x, split) {
  let above = context.above;
  let left = context.left;
  for (let index = 0;index < 8; index++) {
    above[x * 8 + index] = 0;
    left[index] = 0;
  }
  if (!split) {
    context.aboveY2[x] = 0;
    context.leftY2 = 0;
  }
}
function readY2(decoder, probabilities, context, x, quantizer, coefficients, base) {
  let y2 = Y2;
  y2.fill(0);
  let ctx = context.aboveY2[x] + context.leftY2;
  let count = readCoefficients(decoder, probabilities, TYPE_Y2, ctx, quantizer[2], quantizer[3], 0, y2, 0);
  let flag = count > 0 ? 1 : 0;
  context.aboveY2[x] = flag;
  context.leftY2 = flag;
  if (count > 1) {
    inverseWalshHadamard(y2, coefficients, base);
    return;
  }
  let dc = y2[0] + 3 >> 3;
  for (let block = 0;block < 16; block++)
    coefficients[base + block * 16] = dc;
}
function blockKind(count, dc) {
  if (count > 3)
    return 3;
  if (count > 1)
    return 2;
  return dc !== 0 ? 1 : 0;
}
function readResiduals(decoder, probabilities, context, x, split, quantizer, coefficients, base, kinds) {
  let first = 0;
  let type = TYPE_Y_WITH_DC;
  if (!split) {
    readY2(decoder, probabilities, context, x, quantizer, coefficients, base);
    first = 1;
    type = TYPE_Y_AFTER_Y2;
  }
  let luma = 0;
  let above = context.above;
  let left = context.left;
  let dc = quantizer[0];
  let ac = quantizer[1];
  for (let block = 0;block < 16; block++) {
    let row = block >> 2;
    let column = x * 8 + (block & 3);
    let offset = base + block * 16;
    let ctx = left[row] + above[column];
    let count = readCoefficients(decoder, probabilities, type, ctx, dc, ac, first, coefficients, offset);
    let flag = count > first ? 1 : 0;
    left[row] = flag;
    above[column] = flag;
    luma |= blockKind(count, coefficients[offset]) << block * 2;
  }
  let chroma = 0;
  dc = quantizer[4];
  ac = quantizer[5];
  for (let block = 0;block < 8; block++) {
    let plane = block >> 2;
    let row = 4 + plane * 2 + (block >> 1 & 1);
    let column = x * 8 + 4 + plane * 2 + (block & 1);
    let offset = base + (16 + block) * 16;
    let ctx = left[row] + above[column];
    let count = readCoefficients(decoder, probabilities, TYPE_CHROMA, ctx, dc, ac, 0, coefficients, offset);
    let flag = count > 0 ? 1 : 0;
    left[row] = flag;
    above[column] = flag;
    chroma |= blockKind(count, coefficients[offset]) << block * 2;
  }
  kinds.luma = luma;
  kinds.chroma = chroma;
  return (luma | chroma) !== 0;
}
var BAND_SIZE = 33, TYPE_SIZE, TYPE_Y_AFTER_Y2 = 0, TYPE_Y2 = 1, TYPE_CHROMA = 2, TYPE_Y_WITH_DC = 3, BAND_OFFSETS, Y2;
var init_residuals = __esm(() => {
  init_tables();
  init_transform();
  TYPE_SIZE = 8 * BAND_SIZE;
  BAND_OFFSETS = Int32Array.from({ length: 4 * 17 }, (_, index) => {
    let type = Math.floor(index / 17);
    return type * TYPE_SIZE + BANDS[index % 17] * BAND_SIZE;
  });
  Y2 = new Int16Array(16);
});

// src/core/vendor/sdxc/@sdxc/webp/dist/vp8/decode.js
function filterStrength(header, segment, split) {
  let { filter, segmentation } = header;
  let level = filter.level;
  if (segmentation.enabled) {
    level = segmentation.filterLevel[segment] ?? 0;
    if (!segmentation.absolute)
      level += filter.level;
  }
  if (filter.useDeltas)
    level += filter.referenceDelta + (split ? filter.modeDelta : 0);
  level = Math.min(63, Math.max(0, level));
  if (level === 0)
    return UNFILTERED;
  let interior = level;
  if (filter.sharpness > 0) {
    interior >>= filter.sharpness > 4 ? 2 : 1;
    interior = Math.min(interior, 9 - filter.sharpness);
  }
  interior = Math.max(interior, 1);
  let hevThreshold = 0;
  if (level >= 40)
    hevThreshold = 2;
  else if (level >= 15)
    hevThreshold = 1;
  return { limit: 2 * level + interior, interior, hevThreshold };
}
function filterPlane(plane, at, step, size, strength, x, y, inner) {
  let limit = strength.limit;
  if (x > 0)
    normalEdge(plane, at, 1, step, size, strength, limit + 4, true);
  if (inner) {
    for (let i = 4;i < size; i += 4)
      normalEdge(plane, at + i, 1, step, size, strength, limit, false);
  }
  if (y > 0)
    normalEdge(plane, at, step, 1, size, strength, limit + 4, true);
  if (inner) {
    for (let i = 4;i < size; i += 4) {
      normalEdge(plane, at + i * step, step, 1, size, strength, limit, false);
    }
  }
}

class LossyDecoder {
  header;
  columns;
  rows;
  planes;
  out;
  row = 0;
  ready = 0;
  #pixels;
  #work = new Uint8ClampedArray(WORK_SIZE);
  #coefficients;
  #modes;
  #modeContext;
  #nonZero;
  #kinds = { luma: 0, chroma: 0 };
  #blockKinds;
  #inner;
  #top;
  #strengths;
  #modesRow = -1;
  #saved = { position: 0, value: 0, range: 0, bits: 0 };
  #savedAbove;
  #savedAboveY2;
  constructor(header, out) {
    this.header = header;
    let columns = header.width + 15 >> 4;
    let rows = header.height + 15 >> 4;
    let stride = columns * 16;
    this.columns = columns;
    this.rows = rows;
    this.planes = {
      width: header.width,
      height: header.height,
      y: new Uint8ClampedArray(stride * rows * 16),
      u: new Uint8ClampedArray(stride / 2 * rows * 8),
      v: new Uint8ClampedArray(stride / 2 * rows * 8),
      stride
    };
    this.out = out ?? new Uint8ClampedArray(header.width * header.height * 4);
    this.#pixels = new Uint32Array(this.out.buffer, this.out.byteOffset, header.width * header.height);
    this.#coefficients = new Int16Array(columns * MACROBLOCK_COEFFICIENTS);
    this.#modes = createRowModes(columns);
    this.#modeContext = { above: new Uint8Array(columns * 4), left: new Uint8Array(4) };
    this.#nonZero = {
      above: new Uint8Array(columns * 8),
      aboveY2: new Uint8Array(columns),
      left: new Uint8Array(8),
      leftY2: 0
    };
    this.#blockKinds = new Int32Array(columns * 2);
    this.#inner = new Uint8Array(columns);
    this.#top = new Uint8ClampedArray(columns * 32);
    this.#savedAbove = new Uint8Array(columns * 8);
    this.#savedAboveY2 = new Uint8Array(columns);
    if (header.filter.level > 0) {
      this.#strengths = [];
      for (let segment = 0;segment < 4; segment++) {
        this.#strengths.push(filterStrength(header, segment, false), filterStrength(header, segment, true));
      }
    }
  }
  get starved() {
    let partitions = this.header.partitions;
    return partitions[this.row % partitions.length]?.starved ?? false;
  }
  extend(bytes, available) {
    this.header.modes.extend(bytes, available);
    for (let partition of this.header.partitions)
      partition.extend(bytes, available);
  }
  rewind() {
    let partitions = this.header.partitions;
    let partition = partitions[this.row % partitions.length];
    if (!partition)
      return;
    let saved = this.#saved;
    partition.position = saved.position;
    partition.value = saved.value;
    partition.range = saved.range;
    partition.bits = saved.bits;
    partition.eof = false;
    this.#nonZero.above.set(this.#savedAbove);
    this.#nonZero.aboveY2.set(this.#savedAboveY2);
    this.#coefficients.fill(0);
  }
  decodeRow() {
    let y = this.row;
    let header = this.header;
    let partition = header.partitions[y % header.partitions.length];
    if (!partition)
      return truncated("VP8 token partition is missing");
    if (this.#modesRow !== y) {
      readRowModes(header, this.#modeContext, this.#modes, this.columns);
      if (header.modes.eof)
        return truncated(`VP8 modes end in macroblock row ${y}`);
      this.#modesRow = y;
    }
    let saved = this.#saved;
    saved.position = partition.position;
    saved.value = partition.value;
    saved.range = partition.range;
    saved.bits = partition.bits;
    this.#savedAbove.set(this.#nonZero.above);
    this.#savedAboveY2.set(this.#nonZero.aboveY2);
    let nonZero = this.#nonZero;
    nonZero.left.fill(0);
    nonZero.leftY2 = 0;
    let modes = this.#modes;
    for (let x = 0;x < this.columns; x++) {
      let split = modes.split[x] === 1;
      let coded = false;
      if (modes.skip[x]) {
        clearContext(nonZero, x, split);
        this.#kinds.luma = 0;
        this.#kinds.chroma = 0;
      } else {
        coded = readResiduals(partition, header.probabilities, nonZero, x, split, header.quantizers[modes.segment[x]], this.#coefficients, x * MACROBLOCK_COEFFICIENTS, this.#kinds);
      }
      this.#blockKinds[x * 2] = this.#kinds.luma;
      this.#blockKinds[x * 2 + 1] = this.#kinds.chroma;
      this.#inner[x] = split || coded ? 1 : 0;
    }
    if (partition.eof)
      return truncated(`VP8 data ends in macroblock row ${y}`);
    this.#startRow(y);
    for (let x = 0;x < this.columns; x++) {
      this.#loadBorders(x, y);
      this.#reconstruct(x, y);
      this.#store(x, y);
    }
    if (this.#strengths)
      this.#filterRow(y);
    this.row = y + 1;
    this.#convert();
    return;
  }
  #startRow(y) {
    let work = this.#work;
    for (let row = 0;row < 16; row++)
      work[Y_OFFSET + row * STRIDE - 1] = 129;
    for (let row = 0;row < 8; row++) {
      work[U_OFFSET + row * STRIDE - 1] = 129;
      work[V_OFFSET + row * STRIDE - 1] = 129;
    }
    if (y > 0) {
      work[Y_OFFSET - STRIDE - 1] = 129;
      work[U_OFFSET - STRIDE - 1] = 129;
      work[V_OFFSET - STRIDE - 1] = 129;
    } else {
      work.fill(127, Y_OFFSET - STRIDE - 1, Y_OFFSET - STRIDE + 20);
      work.fill(127, U_OFFSET - STRIDE - 1, U_OFFSET - STRIDE + 8);
      work.fill(127, V_OFFSET - STRIDE - 1, V_OFFSET - STRIDE + 8);
    }
  }
  #loadBorders(x, y) {
    let work = this.#work;
    if (x > 0) {
      for (let row = Y_OFFSET - STRIDE - 4;row < Y_OFFSET + 16 * STRIDE; row += STRIDE) {
        work[row] = work[row + 16];
        work[row + 1] = work[row + 17];
        work[row + 2] = work[row + 18];
        work[row + 3] = work[row + 19];
      }
      for (let row = U_OFFSET - STRIDE - 4;row < U_OFFSET + 8 * STRIDE; row += STRIDE) {
        work[row] = work[row + 8];
        work[row + 1] = work[row + 9];
        work[row + 2] = work[row + 10];
        work[row + 3] = work[row + 11];
        work[row + 16] = work[row + 24];
        work[row + 17] = work[row + 25];
        work[row + 18] = work[row + 26];
        work[row + 19] = work[row + 27];
      }
    }
    if (y > 0) {
      let top = this.#top;
      let at = x * 32;
      for (let index = 0;index < 16; index++)
        work[Y_OFFSET - STRIDE + index] = top[at + index];
      for (let index = 0;index < 8; index++) {
        work[U_OFFSET - STRIDE + index] = top[at + 16 + index];
        work[V_OFFSET - STRIDE + index] = top[at + 24 + index];
      }
    }
  }
  #loadAboveRight(x, y) {
    let work = this.#work;
    let top = this.#top;
    let at = Y_OFFSET - STRIDE + 16;
    if (y > 0) {
      if (x >= this.columns - 1)
        work.fill(top[x * 32 + 15], at, at + 4);
      else
        for (let index = 0;index < 4; index++)
          work[at + index] = top[(x + 1) * 32 + index];
    }
    for (let row = at + 4 * STRIDE;row < at + 16 * STRIDE; row += 4 * STRIDE) {
      work[row] = work[at];
      work[row + 1] = work[at + 1];
      work[row + 2] = work[at + 2];
      work[row + 3] = work[at + 3];
    }
  }
  #reconstruct(x, y) {
    let work = this.#work;
    let modes = this.#modes;
    let coefficients = this.#coefficients;
    let base = x * MACROBLOCK_COEFFICIENTS;
    let luma = this.#blockKinds[x * 2];
    let split = modes.split[x] === 1;
    if (split)
      this.#loadAboveRight(x, y);
    else
      predictBlock(work, Y_OFFSET, 16, modes.luma[x], x, y);
    for (let block = 0;block < 16; block++) {
      let at = Y_OFFSET + (block >> 2) * 4 * STRIDE + (block & 3) * 4;
      if (split)
        predictSubblock(work, at, modes.subblocks[x * 16 + block]);
      let kind = luma >>> block * 2 & 3;
      if (kind > 1)
        inverseDct(coefficients, base + block * 16, work, at, STRIDE);
      else if (kind === 1)
        inverseDc(coefficients, base + block * 16, work, at, STRIDE);
    }
    let chroma = this.#blockKinds[x * 2 + 1];
    let mode = modes.chroma[x];
    predictBlock(work, U_OFFSET, 8, mode, x, y);
    predictBlock(work, V_OFFSET, 8, mode, x, y);
    for (let block = 0;block < 8; block++) {
      let kind = chroma >>> block * 2 & 3;
      if (kind === 0)
        continue;
      let origin = block < 4 ? U_OFFSET : V_OFFSET;
      let at = origin + (block >> 1 & 1) * 4 * STRIDE + (block & 1) * 4;
      let offset = base + (16 + block) * 16;
      if (kind > 1)
        inverseDct(coefficients, offset, work, at, STRIDE);
      else
        inverseDc(coefficients, offset, work, at, STRIDE);
    }
  }
  #store(x, y) {
    let work = this.#work;
    let { planes } = this;
    let top = this.#top;
    let stride = planes.stride;
    let chromaStride = stride >> 1;
    let plane = planes.y;
    let target = y * 16 * stride + x * 16;
    for (let row = 0;row < 16; row++) {
      let from = Y_OFFSET + row * STRIDE;
      for (let index = 0;index < 16; index++)
        plane[target + index] = work[from + index];
      target += stride;
    }
    let u = planes.u;
    let v = planes.v;
    target = y * 8 * chromaStride + x * 8;
    for (let row = 0;row < 8; row++) {
      let fromU = U_OFFSET + row * STRIDE;
      let fromV = V_OFFSET + row * STRIDE;
      for (let index = 0;index < 8; index++) {
        u[target + index] = work[fromU + index];
        v[target + index] = work[fromV + index];
      }
      target += chromaStride;
    }
    let at = x * 32;
    for (let index = 0;index < 16; index++)
      top[at + index] = work[Y_OFFSET + 15 * STRIDE + index];
    for (let index = 0;index < 8; index++) {
      top[at + 16 + index] = work[U_OFFSET + 7 * STRIDE + index];
      top[at + 24 + index] = work[V_OFFSET + 7 * STRIDE + index];
    }
  }
  #filterRow(y) {
    let strengths = this.#strengths;
    let modes = this.#modes;
    let { planes } = this;
    let stride = planes.stride;
    let chromaStride = stride >> 1;
    let simple = this.header.filter.simple;
    for (let x = 0;x < this.columns; x++) {
      let strength = strengths[modes.segment[x] * 2 + modes.split[x]];
      let limit = strength.limit;
      if (limit === 0)
        continue;
      let inner = this.#inner[x] === 1;
      let origin = y * 16 * stride + x * 16;
      if (simple) {
        let plane = planes.y;
        if (x > 0)
          simpleEdge(plane, origin, 1, stride, 16, limit + 4);
        if (inner)
          for (let i = 4;i < 16; i += 4)
            simpleEdge(plane, origin + i, 1, stride, 16, limit);
        if (y > 0)
          simpleEdge(plane, origin, stride, 1, 16, limit + 4);
        if (inner)
          for (let i = 4;i < 16; i += 4)
            simpleEdge(plane, origin + i * stride, stride, 1, 16, limit);
        continue;
      }
      let chroma = y * 8 * chromaStride + x * 8;
      filterPlane(planes.y, origin, stride, 16, strength, x, y, inner);
      filterPlane(planes.u, chroma, chromaStride, 8, strength, x, y, inner);
      filterPlane(planes.v, chroma, chromaStride, 8, strength, x, y, inner);
    }
  }
  #convert() {
    let height = this.header.height;
    let to = height;
    if (this.row < this.rows)
      to = Math.min(height, this.row * 16 - 7);
    if (to < height && this.ready > 0 && (to & 1) === 0)
      to -= 1;
    if (to <= this.ready)
      return;
    convertRows(this.planes, this.#pixels, this.ready, to);
    this.ready = to;
  }
}
function checkFrameSize(tag) {
  let { width, height } = tag;
  if (width * height > MAX_PIXELS2)
    return unsupported(`${width}×${height} exceeds ${MAX_PIXELS2} pixels`);
  let macroblocks = (width + 15 >> 4) * (height + 15 >> 4);
  if (macroblocks > 8 * (tag.partitionSize + 2)) {
    return truncated(`VP8 first partition is too short for ${macroblocks} macroblocks`);
  }
  return;
}
async function decodeLossy(data, slicer) {
  let tag = readFrameTag(data);
  if (isFailure(tag))
    return tag;
  let problem = checkFrameSize(tag.data);
  if (problem)
    return failure(problem);
  let header = readFrameHeader(data, 0, data.length, data.length);
  if (isFailure(header))
    return header;
  let lossy = new LossyDecoder(header.data);
  while (lossy.row < lossy.rows) {
    let error = lossy.decodeRow();
    if (error)
      return failure(error);
    if (slicer.due(header.data.width * 16)) {
      let resumed = await slicer.yield();
      if (isFailure(resumed))
        return resumed;
    }
  }
  return success({ width: lossy.header.width, height: lossy.header.height, data: lossy.out });
}
var MACROBLOCK_COEFFICIENTS = 384, UNFILTERED;
var init_decode3 = __esm(() => {
  init_dist();
  init_errors();
  init_yuv();
  init_filter();
  init_frame_tag();
  init_header2();
  init_modes();
  init_predict();
  init_residuals();
  init_transform();
  UNFILTERED = { limit: 0, interior: 0, hevThreshold: 0 };
});

// src/core/vendor/sdxc/@sdxc/webp/dist/frame.js
function mergeAlpha(data, plane, from, to) {
  for (let index = from;index < to; index++)
    data[index * 4 + 3] = plane[index];
}
function pixelWords(data) {
  return new Uint32Array(data.buffer, data.byteOffset, data.length >>> 2);
}
async function decodeFrame(frame, slicer) {
  if (frame.tag === "VP8L") {
    let lossless = await decodeLossless(frame.data, slicer);
    if (isFailure(lossless))
      return lossless;
    let { header, pixels } = lossless.data;
    let data = new Uint8ClampedArray(header.width * header.height * 4);
    argbToRgba(pixels, pixelWords(data));
    return success({ width: header.width, height: header.height, data });
  }
  let lossy = await decodeLossy(frame.data, slicer);
  if (isFailure(lossy))
    return lossy;
  let { width, height, data } = lossy.data;
  if (frame.alpha) {
    let alpha = await decodeAlpha(frame.alpha, width, height, slicer);
    if (isFailure(alpha))
      return alpha;
    mergeAlpha(data, alpha.data, 0, width * height);
  }
  return success({ width, height, data });
}
var init_frame = __esm(() => {
  init_dist();
  init_alpha();
  init_decode3();
  init_decode2();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/riff.js
function uint24(bytes, offset) {
  return (bytes[offset] ?? 0) | (bytes[offset + 1] ?? 0) << 8 | (bytes[offset + 2] ?? 0) << 16;
}
function uint32(bytes, offset) {
  return uint24(bytes, offset) + (bytes[offset + 3] ?? 0) * 16777216 >>> 0;
}
function fourCC(bytes, offset) {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}
function isWebP(bytes) {
  return bytes.length >= 12 && fourCC(bytes, 0) === "RIFF" && fourCC(bytes, 8) === "WEBP";
}
function readChunk2(bytes, offset, end) {
  if (offset + 8 > end)
    return failure(truncated(`chunk header at byte ${offset} is cut short`));
  let tag = fourCC(bytes, offset);
  let size = uint32(bytes, offset + 4);
  if (offset + 8 + size > end)
    return failure(truncated(`${tag} chunk declares ${size} bytes past the file's end`));
  let data = bytes.subarray(offset + 8, offset + 8 + size);
  return success({ tag, data, next: offset + 8 + size + (size & 1) });
}
function riffEnd(bytes) {
  if (!isWebP(bytes))
    return failure(notWebP());
  let size = uint32(bytes, 4);
  if (size < 12)
    return failure(corrupt(`RIFF size ${size} is too small for a WebP file`));
  if (size + 8 > bytes.length) {
    return failure(truncated(`RIFF declares ${size + 8} bytes but the file has ${bytes.length}`));
  }
  return success(size + 8);
}
function readContainer(bytes) {
  let end = riffEnd(bytes);
  if (isFailure(end))
    return end;
  let first = readChunk2(bytes, 12, end.data);
  if (isFailure(first))
    return first;
  let { tag, data } = first.data;
  if (tag === "VP8 " || tag === "VP8L") {
    return success({
      canvas: undefined,
      animated: false,
      frame: { tag, data, alpha: undefined },
      placement: undefined
    });
  }
  if (tag !== "VP8X")
    return failure(corrupt(`first chunk is "${tag}", not VP8, VP8L or VP8X`));
  return readExtended(bytes, data, first.data.next, end.data);
}
function readCanvas(data) {
  if (data.length < 10)
    return failure(corrupt("VP8X chunk is shorter than 10 bytes"));
  let flags = data[0] ?? 0;
  let width = uint24(data, 4) + 1;
  let height = uint24(data, 7) + 1;
  if (width * height > MAX_PIXELS2)
    return failure(unsupported(`${width}×${height} canvas exceeds ${MAX_PIXELS2} pixels`));
  return success({
    width,
    height,
    alpha: (flags & ALPHA_FLAG) !== 0,
    animated: (flags & ANIMATION_FLAG) !== 0
  });
}
function readExtended(bytes, header, start, end) {
  let canvas = readCanvas(header);
  if (isFailure(canvas))
    return canvas;
  let { animated, ...size } = canvas.data;
  if (animated) {
    let frame = findChunk(bytes, start, end, "ANMF");
    if (isFailure(frame))
      return frame;
    return readAnimationFrame(frame.data, size);
  }
  let frame = readFrameChunks(bytes, start, end);
  if (isFailure(frame))
    return frame;
  return success({ canvas: size, animated: false, frame: frame.data, placement: undefined });
}
function findChunk(bytes, start, end, tag) {
  let offset = start;
  while (offset < end) {
    let chunk = readChunk2(bytes, offset, end);
    if (isFailure(chunk))
      return chunk;
    if (chunk.data.tag === tag)
      return success(chunk.data.data);
    offset = chunk.data.next;
  }
  return failure(corrupt(`animated WebP has no ${tag} chunk`));
}
function readFrameChunks(bytes, start, end) {
  let offset = start;
  let alpha;
  while (offset < end) {
    let chunk = readChunk2(bytes, offset, end);
    if (isFailure(chunk))
      return chunk;
    let { tag, data, next } = chunk.data;
    if (tag === "VP8 " || tag === "VP8L")
      return success({ tag, data, alpha });
    if (tag === "ALPH" && !alpha)
      alpha = data;
    offset = next;
  }
  return failure(corrupt("WebP has no VP8 or VP8L image chunk"));
}
function readAnimationFrame(data, canvas) {
  if (data.length < 16)
    return failure(corrupt("ANMF chunk is shorter than 16 bytes"));
  let placement = {
    x: uint24(data, 0) * 2,
    y: uint24(data, 3) * 2,
    width: uint24(data, 6) + 1,
    height: uint24(data, 9) + 1
  };
  if (placement.x + placement.width > canvas.width || placement.y + placement.height > canvas.height) {
    return failure(corrupt("ANMF frame extends past the canvas"));
  }
  let frame = readFrameChunks(data, 16, data.length);
  if (isFailure(frame))
    return frame;
  return success({ canvas, animated: true, frame: frame.data, placement });
}
var ANIMATION_FLAG = 2, ALPHA_FLAG = 16;
var init_riff = __esm(() => {
  init_dist();
  init_errors();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/metadata.js
function addMetadata(info, bytes, start, end) {
  let metadata = { ...info.metadata };
  let offset = start;
  while (offset + 8 <= end) {
    let tag = fourCC(bytes, offset);
    let size = uint32(bytes, offset + 4);
    let next = offset + 8 + size;
    if (next > end)
      break;
    let data = bytes.subarray(offset + 8, next);
    if (tag === "ICCP" && !metadata.icc)
      metadata.icc = data.slice();
    if (tag === "EXIF" && !metadata.exif) {
      let tiff = exifTiff(data);
      if (tiff)
        metadata.exif = tiff.slice();
    }
    if (tag === "XMP " && !metadata.xmp)
      metadata.xmp = data.slice();
    offset = next + (size & 1);
  }
  if (Object.keys(metadata).length > 0)
    info.metadata = metadata;
  let orientation = metadata.exif && readExifOrientation(metadata.exif);
  if (orientation)
    info.orientation = orientation;
}
var ICC_FLAG = 32, EXIF_FLAG = 8, XMP_FLAG = 4;
var init_metadata = __esm(() => {
  init_dist2();
  init_riff();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/source.js
class Source {
  bytes = EMPTY;
  length = 0;
  done = false;
  limit = Number.POSITIVE_INFINITY;
  #reader;
  #owned = false;
  constructor(reader) {
    this.#reader = reader;
  }
  async more() {
    if (this.done || this.length >= this.limit)
      return success(false);
    let next = await this.#reader.read().then(undefined, (error) => {
      if (error instanceof ImageError)
        return error;
      return truncated("WebP input stream failed before its end");
    });
    if (next instanceof ImageError)
      return failure(next);
    if (next.done) {
      this.done = true;
      return success(false);
    }
    this.#append(next.value);
    return success(true);
  }
  async ensure(size) {
    while (this.length < size) {
      let more = await this.more();
      if (isFailure(more))
        return more;
      if (!more.data)
        return success(this.length >= size);
    }
    return success(true);
  }
  async all() {
    let read = await this.ensure(this.limit);
    if (isFailure(read))
      return read;
    return success(this.bytes.subarray(0, Math.min(this.length, this.limit)));
  }
  #append(chunk) {
    if (chunk.length === 0)
      return;
    let needed = this.length + chunk.length;
    if (this.length === 0) {
      this.bytes = chunk;
      this.length = chunk.length;
      return;
    }
    if (!this.#owned || needed > this.bytes.length) {
      let capacity = Math.max(needed, this.bytes.length * 2, MIN_CAPACITY);
      if (Number.isFinite(this.limit))
        capacity = Math.max(needed, Math.min(capacity, this.limit));
      let grown = new Uint8Array(capacity);
      grown.set(this.bytes.subarray(0, this.length));
      this.bytes = grown;
      this.#owned = true;
    }
    this.bytes.set(chunk, this.length);
    this.length = needed;
  }
}
var EMPTY, MIN_CAPACITY = 4096;
var init_source = __esm(() => {
  init_dist2();
  init_dist();
  init_errors();
  EMPTY = new Uint8Array(0);
});

// src/core/vendor/sdxc/@sdxc/webp/dist/decode-job.js
async function decodeWebP(job) {
  let slicer = createSlicer(FORMAT, {
    signal: job.signal,
    budget: job.budget,
    pixelsPerMs: DECODE_PIXELS_PER_MS
  });
  let run = { job, slicer, source: new Source(job.input.getReader()) };
  let riff = await readRiff(run.source);
  if (isFailure(riff))
    return riff;
  let first = await readChunk3(run.source, 12);
  if (isFailure(first))
    return first;
  let decoded = await decodeChunks(run, first.data);
  if (isFailure(decoded))
    return decoded;
  let rest = await readRest(run.source);
  if (isFailure(rest))
    return rest;
  let { trailing, source } = run;
  if (trailing)
    addMetadata(trailing.info, source.bytes, trailing.start, source.limit);
  return rest;
}
async function decodeChunks(run, first) {
  let { tag } = first;
  if (tag === "VP8 ")
    return await decodeLossyChunk(run, first, undefined, undefined);
  if (tag === "VP8L")
    return await decodeLosslessChunk(run, first, undefined);
  if (tag === "VP8X")
    return await decodeExtended(run, first);
  return failure(corrupt(`first chunk is "${tag}", not VP8, VP8L or VP8X`));
}
async function readRest(source) {
  let read = await source.ensure(source.limit);
  if (isFailure(read))
    return read;
  if (read.data)
    return success(undefined);
  return failure(truncated(`RIFF declares ${source.limit} bytes but the file has ${source.length}`));
}
async function readRiff(source) {
  let read = await source.ensure(12);
  if (isFailure(read))
    return read;
  let bytes = source.bytes.subarray(0, source.length);
  if (!isWebP(bytes))
    return failure(notWebP());
  let size = uint32(bytes, 4);
  if (size < 12)
    return failure(corrupt(`RIFF size ${size} is too small for a WebP file`));
  source.limit = size + 8;
  return success(undefined);
}
async function readChunk3(source, offset) {
  let cut = truncated(`chunk header at byte ${offset} is cut short`);
  if (offset + 8 > source.limit)
    return failure(cut);
  let read = await source.ensure(offset + 8);
  if (isFailure(read))
    return read;
  if (!read.data)
    return failure(cut);
  let tag = fourCC(source.bytes, offset);
  let size = uint32(source.bytes, offset + 4);
  if (offset + 8 + size > source.limit) {
    return failure(truncated(`${tag} chunk declares ${size} bytes past the file's end`));
  }
  return success({ tag, start: offset + 8, size, next: offset + 8 + size + (size & 1) });
}
async function readPayload(source, chunk, size = chunk.size) {
  let end = chunk.start + Math.min(size, chunk.size);
  let read = await source.ensure(end);
  if (isFailure(read))
    return read;
  if (!read.data) {
    return failure(truncated(`${chunk.tag} chunk declares ${chunk.size} bytes past the file's end`));
  }
  return success(source.bytes.subarray(chunk.start, end));
}
function createImage(run, width, height, animated) {
  let fits = checkMaxPixels(FORMAT, width, height, run.job.maxPixels);
  if (isFailure(fits))
    return fits;
  return success({ width, height, data: new Uint8ClampedArray(width * height * 4), animated });
}
async function bitstreamImage(run, width, height, alpha, canvas) {
  if (!canvas) {
    let image = createImage(run, width, height, false);
    if (isFailure(image))
      return image;
    let wanted = await run.job.header({ format: FORMAT, width, height, alpha }, image.data);
    if (isFailure(wanted))
      return wanted;
    return image;
  }
  if (canvas.width !== width || canvas.height !== height) {
    return failure(corrupt(`bitstream is ${width}×${height} but its container declares ${canvas.width}×${canvas.height}`));
  }
  return success(canvas);
}
async function decodeLossyChunk(run, chunk, canvas, alpha) {
  let start = await readPayload(run.source, chunk, 10);
  if (isFailure(start))
    return start;
  let tag = readFrameTag(start.data);
  if (isFailure(tag))
    return tag;
  let problem = checkFrameSize(tag.data);
  if (problem)
    return failure(problem);
  let { width, height } = tag.data;
  let image = await bitstreamImage(run, width, height, false, canvas);
  if (isFailure(image))
    return image;
  let plane;
  if (alpha) {
    let decoded = await decodeAlpha(alpha, width, height, run.slicer);
    if (isFailure(decoded))
      return decoded;
    plane = decoded.data;
  }
  let headers = await readPayload(run.source, chunk, headerLength(tag.data));
  if (isFailure(headers))
    return headers;
  let header = readFrameHeader(run.source.bytes, chunk.start, chunk.size, run.source.length);
  if (isFailure(header))
    return header;
  let lossy = new LossyDecoder(header.data, image.data.data);
  return await decodeRows(run, lossy, chunk.start + chunk.size, plane);
}
async function decodeRows(run, lossy, end, plane) {
  let { source, job } = run;
  let { width } = lossy.header;
  let published = 0;
  while (lossy.row < lossy.rows) {
    let error = lossy.decodeRow();
    if (error) {
      if (!lossy.starved)
        return failure(error);
      lossy.rewind();
      let fed = await feed(source, end);
      if (isFailure(fed))
        return fed;
      if (!fed.data)
        return failure(error);
      lossy.extend(source.bytes, source.length);
      continue;
    }
    if (plane)
      mergeAlpha(lossy.out, plane, published * width, lossy.ready * width);
    published = lossy.ready;
    job.rows(published);
    let resumed = await pause(run.slicer, width * 16);
    if (isFailure(resumed))
      return resumed;
  }
  return success(undefined);
}
async function feed(source, end) {
  let before = source.length;
  let read = await source.ensure(Math.min(end, before + FEED_BYTES));
  if (isFailure(read))
    return read;
  return success(source.length > before);
}
async function decodeLosslessChunk(run, chunk, canvas) {
  let start = await readPayload(run.source, chunk, 5);
  if (isFailure(start))
    return start;
  let header = readLosslessHeader(start.data);
  if (isFailure(header))
    return header;
  let { width, height, alpha } = header.data;
  if (width * height > MAX_PIXELS2) {
    return failure(unsupported(`${width}×${height} exceeds ${MAX_PIXELS2} pixels`));
  }
  let image = await bitstreamImage(run, width, height, alpha, canvas);
  if (isFailure(image))
    return image;
  let data = await readPayload(run.source, chunk);
  if (isFailure(data))
    return data;
  let pixels = await decodeLosslessStream(data.data.subarray(5), width, height, run.slicer);
  if (isFailure(pixels))
    return pixels;
  argbToRgba(pixels.data, pixelWords(image.data.data));
  return success(undefined);
}
async function decodeExtended(run, chunk) {
  let payload = await readPayload(run.source, chunk);
  if (isFailure(payload))
    return payload;
  let canvas = readCanvas(payload.data);
  if (isFailure(canvas))
    return canvas;
  let { width, height, animated } = canvas.data;
  let created = createImage(run, width, height, animated);
  if (isFailure(created))
    return created;
  let image = created.data;
  let info = await extendedInfo(run, payload.data[0] ?? 0, chunk.next, canvas.data);
  if (isFailure(info))
    return info;
  let wanted = await run.job.header(info.data, image);
  if (isFailure(wanted))
    return wanted;
  if (animated)
    return await decodeAnimation(run, image);
  let offset = chunk.next;
  let alphaChunk;
  while (offset < run.source.limit) {
    let next = await readChunk3(run.source, offset);
    if (isFailure(next))
      return next;
    let { tag } = next.data;
    if (tag === "VP8 ")
      return await decodeLossyChunk(run, next.data, image, alphaChunk);
    if (tag === "VP8L")
      return await decodeLosslessChunk(run, next.data, image);
    if (tag === "ALPH") {
      let data = await readPayload(run.source, next.data);
      if (isFailure(data))
        return data;
      alphaChunk = data.data;
    }
    offset = next.data.next;
  }
  return failure(corrupt("WebP has no VP8 or VP8L image chunk"));
}
async function extendedInfo(run, flags, start, canvas) {
  let { width, height, alpha } = canvas;
  let info = { format: FORMAT, width, height, alpha };
  if (flags & ICC_FLAG) {
    let next = await readChunk3(run.source, start);
    if (isFailure(next))
      return next;
    if (next.data.tag === "ICCP") {
      let payload = await readPayload(run.source, next.data);
      if (isFailure(payload))
        return payload;
    }
  }
  let { source } = run;
  addMetadata(info, source.bytes, start, Math.min(source.length, source.limit));
  let wanted = (flags & EXIF_FLAG ? 1 : 0) + (flags & XMP_FLAG ? 1 : 0);
  let found = (info.metadata?.exif ? 1 : 0) + (info.metadata?.xmp ? 1 : 0);
  if (found < wanted)
    run.trailing = { info, start };
  return success(info);
}
async function decodeAnimation(run, image) {
  let bytes = await run.source.all();
  if (isFailure(bytes))
    return bytes;
  let container = readContainer(bytes.data);
  if (isFailure(container))
    return container;
  let { frame, placement } = container.data;
  let decoded = await decodeFrame(frame, run.slicer);
  if (isFailure(decoded))
    return decoded;
  if (!placement)
    return failure(corrupt("animated WebP has no ANMF chunk"));
  let { width, height, data } = decoded.data;
  if (width !== placement.width || height !== placement.height) {
    return failure(corrupt(`bitstream is ${width}×${height} but its container declares ${placement.width}×${placement.height}`));
  }
  draw(image, data, placement);
  return success(undefined);
}
function draw(image, data, placement) {
  let stride = placement.width * 4;
  for (let row = 0;row < placement.height; row++) {
    let target = ((placement.y + row) * image.width + placement.x) * 4;
    image.data.set(data.subarray(row * stride, (row + 1) * stride), target);
  }
}
var DECODE_PIXELS_PER_MS = 30000, FEED_BYTES = 4096;
var init_decode_job = __esm(() => {
  init_dist2();
  init_dist();
  init_alpha();
  init_errors();
  init_frame();
  init_metadata();
  init_riff();
  init_source();
  init_decode3();
  init_frame_tag();
  init_header2();
  init_decode2();
  init_header();
});

// src/core/vendor/sdxc/@sdxc/webp/dist/header-reader.js
function webpHeader(maxPixels) {
  let chunks = [];
  return {
    push(chunk) {
      chunks.push(chunk);
      return readHeader2(joined(chunks), maxPixels);
    }
  };
}
function joined(chunks) {
  let [first] = chunks;
  if (chunks.length === 1 && first)
    return first;
  let length = 0;
  for (let chunk of chunks)
    length += chunk.length;
  let bytes = new Uint8Array(length);
  let offset = 0;
  for (let chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  chunks.splice(0, chunks.length, bytes);
  return bytes;
}
function readHeader2(bytes, maxPixels) {
  if (bytes.length < 12)
    return MORE;
  if (!isWebP(bytes))
    return INLINE;
  let size = uint32(bytes, 4);
  if (size < 12)
    return INLINE;
  let limit = size + 8;
  let first = chunkAt(bytes, 12, limit);
  if (first === "more")
    return MORE;
  if (first === "inline")
    return INLINE;
  let { tag, start } = first;
  if (tag === "VP8 ") {
    if (first.size < FRAME_HEADER_SIZE)
      return INLINE;
    if (bytes.length < start + FRAME_HEADER_SIZE)
      return MORE;
    let frame = readFrameTag(bytes.subarray(start, start + FRAME_HEADER_SIZE));
    if (isFailure(frame) || checkFrameSize(frame.data))
      return INLINE;
    let { width, height } = frame.data;
    return found({ format: FORMAT, width, height, alpha: false }, false, maxPixels);
  }
  if (tag === "VP8L") {
    if (first.size < LOSSLESS_HEADER_SIZE)
      return INLINE;
    if (bytes.length < start + LOSSLESS_HEADER_SIZE)
      return MORE;
    let header = readLosslessHeader(bytes.subarray(start, start + LOSSLESS_HEADER_SIZE));
    if (isFailure(header))
      return INLINE;
    let { width, height, alpha } = header.data;
    if (width * height > MAX_PIXELS2)
      return INLINE;
    return found({ format: FORMAT, width, height, alpha }, false, maxPixels);
  }
  if (tag === "VP8X")
    return readExtended2(bytes, first, limit, maxPixels);
  return INLINE;
}
function readExtended2(bytes, chunk, limit, maxPixels) {
  if (bytes.length < chunk.start + chunk.size)
    return MORE;
  let payload = bytes.subarray(chunk.start, chunk.start + chunk.size);
  let canvas = readCanvas(payload);
  if (isFailure(canvas))
    return INLINE;
  let { width, height, alpha, animated } = canvas.data;
  let flags = payload[0] ?? 0;
  if (flags & ICC_FLAG) {
    let next = chunkAt(bytes, chunk.next, limit);
    if (next === "more")
      return MORE;
    if (next === "inline")
      return INLINE;
    if (next.tag === "ICCP" && bytes.length < next.start + next.size)
      return MORE;
  }
  let info = { format: FORMAT, width, height, alpha };
  addMetadata(info, bytes, chunk.next, Math.min(bytes.length, limit));
  let wanted = (flags & EXIF_FLAG ? 1 : 0) + (flags & XMP_FLAG ? 1 : 0);
  let present = (info.metadata?.exif ? 1 : 0) + (info.metadata?.xmp ? 1 : 0);
  if (present < wanted)
    return INLINE;
  return found(info, animated, maxPixels);
}
function chunkAt(bytes, offset, limit) {
  if (offset + 8 > limit)
    return "inline";
  if (bytes.length < offset + 8)
    return "more";
  let size = uint32(bytes, offset + 4);
  if (offset + 8 + size > limit)
    return "inline";
  let tag = fourCC(bytes, offset);
  return { tag, start: offset + 8, size, next: offset + 8 + size + (size & 1) };
}
function found(info, animated, maxPixels) {
  let { width, height } = info;
  if (isFailure(checkMaxPixels(FORMAT, width, height, maxPixels)))
    return INLINE;
  return {
    status: "header",
    info,
    image: () => ({ width, height, data: new Uint8ClampedArray(width * height * 4), animated })
  };
}
var LOSSLESS_HEADER_SIZE = 5, MORE, INLINE;
var init_header_reader = __esm(() => {
  init_dist2();
  init_dist();
  init_errors();
  init_metadata();
  init_riff();
  init_decode3();
  init_frame_tag();
  init_header();
  MORE = { status: "more" };
  INLINE = { status: "inline" };
});

// src/core/vendor/sdxc/@sdxc/webp/dist/tasks.js
var tasks_default;
var init_tasks = __esm(() => {
  init_dist3();
  tasks_default = tasks({
    webp: {
      decode: task(),
      encode: task()
    }
  });
});

// src/core/vendor/sdxc/@sdxc/webp/dist/decode.task.js
var exports_decode_task = {};
__export(exports_decode_task, {
  decode: () => decode,
  default: () => decode_task_default
});
var decode_task_default;
var init_decode_task = __esm(() => {
  init_thread();
  init_dist3();
  init_decode_job();
  init_tasks();
  init_decode4();
  decode_task_default = createTask(import.meta.url, tasks_default.webp.decode, (port, request) => serveDecode(port, request, decodeWebP));
});

// src/core/vendor/sdxc/@sdxc/webp/dist/decode.js
function decode(input, options) {
  return new DecodedImage(FORMAT, input, options, DECODER);
}
var THREAD_MIN_PIXELS = 1e5, DECODER;
var init_decode4 = __esm(() => {
  init_dist2();
  init_thread();
  init_decode_job();
  init_errors();
  init_header_reader();
  init_tasks();
  DECODER = threadedDecoder({
    format: FORMAT,
    decoder: decodeWebP,
    header: webpHeader,
    minPixels: THREAD_MIN_PIXELS,
    offloader: new Offloader(tasks_default.webp.decode, () => Promise.resolve().then(() => (init_decode_task(), exports_decode_task)), import.meta.url)
  });
});

// src/core/f32.ts
var f32 = Math.fround;
function f32bits(x) {
  f32bitsBuf[0] = x;
  return u32bitsBuf[0];
}
var f32bitsBuf = new Float32Array(1);
var u32bitsBuf = new Uint32Array(f32bitsBuf.buffer);
function toU32(x) {
  if (!(x > 0))
    return 0;
  if (x >= 4294967296)
    return 4294967295;
  return Math.trunc(x) >>> 0;
}
function toI64(x) {
  if (Number.isNaN(x))
    return 0;
  if (x >= 9223372036854776000)
    return 9223372036854776000;
  if (x <= -9223372036854776000)
    return -9223372036854776000;
  return Math.trunc(x);
}
function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

// src/core/frand.ts
var C_ADD_LO = 2826254505;
var C_ADD_HI = 3018626251;
var C_U32_XOR_LO = 3206263200;
var C_U32_XOR_HI = 4228697087;
var C_U64_XOR_LO = 1759910070;
var C_U64_XOR_HI = 34921970;
var HASH_MUL_LO = 2612415147;
var HASH_MUL_HI = 1163686686;
function mul64(alo, ahi, blo, bhi) {
  const a0 = alo & 65535;
  const a1 = alo >>> 16;
  const b0 = blo & 65535;
  const b1 = blo >>> 16;
  const p00 = a0 * b0;
  const p01 = a0 * b1;
  const p10 = a1 * b0;
  const p11 = a1 * b1;
  const mid = (p00 >>> 16) + (p01 & 65535) + (p10 & 65535);
  const lo = ((mid & 65535) << 16 | p00 & 65535) >>> 0;
  const hi = p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16) + Math.imul(alo, bhi) + Math.imul(ahi, blo) >>> 0;
  return [lo, hi];
}
function hash64(lo, hi) {
  lo = (lo ^ hi) >>> 0;
  let r = mul64(lo, hi, HASH_MUL_LO, HASH_MUL_HI);
  lo = r[0];
  hi = r[1];
  lo = (lo ^ hi) >>> 0;
  r = mul64(lo, hi, HASH_MUL_LO, HASH_MUL_HI);
  lo = r[0];
  hi = r[1];
  lo = (lo ^ hi) >>> 0;
  return [lo, hi];
}

class Rand {
  lo;
  hi;
  constructor(seed) {
    const lo = Number(BigInt(seed) & 0xffffffffn);
    const hi = Number(BigInt(seed) >> 32n & 0xffffffffn);
    const h = hash64(lo, hi);
    this.lo = h[0];
    this.hi = h[1];
  }
  static withSeed(seed) {
    return new Rand(seed);
  }
  nextU32() {
    let lo = this.lo + C_ADD_LO >>> 0;
    const carry = lo < this.lo ? 1 : 0;
    let hi = this.hi + C_ADD_HI + carry >>> 0;
    this.lo = lo;
    this.hi = hi;
    const xlo = (lo ^ C_U32_XOR_LO) >>> 0;
    const xhi = (hi ^ C_U32_XOR_HI) >>> 0;
    const a0 = lo & 65535;
    const a1 = lo >>> 16;
    const b0 = xlo & 65535;
    const b1 = xlo >>> 16;
    const p00 = a0 * b0;
    const p01 = a0 * b1;
    const p10 = a1 * b0;
    const p11 = a1 * b1;
    const mid = (p00 >>> 16) + (p01 & 65535) + (p10 & 65535);
    return p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16) + Math.imul(lo, xhi) + Math.imul(hi, xlo) >>> 0;
  }
  nextU64() {
    let lo = this.lo + C_ADD_LO >>> 0;
    const carry = lo < this.lo ? 1 : 0;
    let hi = this.hi + C_ADD_HI + carry >>> 0;
    this.lo = lo;
    this.hi = hi;
    const xlo = (lo ^ C_U64_XOR_LO) >>> 0;
    const xhi = (hi ^ C_U64_XOR_HI) >>> 0;
    const a0 = lo & 65535;
    const a1 = lo >>> 16;
    const b0 = xlo & 65535;
    const b1 = xlo >>> 16;
    const p00 = a0 * b0;
    const p01 = a0 * b1;
    const p10 = a1 * b0;
    const p11 = a1 * b1;
    const mid = (p00 >>> 16) + (p01 & 65535) + (p10 & 65535);
    const rlo = ((mid & 65535) << 16 | p00 & 65535) >>> 0;
    const rhi = p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16) + Math.imul(lo, xhi) + Math.imul(hi, xlo) >>> 0;
    return [(rlo ^ rhi) >>> 0, rhi];
  }
  nextU16() {
    return this.nextU32() & 65535;
  }
  genRangeU32(start, end) {
    const len = end - start >>> 0;
    if ((len & len - 1) === 0)
      return (this.nextU32() & len - 1) + start >>> 0;
    return this.nextU32() % len + start >>> 0;
  }
  genRangeU64(start, end) {
    const len = end - start & 0xffffffffffffffffn;
    const [lo, hi] = this.nextU64();
    const v = BigInt(hi) << 32n | BigInt(lo);
    return v % len + start & 0xffffffffffffffffn;
  }
  genRangeI16(start, end) {
    const s = start & 65535;
    const e = end & 65535;
    const len = e - s & 65535;
    const res = this.nextU16() % len + s & 65535;
    return res >= 32768 ? res - 65536 : res;
  }
  genF32Range01() {
    const bits = (this.nextU32() >>> 9 | 1065353216) >>> 0;
    const buf = new ArrayBuffer(4);
    new Uint32Array(buf)[0] = bits;
    return Math.fround(new Float32Array(buf)[0] - 1);
  }
}

// src/core/calculate/heuristic.ts
function heuristic(aposX, aposY, bposX, bposY, ar, ag, ab, br, bg, bb, colorWeight, spatialWeight) {
  const dx = aposX - bposX;
  const dy = aposY - bposY;
  const spatial = dx * dx + dy * dy;
  const dr = ar - br;
  const dg = ag - bg;
  const db = ab - bb;
  const color = dr * dr + dg * dg + db * db;
  const sp = spatial * spatialWeight;
  return color * colorWeight + sp * sp;
}

// src/core/image.ts
var PI_F32 = f32(Math.PI);
var THREE_F32 = f32(3);
function sinc(t) {
  const a = f32(t * PI_F32);
  if (t === 0)
    return 1;
  return f32(f32(Math.sin(a)) / a);
}
function lanczos3(x) {
  if (Math.abs(x) < THREE_F32) {
    return f32(sinc(x) * sinc(f32(x / THREE_F32)));
  }
  return 0;
}
function gaussianSigma(sigma) {
  const s = f32(sigma);
  const norm = f32(f32(Math.sqrt(f32(f32(2) * PI_F32))) * s);
  const denom = f32(f32(2) * f32(s * s));
  return (x) => {
    const xx = f32(x * x);
    const e = f32(Math.exp(f32(-xx / denom)));
    return f32(f32(1 / norm) * e);
  };
}
function sampleVerticalF32(img, newHeight, support, kernel) {
  const { width, height, data } = img;
  const out = new Float32Array(width * newHeight * 3);
  const ratio = f32(height / newHeight);
  const sratio = ratio < 1 ? 1 : ratio;
  const srcSupport = f32(support * sratio);
  const ws = [];
  for (let outy = 0;outy < newHeight; outy++) {
    const inputy0 = f32(f32(outy + 0.5) * ratio);
    let left = Math.floor(f32(inputy0 - srcSupport));
    left = left < 0 ? 0 : left > height - 1 ? height - 1 : left;
    let right = Math.ceil(f32(inputy0 + srcSupport));
    if (right < left + 1)
      right = left + 1;
    if (right > height)
      right = height;
    const inputy = f32(inputy0 - 0.5);
    ws.length = 0;
    let sum = 0;
    for (let i = left;i < right; i++) {
      const w = kernel(f32(f32(i - inputy) / sratio));
      ws.push(w);
      sum = f32(sum + w);
    }
    for (let i = 0;i < ws.length; i++)
      ws[i] = f32(ws[i] / sum);
    for (let x = 0;x < width; x++) {
      let t0 = 0;
      let t1 = 0;
      let t2 = 0;
      for (let i = 0;i < ws.length; i++) {
        const w = ws[i];
        const idx = ((left + i) * width + x) * 3;
        t0 = f32(t0 + f32(data[idx] * w));
        t1 = f32(t1 + f32(data[idx + 1] * w));
        t2 = f32(t2 + f32(data[idx + 2] * w));
      }
      const o = (outy * width + x) * 3;
      out[o] = t0;
      out[o + 1] = t1;
      out[o + 2] = t2;
    }
  }
  return out;
}
function sampleHorizontalToU8(src, width, height, newWidth, support, kernel) {
  const out = new Uint8Array(newWidth * height * 3);
  const ratio = f32(width / newWidth);
  const sratio = ratio < 1 ? 1 : ratio;
  const srcSupport = f32(support * sratio);
  const ws = [];
  for (let outx = 0;outx < newWidth; outx++) {
    const inputx0 = f32(f32(outx + 0.5) * ratio);
    let left = Math.floor(f32(inputx0 - srcSupport));
    left = left < 0 ? 0 : left > width - 1 ? width - 1 : left;
    let right = Math.ceil(f32(inputx0 + srcSupport));
    if (right < left + 1)
      right = left + 1;
    if (right > width)
      right = width;
    const inputx = f32(inputx0 - 0.5);
    ws.length = 0;
    let sum = 0;
    for (let i = left;i < right; i++) {
      const w = kernel(f32(f32(i - inputx) / sratio));
      ws.push(w);
      sum = f32(sum + w);
    }
    for (let i = 0;i < ws.length; i++)
      ws[i] = f32(ws[i] / sum);
    for (let y = 0;y < height; y++) {
      let t0 = 0;
      let t1 = 0;
      let t2 = 0;
      for (let i = 0;i < ws.length; i++) {
        const w = ws[i];
        const idx = (y * width + left + i) * 3;
        t0 = f32(t0 + f32(src[idx] * w));
        t1 = f32(t1 + f32(src[idx + 1] * w));
        t2 = f32(t2 + f32(src[idx + 2] * w));
      }
      const c0 = clamp(t0, 0, 255);
      const c1 = clamp(t1, 0, 255);
      const c2 = clamp(t2, 0, 255);
      const o = (y * newWidth + outx) * 3;
      out[o] = Math.round(c0) & 255;
      out[o + 1] = Math.round(c1) & 255;
      out[o + 2] = Math.round(c2) & 255;
    }
  }
  return { width: newWidth, height, data: out };
}
function resizeLanczos3(img, newWidth, newHeight) {
  if (img.width === 0 || img.height === 0) {
    return { width: newWidth, height: newHeight, data: new Uint8Array(newWidth * newHeight * 3) };
  }
  if (img.width === newWidth && img.height === newHeight) {
    return { width: img.width, height: img.height, data: img.data.slice() };
  }
  const tmp = sampleVerticalF32(img, newHeight, 3, lanczos3);
  return sampleHorizontalToU8(tmp, img.width, newHeight, newWidth, 3, lanczos3);
}
function blurImage(img, sigma) {
  const s = sigma <= 0 ? 1 : f32(sigma);
  const kernel = gaussianSigma(s);
  const tmp = sampleVerticalF32(img, img.height, f32(2 * s), kernel);
  return sampleHorizontalToU8(tmp, img.width, img.height, img.width, f32(2 * s), kernel);
}
function cropImage(img, x, y, w, h) {
  const out = new Uint8Array(w * h * 3);
  for (let row = 0;row < h; row++) {
    const srcStart = ((y + row) * img.width + x) * 3;
    out.set(img.data.subarray(srcStart, srcStart + w * 3), row * w * 3);
  }
  return { width: w, height: h, data: out };
}
function applyCropScale(img, cs, sidelen) {
  const w = img.width;
  const h = img.height;
  const s = cs.scale < 1 ? 1 : f32(cs.scale);
  const baseSide = f32(Math.min(w, h));
  let cropSide = Math.max(Math.floor(f32(baseSide / s)), 1);
  cropSide = Math.min(cropSide, f32(w), f32(h));
  const maxXOff = Math.max(f32(f32(w) - cropSide), 0);
  const maxYOff = Math.max(f32(f32(h) - cropSide), 0);
  const xn = f32(f32(clamp(cs.x, -1, 1) + 1) * 0.5);
  const yn = f32(f32(clamp(cs.y, -1, 1) + 1) * 0.5);
  const x0 = toU32(Math.floor(f32(xn * maxXOff)));
  const y0 = toU32(Math.floor(f32(yn * maxYOff)));
  const size = toU32(cropSide);
  const cropped = cropImage(img, x0, y0, size, size);
  if (size === sidelen)
    return cropped;
  return resizeLanczos3(cropped, sidelen, sidelen);
}
function ensureReasonableSize(img) {
  const maxSide = 512;
  const w = img.width;
  const h = img.height;
  if (w <= maxSide && h <= maxSide)
    return img;
  const scale = Math.min(f32(maxSide / w), f32(maxSide / h));
  const newW = toU32(Math.round(f32(f32(w) * scale)));
  const newH = toU32(Math.round(f32(f32(h) * scale)));
  return resizeLanczos3(img, newW, newH);
}
function blendRgbImages(a, b, alpha) {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error("Images must have same dimensions");
  }
  const w = a.width;
  const h = a.height;
  const k = f32(clamp(alpha, 0, 1));
  const sigma = f32(1.5);
  const aBlur = blurImage(a, sigma);
  const bBlur = blurImage(b, sigma);
  const out = new Uint8Array(w * h * 3);
  const half = f32(0.5);
  for (let y = 0;y < h; y++) {
    for (let x = 0;x < w; x++) {
      const idx = (y * w + x) * 3;
      for (let c = 0;c < 3; c++) {
        const pa = a.data[idx + c];
        const pb = b.data[idx + c];
        const ga = aBlur.data[idx + c];
        const gb = bBlur.data[idx + c];
        const l = f32(half * f32(ga + gb));
        const ha = f32(pa - ga);
        const hb = f32(pb - gb);
        const r = f32(l + f32(k * f32(ha + hb)));
        out[idx + c] = Math.round(clamp(r, 0, 255)) & 255;
      }
    }
  }
  return { width: w, height: h, data: out };
}

// src/core/calculate/util.ts
var defaultAssets = null;
function setDefaultAssets(assets) {
  defaultAssets = assets;
}
function getDefaultAssets() {
  if (!defaultAssets)
    throw new Error("default assets not loaded");
  return defaultAssets;
}
function defaultGenerationSettings(id, name) {
  return {
    name,
    proximity_importance: 13,
    algorithm: "genetic",
    id,
    sidelen: 128,
    custom_target: null,
    target_crop_scale: { x: 0, y: 0, scale: 1 },
    source_crop_scale: { x: 0, y: 0, scale: 1 }
  };
}
function getRawTarget(settings) {
  if (settings.custom_target) {
    const { width, height, data } = settings.custom_target;
    return { width, height, data };
  }
  return getDefaultAssets().target;
}
function setRawTarget(settings, img) {
  settings.custom_target = {
    width: img.width,
    height: img.height,
    data: img.data.slice()
  };
}
function loadWeights(source) {
  const weights = new Float64Array(source.width * source.height);
  const { width, height, data } = source;
  for (let i = 0;i < width * height; i++) {
    weights[i] = data[i * 3];
  }
  return weights;
}
function getTarget(settings) {
  const raw = getRawTarget(settings);
  const target = applyCropScale(raw, settings.target_crop_scale, settings.sidelen);
  let weights;
  if (settings.custom_target) {
    weights = new Float64Array(settings.sidelen * settings.sidelen).fill(255);
  } else {
    const targetWeights = applyCropScale(getDefaultAssets().weights, settings.target_crop_scale, settings.sidelen);
    weights = loadWeights(targetWeights);
  }
  return { target, weights };
}
function getImages(source, settings) {
  const src = applyCropScale(source, settings.source_crop_scale, settings.sidelen);
  const sourcePixels = src.data;
  const { target, weights } = getTarget(settings);
  const targetPixels = target.data;
  if (sourcePixels.length !== targetPixels.length) {
    throw new Error("source and target size mismatch");
  }
  return { sourcePixels, targetPixels, weights };
}
function cloneWithNewId(settings) {
  const newSettings = {
    ...settings,
    id: crypto.randomUUID(),
    custom_target: settings.custom_target ? {
      width: settings.custom_target.width,
      height: settings.custom_target.height,
      data: settings.custom_target.data.slice()
    } : null,
    target_crop_scale: { ...settings.target_crop_scale },
    source_crop_scale: { ...settings.source_crop_scale }
  };
  const vPos = newSettings.name.lastIndexOf(" v");
  if (vPos >= 0) {
    const potential = newSettings.name.slice(vPos + 2);
    if (/^\d+$/.test(potential) && Number(potential) <= 4294967295) {
      const base = newSettings.name.slice(0, vPos);
      newSettings.name = `${base} v${Number(potential) + 1 >>> 0}`;
      return newSettings;
    }
  }
  newSettings.name = `${newSettings.name} v2`;
  return newSettings;
}
function adjustProximity(proximity, sidelen) {
  return toI64(f32(f32(proximity) / f32(f32(sidelen) / f32(128))));
}

// src/core/calculate/genetic.ts
var SWAPS_PER_GENERATION_PER_PIXEL = 128;
var F32_099 = f32(0.99);
function makeNewImg(sourcePixels, assignments, sidelen) {
  const img = new Uint8Array(sidelen * sidelen * 3);
  for (let i = 0;i < assignments.length; i++) {
    const s = assignments[i] * 3;
    const d = i * 3;
    img[d] = sourcePixels[s];
    img[d + 1] = sourcePixels[s + 1];
    img[d + 2] = sourcePixels[s + 2];
  }
  return img;
}
function processGenetic(unprocessed, settings, send) {
  const sourceImg = {
    width: unprocessed.width,
    height: unprocessed.height,
    data: unprocessed.source_img
  };
  const { sourcePixels, targetPixels, weights } = getImages(sourceImg, settings);
  const sidelen = settings.sidelen;
  const n = sidelen * sidelen;
  const srcIdx = new Int32Array(n);
  const h = new Float64Array(n);
  const w = new Int32Array(n);
  for (let i = 0;i < n; i++)
    w[i] = weights[i];
  const srcX = new Uint16Array(n);
  const srcY = new Uint16Array(n);
  const srcR = new Uint8Array(n);
  const srcG = new Uint8Array(n);
  const srcB = new Uint8Array(n);
  for (let i = 0;i < n; i++) {
    srcIdx[i] = i;
    srcX[i] = i % sidelen;
    srcY[i] = i / sidelen | 0;
    srcR[i] = sourcePixels[i * 3];
    srcG[i] = sourcePixels[i * 3 + 1];
    srcB[i] = sourcePixels[i * 3 + 2];
  }
  for (let i = 0;i < n; i++) {
    const x = srcX[i];
    const y = srcY[i];
    const t = i * 3;
    h[i] = heuristic(x, y, x, y, srcR[i], srcG[i], srcB[i], targetPixels[t], targetPixels[t + 1], targetPixels[t + 2], w[i], settings.proximity_importance);
  }
  const rng = Rand.withSeed(12345);
  const swapsPerGeneration = SWAPS_PER_GENERATION_PER_PIXEL * n;
  let maxDist = sidelen;
  const sidelenU16 = sidelen;
  const maxPos = sidelen - 1;
  const prox = settings.proximity_importance;
  for (;; ) {
    let swapsMade = 0;
    let maxDistI = maxDist | 0;
    for (let s = 0;s < swapsPerGeneration; s++) {
      const apos = rng.genRangeU32(0, n) & 65535;
      const ax = apos % sidelenU16;
      const ay = apos / sidelenU16 | 0;
      let bx = ax + rng.genRangeI16(-maxDistI, maxDistI + 1);
      if (bx < 0)
        bx = 0;
      else if (bx > maxPos)
        bx = maxPos;
      let by = ay + rng.genRangeI16(-maxDistI, maxDistI + 1);
      if (by < 0)
        by = 0;
      else if (by > maxPos)
        by = maxPos;
      const bpos = by * sidelen + bx;
      const ta = apos * 3;
      const tb = bpos * 3;
      const aIdx = srcIdx[apos];
      const bIdx = srcIdx[bpos];
      let dx = srcX[aIdx] - bx;
      let dy = srcY[aIdx] - by;
      let spatial = dx * dx + dy * dy;
      let dr = srcR[aIdx] - targetPixels[tb];
      let dg = srcG[aIdx] - targetPixels[tb + 1];
      let db = srcB[aIdx] - targetPixels[tb + 2];
      let sp = spatial * prox;
      const aOnBH = (dr * dr + dg * dg + db * db) * w[bpos] + sp * sp;
      dx = srcX[bIdx] - ax;
      dy = srcY[bIdx] - ay;
      spatial = dx * dx + dy * dy;
      dr = srcR[bIdx] - targetPixels[ta];
      dg = srcG[bIdx] - targetPixels[ta + 1];
      db = srcB[bIdx] - targetPixels[ta + 2];
      sp = spatial * prox;
      const bOnAH = (dr * dr + dg * dg + db * db) * w[apos] + sp * sp;
      const improvementA = h[apos] - bOnAH;
      const improvementB = h[bpos] - aOnBH;
      if (improvementA + improvementB > 0) {
        srcIdx[apos] = bIdx;
        srcIdx[bpos] = aIdx;
        h[apos] = bOnAH;
        h[bpos] = aOnBH;
        swapsMade++;
      }
    }
    if (maxDist < 4 && swapsMade < 10) {
      send({
        type: "done",
        preset: {
          inner: {
            name: unprocessed.name,
            width: sidelen,
            height: sidelen,
            source_img: sourcePixels.slice()
          },
          assignments: Array.from(srcIdx)
        }
      });
      return;
    }
    const data = makeNewImg(sourcePixels, srcIdx, sidelen);
    send({ type: "update_preview", width: sidelen, height: sidelen, data });
    send({ type: "progress", value: f32(1 - f32(f32(maxDist) / f32(sidelen))) });
    maxDist = toU32(Math.max(f32(f32(maxDist) * F32_099), 2));
  }
}

// src/core/calculate/lap.ts
function solveLAP(C, n, m, onProgress) {
  const INF = Infinity;
  const u = new Float64Array(n + 1);
  const v = new Float64Array(m + 1);
  const p = new Int32Array(m + 1);
  const way = new Int32Array(m + 1);
  const minv = new Float64Array(m + 1);
  const used = new Uint8Array(m + 1);
  const partial = new Int32Array(n).fill(-1);
  for (let i = 1;i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    minv.fill(INF);
    used.fill(0);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = INF;
      let j1 = 0;
      const rowBase = (i0 - 1) * m;
      for (let j = 1;j <= m; j++) {
        if (used[j])
          continue;
        const cur = C[rowBase + (j - 1)] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0;j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
    if (onProgress && i % 100 === 0) {
      partial.fill(-1);
      for (let j = 1;j <= m; j++) {
        if (p[j] !== 0)
          partial[p[j] - 1] = j - 1;
      }
      onProgress({ done: i, total: n, partial });
    }
  }
  const a = new Array(n);
  for (let j = 1;j <= m; j++) {
    if (p[j] !== 0)
      a[p[j] - 1] = j - 1;
  }
  return a;
}

// src/core/calculate/optimal.ts
function makeNewImg2(sourcePixels, assignments, sidelen) {
  const img = new Uint8Array(sidelen * sidelen * 3);
  for (let i = 0;i < assignments.length; i++) {
    const s = assignments[i] * 3;
    const d = i * 3;
    img[d] = sourcePixels[s];
    img[d + 1] = sourcePixels[s + 1];
    img[d + 2] = sourcePixels[s + 2];
  }
  return img;
}
function processOptimal(unprocessed, settings, send) {
  const sourceImg = {
    width: unprocessed.width,
    height: unprocessed.height,
    data: unprocessed.source_img
  };
  const { sourcePixels, targetPixels, weights } = getImages(sourceImg, settings);
  const sidelen = settings.sidelen;
  const n = sidelen * sidelen;
  const prox = settings.proximity_importance;
  const C = new Float64Array(n * n);
  for (let row = 0;row < n; row++) {
    const x1 = row % sidelen;
    const y1 = row / sidelen | 0;
    const t = row * 3;
    const w = weights[row];
    const tr = targetPixels[t];
    const tg = targetPixels[t + 1];
    const tb = targetPixels[t + 2];
    const base = row * n;
    for (let col = 0;col < n; col++) {
      const x2 = col % sidelen;
      const y2 = col / sidelen | 0;
      const s = col * 3;
      C[base + col] = heuristic(x1, y1, x2, y2, tr, tg, tb, sourcePixels[s], sourcePixels[s + 1], sourcePixels[s + 2], w, prox);
    }
  }
  const assignments = solveLAP(C, n, n, ({ done, total, partial }) => {
    send({ type: "progress", value: f32(done / total) });
    for (let i = 0;i < partial.length; i++)
      if (partial[i] < 0)
        partial[i] = 0;
    send({
      type: "update_preview",
      width: sidelen,
      height: sidelen,
      data: makeNewImg2(sourcePixels, partial, sidelen)
    });
  });
  send({
    type: "done",
    preset: {
      inner: {
        name: unprocessed.name,
        width: sidelen,
        height: sidelen,
        source_img: sourcePixels.slice()
      },
      assignments
    }
  });
}

// src/core/calculate/mod.ts
function process(unprocessed, settings, send) {
  if (settings.algorithm === "optimal") {
    processOptimal(unprocessed, settings, send);
  } else {
    processGenetic(unprocessed, settings, send);
  }
}

// src/core/png.ts
function u32be(b, o) {
  return (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
}
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
async function inflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"));
  const out = await new Response(stream).arrayBuffer();
  return new Uint8Array(out);
}
var MAX_PNG_PIXELS = 1e8;
var MAX_PNG_DECODED_BYTES = 512 * 1024 * 1024;
var PNG_PASSES = [
  { x0: 0, y0: 0, dx: 8, dy: 8 },
  { x0: 4, y0: 0, dx: 8, dy: 8 },
  { x0: 0, y0: 4, dx: 4, dy: 8 },
  { x0: 2, y0: 0, dx: 4, dy: 4 },
  { x0: 0, y0: 2, dx: 2, dy: 4 },
  { x0: 1, y0: 0, dx: 2, dy: 2 },
  { x0: 0, y0: 1, dx: 1, dy: 2 }
];
function pngChannels(colorType) {
  if (colorType === 0)
    return 1;
  if (colorType === 2)
    return 3;
  if (colorType === 3)
    return 1;
  if (colorType === 4)
    return 2;
  if (colorType === 6)
    return 4;
  throw new Error(`unsupported png color type ${colorType}`);
}
function allowedBitDepths(colorType) {
  if (colorType === 0)
    return [1, 2, 4, 8, 16];
  if (colorType === 3)
    return [1, 2, 4, 8];
  return [8, 16];
}
function unfilterPngRow(raw, offset, rowBytes, prev, bpp) {
  if (offset >= raw.length)
    throw new Error("truncated png image data");
  const filter = raw[offset++];
  if (offset + rowBytes > raw.length)
    throw new Error("truncated png image data");
  const row = new Uint8Array(rowBytes);
  for (let x = 0;x < rowBytes; x++) {
    const v = raw[offset + x];
    const a = x >= bpp ? row[x - bpp] : 0;
    const b = prev ? prev[x] : 0;
    const c = prev && x >= bpp ? prev[x - bpp] : 0;
    let out;
    if (filter === 0)
      out = v;
    else if (filter === 1)
      out = v + a;
    else if (filter === 2)
      out = v + b;
    else if (filter === 3)
      out = v + (a + b >> 1);
    else if (filter === 4)
      out = v + paeth(a, b, c);
    else
      throw new Error(`bad png filter ${filter}`);
    row[x] = out & 255;
  }
  return { row, next: offset + rowBytes };
}
function readPngSample(row, sampleIndex, bitDepth) {
  if (bitDepth === 8)
    return row[sampleIndex];
  if (bitDepth === 16) {
    const idx = sampleIndex * 2;
    return row[idx] << 8 | row[idx + 1];
  }
  const bitPos = sampleIndex * bitDepth;
  const byte = row[bitPos >> 3];
  const shift = 8 - bitDepth - (bitPos & 7);
  return byte >> shift & (1 << bitDepth) - 1;
}
function sampleTo8(value, bitDepth) {
  if (bitDepth === 8)
    return value;
  if (bitDepth === 16)
    return Math.round(value * 255 / 65535);
  const max = (1 << bitDepth) - 1;
  return Math.round(value * 255 / max);
}
async function decodePng(bytes) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8)
    throw new Error("not a png");
  for (let i = 0;i < 8; i++) {
    if (bytes[i] !== sig[i])
      throw new Error("not a png");
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let seenIhdr = false;
  let palette = null;
  let trns = null;
  const idat = [];
  let o = 8;
  while (o + 8 <= bytes.length) {
    const len = u32be(bytes, o);
    if (o + 12 + len > bytes.length)
      throw new Error("truncated png chunk");
    const type = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    const start = o + 8;
    const chunk = bytes.subarray(start, start + len);
    if (type === "IHDR") {
      if (len < 13)
        throw new Error("bad png IHDR");
      width = u32be(chunk, 0);
      height = u32be(chunk, 4);
      bitDepth = chunk[8];
      colorType = chunk[9];
      interlace = chunk[12];
      seenIhdr = true;
    } else if (type === "PLTE") {
      palette = chunk.slice();
    } else if (type === "tRNS") {
      trns = chunk.slice();
    } else if (type === "IDAT") {
      idat.push(chunk);
    } else if (type === "IEND") {
      break;
    }
    o = start + len + 4;
  }
  if (!seenIhdr)
    throw new Error("missing png IHDR");
  if (width <= 0 || height <= 0)
    throw new Error("bad png dimensions");
  if (width * height > MAX_PNG_PIXELS)
    throw new Error("png exceeds max pixel limit");
  if (interlace !== 0 && interlace !== 1)
    throw new Error("bad png interlace method");
  if (!allowedBitDepths(colorType).includes(bitDepth)) {
    throw new Error(`unsupported png bit depth ${bitDepth} for color type ${colorType}`);
  }
  const channels = pngChannels(colorType);
  if (colorType === 3 && !palette)
    throw new Error("missing PLTE");
  const bitsPerPixel = channels * bitDepth;
  const filterBpp = Math.max(1, Math.ceil(bitsPerPixel / 8));
  const passes = interlace === 1 ? PNG_PASSES : [{ x0: 0, y0: 0, dx: 1, dy: 1 }];
  let expectedRawBytes = 0;
  for (const pass of passes) {
    const pw = Math.ceil((width - pass.x0) / pass.dx);
    const ph = Math.ceil((height - pass.y0) / pass.dy);
    if (pw <= 0 || ph <= 0)
      continue;
    const rowBytes = Math.ceil(pw * bitsPerPixel / 8);
    expectedRawBytes += (rowBytes + 1) * ph;
  }
  const estimatedBytes = Math.ceil(width * bitsPerPixel / 8) * height;
  if (estimatedBytes > MAX_PNG_DECODED_BYTES || expectedRawBytes > MAX_PNG_DECODED_BYTES) {
    throw new Error("png exceeds max decoded size");
  }
  let compressedLen = 0;
  for (const part of idat)
    compressedLen += part.length;
  const compressed = new Uint8Array(compressedLen);
  let co = 0;
  for (const part of idat) {
    compressed.set(part, co);
    co += part.length;
  }
  const raw = await inflate(compressed);
  if (raw.length < expectedRawBytes)
    throw new Error("truncated png image data");
  const out = new Uint8Array(width * height * 3);
  let ro = 0;
  for (const pass of passes) {
    const pw = Math.ceil((width - pass.x0) / pass.dx);
    const ph = Math.ceil((height - pass.y0) / pass.dy);
    if (pw <= 0 || ph <= 0)
      continue;
    const rowBytes = Math.ceil(pw * bitsPerPixel / 8);
    let prev = null;
    for (let py = 0;py < ph; py++) {
      const unfiltered = unfilterPngRow(raw, ro, rowBytes, prev, filterBpp);
      ro = unfiltered.next;
      const row = unfiltered.row;
      prev = row;
      const y = pass.y0 + py * pass.dy;
      for (let px = 0;px < pw; px++) {
        const x = pass.x0 + px * pass.dx;
        const dst = (y * width + x) * 3;
        if (colorType === 0) {
          const g = sampleTo8(readPngSample(row, px, bitDepth), bitDepth);
          out[dst] = g;
          out[dst + 1] = g;
          out[dst + 2] = g;
        } else if (colorType === 2) {
          out[dst] = sampleTo8(readPngSample(row, px * 3, bitDepth), bitDepth);
          out[dst + 1] = sampleTo8(readPngSample(row, px * 3 + 1, bitDepth), bitDepth);
          out[dst + 2] = sampleTo8(readPngSample(row, px * 3 + 2, bitDepth), bitDepth);
        } else if (colorType === 3) {
          const idx = readPngSample(row, px, bitDepth);
          const p = palette;
          if (idx * 3 + 2 >= p.length)
            throw new Error("png palette index out of range");
          out[dst] = p[idx * 3];
          out[dst + 1] = p[idx * 3 + 1];
          out[dst + 2] = p[idx * 3 + 2];
        } else if (colorType === 4) {
          const g = sampleTo8(readPngSample(row, px * 2, bitDepth), bitDepth);
          out[dst] = g;
          out[dst + 1] = g;
          out[dst + 2] = g;
        } else {
          out[dst] = sampleTo8(readPngSample(row, px * 4, bitDepth), bitDepth);
          out[dst + 1] = sampleTo8(readPngSample(row, px * 4 + 1, bitDepth), bitDepth);
          out[dst + 2] = sampleTo8(readPngSample(row, px * 4 + 2, bitDepth), bitDepth);
        }
      }
    }
  }
  return { width, height, data: out };
}

// src/core/jpeg.ts
var JpegImage = function jpegImage() {
  "use strict";
  var dctZigZag = new Int32Array([
    0,
    1,
    8,
    16,
    9,
    2,
    3,
    10,
    17,
    24,
    32,
    25,
    18,
    11,
    4,
    5,
    12,
    19,
    26,
    33,
    40,
    48,
    41,
    34,
    27,
    20,
    13,
    6,
    7,
    14,
    21,
    28,
    35,
    42,
    49,
    56,
    57,
    50,
    43,
    36,
    29,
    22,
    15,
    23,
    30,
    37,
    44,
    51,
    58,
    59,
    52,
    45,
    38,
    31,
    39,
    46,
    53,
    60,
    61,
    54,
    47,
    55,
    62,
    63
  ]);
  var dctCos1 = 4017;
  var dctSin1 = 799;
  var dctCos3 = 3406;
  var dctSin3 = 2276;
  var dctCos6 = 1567;
  var dctSin6 = 3784;
  var dctSqrt2 = 5793;
  var dctSqrt1d2 = 2896;
  function constructor() {}
  function buildHuffmanTable(codeLengths, values) {
    var k = 0, code = [], i, j, length = 16;
    while (length > 0 && !codeLengths[length - 1])
      length--;
    code.push({ children: [], index: 0 });
    var p = code[0], q;
    for (i = 0;i < length; i++) {
      for (j = 0;j < codeLengths[i]; j++) {
        p = code.pop();
        p.children[p.index] = values[k];
        while (p.index > 0) {
          if (code.length === 0)
            throw new Error("Could not recreate Huffman Table");
          p = code.pop();
        }
        p.index++;
        code.push(p);
        while (code.length <= i) {
          code.push(q = { children: [], index: 0 });
          p.children[p.index] = q.children;
          p = q;
        }
        k++;
      }
      if (i + 1 < length) {
        code.push(q = { children: [], index: 0 });
        p.children[p.index] = q.children;
        p = q;
      }
    }
    return code[0].children;
  }
  function decodeScan(data, offset, frame, components, resetInterval, spectralStart, spectralEnd, successivePrev, successive, opts) {
    var precision = frame.precision;
    var samplesPerLine = frame.samplesPerLine;
    var scanLines = frame.scanLines;
    var mcusPerLine = frame.mcusPerLine;
    var progressive = frame.progressive;
    var { maxH, maxV } = frame;
    var startOffset = offset, bitsData = 0, bitsCount = 0;
    function readBit() {
      if (bitsCount > 0) {
        bitsCount--;
        return bitsData >> bitsCount & 1;
      }
      bitsData = data[offset++];
      if (bitsData == 255) {
        var nextByte = data[offset++];
        if (nextByte) {
          throw new Error("unexpected marker: " + (bitsData << 8 | nextByte).toString(16));
        }
      }
      bitsCount = 7;
      return bitsData >>> 7;
    }
    function decodeHuffman(tree) {
      var node = tree, bit;
      while ((bit = readBit()) !== null) {
        node = node[bit];
        if (typeof node === "number")
          return node;
        if (typeof node !== "object")
          throw new Error("invalid huffman sequence");
      }
      return null;
    }
    function receive(length) {
      var n = 0;
      while (length > 0) {
        var bit = readBit();
        if (bit === null)
          return;
        n = n << 1 | bit;
        length--;
      }
      return n;
    }
    function receiveAndExtend(length) {
      var n = receive(length);
      if (n >= 1 << length - 1)
        return n;
      return n + (-1 << length) + 1;
    }
    function decodeBaseline(component, zz) {
      var t = decodeHuffman(component.huffmanTableDC);
      var diff = t === 0 ? 0 : receiveAndExtend(t);
      zz[0] = component.pred += diff;
      var k = 1;
      while (k < 64) {
        var rs = decodeHuffman(component.huffmanTableAC);
        var s = rs & 15, r = rs >> 4;
        if (s === 0) {
          if (r < 15)
            break;
          k += 16;
          continue;
        }
        k += r;
        var z = dctZigZag[k];
        zz[z] = receiveAndExtend(s);
        k++;
      }
    }
    function decodeDCFirst(component, zz) {
      var t = decodeHuffman(component.huffmanTableDC);
      var diff = t === 0 ? 0 : receiveAndExtend(t) << successive;
      zz[0] = component.pred += diff;
    }
    function decodeDCSuccessive(component, zz) {
      zz[0] |= readBit() << successive;
    }
    var eobrun = 0;
    function decodeACFirst(component, zz) {
      if (eobrun > 0) {
        eobrun--;
        return;
      }
      var k = spectralStart, e = spectralEnd;
      while (k <= e) {
        var rs = decodeHuffman(component.huffmanTableAC);
        var s = rs & 15, r = rs >> 4;
        if (s === 0) {
          if (r < 15) {
            eobrun = receive(r) + (1 << r) - 1;
            break;
          }
          k += 16;
          continue;
        }
        k += r;
        var z = dctZigZag[k];
        zz[z] = receiveAndExtend(s) * (1 << successive);
        k++;
      }
    }
    var successiveACState = 0, successiveACNextValue;
    function decodeACSuccessive(component, zz) {
      var k = spectralStart, e = spectralEnd, r = 0;
      while (k <= e) {
        var z = dctZigZag[k];
        var direction = zz[z] < 0 ? -1 : 1;
        switch (successiveACState) {
          case 0:
            var rs = decodeHuffman(component.huffmanTableAC);
            var s = rs & 15, r = rs >> 4;
            if (s === 0) {
              if (r < 15) {
                eobrun = receive(r) + (1 << r);
                successiveACState = 4;
              } else {
                r = 16;
                successiveACState = 1;
              }
            } else {
              if (s !== 1)
                throw new Error("invalid ACn encoding");
              successiveACNextValue = receiveAndExtend(s);
              successiveACState = r ? 2 : 3;
            }
            continue;
          case 1:
          case 2:
            if (zz[z])
              zz[z] += (readBit() << successive) * direction;
            else {
              r--;
              if (r === 0)
                successiveACState = successiveACState == 2 ? 3 : 0;
            }
            break;
          case 3:
            if (zz[z])
              zz[z] += (readBit() << successive) * direction;
            else {
              zz[z] = successiveACNextValue << successive;
              successiveACState = 0;
            }
            break;
          case 4:
            if (zz[z])
              zz[z] += (readBit() << successive) * direction;
            break;
        }
        k++;
      }
      if (successiveACState === 4) {
        eobrun--;
        if (eobrun === 0)
          successiveACState = 0;
      }
    }
    function decodeMcu(component, decode, mcu, row, col) {
      var mcuRow = mcu / mcusPerLine | 0;
      var mcuCol = mcu % mcusPerLine;
      var blockRow = mcuRow * component.v + row;
      var blockCol = mcuCol * component.h + col;
      if (component.blocks[blockRow] === undefined && opts.tolerantDecoding)
        return;
      decode(component, component.blocks[blockRow][blockCol]);
    }
    function decodeBlock(component, decode, mcu) {
      var blockRow = mcu / component.blocksPerLine | 0;
      var blockCol = mcu % component.blocksPerLine;
      if (component.blocks[blockRow] === undefined && opts.tolerantDecoding)
        return;
      decode(component, component.blocks[blockRow][blockCol]);
    }
    var componentsLength = components.length;
    var component, i, j, k, n;
    var decodeFn;
    if (progressive) {
      if (spectralStart === 0)
        decodeFn = successivePrev === 0 ? decodeDCFirst : decodeDCSuccessive;
      else
        decodeFn = successivePrev === 0 ? decodeACFirst : decodeACSuccessive;
    } else {
      decodeFn = decodeBaseline;
    }
    var mcu = 0, marker;
    var mcuExpected;
    if (componentsLength == 1) {
      mcuExpected = components[0].blocksPerLine * components[0].blocksPerColumn;
    } else {
      mcuExpected = mcusPerLine * frame.mcusPerColumn;
    }
    if (!resetInterval)
      resetInterval = mcuExpected;
    var h, v;
    while (mcu < mcuExpected) {
      for (i = 0;i < componentsLength; i++)
        components[i].pred = 0;
      eobrun = 0;
      if (componentsLength == 1) {
        component = components[0];
        for (n = 0;n < resetInterval; n++) {
          decodeBlock(component, decodeFn, mcu);
          mcu++;
        }
      } else {
        for (n = 0;n < resetInterval; n++) {
          for (i = 0;i < componentsLength; i++) {
            component = components[i];
            h = component.h;
            v = component.v;
            for (j = 0;j < v; j++) {
              for (k = 0;k < h; k++) {
                decodeMcu(component, decodeFn, mcu, j, k);
              }
            }
          }
          mcu++;
          if (mcu === mcuExpected)
            break;
        }
      }
      if (mcu === mcuExpected) {
        do {
          if (data[offset] === 255) {
            if (data[offset + 1] !== 0) {
              break;
            }
          }
          offset += 1;
        } while (offset < data.length - 2);
      }
      bitsCount = 0;
      marker = data[offset] << 8 | data[offset + 1];
      if (marker < 65280) {
        throw new Error("marker was not found");
      }
      if (marker >= 65488 && marker <= 65495) {
        offset += 2;
      } else
        break;
    }
    return offset - startOffset;
  }
  function buildComponentData(frame, component) {
    var lines = [];
    var blocksPerLine = component.blocksPerLine;
    var blocksPerColumn = component.blocksPerColumn;
    var samplesPerLine = blocksPerLine << 3;
    var R = new Int32Array(64), r = new Int16Array(64);
    function quantizeAndInverse(zz, dataOut, dataIn) {
      var qt = component.quantizationTable;
      var p = dataIn;
      var i;
      for (i = 0;i < 64; i++)
        p[i] = zz[i] * qt[i];
      if (p.slice(1).every(function(v) {
        return v === 0;
      })) {
        var c = Math.max(0, Math.min(255, p[0] + 4 + 1024 >> 3));
        for (i = 0;i < 64; i++)
          dataOut[i] = c;
        return;
      }
      for (var ptr = 0;ptr < 8; ptr++) {
        var p2 = p[ptr + 16];
        var p3 = p[ptr + 48];
        var p1 = (p2 + p3) * 2217;
        var t2 = p1 + p3 * -7567;
        var t3 = p1 + p2 * 3135;
        p2 = p[ptr];
        p3 = p[32 + ptr];
        var t0 = p2 + p3 << 12;
        var t1 = p2 - p3 << 12;
        var x0 = t0 + t3 + 512;
        var x3 = t0 - t3 + 512;
        var x1 = t1 + t2 + 512;
        var x2 = t1 - t2 + 512;
        t0 = p[ptr + 56];
        t1 = p[ptr + 40];
        t2 = p[ptr + 24];
        t3 = p[ptr + 8];
        p3 = t0 + t2;
        var p4 = t1 + t3;
        p1 = t0 + t3;
        p2 = t1 + t2;
        var p5 = (p3 + p4) * 4816;
        t0 *= 1223;
        t1 *= 8410;
        t2 *= 12586;
        t3 *= 6149;
        p1 = p5 + p1 * -3685;
        p2 = p5 + p2 * -10497;
        p3 = p3 * -8034;
        p4 = p4 * -1597;
        t3 += p1 + p4;
        t2 += p2 + p3;
        t1 += p2 + p4;
        t0 += p1 + p3;
        p[ptr] = x0 + t3 >> 10;
        p[ptr + 8] = x1 + t2 >> 10;
        p[ptr + 16] = x2 + t1 >> 10;
        p[ptr + 24] = x3 + t0 >> 10;
        p[ptr + 32] = x3 - t0 >> 10;
        p[ptr + 40] = x2 - t1 >> 10;
        p[ptr + 48] = x1 - t2 >> 10;
        p[ptr + 56] = x0 - t3 >> 10;
      }
      var SCALE_BITS = 512 + 65536 + (128 << 17);
      var pos = 0;
      for (var rowStart = 0;rowStart < 64; rowStart += 8) {
        p2 = p[rowStart + 2];
        p3 = p[rowStart + 6];
        p1 = (p2 + p3) * 2217;
        t2 = p1 + p3 * -7567;
        t3 = p1 + p2 * 3135;
        p2 = p[rowStart];
        p3 = p[rowStart + 4];
        t0 = p2 + p3 << 12;
        t1 = p2 - p3 << 12;
        x0 = t0 + t3 + SCALE_BITS;
        x3 = t0 - t3 + SCALE_BITS;
        x1 = t1 + t2 + SCALE_BITS;
        x2 = t1 - t2 + SCALE_BITS;
        t0 = p[rowStart + 7];
        t1 = p[rowStart + 5];
        t2 = p[rowStart + 3];
        t3 = p[rowStart + 1];
        p3 = t0 + t2;
        p4 = t1 + t3;
        p1 = t0 + t3;
        p2 = t1 + t2;
        p5 = (p3 + p4) * 4816;
        t0 *= 1223;
        t1 *= 8410;
        t2 *= 12586;
        t3 *= 6149;
        p1 = p5 + p1 * -3685;
        p2 = p5 + p2 * -10497;
        p3 = p3 * -8034;
        p4 = p4 * -1597;
        t3 += p1 + p4;
        t2 += p2 + p3;
        t1 += p2 + p4;
        t0 += p1 + p3;
        var cl = function(a) {
          return Math.max(0, Math.min(255, a));
        };
        dataOut[pos + 0] = cl(x0 + t3 >> 17);
        dataOut[pos + 1] = cl(x1 + t2 >> 17);
        dataOut[pos + 2] = cl(x2 + t1 >> 17);
        dataOut[pos + 3] = cl(x3 + t0 >> 17);
        dataOut[pos + 4] = cl(x3 - t0 >> 17);
        dataOut[pos + 5] = cl(x2 - t1 >> 17);
        dataOut[pos + 6] = cl(x1 - t2 >> 17);
        dataOut[pos + 7] = cl(x0 - t3 >> 17);
        pos += 8;
      }
    }
    requestMemoryAllocation(samplesPerLine * blocksPerColumn * 8);
    var i, j;
    for (var blockRow = 0;blockRow < blocksPerColumn; blockRow++) {
      var scanLine = blockRow << 3;
      for (i = 0;i < 8; i++)
        lines.push(new Int16Array(samplesPerLine));
      for (var blockCol = 0;blockCol < blocksPerLine; blockCol++) {
        quantizeAndInverse(component.blocks[blockRow][blockCol], r, R);
        var offset = 0, sample = blockCol << 3;
        for (j = 0;j < 8; j++) {
          var line = lines[scanLine + j];
          for (i = 0;i < 8; i++)
            line[sample + i] = r[offset++];
        }
      }
    }
    return lines;
  }
  function clampTo8bit(a) {
    return a < 0 ? 0 : a > 255 ? 255 : a;
  }
  constructor.prototype = {
    load: function load(path) {
      var xhr = new XMLHttpRequest;
      xhr.open("GET", path, true);
      xhr.responseType = "arraybuffer";
      xhr.onload = function() {
        var data = new Uint8Array(xhr.response || xhr.mozResponseArrayBuffer);
        this.parse(data);
        if (this.onload)
          this.onload();
      }.bind(this);
      xhr.send(null);
    },
    parse: function parse(data) {
      var maxResolutionInPixels = this.opts.maxResolutionInMP * 1000 * 1000;
      var offset = 0, length = data.length;
      function readUint16() {
        var value = data[offset] << 8 | data[offset + 1];
        offset += 2;
        return value;
      }
      function readDataBlock() {
        var length = readUint16();
        var array = data.subarray(offset, offset + length - 2);
        offset += array.length;
        return array;
      }
      function prepareComponents(frame) {
        var maxH = 1, maxV = 1;
        var component, componentId;
        for (componentId in frame.components) {
          if (frame.components.hasOwnProperty(componentId)) {
            component = frame.components[componentId];
            if (maxH < component.h)
              maxH = component.h;
            if (maxV < component.v)
              maxV = component.v;
          }
        }
        var mcusPerLine = Math.ceil(frame.samplesPerLine / 8 / maxH);
        var mcusPerColumn = Math.ceil(frame.scanLines / 8 / maxV);
        for (componentId in frame.components) {
          if (frame.components.hasOwnProperty(componentId)) {
            component = frame.components[componentId];
            var blocksPerLine = Math.ceil(Math.ceil(frame.samplesPerLine / 8) * component.h / maxH);
            var blocksPerColumn = Math.ceil(Math.ceil(frame.scanLines / 8) * component.v / maxV);
            var blocksPerLineForMcu = mcusPerLine * component.h;
            var blocksPerColumnForMcu = mcusPerColumn * component.v;
            var blocksToAllocate = blocksPerColumnForMcu * blocksPerLineForMcu;
            var blocks = [];
            requestMemoryAllocation(blocksToAllocate * 256);
            for (var i = 0;i < blocksPerColumnForMcu; i++) {
              var row = [];
              for (var j = 0;j < blocksPerLineForMcu; j++)
                row.push(new Int32Array(64));
              blocks.push(row);
            }
            component.blocksPerLine = blocksPerLine;
            component.blocksPerColumn = blocksPerColumn;
            component.blocks = blocks;
          }
        }
        frame.maxH = maxH;
        frame.maxV = maxV;
        frame.mcusPerLine = mcusPerLine;
        frame.mcusPerColumn = mcusPerColumn;
      }
      var jfif = null;
      var adobe = null;
      var pixels = null;
      var frame, resetInterval;
      var quantizationTables = [], frames = [];
      var huffmanTablesAC = [], huffmanTablesDC = [];
      var fileMarker = readUint16();
      var malformedDataOffset = -1;
      this.comments = [];
      if (fileMarker != 65496) {
        throw new Error("SOI not found");
      }
      fileMarker = readUint16();
      while (fileMarker != 65497) {
        var i, j, l;
        switch (fileMarker) {
          case 65280:
            break;
          case 65504:
          case 65505:
          case 65506:
          case 65507:
          case 65508:
          case 65509:
          case 65510:
          case 65511:
          case 65512:
          case 65513:
          case 65514:
          case 65515:
          case 65516:
          case 65517:
          case 65518:
          case 65519:
          case 65534:
            var appData = readDataBlock();
            if (fileMarker === 65534) {
              var comment = String.fromCharCode.apply(null, appData);
              this.comments.push(comment);
            }
            if (fileMarker === 65504) {
              if (appData[0] === 74 && appData[1] === 70 && appData[2] === 73 && appData[3] === 70 && appData[4] === 0) {
                jfif = {
                  version: { major: appData[5], minor: appData[6] },
                  densityUnits: appData[7],
                  xDensity: appData[8] << 8 | appData[9],
                  yDensity: appData[10] << 8 | appData[11],
                  thumbWidth: appData[12],
                  thumbHeight: appData[13],
                  thumbData: appData.subarray(14, 14 + 3 * appData[12] * appData[13])
                };
              }
            }
            if (fileMarker === 65505) {
              if (appData[0] === 69 && appData[1] === 120 && appData[2] === 105 && appData[3] === 102 && appData[4] === 0) {
                this.exifBuffer = appData.subarray(5, appData.length);
              }
            }
            if (fileMarker === 65518) {
              if (appData[0] === 65 && appData[1] === 100 && appData[2] === 111 && appData[3] === 98 && appData[4] === 101 && appData[5] === 0) {
                adobe = {
                  version: appData[6],
                  flags0: appData[7] << 8 | appData[8],
                  flags1: appData[9] << 8 | appData[10],
                  transformCode: appData[11]
                };
              }
            }
            break;
          case 65499:
            var quantizationTablesLength = readUint16();
            var quantizationTablesEnd = quantizationTablesLength + offset - 2;
            while (offset < quantizationTablesEnd) {
              var quantizationTableSpec = data[offset++];
              requestMemoryAllocation(64 * 4);
              var tableData = new Int32Array(64);
              if (quantizationTableSpec >> 4 === 0) {
                for (j = 0;j < 64; j++) {
                  var z = dctZigZag[j];
                  tableData[z] = data[offset++];
                }
              } else if (quantizationTableSpec >> 4 === 1) {
                for (j = 0;j < 64; j++) {
                  var z = dctZigZag[j];
                  tableData[z] = readUint16();
                }
              } else
                throw new Error("DQT: invalid table spec");
              quantizationTables[quantizationTableSpec & 15] = tableData;
            }
            break;
          case 65472:
          case 65473:
          case 65474:
            readUint16();
            frame = {};
            frame.extended = fileMarker === 65473;
            frame.progressive = fileMarker === 65474;
            frame.precision = data[offset++];
            frame.scanLines = readUint16();
            frame.samplesPerLine = readUint16();
            frame.components = {};
            frame.componentsOrder = [];
            var pixelsInFrame = frame.scanLines * frame.samplesPerLine;
            if (pixelsInFrame > maxResolutionInPixels) {
              var exceededAmount = Math.ceil((pixelsInFrame - maxResolutionInPixels) / 1e6);
              throw new Error(`maxResolutionInMP limit exceeded by ${exceededAmount}MP`);
            }
            var componentsCount = data[offset++], componentId;
            var maxH = 0, maxV = 0;
            for (i = 0;i < componentsCount; i++) {
              componentId = data[offset];
              var h = data[offset + 1] >> 4;
              var v = data[offset + 1] & 15;
              var qId = data[offset + 2];
              if (h <= 0 || v <= 0) {
                throw new Error("Invalid sampling factor, expected values above 0");
              }
              frame.componentsOrder.push(componentId);
              frame.components[componentId] = {
                h,
                v,
                quantizationIdx: qId
              };
              offset += 3;
            }
            prepareComponents(frame);
            frames.push(frame);
            break;
          case 65476:
            var huffmanLength = readUint16();
            for (i = 2;i < huffmanLength; ) {
              var huffmanTableSpec = data[offset++];
              var codeLengths = new Uint8Array(16);
              var codeLengthSum = 0;
              for (j = 0;j < 16; j++, offset++) {
                codeLengthSum += codeLengths[j] = data[offset];
              }
              requestMemoryAllocation(16 + codeLengthSum);
              var huffmanValues = new Uint8Array(codeLengthSum);
              for (j = 0;j < codeLengthSum; j++, offset++)
                huffmanValues[j] = data[offset];
              i += 17 + codeLengthSum;
              (huffmanTableSpec >> 4 === 0 ? huffmanTablesDC : huffmanTablesAC)[huffmanTableSpec & 15] = buildHuffmanTable(codeLengths, huffmanValues);
            }
            break;
          case 65501:
            readUint16();
            resetInterval = readUint16();
            break;
          case 65500:
            readUint16();
            readUint16();
            break;
          case 65498:
            var scanLength = readUint16();
            var selectorsCount = data[offset++];
            var components = [], component;
            for (i = 0;i < selectorsCount; i++) {
              component = frame.components[data[offset++]];
              var tableSpec = data[offset++];
              component.huffmanTableDC = huffmanTablesDC[tableSpec >> 4];
              component.huffmanTableAC = huffmanTablesAC[tableSpec & 15];
              components.push(component);
            }
            var spectralStart = data[offset++];
            var spectralEnd = data[offset++];
            var successiveApproximation = data[offset++];
            var processed = decodeScan(data, offset, frame, components, resetInterval, spectralStart, spectralEnd, successiveApproximation >> 4, successiveApproximation & 15, this.opts);
            offset += processed;
            break;
          case 65535:
            if (data[offset] !== 255) {
              offset--;
            }
            break;
          default:
            if (data[offset - 3] == 255 && data[offset - 2] >= 192 && data[offset - 2] <= 254) {
              offset -= 3;
              break;
            } else if (fileMarker === 224 || fileMarker == 225) {
              if (malformedDataOffset !== -1) {
                throw new Error(`first unknown JPEG marker at offset ${malformedDataOffset.toString(16)}, second unknown JPEG marker ${fileMarker.toString(16)} at offset ${(offset - 1).toString(16)}`);
              }
              malformedDataOffset = offset - 1;
              const nextOffset = readUint16();
              if (data[offset + nextOffset - 2] === 255) {
                offset += nextOffset - 2;
                break;
              }
            }
            throw new Error("unknown JPEG marker " + fileMarker.toString(16));
        }
        fileMarker = readUint16();
      }
      if (frames.length != 1)
        throw new Error("only single frame JPEGs supported");
      for (var i = 0;i < frames.length; i++) {
        var cp = frames[i].components;
        for (var j in cp) {
          cp[j].quantizationTable = quantizationTables[cp[j].quantizationIdx];
          delete cp[j].quantizationIdx;
        }
      }
      this.width = frame.samplesPerLine;
      this.height = frame.scanLines;
      this.jfif = jfif;
      this.adobe = adobe;
      this.components = [];
      for (var i = 0;i < frame.componentsOrder.length; i++) {
        var component = frame.components[frame.componentsOrder[i]];
        this.components.push({
          lines: buildComponentData(frame, component),
          scaleX: component.h / frame.maxH,
          scaleY: component.v / frame.maxV
        });
      }
    },
    getUpsampledLines: function(component, frame) {
      var scaleX = Math.round(1 / component.scaleX), scaleY = Math.round(1 / component.scaleY);
      var srcLines = component.lines;
      var inH = srcLines.length, inW = srcLines[0].length;
      var lines = srcLines;
      if (scaleY === 2 || scaleY === 4) {
        var outH = inH * scaleY;
        var vLines = [];
        if (scaleY === 2) {
          for (var y = 0;y < inH; y++) {
            var cur = srcLines[y];
            var prev = srcLines[Math.max(0, y - 1)];
            var next = srcLines[Math.min(inH - 1, y + 1)];
            var top = new Int16Array(inW);
            var bot = new Int16Array(inW);
            for (var x = 0;x < inW; x++) {
              top[x] = 3 * cur[x] + prev[x] + 2 >> 2;
              bot[x] = 3 * cur[x] + next[x] + 2 >> 2;
            }
            vLines.push(top, bot);
          }
        } else {
          for (var y = 0;y < inH; y++) {
            var cur = srcLines[y];
            for (var r = 0;r < scaleY; r++)
              vLines.push(cur);
          }
        }
        lines = vLines;
        inH = outH;
      }
      if (scaleX === 2 || scaleX === 4) {
        var outW = inW * scaleX;
        var hLines = [];
        for (var y = 0;y < inH; y++) {
          var inp = lines[y];
          var out = new Int16Array(outW);
          if (scaleX === 2) {
            if (inW === 1) {
              out[0] = inp[0];
              out[1] = inp[0];
            } else {
              out[0] = inp[0];
              out[1] = inp[0] * 3 + inp[1] + 2 >> 2;
              for (var i = 1;i < inW - 1; i++) {
                var sample = 3 * inp[i] + 2;
                out[i * 2] = sample + inp[i - 1] >> 2;
                out[i * 2 + 1] = sample + inp[i + 1] >> 2;
              }
              out[outW - 2] = 3 * inp[inW - 2] + inp[inW - 1] + 2 >> 2;
              out[outW - 1] = inp[inW - 1];
            }
          } else {
            for (var i = 0;i < inW; i++)
              for (var k = 0;k < scaleX; k++)
                out[i * scaleX + k] = inp[i];
          }
          hLines.push(out);
        }
        lines = hLines;
      }
      return lines;
    },
    getData: function getData(width, height) {
      this.upsampled = this.upsampled || [];
      for (var ci = 0;ci < this.components.length; ci++) {
        if (!this.upsampled[ci])
          this.upsampled[ci] = this.getUpsampledLines(this.components[ci], {});
      }
      var c1 = this.upsampled[0], c2 = this.upsampled[1], c3 = this.upsampled[2], c4 = this.upsampled[3];
      var outChannels = this.components.length === 4 ? 3 : this.components.length;
      var data = new Uint8Array(width * height * outChannels);
      var offset = 0;
      if (this.components.length === 1) {
        for (var y = 0;y < height; y++) {
          var line = c1[y] || c1[c1.length - 1];
          for (var x = 0;x < width; x++)
            data[offset++] = line[x] || 0;
        }
        return data;
      }
      var colorTransform = true;
      if (this.adobe && this.adobe.transformCode)
        colorTransform = true;
      else if (typeof this.opts.colorTransform !== "undefined")
        colorTransform = !!this.opts.colorTransform;
      if (this.components.length === 3) {
        for (y = 0;y < height; y++) {
          var yl = c1[y] || c1[c1.length - 1];
          var cbl = c2[y] || c2[c2.length - 1];
          var crl = c3[y] || c3[c3.length - 1];
          for (x = 0;x < width; x++) {
            if (!colorTransform) {
              data[offset++] = yl[x] || 0;
              data[offset++] = cbl[x] || 0;
              data[offset++] = crl[x] || 0;
            } else {
              var Y = yl[x] || 0, Cb = cbl[x] || 0, Cr = crl[x] || 0;
              var cr = Cr - 128, cb = Cb - 128;
              var y0 = Y * 16384 + 8191;
              var R = y0 + cr * 22970 >> 14;
              var G = y0 + cr * -11700 + cb * -5638 >> 14;
              var B = y0 + cb * 29032 >> 14;
              data[offset++] = R < 0 ? 0 : R > 255 ? 255 : R;
              data[offset++] = G < 0 ? 0 : G > 255 ? 255 : G;
              data[offset++] = B < 0 ? 0 : B > 255 ? 255 : B;
            }
          }
        }
        return data;
      }
      if (this.components.length === 4) {
        var mul = function(a, b) {
          var t = a * b + 128;
          return t + (t >> 8) >> 8 & 255;
        };
        var ycck = !!(this.adobe && this.adobe.transformCode === 2);
        for (y = 0;y < height; y++) {
          for (x = 0;x < width; x++) {
            var C4 = c1[y][x], M4 = c2[y][x], Y4 = c3[y][x], K4 = c4[y][x];
            if (!ycck) {
              data[offset++] = mul(C4, K4);
              data[offset++] = mul(M4, K4);
              data[offset++] = mul(Y4, K4);
            } else {
              var cr4 = M4 - 128, cb4 = Y4 - 128;
              var y04 = C4 * 16384 + 8191;
              var R4 = y04 + cr4 * 22970 >> 14;
              var G4 = y04 + cr4 * -11700 + cb4 * -5638 >> 14;
              var B4 = y04 + cb4 * 29032 >> 14;
              R4 = R4 < 0 ? 0 : R4 > 255 ? 255 : R4;
              G4 = G4 < 0 ? 0 : G4 > 255 ? 255 : G4;
              B4 = B4 < 0 ? 0 : B4 > 255 ? 255 : B4;
              data[offset++] = mul(255 - R4, K4);
              data[offset++] = mul(255 - G4, K4);
              data[offset++] = mul(255 - B4, K4);
            }
          }
        }
        return data;
      }
      throw new Error("Unsupported color mode");
    },
    copyToImageData: function copyToImageData(imageData, formatAsRGBA) {
      var { width, height } = imageData;
      var imageDataArray = imageData.data;
      var data = this.getData(width, height);
      var i = 0, j = 0, x, y;
      var Y, K, C, M, R, G, B;
      switch (this.components.length) {
        case 1:
          for (y = 0;y < height; y++) {
            for (x = 0;x < width; x++) {
              Y = data[i++];
              imageDataArray[j++] = Y;
              imageDataArray[j++] = Y;
              imageDataArray[j++] = Y;
              if (formatAsRGBA) {
                imageDataArray[j++] = 255;
              }
            }
          }
          break;
        case 3:
          for (y = 0;y < height; y++) {
            for (x = 0;x < width; x++) {
              R = data[i++];
              G = data[i++];
              B = data[i++];
              imageDataArray[j++] = R;
              imageDataArray[j++] = G;
              imageDataArray[j++] = B;
              if (formatAsRGBA) {
                imageDataArray[j++] = 255;
              }
            }
          }
          break;
        case 4:
          for (y = 0;y < height; y++) {
            for (x = 0;x < width; x++) {
              R = data[i++];
              G = data[i++];
              B = data[i++];
              imageDataArray[j++] = R;
              imageDataArray[j++] = G;
              imageDataArray[j++] = B;
              if (formatAsRGBA) {
                imageDataArray[j++] = 255;
              }
            }
          }
          break;
        default:
          throw new Error("Unsupported color mode");
      }
    }
  };
  var totalBytesAllocated = 0;
  var maxMemoryUsageBytes = 0;
  function requestMemoryAllocation(increaseAmount = 0) {
    var totalMemoryImpactBytes = totalBytesAllocated + increaseAmount;
    if (totalMemoryImpactBytes > maxMemoryUsageBytes) {
      var exceededAmount = Math.ceil((totalMemoryImpactBytes - maxMemoryUsageBytes) / 1024 / 1024);
      throw new Error(`maxMemoryUsageInMB limit exceeded by at least ${exceededAmount}MB`);
    }
    totalBytesAllocated = totalMemoryImpactBytes;
  }
  constructor.resetMaxMemoryUsage = function(maxMemoryUsageBytes_) {
    totalBytesAllocated = 0;
    maxMemoryUsageBytes = maxMemoryUsageBytes_;
  };
  constructor.getBytesAllocated = function() {
    return totalBytesAllocated;
  };
  constructor.requestMemoryAllocation = requestMemoryAllocation;
  return constructor;
}();
function decodeJpeg(jpegData) {
  const opts = {
    colorTransform: undefined,
    useTArray: true,
    formatAsRGBA: true,
    tolerantDecoding: true,
    maxResolutionInMP: 100,
    maxMemoryUsageInMB: 1024
  };
  const decoder = new JpegImage;
  decoder.opts = opts;
  JpegImage.resetMaxMemoryUsage(opts.maxMemoryUsageInMB * 1024 * 1024);
  decoder.parse(new Uint8Array(jpegData));
  const width = decoder.width;
  const height = decoder.height;
  const rgba = {
    width,
    height,
    data: new Uint8Array(width * height * 4)
  };
  decoder.copyToImageData(rgba, true);
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0;i < width * height; i++) {
    rgb[i * 3] = rgba.data[i * 4];
    rgb[i * 3 + 1] = rgba.data[i * 4 + 1];
    rgb[i * 3 + 2] = rgba.data[i * 4 + 2];
  }
  return { width, height, data: rgb };
}

// src/core/webp.ts
init_decode4();
async function decodeWebp(bytes) {
  const result = await decode(bytes, { thread: false }).image();
  if (result.status !== "success") {
    const err = result.error;
    throw new Error(`failed to decode webp: ${err?.message ?? err?.kind ?? "unknown error"}`);
  }
  const { width, height, data } = result.data;
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0;i < width * height; i++) {
    rgb[i * 3] = data[i * 4];
    rgb[i * 3 + 1] = data[i * 4 + 1];
    rgb[i * 3 + 2] = data[i * 4 + 2];
  }
  return { width, height, data: rgb };
}

// src/app/morph_sim.ts
var F32_PERSONAL_SPACE = f32(0.95);
var F32_MAX_VELOCITY = f32(6);
var F32_ALIGNMENT_FACTOR = f32(0.8);
var F32_097 = f32(0.97);
var F32_01 = f32(0.1);
var F32_05 = f32(0.5);
var F32_EPSILON = 2 ** -23;
function rustMaxF32(a, b) {
  if (Number.isNaN(a))
    return b;
  if (Number.isNaN(b))
    return a;
  return a > b ? a : b;
}
function factorCurve(x) {
  const x2 = f32(x * x);
  const x3 = f32(x2 * x);
  return f32(x3 < 1000 ? x3 : 1000);
}

class CellBody {
  srcx;
  srcy;
  dstx;
  dsty;
  velx;
  vely;
  accx;
  accy;
  dst_force;
  age;
  stroke_id;
  constructor(srcx = 0, srcy = 0, dstx = 0, dsty = 0, dstForce = 0) {
    this.srcx = srcx;
    this.srcy = srcy;
    this.dstx = dstx;
    this.dsty = dsty;
    this.velx = 0;
    this.vely = 0;
    this.accx = 0;
    this.accy = 0;
    this.dst_force = dstForce;
    this.age = 0;
    this.stroke_id = 0;
  }
  update(pos) {
    this.velx = f32(this.velx + this.accx);
    this.vely = f32(this.vely + this.accy);
    this.accx = 0;
    this.accy = 0;
    this.velx = f32(this.velx * F32_097);
    this.vely = f32(this.vely * F32_097);
    pos.x = f32(pos.x + clamp(this.velx, -F32_MAX_VELOCITY, F32_MAX_VELOCITY));
    pos.y = f32(pos.y + clamp(this.vely, -F32_MAX_VELOCITY, F32_MAX_VELOCITY));
    this.age += 1;
  }
  applyDstForce(pos, sidelen) {
    const elapsed = f32(f32(this.age) / f32(60));
    const factor = this.dst_force === 0 ? f32(0.1) : factorCurve(f32(elapsed * this.dst_force));
    const dx = f32(this.dstx - pos.x);
    const dy = f32(this.dsty - pos.y);
    const dist = f32(Math.sqrt(f32(f32(dx * dx) + f32(dy * dy))));
    let t = f32(dx * dist);
    t = f32(t * factor);
    t = f32(t / sidelen);
    this.accx = f32(this.accx + t);
    let ty = f32(dy * dist);
    ty = f32(ty * factor);
    ty = f32(ty / sidelen);
    this.accy = f32(this.accy + ty);
  }
  applyNeighbourForce(pos, other, pixelSize) {
    const dx = f32(other.x - pos.x);
    const dy = f32(other.y - pos.y);
    const dist = f32(Math.sqrt(f32(f32(dx * dx) + f32(dy * dy))));
    const personalSpace = f32(pixelSize * F32_PERSONAL_SPACE);
    const invDist = f32(1 / dist);
    const diff = f32(personalSpace - dist);
    let weight = f32(f32(invDist * diff) / personalSpace);
    if (dist > 0 && dist < personalSpace) {
      this.accx = f32(this.accx - f32(dx * weight));
      this.accy = f32(this.accy - f32(dy * weight));
    } else if (Math.abs(dist) < F32_EPSILON) {
      const xbits = f32bits(pos.x);
      const ybits = f32bits(pos.y);
      const seed = BigInt(xbits) | BigInt(ybits) << 32n;
      const rng = Rand.withSeed(seed);
      const r1 = rng.genF32Range01();
      const r2 = rng.genF32Range01();
      this.accx = f32(this.accx + f32(f32(r1 - F32_05) * F32_01));
      this.accy = f32(this.accy + f32(f32(r2 - F32_05) * F32_01));
    }
    weight = rustMaxF32(weight, 0);
    return weight;
  }
  applyWallForce(pos, sidelen, pixelSize) {
    const personalSpace = f32(f32(pixelSize * F32_PERSONAL_SPACE) * F32_05);
    if (pos.x < personalSpace) {
      this.accx = f32(this.accx + f32(f32(personalSpace - pos.x) / personalSpace));
    } else if (pos.x > f32(sidelen - personalSpace)) {
      this.accx = f32(this.accx - f32(f32(pos.x - f32(sidelen - personalSpace)) / personalSpace));
    }
    if (pos.y < personalSpace) {
      this.accy = f32(this.accy + f32(f32(personalSpace - pos.y) / personalSpace));
    } else if (pos.y > f32(sidelen - personalSpace)) {
      this.accy = f32(this.accy - f32(f32(pos.y - f32(sidelen - personalSpace)) / personalSpace));
    }
  }
  applyStrokeAttraction(i, other, weight) {
    const dx = f32(other.x - i.x);
    const dy = f32(other.y - i.y);
    let t = f32(dx * weight);
    t = f32(t * F32_ALIGNMENT_FACTOR);
    this.accx = f32(this.accx + t);
    let ty = f32(dy * weight);
    ty = f32(ty * F32_ALIGNMENT_FACTOR);
    this.accy = f32(this.accy + ty);
  }
}
function initColors(sidelen, source) {
  const width = source.width;
  const height = source.height;
  if (width !== height)
    throw new Error("source image must be square");
  const seeds = [];
  const colors = [];
  const seedsN = width * height;
  const pixelsize = f32(f32(sidelen) / f32(width));
  for (let y = 0;y < width; y++) {
    for (let x = 0;x < width; x++) {
      const p = (y * width + x) * 3;
      seeds.push({
        x: f32(f32(f32(x) + 0.5) * pixelsize),
        y: f32(f32(f32(y) + 0.5) * pixelsize)
      });
      colors.push({
        rgba: [
          f32(f32(source.data[p]) / f32(255)),
          f32(f32(source.data[p + 1]) / f32(255)),
          f32(f32(source.data[p + 2]) / f32(255)),
          1
        ]
      });
    }
  }
  return [seeds, colors, seedsN];
}

class Sim {
  cells;
  name;
  reversed;
  gridCounts = null;
  gridCursor = null;
  gridItems = null;
  gridIndex = null;
  constructor(name) {
    this.cells = [];
    this.name = name;
    this.reversed = false;
  }
  switch() {
    for (const cell of this.cells) {
      const sx = cell.srcx;
      cell.srcx = cell.dstx;
      cell.dstx = sx;
      const sy = cell.srcy;
      cell.srcy = cell.dsty;
      cell.dsty = sy;
      cell.age = 0;
    }
    this.reversed = !this.reversed;
  }
  update(positions, sidelen) {
    if (this.cells.length === 0)
      return;
    const n = this.cells.length;
    const gridSize = f32(Math.sqrt(n));
    const pixelSize = f32(f32(sidelen) / gridSize);
    const gridSizeUsize = toU32(gridSize);
    const gridCells = gridSizeUsize * gridSizeUsize;
    const maxCellCoord = f32(gridSize - 1);
    if (!this.gridCounts || this.gridItems?.length !== n) {
      this.gridCounts = new Int32Array(gridCells + 1);
      this.gridCursor = new Int32Array(gridCells);
      this.gridItems = new Int32Array(n);
      this.gridIndex = new Int32Array(n);
    }
    const counts = this.gridCounts;
    const cursor = this.gridCursor;
    const items = this.gridItems;
    const gridIndex = this.gridIndex;
    counts.fill(0);
    for (let i = 0;i < n; i++) {
      const p = positions[i];
      const x = f32(p.x / pixelSize);
      const y = f32(p.y / pixelSize);
      const yClamp = clamp(f32(Math.floor(y)), 0, maxCellCoord);
      const xClamp = clamp(f32(Math.floor(x)), 0, maxCellCoord);
      const index = toU32(f32(yClamp * gridSize)) + toU32(xClamp);
      gridIndex[i] = index;
      counts[index + 1]++;
    }
    for (let c = 1;c <= gridCells; c++)
      counts[c] += counts[c - 1];
    cursor.set(counts.subarray(0, gridCells));
    for (let i = 0;i < n; i++) {
      const index = gridIndex[i];
      items[cursor[index]++] = i;
    }
    const sidelenF = f32(sidelen);
    for (let i = 0;i < this.cells.length; i++) {
      const cell = this.cells[i];
      cell.applyWallForce(positions[i], sidelenF, pixelSize);
      cell.applyDstForce(positions[i], sidelenF);
    }
    for (let i = 0;i < this.cells.length; i++) {
      const pos = positions[i];
      const col = toU32(f32(pos.x / pixelSize));
      const row = toU32(f32(pos.y / pixelSize));
      let avgX = 0;
      let avgY = 0;
      let count = 0;
      for (let dy = 0;dy <= 2; dy++) {
        for (let dx = 0;dx <= 2; dx++) {
          if (col + dx === 0 || row + dy === 0 || col + dx >= gridSizeUsize || row + dy >= gridSizeUsize) {
            continue;
          }
          const ncol = col + dx - 1;
          const nrow = row + dy - 1;
          const nindex = nrow * gridSizeUsize + ncol;
          const start = counts[nindex];
          const end = counts[nindex + 1];
          for (let k = start;k < end; k++) {
            const other = items[k];
            if (other === i)
              continue;
            const otherCell = positions[other];
            const weight = this.cells[i].applyNeighbourForce(pos, otherCell, pixelSize);
            if (this.cells[i].stroke_id === this.cells[other].stroke_id) {
              this.cells[i].applyStrokeAttraction(pos, otherCell, weight);
            }
            avgX = f32(avgX + f32(this.cells[other].velx * weight));
            avgY = f32(avgY + f32(this.cells[other].vely * weight));
            count = f32(count + weight);
          }
        }
      }
      if (count > 0) {
        avgX = f32(avgX / count);
        avgY = f32(avgY / count);
        const diffX = f32(avgX - this.cells[i].velx);
        const diffY = f32(avgY - this.cells[i].vely);
        this.cells[i].accx = f32(this.cells[i].accx + f32(diffX * F32_ALIGNMENT_FACTOR));
        this.cells[i].accy = f32(this.cells[i].accy + f32(diffY * F32_ALIGNMENT_FACTOR));
      }
    }
    for (let i = 0;i < this.cells.length; i++) {
      this.cells[i].update(positions[i]);
    }
  }
  setAssignments(assignments, sidelen) {
    const width = f32(Math.sqrt(this.cells.length));
    const widthUsize = toU32(width);
    const pixelsize = f32(f32(sidelen) / width);
    for (let dstIdx = 0;dstIdx < assignments.length; dstIdx++) {
      const srcIdx = assignments[dstIdx];
      const srcX = srcIdx % widthUsize;
      const srcY = srcIdx / widthUsize | 0;
      const dstX = dstIdx % widthUsize;
      const dstY = dstIdx / widthUsize | 0;
      const prev = this.cells[srcIdx];
      const cell = new CellBody(f32(f32(f32(srcX) + 0.5) * pixelsize), f32(f32(f32(srcY) + 0.5) * pixelsize), f32(f32(f32(dstX) + 0.5) * pixelsize), f32(f32(f32(dstY) + 0.5) * pixelsize), prev.dst_force);
      cell.age = prev.age;
      cell.stroke_id = prev.stroke_id;
      this.cells[srcIdx] = cell;
    }
  }
  preparePlay(positions, reverse) {
    if (this.reversed === reverse) {
      for (let i = 0;i < this.cells.length; i++) {
        positions[i].x = this.cells[i].srcx;
        positions[i].y = this.cells[i].srcy;
        this.cells[i].age = 0;
      }
    } else {
      for (let i = 0;i < this.cells.length; i++) {
        positions[i].x = this.cells[i].dstx;
        positions[i].y = this.cells[i].dsty;
      }
      this.switch();
    }
  }
}
function initImage(sidelen, source) {
  const img = {
    width: source.inner.width,
    height: source.inner.height,
    data: source.inner.source_img
  };
  const [seeds, colors, seedsN] = initColors(sidelen, img);
  const sim = new Sim(source.inner.name);
  sim.cells = Array.from({ length: seedsN }, () => new CellBody);
  sim.setAssignments(source.assignments, sidelen);
  for (const cell of sim.cells)
    cell.dst_force = f32(0.13);
  return [seedsN, seeds, colors, sim];
}

// src/app/gif_recorder.ts
var CHANNELS = 4;
var RADIUS_DEC = 30;
var ALPHA_BIASSHIFT = 10;
var INIT_ALPHA = 1 << ALPHA_BIASSHIFT;
var GAMMA = 1024;
var BETA = 1 / GAMMA;
var BETAGAMMA = BETA * GAMMA;
var PRIMES = [499, 491, 478, 503];
function colorClamp(a) {
  return a < 0 ? 0 : a > 255 ? 255 : a;
}

class NeuQuant {
  network;
  colormap;
  netindex;
  bias;
  freq;
  samplefac;
  netsize;
  constructor(samplefac, netsize, pixels) {
    this.netsize = netsize;
    this.samplefac = samplefac;
    this.network = [];
    this.colormap = [];
    this.netindex = new Array(256).fill(0);
    this.bias = [];
    this.freq = [];
    this.init(pixels);
  }
  init(pixels) {
    const freqInit = 1 / this.netsize;
    for (let i = 0;i < this.netsize; i++) {
      const tmp = i * 256 / this.netsize;
      const a = i < 16 ? i * 16 : 255;
      this.network.push({ r: tmp, g: tmp, b: tmp, a });
      this.colormap.push({ r: 0, g: 0, b: 0, a: 255 });
      this.freq.push(freqInit);
      this.bias.push(0);
    }
    this.learn(pixels);
    this.buildColormap();
    this.buildNetindex();
  }
  contest(b, g, r, a) {
    let bestd = Number.MAX_VALUE;
    let bestbiasd = bestd;
    let bestpos = -1;
    let bestbiaspos = bestpos;
    for (let i = 0;i < this.netsize; i++) {
      const bestbiasdBiased = bestbiasd + this.bias[i];
      let dist;
      const n = this.network[i];
      dist = Math.abs(n.b - b);
      dist += Math.abs(n.r - r);
      if (dist < bestd || dist < bestbiasdBiased) {
        dist += Math.abs(n.g - g);
        dist += Math.abs(n.a - a);
        if (dist < bestd) {
          bestd = dist;
          bestpos = i;
        }
        const biasdist = dist - this.bias[i];
        if (biasdist < bestbiasd) {
          bestbiasd = biasdist;
          bestbiaspos = i;
        }
      }
      this.freq[i] -= BETA * this.freq[i];
      this.bias[i] += BETAGAMMA * this.freq[i];
    }
    this.freq[bestpos] += BETA;
    this.bias[bestpos] -= BETAGAMMA;
    return bestbiaspos;
  }
  salterSingle(alpha, i, quad) {
    const n = this.network[i];
    n.b -= alpha * (n.b - quad.b);
    n.g -= alpha * (n.g - quad.g);
    n.r -= alpha * (n.r - quad.r);
    n.a -= alpha * (n.a - quad.a);
  }
  alterNeighbour(alpha, rad, i, quad) {
    const lo = Math.max(i - rad, 0);
    const hi = Math.min(i + rad, this.netsize);
    let j = i + 1;
    let k = i - 1;
    let q = 0;
    const radSq = rad * rad;
    while (j < hi || k > lo) {
      const a = alpha * (radSq - q * q) / radSq;
      q += 1;
      if (j < hi) {
        const p = this.network[j];
        p.b -= a * (p.b - quad.b);
        p.g -= a * (p.g - quad.g);
        p.r -= a * (p.r - quad.r);
        p.a -= a * (p.a - quad.a);
        j += 1;
      }
      if (k > lo) {
        const p = this.network[k];
        p.b -= a * (p.b - quad.b);
        p.g -= a * (p.g - quad.g);
        p.r -= a * (p.r - quad.r);
        p.a -= a * (p.a - quad.a);
        k -= 1;
      }
    }
  }
  learn(pixels) {
    const initrad = this.netsize / 8 | 0;
    const radiusbiasshift = 6;
    const radiusbias = 1 << radiusbiasshift;
    let biasRadius = initrad * radiusbias;
    const alphadec = 30 + ((this.samplefac - 1) / 3 | 0);
    const lengthcount = pixels.length / CHANNELS | 0;
    const samplepixels = lengthcount / this.samplefac | 0;
    const half = this.netsize >> 1;
    const nCycles = half <= 100 ? 100 : half;
    const div = samplepixels / nCycles | 0;
    const delta = div === 0 ? 1 : div;
    let alpha = INIT_ALPHA;
    let rad = biasRadius >> radiusbiasshift;
    if (rad <= 1)
      rad = 0;
    let pos = 0;
    const step = PRIMES.find((p) => lengthcount % p !== 0) ?? PRIMES[3];
    let i = 0;
    while (i < samplepixels) {
      const p = CHANNELS * pos;
      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      const a = pixels[p + 3];
      const j = this.contest(b, g, r, a);
      const alpha_ = 1 * alpha / INIT_ALPHA;
      const quad = { b, g, r, a };
      this.salterSingle(alpha_, j, quad);
      if (rad > 0)
        this.alterNeighbour(alpha_, rad, j, quad);
      pos += step;
      while (pos >= lengthcount)
        pos -= lengthcount;
      i += 1;
      if (i % delta === 0) {
        alpha -= alpha / alphadec | 0;
        biasRadius -= biasRadius / RADIUS_DEC | 0;
        rad = biasRadius >> radiusbiasshift;
        if (rad <= 1)
          rad = 0;
      }
    }
  }
  buildColormap() {
    for (let i = 0;i < this.netsize; i++) {
      const n = this.network[i];
      this.colormap[i].b = colorClamp(Math.round(n.b));
      this.colormap[i].g = colorClamp(Math.round(n.g));
      this.colormap[i].r = colorClamp(Math.round(n.r));
      this.colormap[i].a = colorClamp(Math.round(n.a));
    }
  }
  buildNetindex() {
    let previouscol = 0;
    let startpos = 0;
    for (let i = 0;i < this.netsize; i++) {
      let p = this.colormap[i];
      let smallpos = i;
      let smallval = p.g;
      for (let j = i + 1;j < this.netsize; j++) {
        const q = this.colormap[j];
        if (q.g < smallval) {
          smallpos = j;
          smallval = q.g;
        }
      }
      let q = this.colormap[smallpos];
      if (i !== smallpos) {
        const tmp = p;
        p = q;
        q = tmp;
        this.colormap[i] = p;
        this.colormap[smallpos] = q;
      }
      if (smallval !== previouscol) {
        this.netindex[previouscol] = startpos + i >> 1;
        for (let j = previouscol + 1;j < smallval; j++)
          this.netindex[j] = i;
        previouscol = smallval;
        startpos = i;
      }
    }
    const maxNetpos = this.netsize - 1;
    this.netindex[previouscol] = startpos + maxNetpos >> 1;
    for (let j = previouscol + 1;j < 256; j++)
      this.netindex[j] = maxNetpos;
  }
  paletteRgb() {
    const map = new Uint8Array(this.netsize * 3);
    for (let i = 0;i < this.netsize; i++) {
      const e = this.colormap[i];
      map[i * 3] = e.r & 255;
      map[i * 3 + 1] = e.g & 255;
      map[i * 3 + 2] = e.b & 255;
    }
    return map;
  }
  indexOf(r, g, b, a) {
    let bestd = 1 << 30;
    let best = 0;
    let i = this.netindex[g];
    let j = i > 0 ? i - 1 : 0;
    while (i < this.netsize || j > 0) {
      if (i < this.netsize) {
        const p = this.colormap[i];
        let e = p.g - g;
        let dist = e * e;
        if (dist >= bestd)
          break;
        e = p.b - b;
        dist += e * e;
        if (dist < bestd) {
          e = p.r - r;
          dist += e * e;
          if (dist < bestd) {
            e = p.a - a;
            dist += e * e;
            if (dist < bestd) {
              bestd = dist;
              best = i;
            }
          }
        }
        i += 1;
      }
      if (j > 0) {
        const p = this.colormap[j];
        let e = p.g - g;
        let dist = e * e;
        if (dist >= bestd)
          break;
        e = p.b - b;
        dist += e * e;
        if (dist < bestd) {
          e = p.r - r;
          dist += e * e;
          if (dist < bestd) {
            e = p.a - a;
            dist += e * e;
            if (dist < bestd) {
              bestd = dist;
              best = j;
            }
          }
        }
        j -= 1;
      }
    }
    return best;
  }
}

class BitWriter {
  bytes = [];
  cur = 0;
  bits = 0;
  write(code, size) {
    this.cur |= code << this.bits;
    this.bits += size;
    while (this.bits >= 8) {
      this.bytes.push(this.cur & 255);
      this.cur >>>= 8;
      this.bits -= 8;
    }
  }
  finish() {
    if (this.bits > 0) {
      this.bytes.push(this.cur & 255);
      this.cur = 0;
      this.bits = 0;
    }
  }
}
function lzwEncode(data) {
  let maxByte = 0;
  for (let i = 0;i < data.length; i++) {
    const byte = data[i];
    if (byte > maxByte) {
      maxByte = byte;
      if (byte > 127)
        break;
    }
  }
  const paletteMinLen = Math.max(maxByte + 1, 4);
  let minCodeSize = 0;
  let size = 1;
  while (size < paletteMinLen) {
    size <<= 1;
    minCodeSize++;
  }
  if (minCodeSize < 2)
    minCodeSize = 2;
  const clearCode = 1 << minCodeSize;
  const eoi = clearCode + 1;
  let next = clearCode + 2;
  let codeSize = minCodeSize + 1;
  const writer = new BitWriter;
  let dict = new Map;
  const childCount = new Uint16Array(4097);
  writer.write(clearCode, codeSize);
  if (data.length > 0) {
    let prefix = data[0];
    for (let i = 1;i < data.length; i++) {
      const k = data[i];
      const key = prefix * 256 + k;
      const existing = dict.get(key);
      if (existing !== undefined) {
        prefix = existing;
        continue;
      }
      writer.write(prefix, codeSize);
      if (next <= 4096) {
        const count = childCount[prefix];
        if (count < 16) {
          dict.set(key, next);
          childCount[prefix] = count + 1;
        } else if (count === 16) {
          childCount[prefix] = 17;
        } else {
          dict.set(key, next);
        }
        next++;
        if (next > 1 << codeSize && codeSize < 12)
          codeSize++;
        if (next > 4096) {
          writer.write(clearCode, codeSize);
          dict = new Map;
          childCount.fill(0);
          next = clearCode + 2;
          codeSize = minCodeSize + 1;
        }
      }
      prefix = k;
    }
    writer.write(prefix, codeSize);
  }
  writer.write(eoi, codeSize);
  writer.finish();
  const out = new Uint8Array(writer.bytes.length + 1);
  out[0] = minCodeSize;
  out.set(writer.bytes, 1);
  return out;
}

class GifEncoder {
  bytes = [];
  width;
  height;
  constructor(width, height, paletteRgb) {
    this.width = width;
    this.height = height;
    const out = this.bytes;
    out.push(71, 73, 70, 56, 57, 97);
    out.push(width & 255, width >> 8 & 255, height & 255, height >> 8 & 255);
    out.push(247, 0, 0);
    for (let i = 0;i < 768; i++)
      out.push(i < paletteRgb.length ? paletteRgb[i] : 0);
    out.push(33, 255, 11, 78, 69, 84, 83, 67, 65, 80, 69, 50, 46, 48, 3, 1, 0, 0, 0);
  }
  get length() {
    return this.bytes.length;
  }
  writeFrame(indices, delay) {
    const out = this.bytes;
    out.push(33, 249, 4, 4, delay & 255, delay >> 8 & 255, 0, 0);
    out.push(44, 0, 0, 0, 0);
    out.push(this.width & 255, this.width >> 8 & 255);
    out.push(this.height & 255, this.height >> 8 & 255, 0);
    const encoded = lzwEncode(indices);
    out.push(encoded[0]);
    let pos = 1;
    while (pos < encoded.length) {
      const chunk = Math.min(255, encoded.length - pos);
      out.push(chunk);
      for (let i = 0;i < chunk; i++)
        out.push(encoded[pos + i]);
      pos += chunk;
    }
    out.push(0);
  }
  finish() {
    this.bytes.push(59);
    return new Uint8Array(this.bytes);
  }
}
var GIF_FRAMERATE = 8;
var GIF_RESOLUTION = 400;
var GIF_MAX_FRAMES = 140;
var GIF_MIN_FRAMES = 100;
var GIF_MAX_SIZE = 10 * 1024 * 1024;
var GIF_SPEED = 1.5;
function encodeActiveColors(activeColors) {
  const colors = new Uint8Array(activeColors.length * 4);
  for (let i = 0;i < activeColors.length; i++) {
    const rgba = activeColors[i].rgba;
    for (let c = 0;c < 4; c++) {
      const f = rgba[c];
      colors[i * 4 + c] = Math.trunc(f === 1 ? 255 : Math.fround(f * 256)) & 255;
    }
  }
  return colors;
}

// src/app/renderer.ts
var VERT_FULLSCREEN = `#version 300 es
precision highp float;
void main() {
  vec2 pos;
  if (gl_VertexID == 0) pos = vec2(-1.0, 1.0);
  else if (gl_VertexID == 1) pos = vec2(1.0, 1.0);
  else if (gl_VertexID == 2) pos = vec2(-1.0, -1.0);
  else pos = vec2(1.0, -1.0);
  gl_Position = vec4(pos, 0.0, 1.0);
}`;
var VERT_SPLAT = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D seed_tex;
uniform vec2 size;
flat out vec4 v_color;
void main() {
  uint seed_id = uint(gl_VertexID);
  int seed_x = int(seed_id % 1024u);
  int seed_y = int(seed_id / 1024u);
  vec2 p = texelFetch(seed_tex, ivec2(seed_x, seed_y), 0).rg;
  float x = ((p.x + 0.5) / size.x) * 2.0 - 1.0;
  float y = ((p.y + 0.5) / size.y) * 2.0 - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
  gl_PointSize = 1.0;
  v_color = vec4(
    float(seed_id & 0xFFu) / 255.0,
    float((seed_id >> 8u) & 0xFFu) / 255.0,
    float((seed_id >> 16u) & 0xFFu) / 255.0,
    float((seed_id >> 24u) & 0xFFu) / 255.0
  );
}`;
var FRAG_SPLAT_OUT = `#version 300 es
precision highp float;
flat in vec4 v_color;
out vec4 out_color;
void main() { out_color = v_color; }`;
var FRAG_JFA = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D seed_tex;
uniform highp sampler2D src_ids;
uniform ivec2 size;
uniform int step;
out vec4 out_color;

vec2 load_seed_pos(uint seed_id) {
  int seed_x = int(seed_id % 1024u);
  int seed_y = int(seed_id / 1024u);
  return texelFetch(seed_tex, ivec2(seed_x, seed_y), 0).rg;
}
float dist2(vec2 a, vec2 b) { vec2 d = a - b; return dot(d, d); }
uint decode_id(vec4 rgba) {
  uint r = uint(rgba.r * 255.0 + 0.5);
  uint g = uint(rgba.g * 255.0 + 0.5);
  uint b = uint(rgba.b * 255.0 + 0.5);
  uint a = uint(rgba.a * 255.0 + 0.5);
  return r | (g << 8u) | (b << 16u) | (a << 24u);
}
void main() {
  ivec2 gid = ivec2(gl_FragCoord.xy);
  if (gid.x >= size.x || gid.y >= size.y) {
    out_color = vec4(1.0, 1.0, 1.0, 1.0);
    return;
  }
  vec2 p = vec2(gid);
  vec4 center_rgba = texelFetch(src_ids, gid, 0);
  uint best_id = decode_id(center_rgba);
  float best_d2 = 1.0e30;
  if (best_id != 0xffffffffu) { best_d2 = dist2(p, load_seed_pos(best_id)); }
  int s = step;
  ivec2 offs[8] = ivec2[8](
    ivec2(s, 0), ivec2(-s, 0), ivec2(0, s), ivec2(0, -s),
    ivec2(s, s), ivec2(s, -s), ivec2(-s, s), ivec2(-s, -s)
  );
  for (int i = 0; i < 8; i++) {
    ivec2 q = gid + offs[i];
    if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
    uint cand = decode_id(texelFetch(src_ids, q, 0));
    if (cand != 0xffffffffu) {
      float d2 = dist2(p, load_seed_pos(cand));
      if (d2 < best_d2) { best_d2 = d2; best_id = cand; }
    }
  }
  out_color = vec4(
    float(best_id & 0xFFu) / 255.0,
    float((best_id >> 8u) & 0xFFu) / 255.0,
    float((best_id >> 16u) & 0xFFu) / 255.0,
    float((best_id >> 24u) & 0xFFu) / 255.0
  );
}`;
var FRAG_SHADE = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D ids;
uniform highp sampler2D color_tex;
out vec4 out_color;

uint decode_id(vec4 rgba) {
  uint r = uint(rgba.r * 255.0 + 0.5);
  uint g = uint(rgba.g * 255.0 + 0.5);
  uint b = uint(rgba.b * 255.0 + 0.5);
  uint a = uint(rgba.a * 255.0 + 0.5);
  return r | (g << 8u) | (b << 16u) | (a << 24u);
}
void main() {
  ivec2 gid = ivec2(gl_FragCoord.xy);
  uint id = decode_id(texelFetch(ids, gid, 0));
  vec4 rgba;
  if (id == 0xffffffffu) {
    rgba = vec4(0.0, 0.0, 0.0, 1.0);
  } else {
    ivec2 c = ivec2(int(id % 1024u), int(id / 1024u));
    rgba = texelFetch(color_tex, c, 0);
  }
  out_color = rgba;
}`;
var FRAG_BLIT = `#version 300 es
precision highp float;
uniform highp sampler2D tex;
in vec2 v_uv;
out vec4 out_color;
void main() { out_color = texture(tex, v_uv); }`;
var VERT_BLIT = `#version 300 es
precision highp float;
out vec2 v_uv;
void main() {
  vec2 pos;
  if (gl_VertexID == 0) pos = vec2(-1.0, 1.0);
  else if (gl_VertexID == 1) pos = vec2(1.0, 1.0);
  else if (gl_VertexID == 2) pos = vec2(-1.0, -1.0);
  else pos = vec2(1.0, -1.0);
  gl_Position = vec4(pos, 0.0, 1.0);
  v_uv = vec2(pos.x * 0.5 + 0.5, 1.0 - (pos.y * 0.5 + 0.5));
}`;
function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`shader compile failed: ${log}`);
  }
  return sh;
}
function link(gl, vsSrc, fsSrc) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`program link failed: ${log}`);
  }
  return prog;
}

class Renderer {
  canvas;
  gl;
  width;
  height;
  seedCount = 0;
  idsA;
  idsB;
  color;
  seedTex = null;
  colorLookupTex = null;
  splatProg;
  jfaProg;
  shadeProg;
  blitProg;
  preview = null;
  previewDirty = false;
  seedScratch = null;
  constructor(canvas, width, height) {
    this.canvas = canvas;
    this.width = width;
    this.height = height;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false
    });
    if (!gl)
      throw new Error("WebGL2 not available");
    this.gl = gl;
    canvas.width = width;
    canvas.height = height;
    this.splatProg = link(gl, VERT_SPLAT, FRAG_SPLAT_OUT);
    this.jfaProg = link(gl, VERT_FULLSCREEN, FRAG_JFA);
    this.shadeProg = link(gl, VERT_FULLSCREEN, FRAG_SHADE);
    this.blitProg = link(gl, VERT_BLIT, FRAG_BLIT);
    this.createTargets();
  }
  createTarget() {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.width, this.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo };
  }
  deleteTarget(t) {
    if (!t)
      return;
    this.gl.deleteFramebuffer(t.fbo);
    this.gl.deleteTexture(t.tex);
  }
  createTargets() {
    const gl = this.gl;
    this.deleteTarget(this.idsA);
    this.deleteTarget(this.idsB);
    this.deleteTarget(this.color);
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.idsA = this.createTarget();
    this.idsB = this.createTarget();
    this.color = this.createTarget();
    gl.viewport(0, 0, this.width, this.height);
  }
  resize(width, height) {
    this.width = width;
    this.height = height;
    this.createTargets();
    this.preview = null;
  }
  setSeeds(seedCount, seeds, colors) {
    this.seedCount = seedCount;
    const gl = this.gl;
    if (this.seedTex)
      gl.deleteTexture(this.seedTex);
    if (this.colorLookupTex)
      gl.deleteTexture(this.colorLookupTex);
    const texHeight = Math.max(1, Math.ceil(seedCount / 1024));
    this.seedTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.seedTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const seedData = new Float32Array(1024 * texHeight * 2);
    for (let i = 0;i < seeds.length; i++) {
      seedData[i * 2] = seeds[i].x;
      seedData[i * 2 + 1] = seeds[i].y;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, 1024, texHeight, 0, gl.RG, gl.FLOAT, seedData);
    this.colorLookupTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.colorLookupTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const colorData = new Float32Array(1024 * texHeight * 4);
    for (let i = 0;i < colors.length; i++) {
      const rgba = colors[i].rgba;
      colorData[i * 4] = rgba[0];
      colorData[i * 4 + 1] = rgba[1];
      colorData[i * 4 + 2] = rgba[2];
      colorData[i * 4 + 3] = rgba[3];
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, texHeight, 0, gl.RGBA, gl.FLOAT, colorData);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  updateSeedPositions(seeds) {
    if (!this.seedTex)
      return;
    const gl = this.gl;
    const texHeight = Math.max(1, Math.ceil(this.seedCount / 1024));
    const len = 1024 * texHeight * 2;
    if (!this.seedScratch || this.seedScratch.length !== len) {
      this.seedScratch = new Float32Array(len);
    }
    const seedData = this.seedScratch;
    seedData.fill(0);
    for (let i = 0;i < seeds.length; i++) {
      seedData[i * 2] = seeds[i].x;
      seedData[i * 2 + 1] = seeds[i].y;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.seedTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, texHeight, gl.RG, gl.FLOAT, seedData);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  setPreview(width, height, rgb) {
    this.preview = { width, height, data: rgb };
    this.previewDirty = true;
  }
  clearPreview() {
    this.preview = null;
    this.previewDirty = false;
  }
  uploadPreview() {
    if (!this.preview || !this.previewDirty)
      return;
    this.previewDirty = false;
    const gl = this.gl;
    const { width, height, data } = this.preview;
    const rgba = new Uint8Array(this.width * this.height * 4);
    for (let y = 0;y < this.height; y++) {
      const sy = width === this.width && height === this.height ? y : Math.min(height - 1, Math.floor(y * height / this.height));
      for (let x = 0;x < this.width; x++) {
        const sx = width === this.width && height === this.height ? x : Math.min(width - 1, Math.floor(x * width / this.width));
        const s = (sy * width + sx) * 3;
        const d = (y * this.width + x) * 4;
        rgba[d] = data[s];
        rgba[d + 1] = data[s + 1];
        rgba[d + 2] = data[s + 2];
        rgba[d + 3] = 255;
      }
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.color.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.width, this.height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  drawFullscreen() {
    const gl = this.gl;
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  runGpu() {
    if (this.seedCount === 0 || !this.seedTex || !this.colorLookupTex) {
      this.presentColor();
      return;
    }
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, this.width, this.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.idsA.fbo);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.splatProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.seedTex);
    gl.uniform1i(gl.getUniformLocation(this.splatProg, "seed_tex"), 0);
    gl.uniform2f(gl.getUniformLocation(this.splatProg, "size"), this.width, this.height);
    gl.drawArrays(gl.POINTS, 0, this.seedCount);
    const maxDim = Math.max(this.width, this.height);
    let step = 1;
    while (step < maxDim)
      step <<= 1;
    step >>= 1;
    let flip = false;
    let first = true;
    gl.useProgram(this.jfaProg);
    gl.uniform1i(gl.getUniformLocation(this.jfaProg, "seed_tex"), 0);
    gl.uniform1i(gl.getUniformLocation(this.jfaProg, "src_ids"), 1);
    gl.uniform2i(gl.getUniformLocation(this.jfaProg, "size"), this.width, this.height);
    const stepLoc = gl.getUniformLocation(this.jfaProg, "step");
    while (step >= 1) {
      const dst = !flip ? this.idsB : this.idsA;
      const src = !flip ? this.idsA : this.idsB;
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      if (first && !flip) {
        gl.clearColor(1, 1, 1, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.seedTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(stepLoc, step);
      this.drawFullscreen();
      first = false;
      flip = !flip;
      step >>= 1;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.color.fbo);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.shadeProg);
    const idsSrc = flip ? this.idsB : this.idsA;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, idsSrc.tex);
    gl.uniform1i(gl.getUniformLocation(this.shadeProg, "ids"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.colorLookupTex);
    gl.uniform1i(gl.getUniformLocation(this.shadeProg, "color_tex"), 1);
    this.drawFullscreen();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.presentColor();
  }
  presentColor() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.blitProg);
    const filter = this.width < 512 ? gl.NEAREST : gl.LINEAR;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.color.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.uniform1i(gl.getUniformLocation(this.blitProg, "tex"), 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  present() {
    if (this.preview) {
      this.uploadPreview();
      this.presentColor();
    } else {
      this.runGpu();
    }
  }
  readColorRgba() {
    const gl = this.gl;
    const out = new Uint8Array(this.width * this.height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.color.fbo);
    gl.readPixels(0, 0, this.width, this.height, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }
}

// src/app/app.ts
var DEFAULT_RESOLUTION = 1024;
var PRESET_NAMES = ["wisetree", "blackhole", "cat", "cat2", "colorful"];
var PRESET_STORAGE_KEY = "obamify_presets_v2";
var OBAMIFIED_STORAGE_KEY = "obamify_has_obamified_once_v1";
function $(id) {
  return document.getElementById(id);
}
function $button(id) {
  return $(id);
}
function $input(id) {
  return $(id);
}
function $select(id) {
  return $(id);
}
function $canvas(id) {
  return $(id);
}
function bytesToBase64(bytes) {
  let s = "";
  const chunk = 32768;
  for (let i = 0;i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}
function base64ToBytes(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0;i < bin.length; i++)
    out[i] = bin.charCodeAt(i);
  return out;
}
var STATE_DB_NAME = "obamify_state_v1";
var STATE_STORE = "state";
var STATE_PRESETS_KEY = "presets";
function openStateDb() {
  if (typeof indexedDB === "undefined")
    return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(STATE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STATE_STORE)) {
          req.result.createObjectStore(STATE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
function idbGet(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STATE_STORE, "readonly");
    const req = tx.objectStore(STATE_STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function idbPut(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STATE_STORE, "readwrite");
    tx.objectStore(STATE_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("transaction aborted"));
  });
}
function storedPresetsToPresets(stored) {
  if (!Array.isArray(stored) || stored.length === 0)
    return null;
  const presets = [];
  for (const p of stored) {
    const inner = p?.inner;
    if (!inner || typeof inner.name !== "string" || !Number.isFinite(inner.width) || !Number.isFinite(inner.height) || inner.width <= 0 || inner.height <= 0 || !Array.isArray(p.assignments)) {
      return null;
    }
    let sourceImg;
    if (inner.source_img instanceof Uint8Array) {
      sourceImg = inner.source_img;
    } else if (typeof inner.source === "string") {
      sourceImg = base64ToBytes(inner.source);
    } else if (Array.isArray(inner.source_img)) {
      sourceImg = Uint8Array.from(inner.source_img);
    } else {
      return null;
    }
    if (sourceImg.length !== inner.width * inner.height * 3)
      return null;
    presets.push({
      inner: {
        name: inner.name,
        width: inner.width,
        height: inner.height,
        source_img: sourceImg
      },
      assignments: p.assignments
    });
  }
  return presets;
}
async function loadStoredPresets() {
  const db = await openStateDb();
  if (db) {
    try {
      const stored = await idbGet(db, STATE_PRESETS_KEY);
      const presets = storedPresetsToPresets(stored);
      if (presets) {
        db.close();
        return presets;
      }
    } catch {}
    db.close();
  }
  try {
    const saved = localStorage.getItem(PRESET_STORAGE_KEY);
    if (saved) {
      const presets = storedPresetsToPresets(JSON.parse(saved));
      if (presets)
        return presets;
    }
  } catch {}
  return null;
}
function defaultPresetName(n) {
  let name = n;
  const dot = name.lastIndexOf(".");
  if (dot > 0)
    name = name.slice(0, dot);
  if (name.length === 0)
    name = "untitled";
  const chars = Array.from(name);
  if (chars.length > 20)
    name = chars.slice(0, 20).join("");
  return name;
}
function rgbToImageData(img) {
  const out = new Uint8ClampedArray(img.width * img.height * 4);
  for (let i = 0;i < img.width * img.height; i++) {
    out[i * 4] = img.data[i * 3];
    out[i * 4 + 1] = img.data[i * 3 + 1];
    out[i * 4 + 2] = img.data[i * 3 + 2];
    out[i * 4 + 3] = 255;
  }
  return new ImageData(out, img.width, img.height);
}
function drawImage(canvas, img) {
  const ctx = canvas.getContext("2d");
  canvas.width = img.width;
  canvas.height = img.height;
  ctx.putImageData(rgbToImageData(img), 0, 0);
}
async function loadDefaultAssets() {
  const [targetBuf, weightsBuf] = await Promise.all([
    fetch("assets/target256.png").then((r) => r.arrayBuffer()),
    fetch("assets/weights256.png").then((r) => r.arrayBuffer())
  ]);
  const target = await decodePng(new Uint8Array(targetBuf));
  const weights = await decodePng(new Uint8Array(weightsBuf));
  setDefaultAssets({ target, weights });
}
async function decodeImageBytes(bytes) {
  const isPng = bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  if (isPng) {
    return decodePng(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 255 && bytes[1] === 216) {
    return decodeJpeg(bytes);
  }
  const isWebp = bytes.length >= 12 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80;
  if (isWebp) {
    return decodeWebp(bytes);
  }
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const rgb = new Uint8Array(canvas.width * canvas.height * 3);
  for (let i = 0;i < canvas.width * canvas.height; i++) {
    rgb[i * 3] = data[i * 4];
    rgb[i * 3 + 1] = data[i * 4 + 1];
    rgb[i * 3 + 2] = data[i * 4 + 2];
  }
  return { width: canvas.width, height: canvas.height, data: rgb };
}
async function loadPresets() {
  const stored = await loadStoredPresets();
  if (stored)
    return stored;
  return Promise.all(PRESET_NAMES.map(async (name) => {
    const [srcBuf, assText] = await Promise.all([
      fetch(`presets/${name}/source.png`).then((r) => r.arrayBuffer()),
      fetch(`presets/${name}/assignments.json`).then((r) => r.text())
    ]);
    const img = await decodePng(new Uint8Array(srcBuf));
    const assignments = JSON.parse(assText);
    return {
      inner: {
        name,
        width: img.width,
        height: img.height,
        source_img: img.data
      },
      assignments
    };
  }));
}
async function decodeImageFile(file) {
  return decodeImageBytes(new Uint8Array(await file.arrayBuffer()));
}

class ObamifyApp {
  canvas;
  renderer;
  size = [DEFAULT_RESOLUTION, DEFAULT_RESOLUTION];
  seedCount = 0;
  seeds = [];
  colors = [];
  sim = new Sim("");
  presets = [];
  currentPreset = 0;
  reverse = false;
  animate = true;
  paused = false;
  animSpeed = 1;
  frameCount = 0;
  previewActive = false;
  hasObamifiedOnce = false;
  worker = null;
  inbox = [];
  progressId = null;
  lastProgress = 0;
  progressCancelled = false;
  progressError = null;
  configuring = null;
  savedConfig = null;
  filePickTarget = null;
  errorMessage = null;
  gif = {
    id: 0,
    status: "none",
    encoder: null,
    palette: null,
    frameCount: 0,
    shouldStopFlag: false,
    pending: null,
    error: "",
    resultUrl: null,
    resultName: null,
    delay: 8
  };
  constructor(canvas, presets) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas, DEFAULT_RESOLUTION, DEFAULT_RESOLUTION);
    this.presets = presets;
    this.hasObamifiedOnce = (() => {
      try {
        return localStorage.getItem(OBAMIFIED_STORAGE_KEY) === "true";
      } catch {
        return false;
      }
    })();
    this.bindUi();
    const randomPreset = Math.floor(Math.random() * this.presets.length);
    this.currentPreset = randomPreset;
    this.changeSim(this.presets[randomPreset], randomPreset);
    this.updatePresetUi();
    this.updateSpeedUi();
    this.updateProgressUi();
  }
  bindUi() {
    $button("play-btn").addEventListener("click", () => {
      if (this.paused) {
        this.paused = false;
        this.animate = true;
        this.updateTopUi();
        return;
      }
      this.paused = false;
      this.animate = true;
      this.sim.preparePlay(this.seeds, this.reverse);
      this.renderer.updateSeedPositions(this.seeds);
      this.updateTopUi();
    });
    $button("pause-btn").addEventListener("click", () => {
      if (!this.animate)
        return;
      this.animate = false;
      this.paused = true;
      this.updateTopUi();
    });
    document.querySelectorAll(".speed-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.animSpeed = Math.max(1, parseInt(btn.dataset.speed || "1", 10));
        this.updateSpeedUi();
      });
    });
    $input("reverse-check").addEventListener("change", (e) => {
      this.reverse = e.target.checked;
      this.animate = true;
      this.updateTopUi();
      this.resetSim();
    });
    $button("save-gif-btn").addEventListener("click", () => this.saveGif());
    $button("preset-selected").addEventListener("click", (e) => {
      e.stopPropagation();
      const menu = $("preset-menu");
      if (menu.hidden) {
        this.buildPresetMenu();
        menu.hidden = false;
      } else {
        menu.hidden = true;
      }
    });
    document.addEventListener("click", () => {
      $("preset-menu").hidden = true;
    });
    $button("new-image-btn").addEventListener("click", () => this.onNewImage());
    const fileInput = $input("file-input");
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file || !this.filePickTarget) {
        fileInput.value = "";
        return;
      }
      fileInput.value = "";
      try {
        let img = await decodeImageFile(file);
        img = ensureReasonableSize(img);
        const target = this.filePickTarget;
        this.filePickTarget = null;
        if (target === "new") {
          this.configuring = {
            source: img,
            settings: defaultGenerationSettings(crypto.randomUUID(), defaultPresetName(file.name)),
            cache: null
          };
          this.openSettings();
        } else if (target === "source") {
          if (this.configuring) {
            this.configuring.source = img;
            this.refreshPreviews();
          }
        } else if (target === "target") {
          if (this.configuring) {
            setRawTarget(this.configuring.settings, img);
            this.refreshPreviews();
          }
        }
      } catch (err) {
        this.showError(`failed to load image: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
    $button("change-source-btn").addEventListener("click", () => {
      this.filePickTarget = "source";
      $input("file-input").click();
    });
    $button("change-target-btn").addEventListener("click", () => {
      this.filePickTarget = "target";
      $input("file-input").click();
    });
    $input("settings-name").addEventListener("input", (e) => {
      if (this.configuring)
        this.configuring.settings.name = e.target.value;
    });
    const bindCrop = (prefix, field, sliderId) => {
      $input(sliderId).addEventListener("input", (e) => {
        if (!this.configuring)
          return;
        const v = parseFloat(e.target.value);
        const cs = prefix === "source" ? this.configuring.settings.source_crop_scale : this.configuring.settings.target_crop_scale;
        cs[field] = v;
        this.refreshPreviews();
      });
    };
    bindCrop("source", "scale", "source-scale");
    bindCrop("source", "x", "source-x");
    bindCrop("source", "y", "source-y");
    bindCrop("target", "scale", "target-scale");
    bindCrop("target", "x", "target-x");
    bindCrop("target", "y", "target-y");
    $input("resolution-slider").addEventListener("input", (e) => {
      if (!this.configuring)
        return;
      const v = parseInt(e.target.value, 10);
      this.configuring.settings.sidelen = v;
      $("resolution-value").textContent = String(v);
    });
    $input("proximity-slider").addEventListener("input", (e) => {
      if (!this.configuring)
        return;
      const v = parseInt(e.target.value, 10);
      this.configuring.settings.proximity_importance = v;
      $("proximity-value").textContent = String(v);
    });
    $select("algorithm-select").addEventListener("change", (e) => {
      if (!this.configuring)
        return;
      this.configuring.settings.algorithm = e.target.value;
    });
    $button("start-btn").addEventListener("click", () => this.startGeneration());
    $button("cancel-settings-btn").addEventListener("click", () => {
      this.configuring = null;
      $("settings-modal").hidden = true;
      this.showIcons();
    });
    $button("cancel-job-btn").addEventListener("click", () => this.cancelJob());
    $button("close-progress-error-btn").addEventListener("click", () => this.closeProgressError());
    $button("error-close-btn").addEventListener("click", () => {
      this.errorMessage = null;
      $("error-modal").hidden = true;
    });
    window.addEventListener("resize", () => this.updateOverlapVisibility());
  }
  showIcons() {
    const icons = document.querySelector(".bottom-left-icons");
    if (icons)
      icons.style.display = "flex";
  }
  hideIcons() {
    const icons = document.querySelector(".bottom-left-icons");
    if (icons)
      icons.style.display = "none";
  }
  showError(msg) {
    this.errorMessage = msg;
    $("error-text").textContent = msg;
    $("error-modal").hidden = false;
  }
  applySimInit(seedCount, seeds, colors, sim) {
    this.seedCount = seedCount;
    this.seeds = seeds;
    this.colors = colors;
    this.sim = sim;
    this.previewActive = false;
    this.renderer.clearPreview();
    this.renderer.setSeeds(seedCount, seeds, colors);
  }
  changeSim(preset, index) {
    const [seedCount, seeds, colors, sim] = initImage(this.size[0], preset);
    sim.preparePlay(seeds, this.reverse);
    this.paused = false;
    this.applySimInit(seedCount, seeds, colors, sim);
    this.currentPreset = index;
    this.updatePresetUi();
  }
  resetSim() {
    this.changeSim(this.presets[this.currentPreset], this.currentPreset);
  }
  async saveState() {
    try {
      localStorage.setItem(OBAMIFIED_STORAGE_KEY, String(this.hasObamifiedOnce));
    } catch {}
    const record = this.presets.map((p) => ({
      inner: {
        name: p.inner.name,
        width: p.inner.width,
        height: p.inner.height,
        source_img: p.inner.source_img
      },
      assignments: p.assignments
    }));
    const db = await openStateDb();
    if (db) {
      try {
        await idbPut(db, STATE_PRESETS_KEY, record);
        db.close();
        try {
          localStorage.removeItem(PRESET_STORAGE_KEY);
        } catch {}
        return;
      } catch (err) {
        db.close();
        console.warn("IndexedDB save failed, falling back to localStorage:", err);
      }
    }
    try {
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(this.presets.map((p) => ({
        inner: {
          name: p.inner.name,
          width: p.inner.width,
          height: p.inner.height,
          source: bytesToBase64(p.inner.source_img)
        },
        assignments: p.assignments
      }))));
    } catch (err) {
      const message = `failed to save presets: ${err instanceof Error ? err.message : String(err)}`;
      console.error(message);
      this.showError(message);
    }
  }
  onNewImage() {
    if (this.savedConfig) {
      this.configuring = {
        source: this.savedConfig.img,
        settings: cloneWithNewId(this.savedConfig.settings),
        cache: null
      };
      this.openSettings();
    } else {
      this.filePickTarget = "new";
      $input("file-input").click();
    }
  }
  openSettings() {
    if (!this.configuring)
      return;
    const { settings } = this.configuring;
    $input("settings-name").value = settings.name;
    $input("source-scale").value = String(settings.source_crop_scale.scale);
    $input("source-x").value = String(settings.source_crop_scale.x);
    $input("source-y").value = String(settings.source_crop_scale.y);
    $input("target-scale").value = String(settings.target_crop_scale.scale);
    $input("target-x").value = String(settings.target_crop_scale.x);
    $input("target-y").value = String(settings.target_crop_scale.y);
    $input("resolution-slider").value = String(settings.sidelen);
    $("resolution-value").textContent = String(settings.sidelen);
    $input("proximity-slider").value = String(settings.proximity_importance);
    $("proximity-value").textContent = String(settings.proximity_importance);
    $select("algorithm-select").value = settings.algorithm;
    $("settings-modal").hidden = false;
    this.hideIcons();
    this.refreshPreviews();
  }
  updateOverlapVisibility() {
    const col = $("overlap-col");
    const landscape = window.innerWidth > window.innerHeight;
    col.style.display = landscape ? "flex" : "none";
  }
  refreshPreviews() {
    if (!this.configuring)
      return;
    const { source, settings } = this.configuring;
    drawImage($canvas("source-preview"), applyCropScale(source, settings.source_crop_scale, 128));
    const targetRaw = getRawTarget(settings);
    drawImage($canvas("target-preview"), applyCropScale(targetRaw, settings.target_crop_scale, 128));
    const src64 = applyCropScale(source, settings.source_crop_scale, 64);
    const tgt64 = applyCropScale(targetRaw, settings.target_crop_scale, 64);
    drawImage($canvas("overlap-preview"), blendRgbImages(src64, tgt64, 0.5));
    this.updateOverlapVisibility();
  }
  startGeneration() {
    if (!this.configuring)
      return;
    const { source: img, settings: uiSettings } = this.configuring;
    this.configuring = null;
    $("settings-modal").hidden = true;
    this.progressId = uiSettings.id;
    this.lastProgress = 0;
    this.progressCancelled = false;
    this.progressError = null;
    this.savedConfig = {
      img,
      settings: {
        ...uiSettings,
        custom_target: uiSettings.custom_target ? {
          width: uiSettings.custom_target.width,
          height: uiSettings.custom_target.height,
          data: uiSettings.custom_target.data.slice()
        } : null,
        target_crop_scale: { ...uiSettings.target_crop_scale },
        source_crop_scale: { ...uiSettings.source_crop_scale }
      }
    };
    const settings = {
      ...uiSettings,
      proximity_importance: adjustProximity(uiSettings.proximity_importance, uiSettings.sidelen),
      target_crop_scale: { ...uiSettings.target_crop_scale },
      source_crop_scale: { ...uiSettings.source_crop_scale },
      custom_target: uiSettings.custom_target ? {
        width: uiSettings.custom_target.width,
        height: uiSettings.custom_target.height,
        data: uiSettings.custom_target.data.slice()
      } : null
    };
    const unprocessed = {
      name: settings.name,
      width: img.width,
      height: img.height,
      source_img: img.data.slice()
    };
    this.resizeRenderer([settings.sidelen, settings.sidelen]);
    this.showProgressModal();
    this.ensureWorker();
    this.startJob(unprocessed, settings);
  }
  showProgressModal() {
    $("progress-modal").hidden = false;
    $("progress-error").hidden = true;
    $("close-progress-error-btn").hidden = true;
    $("cancel-job-btn").hidden = false;
    this.hideIcons();
    this.updateProgressUi();
  }
  hideProgressModal() {
    $("progress-modal").hidden = true;
    this.progressId = null;
    this.showIcons();
  }
  ensureWorker() {
    if (this.worker)
      return;
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      this.inbox.push(e.data);
    };
    worker.onerror = (e) => {
      console.error("worker error:", e.message);
    };
    worker.onmessageerror = (e) => {
      console.error("worker messageerror:", e);
    };
    this.worker = worker;
  }
  startJob(source, settings) {
    this.worker?.postMessage({ type: "process", source, settings });
  }
  cancelJob() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.inbox.length = 0;
    this.previewActive = false;
    this.renderer.clearPreview();
    this.progressCancelled = false;
    this.resizeRenderer([DEFAULT_RESOLUTION, DEFAULT_RESOLUTION]);
    this.hideProgressModal();
    this.updateProgressUi();
  }
  closeProgressError() {
    this.cancelJob();
  }
  processInbox() {
    while (this.inbox.length > 0) {
      const msg = this.inbox.shift();
      if (!this.progressId && msg.type !== "error")
        continue;
      switch (msg.type) {
        case "progress":
          if (this.progressId) {
            this.lastProgress = msg.value;
            this.updateProgressUi();
          }
          break;
        case "update_preview":
          if (this.progressId) {
            this.previewActive = true;
            this.renderer.setPreview(msg.width, msg.height, msg.data);
          }
          break;
        case "update_assignments":
          this.sim.setAssignments(msg.assignments, this.size[0]);
          break;
        case "done": {
          this.previewActive = false;
          this.renderer.clearPreview();
          this.resizeRenderer([DEFAULT_RESOLUTION, DEFAULT_RESOLUTION]);
          this.presets.push(msg.preset);
          this.changeSim(msg.preset, this.presets.length - 1);
          this.animate = true;
          this.hasObamifiedOnce = true;
          this.saveState();
          this.hideProgressModal();
          this.updatePresetUi();
          break;
        }
        case "error":
          this.progressError = msg.message;
          $("progress-error").textContent = `error: ${msg.message}`;
          $("progress-error").hidden = false;
          $("close-progress-error-btn").hidden = false;
          break;
        case "cancelled":
          this.cancelJob();
          break;
      }
    }
  }
  updateProgressUi() {
    const bar = $("progress-bar");
    bar.value = this.lastProgress;
    let label;
    if (this.progressCancelled)
      label = "cancelling...";
    else if (this.lastProgress === 0)
      label = "preparing...";
    else
      label = "processing...";
    $("progress-label").textContent = label;
  }
  resizeRenderer(size) {
    this.size = size;
    this.renderer.resize(size[0], size[1]);
  }
  updatePresetUi() {
    const name = this.sim.name;
    const chars = Array.from(name);
    const display = chars.length > 13 ? chars.slice(0, 10).join("") + "…" : name;
    $button("preset-selected").textContent = display;
    this.updateTopUi();
  }
  updateSpeedUi() {
    document.querySelectorAll(".speed-btn").forEach((btn) => {
      const active = parseInt(btn.dataset.speed || "1", 10) === this.animSpeed;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }
  updateTopUi() {
    $input("reverse-check").checked = this.reverse;
    const playBtn = $button("play-btn");
    playBtn.textContent = this.paused ? "resume transformation" : "play transformation";
    const pauseBtn = $button("pause-btn");
    pauseBtn.disabled = !this.animate || this.gif.status === "recording";
    $button("save-gif-btn").textContent = this.reverse ? "save reverse gif" : "save gif";
    const newBtn = $button("new-image-btn");
    if (!this.hasObamifiedOnce)
      newBtn.classList.add("glow");
    else
      newBtn.classList.remove("glow");
  }
  buildPresetMenu() {
    const menu = $("preset-menu");
    menu.innerHTML = "";
    this.presets.forEach((preset, i) => {
      const row = document.createElement("div");
      row.className = "menu-row";
      const btn = document.createElement("button");
      btn.className = "preset-btn" + (i === this.currentPreset ? " selected" : "");
      btn.textContent = preset.inner.name;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.changeSim(preset, i);
        this.animate = true;
        menu.hidden = true;
      });
      row.appendChild(btn);
      if (this.presets.length > 5) {
        const del = document.createElement("button");
        del.className = "del-btn";
        del.textContent = "x";
        del.title = "delete preset";
        del.addEventListener("click", (e) => {
          e.stopPropagation();
          this.removePreset(i);
          this.buildPresetMenu();
        });
        row.appendChild(del);
      }
      menu.appendChild(row);
    });
  }
  removePreset(idx) {
    const removedCurrent = idx === this.currentPreset;
    this.presets.splice(idx, 1);
    if (removedCurrent) {
      const newIndex = Math.min(idx, this.presets.length - 1);
      this.changeSim(this.presets[newIndex], newIndex);
      this.animate = true;
    } else if (idx < this.currentPreset) {
      this.currentPreset -= 1;
    }
    this.saveState();
    this.updatePresetUi();
  }
  gifName() {
    return this.reverse ? `unobamify_${this.sim.name}` : `obamify_${this.sim.name}`;
  }
  saveGif() {
    if (this.gif.status === "recording")
      return;
    try {
      const nq = new NeuQuant(1, 256, encodeActiveColors(this.colors));
      const encoder = new GifEncoder(GIF_RESOLUTION, GIF_RESOLUTION, nq.paletteRgb());
      const delay = Math.trunc(Math.fround(Math.fround(100 / Math.fround(GIF_FRAMERATE)) / Math.fround(GIF_SPEED)));
      this.gif = {
        id: this.gif.id,
        status: "recording",
        encoder,
        palette: nq,
        frameCount: 0,
        shouldStopFlag: false,
        pending: null,
        error: "",
        resultUrl: null,
        resultName: null,
        delay
      };
      this.resizeRenderer([GIF_RESOLUTION, GIF_RESOLUTION]);
      this.resetSim();
      this.animate = true;
      for (let i = 0;i < 20; i++) {
        this.sim.update(this.seeds, this.size[0]);
      }
      this.updateGifModal();
    } catch (err) {
      this.gif.status = "error";
      this.gif.error = err instanceof Error ? err.message : String(err);
      this.updateGifModal();
    }
  }
  gifShouldStop() {
    if (this.gif.frameCount < GIF_MIN_FRAMES)
      return false;
    if (this.gif.frameCount >= GIF_MAX_FRAMES)
      return true;
    return this.gif.shouldStopFlag;
  }
  tryWriteGifFrame(rgba) {
    const encoder = this.gif.encoder;
    const palette = this.gif.palette;
    if (!encoder || !palette)
      throw new Error("No encoder");
    const n = GIF_RESOLUTION * GIF_RESOLUTION;
    const pixels = new Uint8Array(n);
    for (let i = 0;i < n; i++) {
      const p = i * 4;
      pixels[i] = palette.indexOf(rgba[p], rgba[p + 1], rgba[p + 2], rgba[p + 3]) & 255;
    }
    if (encoder.length + pixels.length + 32 > GIF_MAX_SIZE) {
      this.gif.shouldStopFlag = true;
      return true;
    }
    encoder.writeFrame(pixels, this.gif.delay);
    return true;
  }
  finishGif() {
    if (!this.gif.encoder) {
      this.gif.status = "error";
      this.gif.error = "No encoder";
      this.updateGifModal();
      return;
    }
    try {
      const data = this.gif.encoder.finish();
      const blob = new Blob([data], { type: "image/gif" });
      if (this.gif.resultUrl)
        URL.revokeObjectURL(this.gif.resultUrl);
      const url = URL.createObjectURL(blob);
      this.gif.resultUrl = url;
      this.gif.resultName = `${this.gifName()}.gif`;
      this.gif.status = "complete";
      this.animate = false;
      this.updateGifModal();
      this.updateTopUi();
      const link = document.getElementById("rfd-output");
      if (link)
        link.click();
    } catch (err) {
      this.gif.status = "error";
      this.gif.error = err instanceof Error ? err.message : String(err);
      this.updateGifModal();
    }
  }
  updateGifModal() {
    const modal = $("gif-modal");
    const status = $("gif-status-text");
    const actions = $("gif-actions");
    actions.innerHTML = "";
    if (this.gif.status === "none") {
      modal.hidden = true;
      return;
    }
    modal.hidden = false;
    if (this.gif.status === "recording") {
      status.textContent = "recording gif...";
      const cancel = document.createElement("button");
      cancel.textContent = "cancel";
      cancel.addEventListener("click", () => this.cancelGif());
      actions.appendChild(cancel);
    } else if (this.gif.status === "error") {
      status.textContent = `Error: ${this.gif.error}`;
      const close = document.createElement("button");
      close.textContent = "close";
      close.addEventListener("click", () => this.closeGifModal());
      actions.appendChild(close);
    } else if (this.gif.status === "complete") {
      status.textContent = "gif saved!";
      if (this.gif.resultUrl && this.gif.resultName) {
        const link = document.createElement("a");
        link.id = "rfd-output";
        link.href = this.gif.resultUrl;
        link.download = this.gif.resultName;
        link.textContent = `download ${this.gif.resultName}`;
        link.style.color = "white";
        actions.appendChild(link);
      }
      const close = document.createElement("button");
      close.textContent = "close";
      close.addEventListener("click", () => this.closeGifModal());
      actions.appendChild(close);
    }
  }
  cancelGif() {
    this.stopRecordingGif();
  }
  closeGifModal() {
    this.stopRecordingGif();
  }
  stopRecordingGif() {
    if (this.gif.resultUrl) {
      URL.revokeObjectURL(this.gif.resultUrl);
      this.gif.resultUrl = null;
    }
    this.gif.status = "none";
    this.gif.encoder = null;
    this.gif.palette = null;
    this.gif.frameCount = 0;
    this.gif.pending = null;
    this.gif.shouldStopFlag = false;
    this.gif.id += 1;
    this.animate = false;
    $("gif-modal").hidden = true;
    this.resizeRenderer([DEFAULT_RESOLUTION, DEFAULT_RESOLUTION]);
    this.resetSim();
    this.animate = false;
  }
  tickGifRecording() {
    this.renderer.runGpu();
    if (this.gif.pending) {
      const wrote = this.tryWriteGifFrame(this.gif.pending);
      if (wrote) {
        for (let i = 0;i < 60 / GIF_FRAMERATE; i++) {
          this.sim.update(this.seeds, this.size[0]);
        }
        this.gif.frameCount += 1;
        this.renderer.updateSeedPositions(this.seeds);
        if (this.gifShouldStop()) {
          this.finishGif();
          return;
        }
        this.gif.pending = this.renderer.readColorRgba();
      }
    } else {
      this.gif.pending = this.renderer.readColorRgba();
      this.renderer.updateSeedPositions(this.seeds);
    }
  }
  frame() {
    this.processInbox();
    if (this.gif.status === "recording" && this.animate) {
      this.tickGifRecording();
    } else if (this.previewActive) {
      this.renderer.present();
    } else {
      this.renderer.present();
      if (this.animate) {
        for (let i = 0;i < this.animSpeed; i++) {
          this.sim.update(this.seeds, this.size[0]);
        }
        this.renderer.updateSeedPositions(this.seeds);
      }
    }
    this.frameCount += 1;
  }
}
async function startApp() {
  const [presets] = await Promise.all([loadPresets(), loadDefaultAssets()]);
  const canvas = $canvas("the_canvas_id");
  const app = new ObamifyApp(canvas, presets);
  const loading = document.getElementById("loading_text");
  if (loading)
    loading.remove();
  document.title = "obamify";
  const loop = () => {
    app.frame();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  window.obamifyApp = app;
  window.obamify = {
    process,
    Renderer,
    initImage,
    Sim,
    decodePng,
    decodeImageBytes,
    GIF_FRAMERATE,
    GIF_RESOLUTION,
    GIF_MAX_FRAMES,
    GIF_MIN_FRAMES
  };
}

// src/main.ts
startApp().catch((err) => {
  console.error(err);
  const loading = document.getElementById("loading_text");
  if (loading) {
    loading.innerHTML = `<div>Please enable WebGL2 / hardware acceleration in your browser :)</div><div class="error">Error: ${String(err)}</div>`;
  }
});
