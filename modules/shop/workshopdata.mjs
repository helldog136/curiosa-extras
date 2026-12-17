// Shop (beta): the CLOSED EXPORT of the workshop's data that the shop keeps in its own store (T-088 lot T3). It is what lot T4b will read to MOVE these data to
// the module shop-custom-items (read, write and check by count and digest, acknowledge, then delete here: never a lasting copy). This file only READS: it never
// writes, moves, deletes or logs anything, and it has no acknowledgement (that comes with T4b).
//
// What the workshop keeps in the shop's store, and so what can be exported (`kind`, a closed list):
//  - orders      the collection `netOrders`, the rows of role "workshop" (the orders this shop RECEIVED as a workshop; key `w|<pairing>|<id>`). The rows of role
//                "client" (the orders this shop sent as a seller) are the shop's and never leave.
//  - designs     the collection `designs`, the rows of role "workshop" (the designs this shop received; key `w|<pairing>|<id>`). Role "shop" rows stay.
//  - quotes      the collection `netQuotes` (the frozen quotes this shop issued as a workshop: their digest, never the quote's signature; key = the quote id).
//  - settleRefs  the collection `netSettleRefs` (the workshop's settlement references → its order; key = the reference).
//  - offers      the field `supplier` of each product of the collection `products` that has one (the workshop offer of that product, whatever its state).
//                The product itself (title, options, prices, photos) is the shop's and is NOT exported.
//  - config      the documents `supplier` (the workshop switch) and `supplierTerms` (the published terms) of the collection `config`.
// NOT exported, on purpose: the pairings and their invites (the network identity stays in the shop), the daily quote count on a pairing row (a per-day limit of
// that pairing, kept with it), the key and every secret, the outbox, the message ids and nonces, the read tokens of this shop's own visuals, the quotes this
// shop USED as a seller, the messages (desk), and the whole buyer side.
//
// Each kind exports a CLOSED list of fields (FIELDS below, nested where a field is an object): a field that is not listed never leaves, even when a row holds it.
// The customer's personal data (PERSONAL_FIELDS: name, address, country, the customer's text, the tracking number) are exported apart, under `personal`, so
// that T4b can keep them in collections of their own. They leave through this answer only: nothing here writes a journal line, a console line, or an error
// that carries a value.
//
// exportWorkshopData(ctx, { kind, cursor, limit }) →
//   { ok: true, kind, items, next, count, digest }
//     items   the rows of that kind, oldest first (store order: creation time, then id), each { rowId, ...its listed fields, personal? };
//     next    the cursor of the next page, or null when there is none (a page may hold fewer than `limit` items, even none, while `next` is not null);
//     count   items.length;
//     digest  SHA-256 (hex) of the canonical JSON of `items` (net.mjs canonicalJson: keys sorted, safe integers only), for T4b to check what it wrote.
//   | REFUSED.kind (unknown kind) | REFUSED.cursor (a cursor this shop did not give for this kind) | REFUSED.limit (not a whole number from 1 to 100) | REFUSED.failed.
// `limit` defaults to 50. A cursor is opaque; it carries a check of its content, so a damaged cursor, or one of another kind or another shop, is refused. The
// check is not a secret: it stops a mistake, not a person (only shop-custom-items may call the method, and a cursor only reaches rows of its own kind).
// A value a row should not hold (a number with decimals, a function, `undefined`) is left out of its item: the canonical JSON takes whole numbers only. The one
// listed field that holds decimals by design, the print zone of an offer (percent, two decimals), is exported in hundredths of a percent (`zoneBp`).
import { createHash } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Net = await import(`./net.mjs${v}`);

/** The kinds that can be exported. */
export const EXPORT_KINDS = Object.freeze(["orders", "designs", "quotes", "settleRefs", "offers", "config"]);
export const LIMIT_DEFAULT = 50, LIMIT_MAX = 100;
/** The rows read from the store in one call, at most (rows of the other side are read and skipped): the page then ends early, with a `next`. */
export const SCAN_MAX = 1000;
/** The fixed refusals. */
export const REFUSED = Object.freeze({
  kind: Object.freeze({ ok: false, reason: "kind" }),
  cursor: Object.freeze({ ok: false, reason: "cursor" }),
  limit: Object.freeze({ ok: false, reason: "limit" }),
  failed: Object.freeze({ ok: false, reason: "failed" }),
});

