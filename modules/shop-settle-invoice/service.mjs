// Statements between shops (beta): the service "shop.settlement" v1 (contract: modules/shop/README.md, "Settlement between shops"), mode "invoice".
// No money moves through any site: the workshop keeps one line per network order, a monthly statement per paired shop, and marks each order as paid by hand.
//
// Storage (this module's own store):
//  - `lines`, key `o|<netOrderId>`: one line per network order (its ref, its amounts from the frozen quote, its state), and `c|<netOrderId>` the credit line of
//    an order cancelled after it was in a statement or paid. A line only gets its statement number, its state and their times written after it is made.
//  - `refs`, key `<ref>`: the line of a ref.
//  - `statements`, key `n|<number>`: a statement, written ONCE (a frozen copy of its lines and its total) and never changed: there is no code that updates one.
//    A correction is a credit line, which goes into the next statement.
//  - `config`, key `seq`: the last statement number. Numbers go in order for this site (one workshop), from 1, never reused. A stop between the write of a
//    statement and the update of this counter is recovered by the next issue (`recover`): the statement found under the next number is taken as issued.
import { randomBytes } from "node:crypto";
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);

const log = (ctx, action, data) => ctx.api.log?.write?.(data ? { action, data } : { action });
const newRef = () => { for (;;) { const s = randomBytes(18).toString("base64url"); if (/^[A-Za-z0-9]/.test(s)) return s; } };
const lineKey = (id) => `o|${id}`;
const creditKey = (id) => `c|${id}`;

export function describe() {
  return {
    mode: L.MODE, name: { en: "Statement of orders", fr: "Relevé de commandes" }, ready: true, testOnly: false, sandbox: false,
    conditions: { en: "No money moves through the site. The workshop marks each order as paid.", fr: "Aucun argent ne passe par le site. L'atelier marque chaque commande comme payée." },
  };
}

/** The line of a ref, with its row id, or null. */
async function lineOfRef(ctx, ref) {
  if (!L.REF.test(String(ref ?? ""))) return null;
  const r = await ctx.api.store.getByKey("refs", ref);
  const line = r?.data ? await ctx.api.store.getByKey("lines", lineKey(r.data.netOrderId)) : null;
  return line?.data?.ref === ref ? { ...line.data, _row: line.id } : null;
}
export async function lineOfRow(ctx, rowId) {
  if (typeof rowId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(rowId)) return null;
  const r = await ctx.api.store.get(rowId);
  if (!r?.data || !["order", "credit"].includes(r.data.kind)) return null;
  const again = await ctx.api.store.getByKey("lines", r.data.kind === "order" ? lineKey(r.data.netOrderId) : creditKey(r.data.netOrderId));
  return again?.id === r.id ? { ...again.data, _row: again.id } : null;   // a row of THIS collection, never another one with look-alike fields
}
const strip = ({ _row, ...x }) => x;
/** One change of one line (never of a statement). `fn` returns the new line or null to leave it. */
function changeLine(ctx, line, fn) {
  return L.withLock(`${ctx.instance.key}|line|${line._row}`, async () => {
    const r = await ctx.api.store.get(line._row);
    if (!r?.data) return null;
    const next = fn({ ...r.data, _row: r.id });
    if (!next) return { ...r.data, _row: r.id };
    await ctx.api.store.update(r.id, strip(next));
    return next;
  });
}

/**
 * `open({ netOrder, quote, role })`: one line per network order, its amounts computed HERE from the quote (unit price × quantity + the quote's shipping for the
 * order's zone); any other number in the arguments is ignored. The same order again answers the same ref. Only the workshop keeps statements.
 */
export async function open(ctx, args, now = Date.now()) {
  if (args?.role !== "workshop") return { ok: false, reason: "role" };
  const order = L.orderOf(args?.netOrder), quote = L.quoteOf(args?.quote);
  if (!order || !quote) return { ok: false, reason: "invalid" };
  const a = L.amountsOf(quote, order);
  if (!a) return { ok: false, reason: "invalid" };
  return L.withLock(`${ctx.instance.key}|open|${order.id}`, async () => {
    const known = await ctx.api.store.getByKey("lines", lineKey(order.id));
    if (known?.data) return { ok: true, ref: known.data.ref, state: known.data.state };
    const ref = newRef();
    const line = {
      kind: "order", ref, netOrderId: order.id, number: order.number, pairingId: order.pairingId, peerName: order.peerName, title: order.title, quoteId: quote.quoteId,
      shipZone: order.shipZone, ...a, date: order.createdAt || now, openedAt: now, state: "due", statementNo: null, paidAt: null, cancelledAt: null,
    };
    await ctx.api.store.add("lines", line, { key: lineKey(order.id) });
    await ctx.api.store.add("refs", { netOrderId: order.id }, { key: ref });
    await log(ctx, "settle.invoice.opened", { order: order.number });
    return { ok: true, ref, state: "due" };
  });
}

