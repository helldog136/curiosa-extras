// Shop money: the pure pricing function, its shared vectors, its equality with the checkout total it replaced, and the dormant cost and margin fields of a product.
// Invented data only. Everything is integer cents.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { LEGAL_SEED, TERMS_ID } from "./helpers/shopOpen.mjs";

const { priceOrder } = await import("../modules/shop/money.mjs");
const L = await import("../modules/shop/lib.mjs");
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const Ship = await import("../modules/shop/shipping.mjs");
const en = JSON.parse(fs.readFileSync(new URL("../modules/shop/locales/en.json", import.meta.url), "utf8"));
const vectors = JSON.parse(fs.readFileSync(new URL("./fixtures/shop-price-vectors.json", import.meta.url), "utf8"));

/** A small repeatable random source (no dependency, same carts on every run). */
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }
const pick = (r, list) => list[Math.floor(r() * list.length)];
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

test("the shared vectors: at least 40 cases, each answered exactly, and the refused inputs throw", () => {
  const ok = vectors.cases.filter((c) => !c.throws), bad = vectors.cases.filter((c) => c.throws);
  assert.ok(vectors.cases.length >= 40 && ok.length >= 40, `${vectors.cases.length} cases`);
  assert.ok(bad.length >= 5);
  assert.equal(new Set(vectors.cases.map((c) => c.name)).size, vectors.cases.length, "every case has its own name");
  for (const c of ok) assert.deepEqual(priceOrder(c.lines, c.promo, c.shipping), c.expect, c.name);
  for (const c of bad) assert.throws(() => priceOrder(c.lines, c.promo, c.shipping), RangeError, c.name);
});

/** What checkout computed before priceOrder existed: copied here on purpose, so the comparison does not depend on the new code. */
function oldTotals(lines, ship) {
  let total = 0, tax = 0;
  const out = lines.map((l) => { const sum = l.unit * l.qty, lineTax = L.includedTax(sum, l.taxRate ?? 0); total += sum; tax += lineTax; return { sum, includedTax: lineTax }; });
  total += ship.price; tax += ship.tax;
  return { lines: out, total, tax };
}
test("with no promo, priceOrder gives exactly the old checkout totals on 3000 generated carts", () => {
  const r = rng(7);
  for (let i = 0; i < 3000; i++) {
    const lines = Array.from({ length: int(r, 0, 20) }, () => ({ unit: int(r, 1, r() < 0.1 ? L.LIMITS.maxPrice : 20_000), qty: int(r, 1, L.LIMITS.maxPerLine), taxRate: pick(r, [0, 0, 600, 1200, 2100, 2500, int(r, 0, 10_000)]) }));
    const price = r() < 0.4 ? 0 : int(r, 1, 5000);
    const ship = { price, tax: L.includedTax(price, pick(r, [0, 2100, 600])) };
    const was = oldTotals(lines, ship);
    const now = priceOrder(lines.map((l, k) => ({ productId: `p${k}`, unitCents: l.unit, qty: l.qty, taxRate: l.taxRate })), null, { priceCents: ship.price, includedTaxCents: ship.tax });
    assert.deepEqual(now.lines.map((l) => ({ sum: l.sumCents, includedTax: l.includedTaxCents })), was.lines, `cart ${i}`);
    assert.equal(now.totalCents, was.total, `cart ${i}`);
    assert.equal(now.includedTaxCents, was.tax, `cart ${i}`);
    assert.ok(now.lines.every((l) => l.discountCents === 0) && now.discountCents === 0);
  }
});

