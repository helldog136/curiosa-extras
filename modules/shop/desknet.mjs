// Shop (beta): the NETWORK INTERFACE of the messaging (desk.mjs), and the only file desk.mjs may import. It is the future contract `shop.network` v1: when the
// messaging becomes a module of its own (`shop-desk`), these functions become the calls of that contract, offered by the shop. The shop keeps the key and signs;
// the messaging never holds a key, never sees an address of the other shop's routes, and never reads a pairing row.
//
// What it offers:
//  - `peers(ctx)` / `peer(ctx, id)`: the paired shops as the messaging may see them: { id, name, state: "paired" | "suspended" | "ended", endedAt }. No key, no route.
//  - `send(ctx, pairingId, op, body, { id, now })`: one signed message (route `desk`), through every check of pairing.mjs (kill switches, address, key).
//    → { ok: true, body } (the other shop's signed answer) | { ok: false, code } (a fixed code: "closed", "refused", "limit", "network", ...).
//  - `registerReceiver({ onMessage, beforeEnd })`: the messaging says what to call when a signed `desk.*` message arrives (after every check of pairing.mjs
//    onSigned) and just before this shop ends a pairing. `receive` and `beforeEnd` are what the route and pairing.mjs call.
//  - `notify(ctx, key, vars, now)`: one e-mail to the owner through the shop's e-mail outbox (one per key: the caller groups by ticket and period).
//  - `order(ctx, netOrderId)`: what the messaging may know of a network order: { open, held, title, pairingId, frieze, todo } or null. Nothing personal: `frieze` is
//    the list of its points (netfrieze.mjs), `todo` the ONE next step of this shop ({ label, href, dialog }) or null.
//  - `design(ctx, designId)`: what the messaging may know of a design negotiated with the other shop: { pairingId, title, href, right } or null (`href`: the page
//    where the design is answered or changed, for the people with `right`).
//  - `orderTextErased(ctx, netOrderId, pairingId, now)`: the messages of an order were erased; the customer's text of that order goes too (T-081).
//  - `friezeBlock(ctx, steps)`: the block that draws a frieze (netfrieze.mjs), so the messaging never builds it itself.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const M = await import(`./mail.mjs${v}`);
const netOrders = () => import(`./netorder.mjs${v}`);   // read when needed: netorder.mjs makes the order tickets through desk.mjs
const Frieze = await import(`./netfrieze.mjs${v}`);
const designs = () => import(`./netdesign.mjs${v}`);   // read when needed: netdesign.mjs makes the design tickets through desk.mjs
const workshop = () => import(`./workshop.mjs${v}`);   // the orders this shop received as a workshop: through the contract shop.workshop (T-088 T4-1), never read here
export const friezeBlock = Frieze.friezeBlock;
/** The « Pay » block of an order's next step (netorder.mjs payLinkBlock: its host in clear, a new tab, the main button), or null. */
export const payBlock = async (ctx, href) => (await netOrders()).payLinkBlock(ctx, href);

/** The signed messages of the messaging (route `desk`). `desk.erase` only closes things: it passes the kill switches (pairing.mjs CLOSING). */
export const OPS = ["desk.open", "desk.msg", "desk.state", "desk.erase"];

const view = (p) => {
  const state = p.state === "paired" ? "paired" : p.state === "suspended" ? "suspended" : p.state === "ended" ? "ended" : null;
  return state ? { id: p.id, name: L.clean(p.peerName || hostOf(p.peerUrl), L.LIMITS.name), state, endedAt: Number(p.endedAt) || null } : null;
};
const hostOf = (url) => { try { return new URL(url).host; } catch { return ""; } };
export async function peers(ctx) { return (await Pair.listPairings(ctx)).map(view).filter(Boolean); }
export async function peer(ctx, id) { const p = await Pair.getPairing(ctx, id); return p ? view(p) : null; }

export async function send(ctx, pairingId, op, body, { id = null, now = Date.now() } = {}) {
  if (!OPS.includes(op)) return { ok: false, code: "refused" };
  const p = await Pair.getPairing(ctx, pairingId);
  if (!p || !p.peerKey || p.state === "ended") return { ok: false, code: "closed" };
  const r = await Pair.sendSigned(ctx, p, "desk", op, body, now, { id });
  if (r.ok) return { ok: true, body: r.body };
  return { ok: false, code: r.reason === "closed" ? "closed" : typeof r.code === "string" && r.code !== "network" ? r.code : "network" };
}

