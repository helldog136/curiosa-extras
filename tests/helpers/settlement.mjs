// The contract "shop.settlement" v1 in tests (modules/shop/settlement.mjs): plug a mode module into a fake shop, and check that a mode module keeps the contract.
//  - `plugMode(shopCtx, methods, { id })`: the shop's `ctx.api.services` now finds a provider of "shop.settlement" with these methods (each called with `(args)`).
//  - `plugInvoice(shopCtx)`: the REAL module shop-settle-invoice, in its own fake context, linked both ways (it calls the shop's "shop.settlement.consumer").
//  - `fakeMode()`: a minimal mode kept in memory, to test the shop without any real mode module.
//  - `conformance(methods, sample)`: the problems of a mode with the contract (an empty list when it keeps it).
import fs from "node:fs";
import { fakeCtx } from "./fakeCtx.mjs";
import { memStore } from "./contactsStore.mjs";

const Settle = await import("../../modules/shop/settlement.mjs");
const INV = new URL("../../modules/shop-settle-invoice/", import.meta.url);
const invoiceDef = (await import("../../modules/shop-settle-invoice/index.mjs")).default;
const readJson = (f) => JSON.parse(fs.readFileSync(new URL(f, INV), "utf8"));
export const INVOICE_MANIFEST = readJson("module.json");
export const INVOICE_EN = readJson("locales/en.json"), INVOICE_FR = readJson("locales/fr.json");

/** The shop's services now include one provider of "shop.settlement" (the other services are untouched). Several calls add several providers. */
export function plugMode(shopCtx, methods, { id = "id-settle", name = "Settlement" } = {}) {
  const svc = shopCtx.api.services;
  const mine = (shopCtx.__settleProviders ??= []);
  mine.push({ id, name, methods });
  if (!shopCtx.__settlePlugged) {
    shopCtx.__settlePlugged = true;
    const providers = svc.providers.bind(svc), call = svc.call.bind(svc);
    svc.providers = async (service) => (service === Settle.SERVICE ? mine.map((p, i) => ({ id: p.id, key: p.id, name: p.name, module: "mode", version: 1, each: true, master: i === 0 })) : providers(service));
    svc.call = async (service, method, args, opts) => {
      if (service !== Settle.SERVICE) return call(service, method, args, opts);
      shopCtx.calls.services.push([service, method, args]);
      const p = opts?.provider ? mine.find((x) => x.id === opts.provider) : mine[0];
      if (!p) return { ok: false, reason: "unavailable" };
      if (typeof p.methods[method] !== "function") return { ok: false, reason: "no_method" };
      try { return { ok: true, value: await p.methods[method](args) }; } catch { return { ok: false, reason: "failed" }; }
    };
  }
  return () => { const i = mine.findIndex((p) => p.id === id); if (i >= 0) mine.splice(i, 1); };   // unplug: the module is uninstalled
}

const PAY = new URL("../../modules/shop-settle-paylink/", import.meta.url);
const paylinkDef = (await import("../../modules/shop-settle-paylink/index.mjs")).default;
const readPay = (f) => JSON.parse(fs.readFileSync(new URL(f, PAY), "utf8"));
export const PAYLINK_MANIFEST = readPay("module.json");
export const PAYLINK_EN = readPay("locales/en.json"), PAYLINK_FR = readPay("locales/fr.json");

/**
 * A payment module (contract `payment.provider` v1) kept in memory: `mode` "test" or "live", `ready`, `problems`; one payment page per idempotency key; `pay(ref)`
 * (with another amount: `pay(ref, cents)`), `set(ref, state)`. Every page address carries `secret` (a sentinel a test looks for in journals and mails). `hosts`: the hosts of its
 * payment pages it declares in `describe()` (`checkoutHosts`, null: none declared); `pageHost`: the host its pages are really made on (P-1).
 */
