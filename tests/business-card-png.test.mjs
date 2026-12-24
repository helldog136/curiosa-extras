import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { CARD_DIMS, px, pxPerMm, validatePng, altText } from "../modules/business-card/lib/png.mjs";
import {
  SIG, chunk, ihdrData, physData, rawImage, split, assemble, makePng, listChunks, fixCrcAt,
} from "./helpers/business-card-make-png.mjs";

const W = 2008, H = 1299; // trimmed 85x55 mm at 600 dpi
const BW = 2150, BH = 1441; // 91x61 mm with bleed

// Standard parts for hand-assembled files.
const z = (w = W, h = H, ch = 3) => deflateSync(rawImage(w, h, ch), { level: 1 });
const IHDR = (w = W, h = H, o) => chunk("IHDR", ihdrData(w, h, o));
const IDAT = (data = z()) => chunk("IDAT", data);
const IEND = () => chunk("IEND");
const reason = (bytes, opts) => validatePng(bytes, opts).reason;

// ------------------------------------------------------------------ constants

test("CARD_DIMS follows px(mm, dpi) at 600 dpi", () => {
  assert.equal(px(91, 600), 2150);
  assert.equal(px(61, 600), 1441);
  assert.equal(px(85, 600), 2008);
  assert.equal(px(55, 600), 1299);
  assert.deepEqual(
    CARD_DIMS.map((d) => [d.width, d.height, d.bleed]),
    [[2150, 1441, true], [2008, 1299, false]],
  );
  assert.equal(pxPerMm(25.4), 1);
});

// ------------------------------------------------------------------ valid files

test("valid: trimmed size, RGB, no pHYs", () => {
  assert.deepEqual(validatePng(makePng()), { ok: true, width: W, height: H, bleed: false, hasPhys: false });
});

test("valid: bleed size, RGB, with pHYs", () => {
  const r = validatePng(makePng({ width: BW, height: BH, phys: true }));
  assert.deepEqual(r, { ok: true, width: BW, height: BH, bleed: true, hasPhys: true });
});

test("valid: RGBA for both sizes", () => {
  assert.equal(validatePng(makePng({ channels: 4 })).ok, true);
  assert.equal(validatePng(makePng({ width: BW, height: BH, channels: 4, phys: true })).bleed, true);
});

test("valid: 1 and 3 IDAT chunks, gradient image", () => {
  const one = makePng({ gradient: true, idats: 1 });
  const three = makePng({ gradient: true, idats: 3 });
  assert.equal(listChunks(three).filter((c) => c.type === "IDAT").length, 3);
  assert.equal(validatePng(one).ok, true);
  assert.equal(validatePng(three).ok, true);
  assert.ok(one.length < 1_500_000, `gradient fixture is ${one.length} bytes`);
});

test("valid: Buffer and plain Uint8Array copies behave the same", () => {
  const buf = makePng();
  assert.equal(validatePng(new Uint8Array(buf)).ok, true);
});

test("valid: custom allowed sizes", () => {
  const allowed = [{ width: 16, height: 8, bleed: false }];
  const png = makePng({ width: 16, height: 8 });
  assert.equal(validatePng(png, { allowed }).ok, true);
  assert.equal(reason(png), "dimensions");
});

// ------------------------------------------------------------------ one test per failure reason

test('reason "type": signature missing or damaged', () => {
  assert.equal(reason(Buffer.from("\xff\xd8\xff\xe0 not a png at all", "latin1")), "type");
  const bad = Buffer.from(makePng());
  bad[1] = 0x51; // "PNG" -> "QNG"
  assert.equal(reason(bad), "type");
  const crlf = Buffer.from(makePng());
  crlf[4] = 0x0a; // CR replaced by LF: line-ending check bytes damaged
  assert.equal(reason(crlf), "type");
});

test('reason "size": above maxBytes, boundary is inclusive', () => {
  const png = makePng();
  assert.equal(validatePng(png, { maxBytes: png.length }).ok, true);
  assert.equal(reason(png, { maxBytes: png.length - 1 }), "size");
  const huge = Buffer.concat([SIG, Buffer.alloc(1_500_000 - 7)]); // 1_500_001 bytes
  assert.equal(huge.length, 1_500_001);
  assert.equal(reason(huge), "size");
});

