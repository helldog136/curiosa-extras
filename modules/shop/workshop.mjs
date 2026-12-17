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
// What the files that stay in the shop read or change of the workshop's own rows, so that none of them reads those rows itself (T-088 T4-1):
//  - orderRef({ id }) → { open, held, title, pairingId, frieze, todo } | null: a network order the workshop received, as the messaging may know it (desknet.mjs
//    `order`: the points of its frieze, the ONE next step of the workshop { label, href, dialog } or null; nothing personal).
//  - orderRefs() → [{ id, pairingId, label, createdAt }]: the network orders the workshop received, most recent first (the messaging's « problem » ticket).
//  - designRef({ id }) → { pairingId, title, href, right } | null: a design the workshop received, as the messaging may know it (netdesign.mjs `view`).
//  - retention({ now }) → { ok }: the workshop's own erasure of the customer's details of its ended orders (the shop's hourly task `retention`).
//  - customErase({ netOrderId, pairingId, now }) → { erased }: the messages of an order were erased: the customer's text of the workshop's order goes too.
//  - answerDropped({ pairingId, designId, seq, result }) → { ok }: the shop's outbox gave up a design answer of the workshop: the workshop may answer again.
// The provider inside the shop gets exactly the same arguments as a provider through the core, and every answer is read by its fields the same way.
//
// WITHOUT A PROVIDER (shop-custom-items not installed, or uninstalled), or when it does not answer: every workshop message gets the FIXED answer « closed »
// (NOT_A_WORKSHOP: « this shop is not a workshop », the shape of the signed refusals that exist), `net/terms` answers « not offered », and each method above its
// fixed answer: no order (null, []), no design (null), nothing erased, nothing done.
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
/** The methods of the contract (a closed list). */
export const METHODS = Object.freeze(["handle", "terms", "availability", "orderRef", "orderRefs", "designRef", "retention", "customErase", "answerDropped"]);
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
/** One call of the contract: the provider inside the shop (until T4) or through the core, with the SAME arguments; its answer is read by the caller's checks. */
async function ask(ctx, method, args) {
  return hooks.internal ? (await internal()).provider[method](ctx, args) : remote(ctx, method, args);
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
  return answerOf(await ask(ctx, "handle", { op: env.op, pairing: (await Host()).pairingView(p), body: env.body, now }));
}
/** A handler for a route that carries both sides (`order`, `design`): the workshop's messages here, the others to the shop that sells (`client`). */
export const split = (client) => (ctx, p, env, now = Date.now()) => (OPS.includes(env?.op) ? handle(ctx, p, env, now) : client(ctx, p, env, now));

/**
 * The published terms of the workshop, by their fields: { version, terms, modes } or null (no provider, no terms, or terms without a way of settling).
 * `modes` = terms.settlementModes. The ONLY way the shop reads the workshop's terms (T-088 T4-1): its invitations, `pair.commit`, `net/terms` and the tab
 * « Paired shops » (pairing.workshop.mjs, pairadmin.mjs).
 */
export async function terms(ctx) {
  const t = await ask(ctx, "terms", {});
  const P = await Pair();
  const safe = isObj(t) && Number.isSafeInteger(t.version) && t.version >= 1 ? P.safeTerms(t.terms) : null;
  return safe && Array.isArray(safe.settlementModes) && safe.settlementModes.length ? { version: t.version, terms: safe, modes: safe.settlementModes } : null;
}
/** The answer of `net/terms` (pairing.mjs termsAnswerOf), or null: « not offered ». */
export async function termsAnswer(ctx) { return (await Pair()).termsAnswerOf(ctx, await terms(ctx)); }

