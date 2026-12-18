// Shop (beta): MESSAGES AND TICKETS between two paired shops (N7). Everything of the messaging lives in this file; it imports NOTHING from the rest of the shop
// except its network interface, desknet.mjs (tests/shop-desk.test.mjs checks it), so it can become a module of its own later through a `shop.network` contract.
// The shop signs; this file never holds a key.
//
// A TICKET exists on both shops with the same id: { id, pairingId, type, orderId, number (local), subject, createdBy, createdAt, state, epoch, resolvedBy, resolvedAt,
// outSeq, inSeq, lastFrom, lastAt, linkedTo }. Three types: "order" (made by itself with each network order, on both sides: its id is "o" + the order's id),
// "design" (made by itself with each DESIGN negotiated before a product goes on sale, on both sides: its id is "g" + the design's id, netdesign.mjs; or written by
// a person) and "problem" (written by a person). Its MESSAGES are append-only: { ticketId, pairingId, from: "me" | "peer", seq, text, at, epoch, reopen, sent }.
// Each shop numbers ITS OWN messages of a ticket 1, 2, 3... (`seq`, signed). The other shop applies them in that order only: an older one again answers OK
// (idempotent), a gap answers « need <n> » in the signed answer and the sender sends again what is missing from its own copy (a message is never invented).
// Neither shop can change or delete a message of the other: there is no such message. Deleting here (end of a pairing) deletes here only.
//
// STATES. Shared: active, resolved, closed. Shown: « Open » (active, the other shop wrote last: to do by you), « Waiting for the other shop » (active, you wrote last),
// « Resolved », « Closed ».
//  - Resolved: proposed by either shop. A new message written after it was seen opens the ticket again (`reopen`).
//  - Closed: by the shop that did NOT propose « Resolved », or by itself AUTO_CLOSE_MS after « Resolved » (never while its order is in progress). Final: a message
//    written to a closed ticket opens a NEW ticket linked to it.
//  - COLLISION RULE. Every change of state raises `epoch` by one (both shops count the same changes). A change with a higher epoch applies; an older one answers OK
//    and changes nothing; two changes with the SAME epoch (made at the same time on both sides) are settled by RANK: closed > resolved > active. Both shops apply the
//    same rule, so they end in the same state, and a state never goes back without a message written after it was seen.
// SENDING. A durable outbox (`deskOutbox`): in order per ticket, retries with growing delays, the same message id each time (net.mjs retry: a fresh time and nonce),
// removed on the answer. A suspended pairing sends nothing: its entries are put aside (`held`) and go only when a person clicks « Send again »; after
// OUTBOX_MAX_AGE_MS an entry is dropped and its message says « Not delivered ». A suspended or ended pairing makes its tickets read-only.
// LIMITS per pairing, sending AND receiving (named constants below): messages per minute and per hour, open tickets, open « design » tickets. Above them: a person reads « Too many messages »; the other shop gets the fixed answer « limit », and repeated abuse suspends the pairing (pairing.mjs).
// TEXT ONLY in this beta. A message holds words and nothing else: no file field, no picture, no file API is called here. A received message whose `files` is not
// empty is REFUSED (the fixed answer « refused », nothing stored, never shown). Pictures come later, when the core can re-encode an image.
// PRIVACY. A closed ticket is erased CLOSED_KEEP_MS after it was closed. The messages of an ORDER ticket are erased with the customer's details of that order
// (netorder.mjs calls `eraseOrderText` where the name and address go, on each shop); the shop that erases tells the other one by a signed `desk.erase` for that
// ticket (durable, through the outbox), which erases its copy at once. The ticket itself (number, subject, state) stays.
// E-MAILS. One per ticket and per hour at most, to the owner: the ticket number and a link, never the subject nor a word of a message.
// JOURNAL. Ticket id, seq, size and type only.
// NOTHING here moves money or changes an order: a ticket only holds words.
import { randomBytes } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Net = await import(`./desknet.mjs${v}`);

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const TEXT_MAX = 1000;
export const SUBJECT_MAX = 80;
export const MSGS_PER_MINUTE = 10;
export const MSGS_PER_HOUR = 120;
export const MSGS_PER_TICKET = 500;
export const OPEN_TICKETS_MAX = 200;
export const OPEN_DESIGN_MAX = 10;
export const AUTO_CLOSE_MS = 14 * DAY;
export const MAIL_PERIOD_MS = HOUR;
export const OUTBOX_MAX_AGE_MS = 6 * DAY;
export const ERASE_AFTER_END_MS = 30 * DAY;
export const CLOSED_KEEP_MS = 180 * DAY;
export const SEARCH_MAX = 80;
export const TYPES = ["order", "design", "problem"];
export const STATES = ["active", "resolved", "closed"];
/** The collision rule: the more advanced state wins between two changes of the same epoch. */
export const RANK = { active: 0, resolved: 1, closed: 2 };
export const SHOWN = ["open", "waiting", "resolved", "closed"];
export const RIGHT = "network.orders";
const BACKOFF_MS = [MIN, 5 * MIN, 30 * MIN, 2 * HOUR, 12 * HOUR, 24 * HOUR];
const PAUSED_RETRY_MS = 10 * MIN;
const TID = /^[A-Za-z0-9][A-Za-z0-9_-]{7,80}$/;

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const no = (code = "refused", abuse = false) => ({ ok: false, code, ...(abuse ? { abuse: true } : {}) });
const log = (ctx, action, data) => ctx.api.log?.write?.({ action, data });

// ── Small tools of its own (the file imports nothing else of the shop) ────────────────────────────────────────
const LOCKS = (globalThis[Symbol.for("curiosa.shop.deskLocks")] ??= new Map());
async function lock(key, fn) {
  const prev = LOCKS.get(key) ?? Promise.resolve();
  let release;
  const tail = prev.then(() => new Promise((r) => { release = r; }));
  LOCKS.set(key, tail);
  await prev;
  try { return await fn(); } finally { release(); if (LOCKS.get(key) === tail) LOCKS.delete(key); }
}
/** Characters that are never kept: control characters (but the line break) and the ones that turn text around or hide it (bidi, line and paragraph separators). */
const STRIP = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff\ufff9-\ufffb]/g;
/** A message as it is kept and shown: plain text (never HTML or Markdown: every screen shows it as text), NFC, no control or bidi character, at most three lines in a row. */
export function plainText(raw, max = TEXT_MAX, multiline = true) {
  let t = String(raw ?? "").normalize("NFC").replace(/\r\n?/g, "\n").replace(STRIP, "");
  t = multiline ? t.replace(/\n{3,}/g, "\n\n") : t.replace(/\s+/g, " ");
  return t.trim().slice(0, max);
}
/** A short random id (letters and digits first). */
const newId = () => { for (;;) { const s = randomBytes(12).toString("base64url"); if (/^[A-Za-fh-np-z0-9]/.test(s)) return s; } };   // never "o" or "g" first: the marks of an ORDER ticket (`o<netOrderId>`) and of a DESIGN ticket (`g<designId>`)
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** The live search: plain words found in the texts (ctx.search when the core offers it). Never a regular expression; the query is bounded. */
export function matches(ctx, parts, raw) {
  const q = String(raw ?? "").trim().slice(0, SEARCH_MAX);
  if (!q) return true;
  if (typeof ctx.search?.matches === "function") return ctx.search.matches(parts, q);
  const hay = fold(parts.filter(Boolean).join(" "));
  return fold(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
/** Is there something that looks like a customer's e-mail address, phone number or bank account in the text? A warning only: it protects nothing. */
export function looksPersonal(text) {
  const t = String(text ?? "");
  return /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t) || /(?:\+|\b0)\d[\d .-]{7,}\d/.test(t) || /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}/.test(t);
}

