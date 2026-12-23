// Shop (beta): the SHARED TOOLS of the workshop files (T-088 lot T4-2). The workshop part of the shop (the files that lot T4 moves to the module
// shop-custom-items: netcatalog.workshop, netorder.workshop, netdesign.workshop, netorderadmin.workshop, designadmin.workshop, supplieradmin,
// workshop.internal) reaches the rest of the shop through ONE hinge only, host.mjs (the contract shop.network), and takes its plain tools from this file.
// This file imports nothing of the shop: only node built-ins. Lot T4 copies it whole, unchanged.
//
// Every block between `// @verbatim <file>` and `// @end` is a VERBATIM copy of the shop file it names (pure helpers, and the storage helpers of the
// workshop's own documents `config/supplier` and `config/supplierTerms`): tests/shop-workshop-imports.test.mjs checks each block, piece by piece, against
// that file, so the two never drift apart while both exist. Only the lines outside those blocks are this file's own (the imports and two small names the
// copies read: `L` and `Ship`).
//
// What a copy changes, and why it is safe (read, T-088 T4-2):
//  - `withLock` keeps its waiting list on `globalThis` (the same symbol as lib.mjs): the copy and the shop's lib.mjs share ONE list of locks per process.
//  - `limited` keeps its own counters in this file: only the workshop counts with it (`netdesign|<shop>|in|<pairing>`, design submissions per hour).
//  - the storage helpers read and write the store of the instance that runs them: in the shop today, in shop-custom-items after lot T4 (its data: lot T4b).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

// @verbatim lib.mjs
export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export const LIMITS = {
  products: 500, variantsPerProduct: 20, title: 120, description: 2000, label: 60, address: 400, name: 80, firstName: 60, lastName: 60, email: 200, note: 1000, tracking: 80,
  photos: 8, photoAlt: 120,   // photos per product, characters of the description of a photo
  legalForm: 80, companyNumber: 40, vatNumber: 40, mediation: 600, privacyUrl: 300,   // the seller's legal identity (the legal pages are written from it)
  legalText: 20_000,          // characters of one legal page in one language
  maxPerLine: 5,            // pieces of one variant in one cart (a "single" variant is always 1)
  linesPerCart: 20,
  cartsPerVisitorPerHour: 6, // new carts
  addsPerVisitorPerHour: 60,
  heldGlobal: 500,           // live reservations on the whole shop (anti-hoarding cap)
  ordersPerVisitorPerHour: 5,
  maxPrice: 10_000_000,      // 100 000.00
  maxStock: 100_000,
  purgeBatch: 200,
  linkResendsPerDay: 5,
  mailBatch: 10,                       // e-mails sent in one pass
  mailMaxAgeMs: 3 * 24 * 3_600_000,    // an e-mail still unsent after 3 days is given up
  mailsPerAddressPerDay: 12,           // nobody can use the shop to flood an address someone typed
  ownerMailEveryMs: 3_600_000, ownerGroupMs: 10 * 60_000, ownerEventsMax: 200, logKeepMs: 14 * 24 * 3_600_000,
  paymentAttempts: 5,         // payment pages created for one order
  notifyMinGapMs: 5000,       // one provider notification per payment per 5 seconds is enough: it only triggers a state read
  pollBatch: 20, pollMinGapMs: 120_000, pollWindowMs: 3 * 24 * 3_600_000,
  refundsPerOrder: 20,                // refunds written in one order's journal
  openRefundMaxDays: 45,              // a refund the provider never confirms stops holding the erasure after this long
  erasePerPass: 100,                  // orders erased in one scheduled pass (the rest waits for the next one)
  exportsPerHour: 20,                 // customer data exports for the whole shop
  promoTriesPerVisitorPerHour: 30,    // discount codes typed by one visitor (on top of the pause after failed tries, see promoguard.mjs)
};

export const DEFAULT_LABEL = "{default}";
export const labelOf = (ctx, variant) => (variant?.label === DEFAULT_LABEL ? ctx.t("firstOption") : String(variant?.label ?? ""));

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export function clean(v, max, multiline = false) {
  let t = String(v ?? "").normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "");
  t = multiline ? t.replace(/\n{3,}/g, "\n\n") : t.replace(/\s+/g, " ");
  return t.trim().slice(0, max);
}

