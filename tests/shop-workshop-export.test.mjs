// T-088 lot T3: the CLOSED EXPORT of the workshop's data the shop keeps (modules/shop/workshopdata.mjs), which lot T4b will read to move them to shop-custom-items.
//  1. The lists: the kinds, the fields of each kind, the personal fields apart; a field that is not listed never leaves (an unknown field of a row, a number
//     with decimals, a value of the wrong type).
//  2. On two shops (tests/helpers/netWorld.mjs, the whole path through the screens): each kind exports the workshop's rows only, never the rows of the shop that
//     sells (role client, role shop), with every field the module writes covered by the lists; the personal data under `personal` only.
//  3. Pagination: the pages put together give every row once, in a stable order (130+ rows mixed with rows of the other side); the digest of each page.
//  4. Nothing changes: the store is the same before and after, and no write is called.
//  5. The fixed refusals (kind, cursor, limit), and a store that fails.
//  6. Privacy: a name and an address are in the answer and nowhere else (journal, console); never the key or a secret; no row of another pairing mixed in.
// Every name is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { world, buy, sync, latest, run, secretsOf, EN, CUSTOMER_SENTINELS } from "./helpers/netWorld.mjs";
import { memStore } from "./helpers/contactsStore.mjs";

const X = await import("../modules/shop/workshopdata.mjs");
const Net = await import("../modules/shop/net.mjs");

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** The paths of a row that a spec (and the personal spec) do not cover: a field the module writes that the lists forgot. */
function uncovered(spec, data, at = "") {
  const out = [];
  for (const [k, x] of Object.entries(data)) {
    const s = spec?.[k];
    if (s === undefined) out.push(`${at}${k}`);
    else if (isObj(s) && isObj(x)) out.push(...uncovered(s, x, `${at}${k}.`));
  }
  return out;
}
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = isObj(o[k]) && isObj(v) ? merge(o[k], v) : v; return o; };
/** Every page of one kind, with `limit`: → { items, pages } */
async function all(ctx, kind, limit) {
  const items = [], pages = [];
  let cursor = null;
  for (let i = 0; i < 10_000; i++) {
    const r = await X.exportWorkshopData(ctx, { kind, ...(cursor ? { cursor } : {}), ...(limit === undefined ? {} : { limit }) });
    assert.equal(r.ok, true, JSON.stringify(r));
    pages.push(r);
    items.push(...r.items);
    cursor = r.next;
    if (!cursor) return { items, pages };
  }
  throw new Error("no end");
}
/** Run `fn` with the console caught: → { out, lines } */
async function quiet(fn) {
  const lines = [], keep = {};
  for (const k of ["log", "info", "warn", "error", "debug"]) { keep[k] = console[k]; console[k] = (...a) => lines.push(a.map(String).join(" ")); }
  try { return { out: await fn(), lines }; } finally { Object.assign(console, keep); }
}

// ── 1. The lists ──────────────────────────────────────────────────────────────────────────────────────────────
test("the closed lists: six kinds, the fields of each, the customer's personal data apart (orders only), all frozen", () => {
  assert.deepEqual([...X.EXPORT_KINDS], ["orders", "designs", "quotes", "settleRefs", "offers", "config"]);
  assert.deepEqual(Object.keys(X.FIELDS), [...X.EXPORT_KINDS]);
  assert.deepEqual(Object.keys(X.PERSONAL), [...X.EXPORT_KINDS]);
  assert.deepEqual(X.PERSONAL_FIELDS, { orders: ["delivery.name", "delivery.address", "delivery.country", "custom.label", "custom.text", "tracking"], designs: [], quotes: [], settleRefs: [], offers: [], config: [] });
  // a personal field is never also an ordinary one
  for (const k of X.EXPORT_KINDS) for (const name of Object.keys(X.PERSONAL[k])) assert.ok(!Object.hasOwn(X.FIELDS[k], name), `${k}.${name}`);
  // nothing that is the network identity, a key or a secret is listed
  const names = JSON.stringify(Object.values(X.FIELDS)) + JSON.stringify(Object.values(X.PERSONAL));   // the fields, not the kind names
  for (const bad of ["privateKey", "peerKey", "publicKey", "peerUrl", "peerId", "codeSeal", "secret", "sig", "nonce", "quotes", "tokenHash"]) assert.ok(!names.includes(`"${bad}"`), bad);
  assert.ok(Object.isFrozen(X.FIELDS) && Object.isFrozen(X.FIELDS.orders) && Object.isFrozen(X.FIELDS.orders.settlement.events) && Object.isFrozen(X.PERSONAL_FIELDS.orders) && Object.isFrozen(X.EXPORT_KINDS));
  assert.deepEqual([X.LIMIT_DEFAULT, X.LIMIT_MAX], [50, 100]);
});

