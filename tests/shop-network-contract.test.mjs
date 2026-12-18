// T-088 lot T2: the contract `shop.network` v1, offered by the shop to shop-custom-items only (network.mjs, methods in host.mjs).
//  1. A closed list of methods, each one a function, nothing else in the service.
//  2. EVERY method refuses every caller that is not an instance of shop-custom-items (the third argument the core gives, core 0.48.0), and a call without one:
//     nothing is read, written or signed for it.
//  3. Each method, for the allowed caller: its input checked, its output by its listed fields only.
//  4. The private key never appears in any answer, in the journal or on the console. What is signed: `signQuote` signs one quote (fixed fields) and gives its
//     signature only; `send` queues one message of the five SEND_OPS with the caller's body, signed when the outbox sends it (no signature comes back), under
//     the outbox key prefix the op fixes (any other `kind` is refused and takes no key).
//  5. The two availability methods (T-090) answer a fixed neutral state and store nothing.
// Every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { world, secretsOf, NO, D } from "./helpers/netWorld.mjs";

const Net = await import("../modules/shop/net.mjs");
const NP = await import("../modules/shop/netprice.mjs");
const Pair = await import("../modules/shop/pairing.mjs");
const Cat = await import("../modules/shop/netcatalog.mjs");
const H = await import("../modules/shop/host.mjs");
const N = await import("../modules/shop/network.mjs");

const ALLOWED = Object.freeze(Object.assign(Object.create(null), { kind: "module", id: "shop-custom-items", instance: "atelier", instanceId: "id-atelier" }));
/** Callers that must be refused: none (an older core), the core itself, the shop, another module of the family, look-alike names, a forged plain object. */
const OTHERS = [
  undefined, null, "shop-custom-items", { kind: "core" }, { kind: "core", id: "shop-custom-items" },
  { kind: "module", id: "shop", instance: "shop", instanceId: "id-shop" },
  { kind: "module", id: "shop-settle-invoice", instance: "inv", instanceId: "id-inv" },
  { kind: "module", id: "shop-custom-items-copy", instance: "x", instanceId: "id-x" },
  { kind: "module", id: "Shop-Custom-Items", instance: "x", instanceId: "id-x" },
  { kind: "module", id: "", instance: "x", instanceId: "id-x" },
  { kind: "person", id: "shop-custom-items" },
];
const CLOSED_LIST = ["offerList", "offerRead", "offerWrite", "pairingRead", "send", "flush", "signQuote", "shipping", "shopState", "ticket", "ticketErase", "notifyOwner", "settings", "availability", "stockState", "exportWorkshopData", "pairingList", "ticketRef", "offerCandidates", "quoteCount", "fetchArtwork"];

/** Arguments that would make each method do something, for the refusal checks (a refused call must not do it). */
const argsFor = (w, quote) => ({
  offerList: {}, offerRead: { productId: w.steps.pid }, offerWrite: { productId: w.steps.pid, values: { offered: "", zone: "10, 10, 80, 80" } }, pairingRead: { pairingId: w.s },
  send: { kind: "contract", ref: { id: "contract-1", pairing: w.s }, message: { op: "order.state", body: { netOrderId: "contract-1", seq: 1, state: "shipped" } } }, flush: {},
  signQuote: { quote }, shipping: {}, shopState: {}, ticket: { kind: "order", pairingId: w.s, id: "contract-1", title: "1 × Tote" }, ticketErase: { netOrderId: "contract-1" },
  notifyOwner: { kind: "order", id: "contract-1" }, settings: {}, availability: { productId: w.steps.pid, variantId: "v1" }, stockState: { direction: "in", productId: w.steps.pid, variantId: "v1", state: "out" },
});
/** Every row of the shop's store (all collections) and its journal. */
const dumpAll = async (ctx) => JSON.stringify(ctx.api.store.dump()) + JSON.stringify(ctx.calls.log);
/** A quote body the workshop issued (unsigned) and its signature as the shop that sells received it. */
async function issued(w) {
  const q = await Cat.askQuote(w.C.ctx, w.c, w.steps.pid, "v1");
  assert.equal(q.ok, true, JSON.stringify(q));
  return q;
}
/** Run `fn` with the console caught: → { out, lines } */
async function quiet(fn) {
  const lines = [], keep = {};
  for (const k of ["log", "info", "warn", "error", "debug"]) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map(String).join(" ")); }
  try { return { out: await fn(), lines }; } finally { Object.assign(console, keep); }
}

