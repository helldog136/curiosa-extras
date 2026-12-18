// T-088 lot T4-1: the contract `shop.workshop` v1 completed, and the shop's own files reaching the workshop's rows and terms through it only.
//  1. A closed list of methods; the provider inside the shop has exactly these, with the SAME arguments as a provider through the core.
//  2. Each method WITHOUT a provider (shop-custom-items not installed: the core answers `unavailable`): its fixed answer, never an error, no console line.
//  3. Through the core, the answers are read by their fields: anything else is the fixed answer.
//  4. The files of the shop that stay (desknet.mjs, netdesign.mjs, retention.mjs, pairing.workshop.mjs, pairadmin.mjs) call the switch, with listed arguments.
// The provider through the core is simulated on the fake context (the core's test kit answers `unavailable` for a service nobody offers). Every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { world, buy, sync, latest, shop, def, Pair, PA } from "./helpers/netWorld.mjs";

const ND = await import("../modules/shop/netdesign.mjs");
const Wk = await import("../modules/shop/workshop.mjs");
const Internal = await import("../modules/shop/workshop.internal.mjs");
const Net = await import("../modules/shop/desknet.mjs");
const Ret = await import("../modules/shop/retention.mjs");

/** Run `fn` with the shop looking for its workshop through the core (as after lot T4), the console caught. → { out, lines } */
async function withoutInternal(fn) {
  const lines = [], keep = {};
  for (const k of ["log", "info", "warn", "error", "debug"]) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map(String).join(" ")); }
  Wk.hooks.internal = false;
  try { return { out: await fn(), lines }; } finally { Wk.hooks.internal = true; Object.assign(console, keep); }
}
/** A provider of "shop.workshop" on the shop's services (shop-custom-items installed); every call noted. → the calls */
function plugWorkshop(ctx, methods) {
  const svc = ctx.api.services, call = svc.call.bind(svc);
  const seen = [];
  svc.call = async (service, method, args, opts) => {
    if (service !== Wk.SERVICE) return call(service, method, args, opts);
    seen.push([method, args]);
    if (typeof methods[method] !== "function") return { ok: false, reason: "no_method" };
    try { return { ok: true, value: await methods[method](args) }; } catch { return { ok: false, reason: "failed" }; }
  };
  return seen;
}
/** The provider inside the shop behind the core's door, with exactly the arguments the core carries. */
const asService = (ctx) => Object.fromEntries(Wk.METHODS.map((m) => [m, (args) => Internal.provider[m](ctx, structuredClone(args))]));
const errorLines = (ctx, from) => ctx.calls.log.slice(from).filter((l) => l.level === "error" || /error|fail/i.test(l.action ?? ""));
/** A world where the workshop has one order to accept and the design it validated. */
async function withOrder() {
  const w = await world();
  await buy(w);
  await sync(w);
  const x = await latest(w.S, "workshop");
  const d = (await ND.listDesigns(w.S.ctx)).find((y) => y.role === "workshop");
  return { w, x, d };
}

// ── 1. The contract ──────────────────────────────────────────────────────────────────────────────────────────
test("contract shop.workshop v1 (T4-1): a closed list of methods; the provider inside the shop has exactly these, each (ctx, args); `counts` is gone", () => {
  assert.deepEqual([...Wk.METHODS], ["handle", "terms", "availability", "orderRef", "orderRefs", "designRef", "retention", "customErase", "answerDropped"]);
  assert.ok(Object.isFrozen(Wk.METHODS) && Object.isFrozen(Internal.provider));
  assert.deepEqual(Object.keys(Internal.provider), [...Wk.METHODS]);
  for (const m of Wk.METHODS) assert.equal(typeof Internal.provider[m], "function", m);
  assert.ok(!Wk.METHODS.includes("counts"));
});

