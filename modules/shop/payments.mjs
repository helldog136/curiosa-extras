// Shop (EXPERIMENTAL prototype): online payment through ANY module that offers the service "payment.provider" (contract: docs/ideas/BOUTIQUE.md, section 14).
// The shop knows no provider by name. It never receives card data (the customer pays on the provider's own page) and never trusts a notification:
// a notification only carries the provider's own reference; the real state is always asked back from the provider.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const { LIMITS, onlineHoldMs, isToken, clean } = await import(`./lib.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const O = await import(`./orders.mjs${v}`);
const M = await import(`./mail.mjs${v}`);
const R = await import(`./refunds.mjs${v}`);

export const PROVIDER = "payment.provider";
const FINAL_BAD = ["failed", "canceled", "expired"];
const STATES = ["open", "pending", "paid", ...FINAL_BAD];
const event = (s, now, by = "provider") => ({ s, at: new Date(now).toISOString(), by });

/** Providers that can take a payment right now: [{ id, name, mode }]. Never throws; a provider that fails to answer is left out. */
export async function readyProviders(ctx) {
  let list = [];
  try { list = await ctx.api.services.providers(PROVIDER); } catch { return []; }
  const out = [];
  for (const p of list.slice(0, 10)) {
    const r = await ctx.api.services.call(PROVIDER, "describe", {}, { provider: p.id });
    if (r.ok && r.value && r.value.ready === true) out.push({ id: p.id, name: String(r.value.name ?? p.name ?? "").slice(0, 60), mode: r.value.mode === "live" ? "live" : "test" });
  }
  return out;
}
/** Providers installed on the site, ready or not: [{ id, name }] (id = the extension's page in the administration). */
export async function installedProviders(ctx) {
  try { return (await ctx.api.services.providers(PROVIDER)).slice(0, 10).map((p) => ({ id: String(p.id), name: String(p.name ?? "").slice(0, 60) })); } catch { return []; }
}
/**
 * Why a provider is not ready, as one of the words the shop can say (null when it gives none the shop knows). Read from `describe().problems` (contract v1), first problem only:
 * "trial" (real payments not turned on), "code" (the access code is missing), "codeRefused" (it is refused or of the wrong kind), "private" (the site is not public).
 */
const PROBLEMS = { not_live: "trial", no_key: "code", no_merchant: "code", bad_key: "codeRefused", bad_merchant: "codeRefused", live_key: "codeRefused", site_private: "private" };
export async function notReadyReason(ctx, id) {
  try {
    const r = await ctx.api.services.call(PROVIDER, "describe", {}, { provider: id });
    const first = Array.isArray(r?.value?.problems) ? r.value.problems[0] : null;
    return (r?.ok && Object.hasOwn(PROBLEMS, first) && PROBLEMS[first]) || null;
  } catch { return null; }
}
/** The ready provider with this id, or null. Never another one: there is no implicit choice. */
export async function pickProvider(ctx, wantedId) {
  if (typeof wantedId !== "string" || !wantedId) return null;
  return (await readyProviders(ctx)).find((p) => p.id === wantedId) ?? null;
}

// ── The seller's choice ────────────────────────────────────────────────────────────────────────────────────────
// The seller chooses ONE payment module in the setup. Nothing is chosen for them: until a choice is saved, the shop stays closed (state.mjs), even with a single module ready.
// The id is the one the core gives for the provider; an order keeps the id it started with (`order.payment.providerId`), so a later change never moves an order in progress.
const CHOICE_KEY = "payment";
const choiceIdOk = (x) => typeof x === "string" && /^[A-Za-z0-9_.:-]{1,80}$/.test(x);
/** The id the seller chose, or "" (nothing chosen yet, or a damaged document). */
export async function readChoice(ctx) {
  const id = (await ctx.api.store.getByKey("config", CHOICE_KEY))?.data?.providerId;
  return choiceIdOk(id) ? id : "";
}
/** Save the seller's choice. Only an id among `ready` is accepted: { ok: true } | { ok: false, reason: "choose" | "save" }. */
export async function saveChoice(ctx, id, ready, now = Date.now()) {
  if (!choiceIdOk(id) || !ready.some((p) => p.id === id)) return { ok: false, reason: "choose" };
  const row = await ctx.api.store.getByKey("config", CHOICE_KEY), data = { providerId: id, at: now };
  const ok = row ? await ctx.api.store.update(row.id, data) : Boolean(await ctx.api.store.add("config", data, { key: CHOICE_KEY }));
  return ok ? { ok: true } : { ok: false, reason: "save" };
}
/** The provider a new order uses: the seller's choice when it is ready, else null (no payment page; the shop is closed anyway). */
export async function chosenProvider(ctx) {
  return pickProvider(ctx, await readChoice(ctx));
}
/** The provider for another payment page of an order: the one the order started with (its earlier pages are read from it), else the seller's choice. */
export async function retryProvider(ctx, order) {
  const started = order?.payment?.providerId;
  return started ? pickProvider(ctx, String(started)) : chosenProvider(ctx);
}
export const holdFor = (ctx, provider) => (provider ? onlineHoldMs(ctx) : undefined);

