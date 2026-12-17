// Shop (beta): the WORKSHOP side of netdesign.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). netdesign.mjs imports this file, re-exports it, and gives it its shared names (wire).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Cat = await import(`./netcatalog.mjs${v}`);
const Custom = await import(`./custom.mjs${v}`);
const NO = await import(`./netorder.mjs${v}`);
const host = (await import(`./host.mjs${v}`)).host;   // what the workshop side asks of the rest of the shop: the contract shop.network (host.mjs, T-088 T2)
let ART_PATH, DIMS_MAX, HEX, IDEAS_MAX, NOID, NOTE_MAX, OPEN_MAX, REASONS, REASON_TEXT, RESULTS, RIGHTS, ROUTE, SUBMITS_PER_HOUR, TOKEN, ZONE, byRow, can, change, errorsOf, fail, getWorkshopDesign, isObj, keyOf, listDesigns, log, nextSeq, no, onlyKeys, peerText, personalText, placementOf, workshopKey;   // from netdesign.mjs (wire)
export function wire(shared) { ({ ART_PATH, DIMS_MAX, HEX, IDEAS_MAX, NOID, NOTE_MAX, OPEN_MAX, REASONS, REASON_TEXT, RESULTS, RIGHTS, ROUTE, SUBMITS_PER_HOUR, TOKEN, ZONE, byRow, can, change, errorsOf, fail, getWorkshopDesign, isObj, keyOf, listDesigns, log, nextSeq, no, onlyKeys, peerText, personalText, placementOf, workshopKey } = shared); }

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
  const product = (await host.offerRead(ctx, { productId: b.workshopProductId })).product;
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
    const product = (await host.offerRead(ctx, { productId: d.workshopProductId })).product;
    const zone = zoneNow(product);
    if (!zone || !product.variants.some((x) => x.id === d.optionId)) { out = { result: "refused", reason: "capacity", ideas: ctx.t("designIdeaNotOffered"), note: "" }; fixed = true; }
    else if (zone !== d.zone) { out = { result: "refused", reason: "feasibility", ideas: ctx.t("designIdeaZone"), note: "" }; fixed = true; }
  }
  const y = await change(ctx, d, (z) => (z.state !== "pending" || z.version !== d.version ? null : {
    ...z, state: out.result, outSeq: nextSeq(z, now), refusal: out.result === "validated" ? null : { reason: out.reason, ideas: out.ideas }, answerNote: out.note, answeredAt: now, updatedAt: now,
    validatedKey: out.result === "validated" ? z.key : "",
  }));
  if (y?.state !== out.result || y.version !== d.version) return { ok: false, reason: "state" };
  await host.send(ctx, { kind: `danswer-${y.outSeq}`, ref: { id: y.id, pairing: y.pairingId }, now, message: { route: ROUTE, op: "design.answer", design: "workshop", body: {
    designId: y.id, version: y.version, seq: y.outSeq, result: out.result, ...(out.result === "validated" ? {} : { reason: out.reason, ideas: out.ideas }), ...(out.note ? { note: out.note } : {}),
  } } });
  await log(ctx, y.id, out.result);
  host.flush(ctx);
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
  return zoneNow((await host.offerRead(ctx, { productId: d.workshopProductId })).product) === d.zone ? d : null;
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
    if (!r.ok) return fail(ctx, REASON_TEXT[r.reason] ?? "saveFailed");
    return { ok: ctx.t(r.fixed ? "designRefusedFixed" : `designAnswered_${r.design.state}`) };
  },
};
export const _test = { submitBody };
export { onSubmit, onWithdraw };
