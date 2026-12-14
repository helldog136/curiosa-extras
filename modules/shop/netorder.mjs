// Shop (beta): NETWORK ORDERS between two paired shops (N6). Read with pairing.mjs (every signed message goes through its checks and limits), netcatalog.mjs
// (a quote is one order: consumeQuote) and netorderadmin.mjs (the screens). The route `net/order` gives `onMessage` to pairing.mjs onSigned; `net/artwork` is `artworkRoute`.
//
// On the SHOP THAT SELLS (the client):
//  - When the payment of an order is confirmed (orders.mjs markPaid), every product made by a workshop becomes ONE network order per option: a random id, the pairing,
//    the customer order, a COPY of the frozen quote, the lines, state "requested". The message `order` waits in a durable outbox (collection `netOutbox`, key
//    `<kind>:<id>`, like the e-mail outbox): retries with growing delays, the SAME message id with a fresh time and nonce (net.mjs retry), removed on the answer.
//    A suspended pairing sends nothing: the entry is put aside (`held`) and leaves again only when a person clicks « Send again » (T12, never by itself on the
//    lifting); after OUTBOX_MAX_AGE_MS the entry is dropped, never sent again, and the order says "not sent". Erasure messages (ERASE_OPS) pass a
//    suspension, and an ended pairing for 90 days after its end (pairing.mjs ERASE_AFTER_END_MS); nothing else leaves on an ended pairing.
//  - A quote is one order: a quote already used by an earlier network order of this shop is replaced by a fresh one before sending (one signed question); a fresh
//    quote above the price the customer paid on is never sent (the order says "not sent").
//  - The body: { netOrderId, quote (the copy), lines [{ workshopProductId, optionId, qty }], design { id, key }, delivery { name, address, country }, artworkRights,
//    custom? { label, text } }. The delivery is MINIMAL (no e-mail, no phone) and lives only in the outbox entry until it is acknowledged: the network order keeps
//    no copy. `custom` (T-081, custom.mjs): the customer's text of that line, only for a product whose validated design carries the customer text option; it lives
//    in the outbox entry like the delivery. Two lines with different texts are two network orders.
//  - The visual is NOT sent with an order any more: the design the workshop validated before the product went on sale (netdesign.mjs) carries it; the order names
//    that design by its id and key, and carries a read token of the design's visual for this order only (`artwork { token, expiresAt }`, withdrawn when the
//    workshop answers): `net/artwork?t=<token>` answers the path of a design's visual while its token holds (netdesign.mjs gives and withdraws the design's own).
//  - The workshop's answer (`order.answer`), its states (`order.state`: shipped, delivered, cancelled) and its receipt of erasure (`erase.receipt`) come back signed.
//    A refusal after the payment never moves money: the customer order is flagged and the task « Refund to make » leads to the existing refund window.
// On the WORKSHOP:
//  - `order` is checked in this order: its shape (strict), the quote (digest kept when it was issued, its time, its pairing, its currency), the product still
//    offered, the DESIGN it names (the workshop's own copy, validated, with the same key, for the same product, option and print zone: netdesign.mjs
//    designForOrder; else the fixed answer « design », and the shop that sells gets the task « Refund to make »), then the quote is marked used and the order kept,
//    state "requested". A `custom` text is taken only when that design carries the customer text option, with the same field name and within its longest length;
//    otherwise the whole order is refused (and counted against the pairing). The same id again answers the same (idempotent). Every refusal is a fixed answer: nothing the other shop sent is written back. The
//    amounts are those of the quote checked against the workshop's own digest, never a number of the message.
//  - Accept (one click: no preview per order, the design was validated before the sale; accepted only while that design is still validated with the same key,
//    AND once the visual, read again with the order's token, has the very content the design was validated with: another file under the same address refuses
//    the order with a fixed reason, and the shop that sells gets the task « Refund to make »; a site that does not answer lets the person try later) or
//    refuse (a reason and at least one idea of what can be done instead), then « Shipped » (tracking bounded) and « Delivered »: each one is a
//    signed message through the same outbox, with `seq` per order (greater than the last one; an older one that asks the current state answers OK).
//  - The customer's name and address, and the customer's text, are erased RETENTION after the order ends (setting `retentionDays`, 14 days at least), and NET_MAX_KEEP_MS after the order
//    arrived whatever its state, unless a dispute hold is on (it ends by itself after DISPUTE_HOLD_MS); also as soon as the shop that sold erased its customer's
//    details (signed `erase.request`). Then a signed `erase.receipt` tells the client. The journal lines carry ids and counters only.
// LIMITS (honest):
//  - The core gives a module no way to keep a copy of a file read from another site (`ctx.api.net` returns text, `ctx.api.files` only keeps files sent to this
//    site): the workshop reads a design's visual to check it (`fetchArtwork`) when the design arrives and again when it accepts an order, and keeps its checked
//    address, not a copy. Between those two reads the file is not watched. The token gates the path only: the
//    file itself is served by the client's site like every file sent to it.
//  - The type is checked on the first bytes as the core decodes them (text): a forged file that starts like an image passes that check.
//  - The content is compared by a hash of that decoded TEXT (bytes that are not valid text all become the same replacement character), weaker than a hash of the
//    bytes: two files that differ only in such bytes read as the same file. Modules read text only; the core gives no way to hash the bytes.
//  - An order's read token lasts TOKEN_TTL_MS: an order not accepted by then cannot be accepted (the file cannot be read again); it is NOT refused for a changed
//    visual (nothing says it changed): it stays « requested », and the window says so and leads to « Refuse » (R-D1b).
//  - One process (the whole network: see net.mjs).
import { createHash, randomBytes } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const Addr = await import(`./netaddr.mjs${v}`);
const Cat = await import(`./netcatalog.mjs${v}`);
const NP = await import(`./netprice.mjs${v}`);
const D = await import(`./data.mjs${v}`);
const M = await import(`./mail.mjs${v}`);
const deskOf = () => import(`./desk.mjs${v}`);
const Custom = await import(`./custom.mjs${v}`);
const settleOf = () => import(`./settlement.mjs${v}`);   // the settlement of each network order (settlement.mjs, contract "shop.settlement")   // the ticket of each network order (read when needed: desk.mjs reaches the network through desknet.mjs only)

