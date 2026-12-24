// Shop (beta): the calculation and the signed rule of the directory (feetime.mjs, feepolicy.mjs, fees.mjs). Pure tests with FIXED VECTORS.
// Every figure below is INVENTED, arbitrary and meant to look so (rates 4321, 2468, 1357, 1111, 2500; thresholds 98765, 135790, 154321, 117531; currency "EUR"): none of them is, or is
// near, a figure of any real rule, and the code under test holds none. Dates are made up as well. The same table must give the same result in the central service.
import test from "node:test";
import assert from "node:assert/strict";

const Net = await import("../modules/shop/net.mjs");
const T = await import("../modules/shop/feetime.mjs");
const P = await import("../modules/shop/feepolicy.mjs");
const F = await import("../modules/shop/fees.mjs");

const KEYS = Net.generateKeyPair();
const at = (iso) => Date.parse(iso);
const BASE = { rateBp: 4321, thresholdCents: 98765, currency: "EUR", tz: "Europe/Brussels" };
const doc = (version, issuedAt, previous, over = {}) => ({ version, issuedAt, previous, base: { ...BASE, ...(over.base ?? {}) }, periods: over.periods ?? [], notice: over.notice ?? "" });
const signed = (d, key = KEYS.privateKey) => P.signPolicy(d, key);
const period = (id, start, end, over = {}) => ({ id, name: `Period ${id}`, start, end, scope: { kind: "all" }, ...over });
/** A chain of documents (each names the one before). `list` = [{ issuedAt, over }]. → documents */
function chain(list) {
  const out = [];
  list.forEach((x, i) => out.push(doc(i + 1, x.issuedAt, i === 0 ? null : P.fingerprintOf(out[i - 1]), x.over)));
  return out;
}
const T0 = at("2031-01-01T00:00:00Z");
const ACCEPT = P.acceptedOf(doc(1, T0, null), T0);
const WORKSHOP = "etoile_nord";
const month = (docs, orders, m, extra = {}) => F.computeMonth({ held: docs, accepted: ACCEPT, workshop: WORKSHOP, joinedAt: at("2030-06-15T12:00:00Z"), month: m, orders, ...extra });
const order = (id, iso, baseCents) => ({ id, shippedAt: at(iso), baseCents });
const fees = (r) => r.lines.map((l) => l.feeCents);

// ── Calendar ────────────────────────────────────────────────────────────────────────────────────────────────────
test("calendar: civil days and months are those of Brussels, not of UTC (midnight, clock changes, 31 December)", () => {
  // winter (UTC+1): 23:00 UTC is already midnight in Brussels
  assert.equal(T.monthOf(at("2031-01-31T22:59:59.999Z")), "2031-01");
  assert.equal(T.monthOf(at("2031-01-31T23:00:00.000Z")), "2031-02");
  // summer (UTC+2): the 31st of March 2031 is already summer time, midnight is 22:00 UTC
  assert.equal(T.dateOf(at("2031-03-31T21:59:59.999Z")), "2031-03-31");
  assert.equal(T.dateOf(at("2031-03-31T22:00:00.000Z")), "2031-04-01");
  // spring forward (Sunday 30 March 2031, 01:00 UTC): a day of 23 hours, still one day
  assert.equal(T.dateOf(at("2031-03-30T00:59:59Z")), "2031-03-30");
  assert.equal(T.dateOf(at("2031-03-30T01:00:00Z")), "2031-03-30");
  assert.equal(T.dateOf(at("2031-03-29T22:59:59Z")), "2031-03-29");
  assert.equal(T.dateOf(at("2031-03-29T23:00:00Z")), "2031-03-30");
  // fall back (Sunday 26 October 2031, 01:00 UTC): a day of 25 hours
  assert.equal(T.dateOf(at("2031-10-25T22:00:00Z")), "2031-10-26");
  assert.equal(T.dateOf(at("2031-10-26T22:59:59Z")), "2031-10-26");
  assert.equal(T.dateOf(at("2031-10-26T23:00:00Z")), "2031-10-27");
  // the last second of the year
  assert.equal(T.monthOf(at("2031-12-31T22:59:59.999Z")), "2031-12");
  assert.equal(T.monthOf(at("2031-12-31T23:00:00.000Z")), "2032-01");
  assert.equal(T.addMonths("2031-12", 1), "2032-01");
  assert.equal(T.addMonths("2031-01", -1), "2030-12");
  assert.deepEqual(T.monthSpan("2032-02"), { first: "2032-02-01", last: "2032-02-29" });
  assert.equal(T.dateOk("2031-02-29"), false);
  assert.equal(T.dateOk("2032-02-29"), true);
  assert.equal(T.tzOk("Europe/Brussels"), true);
  assert.equal(T.tzOk("Nowhere/Land"), false);
});

