// Payment link between shops (beta, TEST MODE ONLY): the service "shop.settlement" v1 (contract: modules/shop/README.md, "Settlement between shops"), mode "paylink".
// The workshop's OWN payment module (any module that offers "payment.provider" v1) makes a payment page for each network order; the shop that sells pays on it.
// This module never reads, asks for or keeps a key: the payment module keeps its own, and says through `describe()` whether it is in test mode.
//
// Rules, each one checked on EVERY call (never only at start):
//  - Test mode only. When any payment module installed on this site says it is in real-payment mode, or reports a real-money key (its own detector, lib.mjs
//    providerView), this mode is not ready, `open` refuses with the fixed answer TEST_ONLY, and no payment is read back from any module.
//  - The amount comes from the frozen quote only (lib.mjs amountOf), never from an argument.
//  - « Paid » only after the payment is READ BACK from the payment module (`getStatus`), with the same amount and currency. A browser coming back, a message of
//    the other shop or an argument of a call never says paid. Confirming twice is one confirmation.
//  - A refusal, a cancellation, a kill switch (paused shop, suspended pairing, product no longer offered) cuts the open link; an unpaid link ends after EXPIRY_MS.
//
// Storage (this module's own store): `paylinks`, key `o|<netOrderId>` (one line per network order) and `paylinkRefs`, key `<ref>` (the line of a ref).
// What is never written anywhere (store, journal, answer): a key. The payment page's address is kept on the line and given only as the « Pay » action.
import { randomBytes } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);

const log = (ctx, action, data) => ctx.api.log?.write?.(data ? { action, data } : { action });
const newRef = () => { for (;;) { const s = randomBytes(18).toString("base64url"); if (/^[A-Za-z0-9]/.test(s)) return s; } };
const lineKey = (id) => `o|${id}`;
const strip = ({ _row, ...x }) => x;

// ── The payment modules of this site ──────────────────────────────────────────────────────────────────────────
/** Every payment module installed, as this mode reads it: { live (any one is live), list [{ id, name, live, ready }] }. Never throws. */
export async function providers(ctx) {
  let list = [];
  try { list = await ctx.api.services.providers(L.PROVIDER); } catch { return { live: false, list: [] }; }
  const out = [];
  for (const p of list.slice(0, 10)) {
    let r = null;
    try { r = await ctx.api.services.call(L.PROVIDER, "describe", {}, { provider: p.id }); } catch { r = null; }
    out.push(r?.ok && r.value && typeof r.value === "object" ? L.providerView(p.id, r.value) : { id: String(p.id), name: L.clean(p.name, 60), live: false, ready: false });
  }
  return { live: out.some((x) => x.live), list: out };
}
/** The payment module this mode uses now: the first ready one in test mode (by id), or the one asked. Null provider while any module is live. */
export async function pick(ctx, wanted = null) {
  const s = await providers(ctx);
  if (s.live) return { ...s, provider: null };
  const ready = s.list.filter((x) => x.ready).sort((a, b) => a.id.localeCompare(b.id));
  return { ...s, provider: (wanted ? ready.find((x) => x.id === wanted) : ready[0]) ?? null };
}

export async function describe(ctx) {
  const s = await pick(ctx);
  return {
    mode: L.MODE, name: { en: "Payment link (test)", fr: "Lien de paiement (test)" }, ready: !s.live && s.provider !== null, testOnly: true, sandbox: true,
    ...(s.live ? { blocked: "live" } : s.provider === null ? { blocked: "setup" } : {}),   // why it is not ready: the Shop says each with its own way to fix it
    conditions: { en: "Test mode only in this beta. No real payment is taken.", fr: "Mode test seulement dans cette bêta. Aucun vrai paiement n'est pris." },
  };
}
const refusal = () => ({ ok: false, reason: "testOnly", message: L.TEST_ONLY });