export const idOk = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(v);

export function clipText(text, max) {
  const t = String(text ?? "");
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

export const hashToken = (kind, token) => createHash("sha256").update(`shop:${kind}:${token}`).digest("hex");
export const sameHash = (a, b) => typeof a === "string" && typeof b === "string" && /^[0-9a-f]{64}$/.test(a) && /^[0-9a-f]{64}$/.test(b) && timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));

const memory = new Map();
export function limited(bucket, max, windowMs, now = Date.now()) {
  const recent = (memory.get(bucket) ?? []).filter((t) => now - t < windowMs);
  recent.push(now); memory.set(bucket, recent);
  if (memory.size > 5000) for (const [k, v] of memory) if (!v.some((t) => now - t < 24 * HOUR)) memory.delete(k);
  return recent.length > max;
}

const LOCKS = (globalThis[Symbol.for("curiosa.shop.locks")] ??= new Map());
export async function withLock(key, fn) {
  const prev = LOCKS.get(key) ?? Promise.resolve();
  let release;
  const tail = prev.then(() => new Promise((r) => { release = r; }));
  LOCKS.set(key, tail);
  await prev;
  try { return await fn(); } finally { release(); if (LOCKS.get(key) === tail) LOCKS.delete(key); }
}
// @end

// @verbatim lib.mjs
/** A day, written in the language of the page and without a hyphen to break the line: "15/06/2026". Accepts a date, a number or an ISO text. */
export function dayText(when, lang) {
  const d = new Date(when);
  if (Number.isNaN(d.getTime())) return "";
  try { return new Intl.DateTimeFormat(lang || "en", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(d); } catch { return d.toISOString().slice(0, 10); }
}
/** The same day for a table cell: its spaces cannot break, so "15 juin 2026" stays on one line whatever the room left by the other columns. */
export function dayCellText(when, lang) { return dayText(when, lang).replace(/ /g, "\u00a0"); }
// @end

// @verbatim net.mjs
export const WINDOW_MS = 5 * 60_000;

export function canonicalJson(value) {
  if (value === null) return "null";
  switch (typeof value) {
    case "string": return JSON.stringify(value.normalize("NFC"));
    case "boolean": return JSON.stringify(value);
    case "number": if (!Number.isSafeInteger(value)) throw new TypeError("canonicalJson: only safe integers are allowed"); return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) return `[${value.map((x) => canonicalJson(x)).join(",")}]`;
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) throw new TypeError("canonicalJson: only plain objects");
      const keys = Object.keys(value).map((k) => [k.normalize("NFC"), k]).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
      for (let i = 1; i < keys.length; i++) if (keys[i][0] === keys[i - 1][0]) throw new TypeError("canonicalJson: duplicate key");
      return `{${keys.map(([nk, k]) => `${JSON.stringify(nk)}:${canonicalJson(value[k])}`).join(",")}}`;
    }
    default: throw new TypeError(`canonicalJson: ${typeof value} is not allowed`);
  }
}
export const digestOf = (body) => createHash("sha256").update(canonicalJson(body)).digest("hex");

export const newMessageId = () => { for (;;) { const s = randomBytes(16).toString("base64url"); if (/^[A-Za-z0-9]/.test(s)) return s; } };

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

export function gate({ shopPaused, pairing, product = null } = {}) {
  if (shopPaused !== false) return { open: false, level: "shop", reason: "shop_paused" };
  if (!isObj(pairing)) return { open: false, level: "pairing", reason: "no_pairing" };
  if (pairing.suspended !== false) return { open: false, level: "pairing", reason: "pairing_suspended" };
  if (product !== null && (!isObj(product) || product.paused !== false)) return { open: false, level: "product", reason: "product_paused" };
  return { open: true };
}
// @end

// @verbatim shipping.mjs
export const COUNTRIES = ("AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW").split(" ");

export const ZONES = ["home", "europe", "world"];
export const isCountry = (c) => typeof c === "string" && COUNTRIES.includes(c);
// @end

