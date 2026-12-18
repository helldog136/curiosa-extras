// Shop (beta): the WORKSHOP side of netorder.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). netorder.mjs imports this file and re-exports it.
// Since T-088 T4-2 this file reaches the rest of the shop through the hinge host.mjs only (the contract shop.network), and the way of settling through
// settlement.mjs (which lot T4 moves with it); its plain tools are workshop.lib.mjs, and the names it shares with netorder.mjs and netfrieze.mjs are copied
// below (checked against those files by tests/shop-workshop-imports.test.mjs). A host that does not answer (`ok` not true: « unavailable », « failed »,
// « denied »…) gives a clean refusal, never an exception: a signed message gets the fixed answer « unavailable », a person's action { ok: false, reason:
// "unavailable" } with nothing changed (a state already changed goes back when its message cannot be put in the outbox).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./workshop.lib.mjs${v}`);   // the workshop's plain tools (copies of lib.mjs, net.mjs, netprice.mjs, custom.mjs: T-088 T4-2)
const NP = L, Custom = L;
const Cat = await import(`./netcatalog.workshop.mjs${v}`);   // the workshop's quotes (consumeQuote, offeredOf)
const settleOf = () => import(`./settlement.mjs${v}`);   // the settlement of each network order (settlement.mjs, contract "shop.settlement"; moves with this file in lot T4)
const designOf = () => import(`./netdesign.workshop.mjs${v}`);   // the workshop's designs (read when needed: that file reads this one at load)
const host = (await import(`./host.mjs${v}`)).host;   // what the workshop side asks of the rest of the shop: the contract shop.network (host.mjs, T-088 T2)
/** The host answered (its `ok` is true). Anything else (« unavailable », « failed », « denied », no answer) is a host that does not answer. */
const up = (r) => r?.ok === true;
// @verbatim netorder.mjs
export const NET_MAX_KEEP_MS = 90 * L.DAY;

export const DISPUTE_HOLD_MS = 90 * L.DAY;

export const holdActive = (x, now = Date.now()) => x?.hold === true && now < (Number(x.holdUntil) || Number(x.holdAt ?? x.createdAt ?? 0) + DISPUTE_HOLD_MS);

export const REFUSAL_REASONS = ["rights", "feasibility", "capacity", "other"];
export const IDEAS_MAX = 500;
export const MAX_QTY = 99, MAX_LINES = 10;
export const STATES = ["requested", "accepted", "refused", "shipped", "delivered", "cancelled", "failed"];

export const ENDED = ["refused", "delivered", "cancelled", "failed"];

const NOID = /^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/;

export const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const no = (code = "refused", abuse = false) => ({ ok: false, code, ...(abuse ? { abuse: true } : {}) });
const log = (ctx, action, data) => ctx.api.log?.write?.(data ? { action, data } : { action });

const stamp = (x, key, now) => ({ ...(x.stamps ?? {}), [key]: now });

const keyOf = (role, pairing, id) => (role === "client" ? `c|${id}` : `w|${pairing}|${id}`);
export async function getNetOrder(ctx, role, pairing, id) {
  if (typeof id !== "string" || !NOID.test(id)) return null;
  const r = await ctx.api.store.getByKey("netOrders", keyOf(role, pairing, id));
  return r?.data ? { ...r.data, _row: r.id } : null;
}

export async function byRow(ctx, rowId) {
  if (!L.idOk(rowId)) return null;
  const r = await ctx.api.store.get(rowId);
  const x = r?.data;
  if (!x || !["client", "workshop"].includes(x.role) || !NOID.test(String(x.id)) || !STATES.includes(x.state)) return null;
  const again = await getNetOrder(ctx, x.role, x.pairing, x.id);   // the row of THIS collection, never another row with look-alike fields
  return again?._row === r.id ? again : null;
}
export async function listNetOrders(ctx) {
  const out = [];
  let cursor = null;
  do { const p = await ctx.api.store.page("netOrders", { order: "desc", limit: 200, cursor }); for (const r of p.items) out.push({ ...r.data, _row: r.id }); cursor = p.next; } while (cursor && out.length < 2000);
  return out;
}
const strip = ({ _row, ...x }) => x;