test("the provider inside the shop and the same provider through the core give the same answers, with the same arguments (no key, no address)", async () => {
  const { w, x, d } = await withOrder();
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const inside = {
    orderRef: await Wk.orderRef(w.S.ctx, x.id), orderRefs: await Wk.orderRefs(w.S.ctx), designRef: await Wk.designRef(w.S.ctx, d.id), terms: await Wk.terms(w.S.ctx),
    termsAnswer: await Wk.termsAnswer(w.S.ctx), handle: await Wk.handle(w.S.ctx, sp, { op: "catalog.list", body: {} }, Date.now()),
  };
  const seen = plugWorkshop(w.S.ctx, asService(w.S.ctx));
  const { out: through, lines } = await withoutInternal(async () => ({
    orderRef: await Wk.orderRef(w.S.ctx, x.id), orderRefs: await Wk.orderRefs(w.S.ctx), designRef: await Wk.designRef(w.S.ctx, d.id), terms: await Wk.terms(w.S.ctx),
    termsAnswer: await Wk.termsAnswer(w.S.ctx), handle: await Wk.handle(w.S.ctx, sp, { op: "catalog.list", body: {} }, Date.now()),
  }));
  assert.deepEqual(through, inside);
  assert.deepEqual(lines, []);
  // what they look like
  assert.deepEqual(inside.orderRef, { open: true, held: false, title: x.title, pairingId: w.s, frieze: inside.orderRef.frieze, todo: { label: "netAccept", href: `?no=${x._row}`, dialog: true } });
  assert.equal(inside.orderRef.frieze[0].key, "requested");
  assert.deepEqual(inside.orderRefs, [{ id: x.id, pairingId: w.s, label: `1 × ${x.title}`, createdAt: x.createdAt }]);
  assert.deepEqual(inside.designRef, { pairingId: w.s, title: d.title, href: `?design=${d._row}`, right: "network.orders" });
  assert.deepEqual(inside.terms.modes, inside.terms.terms.settlementModes);
  assert.equal(inside.handle.ok, true);
  // the arguments the core carried: listed fields only; the pairing as host.mjs pairingView, never a key or an address
  const handled = seen.find(([m]) => m === "handle")[1];
  assert.deepEqual(Object.keys(handled), ["op", "pairing", "body", "now"]);
  assert.deepEqual(Object.keys(handled.pairing), ["id", "role", "state", "peerId", "peerName", "settlementMode", "termsVersionAccepted"]);
  assert.ok(!JSON.stringify(seen).includes(sp.peerKey) && !JSON.stringify(seen).includes(sp.peerUrl));
  assert.deepEqual(seen.find(([m]) => m === "orderRef")[1], { id: x.id });
  assert.deepEqual(seen.find(([m]) => m === "designRef")[1], { id: d.id });
});

test("the provider inside the shop refuses a pairing that is not one of its workshop pairings (a broken rule), whatever view it is given", async () => {
  const w = await world();
  for (const pairing of [null, {}, { id: "zzzzzzzzzzzzzzzz" }, { id: w.c }, "x"]) {
    assert.deepEqual(await Internal.provider.handle(w.S.ctx, { op: "catalog.list", pairing, body: {} }), { ok: false, code: "refused", abuse: true }, JSON.stringify(pairing));
  }
  assert.deepEqual(await Internal.provider.handle(w.S.ctx, { op: "pair.end", pairing: { id: w.s }, body: {} }), { ok: false, code: "refused", abuse: true }, "an op that is not the workshop's");
});

// ── 2. Without a provider ────────────────────────────────────────────────────────────────────────────────────
test("shop-custom-items NOT installed: every method of shop.workshop gives its fixed answer; no error, no journal line of error, no console line", async () => {
  const { w, x, d } = await withOrder();
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const log0 = w.S.ctx.calls.log.length;
  const { out, lines } = await withoutInternal(async () => ({
    handle: await Wk.handle(w.S.ctx, sp, { op: "order", body: {} }), terms: await Wk.terms(w.S.ctx), termsAnswer: await Wk.termsAnswer(w.S.ctx), availability: await Wk.availability(w.S.ctx, {}),
    orderRef: await Wk.orderRef(w.S.ctx, x.id), orderRefs: await Wk.orderRefs(w.S.ctx), designRef: await Wk.designRef(w.S.ctx, d.id),
    retention: await Wk.retention(w.S.ctx), customErase: await Wk.customErase(w.S.ctx, x.id, w.s), answerDropped: await Wk.answerDropped(w.S.ctx, { pairing: w.s, body: { designId: d.id, seq: 1, result: "validated" } }),
  }));
  assert.deepEqual(out, { handle: Wk.NOT_A_WORKSHOP, terms: null, termsAnswer: null, availability: { state: "unknown" }, orderRef: null, orderRefs: [], designRef: null, retention: undefined, customErase: false, answerDropped: undefined });
  assert.deepEqual(lines, []);
  assert.deepEqual(errorLines(w.S.ctx, log0), []);
});