test("pick: the listed fields only; an unknown field, a nested unknown field, a number with decimals or a value of the wrong type never leaves", () => {
  const row = {
    id: "n1", role: "workshop", qty: 2, unitCents: 1337, title: "Tote", rights: true, erasedAt: null, newField: "LEAK1",
    quote: { quoteId: "q1", unitCents: 1337, sig: "LEAK2", shipCents: { home: 500, europe: null, world: null, moon: 1 } },
    placement: { x: 0, y: 0, w: 10_000, h: 10_000, z: "LEAK3" }, stamps: { requested: 1, later: 2 }, artwork: "not an object",
    settlement: { mode: "invoice", state: "due", at: 12.5, events: { shipped: true, other: false }, action: { href: "https://pay.example.test/x", token: "LEAK4" } },
    outSeq: 1.5, inSeq: Infinity, state: () => "x", createdAt: undefined, hold: [true],
  };
  const out = X.pick(X.FIELDS.orders, row);
  assert.deepEqual(out, {
    id: "n1", role: "workshop", qty: 2, unitCents: 1337, title: "Tote", rights: true, erasedAt: null,
    quote: { quoteId: "q1", unitCents: 1337, shipCents: { home: 500, europe: null, world: null } },
    placement: { x: 0, y: 0, w: 10_000, h: 10_000 }, stamps: { requested: 1 },
    settlement: { mode: "invoice", state: "due", events: { shipped: true }, action: { href: "https://pay.example.test/x" } },
  });
  assert.ok(!JSON.stringify(out).includes("LEAK"));
  assert.doesNotThrow(() => Net.canonicalJson(out), "whole numbers only: the canonical JSON takes it");
  // the personal part of the same row: only its listed fields
  assert.deepEqual(X.pick(X.PERSONAL.orders, { delivery: { name: "Camille", address: "1 Rue Inventée", country: "BE", phone: "LEAK5" }, custom: { label: "Name", text: "Lune", extra: "LEAK6" }, tracking: "T1" }),
    { delivery: { name: "Camille", address: "1 Rue Inventée", country: "BE" }, custom: { label: "Name", text: "Lune" }, tracking: "T1" });
  // a list of plain values (the settlement modes of the terms), nothing else in it
  assert.deepEqual(X.pick(X.FIELDS.config.supplierTerms, { settlementModes: ["invoice", "paylink"] }), { settlementModes: ["invoice", "paylink"] });
  assert.deepEqual(X.pick(X.FIELDS.config.supplierTerms, { settlementModes: ["invoice", { x: 1 }] }), {});
  assert.deepEqual(X.pick(X.FIELDS.orders, null), {});
  assert.deepEqual(X.pick(X.FIELDS.orders, "text"), {});
});

// ── 2. On two shops ───────────────────────────────────────────────────────────────────────────────────────────
/** The whole path: workshop set up, paired, design validated, a customer buys, the order is accepted (its settlement opens), shipped with a tracking number. */
async function flowed() {
  const w = await world({ mode: "invoice" });
  await buy(w);
  await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { ok: EN.netOrderAccepted });
  assert.deepEqual(await run(w.S, "netOrderShip", { id: sx._row, tracking: "TRK-0042" }), { ok: EN.netOrderShipped });
  await sync(w);
  return w;
}
let shared = null;
const flowedOnce = () => (shared ??= flowed());