async function change(ctx, x, fn) {
  return L.withLock(`${ctx.instance.key}|netorder|${x._row}`, async () => {
    const r = await ctx.api.store.get(x._row);
    if (!r?.data) return null;
    const cur = { ...r.data, _row: r.id };
    const next = await fn(cur);
    if (!next) return cur;
    await ctx.api.store.update(r.id, strip(next));
    return next;
  });
}
const nextSeq = (x, now) => Math.max((Number(x.outSeq) || 0) + 1, now);

export function todoOf(x) {
  const paylink = x.settlement?.mode === "paylink";
  if (x.role === "client") return x.state === "accepted" && paylink && x.settlement.state === "pending" && x.settlement.action?.href ? "pay" : null;
  if (x.state === "requested") return "accept";
  if (x.state !== "accepted") return null;
  if (!paylink) return "ship";
  // paylink: made only once paid; a link that ended unpaid (expired, refused by the payment module, cut by a kill switch) is « Payment to redo »
  return x.settlement.state === "paid" ? "ship" : ["failed", "cancelled"].includes(x.settlement.state) ? "redo" : null;
}

export const artworkHashOf = (path) => L.hashToken("netartwork", String(path ?? ""));

export function zoneKeyOf(z) {
  if (!isObj(z)) return "";
  const xs = [z.x, z.y, z.w, z.h];
  return xs.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 10_000) ? xs.join(",") : "";
}
// @end

// @verbatim netfrieze.mjs
export const STEPS = ["requested", "payment", "production", "shipped", "delivered"];
const NO_FRIEZE = ["refused", "cancelled", "failed"];
const STAMP = { requested: "requested", payment: "accepted", production: "accepted", shipped: "shipped", delivered: "delivered" };
const paylinkOf = (x) => x?.settlement?.mode === "paylink";

function currentOf(x) {
  if (x.state === "accepted" && paylinkOf(x) && x.settlement.state !== "paid") return "payment";
  return { requested: "requested", accepted: "production", shipped: "shipped", delivered: "delivered" }[x.state] ?? null;
}

export function stepsOf(x) {
  if (!x || NO_FRIEZE.includes(x.state)) return null;
  const cur = currentOf(x);
  if (!cur) return null;
  const paylink = paylinkOf(x);
  const keys = STEPS.filter((k) => k !== "payment" || paylink);
  const i = keys.indexOf(cur);
  const stamps = { requested: x.createdAt, ...(x.stamps ?? {}) };
  const stampOf = (key) => (paylink && key === "production" ? stamps.paid : stamps[STAMP[key]]);   // paylink: production starts when the payment is read back
  return keys.map((key, k) => ({ key, mark: k < i || (k === i && key === "delivered") ? "done" : k === i ? "current" : "next", at: k <= i ? Number(stampOf(key)) || null : null }));
}
// @end


