// Shop (beta): the CALCULATION of what a workshop owes for the orders that a directory introduced. A pure, deterministic library: the same inputs always give the same
// outputs (nothing reads the clock, the store or the network), so a shop and the central service, given the same signed rule and the same orders, write the same figures.
// This file holds no figure of any real rule. The default rule is NO RULE: no signed version, or a workshop that accepted none, owes nothing.
//
// What an order owes (feepolicy.mjs explains the signed document):
//  - BASE: the workshop's price of the signed quote (unit price × quantity), shipping NOT included (`baseOf`).
//  - VERSION: the one in force when the workshop signed « Shipped » (the newest whose `issuedAt` is not after that instant). A later version never reaches back.
//  - RATE: the lowest of the base rate, the rates of the periods that cover the local day of shipping (that apply to this workshop), and the rate the workshop accepted.
//    Overlapping periods: the most favourable to the workshop wins (the lowest rate; the highest threshold, below).
//  - THRESHOLD of a civil month: the highest threshold in force on ANY day of that month (a version counts on the day it was issued and on the day the next one was; a
//    period counts on the days it covers), never lower than the threshold the workshop accepted. It is one figure for the whole month.
//  - FRANCHISE: the rate applies only to the part of the month's base that goes over the threshold, consumed in the order of shipping (`shippedAt`, then the line id), per
//    workshop and per civil month, all shops of the directory together. A shop only knows ITS lines: `priorCents` is what the other shops' earlier orders already used.
//  - ROUNDING: each line's fee is its taxable part × rate ÷ 10000 in whole minor units, rounded HALF UP (a half goes up). The total of a month is the sum of the lines.
//  - MONTHS AND DAYS are those of the rule's time zone (Brussels), never UTC (feetime.mjs).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const T = await import(`./feetime.mjs${v}`);
const P = await import(`./feepolicy.mjs${v}`);

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const docsOf = (held) => (held ?? []).map((x) => x.doc ?? x).sort((a, b) => a.version - b.version);

/** The workshop's price of an order, shipping excluded: unit price × quantity of the signed quote. Null when either is not a whole, positive-or-zero number. */
export function baseOf({ unitCents, qty }) {
  return Number.isSafeInteger(unitCents) && unitCents >= 0 && Number.isSafeInteger(qty) && qty >= 1 && Number.isSafeInteger(unitCents * qty) ? unitCents * qty : null;
}
/** `n` × `rateBp` ÷ 10000 in whole units, a half rounded UP. Integers only (n up to 10^10 and rate up to 10^4 stay far inside the safe range). */
export function roundedShare(n, rateBp) {
  if (!Number.isSafeInteger(n) || n < 0 || !Number.isSafeInteger(rateBp) || rateBp < 0 || rateBp > P.MAX_RATE_BP) throw new RangeError("roundedShare: bad input");
  const x = n * rateBp + 5000;
  return (x - (x % 10_000)) / 10_000;
}

/** The version in force at an instant: the newest whose `issuedAt` is not after it, or null (no rule yet). */
export const versionAt = (held, ms) => docsOf(held).filter((d) => d.issuedAt <= ms).pop() ?? null;
/** The time zone of the rule in force at an instant (Brussels while there is none). */
export const tzAt = (held, ms) => versionAt(held, ms)?.base.tz ?? T.DEFAULT_TZ;
/** The civil month an order shipped at `ms` belongs to. */
export const monthAt = (held, ms) => T.monthOf(ms, tzAt(held, ms));

/** Does a scope reach this workshop in this civil month? `joinedAt` = when the workshop registered (instant), or null. */
export function scopeApplies(scope, { workshop, joinedAt, month, tz }) {
  if (scope.kind === "all") return true;
  if (scope.kind === "one") return scope.workshop === workshop;
  if (scope.kind === "new") {
    if (!Number.isSafeInteger(joinedAt)) return false;
    const n = T.monthIndex(month) - T.monthIndex(T.monthOf(joinedAt, tz));
    return n >= 0 && n < scope.months;
  }
  return false;
}

/**
 * The rate and the facts of the rule for one order, shipped at `shippedAt`.
 * → { ok: true, rateBp, version, fingerprint, currency, tz, month, day } | { ok: false, reason: "no_rule" (no version yet in force) | "not_accepted" | "currency" }
 */
export function ruleFor({ held, accepted, workshop, joinedAt = null, shippedAt }) {
  if (!Number.isSafeInteger(shippedAt)) throw new TypeError("ruleFor: bad instant");
  const doc = versionAt(held, shippedAt);
  if (!doc) return { ok: false, reason: "no_rule" };
  if (!P.acceptedOk(accepted)) return { ok: false, reason: "not_accepted" };
  if (accepted.currency !== doc.base.currency) return { ok: false, reason: "currency" };
  const tz = doc.base.tz, day = T.dateOf(shippedAt, tz), month = day.slice(0, 7);
  let rateBp = Math.min(doc.base.rateBp, accepted.rateBp);
  for (const p of doc.periods) {
    if (p.rateBp !== undefined && p.start <= day && day <= p.end && scopeApplies(p.scope, { workshop, joinedAt, month, tz })) rateBp = Math.min(rateBp, p.rateBp);
  }
  return { ok: true, rateBp, version: doc.version, fingerprint: P.fingerprintOf(doc), currency: doc.base.currency, tz, month, day };
}

