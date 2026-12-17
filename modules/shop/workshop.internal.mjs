// Shop (beta): the INTERNAL provider of the contract `shop.workshop` v1 (T-088 lot T2): the workshop files of the shop, behind the switch workshop.mjs, until lot
// T4 moves them to the module shop-custom-items (which will then offer the same contract as a service). Each method does exactly what the route did before T2.
//  - handle(ctx, op, pairing row, envelope, now): `catalog.list` and `quote.ask` (netcatalog.mjs), `order` and `erase.request` (netorder.mjs), `design.submit`
//    and `design.withdraw` (netdesign.mjs).
//  - terms(ctx): the terms the workshop publishes (pairing.mjs workshopTerms) or null.
//  - availability(): « unknown » (T-090, not used before lot T8).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Cat = () => import(`./netcatalog.mjs${v}`);
const NO = () => import(`./netorder.mjs${v}`);
const ND = () => import(`./netdesign.mjs${v}`);
const Pair = () => import(`./pairing.mjs${v}`);

export const provider = Object.freeze({
  async handle(ctx, op, p, env, now) {
    if (op === "catalog.list") return (await Cat()).onCatalog(ctx, p, env, now);
    if (op === "quote.ask") return (await Cat()).onQuote(ctx, p, env, now);
    if (op === "order" || op === "erase.request") return (await NO()).onMessage(ctx, p, env, now);
    if (op === "design.submit" || op === "design.withdraw") return (await ND()).onMessage(ctx, p, env, now);
    return { ok: false, code: "refused", abuse: true };
  },
  async terms(ctx) { return (await Pair()).workshopTerms(ctx); },
  async availability() { return { state: "unknown" }; },
});
/**
 * The workshop's two dashboard counts, NOT part of the contract (T-088 T4-1): the shop's tasks `net-accept` and `net-designs` read them through workshop.mjs
 * `count` until lot T4; then the module shop-custom-items declares the same two tasks itself (R35: a task opens the page of the module that holds it).
 */
export const tasks = Object.freeze({
  toMake: async (ctx) => (await NO()).toMakeCount(ctx),
  toValidate: async (ctx) => (await ND()).toValidateCount(ctx),
});
