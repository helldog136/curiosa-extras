// Carousel cards: the zip writer, read back by a small reader written here (no tool of the machine, no library).
import test from "node:test";
import assert from "node:assert/strict";
import { createZip, crc32 } from "../modules/blog-cards/zip.mjs";

/** An independent reader: finds the end record, walks the central directory, checks every header against its local twin and the CRC against the bytes. */
function readZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  assert.ok(end >= 0, "end of central directory record");
  const count = v.getUint16(end + 10, true), dirSize = v.getUint32(end + 12, true), dirOffset = v.getUint32(end + 16, true);
  assert.equal(v.getUint16(end + 8, true), count);
  assert.equal(dirOffset + dirSize, end, "the directory ends where the end record starts");
  assert.equal(v.getUint16(end + 20, true), 0, "no comment");
  const dec = new TextDecoder("utf-8", { fatal: true });
  const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const files = [];
  let p = dirOffset;
  for (let i = 0; i < count; i++) {
    assert.equal(v.getUint32(p, true), 0x02014b50, "central header signature");
    const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true);
    const sum = v.getUint32(p + 16, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    assert.equal(method, 0, "stored");
    assert.equal(flags & 0x0800, 0x0800, "names flagged as UTF-8");
    assert.equal(csize, usize);
    assert.equal(v.getUint32(local, true), 0x04034b50, "local header signature");
    assert.equal(v.getUint32(local + 14, true), sum, "same CRC in both headers");
    assert.equal(v.getUint32(local + 18, true), csize);
    assert.equal(v.getUint32(local + 22, true), usize);
    const lName = v.getUint16(local + 26, true), lExtra = v.getUint16(local + 28, true);
    assert.equal(dec.decode(bytes.subarray(local + 30, local + 30 + lName)), name);
    const data = bytes.subarray(local + 30 + lName + lExtra, local + 30 + lName + lExtra + usize);
    assert.equal(crc(data), sum, `CRC of ${name}`);
    files.push({ name, data: data.slice(), date: v.getUint16(p + 14, true), time: v.getUint16(p + 12, true) });
    p += 46 + nameLen + extraLen + commentLen;
  }
  assert.equal(p, end, "the directory has no stray bytes");
  return files;
}

const enc = (s) => new TextEncoder().encode(s);

test("CRC-32 of known values", () => {
  assert.equal(crc32(new Uint8Array(0)), 0);
  assert.equal(crc32(enc("123456789")), 0xcbf43926);
  assert.equal(crc32(enc("The quick brown fox jumps over the lazy dog")), 0x414fa339);
  assert.equal(crc32(enc("a")), 0xe8b7be43);
});

test("a zip with several files reads back byte for byte", () => {
  const jpeg = Uint8Array.from({ length: 5000 }, (_, i) => (i * 31 + 7) & 255);
  const files = [
    { name: "etoile-nord-01.jpg", data: jpeg },
    { name: "etoile-nord-02.jpg", data: enc("deux") },
    { name: "vide.txt", data: new Uint8Array(0) },
    { name: "été-🌙.txt", data: enc("accents et emoji") },
  ];
  const out = readZip(createZip(files));
  assert.deepEqual(out.map((f) => f.name), files.map((f) => f.name));
  for (const [i, f] of out.entries()) assert.deepEqual(f.data, files[i].data);
});

test("an empty zip is just an end record, and a zip made twice is identical", () => {
  const empty = createZip([]);
  assert.equal(empty.length, 22);
  assert.deepEqual(readZip(empty), []);
  const files = [{ name: "a.png", data: enc("x") }];
  assert.deepEqual(createZip(files), createZip(files));
});

test("the date written on the entries is the one given, 2000-01-01 by default", () => {
  const dosDate = (y, m, d) => ((y - 1980) << 9) | (m << 5) | d;
  assert.equal(readZip(createZip([{ name: "a", data: enc("x") }]))[0].date, dosDate(2000, 1, 1));
  const f = readZip(createZip([{ name: "a", data: enc("x") }], { date: new Date(2026, 11, 10, 13, 46, 20) }))[0];
  assert.equal(f.date, dosDate(2026, 12, 10));
  assert.equal(f.time, (13 << 11) | (46 << 5) | 10);
});

test("a large file keeps the right sizes and CRC", () => {
  const big = new Uint8Array(3 * 1024 * 1024).map((_, i) => (i ^ (i >> 8)) & 255);
  const [f] = readZip(createZip([{ name: "big.jpg", data: big }]));
  assert.equal(f.data.length, big.length);
  assert.equal(crc32(f.data), crc32(big));
});

test("names that could escape the folder, empty names and duplicates are refused", () => {
  const data = enc("x");
  for (const name of ["../a.jpg", "a/../b", "/abs.jpg", "C:\\x.jpg", "a\\b.jpg", "", ".", "a//b", "a\0b", "dir/"]) assert.throws(() => createZip([{ name, data }]), RangeError, JSON.stringify(name));
  assert.throws(() => createZip([{ name: 12, data }]), TypeError);
  assert.throws(() => createZip([{ name: "a", data }, { name: "a", data }]), /duplicate/);
  assert.throws(() => createZip([{ name: "a", data: "text" }]), TypeError);
  assert.throws(() => createZip("nope"), TypeError);
  assert.equal(readZip(createZip([{ name: "dossier/a.jpg", data }]))[0].name, "dossier/a.jpg");
});