// ── 1. The closed list ────────────────────────────────────────────────────────────────────────────────────────
test("contract shop.network v1: a closed list of methods, nothing else, each a function", () => {
  assert.equal(N.SERVICE, "shop.network");
  assert.equal(N.VERSION, 1);
  assert.equal(N.CALLER_MODULE, "shop-custom-items");
  assert.deepEqual([...N.METHODS], CLOSED_LIST);
  assert.deepEqual(Object.keys(N.service), CLOSED_LIST);
  assert.deepEqual(Object.keys(H.host), CLOSED_LIST);
  for (const m of CLOSED_LIST) { assert.equal(typeof N.service[m], "function", m); assert.equal(N.service[m].length, 3, `${m}: (ctx, args, caller)`); }
  assert.ok(Object.isFrozen(N.service) && Object.isFrozen(H.host) && Object.isFrozen(H.METHODS));
  // the method names fit the core's rule for a service method (core 0.48.0)
  for (const m of CLOSED_LIST) assert.match(m, /^[A-Za-z][A-Za-z0-9_]{0,63}$/);
  assert.deepEqual([...H.SEND_OPS], ["order.answer", "order.state", "order.settle", "erase.receipt", "design.answer"]);
  assert.deepEqual([...H.SIGNABLE], ["quote"]);
});

// ── 2. Every other caller is refused, for every method ───────────────────────────────────────────────────────
test("contract shop.network: EVERY method refuses every caller that is not shop-custom-items, and a call without a caller; nothing is read, written or signed", async () => {
  const w = await world();
  const q = await issued(w);
  const args = argsFor(w, q.body);
  const before = await dumpAll(w.S.ctx);
  const services = w.S.ctx.calls.services.length, files = w.S.ctx.calls.files.length;
  for (const m of CLOSED_LIST) {
    for (const caller of OTHERS) {
      const r = await N.service[m](w.S.ctx, args[m], caller);
      assert.deepEqual(r, { ok: false, reason: "denied" }, `${m} for ${JSON.stringify(caller)}`);
    }
    // the identity is the THIRD argument the core sets: a caller written in the arguments is only data
    assert.deepEqual(await N.service[m](w.S.ctx, { ...args[m], caller: ALLOWED, kind: "module", id: "shop-custom-items" }, { kind: "module", id: "shop" }), N.DENIED, `${m}: a caller in the arguments`);
  }
  await NO.settle();
  assert.equal(await dumpAll(w.S.ctx), before, "a refused call changed nothing");
  assert.deepEqual([w.S.ctx.calls.services.length, w.S.ctx.calls.files.length], [services, files]);
});