// @verbatim netprice.mjs
export const VAT_STATUSES = ["charged", "notCharged"];
const QID = /^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/;
const PID = /^[a-z2-7]{16}$/;
const CURRENCY = /^[A-Z]{3}$/;
const isCents = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 10_000_000_000;

export function quoteBody(q) {
  if (!q || typeof q !== "object" || Array.isArray(q)) return null;
  const s = q.shipCents && typeof q.shipCents === "object" ? q.shipCents : null;
  const b = {
    quoteId: q.quoteId, client: q.client, workshop: q.workshop, productId: q.productId, variantId: q.variantId, unitCents: q.unitCents, currency: q.currency, shipFrom: q.shipFrom,
    shipCents: s ? { home: s.home ?? null, europe: s.europe ?? null, world: s.world ?? null } : null, vatStatus: q.vatStatus, termsVersion: q.termsVersion, issuedAt: q.issuedAt, validUntil: q.validUntil,
  };
  const ok = QID.test(String(b.quoteId)) && PID.test(String(b.client)) && PID.test(String(b.workshop)) && L.idOk(b.productId) && L.idOk(b.variantId) && isCents(b.unitCents) && b.unitCents > 0 && CURRENCY.test(String(b.currency))
    && (b.shipFrom === "" || Ship.isCountry(b.shipFrom)) && b.shipCents !== null && Ship.ZONES.every((z) => b.shipCents[z] === null || isCents(b.shipCents[z]))
    && VAT_STATUSES.includes(b.vatStatus) && Number.isSafeInteger(b.termsVersion) && b.termsVersion >= 1 && Number.isSafeInteger(b.issuedAt) && Number.isSafeInteger(b.validUntil) && b.validUntil > b.issuedAt;
  return ok ? b : null;
}
// @end

// @verbatim custom.mjs
export const LABEL_MAX = 40, HINT_MAX = 60, TEXT_MAX_MIN = 1, TEXT_MAX_MAX = 60, DEFAULT_MAX = 30;

/** Characters taken out of a customer's text: controls (C0, C1), line and paragraph separators, direction marks and overrides, invisible spaces and the BOM. */
const STRIP = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb]/g;
const BREAK = /[\n\r\u0085\u2028\u2029]/;

export function optionOf(raw) {
  if (!isObj(raw)) return null;
  const label = L.clean(raw.label, LABEL_MAX);
  const max = raw.max;
  if (!label || typeof raw.label !== "string" || raw.label.length > LABEL_MAX + 20 || !Number.isSafeInteger(max) || max < TEXT_MAX_MIN || max > TEXT_MAX_MAX) return null;
  return { label, max, hint: L.clean(raw.hint, HINT_MAX) };
}

export const keyText = (part) => (part ? `|custom:v1|${JSON.stringify([part.label, part.max])}` : "");

export const lengthOf = (text) => [...String(text ?? "")].length;

export function cleanText(raw, max) {
  if (raw === undefined || raw === null) return { ok: true, text: "" };
  if (typeof raw !== "string") return { ok: false, code: "type" };
  if (raw.length > TEXT_MAX_MAX * 8 + 64) return { ok: false, code: "long" };   // far too long: refused before any work on it
  if (BREAK.test(raw)) return { ok: false, code: "line" };
  const text = raw.normalize("NFC").replace(STRIP, "").replace(/\s+/g, " ").trim();
  if (lengthOf(text) > max) return { ok: false, code: "long" };
  return { ok: true, text };
}

export function lineOf(raw) {
  if (!isObj(raw) || typeof raw.text !== "string" || !raw.text) return null;
  const label = L.clean(raw.label, LABEL_MAX), r = cleanText(raw.text, TEXT_MAX_MAX);
  return label && r.ok && r.text ? { label, text: r.text } : null;
}

export const lineText = (ctx, c) => ctx.t("customLine", { label: "{label}", text: "{text}" }).replace(/\{(label|text)\}/g, (m, k) => c[k]);
// @end