export const TOKEN_TTL_MS = 7 * L.DAY;
export const ARTWORK_MAX_BYTES = 8 * 1024 * 1024;
/** An entry not sent after this long is dropped, never sent again (under the 7 days the other shop remembers a message id). */
export const OUTBOX_MAX_AGE_MS = 6 * L.DAY;
/** The workshop never keeps a customer's name and address longer than this after the order arrived, whatever its state (an order that never ends), unless a dispute hold is on. */
export const NET_MAX_KEEP_MS = 90 * L.DAY;
/** A dispute hold ends by itself after this long (it can be put on again): a hold never keeps the details for ever. */
export const DISPUTE_HOLD_MS = 90 * L.DAY;
/** Is the dispute hold of a workshop's order on now? An old hold without its end date ends DISPUTE_HOLD_MS after it was put (or after the order arrived). */
export const holdActive = (x, now = Date.now()) => x?.hold === true && now < (Number(x.holdUntil) || Number(x.holdAt ?? x.createdAt ?? 0) + DISPUTE_HOLD_MS);
const BACKOFF_MS = [L.MIN, 5 * L.MIN, 30 * L.MIN, 2 * L.HOUR, 12 * L.HOUR, 24 * L.HOUR];
const PAUSED_RETRY_MS = 10 * L.MIN;
export const REFUSAL_REASONS = ["rights", "feasibility", "capacity", "other"];
export const IDEAS_MAX = 500;
export const MAX_QTY = 99, MAX_LINES = 10;
export const STATES = ["requested", "accepted", "refused", "shipped", "delivered", "cancelled", "failed"];
/** States after which nothing more happens to an order (the visual's token is withdrawn; on the workshop the erasure delay starts). */
export const ENDED = ["refused", "delivered", "cancelled", "failed"];
const ART_PATH = /^\/uploads\/[0-9a-f-]{36}\.(png|jpg|webp)$/;
const ART_TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const NOID = /^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/;
const PID = /^[a-z2-7]{16}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const ARTWORK_PER_SOURCE_PER_HOUR = 60;

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const no = (code = "refused", abuse = false) => ({ ok: false, code, ...(abuse ? { abuse: true } : {}) });
const log = (ctx, action, data) => ctx.api.log?.write?.(data ? { action, data } : { action });
const hashOf = (token) => L.hashToken("netart", token);
/** The hash a visual's token is kept by (netdesign.mjs keeps it on the design to withdraw it). */
export const artTokenHash = hashOf;
/** The same visual on both shops: the hash of its path on the shop that sells (an `/uploads/` file is never rewritten). */
export const artworkHashOf = (path) => L.hashToken("netartwork", String(path ?? ""));
const contentHashOf = (text) => createHash("sha256").update(String(text ?? "")).digest("hex");
const stamp = (x, key, now) => ({ ...(x.stamps ?? {}), [key]: now });

// ── Storage ───────────────────────────────────────────────────────────────────────────────────────────────────
const keyOf = (role, pairing, id) => (role === "client" ? `c|${id}` : `w|${pairing}|${id}`);
export async function getNetOrder(ctx, role, pairing, id) {
  if (typeof id !== "string" || !NOID.test(id)) return null;
  const r = await ctx.api.store.getByKey("netOrders", keyOf(role, pairing, id));
  return r?.data ? { ...r.data, _row: r.id } : null;
}
/** A network order by its row id (the address of a screen carries the row id: never the id the two shops share). */
export async function byRow(ctx, rowId) {
  if (!L.idOk(rowId)) return null;
  const r = await ctx.api.store.get(rowId);
  const x = r?.data;
  if (!x || !["client", "workshop"].includes(x.role) || !NOID.test(String(x.id)) || !STATES.includes(x.state)) return null;
  const again = await getNetOrder(ctx, x.role, x.pairing, x.id);   // the row of THIS collection, never another row with look-alike fields
  return again?._row === r.id ? again : null;
}
export async function listNetOrders(ctx) {
  const out = [];
  let cursor = null;
  do { const p = await ctx.api.store.page("netOrders", { order: "desc", limit: 200, cursor }); for (const r of p.items) out.push({ ...r.data, _row: r.id }); cursor = p.next; } while (cursor && out.length < 2000);
  return out;
}
const strip = ({ _row, ...x }) => x;
/** One change of one network order at a time. `fn(x)` returns the new order, or null to leave it. */
async function change(ctx, x, fn) {
  return L.withLock(`${ctx.instance.key}|netorder|${x._row}`, async () => {
    const r = await ctx.api.store.get(x._row);
    if (!r?.data) return null;
    const cur = { ...r.data, _row: r.id };
    const next = await fn(cur);
    if (!next) return cur;
    await ctx.api.store.update(r.id, strip(next));
    return next;
  });
}
const nextSeq = (x, now) => Math.max((Number(x.outSeq) || 0) + 1, now);
/** One change of one network order (settlement.mjs keeps the settlement's ref and state on it). */
export const changeOrder = (ctx, x, fn) => change(ctx, x, fn);
/** The workshop tells the shop that sells the state of the settlement: a signed `order.settle` through the outbox, with the order's next `seq`. */
export async function queueSettle(ctx, x, settlement, now = Date.now()) {
  const y = await change(ctx, x, (z) => ({ ...z, outSeq: nextSeq(z, now) }));
  if (!y) return;
  await enqueue(ctx, `settle-${y.outSeq}`, y, { op: "order.settle", body: { netOrderId: y.id, seq: y.outSeq, settlement: { mode: String(settlement.mode), state: String(settlement.state), ...(payHref(settlement.action?.href) ? { action: { href: payHref(settlement.action.href) } } : {}) } } }, now);
  flushSoon(ctx);
}

// ── The print zone ──────────────────────────────────────────────────────────────────────────────────────────
/** The print zone as one text "x,y,w,h" (hundredths of a percent, whole numbers, as the catalogue sends it), "" when it does not hold. */
export function zoneKeyOf(z) {
  if (!isObj(z)) return "";
  const xs = [z.x, z.y, z.w, z.h];
  return xs.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 10_000) ? xs.join(",") : "";
}

// ── The outbox ────────────────────────────────────────────────────────────────────────────────────────────────
async function enqueue(ctx, kind, x, data, now) {
  const key = `${kind}:${x.id}`;
  if (await ctx.api.store.getByKey("netOutbox", key)) return;
  await ctx.api.store.add("netOutbox", { kind, netOrderId: x.id, role: x.role, pairing: x.pairing, orderId: x.orderId ?? "", attempts: 0, nextAt: now, at: now, ...data }, { key });
}
/**
 * The same durable outbox for another kind of signed message (netdesign.mjs): `ref` = { id, pairing }; `data` = { route, op, body, design } (`design`: which side's
 * design, for `dropped`). Sent in order with the orders' messages, held during a suspension, dropped after OUTBOX_MAX_AGE_MS like them.
 */
export const queue = (ctx, kind, ref, data, now = Date.now()) => enqueue(ctx, kind, { id: ref.id, role: "", pairing: ref.pairing, orderId: "" }, data, now);
const designOf = () => import(`./netdesign.mjs${v}`);
/** Every outbox entry of one customer order goes (its delivery address with it): called when the order's personal data is erased. */
export async function dropForOrder(ctx, orderId) {
  for (const r of (await ctx.api.store.page("netOutbox", { limit: 500 })).items) if (r.data?.orderId === orderId) await ctx.api.store.remove(r.id);
}

