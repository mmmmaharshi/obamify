import { failure, isFailure, success } from "../../../result/dist/index.js";
import { corrupt, truncated } from "../errors.js";
import { readPrefixCode, ROOT_BITS } from "./huffman.js";
/** Literal symbols per channel, before the 24 length prefixes and the cache indexes. */
const LITERALS = 256;
/** Length prefix codes that follow the green literals. */
const LENGTH_CODES = 24;
/** Distance prefix codes. */
const DISTANCE_CODES = 40;
/** Distance codes 1–120 name a neighbor as `[dx, dy]`; larger codes are scan-line distances. */
const NEIGHBORS = [
    0, 1, 1, 0, 1, 1, -1, 1, 0, 2, 2, 0, 1, 2, -1, 2, 2, 1, -2, 1, 2, 2, -2, 2, 0, 3, 3, 0, 1, 3, -1,
    3, 3, 1, -3, 1, 2, 3, -2, 3, 3, 2, -3, 2, 0, 4, 4, 0, 1, 4, -1, 4, 4, 1, -4, 1, 3, 3, -3, 3, 2, 4,
    -2, 4, 4, 2, -4, 2, 0, 5, 3, 4, -3, 4, 4, 3, -4, 3, 5, 0, 1, 5, -1, 5, 5, 1, -5, 1, 2, 5, -2, 5,
    5, 2, -5, 2, 4, 4, -4, 4, 3, 5, -3, 5, 5, 3, -5, 3, 0, 6, 6, 0, 1, 6, -1, 6, 6, 1, -6, 1, 2, 6,
    -2, 6, 6, 2, -6, 2, 4, 5, -4, 5, 5, 4, -5, 4, 3, 6, -3, 6, 6, 3, -6, 3, 0, 7, 7, 0, 1, 7, -1, 7,
    5, 5, -5, 5, 7, 1, -7, 1, 4, 6, -4, 6, 6, 4, -6, 4, 2, 7, -2, 7, 7, 2, -7, 2, 3, 7, -3, 7, 7, 3,
    -7, 3, 5, 6, -5, 6, 6, 5, -6, 5, 8, 0, 4, 7, -4, 7, 7, 4, -7, 4, 8, 1, 8, 2, 6, 6, -6, 6, 8, 3, 5,
    7, -5, 7, 7, 5, -7, 5, 8, 4, 6, 7, -6, 7, 7, 6, -7, 6, 8, 5, 7, 7, -7, 7, 8, 6, 8, 7,
];
/** Ceiling of `size / 2^bits`: how many blocks of that size cover `size` pixels. */
export function subsample(size, bits) {
    return (size + (1 << bits) - 1) >>> bits;
}
/**
 * Reads the codes of an entropy-coded image of `width` by `height` pixels, ready for
 * {@link readPixels}. Only the main image (`spatial`) may carry an entropy image choosing
 * prefix codes per block.
 */
