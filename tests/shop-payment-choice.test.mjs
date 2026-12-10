// Shop (beta): the seller CHOOSES the payment method (lot S1a). Nothing is chosen for them: not the first module ready, not the only one ready.
// Until a choice is saved and that module is ready, the shop is closed. Every call to a payment module names the module (`provider`).
// Two invented payment modules ("North pay", "South pay") stand for any module offering "payment.provider"; the shop code never names a real one. All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop, TERMS_ID } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems } from "./helpers/ergonomics.mjs";
import { FAKE_KEY as SUMUP_KEY, FAKE_MERCHANT as SUMUP_MERCHANT } from "./helpers/fakeSumup.mjs";
import { TEST_KEY as MOLLIE_KEY } from "./helpers/fakeMollie.mjs";
import * as CoreKit from "./helpers/connectionKit.mjs";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const en = readJson("locales/en.json"), fr = readJson("locales/fr.json");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const P = await import("../modules/shop/payments.mjs");
const St = await import("../modules/shop/state.mjs");
const Ship = await import("../modules/shop/shipping.mjs");

const NORTH = "id-north", SOUTH = "id-south";
let n = 0;
/**
 * A set-up shop (details, legal pages) with two payment modules. `ready`: which of them answer "ready"; `choose`: the id the seller chose (null: nothing chosen,
 * like a shop set up before this version). `ctx.payCalls` lists every call to "payment.provider" with the module it was addressed to.
 */
function mk({ ready = { north: true, south: true }, choose = null, store, locale = "en" } = {}) {
  const pages = { north: [], south: [] };
  const methods = (name, label) => ({
    describe: () => ({ ready: ready[name] === true, name: label, mode: "test" }),
    createCheckout: (a) => { pages[name].push(a); return { ok: true, providerRef: `${name}_${pages[name].length}`, checkoutUrl: `https://pay.example.org/${name}/${pages[name].length}`, expiresAt: null }; },
    getStatus: () => ({ ok: true, state: "failed", amount: 0, currency: "EUR" }),
  });
  const ctx = fakeCtx({ mailConfigured: true, key: `pc${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings: {}, site: { name: "Atelier", tagline: "", logo: null },
    serviceInstances: { "payment.provider": [{ instance: "north", name: "North pay", methods: methods("north", "North pay") }, { instance: "south", name: "South pay", methods: methods("south", "South pay") }] } });
  ctx.api.store = store ?? memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx, { seller: !store, legal: !store, payment: false, choose });
  ctx.instance.id = `pcid${n}`;
  ctx.can = () => true;
  const call = ctx.api.services.call;
  ctx.payCalls = [];
  ctx.api.services.call = (name, method, args, opts) => { if (name === P.PROVIDER) ctx.payCalls.push({ method, provider: opts?.provider }); return call(name, method, args, opts); };
  Object.assign(ctx, { pages, ready });
  return ctx;
}
async function product(ctx) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "9", published: "on" });
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
let ip = 0;
const post = (route, fields, cookie) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return new Request(`https://example.test/m/x/${route}`, { method: "POST", body: f, headers: { "x-forwarded-for": `198.51.100.${(++ip % 250) + 1}`, accept: "application/json", ...(cookie ? { cookie } : {}) } });
};
const cookieOf = (res) => `shop_cart=${/shop_cart=([a-z2-7]{32})/.exec(res.headers.get("set-cookie"))[1]}`;
const customer = { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium", terms: TERMS_ID };
/** The customer adds the product and presses the checkout button, through the public routes. Returns the route's status and answer. */
async function buy(ctx, p, extra = {}) {
  const add = await def.routes.add(post("add", { productId: p.id, variantId: p.variants[0].id, qty: "1" }), ctx);
  if (add.status !== 200) return { status: add.status };
  const res = await def.routes.checkout(post("checkout", { ...customer, ...extra }, cookieOf(add)), ctx);
  return { status: res.status, body: await res.json() };
}
const panel = (ctx, query = {}) => def.adminPanel(ctx, { query });
const card = (blocks, id) => blocks.find((b) => b.type === "connection" && b.id === id);

test("nothing chosen: two modules ready is not a choice; the shop stays closed, no cart, no order, no payment page", async () => {
  const ctx = mk();
  await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "0" }).value);
  const p = await product(ctx);
  const s = await St.setup(ctx, { fresh: true });
  assert.equal(s.providers.length, 2, "both modules are ready");
  assert.deepEqual([s.choice, s.chosen, s.steps.find((x) => x.id === "payment").done, s.opens], ["", null, false, false]);
  assert.equal(await St.openState(ctx), "notSetUp");
  assert.equal((await buy(ctx, p)).status, 503, "closed: nothing is reserved");
  assert.equal(await P.chosenProvider(ctx), null, "no implicit module, not even the first one");
  assert.equal(await ctx.api.store.count("orders"), 0);
  assert.deepEqual([ctx.pages.north.length, ctx.pages.south.length], [0, 0]);
  const step = card(await panel(ctx), "step-payment");
  assert.deepEqual([step.state, step.reason, step.primary], ["notConfigured", "No payment method is chosen. The shop is closed.", { label: "Choose the payment method", href: "?payment=1" }]);
});