test("two shops: each kind exports the workshop's rows with every field the module writes, never a row of the shop that sells; the personal data under `personal` only", async () => {
  const w = await flowedOnce();
  const S = w.S.ctx, C = w.C.ctx;
  const dump = (ctx, c) => ctx.api.store.dump(c);
  // orders: the rows of role workshop, and each of them whole (no field of the row is left out of the lists)
  const orders = (await all(S, "orders")).items;
  const rows = dump(S, "netOrders").filter((r) => r.data.role === "workshop");
  assert.equal(rows.length, 1);
  assert.deepEqual(orders.map((i) => i.rowId), rows.map((r) => r.id));
  for (const [i, r] of rows.entries()) {
    assert.deepEqual(uncovered(merge(X.FIELDS.orders, X.PERSONAL.orders), r.data), [], "every field a workshop order holds is listed");
    const { delivery, custom, tracking, ...rest } = r.data;
    const { rowId, personal, ...item } = orders[i];
    assert.deepEqual(item, rest);
    assert.deepEqual(personal, { delivery, ...(custom ? { custom } : {}), tracking });
    assert.equal(personal.delivery.name, "Camille Sentinelle");
    assert.equal(personal.tracking, "TRK-0042");
    assert.ok(!JSON.stringify(item).includes("Sentinelle") && !JSON.stringify(item).includes("TRK-0042"), "the personal data are under `personal` only");
    assert.ok(item.settlement?.ref, "its settlement is in it");
  }
  // designs: role workshop only, each whole
  const designs = (await all(S, "designs")).items;
  const drows = dump(S, "designs").filter((r) => r.data.role === "workshop");
  assert.equal(drows.length, 1);
  for (const [i, r] of drows.entries()) {
    assert.deepEqual(uncovered(X.FIELDS.designs, r.data), [], "every field a workshop design holds is listed");
    assert.deepEqual(designs[i], { rowId: r.id, ...r.data });
  }
  // quotes, settlement references: the key is the id; offers: the product's `supplier` only; config: the two documents of the workshop
  const quotes = (await all(S, "quotes")).items;
  assert.ok(dump(S, "netQuotes").length >= 1);
  assert.deepEqual(quotes, dump(S, "netQuotes").map((r) => ({ rowId: r.id, quoteId: r.key, ...r.data })));
  for (const r of dump(S, "netQuotes")) assert.deepEqual(uncovered(X.FIELDS.quotes, r.data), []);
  const refs = (await all(S, "settleRefs")).items;
  assert.equal(refs.length, 1);
  assert.deepEqual(refs, dump(S, "netSettleRefs").map((r) => ({ rowId: r.id, ref: r.key, ...r.data })));
  assert.equal(refs[0].netOrderId, orders[0].id);
  const offers = (await all(S, "offers")).items;
  assert.deepEqual(offers, [{ rowId: w.steps.pid, productId: w.steps.pid, offered: true, templateUrl: "/uploads/00000000-0000-4000-8000-000000000001.png", zoneBp: { x: 1000, y: 1000, w: 8000, h: 8000 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } }]);
  const product = (await S.api.store.get(w.steps.pid)).data;
  assert.deepEqual(uncovered({ offered: true, templateUrl: true, zone: X.FIELDS.offers.zoneBp, gpsr: X.FIELDS.offers.gpsr }, product.supplier), []);
  assert.ok(!JSON.stringify(offers).includes(product.title) && !JSON.stringify(offers).includes("variants"), "the product itself stays in the shop");
  const config = (await all(S, "config")).items;
  const cfg = (k) => S.api.store.dump("config").find((r) => r.key === k);
  assert.deepEqual(config.map((i) => i.name).sort(), ["supplier", "supplierTerms"]);
  for (const i of config) assert.deepEqual(i, { rowId: cfg(i.name).id, name: i.name, ...cfg(i.name).data });
  assert.ok(!JSON.stringify(config).includes("netKey") && !JSON.stringify(config).includes(w.C.name), "no other document of the shop's config");
  // the shop that sells: it holds orders (client), designs (shop), products made by a workshop, its config: none of them is the workshop's
  assert.ok(dump(C, "netOrders").length >= 1 && dump(C, "designs").length >= 1);
  for (const kind of X.EXPORT_KINDS) {
    const r = await X.exportWorkshopData(C, { kind });
    assert.deepEqual([r.ok, r.items, r.next, r.count, r.digest], [true, [], null, 0, Net.digestOf([])], kind);
  }
});