/** One pass of the outbox, in order. Safe to run any time, even twice at once. → counts */
export function flush(ctx, now = Date.now()) { return L.withLock(`${ctx.instance.key}|netoutbox`, () => flushNow(ctx, now)); }
async function flushNow(ctx, now) {
  const out = { sent: 0, waiting: 0, dropped: 0 };
  if (!Net.requireSingleServer(ctx).ok) return out;
  for (const row of (await ctx.api.store.page("netOutbox", { order: "asc", limit: 50 })).items) {
    const e = row.data;
    const drop = async (why) => { await ctx.api.store.remove(row.id); out.dropped++; if (e.kind === "order") await failed(ctx, e.netOrderId, why, now); if (e.design) await (await designOf()).dropped(ctx, e); };
    if (now - Number(e.at) > OUTBOX_MAX_AGE_MS) { await drop("old"); continue; }
    if (Number(e.nextAt) > now) { out.waiting++; continue; }
    const p = await Pair.getPairing(ctx, e.pairing);
    const erasing = ERASE_OPS.includes(e.op);
    // an ended pairing sends nothing, except an erasure within Pair.ERASE_AFTER_END_MS of the end (the other shop accepts it for as long)
    if (!p || !p.peerKey || (p.state === "ended" && !(erasing && Pair.erasableAfterEnd(p, e.op, now)))) { await drop("pairing"); continue; }
    let entry = {};
    const later = (ms) => ctx.api.store.update(row.id, { ...e, ...entry, nextAt: now + ms });
    // T12: an entry met while the pairing is suspended is PUT ASIDE (`held`): nothing leaves, nothing is counted, and it leaves again only when a person clicks
    // « Send again » once the pairing runs (releaseHeld); never by itself on the lifting. A message that only erases a customer's details always goes.
    if (e.held) { out.waiting++; continue; }
    if (p.state !== "paired" && !erasing) { await ctx.api.store.update(row.id, { ...e, held: true }); out.held = (out.held ?? 0) + 1; out.waiting++; continue; }
    if (!e.body) {
      const built = await buildOrder(ctx, e, now);
      if (built.drop) { await drop(built.drop); continue; }
      if (!built.ok) { await backoff(); continue; }
      entry = { body: built.body, msgId: Net.newMessageId(), delivery: null, custom: null };
      await ctx.api.store.update(row.id, { ...e, ...entry });
    }
    const body = entry.body ?? e.body, msgId = entry.msgId ?? e.msgId;
    const r = await Pair.sendSigned(ctx, p, e.route ?? "order", e.op ?? "order", body, now, { id: msgId });
    if (r.ok) { await ctx.api.store.remove(row.id); out.sent++; if (e.kind === "order") await sent(ctx, e.netOrderId, now); continue; }
    if (r.reason === "closed" || r.code === "closed" || r.code === "rate" || r.code === "limit") { await later(PAUSED_RETRY_MS); out.waiting++; continue; }
    if (r.code === "refused" || r.code === "design") { await drop(r.code); continue; }   // a fixed refusal of the other shop (« design »: the order names no validated design there): final
    await backoff();
    async function backoff() {
      const attempts = Number(e.attempts) + 1;
      if (attempts > BACKOFF_MS.length) { await drop("old"); return; }
      await ctx.api.store.update(row.id, { ...e, ...entry, attempts, nextAt: now + BACKOFF_MS[attempts - 1] });
      out.waiting++;
    }
  }
  if (out.dropped) await log(ctx, "shop.net.order.dropped", { count: out.dropped });
  return out;
}
/**
 * The messages that only ERASE a customer's details (and their receipt): they pass a suspension, like the other messages that only stop things, and an ENDED
 * pairing for Pair.ERASE_AFTER_END_MS after its end (90 days). Like every outbox entry they follow BACKOFF_MS and OUTBOX_MAX_AGE_MS, then are dropped.
 */
export const ERASE_OPS = ["erase.request", "erase.receipt"];
/** The entries put aside during a suspension, per pairing: Map pairingId → count. */
export async function heldByPairing(ctx) {
  const out = new Map();
  for (const r of (await ctx.api.store.page("netOutbox", { order: "asc", limit: 500 })).items) if (r.data?.held === true) out.set(r.data.pairing, (out.get(r.data.pairing) ?? 0) + 1);
  return out;
}
/** « Send again » (a person, right network.orders): the entries of this pairing put aside during its suspension leave on the next pass. Only while it runs. → { ok, count } */
export async function releaseHeld(ctx, pairingId) {
  const p = await Pair.getPairing(ctx, pairingId);
  if (!p || p.state !== "paired") return { ok: false, reason: "closed" };
  let count = 0;
  await L.withLock(`${ctx.instance.key}|netoutbox`, async () => {
    for (const r of (await ctx.api.store.page("netOutbox", { order: "asc", limit: 500 })).items) {
      if (r.data?.held === true && r.data.pairing === pairingId) { await ctx.api.store.update(r.id, { ...r.data, held: false, nextAt: 0 }); count++; await log(ctx, "shop.net.order", { order: r.data.netOrderId, state: "resent" }); }
    }
  });
  if (count) flushSoon(ctx);
  return { ok: true, count };
}
/** Send what can go now, without making anybody wait (an order paid, an answer given). */
const pending = (globalThis[Symbol.for("curiosa.shop.netPending")] ??= new Set());
export function flushSoon(ctx) {
  const p = flush(ctx).catch(() => {}).finally(() => pending.delete(p));
  pending.add(p);
  return p;
}
export const settle = () => Promise.all([...pending]);

// ── The shop that sells (client) ──────────────────────────────────────────────────────────────────────────────
/** A visual's token (a design's visual, netdesign.mjs): the path it opens, kept by its hash only, TOKEN_TTL_MS at most. `ref` = the design's id. */
export async function newArtToken(ctx, path, ref, now = Date.now()) {
  const token = randomBytes(32).toString("base64url");
  await ctx.api.store.add("netArtTokens", { ref, path, expiresAt: now + TOKEN_TTL_MS, revoked: false }, { key: hashOf(token) });
  return { token, expiresAt: now + TOKEN_TTL_MS };
}
/** Withdraw a visual's token (by its hash): `net/artwork` answers « unknown » from then on. */
export async function revokeToken(ctx, tokenHash) {
  const r = typeof tokenHash === "string" ? await ctx.api.store.getByKey("netArtTokens", tokenHash) : null;
  if (r && !r.data.revoked) await ctx.api.store.update(r.id, { ...r.data, revoked: true });
}
const nameOf = (c) => L.clean([c?.firstName, c?.lastName].filter(Boolean).join(" ") || c?.name, L.LIMITS.name);

/**
 * The payment of `order` is confirmed: one network order per product made by a workshop (its options apart), each waiting in the outbox. Idempotent: the customer
 * order notes the network orders made for it. Never throws, never blocks the order. → number of network orders made
 */
export async function onPaid(ctx, orderId, now = Date.now()) {
  try {
    return await L.withLock(`${ctx.instance.key}|order|${orderId}`, async () => {
      const order = await D.getOrder(ctx, orderId);
      if (!order || order.state !== "paid" || Array.isArray(order.netOrders)) return 0;
      const groups = new Map();
      for (const l of order.lines ?? []) {
        const n = l.net;
        if (!isObj(n) || !PID.test(String(n.pairing)) || !L.idOk(n.productId) || !L.idOk(n.variantId)) continue;
        // a line with a customer text is made apart: two different texts are two network orders (the key is kept in memory only)
        const custom = Custom.lineOf(l.custom);
        const k = `${n.pairing}|${n.productId}|${n.variantId}|${custom ? JSON.stringify([custom.label, custom.text]) : ""}`;
        const g = groups.get(k);
        if (g) g.qty += l.qty; else groups.set(k, { n, qty: l.qty, title: L.clean(l.title, L.LIMITS.title), custom });
      }
      if (!groups.size) return 0;
      const ids = [];
      const delivery = { name: nameOf(order.customer), address: L.clean(order.customer?.address, L.LIMITS.address, true), country: String(order.shipping?.country ?? "") };
      for (const { n, qty, title, custom } of groups.values()) {
        const id = Net.newMessageId();
        const quote = NP.quoteBody(n.quote) ? n.quote : null;
        // a quote is ONE order: one already used here is replaced by a fresh one when the order leaves
        const used = quote ? await ctx.api.store.getByKey("netQuoteUse", quote.quoteId) : null;
        if (quote && !used) await ctx.api.store.add("netQuoteUse", { netOrderId: id, expiresAt: Number(quote.validUntil) + Cat.QUOTE_KEEP_MS }, { key: quote.quoteId });
        const path = D.VISUAL_URL.test(String(n.visual ?? "")) ? n.visual : "";
        // the design validated before the sale, as the line kept it: its id and key travel with the order (no visual, no preview per order)
        const design = isObj(n.design) && typeof n.design.id === "string" && /^[0-9a-f]{64}$/.test(String(n.design.key)) ? { id: n.design.id, key: n.design.key } : null;
        const x = { id, role: "client", pairing: n.pairing, orderId: order.id, orderNumber: String(order.number).slice(0, 30), title, productId: n.productId, variantId: n.variantId, qty: Math.min(qty, MAX_QTY),
          zone: zoneKeyOf(n.zone), quote: quote && !used ? quote : null, unitCents: NP.quoteBody(n.quote)?.unitCents ?? 0, currency: String(n.currency || order.currency), visual: path, rights: n.rights === true,
          design, state: "requested", inSeq: 0, outSeq: 0, stamps: { requested: now }, createdAt: now, sentAt: null, reason: "", ideas: "", tracking: "", failed: "" };
        const rowId = await ctx.api.store.add("netOrders", x, { key: keyOf("client", n.pairing, id) });
        await enqueue(ctx, "order", { ...x, _row: rowId }, { op: "order", delivery, ...(custom ? { custom } : {}) }, now);
        ids.push(id);
        await log(ctx, "shop.net.order", { order: id, state: "requested" });
        await (await deskOf()).orderTicket(ctx, { pairingId: n.pairing, netOrderId: id, title: `${x.qty} × ${title}` }, now);
      }
      await D.saveOrder(ctx, { ...order, netOrders: ids });
      return ids.length;
    });
  } catch { return 0; }
}