// ── Storage ───────────────────────────────────────────────────────────────────────────────────────────────────
const keyOf = (pairingId, id) => `${pairingId}|${id}`;
export async function getTicket(ctx, pairingId, id) {
  if (typeof id !== "string" || !TID.test(id)) return null;
  const r = await ctx.api.store.getByKey("deskTickets", keyOf(pairingId, id));
  return r?.data ? { ...r.data, _row: r.id } : null;
}
/** A ticket by its row id (the address of a screen carries the row id). */
export async function byRow(ctx, rowId) {
  if (typeof rowId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(rowId)) return null;
  const r = await ctx.api.store.get(rowId);
  const t = r?.data;
  if (!t || !TID.test(String(t.id)) || !TYPES.includes(t.type)) return null;
  const again = await getTicket(ctx, t.pairingId, t.id);
  return again?._row === r.id ? again : null;
}
export async function listTickets(ctx, max = 2000) {
  const out = [];
  let cursor = null;
  do { const p = await ctx.api.store.page("deskTickets", { order: "desc", limit: 200, cursor }); for (const r of p.items) out.push({ ...r.data, _row: r.id }); cursor = p.next; } while (cursor && out.length < max);
  return out;
}
export async function messagesOf(ctx, t) {
  const out = [];
  let cursor = null;
  do { const p = await ctx.api.store.listByKey("deskMsgs", keyOf(t.pairingId, t.id), { limit: 200, cursor }); for (const r of p.items) out.push({ ...r.data, _row: r.id }); cursor = p.next; } while (cursor && out.length < MSGS_PER_TICKET * 2 + 10);
  return out.sort((a, b) => a.at - b.at || (a.from === b.from ? a.seq - b.seq : a.from < b.from ? -1 : 1));
}
const strip = ({ _row, ...x }) => x;
/** One change of one ticket at a time. `fn(t)` returns the new ticket, or null to leave it. */
async function change(ctx, t, fn) {
  return lock(`${ctx.instance.key}|desk|${t.pairingId}|${t.id}`, async () => {
    const cur = await getTicket(ctx, t.pairingId, t.id);
    if (!cur) return null;
    const next = await fn(cur);
    if (!next) return cur;
    await ctx.api.store.update(cur._row, strip(next));
    return { ...next, _row: cur._row };
  });
}
async function nextNumber(ctx) {
  return lock(`${ctx.instance.key}|desknumber`, async () => {
    const r = await ctx.api.store.getByKey("deskCounter", "n");
    const n = Number(r?.data?.n ?? 0) + 1;
    if (r) await ctx.api.store.update(r.id, { n }); else await ctx.api.store.add("deskCounter", { n }, { key: "n" });
    return n;
  });
}
async function addTicket(ctx, t) {
  return lock(`${ctx.instance.key}|desk|${t.pairingId}|${t.id}`, async () => {
    const known = await getTicket(ctx, t.pairingId, t.id);
    if (known) return { ticket: known, fresh: false };
    const data = { number: await nextNumber(ctx), state: "active", epoch: 0, resolvedBy: "", resolvedAt: null, closedAt: null, outSeq: 0, inSeq: 0, lastFrom: "", lastAt: t.createdAt, linkedTo: "", ...t };
    const row = await ctx.api.store.add("deskTickets", data, { key: keyOf(t.pairingId, t.id) });
    await log(ctx, "shop.desk.state", { ticket: t.id, state: "open", type: t.type });
    return { ticket: { ...data, _row: row }, fresh: true };
  });
}

/** What a ticket says to THIS shop: open (to do by you), waiting (for the other shop), resolved, closed. */
export const shownOf = (t) => (t.state === "closed" ? "closed" : t.state === "resolved" ? "resolved" : t.lastFrom === "me" ? "waiting" : "open");
const openTicket = (t) => t.state !== "closed";

// ── Limits per pairing (sending: "out", receiving: "in") ──────────────────────────────────────────────────────
/** Count one message against the limits of one pairing and one direction. → true when it fits (and is counted), false above a limit (nothing counted). */
export async function take(ctx, dir, pairingId, { messages = 1 } = {}, now = Date.now()) {
  return lock(`${ctx.instance.key}|deskrate|${dir}|${pairingId}`, async () => {
    const key = `${dir}|${pairingId}`;
    const r = await ctx.api.store.getByKey("deskRate", key);
    const c = r?.data ?? {};
    const m = now - Number(c.minAt ?? 0) < MIN ? { minAt: c.minAt, min: Number(c.min) } : { minAt: now, min: 0 };
    const h = now - Number(c.hourAt ?? 0) < HOUR ? { hourAt: c.hourAt, hour: Number(c.hour) } : { hourAt: now, hour: 0 };
    if (m.min + messages > MSGS_PER_MINUTE || h.hour + messages > MSGS_PER_HOUR) return false;
    const next = { ...m, min: m.min + messages, ...h, hour: h.hour + messages };
    if (r) await ctx.api.store.update(r.id, next); else await ctx.api.store.add("deskRate", next, { key });
    return true;
  });
}

