// Shop (not published): refunds through the payment module, and the second payment of one order.
// Money out is asked for by a person only, never by the shop alone. Amounts are integers in cents. The shop never sees card data and never trusts its own record of a payment:
// before a refund, the payment module is asked what was paid and what is already refunded there.
//
// The journal of an order (`order.refunds`) is a list of { n, amount, at, reason, payment, ref, state, by }: an amount, a date, a reason CODE, the provider's refund reference and a state.
// It holds no name, no address and no free text, so it stays when the customer's details are erased (it is accounting).
//
// A double click cannot refund twice: the form carries `n`, the number the next journal line will have. The same `n` posted again finds its line and answers "already done" without calling
// the payment module; the payment module also keeps the idempotency key `<order>:rf:<which payment>:<n>` and answers a repeated key with the first refund.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, DAY, REFUND_REASONS, withLock } = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const M = await import(`./mail.mjs${v}`);

const PROVIDER = "payment.provider";
export const FINAL_REFUND = ["refunded", "failed", "canceled"];
const event = (s, now, by = "system") => ({ s, at: new Date(now).toISOString(), by });

/** The journal as stored, read with bounds: an old order has none, a damaged line is left out. */
export const refundsOf = (o) => (Array.isArray(o?.refunds) ? o.refunds.filter((r) => Number.isSafeInteger(r?.amount) && r.amount > 0 && Number.isInteger(r.n)) : []);
const counts = (r) => r.state !== "failed" && r.state !== "canceled";
/** Cents refunded (or being refunded) on one payment of the order: "main" (the payment that paid it) or "second" (the one paid twice). */
export const refundedCents = (o, which = "main") => refundsOf(o).filter((r) => (r.payment ?? "main") === which && counts(r)).reduce((n, r) => n + r.amount, 0);
/** A refund the payment module has not confirmed yet (and young enough to still be waited for): it holds the erasure. */
export const hasOpenRefund = (o, now = Date.now()) => refundsOf(o).some((r) => !FINAL_REFUND.includes(r.state) && now - Date.parse(r.at) < LIMITS.openRefundMaxDays * DAY);
/** The second payment still to give back: { ref, amount, currency, at } or null. */
export const secondDue = (o) => (o?.doublePaid && Number.isSafeInteger(o.doublePaid.amount) && o.doublePaid.amount > 0 && !o.doublePaid.refunded ? o.doublePaid : null);

/** What can still be refunded on one payment, in cents (0 = nothing). The payment module's own figures lower it again at refund time. */
export function refundable(o, which = "main") {
  if (which === "second") { const d = secondDue(o); return d ? Math.max(0, d.amount - refundedCents(o, "second")) : 0; }
  return o?.payment?.providerRef && o.payment.state === "paid" && o.payment.mode !== "live" ? Math.max(0, o.total - refundedCents(o, "main")) : 0;
}

/**
 * The second payment: the order is already paid (through its current page or an older one) and another page of the same order is paid too. Nothing is refunded by itself:
 * the order carries `doublePaid`, the administration shows it as ONE thing to do, and a person refunds it. Recorded once; replaying the same notification changes nothing.
 */
export async function noteSecondPayment(ctx, order, ref, status, now = Date.now()) {
  if (order.doublePaid || ref === order.payment?.providerRef || !Number.isSafeInteger(status?.amount) || status.amount < 1) return false;
  const fresh = (await D.getOrder(ctx, order.id)) ?? order;
  if (fresh.doublePaid) return false;
  fresh.doublePaid = { ref, amount: status.amount, currency: String(status.currency ?? fresh.currency), at: new Date(now).toISOString(), refunded: false };
  fresh.history = [...fresh.history, event("double_paid", now)].slice(-30);
  await D.saveOrder(ctx, fresh);
  await M.noteOwner(ctx, fresh, "flag", now);
  return true;
}