test('reason "structure": truncated chunk', () => {
  const png = makePng();
  assert.equal(reason(png.subarray(0, png.length - 20)), "structure");
  assert.equal(reason(png.subarray(0, 8 + 12)), "structure"); // inside IHDR
});

test('reason "structure": first chunk is not IHDR', () => {
  assert.equal(reason(assemble([chunk("pHYs", physData()), IHDR(), IDAT(), IEND()])), "structure");
  assert.equal(reason(assemble([IDAT(), IEND()])), "structure");
});

test('reason "structure": IHDR is not 13 bytes', () => {
  const short = chunk("IHDR", ihdrData(W, H).subarray(0, 12));
  const long = chunk("IHDR", Buffer.concat([ihdrData(W, H), Buffer.from([0])]));
  assert.equal(reason(assemble([short, IDAT(), IEND()])), "structure");
  assert.equal(reason(assemble([long, IDAT(), IEND()])), "structure");
});

test('reason "structure": IEND missing (cut on a chunk boundary)', () => {
  assert.equal(reason(assemble([IHDR(), IDAT()])), "structure");
});

test('reason "structure": bytes after IEND', () => {
  const png = makePng();
  assert.equal(reason(Buffer.concat([png, Buffer.from([0])])), "structure");
  assert.equal(reason(Buffer.concat([png, Buffer.from("trailing payload that is long enough")])), "structure");
  assert.equal(reason(Buffer.concat([png, chunk("IDAT", Buffer.from("x"))])), "structure");
});

test('reason "structure": 8 signature bytes only', () => {
  assert.equal(reason(SIG), "structure");
});

test('reason "structure": IEND with data', () => {
  assert.equal(reason(assemble([IHDR(), IDAT(), chunk("IEND", Buffer.from([1]))])), "structure");
});

test('reason "crc": corrupted CRC in IHDR, IDAT and IEND', () => {
  assert.equal(reason(assemble([chunk("IHDR", ihdrData(W, H), { badCrc: true }), IDAT(), IEND()])), "crc");
  assert.equal(reason(assemble([IHDR(), chunk("IDAT", z(), { badCrc: true }), IEND()])), "crc");
  assert.equal(reason(assemble([IHDR(), IDAT(), chunk("IEND", Buffer.alloc(0), { badCrc: true })])), "crc");
  const png = Buffer.from(makePng());
  png[100] ^= 0xff; // a data byte, CRC not fixed
  assert.equal(reason(png), "crc");
});

test('reason "chunk": every chunk outside IHDR/IDAT/pHYs/IEND is refused', () => {
  const extras = {
    tEXt: Buffer.from("Comment\0hello"),
    iTXt: Buffer.from("Comment\0\0\0\0\0hello"),
    zTXt: Buffer.from("Comment\0\0xyz"),
    eXIf: Buffer.from("II*\0"),
    iCCP: Buffer.from("p\0\0xyz"),
    PLTE: Buffer.from([1, 2, 3]),
    tRNS: Buffer.from([0, 0, 0, 0, 0, 0]),
    gAMA: Buffer.from([0, 1, 0, 0]),
    sRGB: Buffer.from([0]),
    cHRM: Buffer.alloc(32),
    bKGD: Buffer.alloc(6),
    tIME: Buffer.alloc(7),
    abCd: Buffer.from("unknown ancillary"), // ancillary + private (lowercase first letter)
    ABCD: Buffer.from("unknown critical"),
    sBIT: Buffer.from([8, 8, 8]),
    acTL: Buffer.alloc(8),
  };
  for (const [type, data] of Object.entries(extras)) {
    assert.equal(reason(assemble([IHDR(), chunk(type, data), IDAT(), IEND()])), "chunk", type);
    assert.equal(reason(assemble([IHDR(), IDAT(), chunk(type, data), IEND()])), "chunk", `${type} after IDAT`);
  }
});

