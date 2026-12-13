// Shop (beta): HOW TWO PAIRED SHOPS SETTLE A NETWORK ORDER, through ANY module that offers the service "shop.settlement" (contract v1, fixed once: README,
// "Settlement between shops"). The shop knows no mode module by name and never imports one: it only calls the service, and it offers "shop.settlement.consumer"
// so that a mode module can say that one of its settlements changed (`notify`) and ask whether it may change one now (`check`).
//
// The contract, version 1 (every method gets one object and answers one object; nothing throws):
//   describe()                              → { mode, name { en, fr }, ready, testOnly, sandbox, conditions { en, fr } }
//   open({ netOrder, quote, role })         → { ok: true, ref, state, action?: { label, href } } | { ok: false, reason }   (the same netOrder.id again: the same ref)
//   status({ ref })                         → { ok: true, ref, state, totalCents, currency, action?: { label, href } } | { ok: false, reason: "unknown" }
//   onEvent({ ref, event })                 → { ok: true, state } | { ok: false, reason }        event: shipped | delivered | refused | cancelled
//   cancel({ ref })                         → { ok: true, state } | { ok: false, reason }
//   states: due | pending | paid | held | released | cancelled | failed
// The AMOUNT always comes from the frozen quote this shop stored when the order arrived (netcatalog.mjs: its digest was kept when the quote was issued), checked
// again here against that digest before every `open`: never from the other shop, never from a browser, never from an argument of a screen. The mode module computes
// the total from the quote it receives (unit price × quantity, plus the quote's own shipping for the order's zone) and takes no amount from anywhere else.
// And the other way (N9-2): every total a mode answers (`status`, read right after `open` and on every refresh) is compared with the total computed HERE from that
// digest-checked quote before any state changes; a different total changes nothing, is counted on the order (`settleMismatch`) and written in the journal.
//
// In this beta the shop opens a settlement on the WORKSHOP (`role: "workshop"`), when a network order is accepted (in one click: its design was validated before the sale).
// `role: "client"` is reserved for a mode where the shop that sells acts itself (a payment link); a mode with nothing to do for a role answers { ok: false, reason: "role" }.
// The shop that sells needs no mode module: the workshop tells it each state by a signed message (`order.settle`), which it keeps on its own network order.
//
// Kill switches: a paused shop or a suspended pairing opens nothing, forwards no event, refuses `check` and applies no `notify`; what waits is done by the next pass
// of the task `netOrders` once both are open again. A mode that is not installed or not ready: the workshop takes no new order and accepts none on that pairing
// (netorder.mjs), and the tab "Paired shops" shows the state with the way to fix it (pairadmin.mjs).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const NP = await import(`./netprice.mjs${v}`);
const Ship = await import(`./shipping.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const orders = () => import(`./netorder.mjs${v}`);   // read when needed: netorder.mjs reaches this file the same way
const catalog = () => import(`./netcatalog.mjs${v}`);

export const SERVICE = "shop.settlement";
export const CONSUMER = "shop.settlement.consumer";
export const STATES = ["due", "pending", "paid", "held", "released", "cancelled", "failed"];
export const FINAL = ["paid", "released", "cancelled", "failed"];
export const EVENTS = ["shipped", "delivered", "refused", "cancelled"];
export const ROLES = ["workshop", "client"];
const REF = /^[A-Za-z0-9_-]{8,80}$/;
const MODE = /^[a-z][a-z0-9-]{1,30}$/;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const text = (x, max) => (typeof x === "string" ? L.clean(x, max) : "");
const log = (ctx, action, data) => ctx.api.log?.write?.(data ? { action, data } : { action });

// ── Pure: what a mode module answers ─────────────────────────────────────────────────────────────────────────
/** `describe()` read with bounds, or null when it does not hold (a module that answers anything else is not a mode the shop can use). */
/** Why a mode is not ready, when it says it (`describe().blocked`): each has its own reason and its own way to fix it on the screens. */
export const BLOCKED = ["live", "setup"];
export function describeOf(x) {
  if (!isObj(x) || !MODE.test(String(x.mode)) || typeof x.ready !== "boolean" || typeof x.testOnly !== "boolean" || typeof x.sandbox !== "boolean") return null;
  const pair = (y, max) => (isObj(y) && text(y.en, max) && text(y.fr, max) ? { en: text(y.en, max), fr: text(y.fr, max) } : null);
  const name = pair(x.name, 60), conditions = pair(x.conditions, 200);
  // `blocked` (optional, v1-compatible): why a mode that is not ready is not, in one known word: "live" (a payment module is in real-payment mode) or "setup" (unfinished)
  const blocked = !x.ready && BLOCKED.includes(x.blocked) ? { blocked: x.blocked } : {};
  return name && conditions ? { mode: x.mode, name, ready: x.ready, testOnly: x.testOnly, sandbox: x.sandbox, conditions, ...blocked } : null;
}
/** An action of a mode (a label and an https address, or a relative one of this site), or null. */
export function actionOf(a) {
  if (!isObj(a)) return null;
  const label = text(a.label, 60), href = String(a.href ?? "");
  let okHref = href.length <= 500 && /^\/[A-Za-z0-9/_?=&.-]{0,300}$/.test(href) && !href.startsWith("//");
  if (!okHref && href.length <= 500) { try { const u = new URL(href); okHref = u.protocol === "https:" && !u.username && !u.password; } catch { okHref = false; } }
  return label && okHref ? { label, href } : null;
}
/** An answer of `open`: a ref, a known state, an optional action. */
export function openAnswerOf(x) {
  if (!isObj(x) || x.ok !== true || !REF.test(String(x.ref)) || !STATES.includes(x.state)) return null;
  const action = actionOf(x.action);
  return { ref: x.ref, state: x.state, ...(action ? { action } : {}) };
}
/** An answer of `status`: the ref asked, a known state, a whole amount and a currency, an optional action (a mode that gives a new payment page, for example). */
export function statusAnswerOf(x, ref) {
  if (!(isObj(x) && x.ok === true && x.ref === ref && STATES.includes(x.state) && Number.isSafeInteger(x.totalCents) && /^[A-Z]{3}$/.test(String(x.currency)))) return null;
  const action = actionOf(x.action);
  return { state: x.state, totalCents: x.totalCents, currency: x.currency, ...(action ? { action } : {}) };
}
/** The total a mode must compute from a quote (pure, the same rule for every mode): unit price × quantity + the quote's shipping for the order's zone. Null when it cannot. */
export function totalOf(quote, { qty, shipZone }) {
  const b = NP.quoteBody(quote);
  if (!b || !Number.isSafeInteger(qty) || qty < 1 || !Ship.ZONES.includes(shipZone)) return null;
  const ship = b.shipCents[shipZone];
  return ship === null ? null : b.unitCents * qty + ship;
}

// ── The mode modules installed on this site ─────────────────────────────────────────────────────────────────
/** Every mode module installed: [{ id, mode, name, ready }] (a provider that does not answer `describe` correctly is left out). Never throws. */
export async function modes(ctx) {
  let list = [];
  try { list = await ctx.api.services.providers(SERVICE); } catch { return []; }
  const out = [];
  for (const p of list.slice(0, 10)) {
    let d = null;
    try { const r = await ctx.api.services.call(SERVICE, "describe", {}, { provider: p.id }); d = r.ok ? describeOf(r.value) : null; } catch { d = null; }
    if (d) out.push({ id: String(p.id), mode: d.mode, name: d.name, ready: d.ready, testOnly: d.testOnly, ...(d.blocked ? { blocked: d.blocked } : {}) });
  }
  return out;
}
/** The state of one mode on this site: "ready" (a module offers it and is ready), "notReady" (installed, not ready: the module's own page says why) or "missing". */
export async function modeState(ctx, mode, list = null) {
  const all = (list ?? (await modes(ctx))).filter((m) => m.mode === mode);
  if (all.some((m) => m.ready)) return { state: "ready", provider: all.find((m) => m.ready) };
  return all.length ? { state: "notReady", provider: all[0] } : { state: "missing", provider: null };
}
/** Can this workshop take an order of pairing `p` now? Only when the mode the other shop chose is ready here. */
export async function canTake(ctx, p) {
  if (p?.role !== "supplier" || !MODE.test(String(p.settlementMode ?? ""))) return false;
  return (await modeState(ctx, p.settlementMode)).state === "ready";
}

// ── The kill switches ──────────────────────────────────────────────────────────────────────────────────────────
/** A settlement moves only while the shop is not paused AND its pairing is paired (not suspended by either shop, not ended). */
export async function gateOpen(ctx, pairingId) {
  const p = await Pair.getPairing(ctx, pairingId);
  if (!p || p.state !== "paired") return false;
  return (await Pair.gateFor(ctx, p, "order.settle")).open === true;
}

/** The workshop's product of this order is still offered to other shops (its « For other shops » off is its pause). */
export async function productOpen(ctx, x) {
  const p = x?.productId ? await D.getProduct(ctx, x.productId) : null;
  return Boolean(p && (await catalog()).offeredOf(p));
}

// ── The frozen quote, checked again ────────────────────────────────────────────────────────────────────────────
/**
 * The quote of a workshop's network order, checked against the DIGEST this shop kept when it issued it (collection `netQuotes`): same id, same pairing, same content.
 * Anything changed since (an amount edited in the stored order, another quote) refuses: null.
 */
export async function frozenQuote(ctx, x) {
  const b = NP.quoteBody(x?.quote);
  if (!b || b.quoteId !== x.quoteId || b.workshop !== x.pairing || b.productId !== x.productId || b.variantId !== x.variantId) return null;
  const r = await ctx.api.store.getByKey("netQuotes", b.quoteId);
  const digest = String(r?.data?.digest ?? "");
  if (r?.data?.pairing !== x.pairing || !/^[0-9a-f]{64}$/.test(digest) || Net.digestOf(b) !== digest) return null;
  return b;
}

// ── The workshop opens and follows a settlement ────────────────────────────────────────────────────────────────
const shipZoneOf = (b, country) => (Ship.isCountry(country) ? Ship.zoneOf({ homeCountry: b.shipFrom }, country) : null);
/** What the mode module reads of a network order: ids, quantity, title, the zone of the delivery (never the customer's name or address). */
export function netOrderFor(x, b, peerName) {
  return { id: x.id, number: String(x.id).slice(0, 8).toUpperCase(), pairingId: x.pairing, peerName: text(peerName, 80), title: text(x.title, 120), qty: x.qty, shipZone: shipZoneOf(b, x.delivery?.country), createdAt: Number(x.createdAt) || 0 };
}

/**
 * The total a settlement must have (N9-2): computed HERE from the frozen quote, checked again against its digest, and the delivery zone kept when the settlement
 * was opened. Null when the quote does not hold any more (then nothing is applied).
 */
export async function expectedOf(ctx, x, zone = x?.settlement?.zone) {
  const b = await frozenQuote(ctx, x);
  const z = zone ?? (b ? shipZoneOf(b, x?.delivery?.country) : null);   // a settlement opened before its zone was kept: the zone of the delivery
  const total = b && z ? totalOf(b, { qty: x.qty, shipZone: z }) : null;
  return total === null ? null : { totalCents: total, currency: b.currency };
}
/** A total read from a mode is the expected one? A different one is refused (nothing changes), counted on the order and in the journal. */
async function sameTotal(ctx, x, s, expected) {
  if (expected && s.totalCents === expected.totalCents && s.currency === expected.currency) return true;
  const N = await orders();
  await N.changeOrder(ctx, x, (z) => ({ ...z, settleMismatch: (Number(z.settleMismatch) || 0) + 1 }));
  await log(ctx, "shop.net.order", { order: x.id, state: "settle_mismatch" });
  return false;
}

/**
 * Open the settlement of a workshop's accepted order (idempotent: an order that has its ref keeps it). Refused, and kept for a later pass, while the shop is paused,
 * the pairing is not paired, or the mode is not ready. → { ok: true, ref, state } | { ok: false, reason: "closed" | "mode" | "quote" | "refused" }
 */
export async function openFor(ctx, x, now = Date.now()) {
  if (x?.role !== "workshop" || !["accepted", "shipped", "delivered"].includes(x.state)) return { ok: false, reason: "refused" };
  if (x.settlement?.ref) return { ok: true, ref: x.settlement.ref, state: x.settlement.state };
  if (!(await gateOpen(ctx, x.pairing)) || !(await productOpen(ctx, x))) return { ok: false, reason: "closed" };
  const p = await Pair.getPairing(ctx, x.pairing);
  const m = await modeState(ctx, p.settlementMode);
  if (m.state !== "ready") return { ok: false, reason: "mode" };
  const b = await frozenQuote(ctx, x);
  if (!b) { await log(ctx, "shop.net.order", { order: x.id, state: "settle_quote" }); return { ok: false, reason: "quote" }; }
  const netOrder = netOrderFor(x, b, p.peerName);
  const r = await ctx.api.services.call(SERVICE, "open", { netOrder, quote: b, role: "workshop" }, { provider: m.provider.id });
  const a = r.ok ? openAnswerOf(r.value) : null;
  if (!a) return { ok: false, reason: "refused" };
  // N9-2: what the mode opened is read back at once and its total compared with the frozen quote's; a different total keeps nothing and cancels it at the mode
  const st = await ctx.api.services.call(SERVICE, "status", { ref: a.ref }, { provider: m.provider.id });
  const s = st.ok ? statusAnswerOf(st.value, a.ref) : null;
  if (!s || !(await sameTotal(ctx, x, s, await expectedOf(ctx, x, netOrder.shipZone)))) {
    await ctx.api.services.call(SERVICE, "cancel", { ref: a.ref }, { provider: m.provider.id });
    return { ok: false, reason: "mismatch" };
  }
  const action = a.state === "pending" ? (s.action ?? a.action ?? null) : null;
  const N = await orders();
  const y = await N.changeOrder(ctx, x, (z) => (z.settlement?.ref ? null : { ...z, settlement: { mode: p.settlementMode, provider: m.provider.id, ref: a.ref, state: a.state, zone: netOrder.shipZone, ...(action ? { action } : {}), at: now } }));
  if (y?.settlement?.ref !== a.ref) return { ok: true, ref: y?.settlement?.ref ?? a.ref, state: y?.settlement?.state ?? a.state };
  if (!(await ctx.api.store.getByKey("netSettleRefs", a.ref))) await ctx.api.store.add("netSettleRefs", { pairing: x.pairing, netOrderId: x.id }, { key: a.ref });
  await log(ctx, "shop.net.order", { order: x.id, state: `settle_${a.state}` });
  await tell(ctx, y, now);
  return { ok: true, ref: a.ref, state: a.state };
}

/** An event of the order (shipped, delivered, refused, cancelled) goes to the mode module, only while the gate is open; else the next pass sends it. */
export async function forward(ctx, x, event, now = Date.now()) {
  if (!EVENTS.includes(event) || x?.role !== "workshop" || !x.settlement?.ref) return { ok: false, reason: "none" };
  const N = await orders();
  const mark = (done) => N.changeOrder(ctx, x, (z) => ({ ...z, settlement: { ...z.settlement, events: { ...(z.settlement?.events ?? {}), [event]: done } } }));
  if (!(await gateOpen(ctx, x.pairing))) { await mark(false); return { ok: false, reason: "closed" }; }
  const r = await ctx.api.services.call(SERVICE, "onEvent", { ref: x.settlement.ref, event }, { provider: x.settlement.provider });
  if (!r.ok || r.value?.ok !== true) { await mark(false); return { ok: false, reason: "unavailable" }; }
  await mark(true);
  await refresh(ctx, await N.getNetOrder(ctx, "workshop", x.pairing, x.id), now);
  return { ok: true };
}

/** Read the state back from the mode module (a `notify` carries nothing but the ref) and, when it changed, keep it and tell the shop that sells. */
export async function refresh(ctx, x, now = Date.now()) {
  if (!x?.settlement?.ref || !(await gateOpen(ctx, x.pairing))) return { ok: false, reason: "closed" };
  const r = await ctx.api.services.call(SERVICE, "status", { ref: x.settlement.ref }, { provider: x.settlement.provider });
  const s = r.ok ? statusAnswerOf(r.value, x.settlement.ref) : null;
  if (!s) return { ok: false, reason: "unavailable" };
  // N9-2: the total the mode says is compared with the frozen quote's (digest checked again) BEFORE anything changes; a different one changes nothing
  if (!(await sameTotal(ctx, x, s, await expectedOf(ctx, x)))) return { ok: false, reason: "mismatch" };
  const action = s.state === "pending" ? (s.action ?? null) : null;
  if (s.state === x.settlement.state && (action?.href ?? "") === (x.settlement.action?.href ?? "")) return { ok: true, state: s.state };
  const N = await orders();
  const y = await N.changeOrder(ctx, x, (z) => { const { action: _old, ...rest } = z.settlement ?? {}; return { ...z, settlement: { ...rest, state: s.state, ...(action ? { action } : {}), at: now }, ...(s.state === "paid" && z.settlement?.state !== "paid" ? { stamps: { ...(z.stamps ?? {}), paid: now } } : {}) }; });
  await log(ctx, "shop.net.order", { order: x.id, state: `settle_${s.state}` });
  await tell(ctx, y, now);
  return { ok: true, state: s.state };
}
/** The shop that sells learns the state by a signed `order.settle` (through the outbox, its own seq). */
async function tell(ctx, y, now) {
  const N = await orders();
  await N.queueSettle(ctx, y, { mode: y.settlement.mode, state: y.settlement.state, ...(y.settlement.action ? { action: y.settlement.action } : {}) }, now);
}

/** One pass (task `netOrders`): open what was accepted while the gate or the mode was closed, send the events that waited, read the states back. Bounded. */
export async function sync(ctx, now = Date.now()) {
  const out = { opened: 0, refreshed: 0 };
  try {
    const N = await orders();
    let n = 0;
    for (const x of await N.listNetOrders(ctx)) {
      if (x.role !== "workshop" || n >= 50) continue;
      if (!x.settlement?.ref) { if (["accepted", "shipped", "delivered"].includes(x.state) && !(Number(x.settleMismatch) > 0)) { n++; if ((await openFor(ctx, x, now)).ok) out.opened++; } continue; }   // a total that did not match is not opened again by the pass
      if (FINAL.includes(x.settlement.state) && !Object.values(x.settlement.events ?? {}).includes(false)) continue;
      n++;
      for (const [event, done] of Object.entries(x.settlement.events ?? {})) if (done === false) await forward(ctx, x, event, now);
      if ((await refresh(ctx, await N.getNetOrder(ctx, "workshop", x.pairing, x.id), now)).ok) out.refreshed++;
    }
  } catch { /* the next pass tries again */ }
  return out;
}

// ── The service this shop offers to the mode modules ───────────────────────────────────────────────────────────
async function byRef(ctx, ref) {
  if (!REF.test(String(ref ?? ""))) return null;
  const r = await ctx.api.store.getByKey("netSettleRefs", ref);
  if (!r?.data) return null;
  const x = await (await orders()).getNetOrder(ctx, "workshop", r.data.pairing, r.data.netOrderId);
  return x?.settlement?.ref === ref ? x : null;
}
export const consumer = {
  /** May the mode module change this settlement now (a person clicked "Mark as paid")? Only while the shop is open and the pairing paired. `productOpen`: the workshop's product is still offered. → { ok, open, productOpen } */
  async check(ctx, args) {
    const x = await byRef(ctx, args?.ref);
    if (!x) return { ok: false, reason: "unknown" };
    return { ok: true, open: await gateOpen(ctx, x.pairing), productOpen: await productOpen(ctx, x) };
  },
  /** A settlement changed in the mode module: its state is READ BACK through `status` (never taken from this call), then the shop that sells is told. */
  async notify(ctx, args) {
    const x = await byRef(ctx, args?.ref);
    if (!x) return { ok: false, reason: "unknown" };
    const r = await refresh(ctx, x);
    return r.ok ? { ok: true, state: r.state } : { ok: false, reason: r.reason };
  },
};