// ── The outbox ────────────────────────────────────────────────────────────────────────────────────────────────
/** The stable id of each logical message: a retry, a resend after a gap, and the first try carry the same one (the other shop recognises it). */
const msgIdOf = (t, kind, n) => `d${t.id}.${kind}${n}`;
async function enqueue(ctx, t, op, body, msgId, now) {
  const key = `${t.pairingId}|${msgId}`;
  if (await ctx.api.store.getByKey("deskOutbox", key)) return;
  await ctx.api.store.add("deskOutbox", { pairingId: t.pairingId, ticketId: t.id, op, body, msgId, attempts: 0, nextAt: now, at: now, held: false }, { key });
}
const msgBody = (t, m) => ({ ticketId: t.id, seq: m.seq, text: m.text, at: m.at, epoch: m.epoch, reopen: m.reopen === true });
const openBody = (t, m) => ({ ticketId: t.id, type: t.type, subject: t.subject, orderId: t.orderId || "", linkedTo: t.linkedTo || "", createdAt: t.createdAt, first: msgBody(t, m) });
async function setSent(ctx, t, seq, sent) {
  for (const m of await messagesOf(ctx, t)) if (m.from === "me" && m.seq === seq && m.sent !== sent) await ctx.api.store.update(m._row, { ...strip(m), sent });
}

/** One pass of the outbox, in order per ticket. Safe to run any time, even twice at once. → counts */
export function flush(ctx, now = Date.now()) { return lock(`${ctx.instance.key}|deskoutbox`, () => flushNow(ctx, now)); }
async function flushNow(ctx, now) {
  const out = { sent: 0, waiting: 0, dropped: 0, held: 0 };
  const blocked = new Set();
  for (const row of (await ctx.api.store.page("deskOutbox", { order: "asc", limit: 100 })).items) {
    const e = row.data, tk = `${e.pairingId}|${e.ticketId}`;
    const t = await getTicket(ctx, e.pairingId, e.ticketId);
    const drop = async () => { await ctx.api.store.remove(row.id); out.dropped++; if (t && Number.isSafeInteger(e.body?.seq ?? e.body?.first?.seq)) await setSent(ctx, t, e.body.seq ?? e.body.first.seq, "dropped"); };
    if (!t) { await ctx.api.store.remove(row.id); continue; }
    if (now - Number(e.at) > OUTBOX_MAX_AGE_MS) { await drop(); continue; }
    if (blocked.has(tk)) { out.waiting++; continue; }
    if (e.held) { out.held++; blocked.add(tk); continue; }
    if (Number(e.nextAt) > now) { out.waiting++; blocked.add(tk); continue; }
    const p = await Net.peer(ctx, e.pairingId);
    if (!p || p.state === "ended") { await drop(); continue; }
    if (p.state === "suspended" && e.op !== "desk.erase") { await ctx.api.store.update(row.id, { ...e, held: true }); out.held++; blocked.add(tk); continue; }   // never sent again without a click
    const r = await Net.send(ctx, e.pairingId, e.op, e.body, { id: e.msgId, now });
    if (r.ok && Number.isSafeInteger(r.body?.need)) {
      // the other shop misses some of our messages: send them again from our own copy, in order, then this one on the next pass
      await resendFrom(ctx, t, r.body.need, Number(e.body.seq ?? e.body.first?.seq ?? 0), now);
      await ctx.api.store.update(row.id, { ...e, nextAt: now });
      out.waiting++; blocked.add(tk); continue;
    }
    if (r.ok) {
      await ctx.api.store.remove(row.id); out.sent++;
      const seq = e.body.seq ?? e.body.first?.seq;
      if (Number.isSafeInteger(seq)) await setSent(ctx, t, seq, true);
      continue;
    }
    blocked.add(tk);
    if (["closed", "limit", "rate", "unavailable"].includes(r.code)) { await ctx.api.store.update(row.id, { ...e, nextAt: now + PAUSED_RETRY_MS }); out.waiting++; continue; }
    if (r.code === "refused") { await drop(); continue; }   // a fixed refusal of the other shop: final
    const attempts = Number(e.attempts) + 1;
    if (attempts > BACKOFF_MS.length) { await drop(); continue; }
    await ctx.api.store.update(row.id, { ...e, attempts, nextAt: now + BACKOFF_MS[attempts - 1] });
    out.waiting++;
  }
  if (out.dropped) await log(ctx, "shop.net.order.dropped", { count: out.dropped });   // the same line as the other network messages given up
  return out;
}
/** Send again our messages `from` .. `before - 1` of one ticket, from our own copy, with their own stable ids (a message is never rewritten). */
async function resendFrom(ctx, t, from, before, now) {
  const mine = (await messagesOf(ctx, t)).filter((m) => m.from === "me" && m.seq >= from && m.seq < before).sort((a, b) => a.seq - b.seq);
  for (const m of mine) {
    const first = m.seq === 1 && t.createdBy === "me" && t.type !== "order";
    const r = await Net.send(ctx, t.pairingId, first ? "desk.open" : "desk.msg", first ? openBody(t, m) : msgBody(t, m), { id: first ? msgIdOf(t, "o", 1) : msgIdOf(t, "m", m.seq), now });
    if (!r.ok) return;
  }
}
/** Send again the messages put aside while the pairing was suspended: only when a person asks (T12). */
export async function release(ctx, t) {
  let n = 0;
  for (const r of (await ctx.api.store.page("deskOutbox", { order: "asc", limit: 200 })).items) {
    if (r.data.pairingId === t.pairingId && r.data.ticketId === t.id && r.data.held) { await ctx.api.store.update(r.id, { ...r.data, held: false, nextAt: 0 }); n++; }
  }
  return n;
}
export async function heldCount(ctx, t) {
  return (await ctx.api.store.page("deskOutbox", { order: "asc", limit: 200 })).items.filter((r) => r.data.pairingId === t.pairingId && r.data.ticketId === t.id && r.data.held).length;
}
const pending = (globalThis[Symbol.for("curiosa.shop.deskPending")] ??= new Set());
export function flushSoon(ctx) {
  const p = flush(ctx).catch(() => {}).finally(() => pending.delete(p));
  pending.add(p);
  return p;
}
export const settle = () => Promise.all([...pending]);

// ── What a person does ────────────────────────────────────────────────────────────────────────────────────────
/** Why a ticket cannot take a message from this shop now: "" | "suspended" | "ended". */
async function writable(ctx, pairingId) {
  const p = await Net.peer(ctx, pairingId);
  return !p || p.state === "ended" ? "ended" : p.state === "suspended" ? "suspended" : "";
}

/**
 * A new ticket « design » or « problem » to a paired shop, with its first message. → { ok, ticket } | { ok: false, errors } | { ok: false, reason }
 * `orderId` (problem): a network order of that pairing. `linkedTo`: the closed ticket this one follows.
 */