// ── Lines ───────────────────────────────────────────────────────────────────────────────────────────────────
async function lineOfRef(ctx, ref) {
  if (!L.REF.test(String(ref ?? ""))) return null;
  const r = await ctx.api.store.getByKey("paylinkRefs", ref);
  const line = r?.data ? await ctx.api.store.getByKey("paylinks", lineKey(r.data.netOrderId)) : null;
  return line?.data?.ref === ref ? { ...line.data, _row: line.id } : null;
}
export async function lineOfRow(ctx, rowId) {
  if (typeof rowId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(rowId)) return null;
  const r = await ctx.api.store.get(rowId);
  if (r?.data?.kind !== "order") return null;
  const again = await ctx.api.store.getByKey("paylinks", lineKey(r.data.netOrderId));
  return again?.id === r.id ? { ...again.data, _row: again.id } : null;   // a row of THIS collection, never another one with look-alike fields
}
/** One change of one line at a time. `fn` returns the new line or null to leave it. → the line as it is after */
function changeLine(ctx, line, fn) {
  return L.withLock(`${ctx.instance.key}|line|${line._row}`, async () => {
    const r = await ctx.api.store.get(line._row);
    if (!r?.data) return null;
    const next = fn({ ...r.data, _row: r.id });
    if (!next) return { ...r.data, _row: r.id };
    await ctx.api.store.update(r.id, strip(next));
    return { ...next, _row: r.id };
  });
}
export async function listLines(ctx) {
  const out = [];
  let cursor = null;
  do { const p = await ctx.api.store.page("paylinks", { order: "desc", limit: 500, cursor }); for (const r of p.items) out.push({ ...r.data, _row: r.id }); cursor = p.next; } while (cursor && out.length < 5000);
  return out;
}
const answerOf = (l) => ({ ok: true, ref: l.ref, state: l.state, ...(l.state === "pending" && l.checkoutUrl ? { action: { label: "Pay", href: l.checkoutUrl } } : {}) });

// ── The payment page ────────────────────────────────────────────────────────────────────────────────────────
/** The address the payment module sends the person back to: a page of this module that says the payment is being checked. It never changes a state. */
const returnUrlOf = (ctx) => `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/m/${ctx.instance.key}/back`;
/** Ask the payment module for one payment page. → { ok: true, providerRef, url } | { ok: false } */
async function checkout(ctx, providerId, { orderId, number, attempt, totalCents, currency }, hosts = [], live = true) {
  let r;
  try {
    r = await ctx.api.services.call(L.PROVIDER, "createCheckout", {
      idempotencyKey: `paylink:${orderId}:${attempt}`, amount: totalCents, currency, description: `${number}`.slice(0, 120), returnUrl: returnUrlOf(ctx), metadata: { orderId }, locale: ctx.locale,
    }, { provider: providerId });
  } catch { return { ok: false }; }
  const c = r?.ok ? r.value : null;
  // P-1: only on the hosts the payment module declares (when it declares some); P-1b: out of test mode, a module that declares none is refused
  const url = c?.ok ? L.httpsUrl(c.checkoutUrl, hosts, { requireHosts: live !== false }) : "";
  return url && L.PROVIDER_REF.test(String(c.providerRef ?? "")) ? { ok: true, providerRef: c.providerRef, url } : { ok: false };
}

/**
 * `open({ netOrder, quote, role })` on the WORKSHOP: a payment page at this site's own payment module, for the amount computed HERE from the quote (unit price ×
 * quantity + the quote's shipping for the order's zone); any other number of the arguments is ignored. The same order again answers the same ref.
 * → { ok: true, ref, state: "pending", action: { label: "Pay", href } } | { ok: false, reason: "role" | "invalid" | "testOnly" | "notReady" | "unavailable" }
 */
export async function open(ctx, args, now = Date.now()) {
  if (args?.role !== "workshop") return { ok: false, reason: "role" };
  const order = L.orderOf(args?.netOrder), quote = L.quoteOf(args?.quote);
  if (!order || !quote) return { ok: false, reason: "invalid" };
  const a = L.amountOf(quote, order);
  if (!a) return { ok: false, reason: "invalid" };
  const s = await pick(ctx);
  if (s.live) { await log(ctx, "settle.paylink.refused", { order: order.number }); return refusal(); }
  return L.withLock(`${ctx.instance.key}|open|${order.id}`, async () => {
    const known = await ctx.api.store.getByKey("paylinks", lineKey(order.id));
    if (known?.data) return answerOf(known.data);
    if (!s.provider) return { ok: false, reason: "notReady" };
    const c = await checkout(ctx, s.provider.id, { orderId: order.id, number: order.number, attempt: 1, ...a }, s.provider.hosts, s.provider.live);
    if (!c.ok) return { ok: false, reason: "unavailable" };
    const ref = newRef();
    const line = {
      kind: "order", ref, netOrderId: order.id, number: order.number, pairingId: order.pairingId, peerName: order.peerName, title: order.title, qty: order.qty, quoteId: quote.quoteId,
      totalCents: a.totalCents, currency: a.currency, providerId: s.provider.id, providerRef: c.providerRef, checkoutUrl: c.url, attempt: 1, openedAt: now, state: "pending",
      paidAt: null, endedAt: null, cause: null, late: false, giveBack: false, mismatch: 0,
    };
    await ctx.api.store.add("paylinks", line, { key: lineKey(order.id) });
    await ctx.api.store.add("paylinkRefs", { netOrderId: order.id }, { key: ref });
    await log(ctx, "settle.paylink.opened", { order: order.number });
    return answerOf(line);
  });
}