test("a row of the other side in the workshop's own store is skipped, and a row with a field nobody listed does not make it leave", async () => {
  const w = await flowed();
  const S = w.S.ctx;
  const [row] = S.api.store.dump("netOrders").filter((r) => r.data.role === "workshop");
  // the same shop also sells: a client row, and its own design (role shop), in the same collections
  S.api.store.seed([
    { collection: "netOrders", key: "c|cccccccccccccccccc01", data: { ...row.data, id: "cccccccccccccccccc01", role: "client", orderId: "o1" } },
    { collection: "designs", key: "s|dddddddddddddddddd01", data: { id: "dddddddddddddddddd01", role: "shop", pairingId: row.data.pairing, state: "draft" } },
    // a look-alike row: role workshop, but not under its own key (byRow refuses it too)
    { collection: "netOrders", key: "x|y", data: { ...row.data, id: "eeeeeeeeeeeeeeeeee01" } },
  ]);
  // a field added later to a row, a nested one, a decimal
  await S.api.store.update(row.id, { ...row.data, laterField: "NEVERSEEN1", delivery: { ...row.data.delivery, phone: "NEVERSEEN2" }, settlement: { ...row.data.settlement, secretRef: "NEVERSEEN3" }, qty: 1.5 });
  const { items } = await all(S, "orders");
  assert.deepEqual(items.map((i) => i.rowId), [row.id]);
  const text = JSON.stringify(items);
  for (const s of ["NEVERSEEN1", "NEVERSEEN2", "NEVERSEEN3"]) assert.ok(!text.includes(s), s);
  assert.equal(items[0].qty, undefined, "a number with decimals is left out (whole numbers only)");
  assert.deepEqual((await all(S, "designs")).items.map((i) => i.role), ["workshop"]);
});

// ── 3. Pagination ─────────────────────────────────────────────────────────────────────────────────────────────
/** A bare shop: a store and nothing else (the export needs nothing more). */
const bare = (key) => ({ instance: { key, id: `inst-${key}` }, api: { store: memStore() } });
const nid = (n) => `n${String(n).padStart(19, "0")}`;
/** `n` workshop orders of two pairings, mixed with client rows (every third row). → the workshop rows' ids in store order */
function seedOrders(ctx, n) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const pairing = i % 2 ? "aaaaaaaaaaaaaaaa" : "bbbbbbbbbbbbbbbb";
    if (i % 3 === 0) list.push({ collection: "netOrders", key: `c|${nid(10_000 + i)}`, data: { id: nid(10_000 + i), role: "client", pairing: "cccccccccccccccc", delivery: { name: "Client side", address: "x", country: "BE" } } });
    list.push({ collection: "netOrders", key: `w|${pairing}|${nid(i)}`, data: { id: nid(i), role: "workshop", pairing, qty: 1 + (i % 5), state: "requested", createdAt: 1_700_000_000_000 + i, delivery: { name: `Person ${i} of ${pairing}`, address: `${i} Rue Inventée`, country: "BE" } } });
  }
  const ids = ctx.api.store.seed(list);
  return ids.filter((_, k) => list[k].data.role === "workshop");
}

test("pagination: 130 workshop orders mixed with client rows; for every limit the pages put together give each row once, in store order; each page's digest is its items'", async () => {
  const ctx = bare("pg1");
  const ids = seedOrders(ctx, 130);
  for (const limit of [1, 7, 50, 99, 100, undefined]) {
    const { items, pages } = await all(ctx, "orders", limit);
    assert.deepEqual(items.map((i) => i.rowId), ids, `limit ${limit}`);
    assert.equal(new Set(items.map((i) => i.rowId)).size, 130);
    for (const p of pages) {
      assert.ok(p.count <= (limit ?? 50) && p.count === p.items.length, `limit ${limit}`);
      assert.equal(p.digest, Net.digestOf(p.items));
      assert.match(p.digest, /^[0-9a-f]{64}$/);
      assert.equal(p.kind, "orders");
    }
    assert.equal(pages.at(-1).next, null);
  }
  // the default is 50 a page
  const first = await X.exportWorkshopData(ctx, { kind: "orders" });
  assert.equal(first.count, 50);
  // the same page asked twice: the same items, the same digest (stable order, stable cursor)
  const again = await X.exportWorkshopData(ctx, { kind: "orders" });
  assert.deepEqual([again.items, again.digest, again.next], [first.items, first.digest, first.next]);
  const second = await X.exportWorkshopData(ctx, { kind: "orders", cursor: first.next });
  assert.deepEqual(second, await X.exportWorkshopData(ctx, { kind: "orders", cursor: first.next }));
  // the personal part of each row stays with its row (two pairings, never mixed)
  for (const i of (await all(ctx, "orders", 100)).items) assert.equal(i.personal.delivery.name, `Person ${Number(i.id.slice(1))} of ${i.pairing}`);
});