// @verbatim supplier.mjs
export const TERMS_SCHEMA = 1;
export const DELAY = { min: 1, max: 60, default: 7 };
/** When the workshop prints again: if the item is faulty, or whenever the other shop asks. */
export const REPRINT_POLICIES = ["defects", "request"];
/** Which returns the workshop takes back. */
export const RETURNS = ["accepted", "defects"];
export const RETURN_COST_BY = ["supplier", "client"];
/** Who answers for the artwork the other shop sends: the other shop alone, or both. */
export const ARTWORK_RESPONSIBILITY = ["client", "shared"];

/** How the other shop can settle with the workshop. Only the invoice exists for now; the list grows later and unknown values are dropped. */
export const SETTLEMENT_MODES = ["invoice", "paylink"];
/** What a first save starts from (the VAT status has no default: it is a statement about the seller). */
export const DEFAULT_TERMS = { reprintPolicy: "defects", delayDays: DELAY.default, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", settlementModes: ["invoice"] };

const pick = (list, value) => (list.includes(value) ? value : null);
const wholeDays = (x) => (typeof x === "number" ? x : typeof x === "string" && /^\d{1,3}$/.test(x.trim()) ? Number(x) : NaN);

/** The accepted settlement modes of a list (an array, or a text with commas): known ones only, once each, in the order of SETTLEMENT_MODES. */
export function normaliseModes(input) {
  const raw = Array.isArray(input) ? input : typeof input === "string" ? input.split(",") : [];
  const asked = new Set(raw.map((x) => String(x).trim()));
  return SETTLEMENT_MODES.filter((m) => asked.has(m));
}

/** The comparable part of a terms document: everything the other shops read, without the schema and the version. */
const body = (t) => ({
  reprintPolicy: t.reprintPolicy, delayDays: t.delayDays, returns: t.returns, returnCostBy: t.returnCostBy,
  artworkResponsibility: t.artworkResponsibility, vatStatus: t.vatStatus, settlementModes: [...t.settlementModes],
});
const sameBody = (a, b) => JSON.stringify(body(a)) === JSON.stringify(body(b));

/**
 * The stored terms read with the same bounds as when written. Anything damaged or incomplete counts as "no terms" (null), so a broken document is never shown as valid.
 */
export function termsOf(doc) {
  if (!doc || typeof doc !== "object" || doc.schema !== TERMS_SCHEMA) return null;
  const delayDays = wholeDays(doc.delayDays), version = doc.version;
  const t = {
    schema: TERMS_SCHEMA, version, reprintPolicy: pick(REPRINT_POLICIES, doc.reprintPolicy), delayDays, returns: pick(RETURNS, doc.returns), returnCostBy: pick(RETURN_COST_BY, doc.returnCostBy),
    artworkResponsibility: pick(ARTWORK_RESPONSIBILITY, doc.artworkResponsibility), vatStatus: pick(VAT_STATUSES, doc.vatStatus), settlementModes: normaliseModes(doc.settlementModes),
  };
  const ok = Number.isSafeInteger(version) && version >= 1 && Number.isInteger(delayDays) && delayDays >= DELAY.min && delayDays <= DELAY.max && t.settlementModes.length > 0
    && [t.reprintPolicy, t.returns, t.returnCostBy, t.artworkResponsibility, t.vatStatus].every((x) => x !== null);
  return ok ? t : null;
}

/**
 * What the seller typed for the terms. A field that is absent keeps its stored value (then its default); a value that is given and wrong is an error with a code, never silently corrected.
 * Returns { value, changed } or { errors: { field: code } }. The version goes up by one ONLY when a value really changed (saving the same answers again changes nothing, not even the version);
 * the first save is version 1. `existing` is the stored document (or null).
 */
export function normaliseTerms(values, existing) {
  const before = termsOf(existing);
  const given = (name) => values?.[name] !== undefined && values[name] !== null;
  const errors = {}, next = {};
  const choose = (name, list) => {
    if (given(name)) { const x = pick(list, String(values[name])); if (x === null) errors[name] = name; else next[name] = x; }
    else next[name] = before?.[name] ?? DEFAULT_TERMS[name] ?? null;
  };
  choose("reprintPolicy", REPRINT_POLICIES);
  choose("returns", RETURNS);
  choose("returnCostBy", RETURN_COST_BY);
  choose("artworkResponsibility", ARTWORK_RESPONSIBILITY);
  choose("vatStatus", VAT_STATUSES);
  if (next.vatStatus === null && !errors.vatStatus) errors.vatStatus = "vatStatus";   // no default for a statement about the seller
  if (given("delayDays")) {
    const d = String(values.delayDays).trim() === "" ? DELAY.default : wholeDays(values.delayDays);   // an empty field means the default shown beside it
    if (Number.isInteger(d) && d >= DELAY.min && d <= DELAY.max) next.delayDays = d; else errors.delayDays = "delayDays";
  } else next.delayDays = before?.delayDays ?? DEFAULT_TERMS.delayDays;   // a field that was not sent keeps what is stored
  if (given("settlementModes")) {
    const modes = normaliseModes(values.settlementModes);
    if (modes.length) next.settlementModes = modes; else errors.settlementModes = "settlementModes";
  } else next.settlementModes = before?.settlementModes ?? [...DEFAULT_TERMS.settlementModes];
  if (Object.keys(errors).length) return { errors };
  if (before && sameBody(before, next)) return { value: before, changed: false };
  return { value: { schema: TERMS_SCHEMA, version: (before?.version ?? 0) + 1, ...body(next) }, changed: true };
}

/** The VAT answer the terms start from, taken from what the seller already said about the shop (nothing when nothing was said). */
export const vatFromIdentity = (identity) => (identity?.vatStatus === "subject" ? "charged" : identity?.vatStatus === "franchise" ? "notCharged" : "");

// ── A product: template image, print zone, product sheet ───────────────────────────────────────────
/** The template is one of the site's own uploads, in a format a print preview can draw (no GIF). */
export const TEMPLATE_URL = /^\/uploads\/[0-9a-f-]{36}\.(?:png|jpg|webp)$/;
export const ZONE_DEFAULT = { x: 10, y: 10, w: 80, h: 80 };
export const GPSR_LIMITS = { material: 200, care: 300, manufacturer: 120 };

const round2 = (n) => Math.round(n * 100) / 100;
/**
 * The print zone: a rectangle in percent of the template (left, top, width, height). Accepts the stored object or the text "10, 20, 60, 50" (commas, semicolons or spaces, a % sign allowed).
 * x and y from 0 to 100, width and height above 0, and the rectangle stays inside the image (x + w and y + h at most 100). Returns { value } or { error: "format" | "range" }.
 */
export function normaliseZone(input) {
  let nums;
  if (input && typeof input === "object" && !Array.isArray(input)) nums = [input.x, input.y, input.w, input.h];
  else if (typeof input === "string") {
    const parts = input.replace(/%/g, " ").split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}(?:\.\d{1,2})?$/.test(p))) return { error: "format" };
    nums = parts.map(Number);
  } else return { error: "format" };
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) return { error: "format" };
  const [x, y, w, h] = nums.map(round2);
  if (x < 0 || y < 0 || x > 100 || y > 100 || w <= 0 || h <= 0 || w > 100 || h > 100 || round2(x + w) > 100 || round2(y + h) > 100) return { error: "range" };
  return { value: { x, y, w, h } };
}
/** The zone as the field shows it: "10, 10, 80, 80". */
export const zoneText = (z) => (z ? `${z.x}, ${z.y}, ${z.w}, ${z.h}` : "");