/**
 * What the payment module is told about the customer (contract `payment.provider` v1, optional field `customer`): the first name, the last name and the country, nothing else
 * (no e-mail address, no street, no phone). Some payment methods require these three (a bank redirect, for example). The country is the one the shop already asked:
 * the delivery country chosen in the cart; it is left out when the shop asked none (one price for everyone, pickup). An order placed before 0.3.0 has one name only: nothing is sent.
 */
export function customerFor(order) {
  const c = order?.customer ?? {};
  const firstName = clean(c.firstName, LIMITS.firstName), lastName = clean(c.lastName, LIMITS.lastName);
  if (!firstName || !lastName) return null;
  const country = String(order.shipping?.country ?? "");
  return { firstName, lastName, ...(/^[A-Z]{2}$/.test(country) ? { country } : {}) };
}

const trackUrl = (ctx, token) => `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}${ctx.instance.basePath ? `/${ctx.instance.basePath}` : ""}/track/${token}`;
const httpsUrl = (u) => { try { const x = new URL(String(u)); return x.protocol === "https:" && !x.username && !x.password ? x.toString() : ""; } catch { return ""; } };

/** Ask the provider for a hosted payment page for this order. Records the attempt. Returns { ok, url } | { ok: false, reason }. */
export async function startPayment(ctx, order, token, provider, now = Date.now()) {
  if (!provider) return noProvider(ctx, order, now);
  const attempt = (order.payment?.attempts?.length ?? 0) + 1;
  if (attempt > LIMITS.paymentAttempts) return { ok: false, reason: "too_many_attempts" };
  const r = await ctx.api.services.call(PROVIDER, "createCheckout", {
    idempotencyKey: `${order.id}:${attempt}`, amount: order.total, currency: order.currency, description: `${order.number}`.slice(0, 120),
    returnUrl: trackUrl(ctx, token), metadata: { orderId: order.id }, locale: ctx.locale, ...(customerFor(order) ? { customer: customerFor(order) } : {}),
  }, { provider: provider.id });
  const v = r.ok ? r.value : null;
  const url = v?.ok ? httpsUrl(v.checkoutUrl) : "";
  if (!v?.ok || !url || typeof v.providerRef !== "string" || !/^[A-Za-z0-9_.-]{1,80}$/.test(v.providerRef)) {
    order.history = [...order.history, event("payment_start_failed", now, "system")].slice(-30);
    await D.saveOrder(ctx, order);
    return { ok: false, reason: v?.reason === "not_ready" ? "no_provider" : "start_failed" };
  }
  order.payment = { providerId: provider.id, providerName: provider.name, mode: provider.mode, providerRef: v.providerRef, state: "open", checkoutUrl: url, checkedAt: now, attempts: [...(order.payment?.attempts ?? []), { ref: v.providerRef, at: now }].slice(-LIMITS.paymentAttempts) };
  order.history = [...order.history, event("payment_started", now, "system")].slice(-30);
  await D.saveOrder(ctx, order);
  await ctx.api.store.add("payrefs", { orderId: order.id }, { key: v.providerRef });
  return { ok: true, url };
}

