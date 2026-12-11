// WCAG 2 contrast between two colours, and the choice of a readable text colour. Pure: no dependency, works in a browser and in Node.
// Colours are written as "#rgb", "#rrggbb" (with an optional alpha pair for the 4 and 8 digit forms) or "rgb(r, g, b)" / "rgba(r, g, b, a)" (commas or spaces).

/** The contrast the cards promise for every text (WCAG AA, normal text). */
export const MIN_CONTRAST = 4.5;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Reads a colour. Returns `{ r, g, b, a }` (0-255, alpha 0-1) or `null` when the text is not a colour this file understands. */
export function parseColor(input) {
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
export function flatten(fg, bg) {
  const a = fg.a ?? 1;
  const mix = (f, b) => Math.round(f * a + b * (1 - a));
  return { r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b), a: 1 };
}

/** Relative luminance (0 black, 1 white), WCAG 2 definition. */
export function luminance({ r, g, b }) {
  const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Contrast ratio between two colours, from 1 to 21. A background with transparency is laid over white, then a text with transparency over that background.
 * Throws a TypeError for a colour it cannot read: a wrong colour must never pass as readable.
 */
export function contrastRatio(foreground, background) {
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
export function readableText(background, { light = "#ffffff", dark = "#111111", min = MIN_CONTRAST } = {}) {
  const l = contrastRatio(light, background), d = contrastRatio(dark, background);
  const pickLight = l > d;
  const ratio = pickLight ? l : d;
  return { color: pickLight ? light : dark, ratio, ok: ratio >= min };
}

/** True when `foreground` reaches `min` on `background`. */
export const isReadable = (foreground, background, min = MIN_CONTRAST) => contrastRatio(foreground, background) >= min;