/** { ok, refund } | { ok: true, already: true, refund } | { ok: false, reason, max? } with reason: unknown | nothing | live | changed | limit | amount | reason | unavailable | refused | provider. */
export async function refund(ctx, orderId, { n, amount, reason, payment = "main", label = "" }, now = Date.now()) {
  const which = payment === "second" ? "second" : "main";
  return withLock(`${ctx.instance.key}|refund|${orderId}`, async () => {
    const order = await D.getOrder(ctx, orderId);
    if (!order) return { ok: false, reason: "unknown" };
    const journal = refundsOf(order);
    const done = Number.isInteger(n) ? journal.find((r) => r.n === n) : null;
    if (done) return { ok: true, already: true, refund: done };            // the same click twice: the first one stands
    if (order.payment?.mode === "live") return { ok: false, reason: "live" };
    const remaining = refundable(order, which);
    if (!remaining) return { ok: false, reason: "nothing" };
    if (n !== journal.length + 1) return { ok: false, reason: "changed" };   // the journal moved since the window was opened
    if (journal.length >= LIMITS.refundsPerOrder) return { ok: false, reason: "limit" };
    if (!REFUND_REASONS.includes(reason)) return { ok: false, reason: "reason" };
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > remaining) return { ok: false, reason: "amount", max: remaining };
    const ref = which === "second" ? order.doublePaid.ref : order.payment.providerRef;
    const providerId = order.payment.providerId;
    // What was paid and what is already given back, asked of the payment module (never guessed): a refund can never be larger than what is left there.
    const s = await ctx.api.services.call(PROVIDER, "getStatus", { providerRef: ref }, { provider: providerId });
    if (!s.ok || !s.value?.ok) return { ok: false, reason: "unavailable" };
    if (s.value.state !== "paid") return { ok: false, reason: "nothing" };
    const left = Math.max(0, s.value.amount - (Number.isSafeInteger(s.value.refunded) ? s.value.refunded : 0));
    if (amount > left) return { ok: false, reason: "amount", max: Math.min(remaining, left) };
    const r = await ctx.api.services.call(PROVIDER, "refund", {
      providerRef: ref, amount, currency: order.currency, reason: String(label || reason).slice(0, 120), idempotencyKey: `${order.id}:rf:${which}:${n}`,
    }, { provider: providerId });
    const out = r.ok ? r.value : null;
    if (!out?.ok) return { ok: false, reason: out?.reason === "amount" || out?.reason === "rejected" || out?.reason === "duplicate" ? "refused" : out?.reason === "rejected_key" || out?.reason === "not_ready" ? "provider" : "unavailable" };
    const line = { n, amount, at: new Date(now).toISOString(), reason, payment: which, ref: String(out.refundRef ?? "").slice(0, 80), state: String(out.state ?? "pending").slice(0, 20), by: "seller" };
    const fresh = (await D.getOrder(ctx, orderId)) ?? order;
    fresh.refunds = [...refundsOf(fresh), line];
    fresh.history = [...fresh.history, event("refunded", now, "seller")].slice(-30);
    if (which === "second" && fresh.doublePaid && refundedCents(fresh, "second") >= fresh.doublePaid.amount) fresh.doublePaid = { ...fresh.doublePaid, refunded: true };
    if (which === "main" && fresh.flag === "paid_after_cancel" && refundedCents(fresh, "main") >= fresh.total) fresh.flag = "";   // the money went back: nothing left to decide
    await D.saveOrder(ctx, fresh);
    return { ok: true, refund: line, order: fresh };
  });
}

/**
 * Scheduled: a refund the payment module has not confirmed is settled when it reports at least as much refunded as the journal holds for that payment.
 * Bounded; a refund it never confirms stops holding the erasure after `openRefundMaxDays`.
 */
export async function settleRefunds(ctx, now = Date.now()) {
  let checked = 0, settled = 0;
  await D.eachOrder(ctx, async (o) => {
    if (checked >= LIMITS.pollBatch) return false;
    if (!hasOpenRefund(o, now) || !o.payment?.providerId) return true;
    checked++;
    const fresh = (await D.getOrder(ctx, o.id)) ?? o;
    let changed = false;
    for (const which of ["main", "second"]) {
      const lines = refundsOf(fresh).filter((r) => (r.payment ?? "main") === which && counts(r) && !FINAL_REFUND.includes(r.state));
      const ref = which === "second" ? fresh.doublePaid?.ref : fresh.payment.providerRef;
      if (!lines.length || !ref) continue;
      const s = await ctx.api.services.call(PROVIDER, "getStatus", { providerRef: ref }, { provider: fresh.payment.providerId });
      if (!s.ok || !s.value?.ok || !Number.isSafeInteger(s.value.refunded) || s.value.refunded < refundedCents(fresh, which)) continue;
      fresh.refunds = refundsOf(fresh).map((r) => (lines.includes(r) || lines.some((l) => l.n === r.n) ? { ...r, state: "refunded" } : r));
      changed = true; settled++;
    }
    if (changed) await D.saveOrder(ctx, fresh);
    return true;
  });
  return { checked, settled };
}