/** The body of the order message, built when it first leaves (a fresh quote when the one of the line is used). → { ok, body } | { ok: false } (try later) | { drop: reason } */
async function buildOrder(ctx, e, now) {
  const x = await getNetOrder(ctx, "client", e.pairing, e.netOrderId);
  if (!x || x.state !== "requested") return { drop: "gone" };
  if (!x.design || !e.delivery?.name || !e.delivery?.address || !/^[A-Z]{2}$/.test(String(e.delivery.country))) return { drop: "incomplete" };
  let quote = x.quote;
  if (!quote) {
    const q = await Cat.askQuote(ctx, x.pairing, x.productId, x.variantId, now);
    if (!q.ok) return { ok: false };
    if (q.body.unitCents > x.unitCents || q.body.currency !== x.currency) return { drop: "price" };   // never above the price the customer paid on
    quote = q.quote;
    if (!(await ctx.api.store.getByKey("netQuoteUse", quote.quoteId))) await ctx.api.store.add("netQuoteUse", { netOrderId: x.id, expiresAt: Number(quote.validUntil) + Cat.QUOTE_KEEP_MS }, { key: quote.quoteId });
    await change(ctx, x, (y) => ({ ...y, quote }));
  }
  // R-D1: a read token of the design's visual for THIS order (TOKEN_TTL_MS at most), so the workshop reads the file again when it accepts and compares its content
  const dz = await (await designOf()).getShopDesign(ctx, x.design.id);
  const path = String(dz?.artwork?.path ?? "");
  if (!ART_PATH.test(path)) return { drop: "incomplete" };
  // one live token per order: a body built again (its entry was not kept) withdraws the token of the earlier build, which never left (the body is kept before it is sent)
  if (x.artTokenHash) await revokeToken(ctx, x.artTokenHash);
  const art = await newArtToken(ctx, path, x.id, now);
  await change(ctx, x, (y) => ({ ...y, artTokenHash: hashOf(art.token) }));
  return { ok: true, body: {
    netOrderId: x.id, quote, lines: [{ workshopProductId: x.productId, optionId: x.variantId, qty: x.qty }],
    design: { id: x.design.id, key: x.design.key }, artwork: { token: art.token, expiresAt: art.expiresAt }, delivery: e.delivery, artworkRights: x.rights === true,
    ...(Custom.lineOf(e.custom) ? { custom: Custom.lineOf(e.custom) } : {}),
  } };
}
async function sent(ctx, id, now) {
  for (const x of [await getNetOrder(ctx, "client", "", id)].filter(Boolean)) await change(ctx, x, (y) => ({ ...y, sentAt: now }));
}
/** The order could not leave (or was refused when it arrived): the customer order is flagged, the task « Refund to make » shows it. No money moves. */
async function failed(ctx, id, why, now) {
  const x = await getNetOrder(ctx, "client", "", id);
  if (!x || x.state !== "requested") return;
  await change(ctx, x, (y) => ({ ...y, state: "failed", failed: String(why).slice(0, 20), endedAt: now }));
  if (x.artTokenHash) await revokeToken(ctx, x.artTokenHash);
  await flagOrder(ctx, x.orderId, "net_failed", now);
  await log(ctx, "shop.net.order", { order: id, state: "failed" });
}
async function flagOrder(ctx, orderId, flag, now) {
  await L.withLock(`${ctx.instance.key}|order|${orderId}`, async () => {
    const o = await D.getOrder(ctx, orderId);
    if (!o) return;
    if (!o.flag) o.flag = flag;
    o.history = [...(o.history ?? []), { s: flag, at: new Date(now).toISOString(), by: "system" }].slice(-30);
    await D.saveOrder(ctx, o);
    await M.noteOwner(ctx, o, "flag", now);
  });
}

/** `net/artwork?t=<token>` on the client: the path of the visual while its token holds, else a fixed "unknown". Limited per source. */
export async function artworkRoute(request, ctx) {
  const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });
  const fp = Pair.sourceOf(ctx, request);
  if (L.limited(`netart|${ctx.instance.key}|${fp}`, ARTWORK_PER_SOURCE_PER_HOUR, L.HOUR)) return json({ ok: false, error: "rate" }, 429);
  const t = new URL(request.url).searchParams.get("t") ?? "";
  const r = TOKEN.test(t) ? await ctx.api.store.getByKey("netArtTokens", hashOf(t)) : null;
  if (!r?.data || r.data.revoked || Number(r.data.expiresAt) <= Date.now() || !ART_PATH.test(String(r.data.path))) return json({ ok: false, error: "unknown" }, 404);
  return json({ ok: true, path: r.data.path });
}

