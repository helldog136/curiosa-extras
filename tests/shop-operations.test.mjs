// Shop (experimental, not published): the OPERATIONS task (A3): the pause of the shop, the rights, the setup assistant, the order and the banners of the administration page,
// the five notes left by the products task, and the dormant `source` of a product. The access decisions are the core's own (`decideAdminAction`, the real catalogue of rights).
// All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop, TERMS_ID, FAKE_PROVIDER } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems } from "./helpers/ergonomics.mjs";
import { cellText } from "@/core/adminkit/table";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const en = readJson("locales/en.json"), fr = readJson("locales/fr.json"), manifest = readJson("module.json");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const P = await import("../modules/shop/payments.mjs");
const St = await import("../modules/shop/state.mjs");
const M = await import("../modules/shop/mail.mjs");

let n = 0;
/** A shop context with one fake payment module (`calls` lists the payment pages it was asked for). `ready: false`: the module is installed but its code is missing. `chosen: false`: the seller has not chosen it yet. */
function mk({ rights = ["manage", "email.view", "setup"], locale = "en", mailConfigured = true, ready = true, seller = true, legal = true, chosen = true, store } = {}) {
  const calls = [];
  const methods = {
    describe: () => ({ ready, name: "Fake", mode: "test" }),
    createCheckout: (a) => { calls.push(a); return { ok: true, providerRef: `tr_fake${calls.length}x1`, checkoutUrl: `https://pay.example.org/p${calls.length}`, expiresAt: null }; },
    getStatus: () => ({ ok: true, state: "open", amount: 0, currency: "EUR" }),
  };
  const ctx = fakeCtx({ mailConfigured, key: `op${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings: {}, logEvents: manifest.logEvents, site: { name: "Atelier", tagline: "", logo: null }, serviceInstances: { "payment.provider": [{ instance: "fake", name: "Fake", methods }] } });
  ctx.api.store = store ?? memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx, { seller: seller && !store, payment: false, legal: legal && !store, choose: chosen ? FAKE_PROVIDER : null });
  ctx.instance.id = `oid${n}`;
  const set = new Set(rights);
  ctx.can = (r) => set.has(r);
  ctx.paymentPages = calls;
  return ctx;
}
const good = { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium", terms: TERMS_ID };
async function product(ctx, over = {}) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "5", published: "on", ...over });
  assert.ok(r.value, JSON.stringify(r.errors));
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
const blocksOf = (ctx, query = {}) => def.adminPanel(ctx, { query });
const tableOf = (blocks, first) => blocks.filter((b) => b.type === "table").find((b) => b.columns[0] === first);
const headings = (blocks) => blocks.filter((b) => b.type === "heading").map((b) => b.text);
/** The state of the shop is ONE block right after the object sentence: a card with its button (people who manage the shop) or a plain sentence (the others, and a closed shop). */
const stateBlock = (blocks) => blocks[1];
const stateTitle = (blocks) => stateBlock(blocks).title ?? stateBlock(blocks).text;
const stateButtons = (blocks) => (stateBlock(blocks).type === "adminForm" ? [stateBlock(blocks).submitLabel] : []);
/** The labels of the buttons of the setup steps (the main button of a card, one per page or module still to do). */
const stepButtons = (blocks) => blocks.filter((b) => b.type === "connection").flatMap((b) => [b.primary?.label, ...(b.rows ?? []).map((r) => r.primary?.label), b.edit ? "Edit" : undefined]).filter(Boolean);
const problems = (blocks, opts) => adminPageErgonomicsProblems(blocks, opts).map((p) => `${p.rule} ${p.message}`);
let ip = 0;
const post = (route, fields, cookie) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return new Request(`https://example.test/m/x/${route}`, { method: "POST", body: f, headers: { "x-forwarded-for": `203.0.113.${(++ip % 250) + 1}`, accept: "application/json", ...(cookie ? { cookie } : {}) } });
};
const html = async (ctx, segments = []) => (await def.page(ctx, { segments })).blocks[0].html;
/** An order placed the way the checkout route does it, with its payment page asked for. */
async function placed(ctx, p) {
  const c = await C.addToCart(ctx, null, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now());
  const provider = await P.chosenProvider(ctx);
  const r = await O.checkout(ctx, c.token, good, Date.now(), { holdMs: P.holdFor(ctx, provider) });
  assert.equal(r.ok, true, JSON.stringify(r));
  await P.startPayment(ctx, r.order, r.token, provider);
  return r;
}

// ── The pause ───────────────────────────────────────────────────────────────────────────────────────────────────
test("the state of the shop is the first thing on the page: a sentence and ONE control that says what comes next", async () => {
  const ctx = mk();
  let blocks = await blocksOf(ctx);
  assert.deepEqual(blocks.slice(0, 2).map((b) => b.type), ["markdown", "adminForm"], "the object of the page, then the state: before any list, with no scrolling, and no one-line table");
  assert.equal(blocks.indexOf(stateBlock(blocks)) < blocks.findIndex((b) => b.type === "heading"), true);
  assert.match(stateTitle(blocks), /^The shop is open in test mode/, "the test mode is said in the sentence");
  assert.deepEqual(stateButtons(blocks), ["Pause the shop"]);
  assert.equal(stateBlock(blocks).action, "pauseShop"); assert.equal(stateBlock(blocks).danger, undefined, "reversible with one click: not drawn as a danger");
  assert.equal(stateBlock(blocks).submitStyle, "secondary", "visible, but not the main task of the page");
  assert.deepEqual(problems(blocks), []);
  assert.ok((await def.adminActions.pauseShop.run(ctx)).ok);
  blocks = await blocksOf(ctx);
  assert.equal(stateTitle(blocks), "The shop is paused");
  assert.deepEqual(stateButtons(blocks), ["Reopen the shop"]); assert.equal(stateBlock(blocks).action, "reopenShop");
  assert.deepEqual(problems(blocks), []);
  assert.ok((await def.adminActions.reopenShop.run(ctx)).ok);
  assert.deepEqual(stateButtons(await blocksOf(ctx)), ["Pause the shop"]);
});

test("paused: the public page says plainly that the shop is closed, no cart can be filled, no checkout can start, no new payment page is made", async () => {
  const ctx = mk();
  const p = await product(ctx);
  assert.match(await html(ctx), /Plush fox/);
  const first = await def.routes.add(post("add", { productId: p.id, variantId: "v1", qty: "1" }), ctx);
  assert.equal(first.status, 200);
  const cookie = `shop_cart=${/shop_cart=([a-z2-7]{32})/.exec(first.headers.get("set-cookie"))[1]}`;
  const order = await placed(ctx, p);
  assert.equal(ctx.paymentPages.length, 1);
  const o = await D.getOrder(ctx, order.orderId);
  o.payment.state = "failed"; await D.saveOrder(ctx, o);       // the first payment page failed: the customer could ask for another

  assert.ok((await def.adminActions.pauseShop.run(ctx)).ok);
  const page = await def.page(ctx, { segments: [] });
  assert.match(page.blocks[0].html, /The shop is closed\./);
  assert.doesNotMatch(page.blocks[0].html, /sh-add|Add to cart|Plush fox|error|sorry|wrong/i, "a plain sentence: no product, no form, no error");
  assert.equal(page.scripts, undefined, "no script on a closed page");
  const add = await def.routes.add(post("add", { productId: p.id, variantId: "v1", qty: "1" }), ctx);
  assert.equal(add.status, 503); assert.equal((await add.json()).reason, "closed");
  const co = await def.routes.checkout(post("checkout", good, cookie), ctx);
  assert.equal(co.status, 503); assert.equal((await co.json()).reason, "closed");
  assert.equal((await ctx.api.store.count("orders")), 1, "no order was made");
  const again = await def.routes.pay(post("pay", { t: order.token }), ctx);
  assert.equal(again.status, 303);
  assert.equal(ctx.paymentPages.length, 1, "no new payment page while closed");
  const track = await html(ctx, ["track", order.token]);
  assert.match(track, /The shop is closed\./); assert.doesNotMatch(track, /action="\/m\/[^"]+\/pay"/, "no button that cannot work");
  assert.match(track, /Plush fox/, "the customer still sees the order");

  assert.ok((await def.adminActions.reopenShop.run(ctx)).ok);
  assert.match(await html(ctx), /Plush fox/);
  assert.equal((await def.routes.pay(post("pay", { t: order.token }), ctx)).status, 303);
  assert.equal(ctx.paymentPages.length, 2, "open again: the second payment page is made");
});

test("paused: what is already placed keeps going (the seller's work, the payment confirmation, the e-mails), and the cart already filled can be emptied", async () => {
  const ctx = mk();
  const p = await product(ctx);
  const order = await placed(ctx, p);
  const c = await C.addToCart(ctx, null, { productId: p.id, variantId: "v1", qty: 1 }, Date.now());
  assert.ok((await def.adminActions.pauseShop.run(ctx)).ok);
  assert.ok((await def.adminActions.markPaid.run(ctx, { id: order.orderId })).ok, "the seller marks a payment");
  assert.equal((await D.getOrder(ctx, order.orderId)).state, "paid");
  assert.ok((await def.adminActions.setState.run(ctx, { id: order.orderId, state: "shipped", tracking: "TRACK1" })).ok, "and ships it");
  await M.settle();
  assert.ok(ctx.calls.mail.length >= 1, "the customer's e-mails still go out");
  const cart = await (await def.routes.cart(new Request("https://example.test/m/x/cart", { headers: { cookie: `shop_cart=${c.token}` } }), ctx)).json();
  assert.equal(cart.lines.length, 1);
  assert.equal((await def.routes.remove(post("remove", { rid: cart.lines[0].rid }, `shop_cart=${c.token}`), ctx)).status, 200);
  const poll = await P.pollOpenPayments(ctx, Date.now() + 3_600_000);
  assert.equal(typeof poll, "number", "the periodic check of open payments still runs");
});

test("the pause is said once in the core journal, with no personal data, and saying the same state twice changes nothing", async () => {
  const ctx = mk();
  assert.ok((await def.adminActions.pauseShop.run(ctx)).ok);
  assert.ok((await def.adminActions.pauseShop.run(ctx)).ok, "a double click does not undo itself");
  assert.deepEqual(ctx.calls.log.map((l) => l.action), ["shop.paused"]);
  assert.ok((await def.adminActions.reopenShop.run(ctx)).ok);
  assert.ok((await def.adminActions.reopenShop.run(ctx)).ok);
  assert.deepEqual(ctx.calls.log.map((l) => l.action), ["shop.paused", "shop.reopened"]);
  assert.ok(ctx.calls.log.every((l) => Object.keys(l.data).length === 0 && l.target === ""), "nothing but the event: no data, no target");
  const declared = manifest.logEvents.map((e) => e.key);
  assert.deepEqual(declared.sort(), ["shop.desk.erased", "shop.desk.msg", "shop.desk.state", "shop.erased", "shop.net.accepted", "shop.net.ended", "shop.net.erased", "shop.net.invited", "shop.net.keylost", "shop.net.limited", "shop.net.order", "shop.net.order.dropped", "shop.net.paired", "shop.net.paused", "shop.net.requested", "shop.net.restored", "shop.net.resumed", "shop.net.revoked", "shop.net.suspended", "shop.paused", "shop.promo.blocked", "shop.promo.dates", "shop.promo.exhausted", "shop.promo.oneserver", "shop.promo.person", "shop.promo.unknown", "shop.promo.unusable", "shop.promo.used", "shop.refunded", "shop.reopened"]);
  for (const e of manifest.logEvents) { assert.ok(e.label.en && e.label.fr); if (e.key === "shop.paused" || e.key === "shop.reopened") assert.equal(e.fields, undefined); }
});

test("closed for another reason says so in a sentence with the reason, and offers no pause", async () => {
  const noMail = await blocksOf(mk({ mailConfigured: false }));
  assert.equal(stateBlock(noMail).type, "markdown"); assert.match(stateTitle(noMail), /The shop is closed/); assert.match(stateTitle(noMail), /e-mail/); assert.deepEqual(stateButtons(noMail), []);
  const notSetUp = await blocksOf(mk({ seller: false }));
  assert.match(stateTitle(notSetUp), /The shop is closed/); assert.match(stateTitle(notSetUp), /setup/); assert.deepEqual(stateButtons(notSetUp), []);
  const viewer = await blocksOf(mk({ rights: [] }));
  assert.deepEqual(stateButtons(viewer), [], "no control for someone who cannot use it");
  assert.match(stateTitle(viewer), /The shop is open/, "the person who cannot manage still reads the state");
});

// ── The setup assistant ─────────────────────────────────────────────────────────────────────────────────────────
const steps = (blocks) => blocks.filter((b) => b.type === "connection" && b.id.startsWith("step-")).map((b) => [b.title, b.state]);
test("setup assistant: three steps, each done or to do, the shop stays closed until all three are done, and the card goes when they are", async () => {
  const ctx = mk({ seller: false, ready: false, legal: false, chosen: false });
  let blocks = await blocksOf(ctx);
  assert.deepEqual(steps(blocks), [["1. Your details", "notConfigured"], ["2. Payment method", "notConfigured"], ["3. Legal pages", "notConfigured"]], "three steps, no more");
  assert.ok(headings(blocks).includes("Set up the shop"));
  assert.deepEqual(stepButtons(blocks), ["Add your details", "Open Fake"], "each step has its own action: the details, the payment module that is installed but not ready; the legal pages wait for the details and say so (no second copy of the same button)");
  for (const c of blocks.filter((b) => b.type === "connection")) assert.ok(c.reason && c.reason.length <= 80, `${c.id}: the reason, in one short line`);
  assert.equal(St.STEPS.length, 3);
  const p = await product(ctx);
  assert.match(await html(ctx), /The shop is closed\./);
  assert.equal((await def.routes.add(post("add", { productId: p.id, variantId: "v1", qty: "1" }), ctx)).status, 503);
  assert.deepEqual(problems(blocks), []);

  // step 1 through the window
  const dlg = (await blocksOf(ctx, { seller: "1" })).find((b) => b.type === "adminForm");
  assert.equal(dlg.presentation, "dialog"); assert.equal(dlg.cancelHref, "?"); assert.equal(dlg.action, "saveSeller"); assert.equal(dlg.submitLabel, "Save your details");
  assert.deepEqual(dlg.fields.filter((f) => !f.folded).map((f) => f.name), ["name", "address", "email", "sellerKind", "vatStatus"], "five fields in sight");
  assert.deepEqual(dlg.fields.filter((f) => f.folded).map((f) => f.name), ["vatNumber", "companyNumber", "legalForm", "mediation", "privacyUrl"], "the rare details are folded");
  assert.ok(dlg.fields.slice(0, 3).every((f) => f.required && f.example));
  assert.deepEqual(problems([dlg]), []);
  const bad = await def.adminActions.saveSeller.run(ctx, { name: "", address: "x", email: "nope" });
  assert.deepEqual(Object.keys(bad.errors).sort(), ["address", "email", "name", "sellerKind", "vatStatus"]);
  for (const m of Object.values(bad.errors)) assert.match(m, /for example/);
  assert.equal(await St.readSeller(ctx), null, "nothing stored on an error");
  const ok = await def.adminActions.saveSeller.run(ctx, { name: "  Atelier   Lune Douce ", address: "1 Example street\n1000 Brussels", email: "Contact@Example.org", sellerKind: "person", vatStatus: "franchise" });
  assert.ok(ok.ok, JSON.stringify(ok));
  assert.deepEqual(await St.readSeller(ctx), { name: "Atelier Lune Douce", address: "1 Example street\n1000 Brussels", email: "contact@example.org" });
  blocks = await blocksOf(ctx);
  assert.deepEqual(steps(blocks).map((s) => s[1]), ["configured", "notConfigured", "notConfigured"]);
  assert.equal(blocks.find((b) => b.id === "step-seller").summary, "Atelier Lune Douce", "a step that is done says what is configured, and offers « Edit » in a window");
  assert.deepEqual(blocks.find((b) => b.id === "step-seller").edit, { href: "?seller=1" });
  assert.equal((await dlgValue(ctx, "name")), "Atelier Lune Douce", "the window shows what is saved");
  assert.match(await html(ctx), /The shop is closed\./, "step 2 is still to do");

  // step 2: the payment module becomes ready. Ready is not chosen: the step asks for the choice, and the shop stays closed until it is made (no "first ready one").
  const ready = mk({ store: ctx.api.store, chosen: false });
  ready.can = ctx.can;
  blocks = await blocksOf(ready);
  assert.deepEqual(steps(blocks).map((s) => s[1]), ["configured", "notConfigured", "notConfigured"]);
  const payStep = blocks.find((b) => b.id === "step-payment");
  assert.deepEqual([payStep.reason, payStep.primary], ["No payment method is chosen. The shop is closed.", { label: "Choose the payment method", href: "?payment=1" }]);
  assert.equal((await St.setup(ready, { fresh: true })).steps[1].done, false);
  const choose = (await blocksOf(ready, { payment: "1" })).find((b) => b.type === "adminForm");
  assert.deepEqual([choose.presentation, choose.cancelHref, choose.action, choose.submitLabel], ["dialog", "?", "savePayment", "Save the payment method"]);
  assert.deepEqual(choose.fields.map((f) => [f.name, f.kind, f.value, f.required]), [["provider", "select", "", true]], "one field, nothing chosen in advance");
  assert.deepEqual(choose.fields[0].options, [{ value: "", label: "Choose…" }, { value: FAKE_PROVIDER, label: "Fake, test mode" }], "an empty first entry, then only the modules that are ready");
  assert.deepEqual(problems([choose]), []);
  const wrong = await def.adminActions.savePayment.run(ready, { provider: "id-elsewhere" });
  assert.deepEqual(Object.keys(wrong.errors), ["provider"], "a module that is not ready cannot be chosen; the error is under the field");
  assert.equal(await P.readChoice(ready), "", "nothing stored on an error");
  assert.ok((await def.adminActions.savePayment.run(ready, { provider: FAKE_PROVIDER })).ok);
  assert.equal(await P.readChoice(ready), FAKE_PROVIDER);
  blocks = await blocksOf(ready);
  assert.deepEqual(steps(blocks).map((s) => s[1]), ["configured", "configured", "notConfigured"]);
  assert.deepEqual(blocks.find((b) => b.id === "step-payment").edit, { href: "?payment=1" }, "the choice is shown with ONE button, the core's standard « Edit »");
  const legalStep = blocks.find((b) => b.id === "step-legal");
  assert.deepEqual([legalStep.primary, ...legalStep.rows.map((r) => r.primary)].map((x) => [x.label, x.href]), [["Publish the legal notice", "?legal=notice"], ["Publish the terms of sale", "?legal=terms"]], "one button per page still to publish");
  assert.match(blocks.find((b) => b.id === "step-payment").summary, /Fake, test mode/);
  assert.match(await html(ready), /The shop is closed\./, "closed until the three steps are done");
  assert.equal((await def.routes.add(post("add", { productId: p.id, variantId: "v1", qty: "1" }), ready)).status, 503);
  assert.deepEqual(problems(blocks), []);

  // step 3: both pages published, the card goes and the shop opens
  const pages = async (doc) => { const f = (await blocksOf(ready, { legal: doc })).find((b) => b.type === "adminForm"); return { id: doc, textEn: f.fields.find((x) => x.name === "textEn").value, textFr: f.fields.find((x) => x.name === "textFr").value }; };
  const first = await def.adminActions.saveLegal.run(ready, await pages("notice"));
  assert.ok(first.ok, JSON.stringify(first));
  blocks = await blocksOf(ready);
  assert.deepEqual(steps(blocks).map((s) => s[1]), ["configured", "configured", "notConfigured"], "one page is not enough");
  assert.deepEqual([blocks.find((b) => b.id === "step-legal").primary.label, blocks.find((b) => b.id === "step-legal").rows], ["Publish the terms of sale", undefined], "the page already published has no button any more");
  assert.match(await html(ready), /The shop is closed\./);
  assert.ok((await def.adminActions.saveLegal.run(ready, await pages("terms"))).ok);
  blocks = await blocksOf(ready);
  assert.deepEqual(steps(blocks), []); assert.ok(!headings(blocks).includes("Set up the shop"), "the card is gone when all three are done");
  const kept = blocks.find((b) => b.type === "connection" && b.id === "payment");
  assert.deepEqual([kept.state, kept.summary, kept.edit], ["configured", "Fake, test mode", { href: "?payment=1" }], "once set up, the payment method stays one line with the core's « Edit »");
  assert.match(await html(ready), /Plush fox/, "the shop is open");
  assert.equal((await def.routes.add(post("add", { productId: p.id, variantId: "v1", qty: "1" }), ready)).status, 200);
  assert.deepEqual(problems(blocks), []);
});
async function dlgValue(ctx, name) { return (await blocksOf(ctx, { seller: "1" })).find((b) => b.type === "adminForm").fields.find((f) => f.name === name).value; }

test("setup assistant: no payment module at all offers to add one; the card and the window are for the people who can set the shop up", async () => {
  const ctx = fakeCtx({ mailConfigured: true, key: "op-none", basePath: "shop", moduleId: "shop", locale: "en", defaultLocale: "en", locales: ["en", "fr"], messages: en, settings: {}, site: { name: "Atelier", tagline: "", logo: null } });
  ctx.api.store = memStore(); ctx.can = () => true; ctx.instance.id = "oid-none";
  const blocks = await blocksOf(ctx);
  assert.ok(blocks.flatMap((b) => b.setup ?? [b]).some((b) => b.type === "suggestInstall" && b.service === "payment.provider"), "no module installed: the offer to add one, inside the payment step");
  const manager = mk({ rights: ["manage"], seller: false, ready: false });
  const mb = await blocksOf(manager);
  assert.deepEqual(steps(mb), [], "a manager without the right to set up sees no assistant");
  assert.ok(!mb.flatMap((b) => b.setup ?? [b]).some((b) => b.type === "suggestInstall") && !stepButtons(mb).length);
  assert.deepEqual((await blocksOf(manager, { seller: "1" })).filter((b) => b.action === "saveSeller"), [], "no window either");
});

// ── The rights ──────────────────────────────────────────────────────────────────────────────────────────────────
const mollie = readJson("../payment-mollie/module.json");
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }, { moduleId: "payment-mollie", name: "payment-mollie", rights: mollie.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (user, name, mod = "shop", actions = def.adminActions) => { const d = decideAdminAction(user, mod, actions, name); return Boolean(d && "handler" in d); };
test("rights: each action asks for a right the module declares; managing keeps the product and order work; the setup and the payment are for the Administration by default", () => {
  const ids = new Set(manifest.rights.map((r) => r.id));
  for (const [name, a] of Object.entries(def.adminActions)) { assert.equal(typeof a.run, "function", name); assert.ok(ids.has(a.right), `${name} asks for « ${a.right} », which the manifest declares`); }
  assert.equal(def.adminActions.saveSeller.right, "setup"); assert.equal(def.adminActions.saveLegal.right, "setup", "the legal pages reuse the right to set up the shop");
  assert.equal(def.adminActions.savePayment.right, "setup", "choosing the payment method is part of the setup");
  for (const name of ["saveProduct", "saveStock", "saveVariant", "deleteVariant", "setPublished", "deleteProduct", "addExample", "saveShipping", "markPaid", "resendLink", "setState", "saveOrder", "pauseShop", "reopenShop"]) assert.equal(def.adminActions[name].right, "manage", name);
  assert.equal(def.adminActions.feeRefresh.right, "setup", "the optional directory card is for the people who set the shop up");
  for (const name of ["refund", "eraseNow"]) assert.equal(def.adminActions[name].right, "setup", `${name}: money out and erasing customer data are for the Administration by default`);
  const setup = manifest.rights.find((r) => r.id === "setup");
  assert.deepEqual(setup.default, { admin: true, editor: false }); assert.equal(setup.sensitive, true);
  const admin = person("admin"), editor = person("editor", ["shop:open"]);
  const SUPPLIER = ["saveWorkshop", "saveSupplierProduct"];   // the workshop has its own right (tests/shop-supplier.test.mjs)
  const manager = person("none", ["shop:open", "shop:manage"]), reader = person("none", ["shop:open"]), setter = person("none", ["shop:open", "shop:setup"]);
  for (const name of Object.keys(def.adminActions)) assert.equal(may(admin, name), true, `Administration: ${name}`);
  for (const name of Object.keys(def.adminActions)) assert.equal(may(editor, name), false, `Editorial role without the rights: ${name}`);
  for (const name of Object.keys(def.adminActions)) assert.equal(may(reader, name), false, `a custom role with only the right to open: ${name}`);
  const pairing = (name) => ["network.pair", "network.orders"].includes(def.adminActions[name].right);   // the shop network: its own sensitive rights (tests/shop-pairing.test.mjs, tests/shop-net-orders.test.mjs)
  for (const name of Object.keys(def.adminActions)) assert.equal(may(manager, name), ![...SUPPLIER, "saveSeller", "savePayment", "saveLegal", "refund", "eraseNow", "feeRefresh", "feeInspect", "feeJoin", "feeAccept"].includes(name) && !pairing(name), `a custom role with the single right « manage »: ${name}`);
  for (const name of Object.keys(def.adminActions)) assert.equal(may(setter, name), ["saveSeller", "savePayment", "saveLegal", "refund", "eraseNow", "feeRefresh", "feeInspect", "feeJoin", "feeAccept"].includes(name), `a custom role with the single right « set up »: ${name}`);
});
test("rights: the page shows each person only what they can use, and a refusal says who can help", async () => {
  const full = await blocksOf(mk());
  assert.ok(!steps(full).length && stateButtons(full).length === 1, "set up: no assistant, the pause control");
  assert.ok(steps(await blocksOf(mk({ legal: false }))).length, "not set up: the assistant");
  const manager = await blocksOf(mk({ rights: ["manage"] }));
  assert.deepEqual(steps(manager), []); assert.deepEqual(stateButtons(manager), ["Pause the shop"]);
  const readerCtx = mk({ rights: [] }); await product(readerCtx);
  const reader = await blocksOf(readerCtx);
  assert.deepEqual(stateButtons(reader), []); assert.ok(tableOf(reader, "Product") && tableOf(reader, "Order"), "the lists are still readable");
  const none = mk({ rights: [] });
  const r1 = await def.adminActions.pauseShop.run(none), r2 = await def.adminActions.saveProduct.run(none, { title: "x", price: "1", onHand: "1" }), r3 = await def.adminActions.saveSeller.run(mk({ rights: ["manage"] }), good);
  for (const r of [r1, r2, r3]) assert.match(r.error, /Ask the administration/);
  assert.equal(await St.isPaused(none), false, "refused: nothing changed");
  for (const k of ["noRight", "noRightSetup"]) { assert.match(en[k], /Ask the administration/); assert.match(fr[k], /Demandez à l'administration/); }
});

// ── The page: order and banners ─────────────────────────────────────────────────────────────────────────────────
test("the page opens with what needs a decision, then Products, Orders, Shipping; nothing is a box without a way to act", async () => {
  const ctx = mk({ mailConfigured: false });
  const p = await product(ctx, { onHand: "1" });
  const r = await placed(ctx, p);
  await def.adminActions.markPaid.run(ctx, { id: r.orderId });
  const o = await D.getOrder(ctx, r.orderId); o.flag = "payment_mismatch"; await D.saveOrder(ctx, o);
  await Promise.resolve(ctx.api.store.add("outlog", { state: "failed", at: Date.now() }));
  const blocks = await blocksOf(ctx);
  const at = (pred) => blocks.findIndex(pred);
  const products = at((b) => b.type === "heading" && b.text === "Products"), orders = at((b) => b.type === "heading" && b.text === "Orders"), shipping = at((b) => b.type === "heading" && b.text === "Shipping");
  assert.ok(products > 0 && products < orders && orders < shipping, "Products, then Orders, then Shipping");
  const banners = blocks.filter((b) => b.type === "banner");
  assert.ok(banners.length >= 2 && banners.every((b) => blocks.indexOf(b) < products), "what needs a decision is above the lists");
  const flagged = banners.find((b) => /need your attention/.test(b.text));
  assert.equal(flagged.href, `?order=${r.orderId}`, "the banner leads to the order to look at");
  assert.ok(!banners.some((b) => /Low stock|Shipping is not set up|Test mode/.test(b.text)), "the three boxes that asked for nothing are gone");
  assert.ok(!banners.some((b) => /not set up/.test(b.text)), "N2: the e-mail box is gone (the pill says it in its tooltip)");
  for (const b of banners) assert.ok(b.href, `« ${b.text} » has a way to act`);
  const mail = blocks.find((b) => b.type === "links" && b.items.some((i) => i.label === "Set up e-mail sending"));
  assert.equal(mail.items[0].href, "/admin/settings", "the person who can fix it gets the way to do it");
  assert.deepEqual(problems(blocks), []);
});
test("a low stock is one word next to the switch of the line, and a tooltip-free pill for people who cannot change it", async () => {
  const ctx = mk();
  await product(ctx, { title: "Plush fox", onHand: "1" }); await product(ctx, { title: "Mug", onHand: "40" });
  const rows = tableOf(await blocksOf(ctx), "Product").rows;
  assert.equal(rows.find((r) => /fox/.test(cellText(r[0])))[3].switch.note, "Low stock");
  assert.equal(rows.find((r) => /Mug/.test(cellText(r[0])))[3].switch.note, undefined, "nothing to say for the others");
  const viewer = tableOf(await blocksOf(mk({ rights: [] , store: ctx.api.store })), "Product").rows.find((r) => /fox/.test(cellText(r[0])));
  assert.deepEqual([cellText(viewer[3]), viewer[3].badge], ["Low stock", "warn"]);
  assert.ok(!("lowStockBanner" in en) && !("shipNotSetUp" in en) && !("testModeBanner" in en) && !("providerNotReady" in en));
});

// ── The notes of the products task ──────────────────────────────────────────────────────────────────────────────
test("N-1 and N-5: the dead text and the unreachable branch are gone; an error the window cannot produce never shows a missing text", async () => {
  assert.ok(!("err_variants" in en) && !("err_variants" in fr));
  const src = fs.readFileSync(`${DIR}/admin.mjs`, "utf8");
  assert.doesNotMatch(src, /too many|err_variants|startsWith\("line"\)/);
  const ctx = mk();
  const r = await def.adminActions.saveProduct.run(ctx, { title: "Plush fox", price: "12.50", onHand: "3", variants: "Large | 24.00 | 3\nSmall | x | 1" });
  assert.ok(r.ok, "the old text format is not read from the window: it is ignored, not an error");
  assert.equal((await D.listProducts(ctx))[0].variants.length, 1);
  const wording = (t) => /not yet possible|not available yet|pas encore possibles?/i.test(t);
  const mol = (l) => JSON.parse(fs.readFileSync(new URL(`../modules/payment-mollie/locales/${l}.json`, import.meta.url), "utf8"));
  for (const l of ["en", "fr"]) for (const k of ["problem_live_key", "errLiveKey"]) assert.ok(!wording(mol(l)[k]), `${l} ${k}`);
  assert.match(mol("en").errLiveKey, /not available in this version/); assert.match(mol("fr").errLiveKey, /pas disponibles dans cette version/);
  assert.match(mol("en").problem_live_key, /not available in this version/); assert.match(mol("fr").problem_live_key, /pas disponibles dans cette version/);
});
test("N-2: the stock is changed from its own cell, and only a product that has something to count offers it", async () => {
  const ctx = mk();
  const counted = await product(ctx, { title: "Plush fox" }), unlimited = await product(ctx, { title: "Sticker", stockMode: "unlimited" }), one = await product(ctx, { title: "Hand-made owl", stockMode: "single" });
  const t = tableOf(await blocksOf(ctx), "Product");
  assert.equal(t.rowActions.some((a) => /stock/i.test(a.label)), false, "no « Change stock » on every line");
  const by = (title) => t.rows.find((r) => cellText(r[0]) === title)[2];
  assert.equal(by("Plush fox").href, `?stock=${counted.id}`); assert.equal(by("Hand-made owl").href, `?stock=${one.id}`);
  assert.equal(by("Sticker").href, undefined, "nothing to count: no link"); assert.equal(by("Sticker").text, "∞");
  const dlg = (await blocksOf(ctx, { stock: counted.id })).find((b) => b.type === "adminForm");
  assert.equal(dlg.action, "saveStock"); assert.equal(dlg.title, "Stock of Plush fox");
  const viewer = tableOf(await blocksOf(mk({ rights: [], store: ctx.api.store })), "Product");
  assert.ok(viewer.rows.every((r) => !r[2].href), "no link for someone who cannot change it");
  assert.equal(unlimited.variants[0].stockMode, "unlimited");
});
test("N-3: « ∞ » only when every option is unlimited; a mix shows what is counted and says the rest is unlimited", async () => {
  const ctx = mk();
  const p = await product(ctx, { title: "Plush fox", stockMode: "unlimited" });
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Large", price: "20", onHand: "4" })).ok);
  assert.equal(tableOf(await blocksOf(ctx), "Product").rows[0][2].text, "4 and unlimited");
  assert.equal(tableOf(await blocksOf(ctx), "Product").rows[0][2].href, `?stock=${p.id}`);
  const all = await product(ctx, { title: "Mug", stockMode: "unlimited" });
  assert.equal(tableOf(await blocksOf(ctx), "Product").rows.find((r) => cellText(r[0]) === "Mug")[2].text, "∞");
  assert.equal(tableOf(await blocksOf(ctx), "Product").rows.find((r) => cellText(r[0]) === "Plush fox")[2].title.includes("∞"), true, "the detail per option is in the tooltip");
  const frCtx = mk({ locale: "fr", store: ctx.api.store });
  assert.equal(tableOf(await blocksOf(frCtx), "Produit").rows.find((r) => cellText(r[0]) === "Plush fox")[2].text, "4 et illimité");
  assert.ok(all);
});
test("N-4: the name of the first option is stored neutral and shown in the language of the person looking; names written before are read as they are", async () => {
  const ctx = mk();
  const p = await product(ctx, { title: "T-shirt" });
  await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Large", price: "20", onHand: "2" });
  const stored = await D.getProduct(ctx, p.id);
  assert.equal(stored.variants[0].label, "{default}");
  for (const [locale, word] of [["en", "Standard"], ["fr", "Standard"]]) {
    const view = mk({ locale, store: ctx.api.store }); view.can = ctx.can;
    assert.equal(tableOf(await blocksOf(view, { variants: p.id }), locale === "en" ? "Variant" : "Variante").rows[0][0], word);
    assert.match(await html(view), new RegExp(word));
    assert.doesNotMatch(await html(view), /\{default\}/);
  }
  // the translated word comes from the texts, so another language would say its own word
  const other = mk({ store: ctx.api.store }); other.t = (k, v) => (k === "firstOption" ? "Norm" : en[k].replace(/\{(\w+)\}/g, (_, x) => v?.[x])); other.can = ctx.can;
  assert.match(await html(other), /Norm/);
  // an order keeps the name as it was shown to the customer
  const c = await C.addToCart(ctx, null, { productId: p.id, variantId: "v1", qty: 1 }, Date.now());
  assert.equal((await C.viewCart(ctx, c.token)).lines[0].label, "Standard");
  const r = await O.checkout(ctx, c.token, good, Date.now());
  assert.equal((await D.getOrder(ctx, r.orderId)).lines[0].label, "Standard");
  // the marker can never be typed, and saving the first option as it is shown keeps it neutral
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "v2", label: "{default}", price: "20", onHand: "2" })).errors.label);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "v2", label: "standard", price: "20", onHand: "2" })).errors.label, "the shown name is taken: same rule as any name");
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "v1", label: "Standard", price: "21", onHand: "4" })).ok);
  assert.equal((await D.getProduct(ctx, p.id)).variants[0].label, "{default}");
  assert.equal((await D.getProduct(ctx, p.id)).variants[0].price, 2100);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "v1", label: "Classic", price: "21", onHand: "4" })).ok);
  assert.equal((await D.getProduct(ctx, p.id)).variants[0].label, "Classic", "a name the seller wrote is kept as written");
  // old data: the name written by the old version is just a name
  const oldId = await ctx.api.store.add("products", { kind: "physical", photos: [], title: "Old plush", description: "", status: "published", taxRate: 0, variants: [{ id: "v1", label: "Standard", price: 1000, stockMode: "tracked", onHand: 2 }, { id: "v2", label: "Large", price: 1200, stockMode: "tracked", onHand: 2 }] });
  assert.match(await html(ctx), /Standard/); assert.equal((await D.getProduct(ctx, oldId)).variants[0].label, "Standard");
  assert.equal(tableOf(await blocksOf(ctx, { variants: oldId }), "Variant").rows[0][0], "Standard");
});

