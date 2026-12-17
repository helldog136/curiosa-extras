// Shop (beta): the SWITCH of the workshop side (T-088 lot T2). The routes `net/*` of the shop (one network identity: one key, one table of pairings, one pinned
// address) hand every message meant for a WORKSHOP to this file, which passes it to the provider of the contract `shop.workshop` v1; the shop requires that
// contract as OPTIONAL (shop-custom-items will offer it). The shop never imports the workshop's code for these messages.
//
// The contract `shop.workshop` v1 (what a provider offers; the shop calls it, its caller is the shop). The shop requires it with `optional: true` (manifest,
// since 0.5.1, T-088 T2b): without an active provider the core answers « unavailable », read as no provider (an older manifest got « undeclared », read the same).
//  - handle({ op, pairing, body, now }) → { ok: true, body } | { ok: false, code, abuse? }: one signed message for the workshop, AFTER every check of pairing.mjs
//    onSigned (signature, pinned key, kill switches, limits, `seq`). `op` is one of OPS. `pairing` = { id, role, state, peerId, peerName, settlementMode,
//    termsVersionAccepted } (host.mjs pairingView: no key, no address). `code` is one of CODES (the fixed refusals of netroutes.mjs); `abuse: true` counts
//    against the pairing. The shop signs the answer with its key (the provider never holds it).
//  - terms() → { version, terms } | null: the workshop terms the shop publishes on `net/terms` (with its name and the hash of its key).
//  - availability({ productId, variantId }) → { state: "unknown" }: not used yet (T-090, lot T8).
//
// WITHOUT A PROVIDER (shop-custom-items not installed, or uninstalled), or when it does not answer: every workshop message gets the FIXED answer « closed »
// (NOT_A_WORKSHOP: « this shop is not a workshop », the shape of the signed refusals that exist), `net/terms` answers « not offered ».
// The workshop's two dashboard tasks (orders to accept or to ship, designs to answer) are NOT in the contract (T-088 T4-1: `counts` removed): the module that
// holds the workshop's orders and designs counts them itself and declares the tasks on its own page (R35). Until lot T4 they are the shop's tasks, counted by
// the provider inside the shop (`count` below, workshop.internal.mjs `tasks`), and 0 when the shop looks for its workshop through the core.
// Never an error, never a journal line, never a line on the console: the shop alone works as a shop that sells. A message of a pairing where this shop is not
// the workshop is a broken rule, with or without a provider (the first check of every handler, kept here).
//
// Until lot T4 moves the workshop code out, the provider is INTERNAL (workshop.internal.mjs, the workshop files of the shop); `hooks.internal = false` makes the
// shop look for the provider through the core instead, as it will after T4 (the tests use it to see the shop without a workshop).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const internal = () => import(`./workshop.internal.mjs${v}`);
const Pair = () => import(`./pairing.mjs${v}`);
const Host = () => import(`./host.mjs${v}`);

/** The name and version of the contract. */
export const SERVICE = "shop.workshop";
export const VERSION = 1;
/** The signed messages a workshop answers. */
export const OPS = Object.freeze(["catalog.list", "quote.ask", "order", "design.submit", "design.withdraw", "erase.request"]);
/** The fixed refusals a provider may answer (netroutes.mjs ANSWERS); anything else is « refused ». */
export const CODES = Object.freeze(["refused", "closed", "unavailable", "limit", "design"]);
/** The workshop's dashboard counts (orders to make, designs to answer): counted inside the shop only, never asked through the core (not in the contract). */
export const COUNTS = Object.freeze(["toMake", "toValidate"]);
/** « This shop is not a workshop »: the fixed answer without a provider (the signed refusal « closed », never counted against the pairing). */
export const NOT_A_WORKSHOP = Object.freeze({ ok: false, code: "closed" });
const BROKEN_RULE = Object.freeze({ ok: false, code: "refused", abuse: true });
/** Where the provider is: inside the shop (until T4), or through the core (`internal: false`). */
export const hooks = { internal: true };

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** One call of the contract through the core, or null (no provider, not declared, failed, no such method): never throws, never writes anything. */
async function remote(ctx, method, args) {
  try {
    const r = await ctx.api?.services?.call?.(SERVICE, method, args);   // required as optional: no active provider → « unavailable », read as « no provider »
    return r?.ok === true ? r.value : null;
  } catch { return null; }
}
/** A provider's answer to `handle`, by its fields only. */
function answerOf(x) {
  if (isObj(x) && x.ok === true && isObj(x.body)) return { ok: true, body: x.body };
  if (isObj(x) && x.ok === false) return { ok: false, code: CODES.includes(x.code) ? x.code : "refused", ...(x.abuse === true ? { abuse: true } : {}) };
  return NOT_A_WORKSHOP;
}

/** The handler of a signed workshop message, given to pairing.mjs onSigned by the routes: (ctx, pairing row, envelope, now) → { ok, body } | { ok: false, code, abuse? }. */
export async function handle(ctx, p, env, now = Date.now()) {
  if (!OPS.includes(env?.op) || p?.role !== "supplier") return BROKEN_RULE;
  if (hooks.internal) return (await internal()).provider.handle(ctx, env.op, p, env, now);
  return answerOf(await remote(ctx, "handle", { op: env.op, pairing: (await Host()).pairingView(p), body: env.body, now }));
}
/** A handler for a route that carries both sides (`order`, `design`): the workshop's messages here, the others to the shop that sells (`client`). */
export const split = (client) => (ctx, p, env, now = Date.now()) => (OPS.includes(env?.op) ? handle(ctx, p, env, now) : client(ctx, p, env, now));

/** The published terms of the provider, by their fields: { version, terms } or null. */
async function termsOf(ctx) {
  if (hooks.internal) return (await internal()).provider.terms(ctx);
  const t = await remote(ctx, "terms", {});
  const P = await Pair();
  const terms = isObj(t) && Number.isSafeInteger(t.version) && t.version >= 1 ? P.safeTerms(t.terms) : null;
  return terms && Array.isArray(terms.settlementModes) && terms.settlementModes.length ? { version: t.version, terms } : null;
}
/** The answer of `net/terms` (pairing.mjs termsAnswerOf), or null: « not offered ». */
export async function termsAnswer(ctx) { return (await Pair()).termsAnswerOf(ctx, await termsOf(ctx)); }

/** One dashboard count of the workshop (COUNTS), a whole number: the provider inside the shop counts it; through the core, nothing is asked and it is 0. */
export async function count(ctx, name) {
  if (!COUNTS.includes(name) || !hooks.internal) return 0;
  const n = await (await internal()).tasks[name](ctx);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

/** The availability of a workshop's option (T-090, lot T8): « unknown » until then, whatever the provider says. */
export async function availability(ctx, option) {
  const a = hooks.internal ? await (await internal()).provider.availability(ctx, option) : await remote(ctx, "availability", isObj(option) ? { productId: option.productId, variantId: option.variantId } : {});
  return { state: isObj(a) && a.state === "unknown" ? a.state : "unknown" };
}