// ── The closed lists of fields ────────────────────────────────────────────────────────────────────────────────
// A spec maps a field name to: true (a plain value: text, yes/no, null or a whole number), "texts" (a list of plain values), or another spec (an object, read
// with that spec; null stays null). Anything else a row holds is left out.
const deepFreeze = (o) => { for (const x of Object.values(o)) if (x && typeof x === "object") deepFreeze(x); return Object.freeze(o); };
const leaves = (...names) => Object.fromEntries(names.map((n) => [n, true]));
const RECT = leaves("x", "y", "w", "h");
/** The fields of a quote (netprice.mjs quoteBody): the same fixed list. */
const QUOTE = { ...leaves("quoteId", "client", "workshop", "productId", "variantId", "unitCents", "currency", "shipFrom", "vatStatus", "termsVersion", "issuedAt", "validUntil"), shipCents: leaves("home", "europe", "world") };

/** The fields each kind exports, outside `personal`. */
export const FIELDS = deepFreeze({
  orders: {
    ...leaves("id", "role", "pairing", "productId", "variantId", "title", "qty", "unitCents", "currency", "quoteId", "zone", "rights", "designId", "designKey", "artworkHash",
      "contentHash", "artToken", "artExpiresAt", "inSeq", "outSeq", "state", "createdAt", "endedAt", "deliveredAt", "reason", "ideas", "hold", "holdAt", "holdUntil", "erasedAt",
      "eraseRequested", "customErased", "settleMismatch"),
    quote: QUOTE, placement: RECT, artwork: leaves("url", "type", "size", "checkedAt"),
    stamps: leaves("requested", "accepted", "refused", "shipped", "delivered", "cancelled", "failed", "paid"),
    settlement: { ...leaves("mode", "provider", "ref", "state", "zone", "at"), action: leaves("href"), events: leaves("refused", "shipped", "delivered") },
  },
  designs: {
    ...leaves("id", "role", "pairingId", "workshopProductId", "optionId", "title", "zone", "note", "state", "version", "key", "inSeq", "outSeq", "answerNote", "validatedKey",
      "answeredAt", "createdAt", "updatedAt"),
    placement: RECT, artwork: leaves("path", "url", "type", "size", "hash", "contentHash", "dims", "checkedAt"), custom: leaves("label", "max"), refusal: leaves("reason", "ideas"),
  },
  quotes: leaves("quoteId", "pairing", "digest", "validUntil", "expiresAt", "usedAt"),
  settleRefs: leaves("ref", "pairing", "netOrderId"),
  offers: { ...leaves("productId", "offered", "templateUrl"), zoneBp: RECT, gpsr: leaves("material", "care", "manufacturer") },
  config: {
    supplier: leaves("name", "enabled"),
    supplierTerms: { ...leaves("name", "schema", "version", "reprintPolicy", "delayDays", "returns", "returnCostBy", "artworkResponsibility", "vatStatus"), settlementModes: "texts" },
  },
});
/** The customer's personal data of each kind, exported under `personal` only (T4b keeps them in collections of their own). */
export const PERSONAL = deepFreeze({
  orders: { delivery: leaves("name", "address", "country"), custom: leaves("label", "text"), tracking: true },
  designs: {}, quotes: {}, settleRefs: {}, offers: {}, config: {},
});
/** The same, as paths: what the README and the tests name. */
export const PERSONAL_FIELDS = deepFreeze(Object.fromEntries(Object.entries(PERSONAL).map(([k, spec]) => [k, pathsOf(spec)])));
function pathsOf(spec, at = "") { return Object.entries(spec).flatMap(([n, s]) => (s && typeof s === "object" ? pathsOf(s, `${at}${n}.`) : [`${at}${n}`])); }

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const plain = (x) => x === null || typeof x === "string" || typeof x === "boolean" || Number.isSafeInteger(x);
/** A row read with a spec: the listed fields only; a field that is absent, or holds what the spec does not allow, is left out. */
export function pick(spec, src) {
  const out = {};
  if (!isObj(src)) return out;
  for (const [name, s] of Object.entries(spec)) {
    if (!Object.hasOwn(src, name)) continue;
    const x = src[name];
    if (s === true) { if (plain(x)) out[name] = x; }
    else if (s === "texts") { if (Array.isArray(x) && x.every(plain)) out[name] = [...x]; }
    else if (x === null) out[name] = null;
    else if (isObj(x)) out[name] = pick(s, x);
  }
  return out;
}
/** A print zone in percent with two decimals → hundredths of a percent (whole numbers), or null. */
function zoneBp(z) {
  if (!isObj(z)) return null;
  const n = [z.x, z.y, z.w, z.h].map((x) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x * 100) : NaN));
  return n.every(Number.isSafeInteger) ? { x: n[0], y: n[1], w: n[2], h: n[3] } : null;
}
/** One item: the row id, the listed fields, and `personal` for a kind that has personal data. */
function itemOf(kind, spec, row, fields) {
  const item = { rowId: row.id, ...pick(spec, fields) };
  if (Object.keys(PERSONAL[kind]).length) item.personal = pick(PERSONAL[kind], fields);
  return item;
}