/**
 * The threshold of a civil month (see the head of this file), or null when no version of the rule was in force on any day of it (or the workshop accepted none).
 * → { ok: true, thresholdCents, currency } | { ok: false, reason: "no_rule" | "not_accepted" | "currency" }
 */
export function thresholdOf({ held, accepted, workshop, joinedAt = null, month }) {
  const docs = docsOf(held);
  if (!P.acceptedOk(accepted)) return { ok: false, reason: "not_accepted" };
  const span = T.monthSpan(month);
  let best = null, currency = null;
  docs.forEach((d, i) => {
    const from = T.dateOf(d.issuedAt, d.base.tz);
    const to = docs[i + 1] ? T.dateOf(docs[i + 1].issuedAt, docs[i + 1].base.tz) : "9999-12-31";
    if (!T.overlaps(from, to, span.first, span.last)) return;
    if (accepted.currency !== d.base.currency) { currency = "bad"; return; }
    const lo = from > span.first ? from : span.first, hi = to < span.last ? to : span.last;
    best = Math.max(best ?? 0, d.base.thresholdCents);
    for (const p of d.periods) {
      if (p.thresholdCents === undefined || !scopeApplies(p.scope, { workshop, joinedAt, month, tz: d.base.tz })) continue;
      if ((p.start > lo ? p.start : lo) <= (p.end < hi ? p.end : hi)) best = Math.max(best, p.thresholdCents);   // the period shares a day with this version's part of the month
    }
  });
  if (best === null) return { ok: false, reason: currency === "bad" ? "currency" : "no_rule" };
  return { ok: true, thresholdCents: Math.max(best, accepted.thresholdCents), currency: accepted.currency };
}

/**
 * The fees of ONE workshop for ONE civil month, line by line.
 * `orders`: [{ id, shippedAt, baseCents }] all shipped in `month`; `priorCents`: what the workshop's earlier orders elsewhere in the directory already used of the month
 * (0 for a shop that knows only its own lines). A line the rule does not reach (no version yet, nothing accepted) owes nothing and uses none of the franchise.
 * → { ok: true, month, thresholdCents | null, currency, baseCents, totalCents, lines: [{ id, shippedAt, baseCents, rateBp, thresholdCents, taxableCents, feeCents, version, reason? }] }
 *   | { ok: false, reason: "malformed" | "month" }
 */
export function computeMonth({ held, accepted, workshop, joinedAt = null, month, orders, priorCents = 0 }) {
  if (!T.monthOk(month) || !Array.isArray(orders) || !Number.isSafeInteger(priorCents) || priorCents < 0) return { ok: false, reason: "malformed" };
  const ids = new Set();
  for (const o of orders) {
    if (!isObj(o) || typeof o.id !== "string" || !o.id || ids.has(o.id) || !Number.isSafeInteger(o.shippedAt) || !Number.isSafeInteger(o.baseCents) || o.baseCents < 0) return { ok: false, reason: "malformed" };
    ids.add(o.id);
    if (monthAt(held, o.shippedAt) !== month) return { ok: false, reason: "month" };
  }
  const sorted = [...orders].sort((a, b) => a.shippedAt - b.shippedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const th = thresholdOf({ held, accepted, workshop, joinedAt, month });
  let used = priorCents, baseCents = 0, totalCents = 0;
  const lines = sorted.map((o) => {
    const r = ruleFor({ held, accepted, workshop, joinedAt, shippedAt: o.shippedAt });
    if (!r.ok || !th.ok) return { id: o.id, shippedAt: o.shippedAt, baseCents: o.baseCents, rateBp: 0, thresholdCents: 0, taxableCents: 0, feeCents: 0, version: 0, reason: r.ok ? th.reason : r.reason };
    const over = (n) => Math.max(0, n - th.thresholdCents);
    const taxableCents = over(used + o.baseCents) - over(used);
    used += o.baseCents;
    baseCents += o.baseCents;
    const feeCents = roundedShare(taxableCents, r.rateBp);
    totalCents += feeCents;
    return { id: o.id, shippedAt: o.shippedAt, baseCents: o.baseCents, rateBp: r.rateBp, thresholdCents: th.thresholdCents, taxableCents, feeCents, version: r.version };
  });
  return { ok: true, month, thresholdCents: th.ok ? th.thresholdCents : null, currency: th.ok ? th.currency : null, baseCents, totalCents, lines };
}