// ── The signed rule ─────────────────────────────────────────────────────────────────────────────────────────────
test("rule: a document signed by the pinned key is accepted; a wrong key, a changed byte, an unknown field are refused", () => {
  const d1 = doc(1, T0, null);
  const s1 = signed(d1);
  assert.deepEqual(P.verifyPolicy(s1, KEYS.publicKey), { ok: true, doc: d1, fingerprint: P.fingerprintOf(d1) });
  const other = Net.generateKeyPair();
  assert.equal(P.verifyPolicy(s1, other.publicKey).reason, "signature");
  assert.equal(P.verifyPolicy({ ...s1, doc: { ...s1.doc, base: { ...BASE, rateBp: 4320 } } }, KEYS.publicKey).reason, "signature");
  assert.equal(P.verifyPolicy({ ...s1, doc: { ...s1.doc, extra: 1 } }, KEYS.publicKey).reason, "malformed");
  assert.equal(P.verifyPolicy({ ...s1, extra: 1 }, KEYS.publicKey).reason, "malformed");
  assert.equal(P.verifyPolicy(s1, "").reason, "malformed");
  assert.equal(P.verifyPolicy(null, KEYS.publicKey).reason, "malformed");
});

test("rule: a period always has a real end, a rate or a threshold, a scope; amounts are whole numbers", () => {
  const bad = (p) => assert.equal(P.policyOf(doc(1, T0, null, { periods: [p] })), null);
  const ok = period("a", "2031-03-10", "2031-03-20", { rateBp: 2468 });
  assert.ok(P.policyOf(doc(1, T0, null, { periods: [ok] })));
  bad({ ...ok, end: undefined });
  bad({ id: "a", name: "x", start: "2031-03-10", scope: { kind: "all" }, rateBp: 1 });
  bad({ ...ok, end: "2031-03-09" });                                    // ends before it starts
  bad({ ...ok, end: "2031-02-30" });                                    // not a date
  bad({ ...ok, rateBp: undefined });                                    // neither rate nor threshold
  bad({ ...ok, rateBp: 12.5 });
  bad({ ...ok, rateBp: 10_001 });
  bad({ ...ok, thresholdCents: -1 });
  bad({ ...ok, scope: { kind: "new" } });
  bad({ ...ok, scope: { kind: "new", months: 0 } });
  bad({ ...ok, scope: { kind: "everyone" } });
  assert.equal(P.policyOf(doc(1, T0, null, { periods: [ok, { ...ok }] })), null, "two periods with one id");
  assert.equal(P.policyOf(doc(1, T0, null, { base: { rateBp: 1.5 } })), null);
  assert.equal(P.policyOf(doc(1, T0, null, { base: { tz: "Nowhere/Land" } })), null);
  assert.equal(P.policyOf(doc(2, T0, null)), null, "version 2 cannot have no previous");
  assert.equal(P.policyOf(doc(1, T0, "a".repeat(64))), null, "version 1 cannot have a previous");
});

