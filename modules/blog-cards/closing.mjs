// The closing card: a sentence in the voice of the person who writes the blog, with the address of the site written as text (an image has no link).
// Pure: no page, no canvas. The page reads the setting `closingText` (one line per language of the site) and passes it here.
//
// The sentence is the author's, not the interface's: it speaks to the readers of the carousel the way the author chooses. The default is the
// sentence the site owner gave; anyone can replace it in the settings of the module. "[adresse]" or "[address]" marks where the address goes.

/** The default sentence of the closing card, by language (English for a language this file does not know). */
const DEFAULTS = Object.freeze({
  fr: "Tu veux en savoir plus ? Viens sur mon site à l'adresse [adresse]",
  en: "Want to know more? Come to my site at [address]",
});
export const closingDefault = (lang) => DEFAULTS[String(lang ?? "").slice(0, 2).toLowerCase()] ?? DEFAULTS.en;

/** The markers that stand for the address, in any language and any case. */
export const MARKERS = Object.freeze(["[adresse]", "[address]"]);
const RE_MARKER = /\[(?:adresse|address)\]/i;
/** At most this many characters in the sentence: a closing card holds one short sentence. */
export const CLOSING_MAX_CHARS = 160;

/** The address of the site as people type it: no scheme and no "/" at the end. `https://example.test/` → `example.test`. */
export function siteAddress(siteUrl) {
  const raw = String(siteUrl ?? "").trim();
  return raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
}

/**
 * The closing card, ready to draw: `{ before, address, after }`. `address` is "" when the sentence has no marker (the author chose a sentence without it).
 * `text`: the setting (empty = the default of `lang`). Control characters and line breaks become spaces; the sentence is cut at CLOSING_MAX_CHARS.
 */
export function closingCard({ text = "", lang = "en", siteUrl = "" } = {}) {
  let s = String(text ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s) s = closingDefault(lang);
  s = [...s].slice(0, CLOSING_MAX_CHARS).join("").trim();
  const m = RE_MARKER.exec(s);
  if (!m) return { before: s, address: "", after: "" };
  return { before: s.slice(0, m.index).trim(), address: siteAddress(siteUrl), after: s.slice(m.index + m[0].length).replace(RE_MARKER, "").trim() };
}