test('reason "dimensions": off by one, swapped, zero', () => {
  assert.equal(reason(makePng({ width: 2150, height: 1440 })), "dimensions");
  assert.equal(reason(makePng({ width: 2149, height: 1441 })), "dimensions");
  assert.equal(reason(makePng({ width: 1299, height: 2008 })), "dimensions");
  assert.equal(reason(assemble([IHDR(0, 0), IDAT(deflateSync(Buffer.alloc(0))), IEND()])), "dimensions");
  assert.equal(reason(assemble([IHDR(0xffffffff, 0xffffffff), IDAT(), IEND()])), "dimensions");
});

test('reason "format": depth, colour type, interlace, compression, filter', () => {
  const bad = (o) => assemble([IHDR(W, H, o), IDAT(), IEND()]);
  assert.equal(reason(bad({ depth: 16 })), "format");
  assert.equal(reason(bad({ depth: 1 })), "format");
  assert.equal(reason(bad({ ctype: 0 })), "format"); // grey
  assert.equal(reason(bad({ ctype: 3 })), "format"); // palette
  assert.equal(reason(bad({ ctype: 4 })), "format"); // grey + alpha
  assert.equal(reason(bad({ interlace: 1 })), "format");
  assert.equal(reason(bad({ compression: 1 })), "format");
  assert.equal(reason(bad({ filter: 1 })), "format");
});

test('reason "idat": no IDAT', () => {
  assert.equal(reason(assemble([IHDR(), IEND()])), "idat");
});

test('reason "idat": IDAT chunks are not consecutive', () => {
  const [a, b] = split(z(), 2);
  assert.equal(reason(assemble([IHDR(), chunk("IDAT", a), chunk("pHYs", physData()), chunk("IDAT", b), IEND()])), "idat");
});

test('reason "idat": data is not a zlib stream', () => {
  assert.equal(reason(assemble([IHDR(), chunk("IDAT", Buffer.from("definitely not zlib data")), IEND()])), "idat");
  assert.equal(reason(assemble([IHDR(), chunk("IDAT", z().subarray(0, 100)), IEND()])), "idat"); // truncated stream
  const damaged = Buffer.from(z());
  damaged[damaged.length - 1] ^= 0xff; // adler32
  assert.equal(reason(assemble([IHDR(), chunk("IDAT", damaged), IEND()])), "idat");
});

test('reason "idat": decompressed size differs from height x (1 + width x channels)', () => {
  assert.equal(reason(assemble([IHDR(), IDAT(z(W, H - 1)), IEND()])), "idat"); // one row short
  assert.equal(reason(assemble([IHDR(), IDAT(z(W, H + 1)), IEND()])), "idat"); // one row extra
  assert.equal(reason(assemble([IHDR(W, H, { ctype: 6 }), IDAT(z(W, H, 3)), IEND()])), "idat"); // RGB data, RGBA header
  assert.equal(reason(assemble([IHDR(W, H, { ctype: 2 }), IDAT(z(W, H, 4)), IEND()])), "idat");
  assert.equal(reason(assemble([IHDR(), IDAT(deflateSync(Buffer.alloc(0))), IEND()])), "idat");
});

test('reason "idat": bytes after the zlib stream, invalid row filter', () => {
  assert.equal(reason(assemble([IHDR(), IDAT(Buffer.concat([z(), Buffer.from("tail")])), IEND()])), "idat");
  const raw = rawImage(W, H);
  raw[5 * (1 + W * 3)] = 9; // row 5 claims filter type 9
  assert.equal(reason(assemble([IHDR(), IDAT(deflateSync(raw, { level: 1 })), IEND()])), "idat");
});

test('reason "idat": decompression bomb (200 MB) fails fast', () => {
  const bomb = deflateSync(Buffer.alloc(200 * 1024 * 1024), { level: 1 });
  const png = assemble([IHDR(), chunk("IDAT", bomb), IEND()]);
  assert.ok(png.length < 1_500_000, `bomb is ${png.length} bytes, must pass the size check`);
  const t0 = performance.now();
  const r = validatePng(png);
  const ms = performance.now() - t0;
  assert.deepEqual(r, { ok: false, reason: "idat" });
  assert.ok(ms < 300, `bomb rejected in ${ms.toFixed(1)} ms`);
});