// ── The workshop ──────────────────────────────────────────────────────────────────────────────────────────────
/** The only fields of an order message: anything else refuses it (and counts against the pairing). */
export const ORDER_FIELDS = ["netOrderId", "quote", "lines", "design", "artwork", "delivery", "artworkRights", "custom"];
/** What the workshop reads of an order message: known fields only (strict), bounded. Null when anything is missing, unknown or out of bounds. */
function orderBody(b) {
  if (!isObj(b) || Object.keys(b).some((k) => !ORDER_FIELDS.includes(k)) || !NOID.test(String(b.netOrderId)) || !isObj(b.quote) || !Array.isArray(b.lines) || b.lines.length < 1 || b.lines.length > MAX_LINES) return null;
  const lines = b.lines.map((l) => (isObj(l) && L.idOk(l.workshopProductId) && L.idOk(l.optionId) && Number.isSafeInteger(l.qty) && l.qty >= 1 && l.qty <= MAX_QTY ? { productId: l.workshopProductId, variantId: l.optionId, qty: l.qty } : null));
  const g = b.design, d = b.delivery, a = b.artwork;
  if (lines.includes(null) || !isObj(g) || typeof g.id !== "string" || typeof g.key !== "string" || !isObj(d) || typeof b.artworkRights !== "boolean") return null;
  if (!isObj(a) || Object.keys(a).some((k) => !["token", "expiresAt"].includes(k)) || !TOKEN.test(String(a.token)) || !Number.isSafeInteger(a.expiresAt)) return null;
  const delivery = { name: L.clean(d.name, L.LIMITS.name), address: L.clean(d.address, L.LIMITS.address, true), country: String(d.country ?? "") };
  if (!delivery.name || delivery.address.length < 5 || !/^[A-Z]{2}$/.test(delivery.country)) return null;
  const custom = customOf(b.custom);
  if (custom === false) return null;
  return { netOrderId: b.netOrderId, quote: b.quote, lines, design: g, artwork: { token: a.token, expiresAt: a.expiresAt }, delivery, rights: b.artworkRights, custom };
}
/**
 * The customer's text of an order message (T-081): absent → null; { label, text } with a clean label and ONE line of plain text (custom.mjs: control and direction
 * characters taken out again, TEXT_MAX_MAX characters at most) → it; anything else (another field, a line break, an empty or far too long text) → false (refused).
 */
function customOf(c) {
  if (c === undefined) return null;
  if (!isObj(c) || Object.keys(c).some((k) => !["label", "text"].includes(k)) || typeof c.label !== "string" || typeof c.text !== "string") return false;
  const t = Custom.cleanText(c.text, Custom.TEXT_MAX_MAX), label = L.clean(c.label, Custom.LABEL_MAX);
  return t.ok && t.text && label && label === c.label ? { label, text: t.text } : false;
}

/**
 * Read the client's visual ONCE (the visual of a design, netdesign.mjs): only a path under the client's PINNED address (never another site), its token answered by the client, then the file: type by its
 * content, matching its name and the type the client's site sends, size bounded. → { ok: true, artwork } | { ok: false, code: "refused" | "unavailable" }
 * The whole read is the shop's (host.mjs fetchArtwork: the path and the token's time checked there, the pinned address and the outgoing call stay in the shop,
 * T-088 T4-1/T4-2); `p` is the pairing (its id only is read). A pairing that is not paired now (suspended, ended) reads nothing and answers « unavailable »: the
 * file is not said to have changed. A host that does not answer: « unavailable » as well.
 */
export async function fetchArtwork(ctx, p, art, now = Date.now()) {
  const r = await host.fetchArtwork(ctx, { pairingId: p?.id, path: art?.path, token: art?.token, expiresAt: art?.expiresAt, now });
  if (up(r)) return { ok: true, artwork: r.artwork, contentHash: r.contentHash };
  return no(["invalid", "pairing", "refused"].includes(r?.reason) ? "refused" : "unavailable");
}