test("the choice: one field with the ready modules only, nothing pre-selected; the shop opens on the chosen module and every call names it", async () => {
  const ctx = mk({ ready: { north: true, south: false } });
  await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "0" }).value);
  const p = await product(ctx);
  let dlg = (await panel(ctx, { payment: "1" })).find((b) => b.type === "adminForm");
  assert.deepEqual(dlg.fields.map((f) => [f.name, f.kind, f.value, f.required]), [["provider", "select", "", true]], "one field, and even a single module ready is not chosen for the seller");
  assert.deepEqual(dlg.fields[0].options, [{ value: "", label: "Choose…" }, { value: NORTH, label: "North pay, test mode" }], "the empty entry is selected; a module that is not ready is not offered");
  assert.deepEqual(adminPageErgonomicsProblems([dlg]), []);
  assert.deepEqual(Object.keys((await def.adminActions.savePayment.run(ctx, { provider: SOUTH })).errors), ["provider"], "a module that is not ready cannot be chosen");
  assert.deepEqual((await def.adminActions.savePayment.run(ctx, { provider: "" })).errors, { provider: "Choose a method in the list, for example North pay." }, "« Save » refuses the empty entry, under the field, with what to do and an example");
  assert.deepEqual(Object.keys((await def.adminActions.savePayment.run(ctx, {})).errors), ["provider"], "no value at all: the same error");
  assert.equal(await P.readChoice(ctx), "");
  assert.ok((await def.adminActions.savePayment.run(ctx, { provider: NORTH })).ok);
  assert.equal(await St.openState(ctx), "open");
  dlg = (await panel(ctx, { payment: "1" })).find((b) => b.type === "adminForm");
  assert.equal(dlg.fields[0].value, NORTH, "the window shows the current choice");
  ctx.payCalls.length = 0;
  const r = await buy(ctx, p);
  assert.equal(r.status, 200); assert.equal(r.body.online, true); assert.match(r.body.url, /^https:\/\/pay\.example\.org\/north\//);
  const o = (await D.listOrders(ctx))[0];
  assert.deepEqual([o.payment.providerId, o.payment.providerName], [NORTH, "North pay"]);
  await P.refreshOrder(ctx, o);
  assert.ok(ctx.payCalls.length >= 3, "describe, createCheckout, getStatus");
  for (const c of ctx.payCalls) assert.equal(typeof c.provider === "string" && c.provider.length > 0, true, `${c.method} names the module it is addressed to`);
  assert.ok(ctx.payCalls.filter((c) => c.method !== "describe").every((c) => c.provider === NORTH));
});

test("the browser cannot name another module: a « provider » field in the checkout is ignored", async () => {
  const ctx = mk({ choose: SOUTH });
  await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "0" }).value);
  const r = await buy(ctx, await product(ctx), { provider: NORTH });
  assert.equal(r.status, 200); assert.match(r.body.url, /\/south\//);
  assert.deepEqual([ctx.pages.north.length, ctx.pages.south.length], [0, 1]);
});

test("changing the choice: new orders use the new module; an order already started keeps its own module for another payment page", async () => {
  const ctx = mk({ choose: NORTH });
  await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "0" }).value);
  const p = await product(ctx);
  assert.match((await buy(ctx, p)).body.url, /\/north\//);
  let o = (await D.listOrders(ctx))[0];
  assert.ok((await def.adminActions.savePayment.run(ctx, { provider: SOUTH })).ok);
  const blocks = await panel(ctx);
  assert.deepEqual([card(blocks, "payment").state, card(blocks, "payment").summary, card(blocks, "payment").edit], ["configured", "South pay, test mode", { href: "?payment=1" }], "the choice: one line and ONE button, the core's standard « Edit » (no label of its own)");
  assert.equal(card(blocks, "step-payment"), undefined, "the setup is done: no step card");
  assert.match((await buy(ctx, p)).body.url, /\/south\//, "a new order uses the new choice");
  // The first order's page failed: another page is asked through the public « Try again ». It is asked of the module the order started with.
  o = await D.getOrder(ctx, o.id);
  await P.refreshOrder(ctx, o);
  const before = ctx.pages.north.length;
  const failed = await D.getOrder(ctx, o.id);
  assert.equal(failed.payment.state, "failed");
  assert.deepEqual(await P.retryProvider(ctx, failed), { id: NORTH, name: "North pay", mode: "test" }, "the module the order started with, not the new choice");
  await P.startPayment(ctx, failed, "a".repeat(32), await P.retryProvider(ctx, failed));
  assert.equal(ctx.pages.north.length, before + 1, "the retry stays with North pay");
  assert.equal((await D.getOrder(ctx, o.id)).payment.providerId, NORTH);
});