/** A signed message of the workshop about one of this shop's network orders. */
async function onClient(ctx, p, env, now) {
  const b = env.body;
  if (!isObj(b)) return no("refused", true);
  const x = await getNetOrder(ctx, "client", p.id, b.netOrderId);
  if (!x || x.pairing !== p.id) return no("refused");
  if (env.op === "erase.receipt") {
    if (!Number.isSafeInteger(b.erasedAt)) return no("refused", true);
    await change(ctx, x, (y) => ({ ...y, workshopErasedAt: y.workshopErasedAt ?? b.erasedAt }));
    return { ok: true, body: { netOrderId: x.id, state: x.state } };
  }
  if (!Number.isSafeInteger(b.seq) || b.seq < 1 || b.seq > now + Net.WINDOW_MS) return no("refused", true);
  if (env.op === "order.settle") return onSettle(ctx, x, b, now);
  const want = env.op === "order.answer" ? (b.decision === "accepted" ? "accepted" : b.decision === "refused" ? "refused" : null) : ["shipped", "delivered", "cancelled"].includes(b.state) ? b.state : null;
  if (!want) return no("refused", true);
  // older than what was applied: OK when it asks what is already true (the same message again), refused otherwise
  if (b.seq <= (Number(x.inSeq) || 0)) return x.state === want ? { ok: true, body: { netOrderId: x.id, state: x.state } } : no("refused");
  const from = { accepted: ["requested"], refused: ["requested"], shipped: ["accepted"], delivered: ["accepted", "shipped"], cancelled: ["requested", "accepted"] }[want];
  if (!from.includes(x.state)) return x.state === want ? { ok: true, body: { netOrderId: x.id, state: x.state } } : no("refused", true);
  const extra = {};
  if (want === "refused") {
    const reason = REFUSAL_REASONS.includes(b.reason) ? b.reason : null;
    const ideas = L.clean(b.ideas, IDEAS_MAX, true);
    if (!reason || !ideas) return no("refused", true);
    Object.assign(extra, { reason, ideas });
  }
  if (want === "shipped") extra.tracking = L.clean(b.tracking, L.LIMITS.tracking);
  const y = await change(ctx, x, (z) => (b.seq <= (Number(z.inSeq) || 0) ? null : { ...z, ...extra, state: want, inSeq: b.seq, stamps: stamp(z, want, now), ...(ENDED.includes(want) ? { endedAt: now } : {}) }));
  if (y?.state === want && y.inSeq === b.seq) {
    if (want === "refused" || want === "cancelled") await flagOrder(ctx, x.orderId, "net_refused", now);
    if (x.artTokenHash) await revokeToken(ctx, x.artTokenHash);   // read again at acceptance (or never: refused, cancelled): the order's token is no longer needed
    await log(ctx, "shop.net.order", { order: x.id, state: want });
  }
  return { ok: true, body: { netOrderId: x.id, state: want } };
}

/**
 * `order.settle` on the shop that sells: the state of the settlement, as the workshop's mode module says it. Strict fields; an older `seq` changes nothing.
 * `action` (optional, only with « pending »): `{ href }`, the https address of the payment page the workshop's payment module made (mode « paylink »). It is shown as
 * a plain « Pay » link; it never changes a state here (the workshop reads the payment back from its payment module and says « paid » by another `order.settle`).
 */
async function onSettle(ctx, x, b, now) {
  const S = await settleOf();
  const st = b.settlement;
  if (Object.keys(b).some((k) => !["netOrderId", "seq", "settlement"].includes(k)) || !isObj(st) || Object.keys(st).some((k) => !["mode", "state", "action"].includes(k))
    || !/^[a-z][a-z0-9-]{1,30}$/.test(String(st.mode)) || !S.STATES.includes(st.state)) return no("refused", true);
  let action = null;
  if (st.action !== undefined) {
    const href = isObj(st.action) && Object.keys(st.action).every((k) => k === "href") ? payHref(st.action.href) : "";
    if (!href || st.state !== "pending") return no("refused", true);
    action = { href };
  }
  if (b.seq <= (Number(x.settleSeq) || 0)) return { ok: true, body: { netOrderId: x.id, state: x.settlement?.state ?? "" } };
  await change(ctx, x, (z) => (b.seq <= (Number(z.settleSeq) || 0) ? null : { ...z, settleSeq: b.seq, settlement: { mode: st.mode, state: st.state, ...(action ? { action } : {}), at: now }, ...(st.state === "paid" && z.settlement?.state !== "paid" ? { stamps: { ...(z.stamps ?? {}), paid: now } } : {}) }));
  await log(ctx, "shop.net.order", { order: x.id, state: `settle_${st.state}` });
  return { ok: true, body: { netOrderId: x.id, state: st.state } };
}

// ── The workshop ──────────────────────────────────────────────────────────────────────────────────────────────
/** The only fields of an order message: anything else refuses it (and counts against the pairing). */
export const ORDER_FIELDS = ["netOrderId", "quote", "lines", "design", "artwork", "delivery", "artworkRights", "custom"];
/** What the workshop reads of an order message: known fields only (strict), bounded. Null when anything is missing, unknown or out of bounds. */
function orderBody(b) {
  if (!isObj(b) || Object.keys(b).some((k) => !ORDER_FIELDS.includes(k)) || !NOID.test(String(b.netOrderId)) || !isObj(b.quote) || !Array.isArray(b.lines) || b.lines.length < 1 || b.lines.length > MAX_LINES) return null;
  const lines = b.lines.map((l) => (isObj(l) && L.idOk(l.workshopProductId) && L.idOk(l.optionId) && Number.isSafeInteger(l.qty) && l.qty >= 1 && l.qty <= MAX_QTY ? { productId: l.workshopProductId, variantId: l.optionId, qty: l.qty } : null));
  const g = b.design, d = b.delivery, a = b.artwork;
  if (lines.includes(null) || !isObj(g) || typeof g.id !== "string" || typeof g.key !== "string" || !isObj(d) || typeof b.artworkRights !== "boolean") return null;
  if (!isObj(a) || Object.keys(a).some((k) => !["token", "expiresAt"].includes(k)) || !TOKEN.test(String(a.token)) || !Number.isSafeInteger(a.expiresAt)) return null;
  const delivery = { name: L.clean(d.name, L.LIMITS.name), address: L.clean(d.address, L.LIMITS.address, true), country: String(d.country ?? "") };
  if (!delivery.name || delivery.address.length < 5 || !/^[A-Z]{2}$/.test(delivery.country)) return null;
  const custom = customOf(b.custom);
  if (custom === false) return null;
  return { netOrderId: b.netOrderId, quote: b.quote, lines, design: g, artwork: { token: a.token, expiresAt: a.expiresAt }, delivery, rights: b.artworkRights, custom };
}
/**
 * The customer's text of an order message (T-081): absent → null; { label, text } with a clean label and ONE line of plain text (custom.mjs: control and direction
 * characters taken out again, TEXT_MAX_MAX characters at most) → it; anything else (another field, a line break, an empty or far too long text) → false (refused).
 */
function customOf(c) {
  if (c === undefined) return null;
  if (!isObj(c) || Object.keys(c).some((k) => !["label", "text"].includes(k)) || typeof c.label !== "string" || typeof c.text !== "string") return false;
  const t = Custom.cleanText(c.text, Custom.TEXT_MAX_MAX), label = L.clean(c.label, Custom.LABEL_MAX);
  return t.ok && t.text && label && label === c.label ? { label, text: t.text } : false;
}

/** The first characters of an image as the core decodes the bytes (text, invalid bytes as U+FFFD). → "png" | "jpg" | "webp" | null */
export function sniff(text) {
  const t = String(text ?? "");
  if (t.startsWith("�PNG\r\n\u001a\n")) return "png";
  if (/^�{3}/.test(t)) return "jpg";
  if (/^RIFF[\s\S]{1,4}WEBP/.test(t)) return "webp";
  return null;
}
/**
 * Read the client's visual ONCE (the visual of a design, netdesign.mjs): only a path under the client's PINNED address (never another site), its token answered by the client, then the file: type by its
 * content, matching its name and the type the client's site sends, size bounded. → { ok: true, artwork } | { ok: false, code: "refused" | "unavailable" }
 */