export async function newTicket(ctx, { pairingId, type, subject, text, orderId = "", linkedTo = "" }, now = Date.now()) {
  const errors = {};
  if (!["design", "problem"].includes(type)) errors.type = "type";
  const body = plainText(text);
  if (!body) errors.text = "text"; else if (String(text).length > TEXT_MAX + 50) errors.text = "textLong";
  const p = await Net.peer(ctx, pairingId);
  if (!p) errors.pairingId = "pairing";
  if (orderId) { const o = await Net.order(ctx, orderId); if (!o || o.pairingId !== pairingId) errors.orderId = "order"; }
  if (Object.keys(errors).length) return { ok: false, errors };
  if (p.state !== "paired") return { ok: false, reason: p.state === "suspended" ? "suspended" : "ended" };
  const all = (await listTickets(ctx)).filter((t) => t.pairingId === pairingId && openTicket(t));
  if (all.length >= OPEN_TICKETS_MAX || (type === "design" && all.filter((t) => t.type === "design").length >= OPEN_DESIGN_MAX)) return { ok: false, reason: "tooManyOpen" };
  if (!(await take(ctx, "out", pairingId, {}, now))) return { ok: false, reason: "limit" };
  const title = plainText(subject, SUBJECT_MAX, false) || plainText(body, SUBJECT_MAX, false);
  const { ticket } = await addTicket(ctx, { id: newId(), pairingId, type, orderId: orderId || "", subject: title, createdBy: "me", createdAt: now, linkedTo });
  const m = { ticketId: ticket.id, pairingId, from: "me", seq: 1, text: body, at: now, epoch: 0, reopen: false, sent: false };
  await ctx.api.store.add("deskMsgs", m, { key: keyOf(pairingId, ticket.id) });
  const t = await change(ctx, ticket, (x) => ({ ...x, outSeq: 1, lastFrom: "me", lastAt: now }));
  await enqueue(ctx, t, "desk.open", openBody(t, m), msgIdOf(t, "o", 1), now);
  await log(ctx, "shop.desk.msg", { ticket: t.id, seq: "1", size: String(body.length), type: t.type });
  flushSoon(ctx);
  return { ok: true, ticket: t, personal: looksPersonal(body) };
}

/**
 * A reply in a ticket. A resolved ticket opens again (the message is written after « Resolved » was seen); a CLOSED ticket stays closed and the message opens a
 * new ticket linked to it. → { ok, ticket, personal } | { ok: false, errors } | { ok: false, reason: "suspended" | "ended" | "limit" | "full" }
 */
export async function reply(ctx, t, { text } = {}, now = Date.now()) {
  const body = plainText(text);
  if (!body) return { ok: false, errors: { text: "text" } };
  if (String(text).length > TEXT_MAX + 50) return { ok: false, errors: { text: "textLong" } };
  const why = await writable(ctx, t.pairingId);
  if (why) return { ok: false, reason: why };
  if (t.state === "closed") return newTicket(ctx, { pairingId: t.pairingId, type: t.type === "order" ? "problem" : t.type, subject: t.subject, text, orderId: t.orderId, linkedTo: t.id }, now);
  if (Number(t.outSeq) >= MSGS_PER_TICKET) return { ok: false, reason: "full" };
  if (!(await take(ctx, "out", t.pairingId, {}, now))) return { ok: false, reason: "limit" };
  let m = null;
  const y = await change(ctx, t, (x) => {
    if (x.state === "closed") return null;
    const reopen = x.state === "resolved";
    const epoch = reopen ? x.epoch + 1 : x.epoch;
    m = { ticketId: x.id, pairingId: x.pairingId, from: "me", seq: x.outSeq + 1, text: body, at: now, epoch, reopen, sent: false };
    return { ...x, outSeq: m.seq, lastFrom: "me", lastAt: now, ...(reopen ? { state: "active", epoch, resolvedBy: "", resolvedAt: null } : {}) };
  });
  if (!m) return reply(ctx, y, { text }, now);   // closed meanwhile: a new linked ticket
  await ctx.api.store.add("deskMsgs", m, { key: keyOf(y.pairingId, y.id) });
  await enqueue(ctx, y, "desk.msg", msgBody(y, m), msgIdOf(y, "m", m.seq), now);
  await log(ctx, "shop.desk.msg", { ticket: y.id, seq: String(m.seq), size: String(body.length), type: y.type });
  flushSoon(ctx);
  return { ok: true, ticket: y, personal: looksPersonal(body) };
}

/** Change the state: « resolved » (either shop, from active) or « closed » (only after the OTHER shop proposed « resolved »; never while the order goes on). */
export async function setState(ctx, t, state, now = Date.now(), { auto = false } = {}) {
  const why = await writable(ctx, t.pairingId);
  if (why && !auto) return { ok: false, reason: why };
  if (state === "closed" && t.type === "order" && (await Net.order(ctx, t.orderId))?.open) return { ok: false, reason: "orderOpen" };
  let done = false;
  const y = await change(ctx, t, (x) => {
    const okMove = state === "resolved" ? x.state === "active" : state === "closed" ? x.state === "resolved" && (auto ? Number(x.resolvedAt) + AUTO_CLOSE_MS <= now : x.resolvedBy === "peer") : false;
    if (!okMove) return null;
    done = true;
    return { ...x, state, epoch: x.epoch + 1, ...(state === "resolved" ? { resolvedBy: "me", resolvedAt: now } : { closedAt: now }), ...(state === "resolved" && x.lastFrom === "peer" ? { lastFrom: "me" } : {}) };
  });
  if (!done) return { ok: false, reason: "state" };
  if (!why) await enqueue(ctx, y, "desk.state", { ticketId: y.id, state, epoch: y.epoch, at: now, auto }, msgIdOf(y, "e", y.epoch), now);
  await log(ctx, "shop.desk.state", { ticket: y.id, state, type: y.type });
  flushSoon(ctx);
  return { ok: true, ticket: y };
}

/** The ticket of a network order, made by itself on both sides (the same id: "o" + the order's id). Idempotent. Called by netorder.mjs. */
export async function orderTicket(ctx, { pairingId, netOrderId, title }, now = Date.now()) {
  try {
    const id = `o${netOrderId}`;
    if (!TID.test(id)) return null;
    return (await addTicket(ctx, { id, pairingId, type: "order", orderId: netOrderId, subject: plainText(title, SUBJECT_MAX, false), createdBy: "system", createdAt: now })).ticket;
  } catch { return null; }
}

/** The ticket of a design (type « design »), made by itself on both sides with the same id: "g" + the design's id. Idempotent. Called by netdesign.mjs. */
export async function designTicket(ctx, { pairingId, designId, title }, now = Date.now()) {
  try {
    const id = `g${designId}`;
    if (!TID.test(id)) return null;
    return (await addTicket(ctx, { id, pairingId, type: "design", orderId: "", designId, subject: plainText(title, SUBJECT_MAX, false), createdBy: "system", createdAt: now })).ticket;
  } catch { return null; }
}