let n = 0;
function mk() {
  const ctx = fakeCtx({ key: `sm${++n}`, basePath: "shop", moduleId: "shop", locale: "en", defaultLocale: "en", locales: ["en", "fr"], messages: en, settings: {} });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed(LEGAL_SEED);   // the terms of sale are published: an order needs them
  ctx.instance.id = `inst${n}`;
  ctx.can = () => true;
  return ctx;
}
const SHIPS = [["none", {}], ["flat", { flat: "4.50", taxRate: "21" }], ["flat", { flat: "0" }], ["zones", { homeCountry: "BE", price_home: "5.00", price_europe: "9.90", price_world: "15.00", taxRate: "6" }]];
test("through the real checkout: the stored order has the same total, tax and line sums as the old computation, on 60 generated carts", async () => {
  const r = rng(11);
  for (let i = 0; i < 60; i++) {
    const ctx = mk();
    const [mode, vals] = pick(r, SHIPS);
    const cfg = Ship.normaliseConfig(mode, vals).value;
    await Ship.saveConfig(ctx, cfg);
    const country = pick(r, ["BE", "FR", "US"]);
    const wanted = [];
    let token = null;
    for (let k = 0; k < int(r, 1, 4); k++) {
      const pr = D.normaliseProduct({ title: `Plush ${k}`, price: `${int(r, 1, 300)}.${String(int(r, 0, 99)).padStart(2, "0")}`, stockMode: "unlimited", published: "on", taxRate: pick(r, ["", "0", "6", "21", "12.5"]) });
      assert.ok(pr.value, JSON.stringify(pr.errors));
      const p = await D.getProduct(ctx, await D.saveProduct(ctx, null, pr.value));
      const qty = int(r, 1, 3);
      const c = await C.addToCart(ctx, token, { productId: p.id, variantId: "v1", qty }, Date.now());
      assert.ok(c.token, JSON.stringify(c)); token = c.token;
      wanted.push({ unit: p.variants[0].price, qty, taxRate: p.taxRate ?? 0 });
    }
    const res = await O.checkout(ctx, token, { firstName: "Camille", lastName: "Lune", email: `camille${i}@example.org`, address: "1 Example street, 1000 Brussels, Belgium", country, terms: TERMS_ID }, Date.now());
    assert.ok(res.ok, JSON.stringify(res));
    const q = Ship.quote(cfg, country);
    const was = oldTotals(wanted, q);
    const o = await D.getOrder(ctx, res.orderId);
    assert.equal(o.total, was.total, `cart ${i}`);
    assert.equal(o.includedTax, was.tax, `cart ${i}`);
    assert.deepEqual(o.lines.map((l) => ({ sum: l.sum, includedTax: l.includedTax })), was.lines, `cart ${i}`);
    assert.deepEqual(o.shipping.price, q.price);
  }
});

test("with a promo: the discount is rounded down, never above the targeted lines, never negative, and the lines add up to it (3000 generated carts)", () => {
  const r = rng(23);
  for (let i = 0; i < 3000; i++) {
    const lines = Array.from({ length: int(r, 1, 8) }, (_, k) => ({ productId: `p${int(r, 0, 5)}`, unitCents: int(r, 1, 30_000), qty: int(r, 1, 5), taxRate: pick(r, [0, 600, 2100]) }));
    const productIds = r() < 0.5 ? null : Array.from({ length: int(r, 0, 3) }, () => `p${int(r, 0, 5)}`);
    const promo = r() < 0.5 ? { kind: "percent", valueBp: pick(r, [0, 1, 500, 3333, 10_000, int(r, 0, 10_000)]), productIds } : { kind: "fixed", cents: pick(r, [0, 1, 999, 1_000_000, int(r, 0, 200_000)]), productIds };
    if (r() < 0.3) promo.minOrderCents = int(r, 0, 100_000);
    const shipping = r() < 0.5 ? null : { priceCents: int(r, 0, 2000), includedTaxCents: int(r, 0, 300) };
    const out = priceOrder(lines, promo, shipping);
    const targeted = lines.filter((l) => productIds == null || productIds.includes(l.productId)).reduce((s, l) => s + l.unitCents * l.qty, 0);
    const subtotal = lines.reduce((s, l) => s + l.unitCents * l.qty, 0);
    assert.ok(out.discountCents >= 0 && out.discountCents <= targeted, `cart ${i}`);
    assert.ok(out.totalCents >= 0, `cart ${i}`);
    assert.equal(out.totalCents, subtotal - out.discountCents + (shipping?.priceCents ?? 0), `cart ${i}`);
    assert.equal(out.lines.reduce((s, l) => s + l.discountCents, 0), out.discountCents, `cart ${i}: the lines add up to the discount`);
    out.lines.forEach((l, k) => { assert.ok(l.discountCents >= 0 && l.discountCents <= l.sumCents, `cart ${i} line ${k}`); if (productIds && !productIds.includes(lines[k].productId)) assert.equal(l.discountCents, 0); });
    if (promo.minOrderCents && subtotal < promo.minOrderCents) assert.equal(out.discountCents, 0);
    else if (promo.kind === "percent") assert.equal(out.discountCents, Math.floor((targeted * promo.valueBp) / 10_000), `cart ${i}: rounded down`);
    else assert.equal(out.discountCents, Math.min(promo.cents, targeted));
  }
});

test("pricing never reads a price from the browser: a product's stored price is the only source, and the cart line carries ids and a quantity only", async () => {
  const ctx = mk();
  const pr = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "unlimited", published: "on" });
  const p = await D.getProduct(ctx, await D.saveProduct(ctx, null, pr.value));
  const c = await C.addToCart(ctx, null, { productId: p.id, variantId: "v1", qty: 2, price: 1, unit: 1, total: 1 }, Date.now());
  const res = await O.checkout(ctx, c.token, { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium", terms: TERMS_ID }, Date.now());
  assert.equal((await D.getOrder(ctx, res.orderId)).total, 2500);
});