// ── 3. Each method, for shop-custom-items ────────────────────────────────────────────────────────────────────
const call = (w, m, args) => N.service[m](w.S.ctx, args, ALLOWED);
test("contract shop.network: the offer of a product, read by its listed fields only (no generic read of a product)", async () => {
  const w = await world();
  const list = await call(w, "offerList", {});
  assert.equal(list.ok, true);
  assert.deepEqual(list.items.map((x) => x.id), [w.steps.pid], "only the products whose workshop offer is on");
  const [o] = list.items;
  assert.deepEqual(Object.keys(o), ["id", "title", "variants", "supplier"]);
  assert.deepEqual(Object.keys(o.variants[0]), ["id", "label", "price"]);
  assert.deepEqual(Object.keys(o.supplier), ["offered", "templateUrl", "zone", "gpsr"]);
  assert.deepEqual(Object.keys(o.supplier.gpsr), ["material", "care", "manufacturer"]);
  assert.equal(o.supplier.offered, true);
  const one = await call(w, "offerRead", { productId: w.steps.pid });
  assert.deepEqual(one, { ok: true, product: o });
  // a product of the shop that is not offered: its listed fields only; an unknown or malformed id: null
  const plain = D.normaliseProduct({ title: "Mug", price: "9.00", stockMode: "unlimited", published: "on" });
  const ownId = await w.S.ctx.api.store.add("products", plain.value);
  assert.deepEqual((await call(w, "offerList", {})).items.map((x) => x.id), [w.steps.pid], "a product without an offer is not listed");
  const own = (await call(w, "offerRead", { productId: ownId })).product;
  assert.deepEqual(Object.keys(own), ["id", "title", "variants", "supplier"]);
  assert.equal(own.supplier, null);
  assert.ok(!JSON.stringify(own).match(/net|quote|status|photos|stock/), "nothing but the listed fields");
  for (const productId of ["nope", "../x", 42, null, undefined]) assert.deepEqual(await call(w, "offerRead", { productId }), { ok: true, product: null }, String(productId));
  assert.deepEqual(await call(w, "offerRead", null), { ok: true, product: null });
});

test("contract shop.network: offerWrite writes the workshop offer only, checked like the window « For other shops »", async () => {
  const w = await world();
  const pid = w.steps.pid;
  const before = await w.S.ctx.api.store.get(pid);
  const r = await call(w, "offerWrite", { productId: pid, values: { offered: "", zone: "20, 20, 60, 60", care: "Wash at 30" } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.offer.supplier.offered, r.offer.supplier.zone, r.offer.supplier.gpsr.care], [false, { x: 20, y: 20, w: 60, h: 60 }, "Wash at 30"]);
  const after = await w.S.ctx.api.store.get(pid);
  const { supplier: s0, ...rest0 } = before.data, { supplier: s1, ...rest1 } = after.data;
  assert.deepEqual(rest1, rest0, "nothing but the offer changed");
  assert.notDeepEqual(s1, s0);
  assert.deepEqual((await call(w, "offerList", {})).items, [], "off: no longer offered");
  // checked: a bad zone, a template that is not a file of this shop, an unknown product, bad arguments
  assert.equal((await call(w, "offerWrite", { productId: pid, values: { zone: "200, 0, 10, 10" } })).reason, "invalid");
  assert.equal((await call(w, "offerWrite", { productId: pid, values: { template: JSON.stringify([{ src: "/uploads/00000000-0000-4000-8000-0000000000ff.png" }]) } })).reason, "template");
  assert.equal((await call(w, "offerWrite", { productId: "nope", values: {} })).reason, "unknown");
  for (const a of [null, {}, { productId: pid }, { productId: pid, values: "x" }]) assert.deepEqual(await call(w, "offerWrite", a), { ok: false, reason: "invalid" });
});

test("contract shop.network: a pairing and its conditions, by listed fields: no key, no address", async () => {
  const w = await world();
  const r = await call(w, "pairingRead", { pairingId: w.s });
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.pairing), ["id", "role", "state", "peerId", "peerName", "settlementMode", "termsVersionAccepted"]);
  assert.deepEqual([r.pairing.id, r.pairing.role, r.pairing.state, r.pairing.settlementMode], [w.s, "supplier", "paired", "invoice"]);
  const row = await Pair.getPairing(w.S.ctx, w.s);
  for (const secret of [row.peerKey, row.peerUrl]) assert.ok(secret && !JSON.stringify(r).includes(secret));
  assert.deepEqual(await call(w, "pairingRead", { pairingId: "zzzzzzzzzzzzzzzz" }), { ok: true, pairing: null });
  assert.deepEqual(await call(w, "pairingRead", {}), { ok: true, pairing: null });
});