const RECEIVER = { onMessage: null, beforeEnd: null };
export function registerReceiver({ onMessage, beforeEnd } = {}) {
  if (typeof onMessage === "function") RECEIVER.onMessage = onMessage;
  if (typeof beforeEnd === "function") RECEIVER.beforeEnd = beforeEnd;
}
/** Given by the route `desk` to pairing.mjs onSigned: the message was verified and is from the paired shop. */
export async function receive(ctx, p, env, now = Date.now()) {
  const v2 = view(p);
  if (!RECEIVER.onMessage || !v2 || !OPS.includes(env.op)) return { ok: false, code: "refused" };
  return RECEIVER.onMessage(ctx, v2, { op: env.op, id: env.id, body: env.body }, now);
}
/** Called by pairing.mjs just before this shop ends a pairing (the pairing can still carry a signed message). Never throws. */
export async function beforeEnd(ctx, p, now = Date.now()) {
  try { const v2 = view(p); if (RECEIVER.beforeEnd && v2) await RECEIVER.beforeEnd(ctx, v2, now); } catch { /* ending must always be possible */ }
}

/** One e-mail to the owner, once per `key` (the shop's e-mail outbox): a fixed subject and a link, never the subject of a ticket nor a customer detail. */
export async function notify(ctx, key, vars = {}, now = Date.now()) {
  const url = `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/admin/instances/${ctx.instance.id}${vars.query ?? ""}`;
  return M.ownerNotice(ctx, String(key).slice(0, 150), "deskMailSubject", "deskMailBody", { number: String(vars.number ?? ""), url }, now);
}

/** The button of the next step of this shop on an order (a text key of the shop). */
const TODO_LABEL = { accept: "netAccept", ship: "netShip", pay: "netPay", redo: "netPaymentRedo" };
/** Where the next step leads: the payment page (pay: drawn by `payBlock`, its host in clear, a new tab, P-1), the module that makes payment links (redo), or the order. */
const todoLink = (x, kind) => (kind === "pay" ? { href: x.settlement.action.href, dialog: false, pay: true } : kind === "redo" ? { href: `/admin/instances/${x.settlement?.provider ?? ""}`, dialog: false } : { href: `?no=${x._row}`, dialog: true });
/** A network order as the messaging may know it (on either side: an order this shop received as a workshop comes from the contract shop.workshop, orderRef). */
export async function order(ctx, netOrderId) {
  const NO = await netOrders();
  const x = await NO.getNetOrder(ctx, "client", "", netOrderId);
  if (!x) return (await workshop()).orderRef(ctx, netOrderId);
  const kind = NO.todoOf(x);
  const todo = kind ? { label: TODO_LABEL[kind], ...todoLink(x, kind) } : null;
  return { open: !NO.ENDED.includes(x.state), held: NO.holdActive(x), title: String(x.title ?? ""), pairingId: x.pairing, frieze: Frieze.stepsOf(x), todo };
}
/** The messages of an order ticket were erased (desk.mjs eraseOrderText): the customer's text of that order goes with them (the workshop's eraseCustom, through the contract shop.workshop). Never throws. */
export async function orderTextErased(ctx, netOrderId, pairingId = null, now = Date.now()) { try { return await (await workshop()).customErase(ctx, String(netOrderId), pairingId, now); } catch { return false; } }
/** A design negotiated with a paired shop, as the messaging may know it (either side): { pairingId, title, href, right } or null. Nothing else (no visual, no key). */
export async function design(ctx, designId) { return (await designs()).view(ctx, designId); }
/** The network orders the person may name in a new « problem » ticket: { id, pairingId, label }, most recent first. */
export async function orders(ctx) {
  const NO = await netOrders();
  const own = (await NO.listNetOrders(ctx)).filter((x) => x.role === "client").map((x) => ({ id: x.id, pairingId: x.pairing, label: `${x.orderNumber} · ${x.qty} × ${x.title ?? ""}`, createdAt: Number(x.createdAt) || 0 }));
  const received = await (await workshop()).orderRefs(ctx);   // the orders received as a workshop (contract shop.workshop, T-088 T4-1)
  // both sides, most recent first; one side alone keeps its own order
  const all = own.length && received.length ? [...own, ...received].sort((a, b) => b.createdAt - a.createdAt) : own.length ? own : received;
  return all.map((x) => ({ id: x.id, pairingId: x.pairingId, label: x.label }));
}