/** `order` on the workshop: see the head of this file. Called by pairing.mjs onSigned after every check of the message. */
async function onOrder(ctx, p, env, now) {
  if (p.role !== "supplier") return no("refused", true);
  const b = orderBody(env.body);
  if (!b) return no("refused", true);
  const known = await getNetOrder(ctx, "workshop", p.id, b.netOrderId);
  if (known) return { ok: true, body: { netOrderId: known.id, state: known.state } };   // the same order again: the same answer
  const terms = await L.workshopTerms(ctx);   // the workshop's own terms (its documents config/supplier and supplierTerms)
  if (!terms) return no("closed");
  if (!(await (await settleOf()).canTake(ctx, p))) return no("closed");   // the way of settling the other shop chose is not ready here: no order is taken (the tab says why)
  const q = NP.quoteBody(b.quote);
  const st = await host.settings(ctx);
  if (!up(st)) return no("unavailable");
  const { currency } = st;
  if (!q || q.currency !== currency || b.lines.some((l) => l.productId !== q.productId || l.variantId !== q.variantId)) return no("refused");
  const peek = await Cat.consumeQuote(ctx, p.id, b.quote, now, { mark: false });
  if (!peek.ok) return no(["single_server", "unavailable"].includes(peek.reason) ? "unavailable" : "refused");
  const read = await host.offerRead(ctx, { productId: q.productId });
  if (!up(read)) return no("unavailable");
  const product = read.product;
  if (!product?.variants.some((x) => x.id === q.variantId) || !Cat.offeredOf(product)) return no("closed");
  // the design validated before the sale, with the SAME key: else the fixed answer « design » (the shop that sells then has the order to refund)
  const design = await (await designOf()).designFor(ctx, p, b.design, q);
  if (design === "unavailable") return no("unavailable");   // the host does not answer: nothing is concluded about the design
  if (!design) { await log(ctx, "shop.net.order", { order: b.netOrderId, state: "refused_design" }); return no("design"); }
  // a customer's text only for a design the workshop validated WITH the customer text option, the same field name, within its longest length: else a broken rule
  if (b.custom && !(isObj(design.custom) && design.custom.label === b.custom.label && Custom.lengthOf(b.custom.text) <= Number(design.custom.max))) {
    await log(ctx, "shop.net.order", { order: b.netOrderId, state: "refused_custom" });
    return no("refused", true);
  }
  return L.withLock(`${ctx.instance.key}|netorderin|${p.id}|${b.netOrderId}`, async () => {
    const again = await getNetOrder(ctx, "workshop", p.id, b.netOrderId);
    if (again) return { ok: true, body: { netOrderId: again.id, state: again.state } };
    const used = await Cat.consumeQuote(ctx, p.id, b.quote, now);   // a quote is ONE order (threat M8)
    if (!used.ok) return no(used.reason === "unavailable" ? "unavailable" : "refused");
    const qty = b.lines.reduce((n, l) => n + l.qty, 0);
    // the visual, its placement and its print zone are those of the validated design (its checked address: « See the visual »)
    const x = { id: b.netOrderId, role: "workshop", pairing: p.id, productId: q.productId, variantId: q.variantId, title: L.clean(product.title, L.LIMITS.title), qty,
      unitCents: used.quote.unitCents, currency: used.quote.currency, quoteId: used.quote.quoteId, quote: used.quote, zone: design.zone, placement: design.placement,
      artwork: { url: design.artwork.url, type: design.artwork.type, size: design.artwork.size, checkedAt: design.artwork.checkedAt }, rights: b.rights, delivery: b.delivery, ...(b.custom ? { custom: b.custom } : {}),
      designId: design.id, designKey: design.key, artworkHash: design.artwork.hash, contentHash: design.artwork.contentHash, artToken: b.artwork.token, artExpiresAt: b.artwork.expiresAt, inSeq: 0, stamps: { requested: now },
      state: "requested", outSeq: 0, createdAt: now, tracking: "", reason: "", ideas: "", hold: false, erasedAt: null };
    await ctx.api.store.add("netOrders", x, { key: keyOf("workshop", p.id, x.id) });
    await log(ctx, "shop.net.order", { order: x.id, state: "requested" });
    await host.ticket(ctx, { kind: "order", pairingId: p.id, id: x.id, title: `${qty} × ${x.title}`, now });
    await host.notifyOwner(ctx, { kind: "order", id: x.id, now });
    return { ok: true, body: { netOrderId: x.id, state: "requested" } };
  });
}

