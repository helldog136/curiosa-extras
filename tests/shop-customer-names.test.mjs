// Shop (beta) 0.3.0, lot S1b: the customer gives a first name and a last name, apart, on one path for everyone. The shop tells the payment module
// `customer: { firstName, lastName, country }` (contract `payment.provider` v1, optional field) and nothing else. An order placed before 0.3.0 keeps its one name.
// A customer whose order can no longer be paid online reads why and what to do. Two invented payment modules ("North pay", "South pay"); all data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop, TERMS_ID } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems } from "./helpers/ergonomics.mjs";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const en = readJson("locales/en.json"), fr = readJson("locales/fr.json");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const P = await import("../modules/shop/payments.mjs");
const St = await import("../modules/shop/state.mjs");
const Ship = await import("../modules/shop/shipping.mjs");
const X = await import("../modules/shop/export.mjs");
const Ret = await import("../modules/shop/retention.mjs");

const NORTH = "id-north", SOUTH = "id-south";
let n = 0;
/** A set-up shop with two payment modules; `ctx.pages` keeps every createCheckout argument each module received. */
function mk({ ready = { north: true, south: true }, choose = NORTH, seller = true, locale = "en", problems = {} } = {}) {
  const pages = { north: [], south: [] };
  const methods = (name, label) => ({
    describe: () => ({ ready: ready[name] === true, name: label, mode: "test", problems: ready[name] === true ? [] : (problems[name] ?? []) }),
    createCheckout: (a) => { pages[name].push(a); return { ok: true, providerRef: `${name}_${pages[name].length}`, checkoutUrl: `https://pay.example.org/${name}/${pages[name].length}`, expiresAt: null }; },
    getStatus: () => ({ ok: true, state: "failed", amount: 0, currency: "EUR" }),
  });
  const ctx = fakeCtx({ mailConfigured: true, key: `cn${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings: {}, site: { name: "Atelier", tagline: "", logo: null },
    serviceInstances: { "payment.provider": [{ instance: "north", name: "North pay", methods: methods("north", "North pay") }, { instance: "south", name: "South pay", methods: methods("south", "South pay") }] } });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx, { seller, payment: false, choose });
  ctx.instance.id = `cnid${n}`;
  ctx.can = () => true;
  Object.assign(ctx, { pages, ready });
  return ctx;
}
async function product(ctx) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "9", published: "on" });
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
const zones = (ctx) => Ship.saveConfig(ctx, Ship.normaliseConfig("zones", { homeCountry: "BE", price_home: "5", price_europe: "8", price_world: "" }).value);
const flat = (ctx) => Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "0" }).value);
const who = { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium", terms: TERMS_ID };
let ip = 0;
const post = (route, fields, cookie) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return new Request(`https://example.test/m/x/${route}`, { method: "POST", body: f, headers: { "x-forwarded-for": `198.51.100.${(++ip % 250) + 1}`, accept: "application/json", ...(cookie ? { cookie } : {}) } });
};
const cookieOf = (res) => `shop_cart=${/shop_cart=([a-z2-7]{32})/.exec(res.headers.get("set-cookie"))[1]}`;
/** Through the public routes, as the page script does. */
async function buyRoute(ctx, p, form) {
  const add = await def.routes.add(post("add", { productId: p.id, variantId: p.variants[0].id, qty: "1" }), ctx);
  if (add.status !== 200) return add;   // closed: nothing is reserved
  return def.routes.checkout(post("checkout", form, cookieOf(add)), ctx);
}
/** Through the functions, to keep the tracking token. */
async function buy(ctx, p, form = who) {
  const c = await C.addToCart(ctx, null, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now());
  const provider = await P.chosenProvider(ctx);
  const r = await O.checkout(ctx, c.token, form, Date.now(), { holdMs: P.holdFor(ctx, provider) });
  assert.equal(r.ok, true, JSON.stringify(r));
  await P.startPayment(ctx, r.order, r.token, provider);
  return r;
}
const trackHtml = async (ctx, token) => (await def.page(ctx, { segments: ["track", token] })).blocks[0].html;
const card = (blocks, id) => blocks.find((b) => b.type === "connection" && b.id === id);

test("the payment module receives the first name, the last name and the delivery country chosen in the cart, and nothing else", async () => {
  const ctx = mk();
  await zones(ctx);
  const res = await buyRoute(ctx, await product(ctx), { ...who, country: "BE" });
  assert.equal(res.status, 200, JSON.stringify(await res.clone().json()));
  assert.equal(ctx.pages.north.length, 1);
  assert.deepEqual(ctx.pages.north[0].customer, { firstName: "Camille", lastName: "Lune", country: "BE" });
  assert.doesNotMatch(JSON.stringify(ctx.pages.north[0]), /camille@example|Example street|Brussels/, "no e-mail address, no street sent");
  const o = (await D.listOrders(ctx))[0];
  assert.deepEqual([o.customer.firstName, o.customer.lastName, o.customer.name], ["Camille", "Lune", "Camille Lune"], "stored apart, and joined for every place that shows one name");
  // Another payment page for the same order carries the same three fields.
  await P.refreshOrder(ctx, await D.getOrder(ctx, o.id));
  await P.startPayment(ctx, await D.getOrder(ctx, o.id), "a".repeat(32), await P.retryProvider(ctx, await D.getOrder(ctx, o.id)));
  assert.deepEqual(ctx.pages.north[1].customer, { firstName: "Camille", lastName: "Lune", country: "BE" });
});

test("a shop that asks no country (one price for everyone) sends the two names only: no country is guessed", async () => {
  const ctx = mk();
  await flat(ctx);
  const res = await buyRoute(ctx, await product(ctx), { ...who, country: "FR" });
  assert.equal(res.status, 200);
  assert.deepEqual(ctx.pages.north[0].customer, { firstName: "Camille", lastName: "Lune" });
});

test("the checkout asks the first name and the last name on one path: each missing part is an error under its field, with an example", async () => {
  const ctx = mk();
  await flat(ctx);
  const p = await product(ctx);
  const res = await buyRoute(ctx, p, { ...who, firstName: " ", lastName: "" });
  assert.equal(res.status, 400);
  assert.deepEqual(Object.keys((await res.json()).errors).sort(), ["firstName", "lastName"]);
  for (const l of [en, fr]) for (const k of ["errFirstName", "errLastName"]) assert.match(l[k], /Camille|Lune/, `${k}: an example with an invented name`);
  const src = fs.readFileSync(`${DIR}/scripts/shop.js`, "utf8");
  assert.match(src, /\["firstName", "text", T\.firstName, "given-name"\], \["lastName", "text", T\.lastName, "family-name"\]/, "the browser fills the two fields");
  assert.doesNotMatch(src, /T\.name\b/, "no single name field left");
  const html = (await def.page(ctx, {})).blocks[0].html;
  const t = JSON.parse(/data-t="([^"]*)"/.exec(html)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
  assert.deepEqual([t.firstName, t.lastName, t.errFirstName, t.errLastName], [en.fFirstName, en.fLastName, en.errFirstName, en.errLastName]);
});

test("an order placed before 0.3.0 keeps its one name: list, window, saving, e-mail, export, another payment page and erasure all work", async () => {
  const ctx = mk();
  await flat(ctx);
  const r = await buy(ctx, await product(ctx));
  const o = await D.getOrder(ctx, r.orderId);
  o.customer = { name: "Camille Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium" };   // the shape an older version wrote
  await D.saveOrder(ctx, o);
  const list = (await def.adminPanel(ctx, { query: {} })).find((x) => x.type === "table" && x.columns[0] === "Order");
  assert.match(list.rows[0][0].title, /Camille Lune/);
  const blocks = await def.adminPanel(ctx, { query: { order: o.id } });
  const f = blocks.find((b) => b.type === "adminForm");
  assert.deepEqual(f.fields.filter((x) => x.folded).map((x) => x.name).slice(0, 2), ["name", "email"], "the one name, as it was written: never split by a guess");
  assert.equal(f.fields.find((x) => x.name === "name").value, "Camille Lune");
  assert.deepEqual(adminPageErgonomicsProblems(blocks), []);
  assert.equal((await def.adminActions.saveOrder.run(ctx, { id: o.id, details: "1", name: "", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium" })).errors.name, en.errName);
  assert.ok((await def.adminActions.saveOrder.run(ctx, { id: o.id, details: "1", name: "Camille Lune-Etoile", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium" })).ok);
  const saved = await D.getOrder(ctx, o.id);
  assert.deepEqual(saved.customer, { name: "Camille Lune-Etoile", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium" });
  const M = await import("../modules/shop/mail.mjs");
  assert.equal((await M.customerMail(ctx, saved, "paid")).ok, true);
  assert.match(ctx.api.store.dump("outbox").find((x) => x.data.kind === "paid").data.text, /Hello Camille Lune-Etoile,/);
  const data = JSON.stringify(await X.customerData(ctx, o.id));
  assert.match(data, /"name":"Camille Lune-Etoile"/); assert.doesNotMatch(data, /firstName/);
  assert.equal(P.customerFor(saved), null, "nothing to split: no customer details are sent");
  await P.refreshOrder(ctx, saved);
  const before = ctx.pages.north.length;
  assert.equal((await P.startPayment(ctx, await D.getOrder(ctx, o.id), r.token, await P.retryProvider(ctx, saved))).ok, true, "another payment page still opens");
  assert.equal(ctx.pages.north.length, before + 1);
  assert.equal("customer" in ctx.pages.north.at(-1), false);
});

test("erasing the customer's data takes the first name and the last name too", async () => {
  const ctx = mk();
  await flat(ctx);
  const r = await buy(ctx, await product(ctx));
  await O.setState(ctx, r.orderId, "cancelled");
  assert.equal((await Ret.erase(ctx, r.orderId, { manual: true })).ok, true);
  const c = (await D.getOrder(ctx, r.orderId)).customer;
  assert.doesNotMatch(JSON.stringify(c), /Camille|Lune/);
  assert.equal(c.firstName, undefined); assert.equal(c.lastName, undefined);
});

test("the module an order started with is no longer ready: the customer reads that online payment is unavailable and what to do, once", async () => {
  const ctx = mk();
  await flat(ctx);
  const r = await buy(ctx, await product(ctx));
  await P.refreshOrder(ctx, await D.getOrder(ctx, r.orderId));   // the first page failed
  assert.ok((await def.adminActions.savePayment.run(ctx, { provider: SOUTH })).ok, "the seller moved to another module");
  ctx.ready.north = false; St.forget(ctx);
  assert.equal(await St.openState(ctx), "open");
  for (let i = 0; i < 2; i++) assert.equal((await def.routes.pay(post("pay", { t: r.token }), ctx)).status, 303);
  const o = await D.getOrder(ctx, r.orderId);
  assert.equal(o.history.filter((h) => h.s === "payment_unavailable").length, 1, "a second try in a row adds nothing");
  assert.deepEqual([ctx.pages.north.length, ctx.pages.south.length], [1, 0], "the order never moves to another module");
  const html = await trackHtml(ctx, r.token);
  assert.ok(html.includes(en.payUnavailable.replace(/'/g, "&#39;")), "the reason, in the customer's words");
  assert.ok(!html.includes(en.payFailed), "not the sentence of a payment that simply failed");
  assert.match(html, /mailto:contact@example\.org/, "the way to reach the shop");
  assert.match(html, /Try again/);
  const frCtx = mk({ locale: "fr" }); frCtx.api.store = ctx.api.store; frCtx.instance = ctx.instance;
  assert.ok((await trackHtml(frCtx, r.token)).includes(fr.payUnavailable.replace(/'/g, "&#39;")));
  for (const l of [en, fr]) assert.doesNotMatch(l.payUnavailable, /module|provider|prestataire|no_provider|!/i, "no jargon");
});

test("the chosen module is not ready: the Degraded card says WHY when the module gives a word the shop knows, else the general reason", async () => {
  for (const [problems, key] of [[["not_live"], "stepReason_paymentNotReady_trial"], [["no_key"], "stepReason_paymentNotReady_code"], [["bad_merchant"], "stepReason_paymentNotReady_codeRefused"], [["site_private"], "stepReason_paymentNotReady_private"], [["something_new"], "stepReason_paymentChosenNotReady"], [[], "stepReason_paymentChosenNotReady"]]) {
    const ctx = mk({ problems: { north: problems } });
    ctx.ready.north = false; St.forget(ctx);
    const c = card(await def.adminPanel(ctx, { query: {} }), "step-payment");
    assert.deepEqual([c.state, c.reason], ["degraded", en[key]], problems.join());
    assert.deepEqual(adminPageErgonomicsProblems(await def.adminPanel(ctx, { query: {} })), []);
  }
  for (const l of [en, fr]) for (const k of Object.keys(en).filter((x) => x.startsWith("stepReason_"))) assert.ok(l[k].length <= 60, `${k}: ${l[k].length} characters (60 at most, R11)`);
  for (const l of [en, fr]) for (const k of Object.keys(en).filter((x) => x.startsWith("stepReason_paymentNotReady_"))) { assert.match(l[k], /(The shop is closed|La boutique est fermée)\.$/, k); assert.doesNotMatch(l[k], /mollie|sumup|clé|key\b|jeton|token/i, k); }
});

test("a chosen module that is uninstalled is no choice any more: Not configured, « no payment method is chosen »", async () => {
  const ctx = mk({ choose: "id-gone" });
  const c = card(await def.adminPanel(ctx, { query: {} }), "step-payment");
  assert.deepEqual([c.state, c.reason, c.primary.href], ["notConfigured", en.stepReason_paymentChoose, "?payment=1"]);
  assert.equal(await St.openState(ctx), "notSetUp");
});

test("without a delivery country (one price, pickup only) the shipping section says, in one line, that some payments may not be offered; with zones it says nothing", async () => {
  const line = (blocks) => blocks.filter((b) => b.type === "markdown" && b.text === en.shipNoCountryPayment).length;
  const ctx = mk();
  assert.equal(line(await def.adminPanel(ctx, { query: {} })), 1, "pickup only (the default)");
  await flat(ctx);
  assert.equal(line(await def.adminPanel(ctx, { query: {} })), 1, "one price for everyone");
  await zones(ctx);
  assert.equal(line(await def.adminPanel(ctx, { query: {} })), 0, "the cart asks a country: nothing to say");
  assert.equal(en.shipNoCountryPayment, "Without a country, some payments may not be offered.");
  assert.equal(fr.shipNoCountryPayment, "Sans pays, certains paiements peuvent être écartés.");
  // The line is shown whatever payment module is chosen, and the shop does not know which: it must be true for a module that keeps every method
  // (a hosted page that offers its own methods, country or not). So: « some », never « only » / « card », never a method or a provider by name.
  for (const l of [en, fr]) {
    const s = l.shipNoCountryPayment;
    assert.ok(s.length <= 60, s); assert.doesNotMatch(s, /:/); assert.doesNotMatch(s, /\n/, "one line");
    assert.doesNotMatch(s, /bancontact|ideal|paypal|apple pay|google pay|sofort|giropay|klarna|mollie|sumup|stripe/i, "no method, no provider named");
    assert.doesNotMatch(s, /\b(only|card|cards|seulement|uniquement|carte|cartes|no payment|aucun paiement)\b/i, "no claim that holds for one module only");
    assert.match(s, /\b(some|certains)\b/i, "says « some », true for every module");
    assert.match(s, /\b(may|peuvent)\b/i, "said as a possibility: a module may drop nothing");
    assert.doesNotMatch(s, /peut-être|perhaps|maybe/i, "no « peut-être » (R33e)");
  }
});

test("the privacy section says what the shop sends to the payment provider: the names, and the country only where the cart asks for it", async () => {
  const Legal = await import("../modules/shop/legal.mjs");
  const ctx = mk();
  const id = await St.readIdentity(ctx) ?? { name: "Atelier Lune Douce", address: "1 Example street, 1000 Brussels", email: "contact@example.org", vatStatus: "franchise", sellerKind: "person" };
  const text = async (l) => Legal.LANGS.includes(l) && ["notice", "terms"].map((d) => Legal.generate(d, l, facts)).join("\n");
  let facts = await Legal.factsOf(ctx, id);
  assert.ok((await text("en")).includes(en.lg_data_payment)); assert.ok((await text("fr")).includes(fr.lg_data_payment));
  await zones(ctx); facts = await Legal.factsOf(ctx, id);
  assert.ok((await text("en")).includes(en.lg_data_payment_country)); assert.ok(!(await text("en")).includes(en.lg_data_payment));
  // Not every payment method passes these on (a card page may need none): the sentence says « depending on the payment method », never an unconditional « we send ».
  for (const [l, cond] of [[en, /^Depending on the payment method, /], [fr, /^Selon le moyen de paiement, /]]) for (const k of ["lg_data_payment", "lg_data_payment_country"]) {
    assert.match(l[k], cond, `${k}: conditional`);
    assert.doesNotMatch(l[k], /mollie|sumup|bancontact|lawyer|juriste|avocat|guarantee|garanti/i, k);
  }
  // The module's privacy text says it too, conditionally.
  const manifest = JSON.parse(fs.readFileSync(`${DIR}/module.json`, "utf8"));
  assert.match(manifest.privacy.en, /Some payment methods get name and country\./); assert.match(manifest.privacy.fr, /Certains paiements reçoivent nom et pays\./);
  assert.ok(manifest.privacy.en.length <= 500 && manifest.privacy.fr.length <= 500);
});

test("update 0.1.0 → 0.2.1 → 0.3.0: the shop is closed only until the choice (never again at 0.3.0), and the orders with one name are kept as they were", async () => {
  // 0.1.0: no « config/payment », an order with one name.
  const ctx = mk({ choose: null, ready: { north: true, south: false } });
  await flat(ctx);
  assert.equal((await buyRoute(ctx, await product(ctx), { ...who, country: "" })).status, 503, "0.2.x and later: no order while nothing is chosen");
  const store = ctx.api.store;
  await store.add("orders", { number: "N-261101-1000", state: "paid", provider: "manual", currency: "EUR", lines: [], total: 1250, includedTax: 0, customer: { name: "Camille Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium" }, history: [], paidEventIds: [], payment: null, flag: "", tracking: "", privateNote: "" }, { key: "old-order" });
  const before = JSON.stringify(store.dump("orders"));
  assert.equal(await St.openState(ctx), "notSetUp", "after the update: closed until the choice");
  assert.ok((await def.adminActions.savePayment.run(ctx, { provider: NORTH })).ok);
  assert.equal(await St.openState(ctx), "open");
  // 0.3.0 reads the same store: the choice is kept, the shop stays open, the old order is untouched and shown with its one name.
  const next = mk({ choose: null, ready: { north: true, south: false } }); next.api.store = store; next.instance = ctx.instance;
  assert.equal(await St.openState(next), "open", "0.3.0 does not close the shop again");
  assert.equal(JSON.stringify(store.dump("orders")), before, "nothing rewritten");
  const list = (await def.adminPanel(next, { query: {} })).find((x) => x.type === "table" && x.columns[0] === "Order");
  assert.ok(list.rows.some((row) => /Camille Lune/.test(row[0].title)));
  const res = await buyRoute(next, await product(next), { ...who, country: "" });
  assert.equal(res.status, 200, "a new order with first name and last name");
  assert.deepEqual(next.pages.north.at(-1).customer, { firstName: "Camille", lastName: "Lune" });
});

test("texts: EN and FR at parity, labels short without colon, polite and neutral, invented names only", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  for (const k of ["fFirstName", "fLastName", "fCustomerFirstName", "fCustomerLastName"]) for (const l of [en, fr]) { assert.ok(l[k].length <= 60, k); assert.ok(!/:\s*$/.test(l[k]), k); }
  assert.equal(en.fName, undefined, "the single name field is gone from the checkout");
  for (const l of [en, fr]) for (const k of ["errFirstName", "errLastName", "payUnavailable", "shipNoCountryPayment"]) assert.ok(l[k].split(/[.:]\s/).every((s) => s.split(/\s+/).length <= 20), k);
});