test("pagination: more rows of the other side than one call reads: the page ends early with a cursor, and the next pages still give every row", async () => {
  const ctx = bare("pg2");
  const list = [];
  for (let i = 0; i < X.SCAN_MAX + 200; i++) list.push({ collection: "designs", key: `s|${nid(i)}`, data: { id: nid(i), role: "shop", pairingId: "cccccccccccccccc" } });
  for (let i = 0; i < 3; i++) list.push({ collection: "designs", key: `w|aaaaaaaaaaaaaaaa|${nid(50_000 + i)}`, data: { id: nid(50_000 + i), role: "workshop", pairingId: "aaaaaaaaaaaaaaaa", state: "pending", version: 1 } });
  ctx.api.store.seed(list);
  const first = await X.exportWorkshopData(ctx, { kind: "designs", limit: 100 });
  assert.deepEqual([first.count, typeof first.next], [0, "string"], "nothing found in the first rows read: an empty page, and where to go on");
  const { items } = await all(ctx, "designs", 100);
  assert.deepEqual(items.map((i) => i.id), [nid(50_000), nid(50_001), nid(50_002)]);
});

test("the digest: stable for the same rows, different as soon as one exported field changes; the same for a field that is not exported", async () => {
  const ctx = bare("dg1");
  const ids = seedOrders(ctx, 12);
  const a = await X.exportWorkshopData(ctx, { kind: "orders", limit: 100 });
  assert.equal((await X.exportWorkshopData(ctx, { kind: "orders", limit: 100 })).digest, a.digest);
  const r = await ctx.api.store.get(ids[5]);
  await ctx.api.store.update(ids[5], { ...r.data, notListed: "x" });
  assert.equal((await X.exportWorkshopData(ctx, { kind: "orders", limit: 100 })).digest, a.digest, "a field nobody exports does not change it");
  await ctx.api.store.update(ids[5], { ...r.data, state: "accepted" });
  const b = await X.exportWorkshopData(ctx, { kind: "orders", limit: 100 });
  assert.notEqual(b.digest, a.digest);
  await ctx.api.store.update(ids[5], { ...r.data, delivery: { ...r.data.delivery, name: "Another name" } });
  assert.notEqual((await X.exportWorkshopData(ctx, { kind: "orders", limit: 100 })).digest, a.digest, "the personal part counts too");
  await ctx.api.store.update(ids[5], r.data);
  assert.equal((await X.exportWorkshopData(ctx, { kind: "orders", limit: 100 })).digest, a.digest);
});

// ── 4. Nothing changes ────────────────────────────────────────────────────────────────────────────────────────
test("the export reads only: both shops' stores are exactly the same before and after every kind, every page; no write is called", async () => {
  const w = await flowedOnce();
  const writes = [];
  const before = [w.S, w.C].map((s) => structuredClone(s.ctx.api.store.snapshot()));
  const keep = [w.S, w.C].map((s) => ({ ...s.ctx.api.store }));
  for (const s of [w.S, w.C]) for (const m of ["add", "update", "remove", "addMany"]) { const f = s.ctx.api.store[m]; s.ctx.api.store[m] = (...a) => { writes.push(m); return f(...a); }; }
  try {
    for (const s of [w.S, w.C]) for (const kind of X.EXPORT_KINDS) for (const limit of [1, 100]) await all(s.ctx, kind, limit);
  } finally { for (const [i, s] of [w.S, w.C].entries()) Object.assign(s.ctx.api.store, { add: keep[i].add, update: keep[i].update, remove: keep[i].remove, addMany: keep[i].addMany }); }
  assert.deepEqual(writes, []);
  assert.deepEqual([w.S, w.C].map((s) => s.ctx.api.store.snapshot()), before);
});

