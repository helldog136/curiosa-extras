// SumUp payments (beta): the service "payment.provider" (version 1). Contract: docs/ideas/BOUTIQUE.md, section 14.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const S = await import(`./sumup.mjs${v}`);

/** The mode, kept in the module's own store: "trial" (the default) or "live". SumUp has no separate test environment we could find: in trial mode the module simply creates no payment. */
export async function liveOn(ctx) {
  const row = await ctx.api.store.getByKey("sumupConfig", "mode");
  return row?.data?.mode === "live";
}
export async function setLive(ctx, live) {
  const row = await ctx.api.store.getByKey("sumupConfig", "mode");
  if (row) await ctx.api.store.update(row.id, { mode: live ? "live" : "trial" }, { key: "mode" });
  else await ctx.api.store.add("sumupConfig", { mode: live ? "live" : "trial" }, { key: "mode" });
}

/** { id, name, mode, ready, problems } : what the shop needs to know, never a code. Never ready in trial mode (the default): the person must choose "Real payments" on purpose. */
export async function describe(ctx) {
  const key = await S.keyOf(ctx), merchant = await S.merchantOf(ctx);
  const problems = [];
  if (!key) problems.push("no_key"); else if (!L.accessCodeOk(key)) problems.push("bad_key");
  if (!merchant) problems.push("no_merchant"); else if (!L.merchantCodeOk(merchant)) problems.push("bad_merchant");
  const live = await liveOn(ctx);
  if (!problems.length && !live) problems.push("not_live");
  const site = L.isPublicSite(ctx.api.siteUrl);
  return { id: ctx.instance.key, name: "SumUp", mode: live ? "live" : "test", ready: problems.length === 0, problems, publicSite: site, webhook: site, refunds: false };
}

/** { idempotencyKey, amount (cents), currency, description, returnUrl, metadata?, locale?, customer? } → { ok, providerRef, checkoutUrl, expiresAt } | { ok: false, reason }.
 *  `customer` ({ firstName, lastName, country }) is optional and additive: the shop sends it from 0.3.0 on (country only when the customer chose a delivery country); an older shop does not. */