/** What the outbox keeps of an order (host.mjs send): its id, side, pairing and customer order. */
const refOf = (x) => ({ id: x.id, role: x.role, pairing: x.pairing, orderId: x.orderId });
/** A change made by the workshop: the new state is kept, then the signed message waits in the outbox. */
async function move(ctx, x, from, to, extra, body, now, guard = () => true) {
  let done = false, before = null;
  const y = await change(ctx, x, (z) => {
    if (!from.includes(z.state) || !guard(z)) return null;
    done = true;
    before = z;
    const seq = nextSeq(z, now);
    return { ...z, ...(typeof extra === "function" ? extra(z, seq) : extra), state: to, outSeq: seq, stamps: stamp(z, to, now), ...(ENDED.includes(to) ? { endedAt: now } : {}) };
  });
  if (!done) return { ok: false, reason: "state" };
  const kind = to === "accepted" || to === "refused" ? "answer" : `state-${to}`;
  const op = to === "accepted" || to === "refused" ? "order.answer" : "order.state";
  const sent = await host.send(ctx, { kind, ref: refOf(y), message: { op, body: { netOrderId: y.id, seq: y.outSeq, ...(typeof body === "function" ? body(y) : body) } }, now });
  if (!up(sent)) {
    // the shop did not take the message: the order goes back to what it was (nothing changed, nothing to tell), and the person can try again
    await change(ctx, y, (z) => (z.state === to && z.outSeq === y.outSeq ? before : null));
    return { ok: false, reason: "unavailable" };
  }
  await log(ctx, "shop.net.order", { order: y.id, state: to });
  host.flush(ctx);
  return { ok: true, order: y };
}
/**
 * May the workshop make (ship, deliver) this order? With the way of settling « paylink » only once its settlement is PAID (read back from the payment module by
 * the mode); « invoice » keeps its own rule (no wait). The mode is the settlement's, or the pairing's while the settlement is not open yet.
 */
export async function productionAllowed(ctx, x) { return (await production(ctx, x)) === "yes"; }
/** The same for the screens: "yes" | "unpaid" | "unavailable". */
export const productionOf = (ctx, x) => production(ctx, x);
/** The same, with the reason: "yes" | "unpaid" | "unavailable" (the pairing could not be read: the host does not answer, so nothing is made). */
async function production(ctx, x) {
  let mode = x?.settlement?.mode;
  if (mode === undefined) {
    const r = await host.pairingRead(ctx, { pairingId: x?.pairing });
    if (!up(r)) return "unavailable";
    mode = r.pairing?.settlementMode;
  }
  return mode !== "paylink" || x?.settlement?.state === "paid" ? "yes" : "unpaid";
}
/**
 * Accept in one click: no preview per order. Only while the design the order names is still VALIDATED here with the SAME key (a design sent again since then
 * names another key): else { ok: false, reason: "design" } and the order can only be refused.
 */
export async function accept(ctx, x, now = Date.now()) {
  const ready = await settleReady(ctx, x);
  if (ready !== true) return { ok: false, reason: ready === "unavailable" ? "unavailable" : "settle" };
  const still = await designState(ctx, x);
  if (still !== true) return { ok: false, reason: still === "unavailable" ? "unavailable" : "design" };
  // R-D1: the file behind the validated address is read again, with this order's token, and must be the very file the design was validated with
  const again = await artworkAgain(ctx, x, now);
  if (again === "unavailable") return { ok: false, reason: "artwork" };
  // R-D1b: the order's read token expired (the order waited too long): nothing says the file changed, so the order is NOT refused for that; it stays « requested »
  // and the person decides (the window says why it cannot be accepted any more and leads to « Refuse » with a reason of their own)
  if (again === "expired") return { ok: false, reason: "artworkExpired" };
  if (again !== "same") {
    const r = await refuse(ctx, x, { reason: "feasibility", ideas: ctx.t("designIdeaFileChanged") }, now);
    return { ok: false, reason: r.ok ? "designFile" : "state" };
  }
  const r = await move(ctx, x, ["requested"], "accepted", {}, { decision: "accepted" }, now);
  if (r.ok) await (await settleOf()).openFor(ctx, r.order, now);
  return r;
}
/** Is the design a workshop's order names still validated here, with the same key, for the same product, option and print zone? */
export async function designStill(ctx, x) { return (await designState(ctx, x)) === true; }
/** The same: true | false | "unavailable" (the host does not answer: nothing is concluded). */
async function designState(ctx, x) {
  if (x?.role !== "workshop") return false;
  const d = await (await designOf()).designFor(ctx, { id: x.pairing }, { id: String(x.designId ?? ""), key: String(x.designKey ?? "") }, { productId: x.productId, variantId: x.variantId });
  return d === "unavailable" ? d : Boolean(d);
}
/**
 * The design's visual read again at acceptance (R-D1: the path is in the key, its bytes are not): the order's own token, the pinned address, the same checks as the
 * first read (fetchArtwork). → "same" | "changed" (another file, or a token the shop no longer answers) | "unavailable" (the shop's site does not answer: try later)
 * | "expired" (the order's token is past its end, or within ARTWORK_EXPIRY_MARGIN_MS of it: the file is not read, nothing is said about its content)
 */
