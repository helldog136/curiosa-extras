// The download of the cards: the choices made before a file leaves the page. Pure: no page, no canvas, no import.
// The browser runs this very text: scripts/export.js carries a copy of it (with zip.mjs and contrast.mjs), and a test keeps the copy identical.

/** The heaviest JPEG file a carousel accepts (8 MB). */
export const JPEG_MAX_BYTES = 8 * 1024 * 1024;
/** The JPEG qualities tried in turn: the first one whose file is light enough is kept. */
export const JPEG_QUALITIES = Object.freeze([0.92, 0.85, 0.78, 0.7, 0.6, 0.5]);

/**
 * Encodes a card with the first quality of `qualities` whose file weighs `max` bytes at most.
 * `encode(quality)` returns (a promise of) a Blob, or anything with a `size`. Returns `{ blob, quality }`, or `{ blob: null, quality, size }`
 * when even the lowest quality is too heavy. Throws when the browser gives no file: an empty file is never handed over.
 */
export async function encodeWithin(encode, { max = JPEG_MAX_BYTES, qualities = JPEG_QUALITIES } = {}) {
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
export function lowContrast(pairs, ratioOf, min) {
  const out = [];
  for (const p of Array.isArray(pairs) ? pairs : []) {
    let ratio;
    try { ratio = ratioOf(p.fg, p.bg); } catch { continue; }
    if (ratio < min) out.push({ part: String(p.part ?? ""), ratio });
  }
  return out.sort((a, b) => a.ratio - b.ratio);
}

/** The parts whose colours cannot be measured (a colour space other than sRGB, such as display-p3 or oklch): the page says so instead of staying silent. */
export function unmeasured(pairs, ratioOf) {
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
export function downloadWarning(pairs, ratioOf, min) {
  const low = lowContrast(pairs, ratioOf, min);
  if (low.length) return { kind: "low", part: low[0].part, ratio: low[0].ratio };
  const odd = unmeasured(pairs, ratioOf);
  return odd.length ? { kind: "unmeasured", part: odd[0] } : null;
}

/** A ratio written for people: one decimal, rounded DOWN, so that 4.46 never reads as 4.5. */
export const ratioText = (ratio) => Math.floor(ratio * 10) / 10;

/**
 * True when the cards go to the share sheet of a phone instead of a download: a touch screen, and a browser that says it can share these files.
 * `nav` is `navigator`, `coarse` the answer to `(pointer: coarse)`.
 */
export function shouldShare(nav, files, coarse) {
  if (!coarse || !nav || typeof nav.share !== "function" || typeof nav.canShare !== "function") return false;
  try { return nav.canShare({ files }) === true; } catch { return false; }
}