test("the chosen module stops being ready: the shop closes, the card says Degraded with the reason and the way to fix it, and « Edit » when another module is ready", async () => {
  const ctx = mk({ choose: NORTH });
  assert.equal(await St.openState(ctx), "open");
  const configured = await panel(ctx);
  assert.equal(card(configured, "payment").state, "configured");
  ctx.ready.north = false;
  St.forget(ctx);
  const degraded = await panel(ctx);
  let c = card(degraded, "step-payment");
  assert.equal(await St.openState(ctx), "notSetUp", "closed: the choice is not replaced by another module");
  assert.equal(card(degraded, "payment"), undefined, "one card for the payment, not two");
  assert.deepEqual([c.state, c.summary, c.reason], ["degraded", "North pay", "The chosen module is not ready. The shop is closed."], "Degraded, not Not configured: something was chosen");
  assert.deepEqual(c.primary, { label: "Open North pay", href: `/admin/instances/${NORTH}` }, "the way to fix it: the chosen module's own page");
  assert.deepEqual(c.edit, { href: "?payment=1" }, "and the core's « Edit » to choose another ready module");
  ctx.ready.south = false;
  c = card(await panel(ctx), "step-payment");
  assert.deepEqual([c.state, c.primary.href, c.edit], ["degraded", `/admin/instances/${NORTH}`, { href: `/admin/instances/${NORTH}` }], "no other module ready: no empty choice window; « Edit » leads to the module where the fix is");
  // FR: the same states, in the person's words.
  const fctx = mk({ choose: NORTH, locale: "fr" });
  fctx.ready.north = false;
  const fc = card(await panel(fctx), "step-payment");
  assert.deepEqual([fc.state, fc.reason, fc.primary.label], ["degraded", "Le module choisi n'est pas prêt. La boutique est fermée.", "Ouvrir North pay"]);
  // Nothing chosen at all is NOT Degraded: Not configured, with the reason.
  const none = mk({ ready: { north: false, south: false } });
  const nc = card(await panel(none), "step-payment");
  assert.deepEqual([nc.state, nc.reason, nc.edit, nc.primary.label, nc.rows.map((r) => r.primary.label)], ["notConfigured", "No payment module is ready. The shop is closed.", undefined, "Open North pay", ["Open South pay"]], "every module installed has its way forward");
  for (const [state, blocks] of [["configured", configured], ["degraded", degraded], ["notConfigured", await panel(none)]]) assert.deepEqual(CoreKit.adminPageErgonomicsProblems(blocks, { state }), [], state);
});

test("update 0.1.0 to 0.2.x: a shop set up with the old settings (no « config/payment ») and ONE module ready is closed, says why, reopens on the choice, and loses nothing", async () => {
  // The state 0.1.0 left: details and legal pages done, one module ready, products and orders, and no « payment » row (0.1.0 took the first ready module by itself).
  const old = mk({ choose: NORTH, ready: { north: true, south: false } });
  await Ship.saveConfig(old, Ship.normaliseConfig("flat", { flat: "0" }).value);
  const p = await product(old);
  assert.equal((await buy(old, p)).status, 200, "an order placed before the update");
  const store = old.api.store;
  const row = await store.getByKey("config", "payment");
  await store.remove(row.id);   // the 0.1.0 store has no such row
  const before = { products: store.dump("products"), orders: store.dump("orders"), config: store.dump("config").filter((r) => r.key !== "payment") };
  assert.equal(before.orders.length, 1);
  // The update: the 0.2.x code reads the same store.
  const ctx = mk({ ready: { north: true, south: false }, store });
  assert.equal(await ctx.api.store.getByKey("config", "payment"), null);
  assert.equal(await St.openState(ctx), "notSetUp", "closed until the seller chooses, even with a single module ready");
  assert.equal((await buy(ctx, p)).status, 503, "no new order while closed");
  const blocks = await panel(ctx);
  const steps = blocks.filter((b) => b.type === "connection" && b.id.startsWith("step-")).map((b) => [b.id, b.state]);
  assert.deepEqual(steps, [["step-seller", "configured"], ["step-payment", "notConfigured"], ["step-legal", "configured"]], "only the choice is asked");
  assert.deepEqual([card(blocks, "step-payment").reason, card(blocks, "step-payment").primary.href], ["No payment method is chosen. The shop is closed.", "?payment=1"]);
  assert.equal((await panel(ctx, { payment: "1" })).find((b) => b.type === "adminForm").fields[0].value, "", "the window does not choose the single module for the seller");
  assert.deepEqual({ products: store.dump("products"), orders: store.dump("orders"), config: store.dump("config") }, before, "the update itself writes nothing: products, orders and settings as they were");
  assert.ok((await def.adminActions.savePayment.run(ctx, { provider: NORTH })).ok);
  assert.equal(await St.openState(ctx), "open", "the choice reopens the shop");
  assert.equal((await D.listOrders(ctx)).length, 1, "the order placed before the update is still there");
  assert.deepEqual(store.dump("products"), before.products, "the products too");
  assert.equal((await buy(ctx, p)).status, 200, "and a new order can be placed");
  const again = mk({ ready: { north: true, south: false }, store });
  assert.equal(await St.openState(again), "open", "the choice is kept: it is asked once");
});