export async function artworkAgain(ctx, x, now = Date.now()) {
  const d = await (await designOf()).getWorkshopDesign(ctx, x.pairing, String(x.designId ?? ""));
  if (!d?.artwork?.contentHash || typeof x.artToken !== "string") return "changed";
  if (artworkExpired(x, now)) return "expired";
  // the pairing is read by the shop (host fetchArtwork): one that is not one of this shop's workshop pairings any more reads as « changed », as before
  const r = await fetchArtwork(ctx, { id: x.pairing }, { path: d.artwork.path, token: x.artToken, expiresAt: Number(x.artExpiresAt) || 0 }, now);
  if (!r.ok) return r.code === "unavailable" ? "unavailable" : "changed";
  return L.sameHash(r.contentHash, d.artwork.contentHash) ? "same" : "changed";
}
/** Room left for the two shops' clocks: a token this close to its end counts as expired (the shop that sells may already answer « unknown »). */
export const ARTWORK_EXPIRY_MARGIN_MS = 5 * L.MIN;
/** Is the read token of a workshop's order past its end (R-D1b)? Then the order can no longer be accepted, and it is not refused for a « changed » visual either. */
export const artworkExpired = (x, now = Date.now()) => x?.role === "workshop" && x.state === "requested" && (Number(x.artExpiresAt) || 0) - ARTWORK_EXPIRY_MARGIN_MS <= now;
/** The way of settling of the order's pairing is ready on this workshop (else nothing is accepted: the order waits). → true | false | "unavailable" (the host does not answer) */
async function settleReady(ctx, x) {
  const r = await host.pairingRead(ctx, { pairingId: x.pairing });   // the pairing as the workshop may know it: its role and its way of settling
  if (!up(r)) return "unavailable";
  return (await settleOf()).canTake(ctx, r.pairing);
}
/** The settlement hears what happened to the order (settlement.mjs forwards it while the gate is open, else the next pass). */
async function settleEvent(ctx, r, event, now) {
  if (r.ok && r.order?.settlement?.ref) await (await settleOf()).forward(ctx, r.order, event, now);
  return r;
}
/** A refusal needs a reason of the list AND at least one written idea of what can be done instead. → { ok } | { ok: false, errors: { reason?, ideas? } } */
export function refuse(ctx, x, { reason, ideas } = {}, now = Date.now()) {
  const errors = {};
  if (!REFUSAL_REASONS.includes(reason)) errors.reason = "reason";
  const text = L.clean(ideas, IDEAS_MAX, true);
  if (text.length < 3) errors.ideas = "ideas";
  if (Object.keys(errors).length) return Promise.resolve({ ok: false, errors });
  return move(ctx, x, ["requested"], "refused", { reason, ideas: text }, { decision: "refused", reason, ideas: text }, now).then((r) => settleEvent(ctx, r, "refused", now));
}
export async function ship(ctx, x, { tracking = "" } = {}, now = Date.now()) {
  const can = await production(ctx, x);
  if (can !== "yes") return { ok: false, reason: can };
  const t = L.clean(tracking, L.LIMITS.tracking);
  return move(ctx, x, ["accepted"], "shipped", { tracking: t }, { state: "shipped", tracking: t }, now).then((r) => settleEvent(ctx, r, "shipped", now));
}
export const deliver = async (ctx, x, now = Date.now()) => { const can = await production(ctx, x); return can !== "yes" ? { ok: false, reason: can } : move(ctx, x, ["accepted", "shipped"], "delivered", { deliveredAt: now }, { state: "delivered" }, now).then((r) => settleEvent(ctx, r, "delivered", now)); };

