// Shop (experimental, not published): the DISCOUNT-CODE ENGINE (A6). No screen: the server functions, the public route, and the rules they keep:
// one answer for every refusal, the limit on failed tries (steps of 1, 3, 5, 8... hours, never permanent), the life of a use (reserved, confirmed, released),
// the last use of a code taken by two requests at once, no e-mail address kept anywhere, and the refusal to turn on a limited code until the site says it runs on one server.
// Fake clock where it matters: every function takes `now`. All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop, TERMS_ID } from "./helpers/shopOpen.mjs";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const en = readJson(`${DIR}/locales/en.json`), fr = readJson(`${DIR}/locales/fr.json`), manifest = readJson(`${DIR}/module.json`);
const vectors = readJson(new URL("./fixtures/shop-promo-vectors.json", import.meta.url).pathname);
const def = (await import("../modules/shop/index.mjs")).default;
const { cleanup } = await import("../modules/shop/index.mjs");
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const P = await import("../modules/shop/payments.mjs");
const R = await import("../modules/shop/refunds.mjs");
const Ret = await import("../modules/shop/retention.mjs");
const Promo = await import("../modules/shop/promo.mjs");
const Guard = await import("../modules/shop/promoguard.mjs");

const HOUR = 3_600_000, DAY = 24 * HOUR;
let n = 0;
/** A shop with one fake payment module. `settings.singleServer` is true unless said otherwise (the setting a limited code needs). */
function mk({ settings = { singleServer: true }, store, locale = "en" } = {}) {
  const status = new Map();
  const methods = {
    describe: () => ({ ready: true, name: "Fake", mode: "test" }),
    createCheckout: () => ({ ok: true, providerRef: `tr_p${n}x${status.size + 1}`, checkoutUrl: `https://pay.example.org/p${status.size + 1}`, expiresAt: null }),
    getStatus: ({ providerRef }) => status.get(providerRef) ?? { ok: true, state: "open", amount: 0, currency: "EUR", refunded: 0 },
    refund: (a) => { status.get(a.providerRef).refunded += a.amount; return { ok: true, refundRef: "re_1", state: "pending" }; },
  };
  const ctx = fakeCtx({ mailConfigured: true, key: `pr${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings, logEvents: manifest.logEvents, site: { name: "Atelier", tagline: "", logo: null }, serviceInstances: { "payment.provider": [{ instance: `fake${n}`, name: "Fake", methods }] } });
  ctx.api.store = store ?? memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx, { payment: false, seller: !store, legal: !store, choose: `id-fake${n}` });   // the seller chose the fake payment module
  ctx.instance.id = `pid${n}`;
  const rights = new Set(["manage", "email.view", "setup"]);
  ctx.can = (r) => rights.has(r);
  ctx.status = status;
  return ctx;
}
const form = (email = "camille@example.org") => ({ firstName: "Camille", lastName: "Lune", email, address: "1 Example street, 1000 Brussels, Belgium", country: "", terms: TERMS_ID });
async function product(ctx, price = "12.50", over = {}) {
  const r = D.normaliseProduct({ title: "Plush fox", price, stockMode: "unlimited", published: "on", ...over });
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
/** A cart holding [{ product, qty }]. Returns its token. */
async function cartWith(ctx, items, now = Date.now()) {
  let token = null;
  for (const { product: p, qty } of items) { const r = await C.addToCart(ctx, token, { productId: p.id, variantId: p.variants[0].id, qty }, now); assert.ok(r.ok, JSON.stringify(r)); token = r.token; }
  return token;
}
const code = async (ctx, over = {}) => { const r = await Promo.savePromo(ctx, null, { code: "SUMMER20", kind: "percent", valueBp: 2000, ...over }); assert.ok(r.ok, JSON.stringify(r)); return r.id; };
const uses = (ctx) => ctx.api.store.dump("promoUses").map((r) => r.data);
const logged = (ctx) => ctx.calls.log.map((l) => l.action);
const post = (route, fields, { cookie, ip = "203.0.113.5" } = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return new Request(`https://example.test/m/x/${route}`, { method: "POST", body: f, headers: { "x-forwarded-for": ip, accept: "application/json", ...(cookie ? { cookie } : {}) } });
};

// ── The text of a code ──────────────────────────────────────────────────────────────────────────────────────────
test("a code is normalised: capitals, no space, no invisible character; an impossible text gives nothing", () => {
  assert.equal(Promo.normalizeCode(" summer 20 "), "SUMMER20");
  assert.equal(Promo.normalizeCode("SUM​MER-20"), "SUMMER-20");
  assert.equal(Promo.normalizeCode("été_20"), "ÉTÉ_20");
  for (const bad of ["", "a", "x".repeat(33), "a@b.c", "two words!", null, undefined, 42]) assert.equal(typeof Promo.normalizeCode(bad), "string");
  for (const bad of ["", "a", "x".repeat(33), "a@b.c", "two words!", null, undefined]) assert.equal(Promo.normalizeCode(bad), "", String(bad));
});

test("saving a code: bounds are checked, a code exists once whatever its case, 100 % needs a confirmation", async () => {
  const ctx = mk();
  const ok = await Promo.savePromo(ctx, null, { code: "summer 20", kind: "percent", valueBp: 2000, startsAt: 1_000, endsAt: 2_000, maxUses: 5, productIds: ["a1"], minOrderCents: 500 });
  assert.ok(ok.ok);
  assert.equal((await Promo.findPromo(ctx, "  Summer20")).id, ok.id, "found whatever the case and spaces");
  assert.deepEqual((await Promo.savePromo(ctx, null, { code: "SUMMER20", kind: "fixed", cents: 100 })).errors, { code: "taken" });
  assert.ok((await Promo.savePromo(ctx, ok.id, { code: "SUMMER20", kind: "fixed", cents: 100 })).ok, "the same code can be changed");
  const err = async (over) => (await Promo.savePromo(ctx, null, { code: "OTHER1", kind: "percent", valueBp: 1000, ...over })).errors;
  assert.deepEqual(await err({ valueBp: 10_000 }), { value: "full" });
  assert.ok((await Promo.savePromo(ctx, null, { code: "FULL100", kind: "percent", valueBp: 10_000, confirmFull: true })).ok);
  assert.deepEqual(await err({ valueBp: 0 }), { value: "value" });
  assert.deepEqual(await err({ valueBp: 10_001 }), { value: "value" });
  assert.deepEqual(await err({ valueBp: 12.5 }), { value: "value" });
  assert.deepEqual(await err({ kind: "fixed", cents: -1, valueBp: undefined }), { value: "value" });
  assert.deepEqual(await err({ kind: "weird" }), { kind: "kind" });
  assert.deepEqual(await err({ code: "x" }), { code: "code" });
  assert.deepEqual(await err({ startsAt: 5_000, endsAt: 5_000 }), { endsAt: "dates" });
  assert.deepEqual(await err({ maxUses: 0 }), { maxUses: "maxUses" });
  assert.deepEqual(await err({ productIds: [] }), { productIds: "products" });
  assert.deepEqual(await err({ productIds: ["bad id"] }), { productIds: "products" });
  assert.deepEqual(await err({ minOrderCents: -5 }), { minOrderCents: "minOrder" });
});

test("a code with limited uses is refused until the site says it runs on one server; a code with no limit never needs it", async () => {
  const ctx = mk({ settings: {} });
  const limited = [{ maxUses: 10 }, { perPerson: true }];
  for (const over of limited) assert.deepEqual((await Promo.savePromo(ctx, null, { code: "LIMITED1", kind: "percent", valueBp: 1000, ...over })).errors, { enabled: "single_server" });
  assert.ok((await Promo.savePromo(ctx, null, { code: "FREE10", kind: "percent", valueBp: 1000 })).ok, "no limit: always allowed");
  const off = await Promo.savePromo(ctx, null, { code: "LIMITED1", kind: "percent", valueBp: 1000, maxUses: 10, enabled: false });
  assert.ok(off.ok, "it can be written turned off");
  assert.deepEqual(await Promo.setEnabled(ctx, off.id, true), { ok: false, reason: "single_server" });
  assert.match(Promo.refusalMessage(ctx, "single_server"), /needs the setting “This site runs on one server”/);
  const on = mk({ settings: { singleServer: true }, store: ctx.api.store });
  assert.deepEqual(await Promo.setEnabled(on, off.id, true), { ok: true });
  // The setting turned off afterwards: the code is not applied (the same one answer), and the journal says why.
  const token = await cartWith(ctx, [{ product: await product(ctx), qty: 1 }]);
  const r = await C.applyPromo(ctx, token, "limited1", { ip: "ip1" });
  assert.deepEqual([r.ok, r.reason, r.detail], [false, "promo", "single_server"]);
  assert.ok(logged(ctx).includes("shop.promo.oneserver"));
  assert.equal((await C.applyPromo(ctx, token, "free10", { ip: "ip1" })).ok, true);
});

test("the setting is a simple yes/no, off by default, in both languages, and no tool for an AI assistant is declared", () => {
  const s = manifest.settings.find((x) => x.key === "singleServer");
  assert.deepEqual([s.type, s.default, Boolean(s.advanced)], ["boolean", false, false]);
  assert.ok(s.label.en && s.label.fr && s.help.en.length <= 60 && s.help.fr.length <= 60);
  assert.equal(manifest.mcp, undefined);
  assert.equal(def.mcp, undefined);
});

// ── The amount: shared vectors, end to end ──────────────────────────────────────────────────────────────────────
test("shared vectors: the discount and the total of an order come out exactly, in cents, from the stored prices", async () => {
  assert.ok(vectors.cases.length >= 14);
  for (const c of vectors.cases) {
    const ctx = mk();
    const ps = [];
    for (const price of vectors.products) ps.push(await product(ctx, price));
    const { targets, confirmFull, ...rest } = c.promo;
    await code(ctx, { ...rest, ...(confirmFull ? { confirmFull } : {}), ...(targets ? { productIds: targets.map((i) => ps[i].id) } : {}) });
    const token = await cartWith(ctx, c.cart.map((x) => ({ product: ps[x.p], qty: x.qty })));
    const r = await C.applyPromo(ctx, token, "summer20", { ip: "ipv" });
    if (!c.expect) { assert.equal(r.ok, false, c.name); assert.equal(r.detail, "not_applicable", c.name); continue; }
    assert.equal(r.ok, true, c.name);
    assert.equal(r.discountCents, c.expect.discountCents, c.name);
    const res = await O.checkout(ctx, token, form(), Date.now());
    if (c.expect.totalCents === 0) {   // nothing to pay: a payment module cannot take 0, so the code is refused with the one sentence and its use goes back
      assert.deepEqual(res, { ok: false, errors: { promo: "promo" } }, c.name);
      assert.equal(uses(ctx)[0].state, "released", c.name);
      assert.equal((await C.viewCart(ctx, token)).discount, 0, `${c.name}: the cart agrees`);
      continue;
    }
    assert.equal(res.ok, true, `${c.name}: ${JSON.stringify(res)}`);
    const o = await D.getOrder(ctx, res.orderId);
    assert.deepEqual([o.discountCents, o.total, o.promoCode], [c.expect.discountCents, c.expect.totalCents, "SUMMER20"], c.name);
  }
});

test("the browser never sets an amount: the route reads a code only; the cart shows the discount and the total to pay", async () => {
  const ctx = mk();
  const p = await product(ctx, "12.50");
  await code(ctx);
  const add = await def.routes.add(post("add", { productId: p.id, variantId: p.variants[0].id, qty: "2", discount: "9999", total: "1" }), ctx);
  const cookie = `shop_cart=${/shop_cart=([a-z2-7]{32})/.exec(add.headers.get("set-cookie"))[1]}`;
  const res = await def.routes.promo(post("promo", { code: " summer20 ", discountCents: "9999", price: "1" }, { cookie }), ctx);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.cart.discount, 500);
  assert.equal(body.cart.promoCode, "SUMMER20");
  const view = await (await def.routes.cart(new Request("https://example.test/m/x/cart", { headers: { cookie } }), ctx)).json();
  assert.deepEqual([view.total, view.discount, view.promoCode], [2500, 500, "SUMMER20"], "total stays the goods, the discount is apart");
  const off = await (await def.routes.promo(post("promo", { code: "" }, { cookie }), ctx)).json();
  assert.deepEqual([off.ok, off.cart.discount, off.cart.promoCode], [true, 0, ""], "an empty code takes it off");
  assert.equal(uses(ctx)[0].state, "released");
});

// ── One answer ──────────────────────────────────────────────────────────────────────────────────────────────────
test("every refusal gives the same sentence and the same status; the real cause goes to the journal, never to the browser; the two sentences are exact", async () => {
  assert.equal(en.promoInvalid, "This code is not valid. Check what you typed (for example: SUMMER20) or continue without a code.");
  assert.equal(fr.promoInvalid, "Ce code n'est pas valable. Vérifiez la saisie (par exemple : ETE20) ou continuez sans code.");
  const now = Date.now();
  for (const locale of ["en", "fr"]) {
    const ctx = mk({ locale });
    const p = await product(ctx, "12.50"), other = await product(ctx, "3.00");
    await code(ctx, { code: "GOOD10", valueBp: 1000 });
    await code(ctx, { code: "SOON10", startsAt: now + DAY });
    await code(ctx, { code: "PAST10", endsAt: now - 1 });
    await code(ctx, { code: "OFF10", enabled: false });
    await code(ctx, { code: "MIN10", minOrderCents: 100_000 });
    await code(ctx, { code: "TARGET10", productIds: [other.id] });
    const lone = await code(ctx, { code: "ONCE10", maxUses: 1 });
    // ONCE10 is used up by another cart first.
    assert.ok((await C.applyPromo(ctx, await cartWith(ctx, [{ product: p, qty: 1 }]), "once10", { ip: "taker" })).ok);
    const causes = { unknown: "NOSUCH", not_started: "SOON10", expired: "PAST10", disabled: "OFF10", not_applicable: "MIN10", target: "TARGET10", exhausted: "ONCE10" };
    const answers = [], details = [];
    let k = 0;
    for (const typed of Object.values(causes)) {
      const token = await cartWith(ctx, [{ product: p, qty: 1 }]);
      const res = await def.routes.promo(post("promo", { code: typed }, { cookie: `shop_cart=${token}`, ip: `198.51.100.${++k}` }), ctx);
      answers.push([res.status, await res.json()]);
      details.push((await C.applyPromo(ctx, token, typed, { ip: `192.0.2.${k}` })).detail);
    }
    const expected = [400, { ok: false, message: locale === "en" ? en.promoInvalid : fr.promoInvalid }];
    for (const a of answers) assert.deepEqual(a, expected);
    assert.deepEqual(details, ["unknown", "not_started", "expired", "disabled", "not_applicable", "not_applicable", "exhausted"], "the cause is known to the code that calls");
    assert.equal(lone.length > 0, true);
  }
});

test("the journal says the cause with no person and never what a visitor typed for a code that does not exist", async () => {
  const ctx = mk();
  const token = await cartWith(ctx, [{ product: await product(ctx), qty: 1 }]);
  await code(ctx, { code: "PAST10", endsAt: Date.now() - 1 });
  await C.applyPromo(ctx, token, "camille@example.org", { ip: "ip9" });
  await C.applyPromo(ctx, token, "past10", { ip: "ip9" });
  assert.deepEqual(logged(ctx), ["shop.promo.unknown", "shop.promo.dates"]);
  assert.equal(JSON.stringify(ctx.calls.log).includes("camille"), false);
  assert.deepEqual(ctx.calls.log[1].data, { code: "PAST10" });
  for (const e of ctx.calls.log) assert.equal(e.target, "");
});

// ── The limit on failed tries ───────────────────────────────────────────────────────────────────────────────────
test("failed tries pause the entry of codes by steps of 1, 3, 5, 8 ... hours, at most 89, never for good; even a valid code waits", async () => {
  const ctx = mk();
  await code(ctx, { code: "GOOD10" });
  const p = await product(ctx);
  const apply = async (typed, at) => C.applyPromo(ctx, await cartWith(ctx, [{ product: p, qty: 1 }], at), typed, { ip: "ipA" }, at);   // a live cart at that moment
  let now = Date.now();
  const steps = [];
  for (let step = 0; step < 12; step++) {
    for (let i = 0; i < 5; i++) { assert.equal((await apply(`BAD${step}X${i}`, now)).detail, "unknown"); now += 1000; }
    const during = await apply("good10", now);
    assert.deepEqual([during.ok, during.detail], [false, "blocked"], "a valid code waits too");
    const pause = await Guard.check(ctx, { code: "good10", ip: "ipA" }, now);
    steps.push(Math.round((pause.until - now) / HOUR));
    assert.equal((await apply("good10", pause.until - 1)).detail, "blocked");
    now = pause.until + 1;
  }
  assert.deepEqual(steps, [1, 3, 5, 8, 13, 21, 34, 55, 89, 89, 89, 89]);
  // Not permanent: after the last pause, the entry works again, and a quiet week brings the steps back to the first.
  assert.equal((await apply("good10", now)).ok, true);
  now += 8 * DAY;
  for (let i = 0; i < 5; i++) await apply(`LATE${i}`, now + i);
  assert.equal(Math.round(((await Guard.check(ctx, { ip: "ipA" }, now + 10)).until - now) / HOUR), 1);
  assert.equal(logged(ctx).filter((a) => a === "shop.promo.blocked").length, 13, "one line each time a pause starts, none for the tries made during a pause");
});

test("the pause counts per typed code, per visitor, and for the whole shop; another visitor is not stopped by the first one", async () => {
  const ctx = mk();
  await code(ctx, { code: "GOOD10" });
  const p = await product(ctx);
  const token = await cartWith(ctx, [{ product: p, qty: 1 }]);
  const now = Date.now();
  for (let i = 0; i < 5; i++) await C.applyPromo(ctx, token, "SAMEWRONG", { ip: `ip${i}` }, now);
  assert.equal((await C.applyPromo(ctx, token, "samewrong", { ip: "fresh" }, now)).detail, "blocked", "the same wrong code, from anywhere");
  for (let i = 0; i < 5; i++) await C.applyPromo(ctx, token, `OTHER${i}`, { ip: "same" }, now);
  assert.equal((await C.applyPromo(ctx, token, "good10", { ip: "same" }, now)).detail, "blocked", "the same visitor");
  assert.equal((await C.applyPromo(ctx, token, "good10", { ip: "somebody" }, now)).ok, true, "someone else");
  for (let i = 0; i < Guard.THRESHOLD.global; i++) await C.applyPromo(ctx, token, `W${i}`, { ip: `g${i}` }, now);
  assert.equal((await C.applyPromo(ctx, token, "good10", { ip: "newcomer" }, now)).detail, "blocked", "everyone, for the whole shop");
  const later = await cartWith(ctx, [{ product: p, qty: 1 }], now + HOUR + 1);
  assert.equal((await C.applyPromo(ctx, later, "good10", { ip: "newcomer" }, now + HOUR + 1)).ok, true, "and only for an hour");
  const stored = JSON.stringify(ctx.api.store.dump("promoFails"));
  for (const raw of ["SAMEWRONG", "ip0", "same", "somebody", "OTHER1"]) assert.equal(stored.includes(raw), false, `the counters hold a hash, not « ${raw} »`);
});

test("the limit is kept in the store: a restart of the process unlocks nobody; quiet counters are cleaned", async () => {
  const ctx = mk();
  const token = await cartWith(ctx, [{ product: await product(ctx), qty: 1 }]);
  const now = Date.now();
  for (let i = 0; i < 5; i++) await C.applyPromo(ctx, token, `R${i}`, { ip: "ipR" }, now);
  const later = mk({ store: ctx.api.store });   // another context on the same data, as after a restart
  assert.equal((await Guard.check(later, { ip: "ipR" }, now + 1000)).blocked, true);
  assert.ok((await Guard.purge(ctx, now + 30 * DAY)) > 0);
  assert.equal(ctx.api.store.dump("promoFails").length, 0);
});

// ── The life of a use ───────────────────────────────────────────────────────────────────────────────────────────
test("a use is reserved with the cart, follows its timer, and ends with it", async () => {
  const ctx = mk();
  const p = await product(ctx);
  const id = await code(ctx, { maxUses: 2 });
  const now = Date.now();
  const token = await cartWith(ctx, [{ product: p, qty: 1 }], now);
  assert.equal((await C.applyPromo(ctx, token, "summer20", { ip: "ip1" }, now)).ok, true);
  let [u] = uses(ctx);
  assert.deepEqual([u.state, u.code, u.personKey, u.orderId], ["reserved", "SUMMER20", "", null]);
  const cart = await D.findCart(ctx, token);
  assert.equal(u.expiresAt, cart.expiresAt, "it expires with the cart's reservation");
  assert.equal((await Promo.listPromos(ctx, now))[0].usedCount, 1);
  await C.addToCart(ctx, token, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, now + 2 * 60_000);
  assert.equal(uses(ctx)[0].expiresAt, (await D.findCart(ctx, token)).expiresAt, "the timer restarted: so did the use");
  assert.equal((await Promo.listPromos(ctx, now + 6 * 60_000))[0].usedCount, 1);
  assert.equal((await Promo.listPromos(ctx, now + 8 * 60_000))[0].usedCount, 0, "abandoned: it does not count any more, with no cleanup needed");
  assert.equal(await C.sweepCarts(ctx, now + 2 * HOUR), 1);
  assert.equal(uses(ctx)[0].state, "released");
  assert.equal(uses(ctx)[0].personKey, "");
  await cleanup(ctx, now + 3 * HOUR);
  assert.equal(uses(ctx).length, 0, "an ended use is cleaned up");
  assert.ok(id);
});

test("one code per order: a second code replaces the first and gives its use back; the same code twice takes one use", async () => {
  const ctx = mk();
  const p = await product(ctx);
  await code(ctx, { code: "ONE10", valueBp: 1000, maxUses: 5 });
  await code(ctx, { code: "TWO20", valueBp: 2000, maxUses: 5 });
  const token = await cartWith(ctx, [{ product: p, qty: 1 }]);
  await C.applyPromo(ctx, token, "one10", { ip: "i" });
  await C.applyPromo(ctx, token, "ONE10", { ip: "i" });
  assert.deepEqual(uses(ctx).map((u) => u.state), ["reserved"]);
  const r = await C.applyPromo(ctx, token, "two20", { ip: "i" });
  assert.equal(r.discountCents, 250);
  assert.deepEqual(uses(ctx).map((u) => [u.code, u.state]), [["ONE10", "released"], ["TWO20", "reserved"]]);
  assert.equal((await D.findCart(ctx, token)).promo.code, "TWO20");
});

test("a replacement code that is refused leaves the cart as it was: same discount, same use, and the checkout agrees", async () => {
  const ctx = mk();
  const p = await product(ctx);
  await code(ctx, { code: "ONE10", valueBp: 1000, maxUses: 5 });
  await code(ctx, { code: "LAST20", valueBp: 2000, maxUses: 1 });
  assert.ok((await C.applyPromo(ctx, await cartWith(ctx, [{ product: p, qty: 1 }]), "last20", { ip: "t" })).ok, "someone else takes the last use");
  const token = await cartWith(ctx, [{ product: p, qty: 1 }]);
  await C.applyPromo(ctx, token, "one10", { ip: "i" });
  const r = await C.applyPromo(ctx, token, "last20", { ip: "i" });
  assert.deepEqual([r.ok, r.detail], [false, "exhausted"]);
  const view = await C.viewCart(ctx, token);
  assert.deepEqual([view.promoCode, view.discount], ["ONE10", 125]);
  const res = await O.checkout(ctx, token, form(), Date.now());
  assert.ok(res.ok, JSON.stringify(res));
  assert.deepEqual([(await D.getOrder(ctx, res.orderId)).promoCode, (await D.getOrder(ctx, res.orderId)).discountCents], ["ONE10", 125]);
});

test("a use that was given back shows no discount in the cart", async () => {
  const ctx = mk();
  const token = await cartWith(ctx, [{ product: await product(ctx), qty: 1 }]);
  await code(ctx, { maxUses: 2 });
  await C.applyPromo(ctx, token, "summer20", { ip: "i" });
  await Promo.release(ctx, (await D.findCart(ctx, token)).promo.useId);
  assert.equal((await C.viewCart(ctx, token)).discount, 0);
});

test("payment confirms the use once; cancelling or letting the hold end releases it; a late payment still counts", async () => {
  const ctx = mk();
  const p = await product(ctx);
  await code(ctx, { maxUses: 10 });
  const place = async (opts = {}) => {
    const token = await cartWith(ctx, [{ product: p, qty: 1 }]);
    assert.ok((await C.applyPromo(ctx, token, "summer20", { ip: "i" })).ok);
    const r = await O.checkout(ctx, token, form(), Date.now(), opts);
    assert.ok(r.ok, JSON.stringify(r));
    return r.orderId;
  };
  const stateOf = async (orderId) => { const o = await D.getOrder(ctx, orderId); return (await ctx.api.store.get(o.promoUseId)).data; };
  const a = await place();
  let u = await stateOf(a);
  assert.deepEqual([u.state, u.orderId, u.amountCents], ["reserved", a, 250]);
  assert.equal(u.expiresAt, (await D.getOrder(ctx, a)).holdUntil, "it follows the order's hold");
  await O.markPaid(ctx, a, { eventId: "ev1" });
  await O.markPaid(ctx, a, { eventId: "ev1" });   // the notification again
  await O.markPaid(ctx, a, { eventId: "ev2" });   // and a second one
  u = await stateOf(a);
  assert.equal(u.state, "confirmed");
  assert.deepEqual(logged(ctx).filter((x) => x === "shop.promo.used"), ["shop.promo.used"], "written once");
  assert.equal(ctx.calls.log.find((l) => l.action === "shop.promo.used").data.amount, "€2.50");
  assert.deepEqual(await Promo.usedCodes(ctx), [{ code: "SUMMER20", at: new Date(u.confirmedAt).toISOString(), amountCents: 250 }]);
  // Cancelled before payment.
  const b = await place();
  await O.setState(ctx, b, "cancelled");
  assert.equal((await stateOf(b)).state, "released");
  // The hold ends.
  const c = await place({ holdMs: 1000 });
  await O.expireOrders(ctx, Date.now() + 10_000);
  assert.equal((await stateOf(c)).state, "released");
  // Paid after the hold: the money is taken, so the use is final.
  const d = await O.markPaid(ctx, c, { eventId: "late" }, Date.now() + 11_000);
  assert.ok(d.ok);
  assert.equal((await stateOf(c)).state, "confirmed");
  assert.equal((await Promo.listPromos(ctx))[0].usedCount, 2);
  // A paid order cancelled by the team is NOT given back (the money is still there): only its refund does.
  await O.setState(ctx, a, "cancelled");
  assert.equal((await stateOf(a)).state, "confirmed");
});

test("the whole payment refunded gives the use back; a partial refund does not", async () => {
  const ctx = mk();
  const p = await product(ctx, "20.00");
  await code(ctx, { maxUses: 3 });
  const buy = async () => {
    const token = await cartWith(ctx, [{ product: p, qty: 1 }]);
    await C.applyPromo(ctx, token, "summer20", { ip: "i" });
    const provider = await P.chosenProvider(ctx);
    const r = await O.checkout(ctx, token, form(), Date.now(), { holdMs: P.holdFor(ctx, provider) });
    await P.startPayment(ctx, r.order, r.token, provider);
    const o = await D.getOrder(ctx, r.orderId);
    ctx.status.set(o.payment.providerRef, { ok: true, state: "paid", amount: o.total, currency: o.currency, refunded: 0 });
    await P.refreshOrder(ctx, o);
    return r.orderId;
  };
  const id = await buy();
  const o = await D.getOrder(ctx, id);
  assert.equal(o.total, 1600);
  assert.ok((await R.refund(ctx, id, { n: 1, amount: 600, reason: "other" })).ok);
  assert.equal((await ctx.api.store.get(o.promoUseId)).data.state, "confirmed", "partly refunded: still used");
  assert.ok((await R.refund(ctx, id, { n: 2, amount: 1000, reason: "other" })).ok);
  assert.equal((await ctx.api.store.get(o.promoUseId)).data.state, "released", "wholly refunded: given back");
  assert.equal((await Promo.listPromos(ctx))[0].usedCount, 0);
});

// ── One use per person ──────────────────────────────────────────────────────────────────────────────────────────
test("one use per person: the same address in other letters is refused at the checkout with the one sentence; another person is fine; no address is kept", async () => {
  const ctx = mk();
  const p = await product(ctx);
  await code(ctx, { perPerson: true });
  const buy = async (email) => {
    const token = await cartWith(ctx, [{ product: p, qty: 1 }]);
    assert.ok((await C.applyPromo(ctx, token, "summer20", { ip: "i" })).ok, "the address is not known yet in the cart");
    return { token, r: await O.checkout(ctx, token, form(email), Date.now()) };
  };
  const first = await buy("Camille@Example.org ");
  assert.ok(first.r.ok);
  const again = await buy("camille@example.org");
  assert.deepEqual(again.r, { ok: false, errors: { promo: "promo" } });
  assert.equal(logged(ctx).includes("shop.promo.person"), true);
  assert.equal(ctx.api.store.dump("orders").length, 1, "no order was made");
  assert.ok((await buy("lune_douce@example.org")).r.ok, "someone else");
  // Without the code the same person can still order.
  await C.applyPromo(ctx, again.token, "", {});
  assert.ok((await O.checkout(ctx, again.token, form("camille@example.org"), Date.now())).ok);
  const everything = JSON.stringify([ctx.api.store.dump("promoUses"), ctx.api.store.dump("promoFails"), ctx.api.store.dump("promos"), ctx.api.store.dump("config").filter((r) => r.key === "promoSecret"), ctx.calls.log]);
  for (const s of ["camille", "lune_douce", "example.org", "Camille"]) assert.equal(everything.toLowerCase().includes(s.toLowerCase()), false, `no « ${s} » in the codes, the uses, the counters or the journal`);
  assert.match(uses(ctx)[0].personKey, /^[0-9a-f]{64}$/);
});

test("erasing a customer's data blanks the key made from the address; the code, the date and the amount stay", async () => {
  const ctx = mk();
  const p = await product(ctx);
  await code(ctx, { perPerson: true });
  const token = await cartWith(ctx, [{ product: p, qty: 1 }]);
  await C.applyPromo(ctx, token, "summer20", { ip: "i" });
  const r = await O.checkout(ctx, token, form(), Date.now());
  await O.markPaid(ctx, r.orderId, { eventId: "e" });
  for (const s of ["shipped", "delivered"]) assert.ok((await O.setState(ctx, r.orderId, s)).ok);
  assert.match(uses(ctx)[0].personKey, /^[0-9a-f]{64}$/);
  assert.ok((await Ret.erase(ctx, r.orderId, { manual: true })).erased);
  const [u] = uses(ctx);
  assert.deepEqual([u.personKey, u.state, u.code, u.amountCents], ["", "confirmed", "SUMMER20", 250]);
  assert.equal((await Promo.usedCodes(ctx)).length, 1);
});

// ── The last use ────────────────────────────────────────────────────────────────────────────────────────────────
test("CONCURRENCY: two requests for the last use of a code, repeated 100 times: exactly one wins every time", async () => {
  const ctx = mk();
  const p = await product(ctx);
  for (let round = 0; round < 100; round++) {
    await code(ctx, { code: `LAST${round}`, maxUses: 1 });
    const [a, b] = [await cartWith(ctx, [{ product: p, qty: 1 }]), await cartWith(ctx, [{ product: p, qty: 1 }])];
    const res = await Promise.all([C.applyPromo(ctx, a, `last${round}`, { ip: `a${round}` }), C.applyPromo(ctx, b, `last${round}`, { ip: `b${round}` })]);
    assert.equal(res.filter((r) => r.ok).length, 1, `round ${round}: ${JSON.stringify(res)}`);
    assert.equal(res.filter((r) => !r.ok && r.reason === "promo" && r.detail === "exhausted").length, 1);
    const mine = uses(ctx).filter((u) => u.code === `LAST${round}` && u.state === "reserved");
    assert.equal(mine.length, 1, "the loser took its own document back");
  }
});

test("CONCURRENCY: six carts, three uses left: exactly three win, and a payment already taken is never pushed out", async () => {
  const ctx = mk();
  const p = await product(ctx);
  for (let round = 0; round < 40; round++) {
    await code(ctx, { code: `TRIO${round}`, maxUses: 3 });
    const tokens = [];
    for (let i = 0; i < 6; i++) tokens.push(await cartWith(ctx, [{ product: p, qty: 1 }]));
    const res = await Promise.all(tokens.map((t, i) => C.applyPromo(ctx, t, `trio${round}`, { ip: `x${round}-${i}` })));
    assert.equal(res.filter((r) => r.ok).length, 3, `round ${round}`);
  }
  // A confirmed use counts first even when the reservations before it fill the code.
  const rows = [{ id: "1", data: { state: "reserved", expiresAt: Date.now() + 1000 } }, { id: "2", data: { state: "reserved", expiresAt: Date.now() + 1000 } }, { id: "3", data: { state: "confirmed" } }];
  assert.deepEqual([...Promo.accepted(rows, { maxUses: 2 }, Date.now()).ok].sort(), ["1", "3"]);
});

test("CONCURRENCY: two checkouts by the same person for a one-use-per-person code: exactly one gets the discount", async () => {
  const ctx = mk();
  const p = await product(ctx);
  for (let round = 0; round < 30; round++) {
    await code(ctx, { code: `PERS${round}`, perPerson: true });
    const email = `etoile_nord${round}@example.org`;
    const tokens = [await cartWith(ctx, [{ product: p, qty: 1 }]), await cartWith(ctx, [{ product: p, qty: 1 }])];
    for (const t of tokens) assert.ok((await C.applyPromo(ctx, t, `pers${round}`, { ip: `p${round}` })).ok);
    const res = await Promise.all(tokens.map((t) => O.checkout(ctx, t, form(email), Date.now())));
    assert.equal(res.filter((r) => r.ok).length, 1, `round ${round}: ${JSON.stringify(res)}`);
  }
});

test("a code that has no limit takes no lock and counts no one out: a hundred carts, all accepted", async () => {
  const ctx = mk();
  const p = await product(ctx);
  await code(ctx, { code: "FREE10", valueBp: 1000 });
  const tokens = [];
  for (let i = 0; i < 100; i++) tokens.push(await cartWith(ctx, [{ product: p, qty: 1 }]));
  const res = await Promise.all(tokens.map((t, i) => C.applyPromo(ctx, t, "free10", { ip: `f${i}` })));
  assert.equal(res.filter((r) => r.ok).length, 100);
});