/**
 * The real payment modules of this repository behind the same window: SumUp (both codes, real payments on) and Mollie (a test code), each answering « describe » from its
 * own code, with invented codes only (tests/helpers/fakeSumup.mjs, fakeMollie.mjs). Nothing reaches a network: « describe » reads the codes and settings only.
 */
async function realProviders({ sumupReady = true, mollieReady = true, locale = "en" } = {}) {
  const sumSvc = await import("../modules/payment-sumup/service.mjs"), molSvc = await import("../modules/payment-mollie/service.mjs");
  const perms = (id) => readJsonAt(`../modules/${id}/module.json`).permissions;
  const site = "https://shop.example.org";
  const sum = fakeCtx({ key: `ps-sum${++n}`, moduleId: "payment-sumup", permissions: perms("payment-sumup"), secrets: sumupReady ? { sumupAccess: SUMUP_KEY, sumupMerchant: SUMUP_MERCHANT } : {}, siteUrl: site, locale: "en", messages: {} });
  const mol = fakeCtx({ key: `ps-mol${n}`, moduleId: "payment-mollie", permissions: perms("payment-mollie"), secrets: mollieReady ? { mollieCode: MOLLIE_KEY } : {}, siteUrl: site, locale: "en", messages: {} });
  for (const c of [sum, mol]) c.api.store = memStore();
  if (sumupReady) await sumSvc.setLive(sum, true);
  const ctx = fakeCtx({ mailConfigured: true, key: `ps-shop${n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "fr" ? fr : en, settings: {}, siteUrl: site, site: { name: "Atelier", tagline: "", logo: null },
    serviceInstances: { "payment.provider": [
      { instance: "sumup", name: "SumUp", methods: { describe: () => sumSvc.describe(sum) } },
      { instance: "mollie", name: "Mollie", methods: { describe: () => molSvc.describe(mol) } },
    ] } });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx, { payment: false, choose: null });
  ctx.instance.id = `psid${n}`;
  ctx.can = () => true;
  return ctx;
}
const readJsonAt = (rel) => JSON.parse(fs.readFileSync(new URL(rel, import.meta.url), "utf8"));
const choiceField = async (ctx) => (await panel(ctx, { payment: "1" })).find((b) => b.type === "adminForm").fields[0];

test("the window with the real payment modules: one ready or two ready, the empty entry is selected, nothing is chosen, « Save » refuses the empty entry", async () => {
  // One module ready (SumUp): the case of the capture, where the single module was already selected.
  const one = await realProviders({ mollieReady: false });
  let f = await choiceField(one);
  assert.deepEqual([f.kind, f.value, f.required], ["select", "", true], "nothing pre-selected, even with a single module ready");
  assert.deepEqual(f.options, [{ value: "", label: "Choose…" }, { value: "id-sumup", label: "SumUp" }]);
  assert.deepEqual((await def.adminActions.savePayment.run(one, { provider: "" })).errors, { provider: "Choose a method in the list, for example SumUp." });
  assert.equal(await P.readChoice(one), "", "nothing stored");
  assert.equal(await St.openState(one), "notSetUp");
  assert.deepEqual(Object.keys((await def.adminActions.savePayment.run(one, { provider: "id-mollie" })).errors), ["provider"], "the module that is not ready cannot be saved");
  assert.ok((await def.adminActions.savePayment.run(one, { provider: "id-sumup" })).ok);
  assert.equal(await St.openState(one), "open");
  assert.equal((await choiceField(one)).value, "id-sumup", "the window then shows the current choice");
  // Two modules ready (SumUp, Mollie): the same window, both offered, still nothing selected.
  const two = await realProviders();
  f = await choiceField(two);
  assert.deepEqual([f.kind, f.value], ["select", ""]);
  assert.deepEqual(f.options, [{ value: "", label: "Choose…" }, { value: "id-sumup", label: "SumUp" }, { value: "id-mollie", label: "Mollie, test mode" }]);
  assert.deepEqual(adminPageErgonomicsProblems([(await panel(two, { payment: "1" })).find((b) => b.type === "adminForm")]), []);
  assert.deepEqual((await def.adminActions.savePayment.run(two, {})).errors, { provider: "Choose a method in the list, for example SumUp." });
  // The error stays within 60 signs, also with a module in test mode first in the list, in both languages.
  const molFirst = await realProviders({ sumupReady: false });
  const errEn = (await def.adminActions.savePayment.run(molFirst, {})).errors.provider;
  assert.equal(errEn, "Choose a method in the list, for example Mollie.");
  const frCtx = await realProviders({ sumupReady: false, locale: "fr" });
  const errFr = (await def.adminActions.savePayment.run(frCtx, {})).errors.provider;
  assert.equal(errFr, "Choisissez un moyen dans la liste, par exemple Mollie.");
  for (const m of [errEn, errFr, en.errPaymentNoneReady, fr.errPaymentNoneReady]) assert.ok(m.length <= 60, m);
  assert.equal(await St.openState(two), "notSetUp", "two ready modules are not a choice");
  assert.ok((await def.adminActions.savePayment.run(two, { provider: "id-mollie" })).ok);
  assert.equal((await St.setup(two, { fresh: true })).chosen?.id, "id-mollie");
  // None ready any more: the error says where to go first.
  const none = await realProviders({ sumupReady: false, mollieReady: false });
  assert.deepEqual((await def.adminActions.savePayment.run(none, { provider: "" })).errors, { provider: "No payment module is ready. Configure one first." });
});

test("texts of the choice: EN and FR, short, no colon, no provider name; the shop code names no provider", () => {
  for (const k of ["step_payment", "choosePayment", "savePayment", "fPaymentMethod", "paymentPick", "errPaymentChoose", "stepReason_paymentChoose", "stepReason_paymentChosenNotReady", "stepReason_paymentNotReady", "stepReason_paymentNone", "errPaymentNoneReady"]) {
    for (const l of [en, fr]) { assert.ok(l[k] && l[k].length <= 60, k); assert.ok(!/:/.test(l[k]), k); assert.doesNotMatch(l[k], /mollie|sumup/i, k); }
  }
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith(".mjs"))) assert.doesNotMatch(fs.readFileSync(`${DIR}/${f}`, "utf8").replace(/^\s*\/\/.*$/gm, ""), /mollie|sumup/i, f);
});

// R19: a list never truncates its labels. Every fixed option of a list in the shop admin (keys found in the `options:` lines of the admin files, prefixes expanded) stays short, EN and FR.
test("every fixed list option of the shop admin is at most 30 characters, EN and FR", () => {
  const MAX = 30;
  const keys = new Set();
  for (const f of ["admin.mjs", "promoadmin.mjs"]) {
    for (const line of fs.readFileSync(`${DIR}/${f}`, "utf8").split("\n").filter((l) => /[oO]ptions\b.*[:=]/.test(l))) {
      const part = line.slice(line.search(/[oO]ptions\b/));   // only what comes after "options:", never the help or the label of the field itself
      for (const m of part.matchAll(/\bt\("([A-Za-z0-9_]+)"/g)) keys.add(m[1]);
      for (const m of part.matchAll(/\bt\(`([A-Za-z0-9_]*)\$\{/g)) for (const k of Object.keys(en)) if (k.startsWith(m[1]) && m[1]) keys.add(k);
    }
  }
  for (const k of ["paymentPick", "countryPick", "promoAllProducts", "promoKindPercent", "promoKindFixed", "kind_business", "vat_franchise", "state_paid_to_resolve", "refundReason_customer_request"]) assert.ok(keys.has(k), `${k} should be found in an options line`);
  for (const k of keys) for (const [name, l] of [["en", en], ["fr", fr]]) if (typeof l[k] === "string") assert.ok(l[k].length <= MAX, `${name}.${k} is ${l[k].length} characters: « ${l[k]} »`);
});
