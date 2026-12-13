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
//  - `checkImage(ctx, pairingId, path, now)`: read ONCE a picture announced by the other shop, only under its PINNED address, and check its type by its content.
//  - `notify(ctx, key, vars, now)`: one e-mail to the owner through the shop's e-mail outbox (one per key: the caller groups by ticket and period).
//  - `order(ctx, netOrderId)`: what the messaging may know of a network order: { open, held, title } or null. Nothing personal.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Pair = await import(`./pairing.mjs${v}`);
const Addr = await import(`./netaddr.mjs${v}`);
const M = await import(`./mail.mjs${v}`);
const netOrders = () => import(`./netorder.mjs${v}`);   // read when needed: netorder.mjs makes the order tickets through desk.mjs

/** The signed messages of the messaging (route `desk`). `desk.erase` only closes things: it passes the kill switches (pairing.mjs CLOSING). */
export const OPS = ["desk.open", "desk.msg", "desk.state", "desk.erase"];
const PICTURE_PATH = /^\/uploads\/[0-9a-f-]{36}\.(png|jpg|webp)$/;
const PICTURE_TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

const view = (p) => {
  const state = p.state === "paired" ? "paired" : p.state === "suspended" ? "suspended" : p.state === "ended" ? "ended" : null;
  return state ? { id: p.id, name: String(p.peerName || hostOf(p.peerUrl)), state, endedAt: Number(p.endedAt) || null } : null;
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

/**
 * A picture the other shop announced: a path of this shape only, read once under the pinned address of the pairing (text and DNS checked), its type by its first
 * bytes and by the type the other site sends, its size bounded. → { ok: true, url, type, size } | { ok: false, code: "refused" | "unavailable" }
 */
export async function checkImage(ctx, pairingId, path, maxBytes) {
  const m = PICTURE_PATH.exec(String(path ?? ""));
  if (!m) return { ok: false, code: "refused" };
  const p = await Pair.getPairing(ctx, pairingId);
  if (!p?.peerUrl) return { ok: false, code: "refused" };
  const addr = await Addr.checkPeer(p.peerUrl);
  if (!addr.ok) return { ok: false, code: "refused" };
  const url = new URL(path, new URL(addr.base).origin).href;
  const r = await ctx.api.net.request({ url, method: "GET", timeoutMs: 15000, maxBytes, retry: 0 });
  if (!r?.ok) return { ok: false, code: r?.error === "too_large" ? "refused" : "unavailable" };
  const type = String(r.headers?.["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  const text = typeof r.text === "string" ? r.text : "";
  const NO = await netOrders();
  if (r.status !== 200 || type !== PICTURE_TYPES[m[1]] || NO.sniff(text) !== m[1] || text.length < 16 || text.length > maxBytes) return { ok: false, code: "refused" };
  return { ok: true, url, type: m[1], size: text.length };
}

/** One e-mail to the owner, once per `key` (the shop's e-mail outbox): a fixed subject and a link, never the subject of a ticket nor a customer detail. */
export async function notify(ctx, key, vars = {}, now = Date.now()) {
  const url = `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/admin/instances/${ctx.instance.id}${vars.query ?? ""}`;
  return M.ownerNotice(ctx, String(key).slice(0, 150), "deskMailSubject", "deskMailBody", { number: String(vars.number ?? ""), url }, now);
}

/** A network order as the messaging may know it (on either side). */
export async function order(ctx, netOrderId) {
  const NO = await netOrders();
  const x = (await NO.getNetOrder(ctx, "client", "", netOrderId)) ?? (await NO.listNetOrders(ctx)).find((y) => y.role === "workshop" && y.id === netOrderId) ?? null;
  if (!x) return null;
  return { open: !NO.ENDED.includes(x.state), held: NO.holdActive(x), title: String(x.title ?? ""), pairingId: x.pairing };
}
/** The network orders the person may name in a new « problem » ticket: { id, pairingId, label }, most recent first. */
export async function orders(ctx) {
  const NO = await netOrders();
  return (await NO.listNetOrders(ctx)).map((x) => ({ id: x.id, pairingId: x.pairing, label: `${x.role === "client" ? `${x.orderNumber} · ` : ""}${x.qty} × ${x.title ?? ""}` }));
}