test("contract shop.network: send queues one message of the five ops with the caller's body (signed by the shop when the outbox sends it); flush sends it; any other op is refused", async () => {
  const w = await world();
  const n0 = w.S.ctx.api.store.dump("netOutbox").length;
  const ok = await call(w, "send", { kind: "state-shipped", ref: { id: "contract-1", pairing: w.s }, message: { op: "order.state", body: { netOrderId: "contract-1", seq: 1, state: "shipped" } }, now: 1_700_000_000_000 });
  assert.deepEqual(ok, { ok: true });
  const row = await w.S.ctx.api.store.getByKey("netOutbox", "state-shipped:contract-1");
  assert.deepEqual([row.data.op, row.data.pairing, row.data.role, row.data.orderId, row.data.nextAt, "route" in row.data, "design" in row.data], ["order.state", w.s, "", "", 1_700_000_000_000, false, false]);
  const d = await call(w, "send", { kind: "danswer-9", ref: { id: "design-1", pairing: w.s }, message: { route: "design", op: "design.answer", design: "workshop", body: { designId: "design-1", seq: 9 } } });
  assert.deepEqual(d, { ok: true });
  assert.deepEqual([(await w.S.ctx.api.store.getByKey("netOutbox", "danswer-9:design-1")).data.route, (await w.S.ctx.api.store.getByKey("netOutbox", "danswer-9:design-1")).data.design], ["design", "workshop"]);
  for (const message of [{ op: "order", body: {} }, { op: "catalog.list", body: {} }, { op: "desk.msg", body: {} }, { op: "pair.end", body: {} }, { op: "order.state", body: "x" }, { op: "order.state", body: {}, route: "desk" }, { op: "design.answer", body: {}, design: "shop" }]) {
    assert.deepEqual(await call(w, "send", { kind: "contract", ref: { id: "contract-2", pairing: w.s }, message }), { ok: false, reason: "invalid" }, JSON.stringify(message));
  }
  for (const a of [null, {}, { kind: "", ref: { id: "a", pairing: w.s }, message: { op: "order.state", body: {} } }, { kind: "k", ref: { id: "a" }, message: { op: "order.state", body: {} } }]) assert.deepEqual(await call(w, "send", a), { ok: false, reason: "invalid" });
  assert.equal(w.S.ctx.api.store.dump("netOutbox").length, n0 + 2, "two messages queued, no other");
  assert.deepEqual(await call(w, "flush", {}), { ok: true });
  await NO.settle();
});

test("contract shop.network: send takes the outbox key prefix (`kind`) the op fixes, no other: an unknown kind is refused and takes no key; a known one works as before", async () => {
  const w = await world();
  const ref = (id) => ({ id, pairing: w.s });
  const msg = {
    answer: { op: "order.answer", body: { netOrderId: "k-1", seq: 5, decision: "accepted" } },
    shipped: { op: "order.state", body: { netOrderId: "k-1", seq: 6, state: "shipped" } },
    settle: { op: "order.settle", body: { netOrderId: "k-1", seq: 7, settlement: { mode: "invoice", state: "open" } } },
    receipt: { op: "erase.receipt", body: { netOrderId: "k-1", erasedAt: 1 } },
    design: { route: "design", op: "design.answer", design: "workshop", body: { designId: "k-1", version: 1, seq: 8, result: "validated" } },
  };
  assert.deepEqual([...H.ORDER_STATES], ["shipped", "delivered", "cancelled"]);
  const before = JSON.stringify(w.S.ctx.api.store.dump("netOutbox"));
  // kinds the shop uses for other things (its own order, its erasure request), free text, a kind of another op, a seq that is not the message's
  const wrong = [
    ["order", msg.answer], ["erasereq", msg.receipt], ["contract", msg.shipped], ["answer ", msg.answer], ["Answer", msg.answer], ["state-shipped", msg.answer],
    ["answer", msg.shipped], ["state-delivered", msg.shipped], ["state-", msg.shipped], ["receipt", msg.settle], ["settle-6", msg.settle], ["settle-07", msg.settle],
    ["settle", msg.settle], ["danswer-7", msg.design], ["danswer-8", msg.settle], ["answer", msg.receipt], ["x".repeat(100), msg.answer],
    ["state-paid", { op: "order.state", body: { netOrderId: "k-1", seq: 6, state: "paid" } }], ["settle-0", { op: "order.settle", body: { netOrderId: "k-1", seq: 0 } }],
    ["danswer-1.5", { ...msg.design, body: { ...msg.design.body, seq: 1.5 } }], ["danswer-undefined", { ...msg.design, body: { designId: "k-1" } }],
  ];
  for (const [kind, message] of wrong) assert.deepEqual(await call(w, "send", { kind, ref: ref("k-1"), message }), { ok: false, reason: "invalid" }, `${kind} ${message.op}`);
  assert.equal(JSON.stringify(w.S.ctx.api.store.dump("netOutbox")), before, "no key taken, nothing queued");
  for (const kind of ["order", "erasereq", "contract", "settle-6", "danswer-7"]) assert.equal(await w.S.ctx.api.store.getByKey("netOutbox", `${kind}:k-1`), null, kind);
  // the kinds the shop forms itself (netorder.workshop.mjs, netorder.mjs, netdesign.workshop.mjs): queued under their key, as before
  for (const [kind, message] of [["answer", msg.answer], ["state-shipped", msg.shipped], ["settle-7", msg.settle], ["receipt", msg.receipt], ["danswer-8", msg.design]]) {
    assert.deepEqual(await call(w, "send", { kind, ref: ref("k-1"), message, now: 1_700_000_000_000 }), { ok: true }, kind);
    const row = await w.S.ctx.api.store.getByKey("netOutbox", `${kind}:k-1`);
    assert.deepEqual([row.data.kind, row.data.op, row.data.body], [kind, message.op, message.body], kind);
  }
  assert.deepEqual(["delivered", "cancelled"].map((state) => H.kindOf("order.state", { state })), ["state-delivered", "state-cancelled"]);
  assert.equal(H.kindOf("order", {}), null); assert.equal(H.kindOf("erase.request", {}), null);
  await NO.settle();
});