export async function status(ctx, args) {
  const l = await lineOfRef(ctx, args?.ref);
  return l ? { ok: true, ref: l.ref, state: l.state, totalCents: l.totalCents, currency: l.currency } : { ok: false, reason: "unknown" };
}

/** Shipped and delivered change nothing here; a refusal or a cancellation cancels the line (see `cancel`). */
export async function onEvent(ctx, args, now = Date.now()) {
  const l = await lineOfRef(ctx, args?.ref);
  if (!l) return { ok: false, reason: "unknown" };
  if (!L.EVENTS.includes(args?.event)) return { ok: false, reason: "event" };
  if (args.event === "refused" || args.event === "cancelled") return cancelLine(ctx, l, now);
  return { ok: true, state: l.state };
}
export async function cancel(ctx, args, now = Date.now()) {
  const l = await lineOfRef(ctx, args?.ref);
  return l ? cancelLine(ctx, l, now) : { ok: false, reason: "unknown" };
}
/**
 * Cancel a line. Not yet in a statement and not paid: the line is simply cancelled (it never enters a statement). Already in a statement, or paid: the issued
 * statement is NOT touched; a CREDIT line (the same amounts, negative) is added, and goes into the next statement.
 */
async function cancelLine(ctx, l, now) {
  let credit = false;
  const y = await changeLine(ctx, l, (z) => {
    if (z.state === "cancelled") return null;
    credit = z.statementNo !== null || z.state === "paid";
    return { ...z, state: "cancelled", cancelledAt: now };
  });
  if (credit && !(await ctx.api.store.getByKey("lines", creditKey(l.netOrderId)))) {
    await ctx.api.store.add("lines", {
      kind: "credit", netOrderId: l.netOrderId, number: l.number, pairingId: l.pairingId, peerName: l.peerName, title: l.title, quoteId: l.quoteId, shipZone: l.shipZone,
      unitCents: l.unitCents, qty: l.qty, itemsCents: -l.itemsCents, shipCents: -l.shipCents, totalCents: -l.totalCents, currency: l.currency, vatStatus: l.vatStatus,
      date: now, openedAt: now, state: "due", statementNo: null, creditOf: l.statementNo, paidAt: null, cancelledAt: null,
    }, { key: creditKey(l.netOrderId) });
  }
  await log(ctx, "settle.invoice.cancelled", { order: l.number });
  return { ok: true, state: y?.state ?? "cancelled" };
}

/**
 * « Mark as paid » (a person of the workshop, right settlement.manage, checked by the caller): only a line « to be paid », only while the shop says the pairing is
 * open (`check`); then the shop is told (`notify`), and reads the state back. → { ok } | { ok: false, reason: "state" | "closed" | "shop" }
 */
export async function markPaid(ctx, l, now = Date.now()) {
  if (l?.kind !== "order" || l.state !== "due") return { ok: false, reason: "state" };
  const c = await ctx.api.services.call(L.CONSUMER, "check", { ref: l.ref });
  if (!c.ok || c.value?.ok !== true) return { ok: false, reason: "shop" };
  if (c.value.open !== true) return { ok: false, reason: "closed" };
  let done = false;
  await changeLine(ctx, l, (z) => { if (z.state !== "due") return null; done = true; return { ...z, state: "paid", paidAt: now }; });
  if (!done) return { ok: false, reason: "state" };
  await log(ctx, "settle.invoice.paid", { order: l.number });
  await ctx.api.services.call(L.CONSUMER, "notify", { ref: l.ref });
  return { ok: true };
}