// ── What the other shop sends (after every check of pairing.mjs onSigned) ─────────────────────────────────────
/** A message body as the other shop sent it: known fields only, bounded. Null when anything is out of bounds, or when it carries files (text only in this beta). */
function readMsg(b, now) {
  if (!isObj(b) || (b.files !== undefined && !(Array.isArray(b.files) && b.files.length === 0)) || !TID.test(String(b.ticketId)) || !Number.isSafeInteger(b.seq) || b.seq < 1 || b.seq > MSGS_PER_TICKET || typeof b.text !== "string" || b.text.length > TEXT_MAX + 50
    || !Number.isSafeInteger(b.at) || b.at > now + 5 * MIN
    || !Number.isSafeInteger(b.epoch) || b.epoch < 0 || b.epoch > 100_000 || typeof b.reopen !== "boolean") return null;
  const text = plainText(b.text);
  return text ? { ticketId: b.ticketId, seq: b.seq, text, at: b.at, epoch: b.epoch, reopen: b.reopen } : null;
}

/** Append one message of the other shop (in order). → the signed answer's body, or a fixed refusal. */
async function applyMsg(ctx, peer, t, b, now) {
  if (b.seq <= Number(t.inSeq)) return { ok: true, body: { ticketId: t.id, inSeq: t.inSeq } };   // an older one again: OK, nothing changes
  if (b.seq > Number(t.inSeq) + 1) return { ok: true, body: { ticketId: t.id, need: Number(t.inSeq) + 1 } };   // a gap: ask for what is missing, invent nothing
  if (!(await take(ctx, "in", peer.id, {}, now))) return no("limit", true);
  let added = false;
  const y = await change(ctx, t, (x) => {
    if (b.seq !== Number(x.inSeq) + 1) return null;
    added = true;
    // a message written after « Resolved » was seen opens the ticket again; the same epoch at the same time: the rank decides (a reply never undoes a « Closed »)
    const reopen = b.reopen && x.state !== "closed" && (b.epoch > x.epoch || (b.epoch === x.epoch && RANK.active >= RANK[x.state]));
    return { ...x, inSeq: b.seq, lastFrom: "peer", lastAt: Math.max(Number(x.lastAt) || 0, Math.min(b.at, now)), ...(reopen ? { state: "active", epoch: Math.max(x.epoch, b.epoch), resolvedBy: "", resolvedAt: null } : {}) };
  });
  if (added) {
    await ctx.api.store.add("deskMsgs", { ticketId: t.id, pairingId: peer.id, from: "peer", seq: b.seq, text: b.text, at: Math.min(b.at, now), epoch: b.epoch, reopen: b.reopen }, { key: keyOf(peer.id, t.id) });
    await log(ctx, "shop.desk.msg", { ticket: t.id, seq: String(b.seq), size: String(b.text.length), type: t.type });
    await Net.notify(ctx, `desk:${t.id}:${Math.floor(now / MAIL_PERIOD_MS)}`, { number: y.number, query: `?ticket=${y._row}` }, now);
  }
  return { ok: true, body: { ticketId: t.id, inSeq: y.inSeq } };
}

async function onOpen(ctx, peer, b, now) {
  if (!isObj(b) || !TID.test(String(b.ticketId)) || !["design", "problem"].includes(b.type) || typeof b.subject !== "string" || b.subject.length > SUBJECT_MAX + 20
    || typeof b.orderId !== "string" || typeof b.linkedTo !== "string" || b.linkedTo.length > 90 || !Number.isSafeInteger(b.createdAt)) return no("refused", true);
  const first = readMsg(b.first, now);
  if (!first || first.ticketId !== b.ticketId || first.seq !== 1) return no("refused", true);
  let t = await getTicket(ctx, peer.id, b.ticketId);
  if (!t) {
    if (b.orderId && (await Net.order(ctx, b.orderId))?.pairingId !== peer.id) return no("refused");
    const open = (await listTickets(ctx)).filter((x) => x.pairingId === peer.id && openTicket(x));
    if (open.length >= OPEN_TICKETS_MAX || (b.type === "design" && open.filter((x) => x.type === "design").length >= OPEN_DESIGN_MAX)) return no("limit", true);
    t = (await addTicket(ctx, { id: b.ticketId, pairingId: peer.id, type: b.type, orderId: b.orderId, subject: plainText(b.subject, SUBJECT_MAX, false) || plainText(first.text, SUBJECT_MAX, false), createdBy: "peer", createdAt: Math.min(b.createdAt, now), linkedTo: TID.test(b.linkedTo) ? b.linkedTo : "" })).ticket;
  } else if (t.createdBy === "me" || t.type !== b.type) return no("refused", true);
  return applyMsg(ctx, peer, t, first, now);
}

async function onMsg(ctx, peer, b0, now) {
  const b = readMsg(b0, now);
  if (!b) return no("refused", true);
  let t = await getTicket(ctx, peer.id, b.ticketId);
  if (!t && b.ticketId.startsWith("o")) {
    // the ticket of an order this shop knows: made here now if it was not yet
    const o = await Net.order(ctx, b.ticketId.slice(1));
    if (o?.pairingId === peer.id) t = await orderTicket(ctx, { pairingId: peer.id, netOrderId: b.ticketId.slice(1), title: o.title }, now);
  }
  if (!t && b.ticketId.startsWith("g")) {
    // the ticket of a design this shop knows: made here now if it was not yet
    const g = await Net.design(ctx, b.ticketId.slice(1));
    if (g?.pairingId === peer.id) t = await designTicket(ctx, { pairingId: peer.id, designId: b.ticketId.slice(1), title: g.title }, now);
  }
  if (!t) return no("refused");
  return applyMsg(ctx, peer, t, b, now);
}

async function onState(ctx, peer, b, now) {
  if (!isObj(b) || !TID.test(String(b.ticketId)) || !["resolved", "closed"].includes(b.state) || !Number.isSafeInteger(b.epoch) || b.epoch < 1 || b.epoch > 100_000 || !Number.isSafeInteger(b.at) || b.at > now + 5 * MIN) return no("refused", true);
  const t = await getTicket(ctx, peer.id, b.ticketId);
  if (!t) return no("refused");
  let bad = false;
  const y = await change(ctx, t, (x) => {
    if (b.epoch < x.epoch) return null;   // older than what is known: nothing changes, the answer says the current state
    if (b.epoch === x.epoch) {
      // two changes at the same time on both sides: the rank decides, the same way on both shops
      if (RANK[b.state] <= RANK[x.state]) return null;
    } else if (b.epoch === x.epoch + 1) {
      // who changes what: « resolved » from an open ticket; « closed » only after THIS shop proposed « resolved », or by itself after the delay
      const fine = b.state === "resolved" ? x.state === "active" : x.state === "resolved" && (x.resolvedBy === "me" || (b.auto === true && Number(x.resolvedAt) + AUTO_CLOSE_MS <= now + 5 * MIN));
      if (!fine) { bad = true; return null; }
    }
    return { ...x, state: b.state, epoch: b.epoch, ...(b.state === "resolved" ? { resolvedBy: "peer", resolvedAt: Math.min(b.at, now) } : { closedAt: Math.min(b.at, now) }) };
  });
  if (bad) return no("refused", true);
  if (y.epoch === b.epoch && y.state === b.state && (t.epoch !== y.epoch || t.state !== y.state)) await log(ctx, "shop.desk.state", { ticket: t.id, state: b.state, type: t.type });
  return { ok: true, body: { ticketId: t.id, state: y.state, epoch: y.epoch } };
}