export function startCodedImage(reader, width, height, spatial) {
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
        cache: cacheBits > 0 ? new Uint32Array(1 << cacheBits) : undefined,
    });
}
/** Reads an entropy-coded image of `width` by `height` pixels whole, as ARGB words. */
export function readCodedImage(reader, width, height, spatial) {
    let run = startCodedImage(reader, width, height, spatial);
    if (isFailure(run))
        return run;
    let error = readPixels(reader, run.data, run.data.pixels.length);
    if (error)
        return failure(error);
    return success(run.data.pixels);
}
/** Reads the color cache size, the entropy image and the prefix code groups. */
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
        for (let index = 0; index < entropy.length; index++) {
            let group = (entropy[index] >>> 8) & 0xffff;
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
/**
 * Reads `count` prefix code groups in stream order. Groups the entropy image never selects are
 * still read and validated, but only referenced ones are kept, so a forged group count cannot
 * hold more tables than the image has blocks.
 */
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
        DISTANCE_CODES,
    ];
    let groups = [];
    for (let index = 0; index < count; index++) {
        let codes = [];
        for (let size of sizes) {
            let code = readPrefixCode(reader, size);
            if (isFailure(code))
                return code;
            codes.push(code.data);
        }
        let [green, red, blue, alpha, distance] = codes;
        groups.push(referenced[index]
            ? { green, red, blue, alpha, distance, literal: trivialLiteral(red, blue, alpha) }
            : undefined);
    }
    return success(groups);
}
/** The fixed red, blue and alpha of a literal when no code among them reads a bit, or -1. */
function trivialLiteral(red, blue, alpha) {
    let r = red[0];
    let b = blue[0];
    let a = alpha[0];
    if ((r | b | a) >>> 16 !== 0)
        return -1;
    if (red.length !== 256 || blue.length !== 256 || alpha.length !== 256)
        return -1;
    for (let index = 1; index < 256; index++) {
        if (red[index] !== r || blue[index] !== b || alpha[index] !== a)
            return -1;
    }
    return ((a << 24) | (r << 16) | b) >>> 0;
}
/** The group that decodes pixel `(x, y)`. */
function groupAt(codes, x, y) {
    if (!codes.entropy)
        return codes.groups[0];
    let block = (y >>> codes.entropyBits) * codes.entropyWidth + (x >>> codes.entropyBits);
    return codes.groups[codes.entropy[block]];
}
/** The scan-line distance a distance code names, for an image `width` pixels wide. */
function planeDistance(width, code) {
    if (code > 120)
        return code - 120;
    let dx = NEIGHBORS[(code - 1) * 2];
    let dy = NEIGHBORS[(code - 1) * 2 + 1];
    let distance = dy * width + dx;
    return distance >= 1 ? distance : 1;
}
/**
 * Reads one symbol of `table` from the window held in `reader`'s fields; the pixel loop calls
 * it for the less frequent length and distance codes.
 */
function readCode(table, reader) {
    if (reader.count < 15)
        reader.fill();
    let window = reader.window;
    let root = window & 0xff;
    let entry = table[root];
    let length = entry >>> 16;
    if (length > ROOT_BITS) {
        window >>>= ROOT_BITS;
        reader.count -= ROOT_BITS;
        entry = table[root + (entry & 0xffff) + (window & ((1 << (length - ROOT_BITS)) - 1))];
        length = entry >>> 16;
    }
    reader.window = (window >>> length) | 0;
    reader.count -= length;
    return entry & 0xffff;
}
/** A length or distance from its prefix symbol and extra bits. */
function prefixValue(symbol, reader) {
    if (symbol < 4)
        return symbol + 1;
    let extra = (symbol - 2) >>> 1;
    let offset = (2 + (symbol & 1)) << extra;
    return offset + reader.read(extra) + 1;
}
/**
 * Copies `length` pixels from `distance` back, overlapping as LZ77 does: a distance shorter
 * than the length repeats the pixels it has just written.
 */
function copyBack(pixels, start, length, distance) {
    if (distance >= length) {
        pixels.copyWithin(start, start - distance, start - distance + length);
        return;
    }
    for (let index = start; index < start + length; index++) {
        pixels[index] = pixels[index - distance];
    }
}
/** Writes the pixel loop's bit state back into `reader`. */
function store(reader, at, window, count, padded) {
    reader.position = at;
    reader.window = window;
    reader.count = count;
    reader.padded = padded;
}
/**
 * Inserts pixels `from..to` into the color cache in order, so a cache hit sees every color
 * decoded before it.
 *
 * @returns `to`, the new count of cached pixels
 */
function fillCache(cache, shift, pixels, from, to) {
    for (let index = from; index < to; index++) {
        let color = pixels[index];
        cache[Math.imul(color, 0x1e35a7bd) >>> shift] = color;
    }
    return to;
}
/**
 * Reads pixels of `run` until `stop`, or the image's end. The bit window, the position and the
 * current group live in locals, and literals, the bulk of the work, are read inline; the
 * reader's fields are synchronized around the rarer backward references.
 *
 * @returns `undefined` when the pixels up to `stop` were read, or why not
 */