test("rule: versions only grow, form one chain, are never lowered or replayed with other content; all are kept", () => {
  const [d1, d2, d3] = chain([{ issuedAt: T0 }, { issuedAt: T0 + 86_400_000 }, { issuedAt: T0 + 2 * 86_400_000 }]);
  let held = [];
  const take = (d, key = KEYS.privateKey) => { const r = P.acceptPolicy(held, signed(d, key), KEYS.publicKey); if (r.ok && r.add) held = [...held, signed(d, key)]; return r; };
  assert.deepEqual(take(d1), { ok: true, add: true });
  assert.deepEqual(take(d1), { ok: true, add: false }, "the same version again is harmless");
  assert.equal(take(d3).reason, "chain", "a version cannot skip the one before it");
  assert.deepEqual(take(d2), { ok: true, add: true });
  assert.deepEqual(take(d3), { ok: true, add: true });
  assert.equal(held.length, 3, "every version is kept");
  assert.equal(P.chainOk(held), true);
  assert.equal(P.newest(held).version, 3);
  assert.equal(take(d2).add, false, "an older one already held is only a repeat");
  assert.equal(P.acceptPolicy(held, signed(doc(2, T0 + 5, P.fingerprintOf(d1), { base: { rateBp: 1 } })), KEYS.publicKey).reason, "conflict", "same version, other content");
  assert.equal(P.acceptPolicy([held[0], held[2]], signed(d2), KEYS.publicKey).reason, "older", "lower than the newest held, and not held");
  assert.equal(P.acceptPolicy(held, signed(chain([{ issuedAt: T0 }, { issuedAt: T0 + 86_400_000 }, { issuedAt: T0 + 2 * 86_400_000 }, { issuedAt: T0 + 3 * 86_400_000 }])[3], Net.generateKeyPair().privateKey), KEYS.publicKey).reason, "signature");
  const d4 = doc(4, T0 + 1, P.fingerprintOf(d3));
  assert.equal(P.acceptPolicy(held, signed(d4), KEYS.publicKey).reason, "time", "issued before the version it follows");
  assert.equal(P.chainOk([held[0], held[2]]), false, "a gap breaks the chain");
});

test("rule: a harder version is told apart from the one the workshop accepted", () => {
  const acc = P.acceptedOf(doc(1, T0, null), T0);
  const cmp = (base) => P.compareToAccepted(doc(2, T0, "a".repeat(64), { base }), acc);
  assert.equal(cmp({}), "same");
  assert.equal(cmp({ rateBp: 4322 }), "harder");
  assert.equal(cmp({ thresholdCents: 98764 }), "harder");
  assert.equal(cmp({ currency: "USD" }), "harder");
  assert.equal(cmp({ rateBp: 4320 }), "softer");
  assert.equal(cmp({ thresholdCents: 98766 }), "softer");
  assert.equal(cmp({ rateBp: 4320, thresholdCents: 98764 }), "harder", "one better and one worse is harder");
  assert.equal(P.compareToAccepted(doc(1, T0, null), null), "harder", "nothing accepted: everything is harder");
});

// ── Fixed vectors of the calculation ─────────────────────────────────────────────────────────────────────────────
test("vector: under the threshold, nothing is due", () => {
  const r = month(chain([{ issuedAt: T0 }]), [order("a", "2031-03-05T10:00:00Z", 50_000)], "2031-03");
  assert.equal(r.ok, true);
  assert.equal(r.thresholdCents, 98765);
  assert.deepEqual(fees(r), [0]);
  assert.equal(r.totalCents, 0);
});

test("vector: exactly at the threshold, nothing is due; one cent above, the share of one cent", () => {
  const docs = chain([{ issuedAt: T0 }]);
  assert.deepEqual(fees(month(docs, [order("a", "2031-03-05T10:00:00Z", 50_000), order("b", "2031-03-06T10:00:00Z", 48_765)], "2031-03")), [0, 0]);
  const r = month(docs, [order("a", "2031-03-05T10:00:00Z", 50_000), order("b", "2031-03-06T10:00:00Z", 48_765), order("c", "2031-03-07T10:00:00Z", 1)], "2031-03");
  assert.deepEqual(r.lines.map((l) => l.taxableCents), [0, 0, 1]);
  assert.deepEqual(fees(r), [0, 0, 0], "one cent × 43.21 % = 0.43 cent: rounded down");
});