// ── The dormant `source` ────────────────────────────────────────────────────────────────────────────────────────
const SRC = { name: "Atelier Etoile Nord", url: "https://shop.example.org/partner", origin: "network" };
test("source: absent for the shop's own products and lines; an old product and an old order work as before", async () => {
  const ctx = mk();
  const r = D.normaliseProduct({ title: "Plush fox", price: "10", onHand: "3" });
  assert.equal("source" in r.value, false);
  const oldId = await ctx.api.store.add("products", { kind: "physical", photos: [], title: "Old plush", description: "", status: "published", taxRate: 0, variants: [{ id: "v1", label: "", price: 1000, stockMode: "tracked", onHand: 3 }] });
  const old = await D.getProduct(ctx, oldId);
  assert.equal(D.sourceOf(old), null);
  const c = await C.addToCart(ctx, null, { productId: oldId, variantId: "v1", qty: 1 }, Date.now());
  const o = await O.checkout(ctx, c.token, good, Date.now());
  assert.equal(o.ok, true);
  const line = (await D.getOrder(ctx, o.orderId)).lines[0];
  assert.equal("source" in line, false, "no empty field in the lines of the shop's own products");
  const oldOrder = await ctx.api.store.add("orders", { number: "N-260101-1000", state: "paid", provider: "manual", currency: "EUR", lines: [{ rid: null, productId: "x", variantId: "v1", title: "Old", label: "", qty: 1, unit: 100, sum: 100, taxRate: 0, includedTax: 0 }], shipping: null, total: 100, includedTax: 0, customer: { name: "Camille", email: "camille@example.org", address: "" }, holdUntil: 0, payment: null, flag: "", paidEventIds: [], tracking: "", privateNote: "", history: [], lang: "en" });
  const sheet = JSON.stringify(await blocksOf(ctx, { order: oldOrder }));
  assert.match(sheet, /Old/);
});
test("source: kept by every change of a product that has one, copied to the order lines, cleaned when damaged, set by nothing the browser sends; only its name is shown, « by <name> », where a customer reads", async () => {
  const ctx = mk();
  const id = await ctx.api.store.add("products", { kind: "physical", photos: [], title: "Partner mug", description: "", status: "published", taxRate: 0, source: SRC, variants: [{ id: "v1", label: "", price: 900, stockMode: "tracked", onHand: 5 }] });
  assert.deepEqual(D.sourceOf(await D.getProduct(ctx, id)), SRC);
  const keep = async (what) => assert.deepEqual((await D.getProduct(ctx, id)).source, SRC, `${what} keeps the source`);
  assert.ok((await def.adminActions.saveProduct.run(ctx, { id, title: "Partner mug", price: "9.50", stockMode: "tracked", onHand: "5", source: JSON.stringify({ name: "Someone else", url: "https://x.example.org", origin: "x" }) })).ok); await keep("saving the product");
  assert.ok((await def.adminActions.saveStock.run(ctx, { id, variant: "v1", onHand: "9" })).ok); await keep("changing the stock");
  assert.ok((await def.adminActions.setPublished.run(ctx, { id, enabled: "0" })).ok); await keep("taking it off sale");
  assert.ok((await def.adminActions.setPublished.run(ctx, { id, enabled: "1" })).ok);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id, variant: "", label: "Large", price: "11", onHand: "2" })).ok); await keep("adding an option");
  const own = await product(ctx, { title: "Plush fox" });
  await def.adminActions.saveProduct.run(ctx, { id: own.id, title: "Plush fox", price: "12.50", onHand: "5", source: JSON.stringify(SRC) });
  assert.equal("source" in (await D.getProduct(ctx, own.id)), false, "nothing the browser sends can give a product a source");
  const c = await C.addToCart(ctx, null, { productId: id, variantId: "v1", qty: 1 }, Date.now());
  const r = await O.checkout(ctx, c.token, good, Date.now());
  const line = (await D.getOrder(ctx, r.orderId)).lines[0];
  assert.deepEqual(line.source, SRC);
  // N5: only the NAME is shown, « by <name> », where a customer reads (the shop page, the cart, the order page, the e-mail); never its address or origin. In the admin,
  // the products list says it as its « Origin » pill once the list mixes origins (T-082), and nowhere else
  await O.afterPlaced(ctx, r.orderId, r.token); await M.settle();
  const main = await blocksOf(ctx);
  const admin = [JSON.stringify(main), JSON.stringify(await blocksOf(ctx, { order: r.orderId })), JSON.stringify(await blocksOf(ctx, { edit: id }))].join("\n");
  assert.doesNotMatch(admin, /shop\.example\.org\/partner|"origin"/);
  const pill = en.madeBy.replace("{name}", SRC.name);
  const list = main.find((b) => b.type === "table" && b.rowIds?.includes(id));
  assert.deepEqual(list.rows[list.rowIds.indexOf(id)][1], { text: pill, badge: "info" }, "the « Origin » pill of the products list");
  // the pages that draw the products list (the main one, and the windows above it) carry the pill; nothing else names the workshop
  assert.doesNotMatch(admin.split(JSON.stringify({ text: pill, badge: "info" })).join(""), /Atelier Etoile Nord/, "nowhere else in the admin");
  const cart = await C.viewCart(ctx, (await C.addToCart(ctx, null, { productId: id, variantId: "v1", qty: 1 }, Date.now())).token);
  const customer = { page: await html(ctx), track: await html(ctx, ["track", r.token]), cart: JSON.stringify(cart.lines), mail: JSON.stringify(ctx.calls.mail) };
  for (const [where, text] of Object.entries(customer)) {
    assert.match(text, /Atelier Etoile Nord/, `${where}: by whom`);
    assert.doesNotMatch(text, /shop\.example\.org\/partner|"origin"/, `${where}: never the address or the origin`);
  }
  // a damaged source is no source
  for (const bad of [{ name: "x", url: "http://shop.example.org", origin: "network" }, { name: "", url: "https://shop.example.org", origin: "network" }, { name: "x", url: "https://shop.example.org", origin: "" }, "text", 12, null, { name: "x", url: "https://user:pw@shop.example.org", origin: "n" }]) assert.equal(D.sourceOf({ source: bad }), null, JSON.stringify(bad));
  const damaged = await ctx.api.store.add("products", { kind: "physical", photos: [], title: "Odd", description: "", status: "published", taxRate: 0, source: "garbage", variants: [{ id: "v1", label: "", price: 100, stockMode: "tracked", onHand: 2 }] });
  const c2 = await C.addToCart(ctx, null, { productId: damaged, variantId: "v1", qty: 1 }, Date.now());
  const r2 = await O.checkout(ctx, c2.token, good, Date.now());
  assert.equal("source" in (await D.getOrder(ctx, r2.orderId)).lines[0], false);
  assert.equal(manifest.settings.some((s) => /source/i.test(s.key)), false, "no setting for it");
});

