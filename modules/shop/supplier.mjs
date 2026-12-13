// Shop (beta): the WORKSHOP mode, first part. The shop can say it makes products for other shops: a switch, the terms the other shops will read (`supplierTerms`),
// and, per product, what is offered (template image, print zone, a minimal product sheet).
// Nothing here goes to the network: no route, no tool for an assistant, no public page reads any of it (a later release adds the exchange).
// The first half of the file is pure (normalise and validate, no storage); the second half reads and writes the shop's own store.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { clean } = await import(`./lib.mjs${v}`);

// ── The terms ──────────────────────────────────────────────────────────────────────────────
export const TERMS_SCHEMA = 1;
export const DELAY = { min: 1, max: 60, default: 7 };
/** When the workshop prints again: if the item is faulty, or whenever the other shop asks. */
export const REPRINT_POLICIES = ["defects", "request"];
/** Which returns the workshop takes back. */
export const RETURNS = ["accepted", "defects"];
export const RETURN_COST_BY = ["supplier", "client"];
/** Who answers for the artwork the other shop sends: the other shop alone, or both. */
export const ARTWORK_RESPONSIBILITY = ["client", "shared"];
/** What the workshop states about the VAT on its invoices (a fact it declares, not a tax status): the terms only carry the answer, no tax text. */
export const VAT_STATUSES = ["charged", "notCharged"];
/** Values written by an earlier head of this feature or removed from the choices: read as the answer they meant, or as the default. */
const LEGACY = { vatStatus: { registered: "charged", exempt: "notCharged" }, reprintPolicy: { never: "defects" }, returns: { refused: "defects" } };
const upgraded = (name, value) => LEGACY[name]?.[value] ?? value;
/** How the other shop can settle with the workshop. Only the invoice exists for now; the list grows later and unknown values are dropped. */
export const SETTLEMENT_MODES = ["invoice"];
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
    schema: TERMS_SCHEMA, version, reprintPolicy: pick(REPRINT_POLICIES, upgraded("reprintPolicy", doc.reprintPolicy)), delayDays, returns: pick(RETURNS, upgraded("returns", doc.returns)), returnCostBy: pick(RETURN_COST_BY, doc.returnCostBy),
    artworkResponsibility: pick(ARTWORK_RESPONSIBILITY, doc.artworkResponsibility), vatStatus: pick(VAT_STATUSES, upgraded("vatStatus", doc.vatStatus)), settlementModes: normaliseModes(doc.settlementModes),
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
    if (given(name)) { const x = pick(list, name === "vatStatus" ? upgraded(name, String(values[name])) : String(values[name])); if (x === null) errors[name] = name; else next[name] = x; }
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

// ── Storage: two documents of the collection "config" ───────────────────────────────────────────────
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
