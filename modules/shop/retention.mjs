// Shop (not published): how long an order keeps the customer's personal data, and the erasure.
//
// WHEN. The clock starts when the order ends: delivered, cancelled or expired (never paid). A refund made later restarts it from the refund. An order still in progress
// (waiting for payment, paid, being prepared, shipped) is never erased. The delay is the setting `retentionDays` (14 to 400, 30 by default).
// WAITS. Nothing is erased while an order is on hold: a dispute marked by the team (`order.hold`), a refund the payment module has not confirmed, a payment to give back
// (a second payment, or a payment that arrived after a cancellation). The hold ends by itself when the refund is confirmed or given back.
// ERASED. Name, delivery address, e-mail address, the text the customer typed for a product made by a workshop (T-081), the key a discount code limited per person made from that address, the private note, the carrier tracking number, the private tracking link (it stops working), the payment page address,
// the dates of the link resends, and any e-mail of that order still waiting to go out.
// KEPT, for the accounts, without a personal detail: order id and number, date, lines, totals, tax, shipping price and country, payment reference, the accepted terms (version and time),
// the refund journal (amount, date, reason code). The journal line of the core says only how many orders were erased, never whose.
// WHERE IT RUNS. The core runs `tasks.retention` every hour for each active shop; the person can also erase one closed order at once. Replaying either changes nothing more.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, DAY, retentionDaysOf, newToken, withLock } = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const R = await import(`./refunds.mjs${v}`);
const Promo = await import(`./promo.mjs${v}`);
const netOrders = () => import(`./netorder.mjs${v}`);   // read when needed (netorder → pairing → state → payments → refunds): a network order still waiting to leave holds the delivery address: it goes with the order's data; the workshop's own erasure
const workshop = () => import(`./workshop.mjs${v}`);   // the workshop's own erasure, through the contract shop.workshop (T-088 T4-1)

/** States that end an order. */
export const ENDED = ["delivered", "cancelled", "expired"];
const event = (s, now, by = "system") => ({ s, at: new Date(now).toISOString(), by });

/** When the order ended, in ms, or null while it goes on. An old order without the new fields works the same: the date is read from its history, else from its creation. */
export function endedAt(order) {
  if (!order || !ENDED.includes(order.state)) return null;
  const from = (order.history ?? []).filter((h) => ENDED.includes(h?.s)).map((h) => Date.parse(h.at)).filter(Number.isFinite);
  const base = from.length ? Math.max(...from) : order.at instanceof Date ? order.at.getTime() : Date.now();
  const last = R.refundsOf(order).map((r) => Date.parse(r.at)).filter(Number.isFinite);
  return Math.max(base, ...last);
}
/** The day the personal data goes, in ms, or null while the order goes on or the data is already gone. */
export function retainUntil(ctx, order) {
  const end = order?.erased ? null : endedAt(order);
  return end === null ? null : end + retentionDaysOf(ctx) * DAY;
}
/** Why the erasure waits ("" = it does not): dispute | refund_open | second_payment | refund_due. */
export function holdReason(order, now = Date.now()) {
  if (order?.hold?.reason === "dispute") return "dispute";
  if (R.hasOpenRefund(order, now)) return "refund_open";
  if (R.secondDue(order)) return "second_payment";
  if (order?.flag === "paid_after_cancel" && R.refundedCents(order, "main") < (order.total ?? 0)) return "refund_due";
  return "";
}

/**
 * Erase the customer's personal data of one order. `manual`: a person asked for it, so it does not wait for the delay (an order still going on, an order on hold: refused).
 * Returns { ok: true, erased: true } | { ok: true, already: true } | { ok: false, reason: "unknown" | "open" | "hold" , hold? }.
 */
export function erase(ctx, orderId, o = {}) { return withLock(`${ctx.instance.key}|order|${orderId}`, () => eraseNow(ctx, orderId, o)); }   // the same lock as an edit of the order: no edit written back after the erasure
async function eraseNow(ctx, orderId, { now = Date.now(), manual = false } = {}) {
  const order = await D.getOrder(ctx, orderId);
  if (!order) return { ok: false, reason: "unknown" };
  if (order.erased) return { ok: true, already: true };
  if (!ENDED.includes(order.state)) return { ok: false, reason: "open" };
  const hold = holdReason(order, now);
  if (hold) return { ok: false, reason: "hold", hold };
  if (!manual && retainUntil(ctx, order) > now) return { ok: false, reason: "early" };
  const { id, at, ...data } = order;
  const payment = order.payment ? { ...order.payment } : order.payment;
  if (payment) delete payment.checkoutUrl;
  const next = {
    ...data, customer: { name: "", email: "", address: "" }, tracking: "", privateNote: "", payment,
    lines: (data.lines ?? []).map(({ custom, ...l }) => l),   // the customer's text of a line goes with the name (the line, its amounts and its product stay)
    erased: { at: new Date(now).toISOString() },
    history: [...order.history, event("erased", now, manual ? "seller" : "system")].slice(-30),
  };
  delete next.linkResends; delete next.hold;
  // A new, never shown tracking token: the old private link stops working. The data and the key change in ONE write.
  if (!(await D.rotateOrderToken(ctx, { id, ...next }, newToken()))) return { ok: false, reason: "unknown" };
  await dropOutbox(ctx, id);
  await (await netOrders()).dropForOrder(ctx, id);
  await (await netOrders()).requestErase(ctx, id, now);   // the workshop that made it erases its copy of the name and address too (signed erase.request, then its receipt)
  if (order.promoUseId) await Promo.forgetPerson(ctx, order.promoUseId);   // the key made from the e-mail address goes with it; the code, the date and the amount stay
  return { ok: true, erased: true };
}

/** The e-mails of this order that are still waiting to go out hold its address and a text with the name: they go too. */
async function dropOutbox(ctx, orderId) {
  let cursor = null;
  do {
    const page = await ctx.api.store.page("outbox", { limit: 200, order: "asc", ...(cursor ? { cursor } : {}) });
    for (const r of page.items) if (r.data?.orderId === orderId) await ctx.api.store.remove(r.id);
    cursor = page.next ?? null;
  } while (cursor);
}

/** The scheduled pass: settle the refunds the payment module has confirmed, then erase every order whose delay has passed and that is not on hold. Safe to replay. */
export async function runRetention(ctx, now = Date.now()) {
  await R.settleRefunds(ctx, now);
  let erased = 0, scanned = 0;
  await D.eachOrder(ctx, async (o) => {
    scanned++;
    if (erased >= LIMITS.erasePerPass) return false;
    if (o.erased || !ENDED.includes(o.state) || retainUntil(ctx, o) > now) return true;
    const r = await erase(ctx, o.id, { now });
    if (r.erased) erased++;
    return true;
  });
  if (erased) await ctx.api.log?.write?.({ action: "shop.erased", data: { orders: erased } });   // never throws; how many, never whose
  await (await workshop()).retention(ctx, now);   // through the contract shop.workshop (T-088 T4-1). The workshop: the customer's name and address of the network orders that ended, then a receipt to the shop that sold
  return { erased, scanned };
}