/** Is the payment of a line that was cut still read (money that arrives anyway is shown, never kept quietly)? */
const watched = (l, now) => l.state === "pending" || (["cancelled", "failed"].includes(l.state) && !l.late && l.providerRef && now - Number(l.openedAt) < L.LATE_WATCH_MS);

/**
 * Read the payment back from the payment module and apply it. The ONLY way a line becomes paid. Refused (nothing read, nothing changed) while any payment module
 * is live. A paid answer with another amount or currency changes nothing and is counted. → the line after
 */
export async function reread(ctx, l, now = Date.now()) {
  if (!watched(l, now)) return l;
  const s = await providers(ctx);
  if (s.live) { await log(ctx, "settle.paylink.refused", { order: l.number }); return l; }
  let r = null;
  try { r = await ctx.api.services.call(L.PROVIDER, "getStatus", { providerRef: l.providerRef }, { provider: l.providerId }); } catch { r = null; }
  const p = r?.ok && r.value?.ok === true ? r.value : null;
  if (p?.state === "paid") {
    if (p.amount !== l.totalCents || p.currency !== l.currency) {
      const y = await changeLine(ctx, l, (z) => ({ ...z, mismatch: (Number(z.mismatch) || 0) + 1 }));
      await log(ctx, "settle.paylink.mismatch", { order: l.number });
      return y ?? l;
    }
    let event = null;
    const y = await changeLine(ctx, l, (z) => {
      if (z.state === "pending") { event = "paid"; return { ...z, state: "paid", paidAt: now }; }
      if (["cancelled", "failed"].includes(z.state) && !z.late) { event = "late"; return { ...z, state: "held", late: true, giveBack: true }; }   // money on a cut link: held, to give back
      return null;   // already paid: one confirmation only
    });
    if (event) await log(ctx, `settle.paylink.${event}`, { order: l.number });
    return y ?? l;
  }
  const gone = ["failed", "canceled", "expired"].includes(p?.state);
  if (l.state === "pending" && (gone || now - Number(l.openedAt) >= L.EXPIRY_MS)) return endLine(ctx, l, "failed", gone ? "provider" : "expired", now);
  return l;
}
/** Cut a line that is still pending: « cancelled » (refused, cancelled, a kill switch) or « failed » (expired). A paid line is never cut. → the line after */
async function endLine(ctx, l, state, cause, now) {
  let done = false;
  const y = await changeLine(ctx, l, (z) => {
    if (z.state !== "pending") return null;
    done = true;
    return { ...z, state, cause, endedAt: now };
  });
  if (done) await log(ctx, state === "failed" ? "settle.paylink.failed" : "settle.paylink.cancelled", { order: l.number });
  return y ?? l;
}

export async function status(ctx, args, now = Date.now()) {
  const l0 = await lineOfRef(ctx, args?.ref);
  if (!l0) return { ok: false, reason: "unknown" };
  const l = await reread(ctx, l0, now);   // never from an argument: the payment module says the state
  return { ...answerOf(l), totalCents: l.totalCents, currency: l.currency };
}

/** Shipped and delivered change nothing here; a refusal or a cancellation cuts the link (see `cancel`). */
export async function onEvent(ctx, args, now = Date.now()) {
  const l = await lineOfRef(ctx, args?.ref);
  if (!l) return { ok: false, reason: "unknown" };
  if (!L.EVENTS.includes(args?.event)) return { ok: false, reason: "event" };
  if (args.event === "refused" || args.event === "cancelled") return cancelLine(ctx, l, "order", now);
  return { ok: true, state: l.state };
}
export async function cancel(ctx, args, now = Date.now()) {
  const l = await lineOfRef(ctx, args?.ref);
  return l ? cancelLine(ctx, l, "order", now) : { ok: false, reason: "unknown" };
}
/** The order ends: a pending link is cut; a paid (or held) one keeps its state and is shown « To give back » (a person gives it back in the payment module). */
async function cancelLine(ctx, l, cause, now) {
  if (l.state === "paid" || l.state === "held") {
    const y = await changeLine(ctx, l, (z) => (z.giveBack ? null : { ...z, giveBack: true }));
    return { ok: true, state: y?.state ?? "paid" };
  }
  if (l.state === "failed") {
    const y = await changeLine(ctx, l, (z) => (z.state === "failed" ? { ...z, state: "cancelled", cause, endedAt: now } : null));
    return { ok: true, state: y?.state ?? "cancelled" };
  }
  const y = await endLine(ctx, l, "cancelled", cause, now);
  return { ok: true, state: y.state };
}