test('reason "phys": wrong length or unit', () => {
  const withPhys = (data) => assemble([IHDR(), chunk("pHYs", data), IDAT(), IEND()]);
  assert.equal(reason(withPhys(physData().subarray(0, 8))), "phys");
  assert.equal(reason(withPhys(Buffer.concat([physData(), Buffer.from([0])]))), "phys");
  assert.equal(reason(withPhys(physData(23622, 0))), "phys"); // unit unknown
  assert.equal(reason(withPhys(physData(23622, 2))), "phys");
  assert.equal(validatePng(withPhys(physData(23622, 1))).hasPhys, true);
});

test('reason "order": pHYs after IDAT, several pHYs, several IHDR, several IEND', () => {
  assert.equal(reason(assemble([IHDR(), IDAT(), chunk("pHYs", physData()), IEND()])), "order");
  assert.equal(reason(assemble([IHDR(), chunk("pHYs", physData()), chunk("pHYs", physData()), IDAT(), IEND()])), "order");
  assert.equal(reason(assemble([IHDR(), IHDR(), IDAT(), IEND()])), "order");
  assert.equal(reason(assemble([IHDR(), IDAT(), IEND(), IEND()])), "order");
});

// ------------------------------------------------------------------ hostile inputs

test("hostile inputs never throw and give a reason", () => {
  const inputs = [
    null, undefined, "", "PNG", "\x89PNG\r\n\x1a\n", 0, 1.5, NaN, true, {}, { length: 10 }, [], [1, 2, 3],
    Array.from(SIG), new ArrayBuffer(100), new Uint16Array(20), new DataView(new ArrayBuffer(16)),
    new Uint8Array(0), new Uint8Array(7), Symbol("x"), () => 1,
  ];
  for (const v of inputs) {
    const r = validatePng(v);
    assert.equal(r.ok, false, String(typeof v));
    assert.equal(r.reason, "type", String(typeof v));
  }
  assert.equal(reason(new Uint8Array(SIG)), "structure"); // 8 signature bytes only
  assert.equal(reason(Buffer.concat([SIG, Buffer.alloc(11)])), "structure");
  // chunk length field pointing far beyond the file
  const huge = Buffer.concat([SIG, Buffer.from([0xff, 0xff, 0xff, 0xff]), Buffer.from("IHDR"), Buffer.alloc(20)]);
  assert.equal(reason(huge), "structure");
  // hostile options do not throw either
  assert.equal(typeof validatePng(makePng(), { allowed: [] }).ok, "boolean");
  assert.equal(validatePng(makePng(), { allowed: [] }).reason, "dimensions");
});

// ------------------------------------------------------------------ fuzzing

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("2000 single-byte mutations: no exception, ok or a known reason", (t) => {
  const KNOWN = new Set(["type", "size", "structure", "crc", "chunk", "dimensions", "format", "idat", "phys", "order"]);
  const bases = [
    makePng({ phys: true }),
    makePng({ width: BW, height: BH, channels: 4, idats: 3 }),
    makePng({ gradient: true, idats: 2, phys: 11811 }),
  ];
  for (const b of bases) assert.equal(validatePng(b).ok, true);
  const rand = mulberry32(20240607);
  const seen = {};
  for (let i = 0; i < 2000; i++) {
    const base = bases[i % bases.length];
    // uniform positions would almost always land inside IDAT: also aim at the signature,
    // IHDR, pHYs and the first IDAT header (first 70 bytes) and at the last 24 bytes (IEND)
    const zone = rand();
    const at = zone < 0.35 ? Math.floor(rand() * 70)
      : zone < 0.45 ? base.length - 1 - Math.floor(rand() * 24)
      : Math.floor(rand() * base.length);
    let m = Buffer.from(base);
    m[at] = m[at] ^ (1 + Math.floor(rand() * 255)); // always a different byte
    if (i % 2 === 1) m = fixCrcAt(m, at); // let half of them get past the CRC check
    let r;
    assert.doesNotThrow(() => { r = validatePng(m); }, `mutation ${i} at ${at}`);
    assert.ok(r.ok === true || KNOWN.has(r.reason), `mutation ${i}: ${JSON.stringify(r)}`);
    const key = r.ok ? "ok" : r.reason;
    seen[key] = (seen[key] || 0) + 1;
  }
  t.diagnostic(`outcomes: ${JSON.stringify(seen)}`);
  assert.ok(Object.keys(seen).length >= 5, `only ${Object.keys(seen).join(",")} reached`);
  assert.ok(seen.crc > 500, "CRC check should catch most raw mutations");
});