export function fakeProvider({ mode = "test", ready = true, problems = [], secret = "PAGESECRETzz", name = "Fakepay", hosts = ["pay.example.test"], pageHost = "pay.example.test" } = {}) {
  const pages = new Map(), byKey = new Map();
  const p = {
    mode, ready, problems, hosts, pageHost, created: [], reads: 0,
    describe: () => ({ id: "fakepay", name, mode: p.mode, ready: p.ready, problems: p.problems, ...(p.hosts ? { checkoutHosts: p.hosts } : {}) }),
    createCheckout: (a = {}) => {
      if (!p.ready || p.mode !== "test") return { ok: false, reason: "not_ready" };
      if (byKey.has(a.idempotencyKey)) return { ok: true, ...byKey.get(a.idempotencyKey), reused: true };
      const providerRef = `fp_${pages.size + 1}`;
      const page = { providerRef, checkoutUrl: `https://${p.pageHost}/c/${secret}${pages.size + 1}` };
      pages.set(providerRef, { state: "open", amount: a.amount, currency: a.currency, args: a });
      byKey.set(a.idempotencyKey, page);
      p.created.push(a);
      return { ok: true, ...page, expiresAt: null };
    },
    getStatus: ({ providerRef } = {}) => { p.reads++; const x = pages.get(providerRef); return x ? { ok: true, state: x.state, amount: x.paidAmount ?? x.amount, currency: x.currency, paidAt: null, refunded: 0 } : { ok: false, reason: "unknown" }; },
    refund: () => ({ ok: false, reason: "rejected" }),
    pay: (ref, cents = null) => { const x = pages.get(ref); x.state = "paid"; if (cents !== null) x.paidAmount = cents; },
    set: (ref, state) => { pages.get(ref).state = state; },
    pages,
  };
  return p;
}
/** The methods of a payment module as `serviceInstances` wants them (each called with `(args)`). */
const methodsOfProvider = (prov) => Object.fromEntries(["describe", "createCheckout", "getStatus", "refund"].map((m) => [m, (args) => prov[m](args)]));

let n = 0;
/**
 * The REAL module shop-settle-paylink in its own fake context. `providers`: [{ instance, name, methods }] or one fake provider; `consumer`: the shop's
 * "shop.settlement.consumer" (default: open, product offered). → { ctx, methods }
 */
export function paylinkCtx({ providers = [], consumer = null, locale = "en", siteUrl = "https://etoile.example.test" } = {}) {
  const key = `pay${++n}`;
  const list = (Array.isArray(providers) ? providers : [providers]).map((x, i) => (x.methods ? x : { instance: `prov${i + 1}`, name: x.describe().name, methods: methodsOfProvider(x) }));
  const ctx = fakeCtx({
    key, moduleId: "shop-settle-paylink", permissions: PAYLINK_MANIFEST.permissions, logEvents: PAYLINK_MANIFEST.logEvents, messages: locale === "fr" ? PAYLINK_FR : PAYLINK_EN, locale, defaultLocale: "en", locales: ["en", "fr"], siteUrl,
    services: { [Settle.CONSUMER]: consumer ?? { check: () => ({ ok: true, open: true, productOpen: true }), notify: () => ({ ok: true }) } },
    serviceInstances: { "payment.provider": list },
  });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.instance.id = `inst-${key}`;
  ctx.can = () => true;
  const svc = paylinkDef.services[Settle.SERVICE];
  return { ctx, methods: Object.fromEntries(Object.entries(svc).map(([m, fn]) => [m, (args) => fn(ctx, args)])) };
}
/** The real payment-link module for this shop, linked both ways, with these payment modules. → { ctx, methods, unplug } */
export function plugPaylink(shopCtx, providers, opts = {}) {
  const r = paylinkCtx({ ...opts, providers, consumer: { check: (a) => Settle.consumer.check(shopCtx, a), notify: (a) => Settle.consumer.notify(shopCtx, a) } });
  const unplug = plugMode(shopCtx, r.methods, { id: `id-${r.ctx.instance.key}`, name: "Payment link" });
  return { ...r, unplug };
}

/** The real invoice module for this shop. → { ctx (the module's), methods, unplug } */
export function plugInvoice(shopCtx, { locale = "en" } = {}) {
  const key = `inv${++n}`;
  const ctx = fakeCtx({
    key, moduleId: "shop-settle-invoice", permissions: INVOICE_MANIFEST.permissions, logEvents: INVOICE_MANIFEST.logEvents, messages: locale === "fr" ? INVOICE_FR : INVOICE_EN, locale, defaultLocale: "en", locales: ["en", "fr"],
    services: { [Settle.CONSUMER]: { check: (a) => Settle.consumer.check(shopCtx, a), notify: (a) => Settle.consumer.notify(shopCtx, a) } },
  });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.instance.id = `inst-${key}`;
  ctx.can = () => true;
  const svc = invoiceDef.services[Settle.SERVICE];
  const methods = Object.fromEntries(Object.entries(svc).map(([m, fn]) => [m, (args) => fn(ctx, args)]));
  const unplug = plugMode(shopCtx, methods, { id: `id-${key}`, name: "Statements" });
  return { ctx, methods, unplug };
}

