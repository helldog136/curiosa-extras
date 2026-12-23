// Shop (not published): SEVERAL SERVERS ON THE SAME DATA. The stock, the uses of a discount code (total and per person), the failed tries on codes, the nonces and the message ids of
// the shop network are protected by conditional writes of the core (`addIfAbsent`, `updateIf`, core 0.62.0), not by a lock inside one process.
//
// A second server is simulated by loading the module again under another query: each copy gets its OWN list of locks (`globalThis` symbol cleared before the load), exactly like a second process.
// The store is shared, and `commitDelay` makes it behave like the real one, which dates a row BEFORE it is visible (two "add then read" steps can miss each other).
// SHOP_UNDER_TEST (a folder) points the same file at another copy of the module: run it on the code before this change and the races below are lost (see the report of the batch).
// All names are invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop, TERMS_ID } from "./helpers/shopOpen.mjs";

const DIR = process.env.SHOP_UNDER_TEST ?? new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const en = readJson(`${DIR}/locales/en.json`), manifest = readJson(`${DIR}/module.json`);
const LOCKS = Symbol.for("curiosa.shop.locks");
let loaded = 0;
/** One more server: its own copy of the modules, with its own locks. */
async function server() {
  delete globalThis[LOCKS];
  const q = `?server=${++loaded}`;
  const [S, C, O, Promo, Guard, Net, Pair, D] = await Promise.all(["stock", "cart", "orders", "promo", "promoguard", "net", "pairing", "data"].map((m) => import(`${DIR}/${m}.mjs${q}`)));
  delete globalThis[LOCKS];
  return { S, C, O, Promo, Guard, Net, Pair, D };
}
let n = 0;
const jitter = () => Math.floor(Math.random() * 8);
/** A context of one server on the shared store. */
function ctxOn(store, key, settings = { singleServer: true }) {
  const ctx = fakeCtx({ mailConfigured: true, key, basePath: "shop", moduleId: "shop", locale: "en", defaultLocale: "en", locales: ["en", "fr"], messages: en, settings, logEvents: manifest.logEvents, site: { name: "Test", url: "https://example.test" } });
  ctx.api.store = store;
  return ctx;
}
const sharedStore = () => memStore({ start: Date.now() - 3_600_000, commitDelay: jitter });
const form = (email) => ({ firstName: "Camille", lastName: "Lune", email, address: "1 Example street, 1000 Brussels, Belgium", country: "", terms: TERMS_ID });

test("stock, two servers: many buyers of the last pieces, never more sold than the stock, whatever the quantities", async () => {
  const [A, B] = [await server(), await server()];
  for (let round = 0; round < 80; round++) {
    const store = sharedStore(), key = `stock${++n}`;
    const [a, b] = [ctxOn(store, key), ctxOn(store, key)];
    const cap = 2, product = { id: `p${round}` }, variant = { id: "v1", stockMode: "tracked", onHand: cap };
    const wants = Array.from({ length: 16 }, (_, i) => 1 + ((i * 5 + round) % 2));
    const rs = await Promise.all(wants.map((qty, i) => (i % 2 ? B : A).S.reserve(i % 2 ? b : a, { cartId: `c${i}`, product, variant, qty, expiresAt: Date.now() + 600_000 })));
    const won = rs.reduce((s, r, i) => s + (r.ok ? wants[i] : 0), 0);
    const held = (await A.S.readAll(a, product.id, variant.id)).reduce((s, r) => s + r.data.qty, 0);
    assert.ok(won <= cap, `round ${round}: ${won} pieces sold for a stock of ${cap}`);
    assert.equal(held, won, `round ${round}: the losers left nothing behind`);
    assert.equal((await A.S.availability(a, product, variant)).used, won, `round ${round}: every server reads the same count`);
    assert.equal((await B.S.availability(b, product, variant)).used, won);
  }
});