// ------------------------------------------------------------------ alt text

test("altText: English and French templates", () => {
  const f = { name: "Camille", role: "Illustrator", phrase: "Drawing quiet things" };
  assert.equal(altText(f, "en"), "Business card of Camille, Illustrator: Drawing quiet things");
  assert.equal(altText(f, "fr"), "Carte de visite de Camille, Illustrator : Drawing quiet things");
  assert.equal(altText(f), altText(f, "en"));
  assert.equal(altText(f, "de"), altText(f, "en")); // unknown locale falls back to English
  assert.equal(altText(f, "fr-FR"), altText(f, "fr"));
  assert.equal(altText(f, null), altText(f, "en"));
});

test("altText: empty fields are omitted cleanly", () => {
  assert.equal(altText({ name: "Camille" }, "en"), "Business card of Camille");
  assert.equal(altText({ name: "Camille", role: "  " }, "en"), "Business card of Camille");
  assert.equal(altText({ name: "Camille", phrase: "Hello" }, "en"), "Business card of Camille: Hello");
  assert.equal(altText({ name: "Camille", role: "Mage" }, "fr"), "Carte de visite de Camille, Mage");
  assert.equal(altText({ role: "Mage", phrase: "Hi" }, "en"), "Business card, Mage: Hi");
  assert.equal(altText({}, "fr"), "Carte de visite");
  assert.equal(altText(undefined, "en"), "Business card");
  assert.equal(altText({ name: 42, role: null, phrase: {} }, "en"), "Business card");
});

test("altText: siteName is a fallback when there is no name", () => {
  assert.equal(altText({ siteName: "Lune Douce" }, "en"), "Business card of Lune Douce");
  assert.equal(altText({ name: "Camille", siteName: "Lune Douce" }, "en"), "Business card of Camille");
});

test("altText: fields are cleaned", () => {
  const out = altText({ name: "  etoile \u0000\u0007_nord\n\n", role: 'a\t\tb   c', phrase: '<script>alert("x")</script>' }, "en");
  assert.equal(out, "Business card of etoile _nord, a b c: script alert( x ) /script");
  assert.ok(!/[<>"\u0000-\u001f]/.test(out));
  assert.equal(altText({ name: "a\u202Eb\u200Bc\u2028d" }, "en"), "Business card of a b c d"); // bidi / zero width / line sep
  assert.equal(altText({ name: "L'équipe" }, "fr"), "Carte de visite de L'équipe"); // apostrophes are kept
});

test("altText: 80 characters per field, 240 in total", () => {
  const long = "x".repeat(200);
  assert.equal(altText({ name: long }, "en"), "Business card of " + "x".repeat(80));
  const all = altText({ name: long, role: long, phrase: long }, "fr");
  assert.ok(all.length <= 240, `length ${all.length}`);
  assert.ok(all.startsWith("Carte de visite de " + "x".repeat(80) + ", " + "x".repeat(80) + " : x"));
  // cut by code point: an emoji is never split in two
  const emoji = altText({ name: "😀".repeat(100) }, "en");
  assert.equal(Array.from(emoji).length, "Business card of ".length + 80);
  assert.ok(!/[\ud800-\udbff]$/.test(emoji));
  // a cut that lands on a space does not leave trailing whitespace
  const words = "ab ".repeat(40); // 80 chars after cleaning: "ab ab ... ab"
  for (const extra of ["", "x", "xx"]) {
    const t = altText({ name: words + extra, role: words, phrase: "w ".repeat(60) }, "fr");
    assert.ok(t.length <= 240 && t === t.trimEnd(), JSON.stringify(t));
  }
});