test("vector: above the threshold, the rate applies only to the part that goes over, in the order of shipping", () => {
  const docs = chain([{ issuedAt: T0 }]);
  const r = month(docs, [order("late", "2031-03-09T10:00:00Z", 30_000), order("first", "2031-03-02T10:00:00Z", 90_000)], "2031-03");
  assert.deepEqual(r.lines.map((l) => l.id), ["first", "late"], "the order of shipping, whatever the order of the list");
  assert.deepEqual(r.lines.map((l) => l.taxableCents), [0, 21_235], "90000 is under 98765; of the next 30000, 21235 goes over");
  assert.deepEqual(fees(r), [0, 9176], "21235 × 4321 ÷ 10000 = 9175.9... → 9176");
  assert.equal(r.totalCents, 9176);
  assert.equal(r.baseCents, 90_000 + 30_000);
  // one big order
  assert.deepEqual(fees(month(docs, [order("big", "2031-03-02T10:00:00Z", 108_765)], "2031-03")), [4321], "10000 over × 4321 ÷ 10000");
  // what the directory's other shops already used of the month comes first
  assert.deepEqual(fees(month(docs, [order("a", "2031-03-02T10:00:00Z", 10_000)], "2031-03", { priorCents: 98_765 })), [4321]);
  assert.deepEqual(fees(month(docs, [order("a", "2031-03-02T10:00:00Z", 10_000)], "2031-03", { priorCents: 90_000 })), [Math.round(1235 * 0.4321)]);
  // a new month starts again from zero
  assert.deepEqual(fees(month(docs, [order("a", "2031-04-02T10:00:00Z", 50_000)], "2031-04")), [0]);
});

test("vector: rounding is to whole cents, a half goes up, and the same on every line", () => {
  assert.equal(F.roundedShare(2, 2500), 1, "0.5 → 1");
  assert.equal(F.roundedShare(1, 2500), 0, "0.25 → 0");
  assert.equal(F.roundedShare(6, 2500), 2, "1.5 → 2");
  assert.equal(F.roundedShare(3, 4999), 1, "1.4997 → 1");
  assert.equal(F.roundedShare(1157, 4321), 500, "500.4397 → 500");
  assert.equal(F.roundedShare(0, 4321), 0);
  assert.equal(F.roundedShare(10_000_000_000, 10_000), 10_000_000_000);
  assert.throws(() => F.roundedShare(1.5, 100));
  assert.throws(() => F.roundedShare(1, 10_001));
  assert.throws(() => F.roundedShare(-1, 100));
  const docs = chain([{ issuedAt: T0, over: { base: { thresholdCents: 0 }, periods: [period("h", "2031-03-01", "2031-03-31", { rateBp: 2500 })] } }]);
  const acc = { ...ACCEPT, thresholdCents: 0 };
  const r = F.computeMonth({ held: docs, accepted: acc, workshop: WORKSHOP, month: "2031-03", orders: [order("a", "2031-03-02T10:00:00Z", 2), order("b", "2031-03-03T10:00:00Z", 2)] });
  assert.deepEqual(fees(r), [1, 1], "each line is rounded by itself: two halves are two cents");
  assert.equal(r.totalCents, 2);
  assert.equal(F.baseOf({ unitCents: 1999, qty: 3 }), 5997);
  assert.equal(F.baseOf({ unitCents: 1.5, qty: 3 }), null);
  assert.equal(F.baseOf({ unitCents: 100, qty: 0 }), null);
});