test("contract shop.network: signQuote signs a quote of this shop's workshop and gives the signature ONLY (the same signature the quote carries)", async () => {
  const w = await world();
  const q = await issued(w);
  const r = await call(w, "signQuote", { quote: q.body });
  assert.deepEqual(Object.keys(r), ["ok", "sig"]);
  assert.equal(r.sig, q.quote.sig, "the very signature of the workshop's quote");
  const sp = await Pair.getPairing(w.C.ctx, w.c);
  assert.ok(Net.verifySignature(sp.peerKey, NP.quoteSignedText(q.body), r.sig), "made with the workshop's pinned key");
  // the closed list of signQuote: a quote, for a workshop pairing of this shop, well formed; signQuote signs nothing else (send signs its five ops, never answering a signature)
  assert.deepEqual(await call(w, "signQuote", { quote: { ...q.body, workshop: "zzzzzzzzzzzzzzzz" } }), { ok: false, reason: "pairing" });
  for (const quote of [undefined, null, "text", { ...q.body, unitCents: -1 }, { ...q.body, extra: 1 }, { text: "curiosa:shop:net:msg:v1|anything" }]) assert.deepEqual(await call(w, "signQuote", { quote }), { ok: false, reason: "invalid" }, JSON.stringify(quote));
  // the shop that sells has no workshop pairing: it signs nothing
  assert.deepEqual(await N.service.signQuote(w.C.ctx, { quote: q.body }, ALLOWED), { ok: false, reason: "pairing" });
});

test("contract shop.network: shipping, state of the shop and settings, by their fields", async () => {
  const w = await world();
  const s = await call(w, "shipping", {});
  assert.deepEqual(s, { ok: true, shipping: { mode: "zones", homeCountry: "BE", flat: 0, prices: { home: 500, europe: 1000, world: null } } });
  const st = await call(w, "shopState", {});
  assert.deepEqual(Object.keys(st), ["ok", "open", "paused", "currency", "vatStatus"]);
  assert.deepEqual([st.paused, st.currency, st.vatStatus], [false, "EUR", "notCharged"]);
  assert.equal(typeof st.open, "boolean");
  const cfg = await call(w, "settings", {});
  assert.deepEqual(Object.keys(cfg), ["ok", "singleServer", "retentionDays", "currency", "notifyOwner"]);
  assert.deepEqual([cfg.singleServer, cfg.currency, cfg.notifyOwner], [true, "EUR", true]);
  assert.ok(Number.isSafeInteger(cfg.retentionDays));
});