/**
 * No module can make a payment page for this order (the module it started with is no longer ready, or none is chosen): the order's tracking page must say so to the customer,
 * so the attempt is written once in its history (`payment_unavailable`; a second try in a row adds nothing).
 */
async function noProvider(ctx, order, now) {
  if (order?.id && Array.isArray(order.history) && order.history.at(-1)?.s !== "payment_unavailable") {
    order.history = [...order.history, event("payment_unavailable", now, "system")].slice(-30);
    await D.saveOrder(ctx, order);
  }
  return { ok: false, reason: "no_provider" };
}
/** The last thing that happened to the payment of this order is that no module could take it (see noProvider). */
export const paymentUnavailable = (order) => order?.history?.at(-1)?.s === "payment_unavailable";

/** Apply a state read from the provider. Idempotent: replaying it changes nothing more. */
export async function applyStatus(ctx, order, status, now = Date.now()) {
  if (!order.payment || !status || !STATES.includes(status.state)) return { ok: false, reason: "unknown_state" };
  const ref = order.payment.providerRef;
  order.payment.checkedAt = now;
  if (status.state === "paid") {
    if (order.state === "cancelled") {          // money arrived for an order the seller cancelled: nothing automatic, a person decides
      if (order.flag !== "paid_after_cancel") { order.flag = "paid_after_cancel"; order.history = [...order.history, event("paid_after_cancel", now)].slice(-30); await M.noteOwner(ctx, order, "flag", now); }
      order.payment.state = "paid";
      await D.saveOrder(ctx, order);
      return { ok: true, state: order.state, flagged: true };
    }
    await D.saveOrder(ctx, order);              // keeps checkedAt before markPaid reloads the order
    const r = await O.markPaid(ctx, order.id, { eventId: `${ref}:paid`, amount: status.amount, currency: status.currency, by: "provider" }, now);
    const fresh = await D.getOrder(ctx, order.id);
    if (!r.ok && r.reason === "amount_mismatch") {
      fresh.flag = "payment_mismatch";
      fresh.history = [...fresh.history, event("payment_mismatch", now)].slice(-30);
      await D.saveOrder(ctx, fresh);
      await M.noteOwner(ctx, fresh, "flag", now);
      return { ok: false, reason: "amount_mismatch" };
    }
    if (fresh.payment.state !== "paid") { fresh.payment.state = "paid"; await D.saveOrder(ctx, fresh); }
    return { ok: r.ok, state: fresh.state };
  }
  if (order.payment.state !== status.state) {
    order.payment.state = status.state;
    if (FINAL_BAD.includes(status.state)) order.history = [...order.history, event(`payment_${status.state}`, now)].slice(-30);
  }
  await D.saveOrder(ctx, order);
  return { ok: true, state: order.state };
}

/** Ask the provider for the real state of the order's current payment, then apply it. { ok: false } when the provider cannot answer. */
export async function refreshOrder(ctx, order, now = Date.now()) {
  if (!order?.payment?.providerRef) return { ok: false, reason: "no_payment" };
  const r = await ctx.api.services.call(PROVIDER, "getStatus", { providerRef: order.payment.providerRef }, { provider: order.payment.providerId });
  if (!r.ok || !r.value?.ok) return { ok: false, reason: "provider_unavailable" };
  return applyStatus(ctx, order, r.value, now);
}