/**
 * `desk.erase`: either the other shop erased the customer's details of an order (`ticketId`: the messages of that order ticket are erased here now), or it ended
 * the pairing and asks that the messages be erased after the delay (honoured here: noted, then done by `runRetention`).
 */
async function onErase(ctx, peer, b, now) {
  if (isObj(b) && b.ticketId !== undefined) {
    if (!TID.test(String(b.ticketId)) || !String(b.ticketId).startsWith("o")) return no("refused", true);
    await eraseOrderText(ctx, String(b.ticketId).slice(1), { relay: false, now, pairingId: peer.id });
    return { ok: true, body: { erase: "done" } };
  }
  if (!isObj(b) || !Number.isSafeInteger(b.after)) return no("refused", true);
  const at = Math.min(Math.max(b.after, now), now + ERASE_AFTER_END_MS);
  await noteErase(ctx, peer.id, { at, asked: true });
  return { ok: true, body: { erase: "noted" } };
}
async function noteErase(ctx, pairingId, data) {
  return lock(`${ctx.instance.key}|deskerase|${pairingId}`, async () => {
    const r = await ctx.api.store.getByKey("deskErase", pairingId);
    const cur = r?.data ?? {};
    const next = { ...cur, ...data, at: Math.min(Number(cur.at ?? Infinity), Number(data.at ?? Infinity)) };
    if (r) await ctx.api.store.update(r.id, next); else await ctx.api.store.add("deskErase", next, { key: pairingId });
  });
}
export async function eraseInfo(ctx, pairingId) { return (await ctx.api.store.getByKey("deskErase", pairingId))?.data ?? null; }

/**
 * Erase the messages of the ORDER ticket of one network order (its subject, number and state stay), with their waiting copies in the outbox. Called where the
 * customer's details of that order are erased. `relay`: tell the other shop (signed `desk.erase` for that ticket, durable). Idempotent. → the number of tickets.
 */
export async function eraseOrderText(ctx, netOrderId, { relay = true, now = Date.now(), pairingId = null } = {}) {
  let n = 0;
  try {
    for (const t of await listTickets(ctx)) {
      if (t.id !== `o${netOrderId}` || t.type !== "order" || (pairingId && t.pairingId !== pairingId)) continue;
      await wipe(ctx, t);
      await Net.orderTextErased(ctx, netOrderId, t.pairingId, now);   // the customer's text of that order goes with its messages (T-081)
      const y = await change(ctx, t, (x) => ({ ...x, textErasedAt: now }));
      if (relay && y) { await enqueue(ctx, y, "desk.erase", { ticketId: y.id }, msgIdOf(y, "x", 1), now); flushSoon(ctx); }
      n++;
    }
    if (n) await log(ctx, "shop.desk.erased", { tickets: String(n) });
  } catch { /* erasing the details must never fail because of the messages */ }
  return n;
}
/** Remove the messages of one ticket and its waiting copies in the outbox (not the ticket). */
async function wipe(ctx, t) {
  for (const m of await messagesOf(ctx, t)) await ctx.api.store.remove(m._row);
  for (const r of (await ctx.api.store.page("deskOutbox", { limit: 200 })).items) if (r.data.pairingId === t.pairingId && r.data.ticketId === t.id) await ctx.api.store.remove(r.id);
}

/** Every signed `desk.*` message of a paired shop comes here (desknet.mjs `receive`). Fixed answers only; `abuse` counts against the pairing. */
export async function onMessage(ctx, peer, msg, now = Date.now()) {
  try {
    if (msg.op === "desk.erase") return await onErase(ctx, peer, msg.body, now);
    if (peer.state !== "paired") return no("closed");   // suspended or ended: nothing is received (pairing.mjs already refuses it)
    if (msg.op === "desk.open") return await onOpen(ctx, peer, msg.body, now);
    if (msg.op === "desk.msg") return await onMsg(ctx, peer, msg.body, now);
    if (msg.op === "desk.state") return await onState(ctx, peer, msg.body, now);
    return no("refused", true);
  } catch { return no("unavailable"); }
}
/** Just before THIS shop ends a pairing: ask the other shop to erase the messages after the delay (best effort), and note it here. */
export async function beforeEnd(ctx, peer, now = Date.now()) {
  const r = await Net.send(ctx, peer.id, "desk.erase", { after: now + ERASE_AFTER_END_MS }, { now });
  await noteErase(ctx, peer.id, { at: now + ERASE_AFTER_END_MS, told: r.ok === true });
}
Net.registerReceiver({ onMessage, beforeEnd });

// ── Housekeeping ──────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Close by themselves the tickets resolved more than AUTO_CLOSE_MS ago (never while their order goes on), then erase the tickets of the pairings that ended more than
 * ERASE_AFTER_END_MS ago, or whose erasure the other shop asked for (desk.erase), and the tickets closed more than CLOSED_KEEP_MS ago. The network orders are NOT erased here. Bounded, safe to replay.
 */
export async function runRetention(ctx, now = Date.now()) {
  const out = { closed: 0, erased: 0 };
  const peers = new Map((await Net.peers(ctx)).map((p) => [p.id, p]));
  const tickets = await listTickets(ctx);
  for (const t of tickets) {
    if (out.closed >= 50) break;
    if (t.state === "resolved" && Number(t.resolvedAt) + AUTO_CLOSE_MS <= now && peers.get(t.pairingId)?.state !== "ended" && (await setState(ctx, t, "closed", now, { auto: true })).ok) out.closed++;
  }
  const due = new Set();
  for (const p of peers.values()) if (p.state === "ended" && Number(p.endedAt) + ERASE_AFTER_END_MS <= now) due.add(p.id);
  for (const r of (await ctx.api.store.page("deskErase", { limit: 200 })).items) if (Number(r.data.at) <= now) due.add(r.key);
  for (const t of tickets) {
    if (out.erased >= 200) break;
    const expired = t.state === "closed" && (Number(t.closedAt) || Number(t.lastAt) || 0) + CLOSED_KEEP_MS <= now;
    if (!due.has(t.pairingId) && !expired) continue;
    await wipe(ctx, t);
    await ctx.api.store.remove(t._row);
    out.erased++;
  }
  if (out.erased) await log(ctx, "shop.desk.erased", { tickets: String(out.erased) });
  return out;
}

