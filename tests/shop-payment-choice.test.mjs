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
  assert.deepEqual([step.state, step.reason, step.primary], ["degraded", "The shop is closed: choose a payment method.", { label: "Choose the payment method", href: "?payment=1" }], "the only step left: the reason in plain words and the way to the choice");
});

test("the choice: one field with the ready modules only, nothing pre-selected; the shop opens on the chosen module and every call names it", async () => {
  const ctx = mk({ ready: { north: true, south: false } });
  await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "0" }).value);
  const p = await product(ctx);
  let dlg = (await panel(ctx, { payment: "1" })).find((b) => b.type === "adminForm");
  assert.deepEqual(dlg.fields.map((f) => [f.name, f.kind, f.value, f.required]), [["provider", "segmented", "", true]], "one field, and even a single module ready is not chosen for the seller");
  assert.deepEqual(dlg.fields[0].options, [{ value: NORTH, label: "North pay, test mode" }], "a module that is not ready is not offered");
  assert.deepEqual(adminPageErgonomicsProblems([dlg]), []);
  assert.deepEqual(Object.keys((await def.adminActions.savePayment.run(ctx, { provider: SOUTH })).errors), ["provider"], "a module that is not ready cannot be chosen");
  assert.deepEqual(Object.keys((await def.adminActions.savePayment.run(ctx, {})).errors), ["provider"], "an empty choice is an error under the field");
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
  assert.deepEqual([card(blocks, "payment").state, card(blocks, "payment").summary, card(blocks, "payment").edit], ["configured", "South pay, test mode", { href: "?payment=1", label: "Change" }], "the choice: one line and « Change »");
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

test("the chosen module stops being ready: the shop closes, the card says Degraded with the way to fix it, and « Change » when another module is ready", async () => {
  const ctx = mk({ choose: NORTH });
  assert.equal(await St.openState(ctx), "open");
  ctx.ready.north = false;
  St.forget(ctx);
  let c = card(await panel(ctx), "step-payment");
  assert.equal(await St.openState(ctx), "notSetUp", "closed: the choice is not replaced by another module");
  assert.deepEqual([c.state, c.summary, c.reason, c.primary.href, c.edit], ["degraded", "North pay", "The chosen payment method is not ready.", `/admin/instances/${NORTH}`, { href: "?payment=1", label: "Change" }]);
  ctx.ready.south = false;
  c = card(await panel(ctx), "step-payment");
  assert.equal(c.edit.href, `/admin/instances/${NORTH}`, "no other module ready: no empty choice window");
  assert.deepEqual(adminPageErgonomicsProblems(await panel(ctx)), []);
});

test("update of a shop set up before the choice existed: one module ready, nothing chosen; the shop asks once, then stays open", async () => {
  // The state an older version left: details and legal pages done, a module ready, no « payment » row.
  const ctx = mk({ ready: { north: true, south: false } });
  assert.equal(await ctx.api.store.getByKey("config", "payment"), null);
  assert.equal(await St.openState(ctx), "notSetUp", "closed until the seller chooses");
  const steps = (await panel(ctx)).filter((b) => b.type === "connection" && b.id.startsWith("step-")).map((b) => [b.id, b.state]);
  assert.deepEqual(steps, [["step-seller", "configured"], ["step-payment", "degraded"], ["step-legal", "configured"]], "only the choice is asked: the shop that worked before is Degraded, with the reason");
  assert.ok((await def.adminActions.savePayment.run(ctx, { provider: NORTH })).ok);
  assert.equal(await St.openState(ctx), "open");
  const again = mk({ ready: { north: true, south: false }, store: ctx.api.store });
  assert.equal(await St.openState(again), "open", "the choice is kept: it is asked once");
});

test("texts of the choice: EN and FR, short, no colon, no provider name; the shop code names no provider", () => {
  for (const k of ["step_payment", "choosePayment", "changePayment", "savePayment", "fPaymentMethod", "paymentPick", "errPaymentChoose", "stepReason_paymentChoose", "stepReason_paymentChosenNotReady"]) {
    for (const l of [en, fr]) { assert.ok(l[k] && l[k].length <= 60, k); assert.ok(!/:/.test(l[k]), k); assert.doesNotMatch(l[k], /mollie|sumup/i, k); }
  }
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith(".mjs"))) assert.doesNotMatch(fs.readFileSync(`${DIR}/${f}`, "utf8").replace(/^\s*\/\/.*$/gm, ""), /mollie|sumup/i, f);
});