export function readPixels(reader, run, stop) {
    let { codes, pixels, width, cache } = run;
    let total = pixels.length;
    let end = Math.min(stop, total);
    let mask = codes.entropy ? (1 << codes.entropyBits) - 1 : -1;
    let shift = 32 - codes.cacheBits;
    let cached = run.cached;
    let bytes = reader.bytes;
    let size = bytes.length;
    let at = reader.position;
    let window = reader.window;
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
                    window |= bytes[at++] << count;
                else
                    padded += 8;
                count += 8;
            } while (count <= 24);
        }
        root = window & 0xff;
        entry = group.green[root];
        length = entry >>> 16;
        if (length > ROOT_BITS) {
            window >>>= ROOT_BITS;
            count -= ROOT_BITS;
            entry = group.green[root + (entry & 0xffff) + (window & ((1 << (length - ROOT_BITS)) - 1))];
            length = entry >>> 16;
        }
        window = (window >>> length) | 0;
        count -= length;
        let symbol = entry & 0xffff;
        if (symbol < LITERALS) {
            let literal = group.literal;
            if (literal >= 0) {
                pixels[position] = literal | (symbol << 8);
            }
            else {
                if (count < 15) {
                    do {
                        if (at < size)
                            window |= bytes[at++] << count;
                        else
                            padded += 8;
                        count += 8;
                    } while (count <= 24);
                }
                root = window & 0xff;
                entry = group.red[root];
                length = entry >>> 16;
                if (length > ROOT_BITS) {
                    window >>>= ROOT_BITS;
                    count -= ROOT_BITS;
                    entry = group.red[root + (entry & 0xffff) + (window & ((1 << (length - ROOT_BITS)) - 1))];
                    length = entry >>> 16;
                }
                window = (window >>> length) | 0;
                count -= length;
                let red = entry & 0xffff;
                if (count < 15) {
                    do {
                        if (at < size)
                            window |= bytes[at++] << count;
                        else
                            padded += 8;
                        count += 8;
                    } while (count <= 24);
                }
                root = window & 0xff;
                entry = group.blue[root];
                length = entry >>> 16;
                if (length > ROOT_BITS) {
                    window >>>= ROOT_BITS;
                    count -= ROOT_BITS;
                    entry = group.blue[root + (entry & 0xffff) + (window & ((1 << (length - ROOT_BITS)) - 1))];
                    length = entry >>> 16;
                }
                window = (window >>> length) | 0;
                count -= length;
                let blue = entry & 0xffff;
                if (count < 15) {
                    do {
                        if (at < size)
                            window |= bytes[at++] << count;
                        else
                            padded += 8;
                        count += 8;
                    } while (count <= 24);
                }
                root = window & 0xff;
                entry = group.alpha[root];
                length = entry >>> 16;
                if (length > ROOT_BITS) {
                    window >>>= ROOT_BITS;
                    count -= ROOT_BITS;
                    entry = group.alpha[root + (entry & 0xffff) + (window & ((1 << (length - ROOT_BITS)) - 1))];
                    length = entry >>> 16;
                }
                window = (window >>> length) | 0;
                count -= length;
                pixels[position] = (entry << 24) | (red << 16) | (symbol << 8) | blue;
            }
        }
        else if (symbol < LITERALS + LENGTH_CODES) {
            store(reader, at, window, count, padded);
            let copy = prefixValue(symbol - LITERALS, reader);
            let distance = planeDistance(width, prefixValue(readCode(group.distance, reader), reader));
            at = reader.position;
            window = reader.window;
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
        }
        else {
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
    store(reader, at, window, count, padded);
    run.position = position;
    run.x = x;
    run.y = y;
    run.cached = cached;
    if (reader.eos)
        return truncated("VP8L stream ends before its last pixel");
    return undefined;
}
