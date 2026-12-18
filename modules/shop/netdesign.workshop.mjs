// Shop (beta): the WORKSHOP side of netdesign.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). netdesign.mjs imports this file and re-exports it.
// Since T-088 T4-2 this file reaches the rest of the shop through the hinge host.mjs only (the contract shop.network); its plain tools are workshop.lib.mjs,
// and the names it shares with netdesign.mjs are copied below (checked against netdesign.mjs by tests/shop-workshop-imports.test.mjs). A host that does not
// answer (`ok` not true) gives a clean refusal, never an exception: a signed message gets the fixed answer « unavailable », a person's answer
// { ok: false, reason: "unavailable" } with nothing changed.
import { createHash } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./workshop.lib.mjs${v}`);   // the workshop's plain tools (copies of lib.mjs, net.mjs, custom.mjs: T-088 T4-2)
const Net = L, Custom = L;
const Cat = await import(`./netcatalog.workshop.mjs${v}`);   // offeredOf, zoneBp
const NO = await import(`./netorder.workshop.mjs${v}`);   // fetchArtwork (read by the shop: host fetchArtwork), zoneKeyOf, artworkHashOf
const host = (await import(`./host.mjs${v}`)).host;   // what the workshop side asks of the rest of the shop: the contract shop.network (host.mjs, T-088 T2)
/** The host answered (its `ok` is true). */
const up = (r) => r?.ok === true;
// @verbatim netdesign.mjs
export const RESULTS = ["validated", "change_requested", "refused"];
export const REASONS = ["rights", "feasibility", "capacity", "other"];
export const NOTE_MAX = 300, IDEAS_MAX = 500, DIMS_MAX = 80;

export const OPEN_MAX = 10;

export const SUBMITS_PER_HOUR = 20;

export const FULL = Object.freeze({ x: 0, y: 0, w: 10_000, h: 10_000 });

export const MIN_SIDE_BP = 500;

export const POSITIONS = ["center", "top", "bottom", "left", "right"];
export const SIZES = ["small", "medium", "large", "whole"];

export const SIZE_BP = Object.freeze({ small: 3_000, medium: 5_000, large: 7_500, whole: 10_000 });
export const ROUTE = "design";

const NOID = /^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/;
const HEX = /^[0-9a-f]{64}$/;
const ZONE = /^\d{1,5},\d{1,5},\d{1,5},\d{1,5}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const ART_PATH = /^\/uploads\/[0-9a-f-]{36}\.(png|jpg|webp)$/;

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const no = (code = "refused", abuse = false) => ({ ok: false, code, ...(abuse ? { abuse: true } : {}) });

const log = (ctx, design, state) => ctx.api.log?.write?.({ action: "shop.desk.state", data: { ticket: `g${design}`, state, type: "design" } });
const onlyKeys = (b, allowed) => Object.keys(b).every((k) => allowed.includes(k));

export function personalText(text) {
  const t = String(text ?? "");
  return /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t) || /(?:\+|\b0)\d[\d .-]{7,}\d/.test(t) || /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}/.test(t);
}

const peerText = (x, max) => (typeof x !== "string" || x.length > max + 50 ? null : L.clean(x, max, true));

export function placementOf(x) {
  if (x === undefined || x === null) return { ...FULL };
  if (!isObj(x) || !onlyKeys(x, ["x", "y", "w", "h"])) return null;
  const n = [x.x, x.y, x.w, x.h];
  if (!n.every((k) => Number.isSafeInteger(k) && k >= 0 && k <= 10_000) || x.w < MIN_SIDE_BP || x.h < MIN_SIDE_BP || x.x + x.w > 10_000 || x.y + x.h > 10_000) return null;
  return { x: x.x, y: x.y, w: x.w, h: x.h };
}

export function presetPlacement(position, size) {
  if (!POSITIONS.includes(position) || !SIZES.includes(size)) return null;
  const side = SIZE_BP[size], free = 10_000 - side, mid = Math.round(free / 2);
  return { x: position === "left" ? 0 : position === "right" ? free : mid, y: position === "top" ? 0 : position === "bottom" ? free : mid, w: side, h: side };
}

export function presetOf(placement) {
  const p = placementOf(placement);
  if (!p) return null;
  for (const size of SIZES) for (const position of POSITIONS) { const r = presetPlacement(position, size); if (r.x === p.x && r.y === p.y && r.w === p.w && r.h === p.h) return { position, size }; }
  return null;
}

export const keyOf = ({ artworkHash, optionId, zone, placement, custom = null }) =>
  createHash("sha256").update(`curiosa:shop:net:design:v1|${artworkHash}|${optionId}|${zone}|${placement.x},${placement.y},${placement.w},${placement.h}${Custom.keyText(custom)}`).digest("hex");

const shopKey = (id) => `s|${id}`;
const workshopKey = (pairing, id) => `w|${pairing}|${id}`;
async function rowOf(ctx, key) { const r = await ctx.api.store.getByKey("designs", key); return r?.data ? { ...r.data, _row: r.id } : null; }
export const getShopDesign = (ctx, id) => (NOID.test(String(id)) ? rowOf(ctx, shopKey(id)) : null);
export const getWorkshopDesign = (ctx, pairing, id) => (NOID.test(String(id)) ? rowOf(ctx, workshopKey(pairing, id)) : null);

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

const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;
const fail = (ctx, key) => ({ error: ctx.t(key) });
const ERR = { long: "designErrLong", personal: "designErrPersonal", reason: "netErrReason", ideas: "netErrIdeas", result: "designErrResult" };
const REASON_TEXT = { pairing: "designErrPairing", state: "designErrState", visual: "designErrVisual", tooManyOpen: "designErrTooManyOpen", limit: "designErrLimit", notFound: "notFound" };
const errorsOf = (ctx, r) => ({ errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(ERR[code] ?? "designErrResult", { max: k === "ideas" ? IDEAS_MAX : k === "dims" ? DIMS_MAX : NOTE_MAX })])) });

export const RIGHTS = { designSubmit: "manage", designWithdraw: "manage", designAnswer: "network.orders" };
// @end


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
  const read = await host.offerRead(ctx, { productId: b.workshopProductId });
  if (!up(read)) return no("unavailable");
  const product = read.product;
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
    await host.ticket(ctx, { kind: "design", pairingId: p.id, id: x.id, title: x.title, now });
    await log(ctx, x.id, "pending");
    await host.notifyOwner(ctx, { kind: "design", id: x.id, version: x.version, now });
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
    const read = await host.offerRead(ctx, { productId: d.workshopProductId });
    if (!up(read)) return { ok: false, reason: "unavailable" };
    const product = read.product;
    const zone = zoneNow(product);
    if (!zone || !product.variants.some((x) => x.id === d.optionId)) { out = { result: "refused", reason: "capacity", ideas: ctx.t("designIdeaNotOffered"), note: "" }; fixed = true; }
    else if (zone !== d.zone) { out = { result: "refused", reason: "feasibility", ideas: ctx.t("designIdeaZone"), note: "" }; fixed = true; }
  }
  let before = null;
  const y = await change(ctx, d, (z) => (z.state !== "pending" || z.version !== d.version ? null : (before = z) && {
    ...z, state: out.result, outSeq: nextSeq(z, now), refusal: out.result === "validated" ? null : { reason: out.reason, ideas: out.ideas }, answerNote: out.note, answeredAt: now, updatedAt: now,
    validatedKey: out.result === "validated" ? z.key : "",
  }));
  if (y?.state !== out.result || y.version !== d.version) return { ok: false, reason: "state" };
  const sent = await host.send(ctx, { kind: `danswer-${y.outSeq}`, ref: { id: y.id, pairing: y.pairingId }, now, message: { route: ROUTE, op: "design.answer", design: "workshop", body: {
    designId: y.id, version: y.version, seq: y.outSeq, result: out.result, ...(out.result === "validated" ? {} : { reason: out.reason, ideas: out.ideas }), ...(out.note ? { note: out.note } : {}),
  } } });
  if (!up(sent)) {
    // the shop did not take the answer: the design waits for an answer again, as it was, and the person can answer again
    await change(ctx, y, (z) => (z.state === out.result && z.outSeq === y.outSeq ? before : null));
    return { ok: false, reason: "unavailable" };
  }
  await log(ctx, y.id, out.result);
  host.flush(ctx);
  return { ok: true, design: y, fixed };
}

/**
 * The design an ORDER names, on the workshop: its own copy, validated, with the SAME key, for the same product and option, with the print zone of today.
 * `ref` = { id, key } of the order message. → the design, or null (the order is refused with the fixed answer « design »).
 */
export async function designForOrder(ctx, p, ref, q) { const r = await designFor(ctx, p, ref, q); return r === "unavailable" ? null : r; }
/** The same, but a host that does not answer is said: → the design | null | "unavailable" (nothing is concluded about the design). */
export async function designFor(ctx, p, ref, q) {
  if (!isObj(ref) || !onlyKeys(ref, ["id", "key"]) || !NOID.test(String(ref.id)) || !HEX.test(String(ref.key))) return null;
  const d = await getWorkshopDesign(ctx, p.id, ref.id);
  if (!d || d.state !== "validated" || !L.sameHash(d.validatedKey, ref.key) || !L.sameHash(d.key, ref.key)) return null;
  if (d.workshopProductId !== q.productId || d.optionId !== q.variantId) return null;
  const read = await host.offerRead(ctx, { productId: d.workshopProductId });
  if (!up(read)) return "unavailable";
  return zoneNow(read.product) === d.zone ? d : null;
}

/** Designs the workshop must answer (right network.orders). */
export async function toValidate(ctx) { try { return (await listDesigns(ctx)).filter((x) => x.role === "workshop" && x.state === "pending"); } catch { return []; } }
export const toValidateCount = async (ctx) => (await toValidate(ctx)).length;
/** A design this workshop received, as the messaging may know it (netdesign.mjs view; contract shop.workshop, T-088 T4-1): { pairingId, title, href, right } or null. */
export async function designRef(ctx, id) {
  const d = (await listDesigns(ctx)).find((x) => x.role === "workshop" && x.id === id) ?? null;
  return d ? { pairingId: d.pairingId, title: String(d.title ?? ""), href: `?design=${d._row}`, right: "network.orders" } : null;
}
/** The shop's outbox gave up this workshop's answer to a design (netdesign.mjs dropped, T-088 T4-1): the design waits for an answer again. */
export async function answerDropped(ctx, { pairingId, designId, seq, result } = {}) {
  const d = await getWorkshopDesign(ctx, pairingId, designId);
  if (d && d.outSeq === seq && d.state === result) await change(ctx, d, (z) => (z.outSeq === seq ? { ...z, state: "pending", refusal: null, validatedKey: "" } : null));
}
export const actions = {
  async designAnswer(ctx, values) {
    if (!can(ctx, RIGHTS.designAnswer)) return fail(ctx, "noRightOrders");
    const d = await byRow(ctx, String(values.id ?? ""));
    if (d?.role !== "workshop") return fail(ctx, "notFound");
    const r = await answer(ctx, d, { result: String(values.result ?? ""), reason: String(values.reason ?? ""), ideas: values.ideas, note: values.note });
    if (r.errors) return errorsOf(ctx, r);
    if (!r.ok) return fail(ctx, r.reason === "unavailable" ? "netErrShopDown" : REASON_TEXT[r.reason] ?? "saveFailed");
    return { ok: ctx.t(r.fixed ? "designRefusedFixed" : `designAnswered_${r.design.state}`) };
  },
};
export const _test = { submitBody };
export { onSubmit, onWithdraw };