/** Tickets that wait for THIS shop: open (the other shop wrote last), on a pairing that is not ended. → [{ row, number, subject }], most recent first */
export async function waitingTickets(ctx) {
  try {
    const live = new Set((await Net.peers(ctx)).filter((p) => p.state !== "ended").map((p) => p.id));
    return (await listTickets(ctx)).filter((t) => live.has(t.pairingId) && shownOf(t) === "open" && t.lastFrom === "peer").sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0)).map((t) => ({ row: t._row, number: t.number, subject: t.subject }));
  } catch { return []; }
}
export async function waitingCount(ctx) { return (await waitingTickets(ctx)).length; }

// ── Screens (right network.orders; problem tickets included: T10) ─────────────────────────────────────────────
const can = (ctx) => typeof ctx.can === "function" && ctx.can(RIGHT) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
const clip = (s, max) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t; };
const PILL_STATE = { open: "warn", waiting: "neutral", resolved: "ok", closed: "neutral" };
const PILL_TYPE = { order: "info", design: "accent", problem: "danger" };
const day = (ctx, ms) => { try { return new Intl.DateTimeFormat(ctx.locale || "en", { timeZone: "UTC", dateStyle: "medium" }).format(new Date(ms)); } catch { return new Date(ms).toISOString().slice(0, 10); } };
export const SEARCH_PARAM = "dq";

/** The section « Messages » of the main page: nothing for a person without the right, and nothing while there is no ticket and no shop to write to. */
export async function sectionBlocks(ctx, q = {}) {
  if (!can(ctx)) return [];
  const peers = await Net.peers(ctx);
  const names = new Map(peers.map((p) => [p.id, p.name]));
  const tickets = await listTickets(ctx);
  const paired = peers.filter((p) => p.state === "paired");
  if (!tickets.length && !paired.length) return [];
  const query = String(one(q[SEARCH_PARAM])).trim().slice(0, SEARCH_MAX);
  const hits = [];
  for (const t of tickets) {
    if (!query) { hits.push(t); continue; }
    const texts = (await messagesOf(ctx, t)).map((m) => m.text);
    if (matches(ctx, [String(t.number), t.subject, names.get(t.pairingId) ?? "", ctx.t(`deskType_${t.type}`), ctx.t(`deskState_${shownOf(t)}`), ...texts], query)) hits.push(t);
  }
  const shown = hits.sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0)).slice(0, 200);
  const blocks = [{ type: "heading", text: ctx.t("deskTitle") }];
  if (paired.length) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("deskNew"), href: "?newmsg=1", presentation: "dialog" }] });
  blocks.push({
    type: "table", touch: true, searchable: "server", searchParam: SEARCH_PARAM, columns: [ctx.t("deskColTicket"), ctx.t("deskColShop"), ctx.t("deskColType"), ctx.t("deskColState"), ctx.t("colDate")],
    filters: [{ column: 3 }], truncate: [0], pageSize: 50, empty: ctx.t(paired.length ? "deskEmpty" : "deskEmptyNoShop"), rowIds: shown.map((t) => t._row),
    rows: shown.map((t) => {
      const s = shownOf(t);
      const what = `${ctx.t("deskNumber", { n: t.number })} · ${t.subject}`;
      return [{ text: clip(what, 60), title: what }, names.get(t.pairingId) ?? "", { text: ctx.t(`deskType_${t.type}`), badge: PILL_TYPE[t.type] }, { text: ctx.t(`deskState_${s}`), badge: PILL_STATE[s] }, day(ctx, t.lastAt ?? t.createdAt)];
    }),
    rowActions: [{ label: ctx.t("open"), href: "?ticket={id}" }],
  });
  return blocks;
}

/** « New message »: a window with the shop (only when there are several), the kind of message and the message; the rest folded. */
export async function newDialog(ctx, q = {}) {
  if (!can(ctx) || one(q.newmsg) !== "1") return [];
  const paired = (await Net.peers(ctx)).filter((p) => p.state === "paired");
  if (!paired.length) return [];
  const orders = (await Net.orders(ctx)).filter((o) => paired.some((p) => p.id === o.pairingId)).slice(0, 50);
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "deskNew", cancelHref: "?", title: ctx.t("deskNew"), submitLabel: ctx.t("deskSend"),
    fields: [
      paired.length > 1 ? { name: "pairingId", label: ctx.t("deskFShop"), kind: "select", required: true, value: "", options: [{ value: "", label: ctx.t("deskPickShop") }, ...paired.map((p) => ({ value: p.id, label: p.name }))] } : { name: "pairingId", kind: "hidden", value: paired[0].id },
      { name: "type", label: ctx.t("deskFType"), kind: "segmented", required: true, value: "design", options: ["design", "problem"].map((x) => ({ value: x, label: ctx.t(`deskType_${x}`) })) },
      { name: "text", label: ctx.t("deskFText"), kind: "textarea", required: true, value: "", example: ctx.t("deskExText"), help: ctx.t("deskNoContact") },
      { name: "subject", label: ctx.t("deskFSubject"), value: "", example: ctx.t("deskExSubject"), folded: true },
      ...(orders.length ? [{ name: "orderId", label: ctx.t("deskFOrder"), kind: "select", value: "", folded: true, options: [{ value: "", label: ctx.t("deskNoOrder") }, ...orders.map((o) => ({ value: o.id, label: o.label }))] }] : []),
    ],
  }];
}