/** A mode kept in memory: due on open, cancelled on a refusal or a cancellation; `ready` and `paid(ref)` let a test move it. */
export function fakeMode({ mode = "invoice", ready = true } = {}) {
  const refs = new Map();
  const m = {
    ready, opened: [], events: [],
    describe: () => ({ mode, name: { en: "Fake", fr: "Factice" }, ready: m.ready, testOnly: true, sandbox: true, conditions: { en: "Test only.", fr: "Test seulement." } }),
    open: ({ netOrder, quote, role } = {}) => {
      if (role !== "workshop") return { ok: false, reason: "role" };
      const total = Settle.totalOf(quote, netOrder ?? {});
      if (total === null) return { ok: false, reason: "invalid" };
      for (const [ref, x] of refs) if (x.id === netOrder.id) return { ok: true, ref, state: x.state };
      const ref = `fake${String(refs.size + 1).padStart(8, "0")}`;
      refs.set(ref, { id: netOrder.id, state: "due", total, currency: quote.currency });
      m.opened.push({ netOrder, quote });
      return { ok: true, ref, state: "due" };
    },
    status: ({ ref } = {}) => { const x = refs.get(ref); return x ? { ok: true, ref, state: x.state, totalCents: x.total, currency: x.currency } : { ok: false, reason: "unknown" }; },
    onEvent: ({ ref, event } = {}) => {
      const x = refs.get(ref);
      if (!x) return { ok: false, reason: "unknown" };
      if (!Settle.EVENTS.includes(event)) return { ok: false, reason: "event" };
      m.events.push([ref, event]);
      if (event === "refused" || event === "cancelled") x.state = "cancelled";
      return { ok: true, state: x.state };
    },
    cancel: ({ ref } = {}) => { const x = refs.get(ref); if (!x) return { ok: false, reason: "unknown" }; x.state = "cancelled"; return { ok: true, state: x.state }; },
    paid: (ref) => { refs.get(ref).state = "paid"; },
    refs,
  };
  return m;
}

/**
 * The contract, checked on a mode's methods. `sample` = { netOrder, quote } (a valid order and quote). Every mode module of the catalogue passes it.
 * → a list of problems (empty: the mode keeps the contract)
 */
export async function conformance(methods, sample) {
  const out = [];
  const need = (cond, what) => { if (!cond) out.push(what); };
  for (const m of ["describe", "open", "status", "onEvent", "cancel"]) need(typeof methods[m] === "function", `method ${m}`);
  if (out.length) return out;
  const d = Settle.describeOf(await methods.describe({}));
  need(d, "describe: { mode, name { en, fr }, ready, testOnly, sandbox, conditions { en, fr } }");
  const expected = Settle.totalOf(sample.quote, sample.netOrder);
  const a = Settle.openAnswerOf(await methods.open({ netOrder: sample.netOrder, quote: sample.quote, role: "workshop", amount: 1, totalCents: 1 }));
  need(a, "open: { ok: true, ref, state } with a known state");
  if (!a) return out;
  const again = await methods.open({ netOrder: sample.netOrder, quote: sample.quote, role: "workshop" });
  need(again?.ref === a.ref, "open: the same order again answers the same ref");
  const st = Settle.statusAnswerOf(await methods.status({ ref: a.ref }), a.ref);
  need(st, "status: { ok: true, ref, state, totalCents, currency }");
  need(st?.totalCents === expected, `status: the total comes from the quote only (${expected}), never from an argument (got ${st?.totalCents})`);
  need(st?.currency === sample.quote.currency, "status: the currency of the quote");
  need((await methods.status({ ref: "unknown-ref-000" }))?.ok === false, "status: an unknown ref is refused");
  need((await methods.open({ netOrder: { ...sample.netOrder, qty: 0 }, quote: sample.quote, role: "workshop" }))?.ok === false, "open: an invalid order is refused");
  need((await methods.open({ netOrder: sample.netOrder, quote: { ...sample.quote, unitCents: -1 }, role: "workshop" }))?.ok === false, "open: an invalid quote is refused");
  need((await methods.onEvent({ ref: a.ref, event: "exploded" }))?.ok === false, "onEvent: an unknown event is refused");
  for (const e of ["shipped", "delivered"]) { const r = await methods.onEvent({ ref: a.ref, event: e }); need(r?.ok === true && Settle.STATES.includes(r.state), `onEvent ${e}`); }
  const c = await methods.cancel({ ref: a.ref });
  need(c?.ok === true && c.state === "cancelled", "cancel: { ok: true, state: cancelled }");
  need(Settle.statusAnswerOf(await methods.status({ ref: a.ref }), a.ref)?.state === "cancelled", "status after cancel: cancelled");
  return out;
}