/** One dashboard count of the workshop (COUNTS), a whole number: the provider inside the shop counts it; through the core, nothing is asked and it is 0. */
export async function count(ctx, name) {
  if (!COUNTS.includes(name) || !hooks.internal) return 0;
  const n = await (await internal()).tasks[name](ctx);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

/** The availability of a workshop's option (T-090, lot T8): « unknown » until then, whatever the provider says. */
export async function availability(ctx, option) {
  const a = await ask(ctx, "availability", isObj(option) ? { productId: option.productId, variantId: option.variantId } : {});
  return { state: isObj(a) && a.state === "unknown" ? a.state : "unknown" };
}

// ── The workshop's own rows, as the files of the shop may know them (T-088 T4-1) ─────────────────────────────
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const textOf = (x, max) => (typeof x === "string" && x.length <= max ? x : null);
const STEP_KEYS = ["requested", "payment", "production", "shipped", "delivered"], MARKS = ["done", "current", "next"];
const TODO_LABELS = ["netAccept", "netShip", "netPaymentRedo"];
/** A page of the workshop: its own page (`?no=<row>`, `?design=<row>`), or the same on the page of another instance, or the page of a module (« Payment to redo »). */
const HREF = /^(\/admin\/instances\/[A-Za-z0-9_-]{1,100})?\?(no|design)=[A-Za-z0-9_-]{1,100}$|^\/admin\/instances\/[A-Za-z0-9_-]{0,100}$/;
function friezeOf(f) {
  if (f === null) return null;
  if (!Array.isArray(f) || f.length > STEP_KEYS.length) return undefined;
  const out = f.map((s) => (isObj(s) && STEP_KEYS.includes(s.key) && MARKS.includes(s.mark) && (s.at === null || Number.isSafeInteger(s.at)) ? { key: s.key, mark: s.mark, at: s.at } : null));
  return out.includes(null) ? undefined : out;
}
function todoOf(t) {
  if (t === null) return null;
  return isObj(t) && TODO_LABELS.includes(t.label) && typeof t.href === "string" && HREF.test(t.href) && typeof t.dialog === "boolean" ? { label: t.label, href: t.href, dialog: t.dialog } : undefined;
}
/** An order view by its fields, or null. */
function orderViewOf(x) {
  if (!isObj(x) || typeof x.open !== "boolean" || typeof x.held !== "boolean" || textOf(x.title, 400) === null || !ID.test(String(x.pairingId))) return null;
  const frieze = friezeOf(x.frieze), todo = todoOf(x.todo);
  return frieze === undefined || todo === undefined ? null : { open: x.open, held: x.held, title: x.title, pairingId: x.pairingId, frieze, todo };
}
/** What the messaging may know of a network order the workshop received, or null (no provider, unknown order). */
export async function orderRef(ctx, netOrderId) {
  if (typeof netOrderId !== "string" || !ID.test(netOrderId)) return null;
  return orderViewOf(await ask(ctx, "orderRef", { id: netOrderId }));
}
/** The network orders the workshop received, for a « problem » ticket: [{ id, pairingId, label, createdAt }], most recent first; [] without a provider. */
export async function orderRefs(ctx) {
  const list = await ask(ctx, "orderRefs", {});
  if (!Array.isArray(list)) return [];
  return list.slice(0, 2000).filter((x) => isObj(x) && ID.test(String(x.id)) && ID.test(String(x.pairingId)) && textOf(x.label, 600) !== null && Number.isSafeInteger(x.createdAt))
    .map((x) => ({ id: x.id, pairingId: x.pairingId, label: x.label, createdAt: x.createdAt }));
}
/** What the messaging may know of a design the workshop received, or null (no provider, unknown design). */
export async function designRef(ctx, designId) {
  if (typeof designId !== "string" || !ID.test(designId)) return null;
  const d = await ask(ctx, "designRef", { id: designId });
  return isObj(d) && ID.test(String(d.pairingId)) && textOf(d.title, 400) !== null && typeof d.href === "string" && HREF.test(d.href) && d.right === "network.orders"
    ? { pairingId: d.pairingId, title: d.title, href: d.href, right: d.right } : null;
}
/** The workshop's own erasure of the customer's details of its ended orders (the shop's hourly task). Nothing without a provider. */
export async function retention(ctx, now = Date.now()) { await ask(ctx, "retention", { now }); }
/** The messages of an order were erased: the customer's text of the workshop's order goes too. → true when a text was erased; false without a provider. */
export async function customErase(ctx, netOrderId, pairingId = null, now = Date.now()) {
  const r = await ask(ctx, "customErase", { netOrderId: String(netOrderId), pairingId: typeof pairingId === "string" ? pairingId : null, now });
  return isObj(r) && r.erased === true;
}
/** The shop's outbox gave up a design answer of the workshop (`e` its entry): the workshop may answer that design again. Nothing without a provider. */
export async function answerDropped(ctx, e) {
  await ask(ctx, "answerDropped", { pairingId: String(e?.pairing ?? ""), designId: String(e?.body?.designId ?? ""), seq: Number(e?.body?.seq), result: String(e?.body?.result ?? "") });
}