export async function createCheckout(ctx, args) {
  if (!(await describe(ctx)).ready) return { ok: false, reason: "not_ready" };
  const a = args && typeof args === "object" ? args : {};
  const key = L.clean(a.idempotencyKey, 120);
  if (!key) return { ok: false, reason: "invalid" };
  if (!Number.isInteger(a.amount) || a.amount < 1 || a.amount > L.MAX_AMOUNT) return { ok: false, reason: "amount" };
  if (a.currency !== L.CURRENCY) return { ok: false, reason: "currency" };   // euros only in this version
  let redirectUrl;
  try { const u = new URL(String(a.returnUrl)); if (!/^https?:$/.test(u.protocol)) throw 0; redirectUrl = u.toString(); } catch { return { ok: false, reason: "invalid" }; }
  return L.withLock(`${ctx.instance.key}|ik|${key}`, async () => {
    const known = await ctx.api.store.getByKey("sumupCheckouts", key);       // the same request twice gives the same payment page, never two payments
    if (known) return { ok: true, providerRef: known.data.providerRef, checkoutUrl: known.data.checkoutUrl, expiresAt: known.data.expiresAt ?? null, reused: true };
    const reference = L.referenceOf(key);
    const body = { checkout_reference: reference, amount: L.toAmount(a.amount), currency: L.CURRENCY, merchant_code: await S.merchantOf(ctx), description: L.clean(a.description, 255) || "Order", redirect_url: redirectUrl, hosted_checkout: { enabled: true } };
    if (L.isPublicSite(ctx.api.siteUrl)) body.return_url = `${String(ctx.api.siteUrl).replace(/\/+$/, "")}/m/${ctx.instance.key}/webhook`;   // no public address: omitted, the shop polls instead
    let r = await S.createCheckout(ctx, body);
    if (!r.ok && r.reason === "duplicate") {
      // Already created under this reference: take that one. UNVERIFIED lookup; when it finds nothing usable, the shop sees "unavailable" and its next attempt uses a new reference.
      const f = await S.findByReference(ctx, reference);
      const hit = f.ok ? (Array.isArray(f.json) ? f.json : Array.isArray(f.json.items) ? f.json.items : []).find((c) => c && typeof c === "object" && c.checkout_reference === reference) : null;
      r = hit ? { ok: true, json: hit } : { ok: false, reason: "unavailable" };
    }
    if (!r.ok) return { ok: false, reason: r.reason === "busy" ? "unavailable" : r.reason };
    const id = L.checkoutId(r.json.id);
    let url = httpsUrl(r.json.hosted_checkout_url);
    if (!id || !url) return { ok: false, reason: "unavailable" };
    let method = "card";
    const customer = L.bancontactCustomer(a.customer);
    if (customer) {
      // Bancontact (Belgium only). UNVERIFIED end to end: SumUp documents it for the Payment Widget, not for the hosted page. It is tried; anything unexpected keeps the hosted page.
      const p = await S.processCheckout(ctx, id, { payment_type: "bancontact", personal_details: { first_name: customer.firstName, last_name: customer.lastName, country: customer.country } });
      const step = p.ok ? p.json.next_step : null;
      const target = step && String(step.method ?? "").toUpperCase() === "GET" && !Object.keys(step.payload ?? {}).length ? httpsUrl(step.url) : "";   // a form to post would need a script on a page: not done
      if (target) { url = target; method = "bancontact"; }
    }
    const expiresAt = typeof r.json.valid_until === "string" ? r.json.valid_until : null;   // UNVERIFIED field name; the hosted page itself lasts 30 minutes
    await ctx.api.store.add("sumupCheckouts", { providerRef: id, checkoutUrl: url, expiresAt, at: Date.now(), method }, { key });
    return { ok: true, providerRef: id, checkoutUrl: url, expiresAt };
  });
}
const httpsUrl = (href) => { try { const u = new URL(String(href)); return u.protocol === "https:" && !u.username && !u.password ? u.toString() : ""; } catch { return ""; } };

/** { providerRef } → { ok, state, amount (cents), currency, paidAt, refunded } | { ok: false, reason: "unknown" | "unavailable" | "invalid" } */
export async function getStatus(ctx, args) {
  const id = L.checkoutId(args?.providerRef);
  if (!id) return { ok: false, reason: "invalid" };
  const r = await S.getCheckout(ctx, id);
  if (!r.ok) return { ok: false, reason: r.reason === "not_found" ? "unknown" : "unavailable" };
  const c = r.json, amount = L.fromAmount(c.amount);
  if (amount === null || !/^[A-Z]{3}$/.test(String(c.currency))) return { ok: false, reason: "unavailable" };   // never guess an amount
  const state = S.stateOf(c.status);
  // UNVERIFIED: the payment time. The checkout lists its transactions; the successful one is assumed to carry `timestamp`.
  const paid = state === "paid" && Array.isArray(c.transactions) ? c.transactions.find((t) => String(t?.status).toUpperCase() === "SUCCESSFUL") : null;
  const paidAt = paid && typeof paid.timestamp === "string" && !Number.isNaN(Date.parse(paid.timestamp)) ? paid.timestamp : null;
  return { ok: true, state, amount, currency: c.currency, paidAt, refunded: 0 };   // refunds are out of this version: nothing is ever counted as given back
}

/** Refunds are not supported yet (planned apart). A clear refusal, so the shop drops its journal line instead of waiting for an answer that never comes. */
export async function refund(ctx, args) {
  if (!L.clean(args?.idempotencyKey, 120)) return { ok: false, reason: "invalid" };
  return { ok: false, reason: "rejected", detail: "not_supported" };
}