// ── What each kind reads ──────────────────────────────────────────────────────────────────────────────────────
const CONFIG_NAMES = Object.freeze(["supplier", "supplierTerms"]);
/** For each kind: its collection, and for one stored row the fields to read (null: the row is not of this kind). */
const SOURCES = Object.freeze({
  orders: { collection: "netOrders", read: (r) => (isObj(r.data) && r.data.role === "workshop" && typeof r.data.id === "string" && r.key === `w|${r.data.pairing}|${r.data.id}` ? r.data : null) },
  designs: { collection: "designs", read: (r) => (isObj(r.data) && r.data.role === "workshop" && typeof r.data.id === "string" && r.key === `w|${r.data.pairingId}|${r.data.id}` ? r.data : null) },
  quotes: { collection: "netQuotes", read: (r) => (isObj(r.data) && typeof r.key === "string" && r.key ? { ...r.data, quoteId: r.key } : null) },
  settleRefs: { collection: "netSettleRefs", read: (r) => (isObj(r.data) && typeof r.key === "string" && r.key ? { ...r.data, ref: r.key } : null) },
  offers: { collection: "products", read: (r) => (isObj(r.data) && isObj(r.data.supplier) ? { ...r.data.supplier, productId: r.id, zoneBp: zoneBp(r.data.supplier.zone) } : null) },
  config: {
    collection: "config",
    // the document the shop reads is the oldest of its key (supplier.mjs reads it with getByKey): only that one
    read: async (r, ctx) => (CONFIG_NAMES.includes(r.key) && isObj(r.data) && (await ctx.api.store.getByKey("config", r.key))?.id === r.id ? { ...r.data, name: r.key } : null),
    spec: (fields) => FIELDS.config[fields.name],
  },
});

// ── The cursor ────────────────────────────────────────────────────────────────────────────────────────────────
const checkOf = (ctx, kind, s) => createHash("sha256").update(`shop:wsexport:v1|${ctx.instance?.key ?? ""}|${kind}|${s}`).digest("hex").slice(0, 32);
const encodeCursor = (ctx, kind, s) => Buffer.from(JSON.stringify({ v: 1, k: kind, s, h: checkOf(ctx, kind, s) }), "utf8").toString("base64url");
/** The store's cursor inside a cursor this shop gave for this kind, or null. */
function decodeCursor(ctx, kind, cursor) {
  if (typeof cursor !== "string" || cursor.length < 1 || cursor.length > 1200 || !/^[A-Za-z0-9_-]+$/.test(cursor)) return null;
  let c;
  try { c = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")); } catch { return null; }
  if (!isObj(c) || Object.keys(c).length !== 4 || c.v !== 1 || c.k !== kind || typeof c.s !== "string" || !c.s || c.s.length > 800 || typeof c.h !== "string") return null;
  const want = checkOf(ctx, kind, c.s);
  return c.h.length === want.length && c.h === want ? c.s : null;
}

/** See the head of this file. */
export async function exportWorkshopData(ctx, args) {
  const { kind, cursor, limit } = isObj(args) ? args : {};
  if (typeof kind !== "string" || !EXPORT_KINDS.includes(kind)) return REFUSED.kind;
  const max = limit === undefined || limit === null ? LIMIT_DEFAULT : limit;
  if (!Number.isSafeInteger(max) || max < 1 || max > LIMIT_MAX) return REFUSED.limit;
  let s = null;
  if (cursor !== undefined && cursor !== null) { s = decodeCursor(ctx, kind, cursor); if (!s) return REFUSED.cursor; }
  const src = SOURCES[kind];
  try {
    const items = [];
    let scanned = 0;
    // each page of the store asked is read to its end, so the store's own `next` is where the next call starts (never in the middle of a page)
    do {
      const p = await ctx.api.store.page(src.collection, { order: "asc", limit: Math.min(max - items.length, SCAN_MAX - scanned), ...(s ? { cursor: s } : {}) });
      for (const r of p.items) {
        const fields = await src.read(r, ctx);
        if (fields) items.push(itemOf(kind, src.spec ? src.spec(fields) : FIELDS[kind], r, fields));
      }
      scanned += p.items.length;
      s = p.next || null;
    } while (s && items.length < max && scanned < SCAN_MAX);
    return { ok: true, kind, items, next: s ? encodeCursor(ctx, kind, s) : null, count: items.length, digest: Net.digestOf(items) };
  } catch {
    return REFUSED.failed;   // nothing of a row in the answer: a fixed refusal
  }
}
