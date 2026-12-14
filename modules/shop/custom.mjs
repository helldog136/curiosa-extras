// Shop (beta): the CUSTOMER TEXT of a product made by a workshop (T-081). An OPTION PER PRODUCT, chosen by the shop that sells (right `manage`), OFF by default:
// a new product, a product made before this option existed and an imported product have none. Nothing here applies to the shop's own products.
//
// THE OPTION (stored on the product, `net.custom` = { label, max, hint }; absent = off): the name of the field the customer reads (LABEL_MAX characters), the
// longest text (1 to TEXT_MAX_MAX characters, DEFAULT_MAX when left empty) and an optional hint (HINT_MAX). The label and the longest text are part of the DESIGN
// KEY (netdesign.mjs keyOf): the workshop validates that this product takes a customer text with that name and that length, and changing either sends the design
// back to a draft like any other change (a product on sale goes off sale). The hint stays on this shop: it is not sent and not in the key.
// THE TEXT the customer types: ONE line, plain text. Control, direction and invisible characters are taken out, spaces are folded, the text is NFC; a line break
// is refused (never folded silently: the customer reads why). It is counted in characters as a person counts them (code points). It is never read as HTML or
// Markdown: every place that shows it escapes it, or sets it as text.
// WHERE IT GOES: the cart line, the order line, the order page and the order e-mail of the customer, the network order to the workshop (`custom` { label, text },
// only for a product whose validated design carries the option) and the workshop's order and production view. NEVER: a journal line, a dashboard task, a table
// with a search, an e-mail to the owner, an address (URL), a file name, a ticket. It is erased with the customer's name and address, on both shops.
// NOT MODERATED: nothing reads its meaning. The workshop may refuse an order (a reason and ideas, as for any order).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);

export const LABEL_MAX = 40, HINT_MAX = 60, TEXT_MAX_MIN = 1, TEXT_MAX_MAX = 60, DEFAULT_MAX = 30;

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** Characters taken out of a customer's text: controls (C0, C1), line and paragraph separators, direction marks and overrides, invisible spaces and the BOM. */
const STRIP = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb]/g;
const BREAK = /[\n\r\u0085\u2028\u2029]/;

/** The option as stored, read with bounds: { label, max, hint } or null (off, or anything that does not hold). Pure. */
export function optionOf(raw) {
  if (!isObj(raw)) return null;
  const label = L.clean(raw.label, LABEL_MAX);
  const max = raw.max;
  if (!label || typeof raw.label !== "string" || raw.label.length > LABEL_MAX + 20 || !Number.isSafeInteger(max) || max < TEXT_MAX_MIN || max > TEXT_MAX_MAX) return null;
  return { label, max, hint: L.clean(raw.hint, HINT_MAX) };
}
/** What the workshop validates: the label and the longest text (never the hint). Null when the option is off. Pure. */
export const keyPartOf = (opt) => (opt ? { label: opt.label, max: opt.max } : null);
/** The part of a design key for the option: "" when it is off, so every design made before this option keeps its key. Pure. */
export const keyText = (part) => (part ? `|custom:v1|${JSON.stringify([part.label, part.max])}` : "");

/**
 * The window « Customer text » of a product (right manage): the switch, the label, the longest text (empty = DEFAULT_MAX), the hint.
 * \u2192 { ok: true, option } (null = off) | { ok: false, errors: { field: code } } with code "label" | "labelLong" | "max" | "hint". Pure.
 */
export function optionFromForm(values) {
  if (values?.enabled !== "on") return { ok: true, option: null };
  const errors = {};
  const rawLabel = String(values.label ?? ""), label = L.clean(rawLabel, LABEL_MAX + 1);
  if (!label) errors.label = "label"; else if (label.length > LABEL_MAX) errors.label = "labelLong";
  const t = String(values.max ?? "").trim();
  const max = t === "" ? DEFAULT_MAX : /^\d{1,3}$/.test(t) ? Number(t) : NaN;
  if (!(Number.isSafeInteger(max) && max >= TEXT_MAX_MIN && max <= TEXT_MAX_MAX)) errors.max = "max";
  const rawHint = String(values.hint ?? "");
  if (L.clean(rawHint, HINT_MAX + 1).length > HINT_MAX) errors.hint = "hint";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, option: { label, max, hint: L.clean(rawHint, HINT_MAX) } };
}

/** The length of a text as a person counts it (code points: an accent written as one character counts one). Pure. */
export const lengthOf = (text) => [...String(text ?? "")].length;

/**
 * A customer's text, cleaned: one line, plain text, `max` characters at most. Empty is allowed (the text is optional).
 * \u2192 { ok: true, text } | { ok: false, code: "line" | "long" | "type" }. Pure.
 */
export function cleanText(raw, max) {
  if (raw === undefined || raw === null) return { ok: true, text: "" };
  if (typeof raw !== "string") return { ok: false, code: "type" };
  if (raw.length > TEXT_MAX_MAX * 8 + 64) return { ok: false, code: "long" };   // far too long: refused before any work on it
  if (BREAK.test(raw)) return { ok: false, code: "line" };
  const text = raw.normalize("NFC").replace(STRIP, "").replace(/\s+/g, " ").trim();
  if (lengthOf(text) > max) return { ok: false, code: "long" };
  return { ok: true, text };
}

/** The text of a line as stored on an order or a network order: { label, text } read with bounds, or null. Pure. */
export function lineOf(raw) {
  if (!isObj(raw) || typeof raw.text !== "string" || !raw.text) return null;
  const label = L.clean(raw.label, LABEL_MAX), r = cleanText(raw.text, TEXT_MAX_MAX);
  return label && r.ok && r.text ? { label, text: r.text } : null;
}

/** « {label}: {text} » written in ONE pass: a label or a text that itself contains « {text} », « {label} » or « $& » is shown as typed (ctx.t replaces one name after the other). Pure. */
export const lineText = (ctx, c) => ctx.t("customLine", { label: "{label}", text: "{text}" }).replace(/\{(label|text)\}/g, (m, k) => c[k]);