test("stock, two servers: twenty buyers of the last piece, exactly one wins, and the piece comes back when it is released", async () => {
  const [A, B] = [await server(), await server()];
  for (let round = 0; round < 25; round++) {
    const store = sharedStore(), key = `last${++n}`;
    const [a, b] = [ctxOn(store, key), ctxOn(store, key)];
    const product = { id: "p" }, variant = { id: "v1", stockMode: "single", onHand: 1 };
    const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? B : A).S.reserve(i % 2 ? b : a, { cartId: `c${i}`, product, variant, qty: 1, expiresAt: Date.now() + 600_000 })));
    const winners = rs.filter((r) => r.ok);
    assert.equal(winners.length, 1, `round ${round}`);
    await B.S.release(b, winners[0].id);
    assert.equal((await A.S.reserve(a, { cartId: "again", product, variant, qty: 1, expiresAt: Date.now() + 600_000 })).ok, true, "the released piece is sold again");
  }
});

test("discount code, two servers: the last use of a limited code goes to exactly one of many simultaneous carts", async () => {
  const [A, B] = [await server(), await server()];
  for (let round = 0; round < 60; round++) {
    const store = sharedStore(), key = `uses${++n}`;
    const [a, b] = [ctxOn(store, key), ctxOn(store, key)];
    openShop(a, { payment: false }); openShop(b, { payment: false });
    const made = A.D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "unlimited", published: "on" });
    const pid = await A.D.saveProduct(a, null, made.value);
    assert.ok((await A.Promo.savePromo(a, null, { code: "SOLO", kind: "percent", valueBp: 2000, maxUses: 1 })).ok);
    const tokens = [];
    for (let i = 0; i < 10; i++) { const r = await (i % 2 ? B : A).C.addToCart(i % 2 ? b : a, null, { productId: pid, variantId: "v1", qty: 1 }); assert.ok(r.ok); tokens.push(r.token); }
    const res = await Promise.all(tokens.map((t, i) => (i % 2 ? B : A).C.applyPromo(i % 2 ? b : a, t, "solo", { ip: `ip${round}-${i}` })));
    assert.equal(res.filter((r) => r.ok).length, 1, `round ${round}: ${res.filter((r) => r.ok).length} uses taken, 1 allowed`);
  }
});

test("discount code, two servers: a code with one use per person goes to exactly one of two simultaneous checkouts by the same person", async () => {
  const [A, B] = [await server(), await server()];
  for (let round = 0; round < 25; round++) {
    const store = sharedStore(), key = `pers${++n}`;
    const [a, b] = [ctxOn(store, key), ctxOn(store, key)];
    openShop(a); openShop(b);
    const made = A.D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "unlimited", published: "on" });
    const pid = await A.D.saveProduct(a, null, made.value);
    assert.ok((await A.Promo.savePromo(a, null, { code: "ONCE", kind: "percent", valueBp: 1000, perPerson: true })).ok);
    const tokens = [];
    for (const [S, c] of [[A, a], [B, b]]) { const r = await S.C.addToCart(c, null, { productId: pid, variantId: "v1", qty: 1 }); tokens.push(r.token); assert.ok((await S.C.applyPromo(c, r.token, "once", { ip: `p${round}${tokens.length}` })).ok); }
    const res = await Promise.all([A.O.checkout(a, tokens[0], form(`etoile_nord${round}@example.org`), Date.now()), B.O.checkout(b, tokens[1], form(`etoile_nord${round}@example.org`), Date.now())]);
    assert.equal(res.filter((r) => r.ok).length, 1, `round ${round}: ${JSON.stringify(res.map((r) => r.ok))}`);
  }
});