// Service "payment.consumer" (offered by the shop; providers call it from their notification route, `requires` it as optional).
const seen = (globalThis[Symbol.for("curiosa.shop.notified")] ??= new Map());
export const consumer = {
  /** { providerRef } → { ok: true, known } | throws when the provider could not be asked (the caller then answers "try again later"). */
  async notify(ctx, args) {
    const ref = typeof args?.providerRef === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(args.providerRef) ? args.providerRef : null;
    if (!ref) return { ok: false, reason: "invalid" };
    const row = await ctx.api.store.getByKey("payrefs", ref);
    const order = row ? await D.getOrder(ctx, row.data.orderId) : null;
    if (!order || order.payment?.providerRef !== ref && !order.payment?.attempts?.some((a) => a.ref === ref)) return { ok: true, known: false };
    const mark = `${ctx.instance.key}|${ref}`, now = Date.now();
    if (now - (seen.get(mark) ?? 0) < LIMITS.notifyMinGapMs) return { ok: true, known: true, skipped: true };   // forged or repeated nudges cost nothing
    seen.set(mark, now);
    if (seen.size > 2000) for (const [k, t] of seen) if (now - t > 60_000) seen.delete(k);
    const r = await refreshOrderByRef(ctx, order, ref, now);
    if (!r.ok && r.reason === "provider_unavailable") throw new Error("provider_unavailable");
    M.flushSoon(ctx);
    return { ok: true, known: true, state: r.state };
  },
};
/**
 * A notification names ONE payment attempt. The order's current attempt is read and applied as usual. An older attempt is read too, but only a PAID answer counts
 * (money really arrived through the older page: the order is paid and that payment is the one a refund must use; when the order is already paid, it is a second payment, see below). Any other state of an older attempt
 * (expired, canceled, failed, still open) says nothing about the current attempt: it is dropped, and `payment.providerRef` and `payment.state` stay as they are.
 */
async function refreshOrderByRef(ctx, order, ref, now) {
  if (order.payment.providerRef === ref) return refreshOrder(ctx, order, now);
  if (!order.payment.attempts?.some((a) => a.ref === ref)) return { ok: true, ignored: true, state: order.state };
  const r = await ctx.api.services.call(PROVIDER, "getStatus", { providerRef: ref }, { provider: order.payment.providerId });
  if (!r.ok || !r.value?.ok) return { ok: false, reason: "provider_unavailable" };
  if (r.value.state !== "paid") return { ok: true, ignored: true, state: order.state };
  // Both pages of one order are paid: the order is already paid, so this second payment is never applied, and never ignored either: it is recorded on the order
  // (`doublePaid`, with its amount) and the administration shows it as one thing to give back.
  if (order.payment.state === "paid") { const noted = await R.noteSecondPayment(ctx, order, ref, r.value, now); return { ok: true, ignored: !noted, doublePaid: noted, state: order.state }; }
  return applyStatus(ctx, { ...order, payment: { ...order.payment, providerRef: ref } }, r.value, now);
}

/** Scheduled pass (every few minutes): the fallback that needs no incoming connection. Bounded, replayable. */
export async function pollOpenPayments(ctx, now = Date.now()) {
  let checked = 0;
  for (const o of await D.listOrders(ctx)) {
    if (checked >= LIMITS.pollBatch) break;
    const p = o.payment;
    if (!p?.providerRef || !["open", "pending"].includes(p.state) || !["awaiting_payment", "expired"].includes(o.state)) continue;
    if (now - o.at.getTime() > LIMITS.pollWindowMs || now - (p.checkedAt ?? 0) < LIMITS.pollMinGapMs) continue;
    checked++;
    await refreshOrder(ctx, o, now);
  }
  return checked;
}
/**
 * Scheduled, after the open payments: an order that is paid keeps its other payment pages watched for a few days, so a second payment is seen even on a site
 * that no payment module can call (no public address). One read per page, never more than every two minutes, bounded.
 */
export async function pollOtherAttempts(ctx, now = Date.now()) {
  let checked = 0;
  for (const o of await D.listOrders(ctx)) {
    if (checked >= LIMITS.pollBatch) break;
    const p = o.payment;
    if (!p?.providerRef || p.state !== "paid" || o.doublePaid || (p.attempts?.length ?? 0) < 2) continue;
    if (now - o.at.getTime() > LIMITS.pollWindowMs || now - (p.otherCheckedAt ?? 0) < LIMITS.pollMinGapMs) continue;
    checked++;
    const fresh = (await D.getOrder(ctx, o.id)) ?? o;
    fresh.payment = { ...fresh.payment, otherCheckedAt: now };
    await D.saveOrder(ctx, fresh);
    for (const a of p.attempts) {
      if (a.ref === p.providerRef) continue;
      const r = await ctx.api.services.call(PROVIDER, "getStatus", { providerRef: a.ref }, { provider: p.providerId });
      if (r.ok && r.value?.ok && r.value.state === "paid" && (await R.noteSecondPayment(ctx, fresh, a.ref, r.value, now))) break;
    }
  }
  return checked;
}
export const looksLikeToken = isToken;