test("vector: two periods that overlap — the most favourable to the workshop wins, rate and threshold apart", () => {
  const periods = [
    period("a", "2031-03-10", "2031-03-20", { rateBp: 2468 }),
    period("b", "2031-03-15", "2031-03-25", { rateBp: 1357 }),
    period("c", "2031-03-05", "2031-03-06", { thresholdCents: 135_790 }),
    period("d", "2031-03-01", "2031-03-31", { thresholdCents: 117_531 }),
  ];
  const docs = chain([{ issuedAt: T0, over: { periods } }]);
  const rate = (iso) => F.ruleFor({ held: docs, accepted: ACCEPT, workshop: WORKSHOP, shippedAt: at(iso) }).rateBp;
  assert.equal(rate("2031-03-09T10:00:00Z"), 4321, "no period yet");
  assert.equal(rate("2031-03-12T10:00:00Z"), 2468, "only a");
  assert.equal(rate("2031-03-17T10:00:00Z"), 1357, "a and b: the lower rate");
  assert.equal(rate("2031-03-22T10:00:00Z"), 1357, "only b");
  assert.equal(rate("2031-03-26T10:00:00Z"), 4321, "none");
  // the threshold of the month is the highest one in force a day of that month: c, even for an order of the 26th
  assert.equal(month(docs, [order("x", "2031-03-26T10:00:00Z", 140_000)], "2031-03").thresholdCents, 135_790);
  assert.deepEqual(fees(month(docs, [order("x", "2031-03-26T10:00:00Z", 140_000)], "2031-03")), [Math.round(4210 * 0.4321)]);
  // the period's own days are included: first and last day
  assert.equal(rate("2031-03-10T00:00:00+01:00"), 2468);
  assert.equal(rate("2031-03-20T23:59:59+01:00"), 1357);
  assert.equal(rate("2031-03-25T23:59:59+01:00"), 1357);
  assert.equal(rate("2031-03-26T00:00:00+01:00"), 4321);
});

test("vector: the scope « new » reaches a workshop only in its first months (the month it registered counts as the first)", () => {
  const periods = [period("n", "2031-01-01", "2031-12-31", { rateBp: 1111, thresholdCents: 154_321, scope: { kind: "new", months: 2 } })];
  const docs = chain([{ issuedAt: T0, over: { periods } }]);
  const joined = at("2031-02-20T12:00:00Z");
  const run = (m, iso, o = {}) => F.computeMonth({ held: docs, accepted: ACCEPT, workshop: WORKSHOP, joinedAt: joined, month: m, orders: [order("x", iso, 160_000)], ...o });
  assert.equal(run("2031-01", "2031-01-10T10:00:00Z").thresholdCents, 98765, "before it registered: not new");
  assert.equal(run("2031-02", "2031-02-25T10:00:00Z").thresholdCents, 154_321, "first month");
  assert.equal(run("2031-03", "2031-03-10T10:00:00Z").thresholdCents, 154_321, "second month");
  assert.equal(run("2031-04", "2031-04-10T10:00:00Z").thresholdCents, 98765, "third month: no longer new");
  assert.deepEqual(fees(run("2031-03", "2031-03-10T10:00:00Z")), [F.roundedShare(160_000 - 154_321, 1111)]);
  assert.deepEqual(fees(run("2031-04", "2031-04-10T10:00:00Z")), [Math.round(61_235 * 0.4321)]);
  assert.equal(run("2031-03", "2031-03-10T10:00:00Z", { joinedAt: null }).thresholdCents, 98765, "unknown registration: never new");
  // « one workshop »
  const one = chain([{ issuedAt: T0, over: { periods: [period("o", "2031-03-01", "2031-03-31", { rateBp: 2468, scope: { kind: "one", workshop: "lune_douce" } })] } }]);
  const rateFor = (w) => F.ruleFor({ held: one, accepted: ACCEPT, workshop: w, shippedAt: at("2031-03-10T10:00:00Z") }).rateBp;
  assert.equal(rateFor("lune_douce"), 2468);
  assert.equal(rateFor("etoile_nord"), 4321);
});

test("vector: a period that straddles two months counts in both", () => {
  const docs = chain([{ issuedAt: T0, over: { periods: [period("s", "2031-03-25", "2031-04-05", { rateBp: 2468, thresholdCents: 154_321 })] } }]);
  assert.equal(month(docs, [], "2031-02").thresholdCents, 98765);
  assert.equal(month(docs, [], "2031-03").thresholdCents, 154_321);
  assert.equal(month(docs, [], "2031-04").thresholdCents, 154_321);
  assert.equal(month(docs, [], "2031-05").thresholdCents, 98765);
  const rate = (iso) => F.ruleFor({ held: docs, accepted: ACCEPT, workshop: WORKSHOP, shippedAt: at(iso) }).rateBp;
  assert.deepEqual([rate("2031-03-24T10:00:00Z"), rate("2031-03-25T10:00:00Z"), rate("2031-04-05T10:00:00Z"), rate("2031-04-06T10:00:00Z")], [4321, 2468, 2468, 4321]);
});