test("NOT installed: the shop's own files read nothing of the workshop: messaging, design view, retention, invitations, tab « Paired shops » (the shop still sells)", async () => {
  const { w, x, d } = await withOrder();
  const before = JSON.stringify(w.S.ctx.api.store.dump("netOrders")) + JSON.stringify(w.S.ctx.api.store.dump("designs"));
  const { out, lines } = await withoutInternal(async () => ({
    order: await Net.order(w.S.ctx, x.id), orders: await Net.orders(w.S.ctx), design: await Net.design(w.S.ctx, d.id), erased: await Net.orderTextErased(w.S.ctx, x.id, w.s),
    retention: await Ret.runRetention(w.S.ctx, Date.now() + 400 * 86_400_000), invite: await Pair.createInvite(w.S.ctx),
    commit: await Pair.onCommit(w.S.ctx, { body: {}, mac: "0".repeat(64), ts: Date.now(), nonce: "n".repeat(20) }, "fp"),
    inviteButton: (await PA.pairingBlocks(w.S.ctx, {})).some((b) => b.type === "adminForm" && b.action === "netInvite"),
  }));
  assert.deepEqual([out.order, out.orders, out.design, out.erased], [null, [], null, false]);
  assert.deepEqual(out.invite, { ok: false, reason: "not_offered" }, "no workshop terms: no invitation as a workshop");
  assert.equal(out.commit.ok, false);
  assert.equal(out.inviteButton, false, "« Invite a shop » needs the workshop's terms");
  assert.equal(JSON.stringify(w.S.ctx.api.store.dump("netOrders")) + JSON.stringify(w.S.ctx.api.store.dump("designs")), before, "the workshop's rows kept in this store are not touched by the shop");
  assert.deepEqual(lines, []);
  // with the provider inside, the same calls read them (the shop before T4)
  assert.equal((await Net.order(w.S.ctx, x.id)).todo.label, "netAccept");
  assert.equal((await Net.design(w.S.ctx, d.id)).right, "network.orders");
  assert.equal((await PA.pairingBlocks(w.S.ctx, {})).some((b) => b.type === "adminForm" && b.action === "netInvite"), true);
});

// ── 3. Through the core: answers read by their fields ────────────────────────────────────────────────────────
test("through the core: a provider's answers are read by their fields only; anything else is the fixed answer", async () => {
  const { w, x, d } = await withOrder();
  const good = await Wk.orderRef(w.S.ctx, x.id);
  const goodDesign = await Wk.designRef(w.S.ctx, d.id);
  let answers = {};
  plugWorkshop(w.S.ctx, Object.fromEntries(Wk.METHODS.map((m) => [m, () => (typeof answers[m] === "function" ? answers[m]() : answers[m])])));
  const read = () => withoutInternal(async () => ({ orderRef: await Wk.orderRef(w.S.ctx, x.id), orderRefs: await Wk.orderRefs(w.S.ctx), designRef: await Wk.designRef(w.S.ctx, d.id), customErase: await Wk.customErase(w.S.ctx, x.id, w.s) }));
  // well formed, with fields of their own: kept by the listed fields only
  answers = { orderRef: { ...good, extra: "never", todo: { ...good.todo, extra: 1 } }, orderRefs: [{ id: x.id, pairingId: w.s, label: "1 × Tote", createdAt: 5, extra: "never" }], designRef: { ...goodDesign, extra: "never" }, customErase: { erased: true, extra: 1 } };
  let r = (await read()).out;
  assert.deepEqual(r, { orderRef: good, orderRefs: [{ id: x.id, pairingId: w.s, label: "1 × Tote", createdAt: 5 }], designRef: goodDesign, customErase: true });
  // malformed: the fixed answers
  const bad = [
    { orderRef: { ...good, open: "yes" }, orderRefs: "x", designRef: { ...goodDesign, right: "manage" }, customErase: { erased: "yes" } },
    { orderRef: { ...good, todo: { ...good.todo, href: "https://autre.example.test/" } }, orderRefs: [{ id: "../x", pairingId: w.s, label: "a", createdAt: 1 }], designRef: { ...goodDesign, href: "javascript:alert(1)" }, customErase: true },
    { orderRef: { ...good, frieze: [{ key: "teapot", mark: "done", at: null }] }, orderRefs: [null], designRef: { ...goodDesign, title: 3 }, customErase: null },
    { orderRef: { ...good, todo: { ...good.todo, label: "netPay" } }, orderRefs: [{ id: x.id, pairingId: w.s, label: "a" }], designRef: null, customErase: "x" },
    { orderRef: () => { throw new Error("down"); }, orderRefs: () => { throw new Error("down"); }, designRef: () => { throw new Error("down"); }, customErase: () => { throw new Error("down"); } },
  ];
  for (const a of bad) {
    answers = a;
    const { out, lines } = await read();
    assert.deepEqual(out, { orderRef: null, orderRefs: [], designRef: null, customErase: false }, JSON.stringify(a));
    assert.deepEqual(lines, []);
  }
});