// ── Texts and the kit ───────────────────────────────────────────────────────────────────────────────────────────
test("every text of the operations exists in English and French with the same variables, and each used key exists", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  const vars = (s) => (s.match(/\{[a-z]+\}/g) ?? []).sort().join();
  for (const k of Object.keys(en)) assert.equal(vars(en[k]), vars(fr[k]), k);
  for (const f of ["admin.mjs", "state.mjs", "public.mjs", "routes.mjs"]) {
    const src = fs.readFileSync(`${DIR}/${f}`, "utf8");
    for (const m of src.matchAll(/\bctx\.t\(\s*"([A-Za-z0-9_]+)"/g)) assert.ok(m[1] in en, `${f}: ${m[1]} missing from the texts`);
  }
  for (const k of ["shopClosed", "pauseShop", "reopenShop", "shopIsOpen", "shopIsOpenTest", "shopIsPaused", "shopIsClosed", "completeSeller", "legalTemplateNote"]) assert.ok(en[k] && fr[k], k);
  assert.equal(en.shopClosed, "The shop is closed."); assert.equal(fr.shopClosed, "La boutique est fermée.");
  assert.ok(!("closedForMail" in en) && !("closedForMail" in fr));
  for (const k of ["pauseShop", "reopenShop", "addSeller", "editSeller", "saveSeller", "completeSeller", "setupTitle", "fSellerName", "fSellerAddress", "fSellerEmail"]) { assert.ok(en[k].length <= 60 && !en[k].endsWith(":")); assert.ok(fr[k].length <= 60 && !fr[k].endsWith(":")); }
});
test("the kit finds nothing on the page in any state (open, paused, closed, set up in progress, a person with one right, French)", async () => {
  const states = [mk(), mk({ locale: "fr" }), mk({ seller: false, ready: false }), mk({ mailConfigured: false }), mk({ rights: ["manage"] }), mk({ rights: [] })];
  const paused = mk(); await def.adminActions.pauseShop.run(paused); states.push(paused);
  for (const ctx of states) {
    const p = await product(ctx, { title: "Plush fox", onHand: "1" });
    for (const query of [{}, { seller: "1" }, { stock: p.id }, { edit: p.id }]) assert.deepEqual(problems(await blocksOf(ctx, query)), [], JSON.stringify(query));
  }
});