// ── 5. Refusals ───────────────────────────────────────────────────────────────────────────────────────────────
test("the fixed refusals: an unknown kind, a limit out of bounds, a cursor this shop did not give for this kind; a store that fails", async () => {
  const ctx = bare("rf1");
  seedOrders(ctx, 60);
  const ex = (args) => X.exportWorkshopData(ctx, args);
  for (const kind of [undefined, null, "", "Orders", "pairings", "invites", "products", "netOrders", "constructor", "__proto__", "toString", 1, ["orders"], { kind: "orders" }]) {
    assert.equal(await ex({ kind }), X.REFUSED.kind, String(kind));
  }
  for (const args of [undefined, null, "orders", 1, []]) assert.equal(await ex(args), X.REFUSED.kind);
  for (const limit of [0, -1, 101, 1000, 1.5, "10", NaN, Infinity, true, {}, []]) assert.equal(await ex({ kind: "orders", limit }), X.REFUSED.limit, String(limit));
  assert.equal((await ex({ kind: "orders", limit: null })).count, 50, "null is the default");
  const page = await ex({ kind: "orders", limit: 10 });
  const raw = JSON.parse(Buffer.from(page.next, "base64url").toString("utf8"));
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const bad = [
    "", "x", "!!!", 12, {}, [], true, page.next.slice(0, -2), `${page.next}A`, "a".repeat(2000),
    enc({ ...raw, s: `${raw.s}x` }),                       // the store's cursor changed, the check not
    enc({ ...raw, k: "designs" }),                          // another kind, the same check
    enc({ ...raw, v: 2 }), enc({ ...raw, extra: 1 }), enc({ v: 1, k: "orders", s: raw.s }), enc({ ...raw, h: raw.h.toUpperCase() }),
  ];
  for (const cursor of bad) assert.equal(await ex({ kind: "orders", cursor }), X.REFUSED.cursor, String(cursor).slice(0, 40));
  assert.equal(await ex({ kind: "designs", cursor: page.next }), X.REFUSED.cursor, "a cursor of another kind");
  const other = bare("rf2");
  seedOrders(other, 60);
  assert.equal(await X.exportWorkshopData(other, { kind: "orders", cursor: page.next }), X.REFUSED.cursor, "a cursor of another shop");
  assert.equal((await ex({ kind: "orders", cursor: page.next })).ok, true, "the cursor given goes on");
  // the refusals are fixed and frozen: nothing the caller sent comes back
  assert.deepEqual([X.REFUSED.kind, X.REFUSED.cursor, X.REFUSED.limit, X.REFUSED.failed], [{ ok: false, reason: "kind" }, { ok: false, reason: "cursor" }, { ok: false, reason: "limit" }, { ok: false, reason: "failed" }]);
  for (const r of Object.values(X.REFUSED)) assert.ok(Object.isFrozen(r));
  // a store that fails: the fixed answer, nothing on the console
  ctx.api.store.faults.throw.add("page");
  const { out, lines } = await quiet(() => ex({ kind: "orders" }));
  ctx.api.store.faults.throw.clear();
  assert.equal(out, X.REFUSED.failed);
  assert.deepEqual(lines, []);
});