// ── 4. The files that stay call the switch, with listed arguments ─────────────────────────────────────────────
test("the shop's files reach the workshop's rows through the switch only: messaging, design view, outbox drop, retention, erasure of a customer text", async () => {
  const { w, x, d } = await withOrder();
  const seen = plugWorkshop(w.S.ctx, { orderRef: () => null, orderRefs: () => [], designRef: () => null, retention: () => ({ ok: true }), customErase: () => ({ erased: false }), answerDropped: () => ({ ok: true }) });
  const now = Date.now();
  await withoutInternal(async () => {
    await Net.order(w.S.ctx, x.id);
    await Net.orders(w.S.ctx);
    await Net.design(w.S.ctx, d.id);
    await Net.orderTextErased(w.S.ctx, x.id, w.s, now);
    await Ret.runRetention(w.S.ctx, now);
    await ND.dropped(w.S.ctx, { design: "workshop", op: "design.answer", pairing: w.s, body: { designId: d.id, seq: 7, result: "validated" } });
  });
  assert.deepEqual(seen, [
    ["orderRef", { id: x.id }], ["orderRefs", {}], ["designRef", { id: d.id }], ["customErase", { netOrderId: x.id, pairingId: w.s, now }],
    ["retention", { now }], ["answerDropped", { pairingId: w.s, designId: d.id, seq: 7, result: "validated" }],
  ]);
});

test("the workshop's terms: the shop's invitations, `pair.commit`, `net/terms` and its tab read them through the switch (a provider's terms, not the shop's own config)", async () => {
  const w = await world();
  const t = await Wk.terms(w.S.ctx);
  // a shop that never wrote workshop terms in its own store: its provider's terms are what it publishes and invites with
  const S = shop("etoile_nord", "etoile.example.test", { workshop: true });
  assert.deepEqual(await Pair.createInvite(S.ctx), { ok: false, reason: "not_offered" }, "nothing inside: no terms");
  plugWorkshop(S.ctx, { terms: () => ({ version: t.version, terms: t.terms }) });
  const { out, lines } = await withoutInternal(async () => ({ invite: await Pair.createInvite(S.ctx), answer: await Pair.termsAnswer(S.ctx), button: (await PA.pairingBlocks(S.ctx, {})).some((b) => b.type === "adminForm" && b.action === "netInvite") }));
  assert.equal(out.invite.ok, true, JSON.stringify(out.invite));
  assert.deepEqual([out.answer.termsVersion, out.answer.terms], [t.version, t.terms]);
  assert.equal(out.button, true);
  assert.deepEqual(lines, []);
  // dashboard tasks of the shop still answer
  assert.equal(typeof (await def.dashboard.tasks.pairings(S.ctx)), "number");
});
