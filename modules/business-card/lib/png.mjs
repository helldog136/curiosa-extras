// Server-side checks for a business card PNG drawn in the browser.
// Pure functions, no dependencies beyond node:zlib. validatePng never throws.
import { inflateSync } from "node:zlib";

/** Millimetres to pixels at a given resolution. */
export const px = (mm, dpi) => Math.round((mm / 25.4) * dpi);
/** Pixels per millimetre at a given resolution. */
export const pxPerMm = (dpi) => dpi / 25.4;

const DPI = 600;
/** Accepted sizes at 600 dpi: with 3 mm bleed (91x61 mm) and trimmed (85x55 mm). */
export const CARD_DIMS = Object.freeze([
  Object.freeze({ width: px(91, DPI), height: px(61, DPI), bleed: true }),
  Object.freeze({ width: px(85, DPI), height: px(55, DPI), bleed: false }),
]);

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
// Only these chunk types may appear. Everything else (text, profiles, palettes,
// transparency, timestamps, unknown ancillary chunks...) is refused.
const ALLOWED_CHUNKS = new Set(["IHDR", "IDAT", "pHYs", "IEND"]);
const CHANNELS = { 2: 3, 6: 4 }; // colour type -> samples per pixel

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 of bytes[start, end). */
export function crc32(bytes, start = 0, end = bytes.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const fail = (reason) => ({ ok: false, reason });
// Realm-independent test (a Uint8Array built in another vm context still counts).
const isBytes = (v) => Object.prototype.toString.call(v) === "[object Uint8Array]";
const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const typeAt = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

/**
 * Validate a card PNG. Returns { ok: true, width, height, bleed, hasPhys } or
 * { ok: false, reason } with reason one of: type, size, structure, crc, chunk,
 * dimensions, format, idat, phys, order.
 *
 * Check order: signature, size, chunk walk (structure), per chunk whitelist then
 * CRC, IEND placement, dimensions, format, IDAT layout, chunk order, pHYs,
 * decompression (bounded by the expected size + 1 byte).
 */
export function validatePng(bytes, { maxBytes = 1_500_000, allowed = CARD_DIMS } = {}) {
  try {
    return check(bytes, maxBytes, allowed);
  } catch {
    return fail("structure"); // safety net: hostile input must never throw
  }
}

function check(bytes, maxBytes, allowed) {
  if (!isBytes(bytes) || bytes.length < 8) return fail("type");
  for (let i = 0; i < 8; i++) if (bytes[i] !== SIGNATURE[i]) return fail("type");
  if (bytes.length > maxBytes) return fail("size");

  // 1. Walk the chunks: every chunk must be complete, the first must be a 13-byte IHDR.
  const chunks = [];
  let pos = 8;
  while (pos < bytes.length) {
    if (bytes.length - pos < 12) return fail("structure");
    const len = u32(bytes, pos);
    if (len > bytes.length - pos - 12) return fail("structure");
    chunks.push({ type: typeAt(bytes, pos + 4), start: pos, data: pos + 8, len });
    pos += 12 + len;
  }
  if (chunks.length === 0 || chunks[0].type !== "IHDR" || chunks[0].len !== 13) {
    return fail("structure");
  }

  // 2. Whitelist and CRC (CRC covers the type and the data).
  for (const c of chunks) {
    if (!ALLOWED_CHUNKS.has(c.type)) return fail("chunk");
    if (crc32(bytes, c.start + 4, c.data + c.len) !== u32(bytes, c.data + c.len)) {
      return fail("crc");
    }
  }

  // 3. IEND: exactly one, and the very last thing in the file.
  const iendCount = chunks.filter((c) => c.type === "IEND").length;
  if (iendCount > 1) return fail("order");
  if (iendCount === 0 || chunks[chunks.length - 1].type !== "IEND") return fail("structure");
  if (chunks[chunks.length - 1].len !== 0) return fail("structure");

  // 4. IHDR content.
  const h = chunks[0].data;
  const width = u32(bytes, h);
  const height = u32(bytes, h + 4);
  const [depth, ctype, compression, filter, interlace] = bytes.subarray(h + 8, h + 13);
  const size = allowed.find((d) => d.width === width && d.height === height);
  if (!size) return fail("dimensions");
  if (depth !== 8 || !(ctype in CHANNELS) || compression !== 0 || filter !== 0 || interlace !== 0) {
    return fail("format");
  }

  // 5. IDAT: at least one, all consecutive.
  const idats = chunks.filter((c) => c.type === "IDAT");
  if (idats.length === 0) return fail("idat");
  const first = chunks.indexOf(idats[0]);
  const last = chunks.indexOf(idats[idats.length - 1]);
  if (last - first + 1 !== idats.length) return fail("idat");

  // 6. Order: one IHDR, at most one pHYs, pHYs before IDAT.
  if (chunks.filter((c) => c.type === "IHDR").length > 1) return fail("order");
  const physes = chunks.filter((c) => c.type === "pHYs");
  if (physes.length > 1) return fail("order");
  if (physes.length === 1 && chunks.indexOf(physes[0]) > first) return fail("order");

  // 7. pHYs: 9 bytes, unit = metre.
  if (physes.length === 1 && (physes[0].len !== 9 || bytes[physes[0].data + 8] !== 1)) {
    return fail("phys");
  }

  // 8. Decompress with a hard output cap (decompression bomb guard).
  const expected = height * (1 + width * CHANNELS[ctype]);
  const compressed = new Uint8Array(idats.reduce((n, c) => n + c.len, 0));
  let at = 0;
  for (const c of idats) {
    compressed.set(bytes.subarray(c.data, c.data + c.len), at);
    at += c.len;
  }
  let out;
  try {
    const r = inflateSync(compressed, { maxOutputLength: expected + 1, info: true });
    if (r.engine.bytesWritten !== compressed.length) return fail("idat"); // bytes after the zlib stream
    out = r.buffer;
  } catch {
    return fail("idat");
  }
  if (out.length !== expected) return fail("idat");
  const stride = 1 + width * CHANNELS[ctype];
  for (let y = 0; y < height; y++) if (out[y * stride] > 4) return fail("idat"); // bad row filter

  return { ok: true, width, height, bleed: size.bleed, hasPhys: physes.length === 1 };
}

// ---------------------------------------------------------------- alt text

const TEXT = {
  en: { card: "Business card", of: " of ", role: ", ", phrase: ": " },
  fr: { card: "Carte de visite", of: " de ", role: ", ", phrase: " : " },
};
const FIELD_MAX = 80;
const TOTAL_MAX = 240;

const cut = (s, n) => Array.from(s).slice(0, n).join("");

/** Clean one user field: no control/format characters, no < > ", single spaces, 80 chars max. */
function clean(v) {
  if (typeof v !== "string") return "";
  const s = v
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029<>"]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  return cut(s, FIELD_MAX).trim();
}

/**
 * Alternative text built on the server, never taken from the browser.
 * en: "Business card of NAME, ROLE: PHRASE"; fr: "Carte de visite de NAME, ROLE : PHRASE".
 * Empty fields are left out. siteName is only used when there is no name.
 */
export function altText({ name, role, phrase, siteName } = {}, locale = "en") {
  const t = typeof locale === "string" && /^fr(?:[-_]|$)/i.test(locale) ? TEXT.fr : TEXT.en;
  const who = clean(name) || clean(siteName);
  const r = clean(role);
  const p = clean(phrase);
  let s = t.card;
  if (who) s += t.of + who;
  if (r) s += t.role + r;
  if (p) s += t.phrase + p;
  return cut(s, TOTAL_MAX).trimEnd();
}