/** Keep (or stop keeping) a workshop's order for a dispute: a hold ends by itself DISPUTE_HOLD_MS later. */
export const setHold = (ctx, x, on, now = Date.now()) => change(ctx, x, (z) => (on === true ? { ...z, hold: true, holdAt: now, holdUntil: now + DISPUTE_HOLD_MS } : { ...z, hold: false, holdUntil: null }));

/** Erase the customer's name and address of one workshop's order, then tell the shop that sold (signed `erase.receipt`). → the order, or null when nothing changed. */
async function eraseDelivery(ctx, x, now) {
  const y = await change(ctx, x, (z) => (z.erasedAt || holdActive(z, now) ? null : { ...withoutCustom(z), delivery: { name: "", address: "", country: z.delivery?.country ?? "" }, erasedAt: now }));
  if (y?.erasedAt !== now) return null;
  // the details are gone whatever the host answers (an erasure is never undone); a receipt the shop does not take is not sent
  await host.send(ctx, { kind: "receipt", ref: refOf(y), message: { op: "erase.receipt", body: { netOrderId: y.id, erasedAt: now } }, now });
  await host.ticketErase(ctx, { netOrderId: y.id, now });   // the messages of the order go with its name and address, here and (signed) at the shop that sold
  return y;
}
/** A workshop's order without the customer's text (it goes with the name and address). */
const withoutCustom = (z) => { const { custom, ...rest } = z; return custom ? { ...rest, customErased: true } : rest; };
/**
 * The messages of an order were erased (desk.mjs, through desknet.mjs): on the workshop, the customer's text of that order goes too, at once, unless a dispute hold
 * is on (then it goes with the name and address when the hold ends: a dispute may be about the text itself). Idempotent. → true when a text was erased.
 */
export async function eraseCustom(ctx, netOrderId, pairingId = null, now = Date.now()) {
  for (const x of await listNetOrders(ctx)) {
    if (x.role !== "workshop" || x.id !== netOrderId || (pairingId && x.pairing !== pairingId) || !x.custom || holdActive(x, now)) continue;
    await change(ctx, x, (z) => (z.custom && !holdActive(z, now) ? withoutCustom(z) : null));
    return true;
  }
  return false;
}
/** `erase.request` on the workshop: the customer's details were erased at the shop that sold; erase them here now (or when the dispute hold ends). */
async function onEraseRequest(ctx, p, env, now) {
  if (p.role !== "supplier" || !isObj(env.body)) return no("refused", true);
  const x = await getNetOrder(ctx, "workshop", p.id, env.body.netOrderId);
  if (!x) return no("refused");
  if (!x.erasedAt) {
    await change(ctx, x, (z) => (z.eraseRequested ? null : { ...z, eraseRequested: true }));
    if (await eraseDelivery(ctx, { ...x, eraseRequested: true }, now)) { await log(ctx, "shop.net.erased", { orders: 1 }); host.flush(ctx); }
  }
  const y = await getNetOrder(ctx, "workshop", p.id, x.id);
  return { ok: true, body: { netOrderId: x.id, erased: Boolean(y?.erasedAt) } };
}