// ── The dormant cost and margin of a product ────────────────────────────────────────────────────────────────────
test("a new product stores costCents null and marginBp 2000; the values are validated; an old product is read with defaults and never rewritten", async () => {
  const base = { title: "Plush fox", price: "12.50", stockMode: "unlimited", published: "on" };
  const fresh = D.normaliseProduct(base).value;
  assert.equal(fresh.costCents, null); assert.equal(fresh.marginBp, 2000); assert.equal(D.DEFAULT_MARGIN_BP, 2000);
  const set = D.normaliseProduct({ ...base, costCents: "800", marginBp: 3500 }).value;
  assert.deepEqual([set.costCents, set.marginBp], [800, 3500]);
  assert.equal(D.normaliseProduct({ ...base, costCents: "" }).value.costCents, null);
  for (const bad of [{ costCents: -1 }, { costCents: 1.5 }, { costCents: "abc" }, { costCents: 20_000_000 }, { marginBp: -1 }, { marginBp: 10_000 }, { marginBp: 12.5 }, { marginBp: "x" }, { marginBp: null }]) {
    const e = D.normaliseProduct({ ...base, ...bad }).errors;
    assert.ok(e && (e.costCents || e.marginBp), JSON.stringify(bad));
  }
  const ctx = mk();
  const old = { kind: "physical", photos: [], title: "Old plush", description: "", status: "published", taxRate: 0, variants: [{ id: "v1", label: "", price: 900, stockMode: "unlimited", onHand: 0 }] };
  const id = await ctx.api.store.add("products", old);
  const read = await D.getProduct(ctx, id);
  assert.deepEqual([D.costOf(read), D.marginOf(read)], [null, 2000], "missing means the defaults");
  assert.ok(!("costCents" in read) && !("marginBp" in read), "reading adds nothing");
  const again = D.normaliseProduct({ title: "Old plush", price: "9.00", stockMode: "unlimited", published: "on" }, read).value;
  assert.ok(!("costCents" in again) && !("marginBp" in again), "saving an old product from the form does not add them either");
  await D.saveProduct(ctx, id, again);
  assert.deepEqual(Object.keys((await ctx.api.store.get(id)).data).filter((k) => /cost|margin/i.test(k)), []);
  const kept = D.normaliseProduct({ title: "New", price: "9.00", stockMode: "unlimited", published: "on" }, { ...read, costCents: 400, marginBp: 1500 }).value;
  assert.deepEqual([kept.costCents, kept.marginBp], [400, 1500], "values already stored are kept when the form does not mention them");
});
test("cost and margin are dormant in the product window: its form cannot set them, no screen but « Create a product with a workshop » shows the margin, no price uses them", async () => {
  const ctx = mk();
  const { adminActions } = (await import("../modules/shop/index.mjs")).default;
  const r = await adminActions.saveProduct.run(ctx, { title: "Plush fox", price: "12.50", stockMode: "unlimited", published: "on", costCents: "5", marginBp: "9000" });
  assert.ok(!r.error && !r.errors, JSON.stringify(r));
  const row = (await D.listProducts(ctx))[0];
  assert.deepEqual([row.costCents, row.marginBp], [null, 2000], "a forged field of the form is ignored");
  for (const f of ["public.mjs", "cart.mjs", "orders.mjs", "mail.mjs", "routes.mjs", "payments.mjs", "stock.mjs"]) assert.doesNotMatch(fs.readFileSync(new URL(`../modules/shop/${f}`, import.meta.url), "utf8"), /costCents|marginBp|costOf|marginOf/, `${f} does not use them`);
  // N5: the margin is the folded, pre-filled suggestion of « Create a product with a workshop » (netproduct.mjs, keys make*), and nowhere else
  for (const lang of ["en", "fr"]) {
    const texts = Object.entries(JSON.parse(fs.readFileSync(new URL(`../modules/shop/locales/${lang}.json`, import.meta.url), "utf8")));
    const said = texts.filter(([, t]) => /margin|marge/i.test(t)).map(([k]) => k).sort();
    assert.deepEqual(said, ["makeFMargin"], `${lang}: the margin is named only in the window that creates a product with a workshop`);
    assert.doesNotMatch(JSON.stringify(texts), /cost price|cost of goods|prix de revient|coût de revient/i, "no text about the cost (the cost of delivery is not the cost price of a product)");
  }
});