/** A ticket, on a page of its own (a window holds one form only): the thread, the reply (one field, one click), « Mark as resolved ». */
export async function ticketPage(ctx, rowId, { closing = false } = {}) {
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: "?" }] };
  if (!can(ctx)) return [{ type: "banner", tone: "warning", text: ctx.t("noRightOrders") }, back];
  const t = await byRow(ctx, rowId);
  if (!t) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }, back];
  const peer = await Net.peer(ctx, t.pairingId);
  const name = peer?.name ?? "";
  const s = shownOf(t);
  const msgs = await messagesOf(ctx, t);
  const blocks = [{ type: "heading", text: `${ctx.t("deskNumber", { n: t.number })} · ${t.subject}` }, back];
  let payDue = false;
  // a design ticket: the way to the design's own page (answer it, or change it), for the people who may open that page (R25, R35)
  if (t.type === "design" && /^g/.test(t.id)) {
    const g = await Net.design(ctx, t.id.slice(1));
    if (g?.href && typeof ctx.can === "function" && ctx.can(g.right) === true) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("designOpen"), href: g.href }] });
  }
  // an order ticket: where the order is (the frieze), then the ONE next step of this shop, before the messages
  if (t.type === "order") {
    const o = await Net.order(ctx, t.orderId);
    const frieze = o ? Net.friezeBlock(ctx, o.frieze) : null;
    if (frieze) blocks.push(frieze);
    const pay = o?.todo?.pay ? await Net.payBlock(ctx, o.todo.href) : null;
    if (pay) { blocks.push(pay); payDue = true; }   // a payment due: « Pay » is THE main button of the page, the reply steps back (R3)
    else if (o?.todo && !o.todo.pay) blocks.push({ type: "links", touch: true, items: [{ label: ctx.t(o.todo.label), href: o.todo.href, ...(o.todo.dialog ? { presentation: "dialog" } : {}) }] });
  }
  // the thread: drawn only when there is a message (N8b: no empty card with its headings); the reply below says what to do
  if (msgs.length || t.textErasedAt) blocks.push({
    type: "table", touch: true, columns: [ctx.t("deskColFrom"), ctx.t("deskColMessage"), ctx.t("colDate")], rowIds: msgs.map((m) => m._row), pageSize: 50, truncate: [1],
    empty: ctx.t(t.textErasedAt ? "deskTextErased" : "deskThreadEmpty"),
    rows: msgs.map((m) => {
      const who = m.from === "me" ? { text: ctx.t("deskFromMe"), badge: "neutral", ...(m.sent === "dropped" ? { title: ctx.t("deskNotDelivered") } : {}) } : { text: name, badge: "info" };
      return [m.sent === "dropped" ? { ...who, text: `${who.text} · ${ctx.t("deskNotDeliveredShort")}`, badge: "warn" } : who, { text: m.text }, day(ctx, m.at)];
    }),
  });
  const hidden = { name: "id", kind: "hidden", value: t._row };
  const why = peer?.state === "paired" ? "" : peer?.state === "suspended" ? "suspended" : "ended";
  if (why === "suspended") { blocks.push({ type: "banner", tone: "warning", text: ctx.t("deskReadOnlySuspended") }); return blocks; }
  if (why) {
    const er = await eraseInfo(ctx, t.pairingId);
    blocks.push({ type: "banner", tone: "warning", text: ctx.t(er?.told || er?.asked ? "deskEraseRequested" : "deskReadOnlyEnded", { date: day(ctx, Number(er?.at ?? (Number(peer?.endedAt) + ERASE_AFTER_END_MS)) || Date.now()) }) });
    return blocks;
  }
  if (await heldCount(ctx, t)) blocks.push({ type: "adminForm", touch: true, action: "deskResend", title: ctx.t("deskHeld"), submitLabel: ctx.t("deskResend"), submitStyle: "secondary", fields: [hidden] });
  const closed = t.state === "closed";
  blocks.push({
    type: "adminForm", touch: true, action: "deskReply", title: ctx.t(closed ? "deskClosedTitle" : `deskState_${s}`), submitLabel: ctx.t(closed ? "deskReplyNew" : "deskSend"), ...(payDue ? { submitStyle: "secondary" } : {}),
    fields: [hidden, { name: "text", label: ctx.t("deskFReply"), kind: "textarea", required: true, value: "", example: ctx.t("deskExReply"), help: ctx.t("deskNoContact") }],
  });
  if (t.state === "active") blocks.push({ type: "adminForm", touch: true, action: "deskResolve", submitLabel: ctx.t("deskResolve"), submitStyle: "secondary", fields: [hidden] });
  if (t.state === "resolved" && t.resolvedBy === "peer" && !(t.type === "order" && (await Net.order(ctx, t.orderId))?.open)) {
    blocks.push({ type: "links", touch: true, items: [{ label: ctx.t("deskClose"), href: `?ticket=${t._row}&close=1`, presentation: "dialog" }] });
    // the confirmation: what is lost, then ONE button (R24)
    if (closing) blocks.unshift({ type: "adminForm", touch: true, presentation: "dialog", action: "deskClose", cancelHref: `?ticket=${t._row}`, title: ctx.t("deskCloseConfirm"), submitLabel: ctx.t("deskClose"), fields: [hidden] });
  }
  return blocks;
}

// ── Actions (right network.orders, checked by the core before `run` and again here) ───────────────────────────
const fail = (ctx, key, vars) => ({ error: ctx.t(key, vars) });
const ERR = { text: "deskErrText", textLong: "deskErrTextLong", type: "deskErrType", pairingId: "deskErrShop", orderId: "deskErrOrder" };
const REASON = { suspended: "deskReadOnlySuspended", ended: "deskErrEnded", limit: "deskErrLimit", tooManyOpen: "deskErrTooManyOpen", full: "deskErrFull", orderOpen: "deskErrOrderOpen", state: "deskErrState" };
const answer = (ctx, r, okKey) => {
  if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(ERR[code] ?? "deskErrText", { max: TEXT_MAX })])) };
  if (!r.ok) return fail(ctx, REASON[r.reason] ?? "saveFailed");
  return { ok: ctx.t(r.personal ? "deskSentPersonal" : okKey) };
};
export const actions = {
  async deskNew(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const r = await newTicket(ctx, { pairingId: String(values.pairingId ?? ""), type: String(values.type ?? ""), subject: values.subject, text: values.text, orderId: String(values.orderId ?? "") });
    return answer(ctx, r, "deskSent");
  },
  async deskReply(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const t = await byRow(ctx, String(values.id ?? ""));
    if (!t) return fail(ctx, "notFound");
    const r = await reply(ctx, t, { text: values.text });
    const a = answer(ctx, r, "deskSent");
    return r.ok && r.ticket?._row !== t._row ? { ...a, redirect: `?ticket=${r.ticket._row}` } : a;
  },
  async deskResolve(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const t = await byRow(ctx, String(values.id ?? ""));
    if (!t) return fail(ctx, "notFound");
    return answer(ctx, await setState(ctx, t, "resolved"), "deskResolved");
  },
  async deskClose(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const t = await byRow(ctx, String(values.id ?? ""));
    if (!t) return fail(ctx, "notFound");
    return answer(ctx, await setState(ctx, t, "closed"), "deskClosed");
  },
  async deskResend(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightOrders");
    const t = await byRow(ctx, String(values.id ?? ""));
    if (!t) return fail(ctx, "notFound");
    if (await writable(ctx, t.pairingId)) return fail(ctx, "deskReadOnlySuspended");
    await release(ctx, t);
    flushSoon(ctx);
    return { ok: ctx.t("deskResent") };
  },
};