test("vector: midnight in Brussels, clock changes and the 31st of December decide the day, the month and the period", () => {
  // midnight: the last instant of March and the first of April
  const docs = chain([{ issuedAt: T0, over: { periods: [period("m", "2031-03-31", "2031-03-31", { rateBp: 2468 })] } }]);
  const ruleAt = (iso) => F.ruleFor({ held: docs, accepted: ACCEPT, workshop: WORKSHOP, shippedAt: at(iso) });
  assert.equal(ruleAt("2031-03-31T21:59:59.999Z").rateBp, 2468);
  assert.equal(ruleAt("2031-03-31T21:59:59.999Z").month, "2031-03");
  assert.equal(ruleAt("2031-03-31T22:00:00.000Z").rateBp, 4321);
  assert.equal(ruleAt("2031-03-31T22:00:00.000Z").month, "2031-04");
  assert.equal(month(docs, [order("x", "2031-03-31T22:00:00Z", 1)], "2031-03").reason, "month", "an order of April does not belong to March");
  // clock changes: a period on the day of the change covers the whole 23-hour or 25-hour day
  const change = chain([{ issuedAt: T0, over: { periods: [period("p", "2031-03-30", "2031-03-30", { rateBp: 2468 }), period("q", "2031-10-26", "2031-10-26", { rateBp: 1357 })] } }]);
  const r = (iso) => F.ruleFor({ held: change, accepted: ACCEPT, workshop: WORKSHOP, shippedAt: at(iso) }).rateBp;
  assert.deepEqual([r("2031-03-29T22:59:59Z"), r("2031-03-29T23:00:00Z"), r("2031-03-30T00:59:59Z"), r("2031-03-30T01:00:00Z"), r("2031-03-30T21:59:59Z"), r("2031-03-30T22:00:00Z")], [4321, 2468, 2468, 2468, 2468, 4321]);
  assert.deepEqual([r("2031-10-25T21:59:59Z"), r("2031-10-25T22:00:00Z"), r("2031-10-26T00:59:59Z"), r("2031-10-26T01:00:00Z"), r("2031-10-26T22:59:59Z"), r("2031-10-26T23:00:00Z")], [4321, 1357, 1357, 1357, 1357, 4321]);
  // 31 December: a period of the last day, and a month that closes at 22:59:59.999 UTC
  const ye = chain([{ issuedAt: T0, over: { periods: [period("y", "2031-12-31", "2032-01-01", { rateBp: 2468, thresholdCents: 154_321 })] } }]);
  const yr = (iso) => F.ruleFor({ held: ye, accepted: ACCEPT, workshop: WORKSHOP, shippedAt: at(iso) });
  assert.equal(yr("2031-12-31T22:59:59.999Z").month, "2031-12");
  assert.equal(yr("2031-12-31T22:59:59.999Z").rateBp, 2468);
  assert.equal(yr("2031-12-31T23:00:00.000Z").month, "2032-01");
  assert.equal(yr("2031-12-31T23:00:00.000Z").rateBp, 2468);
  assert.equal(yr("2032-01-01T23:00:00.000Z").rateBp, 4321);
  assert.equal(F.computeMonth({ held: ye, accepted: ACCEPT, workshop: WORKSHOP, month: "2031-12", orders: [] }).thresholdCents, 154_321);
  assert.equal(F.computeMonth({ held: ye, accepted: ACCEPT, workshop: WORKSHOP, month: "2032-01", orders: [] }).thresholdCents, 154_321);
});