test("contract shop.network: the ticket of an order or a design, its erasure, and one e-mail to the owner (fixed subject, a link, nothing of the order)", async () => {
  const w = await world();
  assert.deepEqual(await call(w, "ticket", { kind: "order", pairingId: w.s, id: "contract-1", title: "1 × Tote" }), { ok: true });
  assert.deepEqual(await call(w, "ticket", { kind: "design", pairingId: w.s, id: "contract-d", title: "Tote" }), { ok: true });
  assert.deepEqual(await call(w, "ticketErase", { netOrderId: "contract-1" }), { ok: true });
  for (const a of [{ kind: "desk", pairingId: w.s, id: "x", title: "t" }, { kind: "order", pairingId: w.s, id: "", title: "t" }, { kind: "order", pairingId: w.s, id: "x" }, null]) assert.deepEqual(await call(w, "ticket", a), { ok: false, reason: "invalid" });
  assert.deepEqual(await call(w, "ticketErase", {}), { ok: false, reason: "invalid" });
  assert.deepEqual(await call(w, "notifyOwner", { kind: "order", id: "contract-1" }), { ok: true });
  assert.deepEqual(await call(w, "notifyOwner", { kind: "design", id: "contract-d", version: 2 }), { ok: true });
  for (const a of [{ kind: "design", id: "contract-d" }, { kind: "other", id: "x" }, { kind: "order" }, null]) assert.deepEqual(await call(w, "notifyOwner", a), { ok: false, reason: "invalid" });
  await NO.settle();
});

// ── 4. The key never leaves ──────────────────────────────────────────────────────────────────────────────────
test("contract shop.network: the private key appears in NO answer, journal line or console line, whatever the caller and the arguments", async () => {
  const w = await world();
  const q = await issued(w);
  const keys = await secretsOf(w.S.ctx);
  const priv = (await Pair.myKey(w.S.ctx)).privateKey;
  assert.ok(priv && keys.includes(priv), "the test reads the real key");
  const args = argsFor(w, q.body);
  const { out, lines } = await quiet(async () => {
    const all = [];
    for (const m of CLOSED_LIST) {
      for (const caller of [ALLOWED, ...OTHERS]) all.push(await N.service[m](w.S.ctx, args[m], caller));
      for (const a of [undefined, null, {}, { privateKey: true, key: "netKey", secret: "netKey" }]) all.push(await N.service[m](w.S.ctx, a, ALLOWED));
    }
    await NO.settle();
    return all;
  });
  const seen = JSON.stringify(out) + JSON.stringify(w.S.ctx.calls.log) + JSON.stringify(w.S.ctx.calls.netLog) + lines.join("\n");
  for (const k of keys) assert.ok(!seen.includes(k), "no sealed secret of the shop leaves");
  // the key's own base64 body, in case a method wrote it in another shape
  const body = String(priv).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  assert.ok(body.length > 20 && !seen.replace(/\s+/g, "").includes(body));
  assert.ok(out.some((r) => r?.sig), "a signature did leave: the signature only");
});

// ── 5. Availability (T-090): declared, neutral, stores nothing ───────────────────────────────────────────────
test("contract shop.network: availability and the event stock.state answer the fixed state « unknown » and store nothing", async () => {
  const w = await world();
  const before = await dumpAll(w.S.ctx);
  for (const a of [{ productId: w.steps.pid, variantId: "v1" }, {}, null, { productId: "x".repeat(500) }]) assert.deepEqual(await call(w, "availability", a), { ok: true, state: "unknown" });
  for (const a of [{ direction: "in", productId: w.steps.pid, variantId: "v1", state: "out" }, { direction: "out" }, {}, null]) assert.deepEqual(await call(w, "stockState", a), { ok: true, state: "unknown", stored: false });
  assert.equal(H.UNKNOWN, "unknown");
  assert.equal(await dumpAll(w.S.ctx), before, "nothing read into the store, nothing written");
});