/**
 * The workshop's erasure: RETENTION days (setting `retentionDays`) after an order ended, unless it is kept for a dispute, the customer's name and address go; the
 * client is told by a signed `erase.receipt`. Bounded, safe to replay. → { erased }
 */
export async function runRetention(ctx, now = Date.now()) {
  const st = await host.settings(ctx);   // the setting retentionDays is the shop's (host settings): without it nothing is erased in this pass (the next one tries again)
  if (!up(st) || !Number.isSafeInteger(st.retentionDays)) return { erased: 0 };
  const delay = st.retentionDays * L.DAY;
  let erased = 0;
  for (const x of await listNetOrders(ctx)) {
    if (erased >= L.LIMITS.erasePerPass) break;
    if (x.role !== "workshop" || x.erasedAt || holdActive(x, now)) continue;
    const ended = ["refused", "delivered", "cancelled"].includes(x.state) && Number(x.endedAt ?? x.deliveredAt ?? now) + delay <= now;
    const tooOld = Number(x.createdAt) + NET_MAX_KEEP_MS <= now;   // an order that never ends: its details go anyway
    if (!ended && !tooOld && !x.eraseRequested) continue;
    if (await eraseDelivery(ctx, x, now)) erased++;
  }
  if (erased) { await log(ctx, "shop.net.erased", { orders: erased }); host.flush(ctx); }
  return { erased };
}
const countOf = async (ctx, kind) => { try { return (await listNetOrders(ctx)).filter((x) => todoOf(x) === kind).length; } catch { return 0; } };
/** Orders a workshop can accept in one click (right network.orders). */
export const toAcceptCount = (ctx) => countOf(ctx, "accept");
export const toShipCount = (ctx) => countOf(ctx, "ship");
/** The workshop's dashboard task « Orders to make »: an order to accept or to ship (each order once). */
/** (paylink) A payment to redo is a step to make the order: it is counted here too. The shop that sells finds « Pay » in « To do by you » (the core allows 6 tasks). */
export async function toMakeCount(ctx) { try { return (await listNetOrders(ctx)).filter((x) => ["accept", "ship", "redo"].includes(todoOf(x))).length; } catch { return 0; } }
export const _test = { orderBody, customOf };

// ── The workshop's orders as the files of the shop may know them (contract shop.workshop, T-088 T4-1) ─────────
/** The ONE next step of the workshop on an order, its button and where it leads: the order's window, or the module that makes payment links (« Payment to redo »). */
const TODO_LABEL = { accept: "netAccept", ship: "netShip", redo: "netPaymentRedo" };
const todoLink = (x, kind) => (kind === "redo" ? { href: `/admin/instances/${x.settlement?.provider ?? ""}`, dialog: false } : { href: `?no=${x._row}`, dialog: true });
/** A network order this workshop received, as the messaging may know it (desknet.mjs order): { open, held, title, pairingId, frieze, todo } or null. Nothing personal. */
export async function orderRef(ctx, netOrderId) {
  const x = (await listNetOrders(ctx)).find((y) => y.role === "workshop" && y.id === netOrderId) ?? null;
  if (!x) return null;
  const kind = todoOf(x);
  const todo = kind && TODO_LABEL[kind] ? { label: TODO_LABEL[kind], ...todoLink(x, kind) } : null;
  return { open: !ENDED.includes(x.state), held: holdActive(x), title: String(x.title ?? ""), pairingId: x.pairing, frieze: stepsOf(x), todo };
}
/** The network orders this workshop received, most recent first, as a « problem » ticket may name them: [{ id, pairingId, label, createdAt }]. */
export async function orderRefs(ctx) {
  return (await listNetOrders(ctx)).filter((x) => x.role === "workshop").map((x) => ({ id: x.id, pairingId: x.pairing, label: `${x.qty} × ${x.title ?? ""}`, createdAt: Number(x.createdAt) || 0 }));
}
export { eraseDelivery, onEraseRequest, onOrder };