export async function fetchArtwork(ctx, p, art, now = Date.now()) {
  if (!ART_PATH.test(art.path)) return no("refused");   // a path of this shape only: no other site, no other folder
  if (art.expiresAt <= now || art.expiresAt > now + TOKEN_TTL_MS + Net.WINDOW_MS) return no("refused");
  const addr = await Addr.checkPeer(p.peerUrl);
  if (!addr.ok) return no("refused");
  const origin = new URL(addr.base).origin;
  const ok = await ctx.api.net.request({ url: `${addr.base}/net/artwork?t=${encodeURIComponent(art.token)}`, method: "GET", timeoutMs: 8000, maxBytes: 4096, retry: 0 });
  if (!ok?.ok) return no("unavailable");
  if (ok.status !== 200 || ok.json?.ok !== true || ok.json.path !== art.path) return no("refused");
  const url = new URL(art.path, origin).href;
  const r = await ctx.api.net.request({ url, method: "GET", timeoutMs: 15000, maxBytes: ARTWORK_MAX_BYTES, retry: 0 });
  if (!r?.ok) return no(r?.error === "too_large" ? "refused" : "unavailable");
  const ext = art.path.split(".").pop();
  const type = String(r.headers?.["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  const text = typeof r.text === "string" ? r.text : "";
  if (r.status !== 200 || type !== ART_TYPES[ext] || sniff(text) !== ext || text.length < 16) return no("refused");
  return { ok: true, artwork: { url, type: ext, size: text.length, checkedAt: now }, contentHash: contentHashOf(text) };
}

/** `order` on the workshop: see the head of this file. Called by pairing.mjs onSigned after every check of the message. */
async function onOrder(ctx, p, env, now) {
  if (p.role !== "supplier") return no("refused", true);
  const b = orderBody(env.body);
  if (!b) return no("refused", true);
  const known = await getNetOrder(ctx, "workshop", p.id, b.netOrderId);
  if (known) return { ok: true, body: { netOrderId: known.id, state: known.state } };   // the same order again: the same answer
  const terms = await Pair.workshopTerms(ctx);
  if (!terms) return no("closed");
  if (!(await (await settleOf()).canTake(ctx, p))) return no("closed");   // the way of settling the other shop chose is not ready here: no order is taken (the tab says why)
  const q = NP.quoteBody(b.quote);
  if (!q || q.currency !== L.currencyOf(ctx) || b.lines.some((l) => l.productId !== q.productId || l.variantId !== q.variantId)) return no("refused");
  const peek = await Cat.consumeQuote(ctx, p.id, b.quote, now, { mark: false });
  if (!peek.ok) return no(peek.reason === "single_server" ? "unavailable" : "refused");
  const product = await D.getProduct(ctx, q.productId);
  if (!product?.variants.some((x) => x.id === q.variantId) || !Cat.offeredOf(product)) return no("closed");
  // the design validated before the sale, with the SAME key: else the fixed answer « design » (the shop that sells then has the order to refund)
  const design = await (await designOf()).designForOrder(ctx, p, b.design, q);
  if (!design) { await log(ctx, "shop.net.order", { order: b.netOrderId, state: "refused_design" }); return no("design"); }
  // a customer's text only for a design the workshop validated WITH the customer text option, the same field name, within its longest length: else a broken rule
  if (b.custom && !(isObj(design.custom) && design.custom.label === b.custom.label && Custom.lengthOf(b.custom.text) <= Number(design.custom.max))) {
    await log(ctx, "shop.net.order", { order: b.netOrderId, state: "refused_custom" });
    return no("refused", true);
  }
  return L.withLock(`${ctx.instance.key}|netorderin|${p.id}|${b.netOrderId}`, async () => {
    const again = await getNetOrder(ctx, "workshop", p.id, b.netOrderId);
    if (again) return { ok: true, body: { netOrderId: again.id, state: again.state } };
    const used = await Cat.consumeQuote(ctx, p.id, b.quote, now);   // a quote is ONE order (threat M8)
    if (!used.ok) return no("refused");
    const qty = b.lines.reduce((n, l) => n + l.qty, 0);
    // the visual, its placement and its print zone are those of the validated design (its checked address: « See the visual »)
    const x = { id: b.netOrderId, role: "workshop", pairing: p.id, productId: q.productId, variantId: q.variantId, title: L.clean(product.title, L.LIMITS.title), qty,
      unitCents: used.quote.unitCents, currency: used.quote.currency, quoteId: used.quote.quoteId, quote: used.quote, zone: design.zone, placement: design.placement,
      artwork: { url: design.artwork.url, type: design.artwork.type, size: design.artwork.size, checkedAt: design.artwork.checkedAt }, rights: b.rights, delivery: b.delivery, ...(b.custom ? { custom: b.custom } : {}),
      designId: design.id, designKey: design.key, artworkHash: design.artwork.hash, contentHash: design.artwork.contentHash, artToken: b.artwork.token, artExpiresAt: b.artwork.expiresAt, inSeq: 0, stamps: { requested: now },
      state: "requested", outSeq: 0, createdAt: now, tracking: "", reason: "", ideas: "", hold: false, erasedAt: null };
    await ctx.api.store.add("netOrders", x, { key: keyOf("workshop", p.id, x.id) });
    await log(ctx, "shop.net.order", { order: x.id, state: "requested" });
    await (await deskOf()).orderTicket(ctx, { pairingId: p.id, netOrderId: x.id, title: `${qty} × ${x.title}` }, now);
    await M.ownerNotice(ctx, `netorder:${x.id}`, "netMailSubject", "netMailBody", { url: `${String(ctx.api.siteUrl ?? "").replace(/\/+$/, "")}/admin/instances/${ctx.instance.id}` }, now);
    M.flushSoon(ctx);
    return { ok: true, body: { netOrderId: x.id, state: "requested" } };
  });
}

/** The route `net/order` gives this to pairing.mjs onSigned. */
export async function onMessage(ctx, p, env, now = Date.now()) {
  if (env.op === "order") return onOrder(ctx, p, env, now);
  if (env.op === "erase.request") return onEraseRequest(ctx, p, env, now);
  if (p.role !== "client") return no("refused", true);
  return onClient(ctx, p, env, now);
}

/** A change made by the workshop: the new state is kept, then the signed message waits in the outbox. */
async function move(ctx, x, from, to, extra, body, now, guard = () => true) {
  let done = false;
  const y = await change(ctx, x, (z) => {
    if (!from.includes(z.state) || !guard(z)) return null;
    done = true;
    const seq = nextSeq(z, now);
    return { ...z, ...(typeof extra === "function" ? extra(z, seq) : extra), state: to, outSeq: seq, stamps: stamp(z, to, now), ...(ENDED.includes(to) ? { endedAt: now } : {}) };
  });
  if (!done) return { ok: false, reason: "state" };
  const kind = to === "accepted" || to === "refused" ? "answer" : `state-${to}`;
  const op = to === "accepted" || to === "refused" ? "order.answer" : "order.state";
  await enqueue(ctx, kind, y, { op, body: { netOrderId: y.id, seq: y.outSeq, ...(typeof body === "function" ? body(y) : body) } }, now);
  await log(ctx, "shop.net.order", { order: y.id, state: to });
  flushSoon(ctx);
  return { ok: true, order: y };
}
/**
 * The address of a payment page given by the workshop (P-1): https on the default port, no user name or password, a public DNS name, bounded; "" otherwise. The shop that
 * sells cannot know which payment module the workshop uses: the WORKSHOP's payment-link module holds the address to the hosts its payment module declares
 * (`describe().checkoutHosts`), and the shop that sells always writes the host in clear next to « Pay », opened in a new tab, never fetched (so no redirect is followed here).
 */
export function payHref(u) {
  if (typeof u !== "string" || u.length > 500 || /[\s\u0000-\u001f]/.test(u)) return "";
  let x;
  try { x = new URL(u); } catch { return ""; }
  // P-1: https on the default port, no user name or password, a public DNS name (never an IP literal, `localhost` or a local name): the rules of a peer's address
  if (x.protocol !== "https:" || x.username || x.password || !Net.checkPeerAddress(`https://${x.host}`).ok) return "";
  return x.toString();
}
/**
 * The « Pay » block (the shop that sells, P-1): the host written in clear, then ONE link that opens in a new tab with no referrer, drawn as the page's main button
 * (R3: when a payment is due it is THE thing to do), 44 px tall (R27). Null when the address does not hold. Every text is escaped.
 */
export function payLinkBlock(ctx, u) {
  const href = payHref(u);
  if (!href) return null;
  const host = new URL(href).hostname;
  return { type: "html", html: `<p class="text-sm">${L.esc(ctx.t("netPayLeave", { host }))}</p><p><a href="${L.esc(href)}" target="_blank" rel="noopener noreferrer" data-primary="" class="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-chip bg-accent px-4 py-2 text-sm font-medium text-accent-fg">${L.esc(ctx.t("netPay"))}</a></p>` };
}
/** The host of a payment address, written in clear next to « Pay » (the person sees where they go before leaving this site). "" when the address does not hold. */
export function payHost(u) {
  const href = payHref(u);
  return href ? new URL(href).hostname : "";
}
/**
 * May the workshop make (ship, deliver) this order? With the way of settling « paylink » only once its settlement is PAID (read back from the payment module by
 * the mode); « invoice » keeps its own rule (no wait). The mode is the settlement's, or the pairing's while the settlement is not open yet.
 */
export async function productionAllowed(ctx, x) {
  const mode = x?.settlement?.mode ?? (await Pair.getPairing(ctx, x?.pairing))?.settlementMode;
  return mode !== "paylink" || x?.settlement?.state === "paid";
}
/**
 * Accept in one click: no preview per order. Only while the design the order names is still VALIDATED here with the SAME key (a design sent again since then
 * names another key): else { ok: false, reason: "design" } and the order can only be refused.
 */
export async function accept(ctx, x, now = Date.now()) {
  if (!(await settleReady(ctx, x))) return { ok: false, reason: "settle" };
  if (!(await designStill(ctx, x))) return { ok: false, reason: "design" };
  // R-D1: the file behind the validated address is read again, with this order's token, and must be the very file the design was validated with
  const again = await artworkAgain(ctx, x, now);
  if (again === "unavailable") return { ok: false, reason: "artwork" };
  // R-D1b: the order's read token expired (the order waited too long): nothing says the file changed, so the order is NOT refused for that; it stays « requested »
  // and the person decides (the window says why it cannot be accepted any more and leads to « Refuse » with a reason of their own)
  if (again === "expired") return { ok: false, reason: "artworkExpired" };
  if (again !== "same") {
    const r = await refuse(ctx, x, { reason: "feasibility", ideas: ctx.t("designIdeaFileChanged") }, now);
    return { ok: false, reason: r.ok ? "designFile" : "state" };
  }
  const r = await move(ctx, x, ["requested"], "accepted", {}, { decision: "accepted" }, now);
  if (r.ok) await (await settleOf()).openFor(ctx, r.order, now);
  return r;
}
/** Is the design a workshop's order names still validated here, with the same key, for the same product, option and print zone? */
export async function designStill(ctx, x) {
  return Boolean(x?.role === "workshop" && (await (await designOf()).designForOrder(ctx, { id: x.pairing }, { id: String(x.designId ?? ""), key: String(x.designKey ?? "") }, { productId: x.productId, variantId: x.variantId })));
}
/**
 * The design's visual read again at acceptance (R-D1: the path is in the key, its bytes are not): the order's own token, the pinned address, the same checks as the
 * first read (fetchArtwork). → "same" | "changed" (another file, or a token the shop no longer answers) | "unavailable" (the shop's site does not answer: try later)
 * | "expired" (the order's token is past its end, or within ARTWORK_EXPIRY_MARGIN_MS of it: the file is not read, nothing is said about its content)
 */
export async function artworkAgain(ctx, x, now = Date.now()) {
  const p = await Pair.getPairing(ctx, x.pairing);
  const d = await (await designOf()).getWorkshopDesign(ctx, x.pairing, String(x.designId ?? ""));
  if (!p || !d?.artwork?.contentHash || typeof x.artToken !== "string") return "changed";
  if (artworkExpired(x, now)) return "expired";
  const r = await fetchArtwork(ctx, p, { path: d.artwork.path, token: x.artToken, expiresAt: Number(x.artExpiresAt) || 0 }, now);
  if (!r.ok) return r.code === "unavailable" ? "unavailable" : "changed";
  return L.sameHash(r.contentHash, d.artwork.contentHash) ? "same" : "changed";
}
/** Room left for the two shops' clocks: a token this close to its end counts as expired (the shop that sells may already answer « unknown »). */
export const ARTWORK_EXPIRY_MARGIN_MS = 5 * L.MIN;
/** Is the read token of a workshop's order past its end (R-D1b)? Then the order can no longer be accepted, and it is not refused for a « changed » visual either. */
export const artworkExpired = (x, now = Date.now()) => x?.role === "workshop" && x.state === "requested" && (Number(x.artExpiresAt) || 0) - ARTWORK_EXPIRY_MARGIN_MS <= now;
/** The way of settling of the order's pairing is ready on this workshop (else nothing is accepted: the order waits). */
async function settleReady(ctx, x) {
  const p = await Pair.getPairing(ctx, x.pairing);
  return (await settleOf()).canTake(ctx, p);
}
/** The settlement hears what happened to the order (settlement.mjs forwards it while the gate is open, else the next pass). */
async function settleEvent(ctx, r, event, now) {
  if (r.ok && r.order?.settlement?.ref) await (await settleOf()).forward(ctx, r.order, event, now);
  return r;
}
/** A refusal needs a reason of the list AND at least one written idea of what can be done instead. → { ok } | { ok: false, errors: { reason?, ideas? } } */
export function refuse(ctx, x, { reason, ideas } = {}, now = Date.now()) {
  const errors = {};
  if (!REFUSAL_REASONS.includes(reason)) errors.reason = "reason";
  const text = L.clean(ideas, IDEAS_MAX, true);
  if (text.length < 3) errors.ideas = "ideas";
  if (Object.keys(errors).length) return Promise.resolve({ ok: false, errors });
  return move(ctx, x, ["requested"], "refused", { reason, ideas: text }, { decision: "refused", reason, ideas: text }, now).then((r) => settleEvent(ctx, r, "refused", now));
}
export async function ship(ctx, x, { tracking = "" } = {}, now = Date.now()) {
  if (!(await productionAllowed(ctx, x))) return { ok: false, reason: "unpaid" };
  const t = L.clean(tracking, L.LIMITS.tracking);
  return move(ctx, x, ["accepted"], "shipped", { tracking: t }, { state: "shipped", tracking: t }, now).then((r) => settleEvent(ctx, r, "shipped", now));
}
export const deliver = async (ctx, x, now = Date.now()) => (!(await productionAllowed(ctx, x)) ? { ok: false, reason: "unpaid" } : move(ctx, x, ["accepted", "shipped"], "delivered", { deliveredAt: now }, { state: "delivered" }, now).then((r) => settleEvent(ctx, r, "delivered", now)));

/** Keep (or stop keeping) a workshop's order for a dispute: a hold ends by itself DISPUTE_HOLD_MS later. */
export const setHold = (ctx, x, on, now = Date.now()) => change(ctx, x, (z) => (on === true ? { ...z, hold: true, holdAt: now, holdUntil: now + DISPUTE_HOLD_MS } : { ...z, hold: false, holdUntil: null }));

/** Erase the customer's name and address of one workshop's order, then tell the shop that sold (signed `erase.receipt`). → the order, or null when nothing changed. */
async function eraseDelivery(ctx, x, now) {
  const y = await change(ctx, x, (z) => (z.erasedAt || holdActive(z, now) ? null : { ...withoutCustom(z), delivery: { name: "", address: "", country: z.delivery?.country ?? "" }, erasedAt: now }));
  if (y?.erasedAt !== now) return null;
  await enqueue(ctx, "receipt", y, { op: "erase.receipt", body: { netOrderId: y.id, erasedAt: now } }, now);
  await (await deskOf()).eraseOrderText(ctx, y.id, { now });   // the messages of the order go with its name and address, here and (signed) at the shop that sold
  return y;
}
/** A workshop's order without the customer's text (it goes with the name and address). */
const withoutCustom = (z) => { const { custom, ...rest } = z; return custom ? { ...rest, customErased: true } : rest; };
/**
 * The messages of an order were erased (desk.mjs, through desknet.mjs): on the workshop, the customer's text of that order goes too, at once, unless a dispute hold
 * is on (then it goes with the name and address when the hold ends: a dispute may be about the text itself). Idempotent. → true when a text was erased.
 */
export async function eraseCustom(ctx, netOrderId, pairingId = null, now = Date.now()) {
  for (const x of await listNetOrders(ctx)) {
    if (x.role !== "workshop" || x.id !== netOrderId || (pairingId && x.pairing !== pairingId) || !x.custom || holdActive(x, now)) continue;
    await change(ctx, x, (z) => (z.custom && !holdActive(z, now) ? withoutCustom(z) : null));
    return true;
  }
  return false;
}
/** `erase.request` on the workshop: the customer's details were erased at the shop that sold; erase them here now (or when the dispute hold ends). */
async function onEraseRequest(ctx, p, env, now) {
  if (p.role !== "supplier" || !isObj(env.body)) return no("refused", true);
  const x = await getNetOrder(ctx, "workshop", p.id, env.body.netOrderId);
  if (!x) return no("refused");
  if (!x.erasedAt) {
    await change(ctx, x, (z) => (z.eraseRequested ? null : { ...z, eraseRequested: true }));
    if (await eraseDelivery(ctx, { ...x, eraseRequested: true }, now)) { await log(ctx, "shop.net.erased", { orders: 1 }); flushSoon(ctx); }
  }
  const y = await getNetOrder(ctx, "workshop", p.id, x.id);
  return { ok: true, body: { netOrderId: x.id, erased: Boolean(y?.erasedAt) } };
}
/**
 * The shop that sold erased its customer's details (retention.mjs): every network order of that customer order asks its workshop to erase them too (signed
 * `erase.request`, through the outbox). The workshop answers with its receipt. Never throws.
 */
export async function requestErase(ctx, orderId, now = Date.now()) {
  try {
    let n = 0;
    for (const x of await listNetOrders(ctx)) {
      if (x.role === "client" && x.orderId === orderId) await (await deskOf()).eraseOrderText(ctx, x.id, { now });   // the messages of the order go with its name and address
      if (x.role !== "client" || x.orderId !== orderId || x.workshopErasedAt || x.eraseRequestedAt || !x.sentAt) continue;
      await change(ctx, x, (z) => ({ ...z, eraseRequestedAt: now }));
      await enqueue(ctx, "erasereq", x, { op: "erase.request", body: { netOrderId: x.id } }, now);
      n++;
    }
    if (n) flushSoon(ctx);
    return n;
  } catch { return 0; }
}

/**
 * The workshop's erasure: RETENTION days (setting `retentionDays`) after an order ended, unless it is kept for a dispute, the customer's name and address go; the
 * client is told by a signed `erase.receipt`. Bounded, safe to replay. → { erased }
 */
export async function runRetention(ctx, now = Date.now()) {
  const delay = L.retentionDaysOf(ctx) * L.DAY;
  let erased = 0;
  for (const x of await listNetOrders(ctx)) {
    if (erased >= L.LIMITS.erasePerPass) break;
    if (x.role !== "workshop" || x.erasedAt || holdActive(x, now)) continue;
    const ended = ["refused", "delivered", "cancelled"].includes(x.state) && Number(x.endedAt ?? x.deliveredAt ?? now) + delay <= now;
    const tooOld = Number(x.createdAt) + NET_MAX_KEEP_MS <= now;   // an order that never ends: its details go anyway
    if (!ended && !tooOld && !x.eraseRequested) continue;
    if (await eraseDelivery(ctx, x, now)) erased++;
  }
  if (erased) { await log(ctx, "shop.net.erased", { orders: erased }); flushSoon(ctx); }
  return { erased };
}

// ── Counts for the dashboard ──────────────────────────────────────────────────────────────────────────────────
/**
 * What THIS shop must do about its network orders, ONE kind per order (never counted twice): "accept" (an order that arrived, the workshop), "ship" (an accepted
 * order), "pay" / "redo" (way of settling « paylink »). → the kind, or null
 */
export function todoOf(x) {
  const paylink = x.settlement?.mode === "paylink";
  if (x.role === "client") return x.state === "accepted" && paylink && x.settlement.state === "pending" && x.settlement.action?.href ? "pay" : null;
  if (x.state === "requested") return "accept";
  if (x.state !== "accepted") return null;
  if (!paylink) return "ship";
  // paylink: made only once paid; a link that ended unpaid (expired, refused by the payment module, cut by a kill switch) is « Payment to redo »
  return x.settlement.state === "paid" ? "ship" : ["failed", "cancelled"].includes(x.settlement.state) ? "redo" : null;
}
const countOf = async (ctx, kind) => { try { return (await listNetOrders(ctx)).filter((x) => todoOf(x) === kind).length; } catch { return 0; } };
/** Orders a workshop can accept in one click (right network.orders). */
export const toAcceptCount = (ctx) => countOf(ctx, "accept");
export const toShipCount = (ctx) => countOf(ctx, "ship");
/** The workshop's dashboard task « Orders to make »: an order to accept or to ship (each order once). */
/** (paylink) A payment to redo is a step to make the order: it is counted here too. The shop that sells finds « Pay » in « To do by you » (the core allows 6 tasks). */
export async function toMakeCount(ctx) { try { return (await listNetOrders(ctx)).filter((x) => ["accept", "ship", "redo"].includes(todoOf(x))).length; } catch { return 0; } }
/** Network orders refused, cancelled or not sent whose customer order still holds money to give back (right setup). */
export async function toRefund(ctx) {
  const R = await import(`./refunds.mjs${v}`);
  const out = [];
  for (const x of await listNetOrders(ctx)) {
    if (x.role !== "client" || !["refused", "cancelled", "failed"].includes(x.state)) continue;
    const o = await D.getOrder(ctx, x.orderId);
    if (o && R.refundedCents(o, "main") < Number(o.total ?? 0)) out.push({ x, o });
  }
  return out;
}
export async function toRefundCount(ctx) { try { return (await toRefund(ctx)).length; } catch { return 0; } }
export const _test = { orderBody, customOf };