// ── 6. Privacy ────────────────────────────────────────────────────────────────────────────────────────────────
test("sentinel: the customer's name and address are in the export's answer and nowhere else (journal, console, refusals); never the key or a secret of the shop", async () => {
  const w = await flowedOnce();
  const S = w.S.ctx;
  const logBefore = JSON.stringify(S.calls.log);
  const answers = [];
  const { lines } = await quiet(async () => {
    for (const kind of X.EXPORT_KINDS) for (const limit of [1, 100]) answers.push(...(await all(S, kind, limit)).pages);
    answers.push(await X.exportWorkshopData(S, { kind: "nope" }), await X.exportWorkshopData(S, { kind: "orders", cursor: "x" }), await X.exportWorkshopData(S, { kind: "orders", limit: 0 }));
  });
  const text = JSON.stringify(answers);
  assert.ok(text.includes("Sentinelle") && text.includes("Rue Imaginaire"), "the answer holds them: it is the one way out");
  assert.equal(JSON.stringify(S.calls.log), logBefore, "no journal line");
  assert.deepEqual(lines, [], "no console line");
  for (const s of CUSTOMER_SENTINELS) assert.ok(!JSON.stringify(answers.slice(-3)).includes(s), `refusals: ${s}`);
  // the key and every sealed secret of the workshop never appear (the pairing's pinned key neither)
  const secrets = await secretsOf(S);
  assert.ok(secrets.length >= 1);
  for (const s of secrets) assert.ok(!text.includes(s), "a secret of the shop");
  for (const r of S.api.store.dump("pairings")) for (const k of ["peerKey", "peerUrl"]) if (r.data[k]) assert.ok(!text.includes(r.data[k]), k);
  assert.ok(!text.includes("codeSeal") && !text.includes("privateKey"));
});

test("no data of another pairing mixed in: each item is its own row's, and the personal part goes with it", async () => {
  const w = await flowed();
  const S = w.S.ctx;
  const [row] = S.api.store.dump("netOrders").filter((r) => r.data.role === "workshop");
  // a second pairing of the same workshop (a stand-in row: the pairing is another shop), with another customer
  const other = "zzzzzzzzzzzzzzzz", oid = "ffffffffffffffffff01";
  S.api.store.seed([{ collection: "netOrders", key: `w|${other}|${oid}`, data: { ...row.data, id: oid, pairing: other, delivery: { name: "Lune Autrepart", address: "9 Allée Fictive", country: "FR" }, tracking: "TRK-OTHER" } }]);
  const { items } = await all(S, "orders", 1);
  assert.equal(items.length, 2);
  const byRow = Object.fromEntries(S.api.store.dump("netOrders").map((r) => [r.id, r.data]));
  for (const i of items) {
    assert.equal(i.pairing, byRow[i.rowId].pairing);
    assert.deepEqual(i.personal.delivery, byRow[i.rowId].delivery);
    assert.equal(i.personal.tracking, byRow[i.rowId].tracking);
  }
  const mine = items.find((i) => i.pairing === row.data.pairing), theirs = items.find((i) => i.pairing === other);
  assert.ok(!JSON.stringify(mine).includes("Autrepart") && !JSON.stringify(theirs).includes("Sentinelle"));
});

// ── 7. In the contract shop.network ───────────────────────────────────────────────────────────────────────────
test("contract shop.network: exportWorkshopData is a read method of the closed list, refused to every caller but shop-custom-items, for every kind", async () => {
  const N = await import("../modules/shop/network.mjs");
  const manifest = (await import("./helpers/netWorld.mjs")).MANIFEST;
  assert.ok(N.METHODS.includes("exportWorkshopData"));
  assert.ok(manifest.offers.find((o) => o.service === "shop.network").readOnly.includes("exportWorkshopData"));
  const ctx = bare("gt1");
  seedOrders(ctx, 5);
  const allowed = { kind: "module", id: "shop-custom-items", instance: "atelier", instanceId: "id-atelier" };
  const others = [undefined, null, "shop-custom-items", { kind: "core" }, { kind: "module", id: "shop", instance: "shop" }, { kind: "module", id: "shop-custom-items-copy" }, { kind: "module", id: "Shop-Custom-Items" }, { kind: "person", id: "shop-custom-items" }];
  for (const kind of X.EXPORT_KINDS) {
    for (const caller of others) assert.deepEqual(await N.service.exportWorkshopData(ctx, { kind }, caller), N.DENIED, `${kind} ${JSON.stringify(caller)}`);
    assert.deepEqual(await N.service.exportWorkshopData(ctx, { kind }, allowed), await X.exportWorkshopData(ctx, { kind }), kind);
  }
  assert.equal((await N.service.exportWorkshopData(ctx, { kind: "orders" }, allowed)).count, 5);
});