test("vector: the version in force at shipping decides; a later version never reaches back; the accepted figures are the bounds", () => {
  const v1 = doc(1, at("2031-03-01T00:00:00Z"), null);
  const v2 = doc(2, at("2031-03-15T12:00:00Z"), P.fingerprintOf(v1), { base: { rateBp: 2468, thresholdCents: 117_531 } });
  const v3 = doc(3, at("2031-03-20T12:00:00Z"), P.fingerprintOf(v2), { base: { rateBp: 9000, thresholdCents: 1000 } });   // much harder than accepted
  const docs = [v1, v2, v3];
  const rate = (iso) => F.ruleFor({ held: docs, accepted: ACCEPT, workshop: WORKSHOP, shippedAt: at(iso) });
  assert.equal(rate("2031-03-10T10:00:00Z").rateBp, 4321);
  assert.equal(rate("2031-03-10T10:00:00Z").version, 1);
  assert.equal(rate("2031-03-16T10:00:00Z").rateBp, 2468, "a softer version applies at once");
  assert.equal(rate("2031-03-16T10:00:00Z").version, 2);
  assert.equal(rate("2031-03-25T10:00:00Z").rateBp, 4321, "a harder one never goes beyond what was accepted");
  assert.equal(rate("2031-03-25T10:00:00Z").version, 3);
  // the month's threshold: the highest of any version in force a day of the month, never below the accepted one
  assert.equal(month(docs, [], "2031-03").thresholdCents, 117_531);
  assert.equal(month([v1, v3].map((d, i) => (i === 1 ? { ...d, version: 2, previous: P.fingerprintOf(v1) } : d)), [], "2031-04").thresholdCents, 98765, "a lower threshold is never below the accepted one");
  assert.equal(rate("2031-02-28T10:00:00Z").reason, "no_rule", "before the first version");
});

test("vector: no rule, nothing accepted, another currency: nothing is due and no franchise is used", () => {
  const orders = [order("a", "2031-03-05T10:00:00Z", 500_000)];
  assert.deepEqual(F.computeMonth({ held: [], accepted: ACCEPT, workshop: WORKSHOP, month: "2031-03", orders }).totalCents, 0);
  assert.equal(F.computeMonth({ held: [], accepted: ACCEPT, workshop: WORKSHOP, month: "2031-03", orders }).lines[0].reason, "no_rule");
  const docs = chain([{ issuedAt: T0 }]);
  const none = F.computeMonth({ held: docs, accepted: null, workshop: WORKSHOP, month: "2031-03", orders });
  assert.equal(none.totalCents, 0);
  assert.equal(none.lines[0].reason, "not_accepted");
  const usd = F.computeMonth({ held: docs, accepted: { ...ACCEPT, currency: "USD" }, workshop: WORKSHOP, month: "2031-03", orders });
  assert.equal(usd.totalCents, 0);
  assert.equal(usd.lines[0].reason, "currency");
  // a line the rule does not reach uses none of the franchise
  const mixed = F.computeMonth({ held: chain([{ issuedAt: at("2031-03-10T00:00:00Z") }]), accepted: ACCEPT, workshop: WORKSHOP, month: "2031-03",
    orders: [order("early", "2031-03-05T10:00:00Z", 90_000), order("late", "2031-03-12T10:00:00Z", 108_765)] });
  assert.deepEqual(fees(mixed), [0, 4321], "the early order is outside the rule: the franchise is still whole for the late one");
});

test("vector: the same input gives the same output, in any order, any number of times (replayable)", () => {
  const docs = chain([{ issuedAt: T0, over: { periods: [period("a", "2031-03-10", "2031-03-20", { rateBp: 2468 })] } }]);
  const orders = [order("c", "2031-03-12T10:00:00Z", 70_000), order("a", "2031-03-02T10:00:00Z", 60_000), order("b", "2031-03-12T10:00:00Z", 50_000), order("d", "2031-03-30T10:00:00Z", 10_000)];
  const copy = structuredClone(orders);
  const first = month(docs, orders, "2031-03");
  assert.deepEqual(orders, copy, "the input is never changed");
  assert.deepEqual(month(docs, [...orders].reverse(), "2031-03"), first);
  assert.deepEqual(month(docs, orders, "2031-03"), first);
  assert.deepEqual(first.lines.map((l) => l.id), ["a", "b", "c", "d"], "same instant: by id");
  assert.equal(first.totalCents, first.lines.reduce((s, l) => s + l.feeCents, 0));
  assert.equal(month(docs, [{ ...orders[0] }, { ...orders[0] }], "2031-03").reason, "malformed", "one id twice");
  assert.equal(month(docs, [{ id: "z", shippedAt: 1.5, baseCents: 1 }], "2031-03").reason, "malformed");
  assert.equal(month(docs, [], "2031-13").reason, "malformed");
});
