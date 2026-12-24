// Test-only PNG factory. Uses node:zlib for CRC and deflate so it is independent
// from the implementation under test.
import { crc32 as zcrc32, deflateSync } from "node:zlib";

export const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** One PNG chunk. `badCrc` flips the stored CRC. */
export function chunk(type, data = Buffer.alloc(0), { badCrc = false } = {}) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), Buffer.from(data)]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE((zcrc32(body) ^ (badCrc ? 1 : 0)) >>> 0);
  return Buffer.concat([head, body, crc]);
}

export function ihdrData(width, height, o = {}) {
  const { depth = 8, ctype = 2, compression = 0, filter = 0, interlace = 0 } = o;
  const b = Buffer.alloc(13);
  b.writeUInt32BE(width, 0);
  b.writeUInt32BE(height, 4);
  b.set([depth, ctype, compression, filter, interlace], 8);
  return b;
}

export const physData = (ppm = 23622, unit = 1) => {
  const b = Buffer.alloc(9);
  b.writeUInt32BE(ppm, 0);
  b.writeUInt32BE(ppm, 4);
  b[8] = unit;
  return b;
};

/** Raw scanlines (filter byte 0 + pixels). Uniform colour, or a gradient. */
export function rawImage(width, height, channels = 3, gradient = false) {
  const stride = 1 + width * channels;
  const raw = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    for (let x = 0; x < width; x++) {
      const o = row + 1 + x * channels;
      if (gradient) {
        // smooth 32-step ramps: looks like a gradient, stays well under the size limit
        raw[o] = Math.floor((x * 32) / width) * 8;
        raw[o + 1] = Math.floor((y * 32) / height) * 8;
        raw[o + 2] = 64;
      } else {
        raw[o] = 20;
        raw[o + 1] = 120;
        raw[o + 2] = 200;
      }
      if (channels === 4) raw[o + 3] = 255;
    }
  }
  return raw;
}

/** Split a buffer into n non-empty pieces. */
export function split(buf, n) {
  const size = Math.ceil(buf.length / n);
  const out = [];
  for (let i = 0; i < n; i++) out.push(buf.subarray(i * size, (i + 1) * size));
  return out.filter((p) => p.length > 0);
}

export const assemble = (chunks) => Buffer.concat([SIG, ...chunks]);

/**
 * Build a whole PNG. Options: width, height, channels (3|4), gradient, idats (number of
 * IDAT chunks), phys (true | ppm number | false), level, plus IHDR overrides
 * (depth, ctype, interlace, compression, filter).
 */
export function makePng(o = {}) {
  const { width = 2008, height = 1299, channels = 3, gradient = false, idats = 1, phys = false, level = 1 } = o;
  const ctype = o.ctype ?? (channels === 4 ? 6 : 2);
  const z = deflateSync(rawImage(width, height, channels, gradient), { level });
  const parts = [chunk("IHDR", ihdrData(width, height, { ...o, ctype }))];
  if (phys) parts.push(chunk("pHYs", physData(phys === true ? 23622 : phys)));
  for (const p of split(z, idats)) parts.push(chunk("IDAT", p));
  parts.push(chunk("IEND"));
  return assemble(parts);
}

/** Walk a PNG buffer and list its chunks (test-side parser). */
export function listChunks(png) {
  const out = [];
  let pos = 8;
  while (pos + 12 <= png.length) {
    const len = png.readUInt32BE(pos);
    out.push({
      type: png.toString("latin1", pos + 4, pos + 8),
      start: pos,
      data: png.subarray(pos + 8, pos + 8 + len),
      crc: png.readUInt32BE(pos + 8 + len),
      crcOk: zcrc32(png.subarray(pos + 4, pos + 8 + len)) === png.readUInt32BE(pos + 8 + len),
    });
    pos += 12 + len;
  }
  return out;
}

/** Recompute the CRC of the chunk that contains byte `at` (when `at` is inside a chunk body). */
export function fixCrcAt(png, at) {
  const out = Buffer.from(png);
  let pos = 8;
  while (pos + 12 <= out.length) {
    const len = out.readUInt32BE(pos);
    const end = pos + 8 + len;
    if (end + 4 > out.length) break;
    if (at >= pos + 4 && at < end) {
      out.writeUInt32BE(zcrc32(out.subarray(pos + 4, end)), end);
      break;
    }
    pos = end + 4;
  }
  return out;
}
