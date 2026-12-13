// Statements between shops (beta): the pure part. What a network order and its frozen quote must look like, the amounts (whole cents, from the quote ONLY), the
// month of a statement, and the CSV cells. No storage, no network.
export const MODE = "invoice";
export const SERVICE = "shop.settlement";
export const CONSUMER = "shop.settlement.consumer";
/** The states of the contract `shop.settlement` v1; this mode uses due, paid and cancelled. */
export const STATES = ["due", "pending", "paid", "held", "released", "cancelled", "failed"];
export const EVENTS = ["shipped", "delivered", "refused", "cancelled"];
export const ZONES = ["home", "europe", "world"];
export const VAT = ["charged", "notCharged"];
const NOID = /^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/;
const PID = /^[a-z2-7]{16}$/;
const CUR = /^[A-Z]{3}$/;
export const REF = /^[A-Za-z0-9_-]{8,80}$/;
const MAX_CENTS = 10_000_000_000;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const cents = (n) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_CENTS;

/** Text from another module, on one line, without control characters, bounded. */
export function clean(x, max) {
  return typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** The frozen quote as the shop passes it, read by the fields this mode needs; null when one does not hold. */
export function quoteOf(q) {
  if (!isObj(q) || !NOID.test(String(q.quoteId)) || !cents(q.unitCents) || q.unitCents < 1 || !CUR.test(String(q.currency)) || !isObj(q.shipCents) || !VAT.includes(q.vatStatus)) return null;
  const ship = {};
  for (const z of ZONES) { const c = q.shipCents[z] ?? null; if (c !== null && !cents(c)) return null; ship[z] = c; }
  return { quoteId: q.quoteId, unitCents: q.unitCents, currency: q.currency, shipCents: ship, vatStatus: q.vatStatus };
}
/** The network order as the shop passes it: ids, quantity, title, delivery zone. Never a name or an address of a customer (none is read). */
export function orderOf(n) {
  if (!isObj(n) || !NOID.test(String(n.id)) || !PID.test(String(n.pairingId)) || !Number.isSafeInteger(n.qty) || n.qty < 1 || n.qty > 999 || !ZONES.includes(n.shipZone)) return null;
  return { id: n.id, number: clean(n.number, 12) || String(n.id).slice(0, 8), pairingId: n.pairingId, peerName: clean(n.peerName, 80), title: clean(n.title, 120), qty: n.qty, shipZone: n.shipZone, createdAt: Number.isSafeInteger(n.createdAt) ? n.createdAt : 0 };
}
/**
 * The amounts of one order, from the quote and the order's quantity and zone ONLY (no other number is read: an `amount` given anywhere is ignored).
 * → { unitCents, qty, itemsCents, shipCents, totalCents, currency, vatStatus } | null (the quote does not deliver to that zone)
 */
export function amountsOf(quote, order) {
  const ship = quote.shipCents[order.shipZone];
  if (ship === null || ship === undefined) return null;
  const items = quote.unitCents * order.qty;
  return { unitCents: quote.unitCents, qty: order.qty, itemsCents: items, shipCents: ship, totalCents: items + ship, currency: quote.currency, vatStatus: quote.vatStatus };
}

/** The month of a time, "YYYY-MM" (UTC: the same on every server). */
export const monthOf = (ms) => new Date(ms).toISOString().slice(0, 7);
/** The first moment of the month of `ms` (UTC). */
export const monthStart = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
/** A statement number on screen and in files: six digits. */
export const noText = (no) => String(no).padStart(6, "0");

/** Money in the person's language (the currency of the quote, never converted). */
export function money(c, currency, locale = "en") {
  try { return new Intl.NumberFormat(locale, { style: "currency", currency }).format(c / 100); } catch { return `${(c / 100).toFixed(2)} ${currency}`; }
}
/** Plain amount for a file: "12.50", "-3.00". */
export const plain = (c) => `${c < 0 ? "-" : ""}${(Math.abs(c) / 100).toFixed(2)}`;
/** A CSV cell: quoted, quotes doubled, and a cell a spreadsheet would read as a formula starts with an apostrophe. */
export function cell(x) {
  let s = String(x ?? "");
  if (/^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
export const row = (xs) => `${xs.map(cell).join(",")}\n`;

/** One change at a time per key, in this process (the shop network runs on one server, like the shop). */
const LOCKS = (globalThis[Symbol.for("curiosa.settleInvoice.locks")] ??= new Map());
export async function withLock(key, fn) {
  const prev = LOCKS.get(key) ?? Promise.resolve();
  let release;
  const tail = prev.then(() => new Promise((r) => { release = r; }));
  LOCKS.set(key, tail);
  await prev;
  try { return await fn(); } finally { release(); if (LOCKS.get(key) === tail) LOCKS.delete(key); }
}
