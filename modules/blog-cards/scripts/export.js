// Carousel cards: the downloads. Runs after cards.js, which draws the cards in the strip and writes on the page their state (data-bc-state) and the
// colours of their texts (data-bc-pairs). Before any file: the contrast of every text is checked; a pale text (under 4.5) or a colour that cannot be
// measured gives a warning under the buttons, and the button clicked becomes "download anyway": a second click makes the files. JPEG: sRGB, 1080 × 1350, on white, 8 MB at most (the quality
// goes down by steps when a file is too heavy). PNG: 1080 × 1350. On a phone that can share files, the cards go to the share sheet; elsewhere one zip
// (or one file for a single card). The names come from the server (names.mjs). Nothing is sent and nothing is stored.
(() => {
  "use strict";
// ── copy of zip.mjs: do not edit here, see tests/helpers/blogCardsBundle.mjs ──
// A minimal zip writer: "stored" entries (no compression), which is right for JPEG and PNG files that are already compressed.
// No dependency, works in a browser and in Node. Limits are the classic zip ones: 65535 files, 4 GiB in all.

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

/** CRC-32 (the zip and PNG one) of some bytes, as an unsigned number. */
function crc32(bytes) {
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
function createZip(files, { date = new Date(2000, 0, 1, 0, 0, 0) } = {}) {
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
// ── end of the copy of zip.mjs ──
// ── copy of contrast.mjs: do not edit here, see tests/helpers/blogCardsBundle.mjs ──
// WCAG 2 contrast between two colours, and the choice of a readable text colour. Pure: no dependency, works in a browser and in Node.
// Colours are written as "#rgb", "#rrggbb" (with an optional alpha pair for the 4 and 8 digit forms) or "rgb(r, g, b)" / "rgba(r, g, b, a)" (commas or spaces).

/** The contrast the cards promise for every text (WCAG AA, normal text). */
const MIN_CONTRAST = 4.5;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Reads a colour. Returns `{ r, g, b, a }` (0-255, alpha 0-1) or `null` when the text is not a colour this file understands. */
function parseColor(input) {
  if (typeof input !== "string") return null;
  const s = input.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = /^rgba?\(\s*(-?[\d.]+%?)[\s,]+(-?[\d.]+%?)[\s,]+(-?[\d.]+%?)(?:\s*[,/]\s*(-?[\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const ch = (v) => (v.endsWith("%") ? (parseFloat(v) / 100) * 255 : parseFloat(v));
    const r = ch(m[1]), g = ch(m[2]), b = ch(m[3]);
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255), a: clamp(a, 0, 1) };
  }
  return null;
}

/** Lays a colour with some transparency over an opaque one. */
function flatten(fg, bg) {
  const a = fg.a ?? 1;
  const mix = (f, b) => Math.round(f * a + b * (1 - a));
  return { r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b), a: 1 };
}

/** Relative luminance (0 black, 1 white), WCAG 2 definition. */
function luminance({ r, g, b }) {
  const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Contrast ratio between two colours, from 1 to 21. A background with transparency is laid over white, then a text with transparency over that background.
 * Throws a TypeError for a colour it cannot read: a wrong colour must never pass as readable.
 */
function contrastRatio(foreground, background) {
  const f = parseColor(foreground), b = parseColor(background);
  if (!f) throw new TypeError(`not a colour: ${String(foreground)}`);
  if (!b) throw new TypeError(`not a colour: ${String(background)}`);
  const bg = flatten(b, { r: 255, g: 255, b: 255 });
  const fg = flatten(f, bg);
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The text colour to put on a background: the better of a light and a dark candidate.
 * Returns `{ color, ratio, ok }`, where `ok` says the ratio reaches `min` (4.5 by default); when neither candidate reaches it, the better one is still returned with `ok: false`
 * so that the caller can warn instead of guessing.
 */
function readableText(background, { light = "#ffffff", dark = "#111111", min = MIN_CONTRAST } = {}) {
  const l = contrastRatio(light, background), d = contrastRatio(dark, background);
  const pickLight = l > d;
  const ratio = pickLight ? l : d;
  return { color: pickLight ? light : dark, ratio, ok: ratio >= min };
}

/** True when `foreground` reaches `min` on `background`. */
const isReadable = (foreground, background, min = MIN_CONTRAST) => contrastRatio(foreground, background) >= min;
// ── end of the copy of contrast.mjs ──
// ── copy of download.mjs: do not edit here, see tests/helpers/blogCardsBundle.mjs ──
// The download of the cards: the choices made before a file leaves the page. Pure: no page, no canvas, no import.
// The browser runs this very text: scripts/export.js carries a copy of it (with zip.mjs and contrast.mjs), and a test keeps the copy identical.

/** The heaviest JPEG file a carousel accepts (8 MB). */
const JPEG_MAX_BYTES = 8 * 1024 * 1024;
/** The JPEG qualities tried in turn: the first one whose file is light enough is kept. */
const JPEG_QUALITIES = Object.freeze([0.92, 0.85, 0.78, 0.7, 0.6, 0.5]);

/**
 * Encodes a card with the first quality of `qualities` whose file weighs `max` bytes at most.
 * `encode(quality)` returns (a promise of) a Blob, or anything with a `size`. Returns `{ blob, quality }`, or `{ blob: null, quality, size }`
 * when even the lowest quality is too heavy. Throws when the browser gives no file: an empty file is never handed over.
 */
async function encodeWithin(encode, { max = JPEG_MAX_BYTES, qualities = JPEG_QUALITIES } = {}) {
  let last = { blob: null, quality: null, size: 0 };
  for (const quality of qualities) {
    const blob = await encode(quality);
    if (!blob || !(blob.size > 0)) throw new Error("no file");
    if (blob.size <= max) return { blob, quality };
    last = { blob: null, quality, size: blob.size };
  }
  return last;
}

/**
 * The text colours that are too pale on their background, the worst first: `[{ part, ratio }]`. `pairs`: `[{ part, fg, bg }]`, read on the cards.
 * `ratioOf(fg, bg)` is `contrastRatio` of contrast.mjs. A pair whose colours cannot be read (a colour space other than sRGB) is not judged.
 */
function lowContrast(pairs, ratioOf, min) {
  const out = [];
  for (const p of Array.isArray(pairs) ? pairs : []) {
    let ratio;
    try { ratio = ratioOf(p.fg, p.bg); } catch { continue; }
    if (ratio < min) out.push({ part: String(p.part ?? ""), ratio });
  }
  return out.sort((a, b) => a.ratio - b.ratio);
}

/** The parts whose colours cannot be measured (a colour space other than sRGB, such as display-p3 or oklch): the page says so instead of staying silent. */
function unmeasured(pairs, ratioOf) {
  const out = [];
  for (const p of Array.isArray(pairs) ? pairs : []) {
    try { ratioOf(p.fg, p.bg); } catch { out.push(String(p.part ?? "")); }
  }
  return out;
}

/**
 * The warning a download shows before it goes, or null when every text is measured and readable: the palest text first
 * (`{ kind: "low", part, ratio }`), else the first colour that could not be measured (`{ kind: "unmeasured", part }`).
 * A warning never blocks: the person reads it, then downloads anyway with a second click.
 */
function downloadWarning(pairs, ratioOf, min) {
  const low = lowContrast(pairs, ratioOf, min);
  if (low.length) return { kind: "low", part: low[0].part, ratio: low[0].ratio };
  const odd = unmeasured(pairs, ratioOf);
  return odd.length ? { kind: "unmeasured", part: odd[0] } : null;
}

/** A ratio written for people: one decimal, rounded DOWN, so that 4.46 never reads as 4.5. */
const ratioText = (ratio) => Math.floor(ratio * 10) / 10;

/**
 * True when the cards go to the share sheet of a phone instead of a download: a touch screen, and a browser that says it can share these files.
 * `nav` is `navigator`, `coarse` the answer to `(pointer: coarse)`.
 */
function shouldShare(nav, files, coarse) {
  if (!coarse || !nav || typeof nav.share !== "function" || typeof nav.canShare !== "function") return false;
  try { return nav.canShare({ files }) === true; } catch { return false; }
}
// ── end of the copy of download.mjs ──

  const root = document.querySelector(".bc[data-bc]");
  if (!root) return;
  let D;
  try { D = JSON.parse(root.getAttribute("data-bc")); } catch { return; }
  const T = D.t || {};
  const box = document.getElementById("bc-export"), status = document.getElementById("bc-export-status");
  if (!box || !status || !D.files) return;
  const buttons = [...box.querySelectorAll("button[data-format]")];
  const labels = new Map(buttons.map((b) => [b, b.textContent]));
  const say = (key, vars) => String(T[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
  const number = (n) => { try { return new Intl.NumberFormat(document.documentElement.lang || D.lang || "en", { maximumFractionDigits: 1 }).format(n); } catch { return String(n); } };
  const TYPES = { jpeg: "image/jpeg", png: "image/png" };

  let busy = false;
  /** The button that asked for a confirmation: its next click downloads despite the warning. One at a time; a new drawing forgets it. */
  let armed = null;
  function disarm() { if (armed) armed.textContent = labels.get(armed); armed = null; }
  function arm(button, format) { disarm(); armed = button; button.textContent = say(format === "png" ? "exportAnywayPng" : "exportAnywayJpeg"); }
  const partName = (part) => T[`part-${part}`] || T["part-text"] || part;
  const warningText = (w) => (w.kind === "low"
    ? say("exportContrast", { part: partName(w.part), ratio: number(ratioText(w.ratio)), min: number(MIN_CONTRAST) })
    : say("exportUnmeasured", { part: partName(w.part) }));
  const state = () => root.getAttribute("data-bc-state");
  function sync() {
    box.hidden = !!D.empty || (state() !== "ready" && state() !== "drawing");
    for (const b of buttons) b.disabled = busy || state() !== "ready";
  }
  /** The feedback under the buttons (a polite live region): what is happening, what went wrong and what to do. */
  function tell(text, bad) { status.textContent = text || ""; status.classList.toggle("bc-bad", !!bad); }

  const blobOf = (canvas, type, quality) => new Promise((done) => canvas.toBlob(done, type, quality));
  /** A JPEG of a card: the card laid on white (a JPEG has no transparency), in sRGB, at the first quality that keeps it under 8 MB. */
  async function jpegOf(canvas) {
    const flat = document.createElement("canvas");
    flat.width = canvas.width; flat.height = canvas.height;
    const g = flat.getContext("2d", { alpha: false, colorSpace: "srgb" });
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, flat.width, flat.height); g.drawImage(canvas, 0, 0);
    return (await encodeWithin((q) => blobOf(flat, TYPES.jpeg, q))).blob;
  }
  async function pngOf(canvas) { const blob = await blobOf(canvas, TYPES.png); if (!blob || !(blob.size > 0)) throw new Error("no file"); return blob; }

  function save(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function run(button) {
    const format = button.getAttribute("data-format");
    if (busy || state() !== "ready" || !TYPES[format]) return;
    let pairs = [];
    try { pairs = JSON.parse(root.getAttribute("data-bc-pairs") || "[]"); } catch { pairs = []; }
    const warning = downloadWarning(pairs, contrastRatio, MIN_CONTRAST);
    if (warning && armed !== button) { arm(button, format); tell(warningText(warning), true); return; } // first click: the warning, never a block
    disarm();
    busy = true; sync(); button.setAttribute("aria-busy", "true"); tell(say("exportWorking"));
    try {
      const canvases = [...document.querySelectorAll("#bc-strip canvas")];
      const names = (D.files[format] || []).slice(0, canvases.length);
      if (!canvases.length || names.length < canvases.length) throw new Error("cards");
      const files = [];
      for (let i = 0; i < canvases.length; i++) {
        const blob = format === "jpeg" ? await jpegOf(canvases[i]) : await pngOf(canvases[i]);
        if (!blob) { tell(say("exportHeavy"), true); return; }
        files.push(new File([blob], names[i], { type: TYPES[format] }));
      }
      if (shouldShare(navigator, files, typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches)) {
        try { await navigator.share({ files }); tell(say("exportShared", { count: files.length })); return; } catch (e) {
          if (e && e.name === "AbortError") { tell(""); return; } // the person closed the share sheet
          // the share sheet refused (for example after a long preparation): an ordinary download instead
        }
      }
      if (files.length === 1) { save(files[0], files[0].name); tell(say("exportDone", { name: files[0].name })); return; }
      const entries = [];
      for (const f of files) entries.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
      const name = D.files.zip[format];
      save(new Blob([createZip(entries, { date: new Date() })], { type: "application/zip" }), name);
      tell(say("exportDone", { name }));
    } catch {
      tell(say("exportFailed"), true);
    } finally {
      busy = false; button.removeAttribute("aria-busy"); sync();
    }
  }

  for (const b of buttons) b.addEventListener("click", () => run(b));
  new MutationObserver(() => { if (armed) { disarm(); tell(""); } sync(); }).observe(root, { attributes: true, attributeFilter: ["data-bc-state"] });
  sync();
})();