// ── The pass (task every 2 minutes) and what a person does ────────────────────────────────────────────────────
/** May this order's payment go on now? The shop says it (`check`): its pause, the pairing, the product. → "open" | "closed" | "unknown" */
async function gate(ctx, ref) {
  let r = null;
  try { r = await ctx.api.services.call(L.CONSUMER, "check", { ref }); } catch { r = null; }
  if (!r?.ok || r.value?.ok !== true) return "unknown";
  return r.value.open === true && r.value.productOpen !== false ? "open" : "closed";
}
const tellShop = async (ctx, ref) => { try { await ctx.api.services.call(L.CONSUMER, "notify", { ref }); } catch { /* the shop reads it on its next pass */ } };

/**
 * One pass: every open link is cut when a kill switch is on (the shop paused, the pairing suspended, the product no longer offered), otherwise its payment is read
 * back; a link cut earlier is still read for LATE_WATCH_MS. The shop is told of each change (it reads the state back through `status`). Bounded.
 */
export async function watch(ctx, now = Date.now()) {
  const out = { cut: 0, changed: 0 };
  let n = 0;
  for (const l of await listLines(ctx)) {
    if (n >= 50 || !watched(l, now)) continue;
    n++;
    if (l.state === "pending" && (await gate(ctx, l.ref)) === "closed") {
      await endLine(ctx, l, "cancelled", "stopped", now);
      out.cut++;
      await tellShop(ctx, l.ref);
      continue;
    }
    const y = await reread(ctx, l, now);
    if (y.state !== l.state) { out.changed++; await tellShop(ctx, l.ref); }
  }
  return out;
}

/**
 * May a person ask for a new payment page? A link that ended unpaid (expired, refused by the payment module, or cut by a kill switch); never after the order ended,
 * and never when money arrived on the old page anyway (« To give back »: a new page could be paid a second time).
 */
export const canRedo = (l) => l?.kind === "order" && !l.giveBack && !l.late && (l.state === "failed" || (l.state === "cancelled" && l.cause === "stopped"));
/**
 * « New payment link » (a person of the workshop, right settlement.manage, checked by the caller): only while the shop says the order may go on, only in test mode.
 * The same ref, a new payment page (the next attempt), state pending again; the shop reads it back and tells the other shop.
 * → { ok } | { ok: false, reason: "state" | "closed" | "testOnly" | "notReady" | "unavailable" }
 */
export async function redo(ctx, l, now = Date.now()) {
  if (!canRedo(l)) return { ok: false, reason: "state" };
  if ((await gate(ctx, l.ref)) !== "open") return { ok: false, reason: "closed" };
  const s = await pick(ctx);
  if (s.live) { await log(ctx, "settle.paylink.refused", { order: l.number }); return refusal(); }
  if (!s.provider) return { ok: false, reason: "notReady" };
  return L.withLock(`${ctx.instance.key}|open|${l.netOrderId}`, async () => {
    const cur = await lineOfRow(ctx, l._row);
    if (!canRedo(cur)) return { ok: false, reason: "state" };
    const attempt = (Number(cur.attempt) || 1) + 1;
    const c = await checkout(ctx, s.provider.id, { orderId: cur.netOrderId, number: cur.number, attempt, totalCents: cur.totalCents, currency: cur.currency }, s.provider.hosts, s.provider.live);
    if (!c.ok) return { ok: false, reason: "unavailable" };
    await changeLine(ctx, cur, (z) => (canRedo(z) ? { ...z, state: "pending", providerId: s.provider.id, providerRef: c.providerRef, checkoutUrl: c.url, attempt, openedAt: now, cause: null, endedAt: null, late: false } : null));
    await log(ctx, "settle.paylink.redo", { order: cur.number });
    await tellShop(ctx, cur.ref);
    return { ok: true };
  });
}
/** « Check now »: read the payment back at once (the same rule as the pass), then tell the shop. */
export async function checkNow(ctx, l, now = Date.now()) {
  const y = await reread(ctx, l, now);
  if (y.state !== l.state) await tellShop(ctx, l.ref);
  return y;
}