test("discount code, two servers: one payment is counted once, a refund frees the use, and the limit is never passed", async () => {
  const [A, B] = [await server(), await server()];
  const store = sharedStore(), key = `pay${++n}`;
  const [a, b] = [ctxOn(store, key), ctxOn(store, key)];
  openShop(a, { payment: false }); openShop(b, { payment: false });
  const made = A.D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "unlimited", published: "on" });
  const pid = await A.D.saveProduct(a, null, made.value);
  const promo = await A.Promo.savePromo(a, null, { code: "DUO", kind: "percent", valueBp: 1000, maxUses: 2 });
  const take = async (S, c, i) => { const t = (await S.C.addToCart(c, null, { productId: pid, variantId: "v1", qty: 1 })).token; const r = await S.C.applyPromo(c, t, "duo", { ip: `q${i}` }); return { t, r, useId: r.ok ? (await S.D.findCart(c, t)).promo.useId : null }; };
  const one = await take(A, a, 1), two = await take(B, b, 2);
  assert.ok(one.r.ok && two.r.ok);
  assert.equal((await take(A, a, 3)).r.ok, false, "both uses are held");
  const [x, y] = await Promise.all([A.Promo.confirm(a, one.useId), B.Promo.confirm(b, one.useId)]);
  assert.deepEqual([x, y], [true, true]);
  assert.equal((await store.count(`promoDone:${promo.id}`)), 1, "one payment, one claim, whatever the number of calls");
  assert.equal((await take(B, b, 4)).r.ok, false, "one paid, one held: still full");
  await A.Promo.release(a, two.useId);
  assert.equal((await take(B, b, 5)).r.ok, true, "the use given back is taken again");
  await B.Promo.release(b, one.useId, { force: true });   // the whole payment was refunded
  assert.equal((await take(A, a, 6)).r.ok, true, "a refunded use is free again");
});

test("failed tries on codes, two servers: every failure is counted, the pause starts at the threshold", async () => {
  const [A, B] = [await server(), await server()];
  const store = sharedStore(), key = `fails${++n}`;
  const [a, b] = [ctxOn(store, key), ctxOn(store, key)];
  const started = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? B : A).Guard.fail(i % 2 ? b : a, { code: "WRONG", ip: `ip${i}` }, Date.now())));
  assert.equal(started.flat().filter((s) => s === "code").length, 1, "eight failures of the same code from two servers: the pause starts once, at the 5th, so no failure was lost");
  assert.equal((await A.Guard.check(a, { code: "WRONG", ip: "someone" }, Date.now())).blocked, true);
});

test("shop network, two servers: a nonce, and a message id, are taken by exactly one of many simultaneous copies", async () => {
  const [A, B] = [await server(), await server()];
  for (let round = 0; round < 25; round++) {
    const store = sharedStore(), key = `net${++n}`;
    const [a, b] = [ctxOn(store, key), ctxOn(store, key)];
    const nonce = `NONCE${String(round).padStart(3, "0")}AAAAAAAAAAAAAAA`;
    const got = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? B : A).Net.claimNonce(i % 2 ? b : a, (i % 2 ? B : A).Pair.nonceStore(i % 2 ? b : a), nonce)));
    assert.equal(got.filter((r) => r.ok).length, 1, `round ${round}: one copy passes`);
    assert.ok(got.filter((r) => !r.ok).every((r) => r.reason === "replay"));
    const digest = "a".repeat(64), other = "b".repeat(64);
    const msgs = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? B : A).Net.claimMessage((i % 2 ? B : A).Pair.messageStore(i % 2 ? b : a, "aaaaaaaaaaaaaaaa"), `msg-${round}`, i === 11 ? other : digest, { ctx: i % 2 ? b : a, scope: "aaaaaaaaaaaaaaaa" })));
    assert.equal(msgs.filter((r) => r.ok && r.fresh).length, 1, `round ${round}: one message is processed`);
  }
});

test("a limited code works with the one-server setting off; the setting only gates the shop network", async () => {
  const [A] = [await server()];
  const store = sharedStore(), ctx = ctxOn(store, `off${++n}`, {});
  openShop(ctx, { payment: false });
  const made = A.D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "unlimited", published: "on" });
  const pid = await A.D.saveProduct(ctx, null, made.value);
  assert.ok((await A.Promo.savePromo(ctx, null, { code: "LIMITED", kind: "percent", valueBp: 1000, maxUses: 1 })).ok);
  const t = (await A.C.addToCart(ctx, null, { productId: pid, variantId: "v1", qty: 1 })).token;
  assert.equal((await A.C.applyPromo(ctx, t, "limited", { ip: "ip" })).ok, true);
  assert.deepEqual(A.Net.requireSingleServer(ctx), { ok: false, reason: "single_server" }, "the network still says where it stands");
});