/** The gallery of the template posts a JSON list: nothing, or exactly one upload of the site in PNG, JPEG or WebP. Returns { src } ("" for none) or { error: true }. */
export function parseTemplate(text) {
  let list;
  try { list = JSON.parse(String(text ?? "[]")); } catch { return { error: true }; }
  if (!Array.isArray(list) || list.length > 1) return { error: true };
  if (!list.length) return { src: "" };
  const src = typeof list[0] === "string" ? list[0] : list[0]?.src;
  return typeof src === "string" && TEMPLATE_URL.test(src) ? { src } : { error: true };
}

/** What a product stores under `supplier`, read with the same bounds as when written (an old or damaged product simply has none: null). */
export function supplierOf(p) {
  const s = p?.supplier;
  if (!s || typeof s !== "object") return null;
  const zone = s.zone ? normaliseZone(s.zone).value ?? null : null;
  const g = s.gpsr && typeof s.gpsr === "object" ? s.gpsr : {};
  return {
    offered: s.offered === true, templateUrl: typeof s.templateUrl === "string" && TEMPLATE_URL.test(s.templateUrl) ? s.templateUrl : "", zone,
    gpsr: { material: clean(g.material, GPSR_LIMITS.material), care: clean(g.care, GPSR_LIMITS.care), manufacturer: clean(g.manufacturer, GPSR_LIMITS.manufacturer) },
  };
}