// ── Statements ────────────────────────────────────────────────────────────────────────────────────────────────
/** Every line, newest first (bounded). */
export async function listLines(ctx) {
  const out = [];
  let cursor = null;
  do { const p = await ctx.api.store.page("lines", { order: "desc", limit: 500, cursor }); for (const r of p.items) out.push({ ...r.data, _row: r.id }); cursor = p.next; } while (cursor && out.length < 5000);
  return out;
}
export async function listStatements(ctx) {
  const out = [];
  let cursor = null;
  do { const p = await ctx.api.store.page("statements", { order: "desc", limit: 500, cursor }); for (const r of p.items) out.push({ ...r.data, _row: r.id }); cursor = p.next; } while (cursor && out.length < 5000);
  return out.sort((a, b) => b.no - a.no);
}
export async function getStatement(ctx, no) {
  if (!Number.isSafeInteger(no) || no < 1) return null;
  const r = await ctx.api.store.getByKey("statements", `n|${no}`);
  return r?.data ? { ...r.data, _row: r.id } : null;
}
/** What enters a statement: lines of the pairing not yet in one, made before `before`; a cancelled order line never does (its credit line does, when there is one). */
const pending = (l, pairingId, before) => l.pairingId === pairingId && l.statementNo === null && l.openedAt < before && (l.kind === "credit" || l.state !== "cancelled");
const frozen = (l) => ({ kind: l.kind, number: l.number, date: l.date, title: l.title, qty: l.qty, unitCents: l.unitCents, itemsCents: l.itemsCents, shipCents: l.shipCents, totalCents: l.totalCents, vatStatus: l.vatStatus });

/**
 * A statement was written under the next number but the process stopped before the counter (and its lines) were updated: the counter moves to that number and
 * the lines of that statement (same paired shop, same order number and kind, not yet in a statement) get its number. Replayable. → the counter row
 */
async function recover(ctx) {
  let seqRow = await ctx.api.store.getByKey("config", "seq");
  for (let i = 0; i < 1000; i++) {
    const no = (Number(seqRow?.data?.last) || 0) + 1;
    const st = await ctx.api.store.getByKey("statements", `n|${no}`);
    if (!st?.data) return seqRow;
    if (seqRow) await ctx.api.store.update(seqRow.id, { last: no }); else await ctx.api.store.add("config", { last: no }, { key: "seq" });
    const inIt = new Set(st.data.lines.map((x) => `${x.kind}|${x.number}`));
    for (const l of await listLines(ctx)) if (l.pairingId === st.data.pairingId && l.statementNo === null && inIt.has(`${l.kind}|${l.number}`)) await changeLine(ctx, l, (z) => (z.statementNo === null ? { ...z, statementNo: no } : null));
    seqRow = await ctx.api.store.getByKey("config", "seq");
  }
  return seqRow;
}

/**
 * Issue the statement of one paired shop: the lines made before `before`, under `period` ("YYYY-MM"). The next number (in order, never reused), written once with a
 * frozen copy of its lines. → { ok: true, no } | { ok: false, reason: "empty" | "currency" | "taken" }
 */
export function issue(ctx, pairingId, { before = Date.now(), period = L.monthOf(before), now = Date.now() } = {}) {
  return L.withLock(`${ctx.instance.key}|issue`, async () => {
    const seqRow = await recover(ctx);   // N9-1: a statement left behind by a stop is taken as issued before anything else
    const lines = (await listLines(ctx)).filter((l) => pending(l, pairingId, before)).sort((a, b) => a.openedAt - b.openedAt);
    if (!lines.length) return { ok: false, reason: "empty" };
    if (new Set(lines.map((l) => l.currency)).size !== 1) return { ok: false, reason: "currency" };
    const no = (Number(seqRow?.data?.last) || 0) + 1;
    if (await ctx.api.store.getByKey("statements", `n|${no}`)) return { ok: false, reason: "taken" };   // never two statements with one number
    const last = lines[lines.length - 1];
    await ctx.api.store.add("statements", {
      no, pairingId, peerName: last.peerName, period, issuedAt: now, currency: lines[0].currency, lines: lines.map(frozen), totalCents: lines.reduce((s, l) => s + l.totalCents, 0),
    }, { key: `n|${no}` });
    if (seqRow) await ctx.api.store.update(seqRow.id, { last: no }); else await ctx.api.store.add("config", { last: no }, { key: "seq" });
    for (const l of lines) await changeLine(ctx, l, (z) => (z.statementNo === null ? { ...z, statementNo: no } : null));
    await log(ctx, "settle.invoice.issued", { statement: L.noText(no), lines: String(lines.length) });
    return { ok: true, no };
  });
}
/** The task: on the first pass of a month, the statement of the month before for every paired shop that has lines. Safe to replay. → numbers issued */
export async function issueDue(ctx, now = Date.now()) {
  const start = L.monthStart(now), period = L.monthOf(start - 1);
  const pairings = [...new Set((await listLines(ctx)).filter((l) => l.statementNo === null && l.openedAt < start).map((l) => l.pairingId))].sort();
  const out = [];
  for (const p of pairings) { const r = await issue(ctx, p, { before: start, period, now }); if (r.ok) out.push(r.no); }
  return out;
}
