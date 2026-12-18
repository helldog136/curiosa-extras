// Shop (beta): the INTERNAL provider of the contract `shop.workshop` v1 (T-088 lot T2): the workshop files of the shop, behind the switch workshop.mjs, until lot
// T4 moves them to the module shop-custom-items (which will then offer the same contract as a service). Each method does exactly what the shop did before.
// Since T-088 T4-1 every method takes the SAME arguments as a provider through the core, `(ctx, args)` (workshop.mjs: the list and the shapes):
//  - handle(ctx, { op, pairing, body, now }): `pairing` is the view of host.mjs pairingView (no key, no address), read as it is given (since T-088 T4-2 the
//    pairing row is never read here: the handlers read the view's id, role, peerId and settlementMode only), then `catalog.list` and `quote.ask`
//    (netcatalog.workshop.mjs), `order` and `erase.request` (netorder.workshop.mjs), `design.submit` and `design.withdraw` (netdesign.workshop.mjs). A pairing
//    that is not one of this shop's workshop pairings is a broken rule.
//  - terms(ctx): the terms the workshop publishes (workshop.lib.mjs workshopTerms, a copy of pairing.workshop.mjs: config `supplier` and `supplierTerms`) or null.
//  - availability(ctx): « unknown » (T-090, not used before lot T8).
//  - orderRef, orderRefs, designRef, retention, customErase, answerDropped: the workshop's own rows, for the files of the shop that must not read them
//    (netorder.workshop.mjs, netdesign.workshop.mjs).
// Since T-088 T4-2 this file imports the workshop files only (and workshop.lib.mjs), never a file of the shop: lot T4 makes it the provider of shop-custom-items.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Cat = () => import(`./netcatalog.workshop.mjs${v}`);
const NO = () => import(`./netorder.workshop.mjs${v}`);
const ND = () => import(`./netdesign.workshop.mjs${v}`);
const Lib = () => import(`./workshop.lib.mjs${v}`);

const BROKEN_RULE = Object.freeze({ ok: false, code: "refused", abuse: true });
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const argsOf = (a) => (isObj(a) ? a : {});
const timeOf = (n) => (typeof n === "number" && Number.isFinite(n) ? n : Date.now());

export const provider = Object.freeze({
  async handle(ctx, args) {
    const { op, pairing, body, now } = argsOf(args);
    const p = isObj(pairing) && typeof pairing.id === "string" ? pairing : null;
    if (p?.role !== "supplier") return BROKEN_RULE;
    const env = { op, body }, at = timeOf(now);
    if (op === "catalog.list") return (await Cat()).onCatalog(ctx, p, env, at);
    if (op === "quote.ask") return (await Cat()).onQuote(ctx, p, env, at);
    if (op === "order") return (await NO()).onOrder(ctx, p, env, at);
    if (op === "erase.request") return (await NO()).onEraseRequest(ctx, p, env, at);
    if (op === "design.submit") return (await ND()).onSubmit(ctx, p, body, at);
    if (op === "design.withdraw") return (await ND()).onWithdraw(ctx, p, body, at);
    return BROKEN_RULE;
  },
  async terms(ctx) { return (await Lib()).workshopTerms(ctx); },
  async availability() { return { state: "unknown" }; },
  async orderRef(ctx, args) { return (await NO()).orderRef(ctx, String(argsOf(args).id ?? "")); },
  async orderRefs(ctx) { return (await NO()).orderRefs(ctx); },
  async designRef(ctx, args) { return (await ND()).designRef(ctx, String(argsOf(args).id ?? "")); },
  async retention(ctx, args) { await (await NO()).runRetention(ctx, timeOf(argsOf(args).now)); return { ok: true }; },
  async customErase(ctx, args) {
    const { netOrderId, pairingId, now } = argsOf(args);
    return { erased: (await (await NO()).eraseCustom(ctx, String(netOrderId ?? ""), typeof pairingId === "string" ? pairingId : null, timeOf(now))) === true };
  },
  async answerDropped(ctx, args) { await (await ND()).answerDropped(ctx, argsOf(args)); return { ok: true }; },
});
/**
 * The workshop's two dashboard counts, NOT part of the contract (T-088 T4-1): the shop's tasks `net-accept` and `net-designs` read them through workshop.mjs
 * `count` until lot T4; then the module shop-custom-items declares the same two tasks itself (R35: a task opens the page of the module that holds it).
 */
export const tasks = Object.freeze({
  toMake: async (ctx) => (await NO()).toMakeCount(ctx),
  toValidate: async (ctx) => (await ND()).toValidateCount(ctx),
});