/**
 * What the seller typed for one product. A product can be offered only with a template and a zone. The sheet fields are free text, all optional.
 * Returns { value } or { errors: { field: code } }.
 */
export function normaliseSupplierProduct(values, existing) {
  const before = supplierOf({ supplier: existing });
  const errors = {};
  const offered = values?.offered === "on" || values?.offered === true;
  let templateUrl = before?.templateUrl ?? "";
  if (values?.template !== undefined) { const t = parseTemplate(values.template); if (t.error) errors.template = "template"; else templateUrl = t.src; }
  let zone = before?.zone ?? null;
  if (values?.zone !== undefined) {
    if (typeof values.zone === "string" && values.zone.trim() === "") zone = null;
    else { const z = normaliseZone(values.zone); if (z.error) errors.zone = `zone_${z.error}`; else zone = z.value; }
  }
  if (offered && !templateUrl && !errors.template) errors.template = "templateNeeded";
  if (offered && !zone && !errors.zone) errors.zone = "zoneNeeded";
  if (Object.keys(errors).length) return { errors };
  const sheet = (name) => (values?.[name] !== undefined ? clean(values[name], GPSR_LIMITS[name]) : before?.gpsr[name] ?? "");
  return { value: { offered, templateUrl, zone, gpsr: { material: sheet("material"), care: sheet("care"), manufacturer: sheet("manufacturer") } } };
}

const row = (ctx, key) => ctx.api.store.getByKey("config", key);
async function put(ctx, key, data) {
  const r = await row(ctx, key);
  return r ? ctx.api.store.update(r.id, data) : Boolean(await ctx.api.store.add("config", data, { key }));
}
/** Does the shop make products for other shops? Read at every request, like the pause. */
export const isEnabled = async (ctx) => (await row(ctx, "supplier"))?.data?.enabled === true;
export const setEnabled = (ctx, enabled) => put(ctx, "supplier", { enabled: enabled === true });
/** The terms as stored, or null while none were saved. */
export const readTerms = async (ctx) => termsOf((await row(ctx, "supplierTerms"))?.data);
export const saveTerms = (ctx, terms) => put(ctx, "supplierTerms", terms);
// @end

// @verbatim pairing.mjs
const cfg = (ctx, key) => ctx.api.store.getByKey("config", key);

export function safeTerms(d) {
  if (!isObj(d)) return null;
  const word = (x) => typeof x === "string" && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
  const out = {};
  for (const [k, x] of Object.entries(d).slice(0, 30)) {
    if (k === "schema" || k === "version" || !/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(k)) continue;
    if (Number.isSafeInteger(x) || word(x)) out[k] = x;
    else if (Array.isArray(x) && x.length <= 10 && x.every(word)) out[k] = [...x];
  }
  return out;
}
// @end

// @verbatim pairing.workshop.mjs
export async function workshopTerms(ctx) {
  if ((await cfg(ctx, "supplier"))?.data?.enabled !== true) return null;
  const d = (await cfg(ctx, "supplierTerms"))?.data;
  if (!isObj(d) || d.schema !== 1 || !Number.isSafeInteger(d.version) || d.version < 1) return null;
  const terms = safeTerms(d);
  const modes = Array.isArray(terms?.settlementModes) ? terms.settlementModes : [];
  return terms && modes.length ? { version: d.version, terms, modes } : null;
}
// @end

// The two names the copies above read (`L.clean`, `L.idOk`, `Ship.isCountry`, `Ship.ZONES`): this file's own, never another file of the shop.
const L = Object.freeze({ clean, idOk });
const Ship = Object.freeze({ ZONES, isCountry });
