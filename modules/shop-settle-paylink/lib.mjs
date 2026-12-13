// Payment link between shops (beta, TEST MODE ONLY): the pure part. What a network order and its frozen quote must look like, the amount (whole cents, from the
// quote ONLY), how a payment module's `describe()` is read (test or live), and the delays. No storage, no network.
export const MODE = "paylink";
export const SERVICE = "shop.settlement";
export const CONSUMER = "shop.settlement.consumer";
export const PROVIDER = "payment.provider";
/** The states of the contract `shop.settlement` v1; this mode uses pending, paid, cancelled, failed, and held (money that arrived on a cut link: to give back). */
export const STATES = ["due", "pending", "paid", "held", "released", "cancelled", "failed"];
export const EVENTS = ["shipped", "delivered", "refused", "cancelled"];
export const ZONES = ["home", "europe", "world"];
export const VAT = ["charged", "notCharged"];
/** The fixed answer of every refusal while a payment module is in real-payment mode. Never anything else, never a detail of the module. */
export const TEST_ONLY = "test mode only in this beta";
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** An unpaid payment link ends after this long: the line becomes « failed » and the order shows « Payment to redo ». */
export const EXPIRY_MS = 2 * DAY;
/** After a link was cut (a kill switch, a cancellation, the expiry), its payment is still read for this long: money that arrives anyway is shown as « To give back ». */
export const LATE_WATCH_MS = 7 * DAY;
const NOID = /^[A-Za-z0-9][A-Za-z0-9_-]{15,63}$/;
const PID = /^[a-z2-7]{16}$/;
const CUR = /^[A-Z]{3}$/;
export const REF = /^[A-Za-z0-9_-]{8,80}$/;
export const PROVIDER_REF = /^[A-Za-z0-9_.-]{1,80}$/;
const MAX_CENTS = 10_000_000_000;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const cents = (n) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_CENTS;

/** Text from another module, on one line, without control characters, bounded. */
export function clean(x, max) {
  return typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}
/**
 * An https address without a user name or password, or "". `requireHosts` (P-1b): out of test mode a payment module must declare the hosts of its payment
 * pages (`checkoutHosts`); with it, an address from a module that declares none is refused. In this beta no module is used out of test mode at all.
 */
export function httpsUrl(u, hosts = null, { requireHosts = false } = {}) {
  if (requireHosts && !(Array.isArray(hosts) && hosts.length)) return "";
  let x;
  try { x = new URL(String(u)); } catch { return ""; }
  if (x.protocol !== "https:" || x.username || x.password || x.port !== "" || String(u).length > 500) return "";
  const host = hostName(x.hostname);
  if (!host) return "";
  // P-1: a payment module that declares the hosts of its payment pages (`describe().checkoutHosts`) is held to them; one that declares none is not (the shop that sells shows the host)
  if (Array.isArray(hosts) && hosts.length && !hosts.includes(host)) return "";
  return x.toString();
}
/** A public DNS name in lower case (never an IP literal, `localhost` or a local name), or "". */
export function hostName(h) {
  const host = String(h ?? "").replace(/\.$/, "").toLowerCase();
  if (!host || host.length > 253 || host.startsWith("[") || !host.includes(".") || /^[0-9.]+$/.test(host) || /^[0-9a-f:]+$/.test(host)) return "";
  if (host === "localhost" || /\.(local|internal|localhost)$/.test(host) || /^[0-9]+$/.test(host.split(".").pop())) return "";
  return host.split(".").every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l)) ? host : "";
}
/** The hosts of its payment pages a payment module declares in `describe()` (`checkoutHosts`): public DNS names only, 10 at most; [] when it declares none. */
export const checkoutHostsOf = (d) => (Array.isArray(d?.checkoutHosts) ? d.checkoutHosts.slice(0, 10).map(hostName).filter(Boolean) : []);

/** The frozen quote as the shop passes it, read by the fields this mode needs; null when one does not hold. */
export function quoteOf(q) {
  if (!isObj(q) || !NOID.test(String(q.quoteId)) || !cents(q.unitCents) || q.unitCents < 1 || !CUR.test(String(q.currency)) || !isObj(q.shipCents) || !VAT.includes(q.vatStatus)) return null;
  const ship = {};
  for (const z of ZONES) { const c = q.shipCents[z] ?? null; if (c !== null && !cents(c)) return null; ship[z] = c; }
  return { quoteId: q.quoteId, unitCents: q.unitCents, currency: q.currency, shipCents: ship };
}
/** The network order as the shop passes it: ids, quantity, title, delivery zone. Never a name or an address of a customer (none is read). */
export function orderOf(n) {
  if (!isObj(n) || !NOID.test(String(n.id)) || !PID.test(String(n.pairingId)) || !Number.isSafeInteger(n.qty) || n.qty < 1 || n.qty > 999 || !ZONES.includes(n.shipZone)) return null;
  return { id: n.id, number: clean(n.number, 12) || String(n.id).slice(0, 8), pairingId: n.pairingId, peerName: clean(n.peerName, 80), title: clean(n.title, 120), qty: n.qty, shipZone: n.shipZone, createdAt: Number.isSafeInteger(n.createdAt) ? n.createdAt : 0 };
}
/** The amount of one order, from the quote and the order's quantity and zone ONLY (any `amount` given anywhere is ignored). → { totalCents, currency } | null */
export function amountOf(quote, order) {
  const ship = quote.shipCents[order.shipZone];
  if (ship === null || ship === undefined) return null;
  return { totalCents: quote.unitCents * order.qty + ship, currency: quote.currency };
}

/**
 * A payment module's `describe()` (contract `payment.provider` v1), read for this mode. A module is LIVE when it says it is not in test mode (`mode` other than
 * "test", or no mode at all) or when it reports the problem `live_key`: that is the payment module's OWN detector of a real-money key (Mollie: `isLiveKey`, a
 * key that starts with `live_`), so this module never reads, asks for or keeps a key. A live module is never ready here.
 * → { id, name, live, ready }
 */
export function providerView(id, d) {
  const problems = Array.isArray(d?.problems) ? d.problems : [];
  const live = d?.mode !== "test" || problems.includes("live_key");
  const hosts = checkoutHostsOf(d);
  // P-1b: a module out of test mode is never ready here; and even if real money were allowed one day, a module that declares no host list would still be refused
  return { id: String(id), name: clean(d?.name, 60), live, ready: !live && d?.ready === true && !(live && !hosts.length), hosts };
}

/** Money in the person's language (the currency of the quote, never converted). */
export function money(c, currency, locale = "en") {
  try { return new Intl.NumberFormat(locale, { style: "currency", currency }).format(c / 100); } catch { return `${(c / 100).toFixed(2)} ${currency}`; }
}

/** One change at a time per key, in this process (the shop network runs on one server, like the shop). */
const LOCKS = (globalThis[Symbol.for("curiosa.settlePaylink.locks")] ??= new Map());
export async function withLock(key, fn) {
  const prev = LOCKS.get(key) ?? Promise.resolve();
  let release;
  const tail = prev.then(() => new Promise((r) => { release = r; }));
  LOCKS.set(key, tail);
  await prev;
  try { return await fn(); } finally { release(); if (LOCKS.get(key) === tail) LOCKS.delete(key); }
}
