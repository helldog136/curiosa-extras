// A minimal zip writer: "stored" entries (no compression), which is right for JPEG and PNG files that are already compressed.
// No dependency, works in a browser and in Node. Limits are the classic zip ones: 65535 files, 4 GiB in all.

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

/** CRC-32 (the zip and PNG one) of some bytes, as an unsigned number. */
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const dosTime = (d) => ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
const dosDate = (d) => ((Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;

/** A name is kept only if it stays inside the folder where the zip is opened. */
function checkName(name) {
  if (typeof name !== "string") throw new TypeError("a zip entry name must be text");
  if (!name) throw new RangeError("a zip entry needs a name");
  if (/^[/\\]|^[A-Za-z]:|\\|\0/.test(name) || name.split("/").some((p) => p === ".." || p === "" || p === ".")) throw new RangeError(`unsafe zip entry name: ${name}`);
}

/**
 * Builds a zip file. `files` is a list of `{ name, data }` (`data` a Uint8Array); `date` (a Date, 1 January 2000 by default) is written on every entry, so the same input always gives the same bytes.
 * Returns a Uint8Array.
 */
export function createZip(files, { date = new Date(2000, 0, 1, 0, 0, 0) } = {}) {
  if (!Array.isArray(files)) throw new TypeError("files must be a list");
  if (files.length > 0xffff) throw new RangeError("a zip holds 65535 files at most");
  const enc = new TextEncoder();
  const seen = new Set();
  const entries = files.map(({ name, data }) => {
    checkName(name);
    if (seen.has(name)) throw new RangeError(`duplicate zip entry name: ${name}`);
    seen.add(name);
    if (!(data instanceof Uint8Array)) throw new TypeError(`the data of ${name} must be a Uint8Array`);
    return { nameBytes: enc.encode(name), data, crc: crc32(data) };
  });
  const time = dosTime(date), day = dosDate(date);
  let size = 22;
  for (const e of entries) size += 30 + e.nameBytes.length + e.data.length + 46 + e.nameBytes.length;
  if (size > 0xffffffff) throw new RangeError("a zip of this writer holds 4 GiB at most");
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  let p = 0;
  const u16 = (n) => { v.setUint16(p, n, true); p += 2; };
  const u32 = (n) => { v.setUint32(p, n, true); p += 4; };
  const put = (b) => { out.set(b, p); p += b.length; };
  for (const e of entries) {
    e.offset = p;
    u32(0x04034b50); u16(20); u16(0x0800); u16(0); u16(time); u16(day);   // signature, version, flags (UTF-8 names), method 0 = stored, time, date
    u32(e.crc); u32(e.data.length); u32(e.data.length); u16(e.nameBytes.length); u16(0);
    put(e.nameBytes); put(e.data);
  }
  const dirStart = p;
  for (const e of entries) {
    u32(0x02014b50); u16(20); u16(20); u16(0x0800); u16(0); u16(time); u16(day);
    u32(e.crc); u32(e.data.length); u32(e.data.length); u16(e.nameBytes.length); u16(0); u16(0); u16(0); u16(0); u32(0); u32(e.offset);
    put(e.nameBytes);
  }
  const dirSize = p - dirStart;
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length); u32(dirSize); u32(dirStart); u16(0);
  return out;
}
