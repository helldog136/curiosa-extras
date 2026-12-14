// Shop (beta): the DESIGN of a product made by a workshop (T-084 D1), negotiated between the shop that sells and its workshop BEFORE the product is put on sale.
// Read with netproduct.mjs (the product is a draft, attributed to the workshop), netorder.mjs (the outbox, the visual's token, the visual's check, the orders), and
// desk.mjs (each design has ONE ticket of type « design » on both shops, id "g" + the design id, where the two shops write to each other in plain text).
//
// THE DESIGN (collection `designs`, one per product of the shop that sells): { id, role, pairingId, productId (shop side), workshopProductId, optionId, zone
// (the workshop's print zone at submission, "x,y,w,h" in hundredths of a percent), placement { x, y, w, h } (hundredths of a percent INSIDE the zone; the whole
// zone by default), artwork { path, hash, type, dims } (path relative under the shop's own address, `/uploads/<file>`), note (300 characters, plain text), state,
// version (+1 at every submission), key, outSeq / inSeq (each shop's own signed counter for this design), refusal { reason, ideas }, validatedKey, times }.
// key = SHA-256 over the visual's hash, the option, the zone and the placement, and (T-081) the customer text of the product when the shop turned it on: its
// field name and its longest length (custom.mjs). The same text on both shops (`keyOf`); a design without the option keeps the key it had before.
// States on the shop that sells: draft → pending (waiting for the workshop) → change_requested | refused | validated. A change of the visual, the option, the zone,
// the placement or the customer text (`changeLook`) makes the design a draft again; when it was validated the product goes OFF SALE at once (never a silent keep).
// On the workshop: pending → change_requested | refused | validated, or withdrawn (the shop took it back).
//
// THE PROTOCOL (route `net/design`, the signed envelope of net.mjs, every check of pairing.mjs onSigned, the outbox of netorder.mjs: held during a suspension,
// sent again only on a click, dropped after its delay):
//  - `design.submit` (shop → workshop): { designId, workshopProductId, optionId, zone, placement, artwork { path, token, hash, expiresAt, type, dims }, note, version,
//    seq, custom? { label, max } (only when the shop turned the customer text on for this product) }. The workshop reads the visual ONCE from the shop's PINNED address (netorder.mjs fetchArtwork: a relative `/uploads/` path only, the token ≤ 7 days, the
//    type by its content, the size bounded) and keeps its checked address, shown to the person as a link that opens in a new tab.
//  - `design.answer` (workshop → shop): { designId, version, seq, result: validated | change_requested | refused, reason (rights | feasibility | capacity | other) and
//    ideas (both required for refused and change_requested), note }. An answer to an older version is refused (never abuse).
//  - `design.withdraw` (shop → workshop): { designId, version, seq }.
// Every body is STRICT: an unknown field, a missing one, or a value out of bounds refuses the whole message with the fixed answer « refused » and counts against
// the pairing (pairing.mjs ABUSE_MAX). Nothing the other shop sent is written back. `seq` only grows; an older one that asks what is already true answers OK.
// Limits per pairing: OPEN_MAX designs waiting for the workshop (T15) and SUBMITS_PER_HOUR submissions, both when sending and when receiving.
// The visual's token is withdrawn on the answer, on a withdrawal and on a change. A design holds no customer detail: its note and ideas refuse an e-mail, a phone
// or a bank account (a heuristic on the text only: the picture itself is never read).
// THE GATE: « Put on sale » needs the product's design VALIDATED with validatedKey equal to the key of the product as it is now, and the pairing paired, not
// suspended, its terms accepted (`saleGate`). Then a customer just orders: the order carries the design's id and key, and the workshop takes it only when its own
// copy is validated with the same key (`designForOrder`).
import { createHash } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const Cat = await import(`./netcatalog.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const Custom = await import(`./custom.mjs${v}`);
const M = await import(`./mail.mjs${v}`);
const NO = await import(`./netorder.mjs${v}`);
const deskOf = () => import(`./desk.mjs${v}`);   // the ticket of each design (read when needed: desk.mjs reaches the shop through desknet.mjs only)

export const STATES = ["draft", "pending", "change_requested", "refused", "validated"];
export const WORKSHOP_STATES = ["pending", "change_requested", "refused", "validated", "withdrawn"];
export const RESULTS = ["validated", "change_requested", "refused"];
export const REASONS = ["rights", "feasibility", "capacity", "other"];
export const NOTE_MAX = 300, IDEAS_MAX = 500, DIMS_MAX = 80;
/** Designs waiting for the workshop, per pairing (T15), counted on both shops. */
export const OPEN_MAX = 10;
/** Submissions per pairing and per hour, counted when sending and when receiving. */
export const SUBMITS_PER_HOUR = 20;
/** The whole print zone: the placement when the shop chose none. */
export const FULL = Object.freeze({ x: 0, y: 0, w: 10_000, h: 10_000 });
/** The smallest side of a placement, in hundredths of a percent of the zone (5 %): below that a print is not readable. Checked on both shops. */
export const MIN_SIDE_BP = 500;
/** T-080: where the shop puts its visual inside the workshop's print zone: a POSITION and a SIZE, one control each, mapped to the stored rectangle. */
export const POSITIONS = ["center", "top", "bottom", "left", "right"];
export const SIZES = ["small", "medium", "large", "whole"];
/** The side of each size in hundredths of a percent of the zone (the visual keeps the zone's proportions; « whole » is the zone itself). */
export const SIZE_BP = Object.freeze({ small: 3_000, medium: 5_000, large: 7_500, whole: 10_000 });
export const ROUTE = "design";
export const OPS = ["design.submit", "design.answer", "design.withdraw"];
const NOID = /^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/;
const HEX = /^[0-9a-f]{64}$/;
const ZONE = /^\d{1,5},\d{1,5},\d{1,5},\d{1,5}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const ART_PATH = /^\/uploads\/[0-9a-f-]{36}\.(png|jpg|webp)$/;
/** Designs a person may still change and send (again). */
const SENDABLE = ["draft", "change_requested", "refused"];

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const no = (code = "refused", abuse = false) => ({ ok: false, code, ...(abuse ? { abuse: true } : {}) });
/** The journal: the line of the design's ticket (`g<id>`, type « design ») with the design's state. Ids and states only. */
const log = (ctx, design, state) => ctx.api.log?.write?.({ action: "shop.desk.state", data: { ticket: `g${design}`, state, type: "design" } });
const onlyKeys = (b, allowed) => Object.keys(b).every((k) => allowed.includes(k));
/** Text meant for the other shop that looks like a person's contact or bank details: refused under its field. A heuristic on the text only. */
export function personalText(text) {
  const t = String(text ?? "");
  return /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t) || /(?:\+|\b0)\d[\d .-]{7,}\d/.test(t) || /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}/.test(t);
}
/** A plain text of the other shop, bounded: null when it is not a string or far too long (refused), else the cleaned text. */
const peerText = (x, max) => (typeof x !== "string" || x.length > max + 50 ? null : L.clean(x, max, true));

// ── Placement and key ─────────────────────────────────────────────────────────────────────────────────────────
/** The placement inside the zone, in hundredths of a percent: whole numbers, a size above zero, never past the zone. Absent = the whole zone. Null when it does not hold. */
export function placementOf(x) {
  if (x === undefined || x === null) return { ...FULL };
  if (!isObj(x) || !onlyKeys(x, ["x", "y", "w", "h"])) return null;
  const n = [x.x, x.y, x.w, x.h];
  if (!n.every((k) => Number.isSafeInteger(k) && k >= 0 && k <= 10_000) || x.w < MIN_SIDE_BP || x.h < MIN_SIDE_BP || x.x + x.w > 10_000 || x.y + x.h > 10_000) return null;
  return { x: x.x, y: x.y, w: x.w, h: x.h };
}
/** The rectangle of a position and a size (« whole » fills the zone, whatever the position), or null for an unknown choice. Pure. */
export function presetPlacement(position, size) {
  if (!POSITIONS.includes(position) || !SIZES.includes(size)) return null;
  const side = SIZE_BP[size], free = 10_000 - side, mid = Math.round(free / 2);
  return { x: position === "left" ? 0 : position === "right" ? free : mid, y: position === "top" ? 0 : position === "bottom" ? free : mid, w: side, h: side };
}
/** The position and size a rectangle comes from, or null when it was typed exactly (« More options »). The whole zone reads « center, whole ». Pure. */
export function presetOf(placement) {
  const p = placementOf(placement);
  if (!p) return null;
  for (const size of SIZES) for (const position of POSITIONS) { const r = presetPlacement(position, size); if (r.x === p.x && r.y === p.y && r.w === p.w && r.h === p.h) return { position, size }; }
  return null;
}
/** A rectangle as the person types it under « More options »: left, top, width, height in percent of the zone (two decimals at most, « . » or « , »). */
export function exactText(placement, locale = "en") {
  const p = placementOf(placement) ?? { ...FULL };
  const f = new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: false });
  return [p.x, p.y, p.w, p.h].map((bp) => f.format(bp / 100)).join("; ");
}
/** Four numbers typed by the person → the rectangle (bounds of placementOf: inside the zone, MIN_SIDE_BP at least), or null. Pure. */
export function parseExact(text) {
  const t = String(text ?? "").trim();
  if (!t || t.length > 80 || !/^[\d\s.,;]+$/.test(t)) return null;
  const nums = t.match(/\d{1,3}(?:[.,]\d{1,2})?(?!\d)/g) ?? [];
  if (nums.length !== 4 || t.replace(/\d{1,3}(?:[.,]\d{1,2})?(?!\d)/g, "").replace(/[\s,;]/g, "") !== "") return null;
  const [x, y, w, h] = nums.map((s) => Math.round(Number(s.replace(",", ".")) * 100));
  return placementOf({ x, y, w, h });
}
/**
 * The window « Change the placement »: `position` and `size` (the short path), or the exact rectangle typed under « More options » (`exact`, used only when it differs
 * from what the window showed, `exactWas`). No size chosen (a rectangle typed earlier) keeps `current`. → { ok, placement } | { ok: false, errors: { field: code } }
 */
export function placementFromForm(values, current = FULL) {
  const exact = String(values?.exact ?? "").trim(), was = String(values?.exactWas ?? "").trim();
  if (exact !== was) { const p = parseExact(exact); return p ? { ok: true, placement: p } : { ok: false, errors: { exact: "exact" } }; }
  const size = String(values?.size ?? ""), position = String(values?.position ?? "");
  if (size === "") return { ok: true, placement: placementOf(current) ?? { ...FULL } };
  const p = presetPlacement(position, size);
  return p ? { ok: true, placement: p } : { ok: false, errors: { [SIZES.includes(size) ? "position" : "size"]: "choice" } };
}
/** The key of a design: the same text on both shops. `custom` ({ label, max } or null): the customer text the workshop validates; absent = the key of before. */
export const keyOf = ({ artworkHash, optionId, zone, placement, custom = null }) =>
  createHash("sha256").update(`curiosa:shop:net:design:v1|${artworkHash}|${optionId}|${zone}|${placement.x},${placement.y},${placement.w},${placement.h}${Custom.keyText(custom)}`).digest("hex");
/** The product of the shop that sells as it is NOW, with the design's placement: { path, artworkHash, optionId, zone, placement, custom, key }, or null. */
export function lookOf(product, placement = FULL) {
  const n = D.netOf(product);
  const zone = n?.zone ? NO.zoneKeyOf(n.zone) : "";
  const place = placementOf(placement);
  if (!n?.visual || !zone || !place) return null;
  const look = { path: n.visual, artworkHash: NO.artworkHashOf(n.visual), optionId: n.variantId, zone, placement: place, custom: Custom.keyPartOf(n.custom ?? null) };
  return { ...look, key: keyOf(look) };
}

// ── Storage ───────────────────────────────────────────────────────────────────────────────────────────────────
const shopKey = (id) => `s|${id}`;
const workshopKey = (pairing, id) => `w|${pairing}|${id}`;
async function rowOf(ctx, key) { const r = await ctx.api.store.getByKey("designs", key); return r?.data ? { ...r.data, _row: r.id } : null; }
export const getShopDesign = (ctx, id) => (NOID.test(String(id)) ? rowOf(ctx, shopKey(id)) : null);
export const getWorkshopDesign = (ctx, pairing, id) => (NOID.test(String(id)) ? rowOf(ctx, workshopKey(pairing, id)) : null);
/** The design of a product of the shop that sells, or null. */
export async function designOf(ctx, product) { const id = product?.net?.design?.id; return id ? getShopDesign(ctx, id) : null; }
/** A design by its row id (the address of a screen carries the row id, never the id the two shops share). */
export async function byRow(ctx, rowId) {
  if (!L.idOk(rowId)) return null;
  const r = await ctx.api.store.get(rowId);
  const x = r?.data;
  if (!x || !["shop", "workshop"].includes(x.role) || !NOID.test(String(x.id))) return null;
  const again = x.role === "shop" ? await getShopDesign(ctx, x.id) : await getWorkshopDesign(ctx, x.pairingId, x.id);
  return again?._row === r.id ? again : null;
}
export async function listDesigns(ctx) {
  const out = [];
  let cursor = null;
  do { const p = await ctx.api.store.page("designs", { order: "desc", limit: 200, cursor }); for (const r of p.items) out.push({ ...r.data, _row: r.id }); cursor = p.next; } while (cursor && out.length < 2000);
  return out;
}
const strip = ({ _row, ...x }) => x;
/** One change of one design at a time. `fn(x)` returns the new design, or null to leave it. */
async function change(ctx, x, fn) {
  return L.withLock(`${ctx.instance.key}|design|${x._row}`, async () => {
    const r = await ctx.api.store.get(x._row);
    if (!r?.data) return null;
    const next = await fn({ ...r.data, _row: r.id });
    if (!next) return { ...r.data, _row: r.id };
    await ctx.api.store.update(r.id, strip(next));
    return next;
  });
}
const nextSeq = (x, now) => Math.max((Number(x.outSeq) || 0) + 1, now);
/** One change of the product's own record (its `net` and its status). */
async function changeProduct(ctx, productId, fn) {
  return L.withLock(`${ctx.instance.key}|product|${productId}`, async () => {
    const p = await D.getProduct(ctx, productId);
    if (!p) return null;
    const { id, at, ...data } = p;
    const next = fn(data);
    if (next) await ctx.api.store.update(id, next);
    return next ?? data;
  });
}
/** The pairing a design can travel on: this shop sells, the pairing is paired (not suspended), the workshop's key pinned, no newer terms waiting. */
const ready = (p) => Boolean(p) && p.role === "client" && p.state === "paired" && Boolean(p.peerKey) && !Pair.termsToReview(p);

// ── The shop that sells ───────────────────────────────────────────────────────────────────────────────────────
/** The design of a product made by a workshop, made as a DRAFT the first time (idempotent). → the design, or null for another product. */
export async function ensureDesign(ctx, productId, now = Date.now()) {
  return L.withLock(`${ctx.instance.key}|designfor|${productId}`, async () => {
    const p = await D.getProduct(ctx, productId);
    const n = D.netOf(p);
    if (!n) return null;
    const known = await designOf(ctx, p);
    if (known) return known;
    const look = lookOf(p);
    const id = Net.newMessageId();
    const x = { id, role: "shop", pairingId: n.pairing, productId, workshopProductId: n.productId, optionId: n.variantId, zone: look?.zone ?? "", placement: { ...FULL },
      artwork: { path: n.visual ?? "", hash: look?.artworkHash ?? "", type: (n.visual ?? "").split(".").pop() || "", dims: "" }, note: "", state: "draft", version: 0, key: "",
      outSeq: 0, inSeq: 0, refusal: null, answerNote: "", validatedKey: "", tokenHash: "", notSent: false, createdAt: now, updatedAt: now };
    const row = await ctx.api.store.add("designs", x, { key: shopKey(id) });
    await changeProduct(ctx, productId, (data) => ({ ...data, net: { ...data.net, design: { id, key: "" } } }));
    return { ...x, _row: row };
  });
}

/**
 * « Send the design to the workshop » (right manage): from a draft, a change requested or a refusal. A new version, a fresh token for the visual, the signed
 * `design.submit` in the outbox, and the design's ticket on both shops. → { ok, design } | { ok: false, errors } | { ok: false, reason }
 */
export async function submit(ctx, productId, { note = "", dims = "" } = {}, now = Date.now()) {
  const errors = {};
  const text = L.clean(note, NOTE_MAX, true), size = L.clean(dims, DIMS_MAX);
  if (String(note ?? "").length > NOTE_MAX) errors.note = "long"; else if (personalText(text)) errors.note = "personal";
  if (String(dims ?? "").length > DIMS_MAX) errors.dims = "long"; else if (personalText(size)) errors.dims = "personal";
  if (Object.keys(errors).length) return { ok: false, errors };
  const p = await D.getProduct(ctx, productId);
  const n = D.netOf(p);
  if (!n) return { ok: false, reason: "notFound" };
  if (!ready(await Pair.getPairing(ctx, n.pairing))) return { ok: false, reason: "pairing" };
  const d = await ensureDesign(ctx, productId, now);
  if (!d || !SENDABLE.includes(d.state)) return { ok: false, reason: "state" };
  const look = lookOf(await D.getProduct(ctx, productId), d.placement);
  if (!look) return { ok: false, reason: "visual" };
  if ((await openCount(ctx, n.pairing)) >= OPEN_MAX) return { ok: false, reason: "tooManyOpen" };
  if (L.limited(`netdesign|${ctx.instance.key}|out|${n.pairing}`, SUBMITS_PER_HOUR, L.HOUR, now)) return { ok: false, reason: "limit" };
  const art = await NO.newArtToken(ctx, look.path, d.id, now);
  const tokenHash = NO.artTokenHash(art.token);
  const y = await change(ctx, d, (z) => (!SENDABLE.includes(z.state) ? null : {
    ...z, state: "pending", version: (Number(z.version) || 0) + 1, key: look.key, zone: look.zone, optionId: look.optionId, workshopProductId: n.productId, pairingId: n.pairing,
    artwork: { path: look.path, hash: look.artworkHash, type: look.path.split(".").pop(), dims: size }, note: text, outSeq: nextSeq(z, now), tokenHash, refusal: null, answerNote: "",
    validatedKey: "", notSent: false, submittedAt: now, updatedAt: now, custom: look.custom,
  }));
  if (y?.state !== "pending" || y.tokenHash !== tokenHash) { await NO.revokeToken(ctx, tokenHash); return { ok: false, reason: "state" }; }
  if (d.tokenHash) await NO.revokeToken(ctx, d.tokenHash);
  await changeProduct(ctx, productId, (data) => ({ ...data, net: { ...data.net, design: { id: y.id, key: "" } } }));
  await NO.queue(ctx, `dsubmit-${y.outSeq}`, { id: y.id, pairing: y.pairingId }, { route: ROUTE, op: "design.submit", design: "shop", body: {
    designId: y.id, workshopProductId: y.workshopProductId, optionId: y.optionId, zone: y.zone, placement: y.placement,
    artwork: { path: look.path, token: art.token, hash: look.artworkHash, expiresAt: art.expiresAt, type: y.artwork.type, dims: size }, note: text, version: y.version, seq: y.outSeq,
    ...(look.custom ? { custom: { label: look.custom.label, max: look.custom.max } } : {}),
  } }, now);
  await (await deskOf()).designTicket(ctx, { pairingId: y.pairingId, designId: y.id, title: p.title }, now);
  await log(ctx, y.id, "pending");
  NO.flushSoon(ctx);
  return { ok: true, design: y };
}

/** « Withdraw the design » (right manage): the design becomes a draft here, the workshop stops reading it; a validated design takes the product off sale. */
export async function withdraw(ctx, productId, now = Date.now()) {
  const p = await D.getProduct(ctx, productId);
  const d = p ? await designOf(ctx, p) : null;
  if (!d || d.state === "draft") return { ok: false, reason: "state" };
  return toDraft(ctx, p, d, {}, now, { tell: true });
}
/** The design goes back to a draft (its look possibly changed). `tell`: the workshop hears it by a signed `design.withdraw`. A validated design unpublishes the product. */
async function toDraft(ctx, p, d, patch, now, { tell }) {
  const wasSent = d.state !== "draft";
  const y = await change(ctx, d, (z) => ({ ...z, ...patch, state: "draft", validatedKey: "", tokenHash: "", outSeq: wasSent && tell ? nextSeq(z, now) : z.outSeq, updatedAt: now }));
  if (d.tokenHash) await NO.revokeToken(ctx, d.tokenHash);
  await changeProduct(ctx, p.id, (data) => ({ ...data, ...(d.state === "validated" || data.status === "published" ? { status: "draft" } : {}), net: { ...data.net, design: { id: d.id, key: "" } } }));
  if (wasSent && tell) {
    await NO.queue(ctx, `dwithdraw-${y.outSeq}`, { id: y.id, pairing: y.pairingId }, { route: ROUTE, op: "design.withdraw", design: "shop", body: { designId: y.id, version: y.version, seq: y.outSeq } }, now);
    NO.flushSoon(ctx);
  }
  if (wasSent) await log(ctx, y.id, "draft");
  return { ok: true, design: y };
}

/**
 * Change what the design is made of: the visual (`visual`, an image of this shop), the placement inside the zone, the workshop's option or print zone, or the
 * customer text (`custom`: { label, max, hint } to turn it on or change it, null to turn it off; custom.mjs). The hint alone never changes the key. When the key
 * changes, a design that was sent becomes a draft again (the workshop is told when it was waiting) and a VALIDATED design takes the product off sale at once.
 * → { ok, design, reset } | { ok: false, errors } | { ok: false, reason }
 */
export async function changeLook(ctx, productId, { visual, placement, optionId, zone, custom } = {}, now = Date.now()) {
  const errors = {};
  if (visual !== undefined && !(typeof visual === "string" && D.VISUAL_URL.test(visual))) errors.visual = "visual";
  const place = placement === undefined ? undefined : placementOf(placement);
  if (placement !== undefined && (placement === null || !place)) errors.placement = "placement";
  if (optionId !== undefined && !L.idOk(optionId)) errors.optionId = "option";
  if (zone !== undefined && !NO.zoneKeyOf(zone)) errors.zone = "zone";
  const opt = custom === undefined || custom === null ? custom : Custom.optionOf(custom);
  if (custom !== undefined && custom !== null && !opt) errors.custom = "custom";
  if (Object.keys(errors).length) return { ok: false, errors };
  const d = await ensureDesign(ctx, productId, now);
  if (!d) return { ok: false, reason: "notFound" };
  const before = await D.getProduct(ctx, productId);
  const oldLook = lookOf(before, d.placement);
  await changeProduct(ctx, productId, (data) => {
    const net = { ...data.net, ...(visual !== undefined ? { visual } : {}), ...(optionId !== undefined ? { variantId: optionId } : {}), ...(zone !== undefined ? { zone: { x: zone.x, y: zone.y, w: zone.w, h: zone.h } } : {}), ...(opt ? { custom: opt } : {}) };
    if (custom === null) delete net.custom;
    return { ...data, net };
  });
  const p = await D.getProduct(ctx, productId);
  const look = lookOf(p, place ?? d.placement);
  const patch = { placement: place ?? d.placement, ...(look ? { optionId: look.optionId, zone: look.zone, artwork: { ...d.artwork, path: look.path, hash: look.artworkHash, type: look.path.split(".").pop() } } : {}) };
  const same = look && oldLook && look.key === oldLook.key && (!d.key || look.key === d.key);
  if (same || d.state === "draft") { const y = await change(ctx, d, (z) => ({ ...z, ...patch, updatedAt: now })); return { ok: true, design: y, reset: false }; }
  // a change on a design that was sent: back to a draft, never a silent keep; the workshop forgets a design that waited (a validated one stays there for the orders already paid)
  const r = await toDraft(ctx, p, d, patch, now, { tell: d.state === "pending" });
  return { ...r, reset: true };
}

/** What the design of a product needs before « Put on sale ». → { ok: true, design } | { ok: false, reason: "pairing" | "terms" | "send" | "waiting" | "change" | "refused" } */
export async function saleGate(ctx, product) {
  const n = D.netOf(product);
  if (!n) return { ok: true, design: null };
  const p = await Pair.getPairing(ctx, n.pairing);
  if (!ready(p)) return { ok: false, reason: p && p.state === "paired" && Pair.termsToReview(p) ? "terms" : "pairing" };
  const d = await designOf(ctx, product);
  if (!d || d.state === "draft") return { ok: false, reason: "send" };
  if (d.state === "pending") return { ok: false, reason: "waiting" };
  if (d.state === "change_requested") return { ok: false, reason: "change" };
  if (d.state === "refused") return { ok: false, reason: "refused" };
  const look = lookOf(product, d.placement);
  // validated, AND for the product as it is now: a key that no longer matches (the visual, the option, the zone or the placement changed) needs a new validation
  if (d.state !== "validated" || !look || !L.sameHash(d.validatedKey, look.key) || !L.sameHash(d.key, look.key)) return { ok: false, reason: "send" };
  return { ok: true, design: d };
}

/** `design.answer` on the shop that sells. */
async function onAnswer(ctx, p, b, now) {
  if (p.role !== "client" || !isObj(b) || !onlyKeys(b, ["designId", "version", "seq", "result", "reason", "ideas", "note"]) || !NOID.test(String(b.designId)) || !Number.isSafeInteger(b.version) || b.version < 1
    || !Number.isSafeInteger(b.seq) || b.seq < 1 || b.seq > now + Net.WINDOW_MS || !RESULTS.includes(b.result)) return no("refused", true);
  const asks = b.result !== "validated";
  const ideas = asks ? peerText(b.ideas, IDEAS_MAX) : "";
  const note = b.note === undefined ? "" : peerText(b.note, NOTE_MAX);
  if (note === null || (asks ? !REASONS.includes(b.reason) || !ideas : b.reason !== undefined || b.ideas !== undefined)) return no("refused", true);
  const d = await getShopDesign(ctx, b.designId);
  if (!d || d.pairingId !== p.id) return no("refused");
  const same = () => ({ ok: true, body: { designId: d.id, state: d.state } });
  if (b.version !== d.version) return no("refused");   // an answer to an older version: final, never abuse
  if (b.seq <= (Number(d.inSeq) || 0) || d.state !== "pending") return d.state === b.result ? same() : no("refused");
  const y = await change(ctx, d, (z) => (z.state !== "pending" || z.version !== b.version || b.seq <= (Number(z.inSeq) || 0) ? null : {
    ...z, state: b.result, inSeq: b.seq, refusal: asks ? { reason: b.reason, ideas } : null, answerNote: note, answeredAt: now, updatedAt: now,
    ...(b.result === "validated" ? { validatedKey: z.key, validatedAt: now } : {}), tokenHash: "",
  }));
  if (y?.state !== b.result || y.inSeq !== b.seq) return no("refused");
  await NO.revokeToken(ctx, d.tokenHash);
  if (b.result === "validated") await changeProduct(ctx, d.productId, (data) => ({ ...data, net: { ...data.net, design: { id: d.id, key: y.validatedKey } } }));
  await log(ctx, d.id, b.result);
  await M.ownerNotice(ctx, `netdesign:${d.id}:${b.version}`, "designMailSubject", "designMailBody", { url: `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/admin/instances/${ctx.instance.id}` }, now);
  M.flushSoon(ctx);
  return { ok: true, body: { designId: d.id, state: b.result } };
}

// ── The workshop ──────────────────────────────────────────────────────────────────────────────────────────────
/** What the workshop reads of `design.submit`: known fields only, bounded. Null when anything is missing, unknown or out of bounds. */
function submitBody(b, now) {
  if (!isObj(b) || !onlyKeys(b, ["designId", "workshopProductId", "optionId", "zone", "placement", "artwork", "note", "version", "seq", "custom"])) return null;
  const a = b.artwork;
  if (!NOID.test(String(b.designId)) || !L.idOk(b.workshopProductId) || !L.idOk(b.optionId) || typeof b.zone !== "string" || !ZONE.test(b.zone) || !Number.isSafeInteger(b.version) || b.version < 1 || b.version > 100_000
    || !Number.isSafeInteger(b.seq) || b.seq < 1 || b.seq > now + Net.WINDOW_MS || !isObj(a) || !onlyKeys(a, ["path", "token", "hash", "expiresAt", "type", "dims"])) return null;
  const placement = placementOf(b.placement);
  const note = peerText(b.note, NOTE_MAX), dims = a.dims === undefined ? "" : peerText(a.dims, DIMS_MAX);
  if (!placement || b.placement === undefined || note === null || dims === null || typeof a.path !== "string" || !ART_PATH.test(a.path) || !TOKEN.test(String(a.token)) || !HEX.test(String(a.hash))
    || !Number.isSafeInteger(a.expiresAt) || a.type !== a.path.split(".").pop()) return null;
  const custom = customPart(b.custom);
  if (custom === false) return null;
  return { designId: b.designId, workshopProductId: b.workshopProductId, optionId: b.optionId, zone: b.zone, placement, artwork: { path: a.path, token: a.token, hash: a.hash, expiresAt: a.expiresAt, type: a.type, dims }, note, version: b.version, seq: b.seq, custom };
}
/** The customer text a `design.submit` names: absent → null; { label, max } within the bounds of custom.mjs (the label already clean) → it; anything else → false (refused). */
function customPart(c) {
  if (c === undefined) return null;
  if (!isObj(c) || !onlyKeys(c, ["label", "max"]) || typeof c.label !== "string") return false;
  const opt = Custom.optionOf(c);
  return opt && opt.label === c.label ? { label: opt.label, max: opt.max } : false;
}
/** The workshop's print zone of one of its products as the network says it ("x,y,w,h"), "" when it is not offered. */
const zoneNow = (product) => { const o = Cat.offeredOf(product); return o ? NO.zoneKeyOf(Cat.zoneBp(o.zone)) : ""; };
/** `design.submit` on the workshop. */
async function onSubmit(ctx, p, raw, now) {
  if (p.role !== "supplier") return no("refused", true);
  const b = submitBody(raw, now);
  if (!b) return no("refused", true);
  if (!L.sameHash(b.artwork.hash, NO.artworkHashOf(b.artwork.path))) return no("refused", true);   // the hash names ANOTHER visual: a broken rule
  const key = keyOf({ artworkHash: b.artwork.hash, optionId: b.optionId, zone: b.zone, placement: b.placement, custom: b.custom });
  const known = await getWorkshopDesign(ctx, p.id, b.designId);
  if (known) {
    if (b.version < known.version || b.seq <= (Number(known.inSeq) || 0)) return b.version === known.version && known.key === key ? { ok: true, body: { designId: known.id, state: known.state } } : no("refused");
    if (b.version === known.version) return known.key === key ? { ok: true, body: { designId: known.id, state: known.state } } : no("refused", true);   // the same version with other content
  }
  const open = (await listDesigns(ctx)).filter((x) => x.role === "workshop" && x.pairingId === p.id && x.state === "pending" && x.id !== b.designId).length;
  if (open >= OPEN_MAX || L.limited(`netdesign|${ctx.instance.key}|in|${p.id}`, SUBMITS_PER_HOUR, L.HOUR, now)) return no("limit", true);
  const product = await D.getProduct(ctx, b.workshopProductId);
  if (!zoneNow(product) || !product.variants.some((x) => x.id === b.optionId)) return no("refused");   // the product level of the kill switches: no longer offered
  const art = await NO.fetchArtwork(ctx, p, b.artwork, now);
  if (!art.ok) return art;
  return L.withLock(`${ctx.instance.key}|designin|${p.id}|${b.designId}`, async () => {
    const again = await getWorkshopDesign(ctx, p.id, b.designId);
    if (again && (again.version >= b.version || b.seq <= (Number(again.inSeq) || 0))) return again.version === b.version && again.key === key ? { ok: true, body: { designId: again.id, state: again.state } } : no("refused");
    const x = { id: b.designId, role: "workshop", pairingId: p.id, workshopProductId: b.workshopProductId, optionId: b.optionId, title: L.clean(product.title, L.LIMITS.title), zone: b.zone, placement: b.placement,
      artwork: { path: b.artwork.path, url: art.artwork.url, type: b.artwork.type, size: art.artwork.size, hash: b.artwork.hash, contentHash: art.contentHash, dims: b.artwork.dims, checkedAt: now },
      note: b.note, custom: b.custom, state: "pending", version: b.version, key, inSeq: b.seq, outSeq: again?.outSeq ?? 0, refusal: null, answerNote: "", validatedKey: "", createdAt: again?.createdAt ?? now, updatedAt: now };
    if (again) await ctx.api.store.update(again._row, x); else await ctx.api.store.add("designs", x, { key: workshopKey(p.id, x.id) });
    await (await deskOf()).designTicket(ctx, { pairingId: p.id, designId: x.id, title: x.title }, now);
    await log(ctx, x.id, "pending");
    await M.ownerNotice(ctx, `netdesign:${x.id}:${x.version}`, "designMailSubject", "designMailBody", { url: `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/admin/instances/${ctx.instance.id}` }, now);
    M.flushSoon(ctx);
    return { ok: true, body: { designId: x.id, state: "pending" } };
  });
}
/** `design.withdraw` on the workshop: the design is no longer read (it can come back as a new version). */
async function onWithdraw(ctx, p, b, now) {
  if (p.role !== "supplier" || !isObj(b) || !onlyKeys(b, ["designId", "version", "seq"]) || !NOID.test(String(b.designId)) || !Number.isSafeInteger(b.version) || b.version < 0
    || !Number.isSafeInteger(b.seq) || b.seq < 1 || b.seq > now + Net.WINDOW_MS) return no("refused", true);
  const d = await getWorkshopDesign(ctx, p.id, b.designId);
  if (!d) return no("refused");
  if (b.seq <= (Number(d.inSeq) || 0) || b.version < d.version) return d.state === "withdrawn" ? { ok: true, body: { designId: d.id, state: d.state } } : no("refused");
  await change(ctx, d, (z) => (b.seq <= (Number(z.inSeq) || 0) ? null : { ...z, state: "withdrawn", inSeq: b.seq, updatedAt: now }));
  await log(ctx, d.id, "withdrawn");
  return { ok: true, body: { designId: d.id, state: "withdrawn" } };
}

/**
 * The workshop answers a design (right network.orders): validate, ask a change, or refuse; a change and a refusal need a reason of the list AND at least one idea.
 * A design whose product is no longer offered, whose option is gone or whose print zone moved since it was sent is never validated: the answer becomes a refusal
 * with a FIXED reason and idea (`fixed`). → { ok, design, fixed } | { ok: false, errors } | { ok: false, reason }
 */
export async function answer(ctx, d, { result, reason, ideas = "", note = "" } = {}, now = Date.now()) {
  const errors = {};
  if (!RESULTS.includes(result)) errors.result = "result";
  const asks = result !== "validated";
  const idea = L.clean(ideas, IDEAS_MAX, true), text = L.clean(note, NOTE_MAX, true);
  if (asks && !REASONS.includes(reason)) errors.reason = "reason";
  if (asks) { if (String(ideas ?? "").length > IDEAS_MAX) errors.ideas = "long"; else if (idea.length < 3) errors.ideas = "ideas"; else if (personalText(idea)) errors.ideas = "personal"; }
  if (String(note ?? "").length > NOTE_MAX) errors.note = "long"; else if (personalText(text)) errors.note = "personal";
  if (Object.keys(errors).length) return { ok: false, errors };
  if (d?.role !== "workshop" || d.state !== "pending") return { ok: false, reason: "state" };
  let out = { result, ...(asks ? { reason, ideas: idea } : {}), note: text };
  let fixed = false;
  if (result === "validated") {
    const product = await D.getProduct(ctx, d.workshopProductId);
    const zone = zoneNow(product);
    if (!zone || !product.variants.some((x) => x.id === d.optionId)) { out = { result: "refused", reason: "capacity", ideas: ctx.t("designIdeaNotOffered"), note: "" }; fixed = true; }
    else if (zone !== d.zone) { out = { result: "refused", reason: "feasibility", ideas: ctx.t("designIdeaZone"), note: "" }; fixed = true; }
  }
  const y = await change(ctx, d, (z) => (z.state !== "pending" || z.version !== d.version ? null : {
    ...z, state: out.result, outSeq: nextSeq(z, now), refusal: out.result === "validated" ? null : { reason: out.reason, ideas: out.ideas }, answerNote: out.note, answeredAt: now, updatedAt: now,
    validatedKey: out.result === "validated" ? z.key : "",
  }));
  if (y?.state !== out.result || y.version !== d.version) return { ok: false, reason: "state" };
  await NO.queue(ctx, `danswer-${y.outSeq}`, { id: y.id, pairing: y.pairingId }, { route: ROUTE, op: "design.answer", design: "workshop", body: {
    designId: y.id, version: y.version, seq: y.outSeq, result: out.result, ...(out.result === "validated" ? {} : { reason: out.reason, ideas: out.ideas }), ...(out.note ? { note: out.note } : {}),
  } }, now);
  await log(ctx, y.id, out.result);
  NO.flushSoon(ctx);
  return { ok: true, design: y, fixed };
}

/**
 * The design an ORDER names, on the workshop: its own copy, validated, with the SAME key, for the same product and option, with the print zone of today.
 * `ref` = { id, key } of the order message. → the design, or null (the order is refused with the fixed answer « design »).
 */
export async function designForOrder(ctx, p, ref, q) {
  if (!isObj(ref) || !onlyKeys(ref, ["id", "key"]) || !NOID.test(String(ref.id)) || !HEX.test(String(ref.key))) return null;
  const d = await getWorkshopDesign(ctx, p.id, ref.id);
  if (!d || d.state !== "validated" || !L.sameHash(d.validatedKey, ref.key) || !L.sameHash(d.key, ref.key)) return null;
  if (d.workshopProductId !== q.productId || d.optionId !== q.variantId) return null;
  return zoneNow(await D.getProduct(ctx, d.workshopProductId)) === d.zone ? d : null;
}

/** The route `net/design` gives this to pairing.mjs onSigned. */
export async function onMessage(ctx, p, env, now = Date.now()) {
  if (env.op === "design.submit") return onSubmit(ctx, p, env.body, now);
  if (env.op === "design.withdraw") return onWithdraw(ctx, p, env.body, now);
  if (env.op === "design.answer") return onAnswer(ctx, p, env.body, now);
  return no("refused", true);
}

/** An outbox entry of a design could never be delivered: a submission makes the design a draft again (« not sent »); an answer lets the workshop answer again. */
export async function dropped(ctx, e) {
  const seq = Number(e.body?.seq);
  if (e.design === "shop" && e.op === "design.submit") {
    const d = await getShopDesign(ctx, e.body?.designId);
    if (!d || d.outSeq !== seq || d.state !== "pending") return;
    await change(ctx, d, (z) => (z.outSeq === seq && z.state === "pending" ? { ...z, state: "draft", notSent: true, tokenHash: "" } : null));
    await NO.revokeToken(ctx, d.tokenHash);
  }
  if (e.design === "workshop" && e.op === "design.answer") {
    const d = await getWorkshopDesign(ctx, e.pairing, e.body?.designId);
    if (d && d.outSeq === seq && d.state === e.body.result) await change(ctx, d, (z) => (z.outSeq === seq ? { ...z, state: "pending", refusal: null, validatedKey: "" } : null));
  }
}

/** Designs of this shop (the one that sells) waiting for the workshop of `pairingId` (T15: OPEN_MAX at most). */
export async function openCount(ctx, pairingId) { return (await listDesigns(ctx)).filter((x) => x.role === "shop" && x.pairingId === pairingId && x.state === "pending").length; }
// ── Counts and lists ──────────────────────────────────────────────────────────────────────────────────────────
/** Designs the workshop must answer (right network.orders). */
export async function toValidate(ctx) { try { return (await listDesigns(ctx)).filter((x) => x.role === "workshop" && x.state === "pending"); } catch { return []; } }
export const toValidateCount = async (ctx) => (await toValidate(ctx)).length;
/** Designs of the shop that sells the workshop sent back: a change asked, a refusal, or a submission that could not leave (right manage). */
export async function toReview(ctx) { try { return (await listDesigns(ctx)).filter((x) => x.role === "shop" && (["change_requested", "refused"].includes(x.state) || (x.state === "draft" && x.notSent === true))); } catch { return []; } }
export const toReviewCount = async (ctx) => (await toReview(ctx)).length;
/** The title of a design, for its ticket and the « To do by you » lines (either side). */
export async function titleOf(ctx, d) {
  if (d.role === "workshop") return String(d.title ?? "");
  return String((await D.getProduct(ctx, d.productId))?.title ?? "");
}
/** A design by the id the two shops share, as the messaging may know it: { pairingId, title, href, right } or null (desknet.mjs). */
export async function view(ctx, id) {
  const d = (await getShopDesign(ctx, id)) ?? (await listDesigns(ctx)).find((x) => x.role === "workshop" && x.id === id) ?? null;
  // the page where the design is answered or changed: the workshop's design page, or the product's page of the shop that sells
  return d ? { pairingId: d.pairingId, title: await titleOf(ctx, d), href: d.role === "workshop" ? `?design=${d._row}` : `?preview=${d.productId}`, right: d.role === "workshop" ? "network.orders" : "manage" } : null;
}

// ── Actions (the screens are in designadmin.mjs; the rights are checked by the core before `run` and again here) ─
const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;
const fail = (ctx, key) => ({ error: ctx.t(key) });
const ERR = { long: "designErrLong", personal: "designErrPersonal", reason: "netErrReason", ideas: "netErrIdeas", result: "designErrResult" };
const REASON_TEXT = { pairing: "designErrPairing", state: "designErrState", visual: "designErrVisual", tooManyOpen: "designErrTooManyOpen", limit: "designErrLimit", notFound: "notFound" };
const errorsOf = (ctx, r) => ({ errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(ERR[code] ?? "designErrResult", { max: k === "ideas" ? IDEAS_MAX : k === "dims" ? DIMS_MAX : NOTE_MAX })])) });
/** The right of each action: the shop that sells prepares its products (manage), the workshop answers (network.orders, like its orders). */
export const RIGHTS = { designSubmit: "manage", designWithdraw: "manage", designAnswer: "network.orders" };
export const actions = {
  async designSubmit(ctx, values) {
    if (!can(ctx, RIGHTS.designSubmit) || !L.idOk(values.id)) return fail(ctx, "noRight");
    const r = await submit(ctx, values.id, { note: values.note, dims: values.dims });
    if (r.errors) return errorsOf(ctx, r);
    return r.ok ? { ok: ctx.t("designSent") } : fail(ctx, REASON_TEXT[r.reason] ?? "saveFailed");
  },
  async designWithdraw(ctx, values) {
    if (!can(ctx, RIGHTS.designWithdraw) || !L.idOk(values.id)) return fail(ctx, "noRight");
    const r = await withdraw(ctx, values.id);
    return r.ok ? { ok: ctx.t("designWithdrawn") } : fail(ctx, REASON_TEXT[r.reason] ?? "saveFailed");
  },
  async designAnswer(ctx, values) {
    if (!can(ctx, RIGHTS.designAnswer)) return fail(ctx, "noRightOrders");
    const d = await byRow(ctx, String(values.id ?? ""));
    if (d?.role !== "workshop") return fail(ctx, "notFound");
    const r = await answer(ctx, d, { result: String(values.result ?? ""), reason: String(values.reason ?? ""), ideas: values.ideas, note: values.note });
    if (r.errors) return errorsOf(ctx, r);
    if (!r.ok) return fail(ctx, REASON_TEXT[r.reason] ?? "saveFailed");
    return { ok: ctx.t(r.fixed ? "designRefusedFixed" : `designAnswered_${r.design.state}`) };
  },
};
export const _test = { submitBody };
