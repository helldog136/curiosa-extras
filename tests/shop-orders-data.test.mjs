// Shop (experimental, not published): the ORDERS AND CUSTOMER DATA task (A5): the order window, refunds through the payment module, the retention and the erasure of customers'
// personal data, the second payment of one order (S-4), the export of one customer's data, and the proof that no tool for an AI assistant touches a name, an address, an e-mail or a phone number.
// Fake clock: every pass takes `now`. All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop, TERMS_ID } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems } from "./helpers/ergonomics.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const en = readJson(`${DIR}/locales/en.json`), fr = readJson(`${DIR}/locales/fr.json`), manifest = readJson(`${DIR}/module.json`);
const mollieManifest = readJson(`${DIR}/../payment-mollie/module.json`);
const def = (await import("../modules/shop/index.mjs")).default;
const mollieDef = (await import("../modules/payment-mollie/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const P = await import("../modules/shop/payments.mjs");
const R = await import("../modules/shop/refunds.mjs");
const Ret = await import("../modules/shop/retention.mjs");
const X = await import("../modules/shop/export.mjs");
const Legal = await import("../modules/shop/legal.mjs");
const Ship = await import("../modules/shop/shipping.mjs");
const St = await import("../modules/shop/state.mjs");
const L = await import("../modules/shop/lib.mjs");

const DAY = 24 * 3_600_000;
let n = 0;
/** A shop with one fake payment module. `status` holds what the fake module answers for each payment reference; `refunds` lists the refunds it was asked for (it does NOT remember keys: the shop must not ask twice). */
function mk({ rights = ["manage", "email.view", "setup"], settings = {}, store, mailConfigured = true } = {}) {
  const calls = [], refunds = [], status = new Map(), failRefund = { reason: "" }, counts = { on: true };
  const methods = {
    describe: () => ({ ready: true, name: "Fake", mode: "test" }),
    createCheckout: (a) => { calls.push(a); return { ok: true, providerRef: `tr_k${n}x${calls.length}`, checkoutUrl: `https://pay.example.org/p${calls.length}`, expiresAt: null }; },
    getStatus: ({ providerRef }) => status.get(providerRef) ?? { ok: true, state: "open", amount: 0, currency: "EUR", refunded: 0 },
    refund: (a) => {
      refunds.push(a);
      const s = status.get(a.providerRef);
      if (failRefund.reason) { if (failRefund.executes) s.refunded += a.amount; return { ok: false, reason: failRefund.reason }; }
      if (counts.on) s.refunded += a.amount;   // the payment module counts a refund at once (or not: `ctx.refundCounts.on = false`)
      return { ok: true, refundRef: `re_${refunds.length}`, state: "pending" };
    },
  };
  const ctx = fakeCtx({ mailConfigured, key: `od${++n}`, basePath: "shop", moduleId: "shop", locale: "en", defaultLocale: "en", locales: ["en", "fr"], messages: en, settings, logEvents: manifest.logEvents, site: { name: "Atelier", tagline: "", logo: null }, serviceInstances: { "payment.provider": [{ instance: `fake${n}`, name: "Fake", methods }] } });
  ctx.api.store = store ?? memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx, { payment: false, seller: !store, legal: !store, choose: `id-fake${n}` });   // the seller chose the fake payment module
  ctx.instance.id = `oid${n}`;
  const set = new Set(rights);
  ctx.can = (r) => set.has(r);
  Object.assign(ctx, { paymentCalls: calls, refundCalls: refunds, status, failRefund, refundCounts: counts });
  return ctx;
}
const shipFlat = (ctx) => Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "5.00" }).value);
const good = { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium", terms: TERMS_ID };
async function product(ctx, over = {}) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "9", published: "on", ...over });
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
/** An order placed the way the checkout does it. `online`: with a payment page of the fake module. */
async function place(ctx, p, { online = true, who = good, country = "" } = {}) {
  const c = await C.addToCart(ctx, null, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now());
  const provider = online ? await P.chosenProvider(ctx) : null;
  const r = await O.checkout(ctx, c.token, { ...who, country }, Date.now(), { holdMs: P.holdFor(ctx, provider) });
  assert.equal(r.ok, true, JSON.stringify(r));
  if (provider) await P.startPayment(ctx, r.order, r.token, provider);
  await O.afterPlaced(ctx, r.orderId, r.token);
  return r;
}
const refOf = async (ctx, id) => (await D.getOrder(ctx, id)).payment.providerRef;
/** The fake module says this payment is paid (and for how much), then the shop reads it. */
async function pay(ctx, id, ref, amount) {
  const o = await D.getOrder(ctx, id);
  ctx.status.set(ref, { ok: true, state: "paid", amount: amount ?? o.total, currency: o.currency, refunded: 0 });
  return P.refreshOrder(ctx, o);
}
const dialog = (blocks) => blocks.find((b) => b.type === "adminForm");
const problems = (blocks) => adminPageErgonomicsProblems(blocks).map((x) => `${x.rule} ${x.message}`);
const refundForm = (o, over = {}) => ({ id: o.id, payment: "main", n: String(R.refundsOf(o).length + 1), amount: "12.50", reason: "customer_request", confirm: "on", ...over });
/** An order that is paid online, shipped and delivered. */
async function delivered(ctx, p, over) {
  const r = await place(ctx, p, over);
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  assert.ok((await O.setState(ctx, r.orderId, "shipped", { tracking: "TRK-0001", note: "Wrap as a gift" })).ok);
  assert.ok((await O.setState(ctx, r.orderId, "delivered")).ok);
  return r;
}

// ── 1. The order window ─────────────────────────────────────────────────────────────────────────────────────────
test("an order opens in a window above the list: the status and the tracking number in view, the details and the hold folded, one destructive button apart", async () => {
  const ctx = mk(); await shipFlat(ctx);
  const p = await product(ctx);
  const r = await place(ctx, p);
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  const list = await def.adminPanel(ctx, {});
  const table = list.find((b) => b.type === "table" && b.columns[0] === "Order");
  assert.equal(table.rowActions[0].presentation, "dialog", "« Open » opens the window, the list keeps its place");
  assert.deepEqual(table.rowActions.map((a) => a.label), ["Open", "Refund", "Export customer data", "Send a new tracking link", "Mark as paid"]);
  assert.ok(table.rowActions.slice(1).every((a) => a.inMenu), "at most two actions in view: the others are in the menu");
  assert.equal(table.searchable, true); assert.equal(table.filters.length, 1);
  assert.match(table.rows[0][0].title, /1 × Plush fox/, "what to pack is in the list (in full in the tooltip)");
  const blocks = await def.adminPanel(ctx, { query: { order: r.orderId } });
  const f = dialog(blocks);
  assert.equal(f.presentation, "dialog"); assert.equal(f.cancelHref, "?"); assert.match(f.title, /^Order N-\d{6}-\d{4}$/, "a short title: the number only (the core truncates a title)"); assert.match(f.fields.find((x) => x.name === "totalInfo").value, /^€17\.50$/, "the total is in the body"); assert.match(f.fields.find((x) => x.name === "shippingInfo").value, /^€5\.00/, "the delivery is in the body");
  assert.equal(f.submitLabel, "Save the order");
  assert.equal(f.extraActions, undefined, "one main button: the secondary actions are in the row menu");
  const visible = f.fields.filter((x) => x.kind !== "hidden" && !x.folded).map((x) => x.name);
  assert.deepEqual(visible, ["state", "tracking", "address", "shippingInfo", "totalInfo"]);
  assert.deepEqual(f.fields.filter((x) => x.folded).map((x) => x.name), ["firstName", "lastName", "email", "note", "hold"]);
  assert.equal(f.secondaryAction, undefined, "an order still going on cannot be erased");
  assert.deepEqual(problems(blocks), []);
  // A person who may not see contact details gets no personal field at all.
  const noContact = mk({ rights: ["manage"], store: ctx.api.store });
  const f2 = dialog(await def.adminPanel(noContact, { query: { order: r.orderId } }));
  assert.ok(!JSON.stringify(f2).includes("camille@example.org") && !f2.fields.some((x) => ["address", "name", "firstName", "lastName", "email"].includes(x.name)));
  assert.deepEqual(await def.adminPanel(mk({ rights: [], store: ctx.api.store }), { query: { order: r.orderId } }).then((b) => b.filter((x) => x.type === "adminForm")), [], "no right to manage: no window");
});

test("saving the window moves the state, keeps the tracking number, corrects the details with errors under the fields, and the hold is a switch", async () => {
  const ctx = mk(); await shipFlat(ctx);
  const r = await place(ctx, await product(ctx));
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  const bad = await def.adminActions.saveOrder.run(ctx, { id: r.orderId, details: "1", firstName: "", lastName: " ", email: "nope", address: "x" });
  assert.deepEqual(Object.keys(bad.errors).sort(), ["address", "email", "firstName", "lastName"]);
  assert.deepEqual([bad.errors.firstName, bad.errors.lastName], [en.errFirstName, en.errLastName], "each error under its field, with an example");
  assert.equal((await D.getOrder(ctx, r.orderId)).customer.name, "Camille Lune", "nothing was saved");
  assert.ok((await def.adminActions.saveOrder.run(ctx, { id: r.orderId, state: "shipped", tracking: "TRK-7", details: "1", firstName: "Camille", lastName: "Lune", email: "lune_douce@example.org", address: "2 Example street, 1000 Brussels, Belgium", note: "Fragile", hold: "on" })).ok);
  let o = await D.getOrder(ctx, r.orderId);
  assert.deepEqual([o.state, o.tracking, o.customer.email, o.privateNote, o.hold?.reason], ["shipped", "TRK-7", "lune_douce@example.org", "Fragile", "dispute"]);
  assert.equal((await def.adminActions.saveOrder.run(ctx, { id: r.orderId, state: "paid" })).errors.state, en.errTransition);
  assert.ok((await def.adminActions.saveOrder.run(ctx, { id: r.orderId, details: "1", firstName: "Camille", lastName: "Lune", email: "lune_douce@example.org", address: "2 Example street, 1000 Brussels, Belgium" })).ok);
  assert.equal((await D.getOrder(ctx, r.orderId)).hold, undefined, "the switch off lifts the hold");
  const viewer = mk({ rights: ["manage"], store: ctx.api.store });
  assert.ok((await def.adminActions.saveOrder.run(viewer, { id: r.orderId, details: "1", firstName: "Z", lastName: "Z", email: "z@example.org", address: "far away street" })).ok);
  assert.equal((await D.getOrder(ctx, r.orderId)).customer.email, "lune_douce@example.org", "without the right to see contact details, the details are never written");
});

// ── 2. Refunds ──────────────────────────────────────────────────────────────────────────────────────────────────
test("a refund is partial or total, in cents, asked of the payment module, and the journal keeps an amount, a date and a reason code: no personal data", async () => {
  const ctx = mk();
  const r = await place(ctx, await product(ctx));
  assert.deepEqual((await R.refund(ctx, r.orderId, { n: 1, amount: 100, reason: "other" })).reason, "nothing", "nothing is paid yet");
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  const form = dialog(await def.adminPanel(ctx, { query: { refund: r.orderId } }));
  assert.equal(form.presentation, "dialog"); assert.equal(form.submitLabel, "Refund the customer");
  const amount = form.fields.find((x) => x.name === "amount");
  assert.deepEqual([amount.value, amount.min, amount.max, amount.unit], ["12.50", 0.01, 12.5, "EUR"], "the whole amount is the default, with its bounds and its unit");
  assert.match(amount.help, /Up to €12\.50, back to the payment method/);
  assert.equal(form.fields.find((x) => x.name === "confirm").required, true);
  assert.deepEqual(problems([form]), []);
  const first = await def.adminActions.refund.run(ctx, refundForm(await D.getOrder(ctx, r.orderId), { amount: "5" }));
  assert.match(first.ok, /€5\.00 will go back to the customer's payment method\. The order status does not change\./);
  assert.deepEqual(ctx.refundCalls.map((c) => [c.amount, c.currency, c.providerRef === ctx.refundCalls[0].providerRef]), [[500, "EUR", true]], "cents, whole numbers");
  assert.equal(ctx.refundCalls[0].idempotencyKey, `${r.orderId}:rf:main:1`);
  let o = await D.getOrder(ctx, r.orderId);
  assert.equal(o.state, "paid", "the refund does not move the order");
  const over = await def.adminActions.refund.run(ctx, refundForm(o, { amount: "7.51" }));
  assert.match(over.errors.amount, /The most you can refund is €7\.50/, "never beyond what was paid");
  assert.ok((await def.adminActions.refund.run(ctx, refundForm(o, { amount: "7.50", reason: "damaged" }))).ok);
  o = await D.getOrder(ctx, r.orderId);
  assert.deepEqual(R.refundsOf(o).map((x) => [x.n, x.amount, x.reason, x.state]), [[1, 500, "customer_request", "pending"], [2, 750, "damaged", "pending"]]);
  assert.equal(R.refundedCents(o), o.total);
  assert.match((await def.adminActions.refund.run(ctx, refundForm(o, { amount: "0.01" }))).error, /nothing left to refund/);
  const journal = JSON.stringify(o.refunds);
  for (const secret of ["Camille", "camille@example.org", "Example street", "Plush"]) assert.ok(!journal.includes(secret), `the journal holds no « ${secret} »`);
  assert.match(JSON.stringify(await def.adminPanel(ctx, {})), /Refunded €12\.50/);
  assert.deepEqual(ctx.calls.log.filter((l) => l.action === "shop.refunded").map((l) => l.data.amount), ["€5.00", "€7.50"]);
  assert.ok(ctx.calls.log.every((l) => !/Camille|example\.org/.test(JSON.stringify(l))));
});

test("a double click refunds once: the same window sent twice finds its journal line and never calls the payment module again", async () => {
  const ctx = mk();
  const r = await place(ctx, await product(ctx));
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  const o = await D.getOrder(ctx, r.orderId);
  const same = refundForm(o, { amount: "4" });
  const both = await Promise.all([def.adminActions.refund.run(ctx, same), def.adminActions.refund.run(ctx, same), def.adminActions.refund.run(ctx, same)]);
  assert.equal(ctx.refundCalls.length, 1, "one refund asked of the payment module");
  assert.equal(both.filter((x) => /will go back/.test(x.ok ?? "")).length, 1);
  assert.equal(both.filter((x) => x.ok === en.refundAlready).length, 2, "the others are told it was already made");
  assert.equal(R.refundsOf(await D.getOrder(ctx, r.orderId)).length, 1);
  assert.equal(R.refundedCents(await D.getOrder(ctx, r.orderId)), 400);
  assert.match((await def.adminActions.refund.run(ctx, refundForm(o, { n: "5", amount: "1" }))).error, /changed/, "a window that is out of date is refused");
  assert.equal(ctx.refundCalls.length, 1);
});

test("a refund says what is wrong in plain words with the next step, keeps what was typed, and a refusal writes nothing", async () => {
  const ctx = mk();
  const r = await place(ctx, await product(ctx));
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  const o = await D.getOrder(ctx, r.orderId);
  const run = (over) => def.adminActions.refund.run(ctx, refundForm(o, over));
  assert.match((await run({ amount: "abc" })).errors.amount, /Write an amount, for example 12\.50/);
  assert.match((await run({ confirm: "" })).errors.confirm, /Tick the box/);
  assert.match((await run({ reason: "because" })).errors.reason, /Choose a reason/);
  assert.equal(ctx.refundCalls.length, 0);
  ctx.failRefund.reason = "unavailable";
  assert.match((await run({})).error, /Nothing is confirmed\. Check the refund in your payment module account before you try again/);
  ctx.failRefund.reason = "rejected";
  assert.match((await run({})).error, /refused this refund\. Check the amount/);
  ctx.failRefund.reason = "rejected_key";
  assert.match((await run({})).error, /not ready\. Open its page/);
  assert.equal(R.refundsOf(await D.getOrder(ctx, r.orderId)).length, 0, "nothing is written when the payment module did not refund");
  ctx.failRefund.reason = "";
  // The payment module is asked what is left: a refund it already knows about lowers the room.
  ctx.status.get(o.payment.providerRef).refunded = 1000;
  assert.match((await run({ amount: "5" })).errors.amount, /most you can refund is €2\.50/);
  ctx.status.get(o.payment.providerRef).refunded = 0;
  ctx.status.set(o.payment.providerRef, { ok: false });
  assert.match((await run({})).error, /did not answer/);
  for (const text of Object.entries(en).filter(([k]) => /^errRefund/.test(k)).map(([, v]) => v)) assert.ok(!/error \d|undefined|stack|500/i.test(text), text);
});

test("a refund needs the Administration's sensitive right, never the editing right; a manual payment or a real-money payment has nothing to refund", async () => {
  const ctx = mk();
  const r = await place(ctx, await product(ctx));
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  const o = await D.getOrder(ctx, r.orderId);
  const editor = mk({ rights: ["manage", "email.view"], store: ctx.api.store });
  assert.ok((await def.adminActions.refund.run(editor, refundForm(o))).error, "managing the shop is not enough");
  assert.deepEqual((await def.adminPanel(editor, {})).find((b) => b.type === "table" && b.columns[0] === "Order").rowActions.map((a) => a.label), ["Open", "Export customer data", "Send a new tracking link", "Mark as paid"]);
  assert.deepEqual((await def.adminPanel(editor, { query: { refund: r.orderId } })).filter((b) => b.type === "adminForm" && b.action === "refund"), []);
  const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }]);
  const person = (level, rights) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
  const may = (u, name) => { const d = decideAdminAction(u, "shop", def.adminActions, name); return Boolean(d && "handler" in d); };
  assert.equal(may(person("admin", []), "refund"), true); assert.equal(may(person("editor", ["shop:open"]), "refund"), false);
  assert.equal(may(person("none", ["shop:open", "shop:manage"]), "refund"), false); assert.equal(may(person("none", ["shop:open", "shop:setup"]), "refund"), true);
  const manual = await place(ctx, await product(ctx, { title: "Plush hare" }), { online: false });
  await O.markPaid(ctx, manual.orderId, { eventId: "m1" });
  assert.deepEqual(await R.refund(ctx, manual.orderId, { n: 1, amount: 100, reason: "other" }), { ok: false, reason: "nothing" });
  const live = await place(ctx, await product(ctx, { title: "Plush owl" }));
  await pay(ctx, live.orderId, await refOf(ctx, live.orderId));
  const lo = await D.getOrder(ctx, live.orderId); lo.payment.mode = "live"; await D.saveOrder(ctx, lo);
  assert.deepEqual(await R.refund(ctx, live.orderId, { n: 1, amount: 100, reason: "other" }), { ok: false, reason: "live" });
  assert.match((await def.adminPanel(ctx, { query: { refund: live.orderId } })).find((b) => b.type === "banner").text, /not available in this version/);
  assert.equal(ctx.refundCalls.length, 0);
});

test("a lost answer then a retry never makes a second refund: the line is written first, and the retry compares what the payment module shows", async () => {
  const ctx = mk();
  const r = await place(ctx, await product(ctx));
  const ref = await refOf(ctx, r.orderId);
  await pay(ctx, r.orderId, ref);
  // The payment module executes the refund but its answer is lost.
  ctx.failRefund.reason = "unavailable"; ctx.failRefund.executes = true;
  const first = await def.adminActions.refund.run(ctx, refundForm(await D.getOrder(ctx, r.orderId), { amount: "4" }));
  assert.match(first.error, /Nothing is confirmed/);
  assert.equal(ctx.refundCalls.length, 1);
  let o = await D.getOrder(ctx, r.orderId);
  assert.deepEqual(R.refundsOf(o).map((x) => [x.n, x.amount, x.state, x.before]), [[1, 400, "requested", 0]], "the line was written before the call and stays");
  assert.equal(Ret.holdReason(o), "refund_open");
  // A different refund on top is refused while this one is unsettled.
  assert.match((await def.adminActions.refund.run(ctx, refundForm(o, { n: "2", amount: "1" }))).error, /waiting for confirmation/);
  // The window reopens on the same line; the retry sees the payment module's refunded amount and sends nothing.
  const form = dialog(await def.adminPanel(ctx, { query: { refund: r.orderId } }));
  assert.equal(form.fields.find((x) => x.name === "n").value, "1"); assert.equal(form.fields.find((x) => x.name === "amount").value, "4.00");
  ctx.failRefund.reason = "";
  assert.ok((await def.adminActions.refund.run(ctx, refundForm(o, { n: "1", amount: "4" }))).ok);
  assert.equal(ctx.refundCalls.length, 1, "no second refund");
  o = await D.getOrder(ctx, r.orderId);
  assert.deepEqual(R.refundsOf(o).map((x) => [x.amount, x.state]), [[400, "pending"]]);
  assert.equal(R.refundedCents(o), 400);
  // When the module shows nothing refunded, the same line is requested again (and only once more).
  const r2 = await place(ctx, await product(ctx, { title: "Plush owl" }));
  await pay(ctx, r2.orderId, await refOf(ctx, r2.orderId));
  ctx.failRefund.reason = "unavailable"; ctx.failRefund.executes = false;
  await def.adminActions.refund.run(ctx, refundForm(await D.getOrder(ctx, r2.orderId), { amount: "3" }));
  ctx.failRefund.reason = "";
  assert.ok((await def.adminActions.refund.run(ctx, refundForm(await D.getOrder(ctx, r2.orderId), { n: "1", amount: "3" }))).ok);
  assert.deepEqual(ctx.refundCalls.slice(1).map((c) => [c.amount, c.idempotencyKey.endsWith(":rf:main:1")]), [[300, true], [300, true]]);
  assert.equal(R.refundedCents(await D.getOrder(ctx, r2.orderId)), 300);
  // A stale unconfirmed refund shows "Refund to check"; the export holds no private note; an erased order takes no tracking number.
  assert.equal(R.staleRefund(await D.getOrder(ctx, r.orderId), Date.now() + 46 * DAY), true);
  const q = await delivered(ctx, await product(ctx, { title: "Plush hare" }));
  assert.ok(!JSON.stringify(await X.customerData(ctx, q.orderId)).includes("Wrap as a gift"));
  await Ret.erase(ctx, q.orderId, { manual: true });
  await O.updateOrder(ctx, q.orderId, { tracking: "TRK-9" });
  assert.equal((await D.getOrder(ctx, q.orderId)).tracking, "");
});

// ── 3. The second payment (S-4) ─────────────────────────────────────────────────────────────────────────────────
async function twoPages(ctx) {
  const r = await place(ctx, await product(ctx));
  const o1 = await D.getOrder(ctx, r.orderId);
  const ref1 = o1.payment.providerRef;
  await P.startPayment(ctx, o1, r.token, await P.chosenProvider(ctx));          // « Try again »: a second page for the same order
  const ref2 = await refOf(ctx, r.orderId);
  assert.notEqual(ref1, ref2);
  return { r, ref1, ref2 };
}
const notify = (ctx, providerRef) => def.services["payment.consumer"].notify(ctx, { providerRef });
const setPaid = (ctx, ref, amount = 1250) => ctx.status.set(ref, { ok: true, state: "paid", amount, currency: "EUR", refunded: 0 });

for (const order of [["the current page is paid first, then an older one", "current"], ["an older page is paid first, then the current one", "older"]]) {
  test(`S-4 · ${order[0]}: the second payment is recorded with its amount, shown as ONE thing to do, and refunded from the same window`, async () => {
    const ctx = mk();
    const { r, ref1, ref2 } = await twoPages(ctx);
    const [first, second] = order[1] === "current" ? [ref2, ref1] : [ref1, ref2];
    setPaid(ctx, first); assert.equal((await notify(ctx, first)).ok, true);
    let o = await D.getOrder(ctx, r.orderId);
    assert.equal(o.state, "paid"); assert.equal(o.payment.providerRef, first); assert.equal(o.doublePaid, undefined);
    setPaid(ctx, second); await new Promise((x) => setTimeout(x, 5));
    assert.equal((await notify(ctx, second)).ok, true);
    o = await D.getOrder(ctx, r.orderId);
    assert.equal(o.state, "paid", "the order is paid once");
    assert.deepEqual([o.doublePaid.ref, o.doublePaid.amount, o.doublePaid.currency, o.doublePaid.refunded], [second, 1250, "EUR", false], "never ignored silently");
    assert.equal(o.history.filter((h) => h.s === "double_paid").length, 1);
    await P.consumer.notify(ctx, { providerRef: second });                                        // the same notification again
    assert.equal((await D.getOrder(ctx, r.orderId)).history.filter((h) => h.s === "double_paid").length, 1, "recorded once");
    const blocks = await def.adminPanel(ctx, {});
    const banners = blocks.filter((b) => b.type === "banner" && /paid twice/.test(b.text));
    assert.equal(banners.length, 1); assert.equal(banners[0].href, `?refund=${r.orderId}&payment=second`);
    const row = blocks.find((b) => b.type === "table" && b.columns[0] === "Order").rows[0];
    assert.deepEqual([row[4].text, row[4].badge], ["Second payment to refund", "warn"]);
    assert.equal(await def.adminBadge(ctx) >= 1, true);
    const form = dialog(await def.adminPanel(ctx, { query: { refund: r.orderId, payment: "second" } }));
    assert.match(form.title, /Refund the second payment/); assert.equal(form.submitLabel, "Refund the second payment");
    assert.equal(form.fields.find((x) => x.name === "amount").value, "12.50"); assert.equal(form.fields.find((x) => x.name === "reason").value, "duplicate_payment");
    assert.ok((await def.adminActions.refund.run(ctx, { ...refundForm(o), payment: "second" })).ok);
    assert.equal(ctx.refundCalls.length, 1); assert.equal(ctx.refundCalls[0].providerRef, second, "the SECOND payment is the one refunded, never the first");
    assert.equal(ctx.refundCalls[0].idempotencyKey, `${r.orderId}:rf:second:1`);
    o = await D.getOrder(ctx, r.orderId);
    assert.equal(o.doublePaid.refunded, true); assert.equal(R.secondDue(o), null);
    assert.equal((await def.adminPanel(ctx, {})).filter((b) => b.type === "banner" && /paid twice/.test(b.text)).length, 0, "done: nothing left to show");
    assert.equal(o.state, "paid");
  });
}

test("S-4 · a site no payment module can call is covered: the scheduled pass reads the other pages of a paid order for a few days", async () => {
  const ctx = mk();
  const { r, ref1, ref2 } = await twoPages(ctx);
  setPaid(ctx, ref2); await P.refreshOrder(ctx, await D.getOrder(ctx, r.orderId));
  assert.equal((await D.getOrder(ctx, r.orderId)).state, "paid");
  assert.equal(await P.pollOtherAttempts(ctx), 1);
  assert.equal((await D.getOrder(ctx, r.orderId)).doublePaid, undefined, "the older page is not paid: nothing to say");
  setPaid(ctx, ref1);
  assert.equal(await P.pollOtherAttempts(ctx, Date.now() + 60_000), 0, "not again within two minutes");
  assert.equal(await P.pollOtherAttempts(ctx, Date.now() + 5 * 60_000), 1);
  const o = await D.getOrder(ctx, r.orderId);
  assert.deepEqual([o.doublePaid.ref, o.doublePaid.amount], [ref1, 1250]);
  assert.equal(await P.pollOtherAttempts(ctx, Date.now() + 10 * 60_000), 0, "recorded: not read again");
  assert.equal(await P.pollOtherAttempts(ctx, Date.now() + 4 * DAY), 0, "and never after the window");
  assert.ok(def.tasks.payments.run, "the scheduled pass runs it");
});

test("S-4 · an older page that is NOT paid changes nothing (the former behaviour is kept)", async () => {
  const ctx = mk();
  const { r, ref1, ref2 } = await twoPages(ctx);
  setPaid(ctx, ref2); await notify(ctx, ref2);
  ctx.status.set(ref1, { ok: true, state: "expired", amount: 1250, currency: "EUR", refunded: 0 });
  await new Promise((x) => setTimeout(x, 5));
  await notify(ctx, ref1);
  const o = await D.getOrder(ctx, r.orderId);
  assert.deepEqual([o.state, o.payment.providerRef, o.payment.state, o.doublePaid], ["paid", ref2, "paid", undefined]);
});

// ── 4. Retention and erasure ────────────────────────────────────────────────────────────────────────────────────
test("the delay is a setting between 14 and 400 days, 30 by default, advanced, with its unit; it is read with its floor and its ceiling", () => {
  const s = manifest.settings.find((x) => x.key === "retentionDays");
  assert.deepEqual([s.type, s.default, s.min, s.max, s.advanced, s.unit.en, s.unit.fr], ["number", 30, 14, 400, true, "days", "jours"]);
  assert.ok(s.help.en.length <= 60 && s.help.fr.length <= 60 && s.label.en.length <= 60 && !/:/.test(s.label.en + s.label.fr));
  const days = (v) => L.retentionDaysOf({ setting: () => v });
  assert.deepEqual([days(undefined), days(""), days(5), days(14), days("60"), days(400), days(9999), days("abc")], [30, 30, 14, 14, 60, 400, 400, 30]);
});

test("customer data is erased N days after the order ends, not before; what accounting needs stays, and nothing else", async () => {
  const settings = {};
  const ctx = mk({ settings });
  const p = await product(ctx);
  const r = await delivered(ctx, p);
  const before = await D.getOrder(ctx, r.orderId);
  const end = Ret.endedAt(before);
  assert.ok(Math.abs(end - Date.now()) < 5000, "the clock starts when the order is delivered");
  assert.deepEqual(await Ret.runRetention(ctx, end + 29 * DAY), { erased: 0, scanned: 1 });
  assert.equal((await D.getOrder(ctx, r.orderId)).customer.name, "Camille Lune", "day 29: nothing yet");
  settings.retentionDays = 60;
  assert.equal((await Ret.runRetention(ctx, end + 31 * DAY)).erased, 0, "the setting is read each time");
  settings.retentionDays = 5;                                                     // under the floor: 14
  assert.equal((await Ret.runRetention(ctx, end + 13 * DAY)).erased, 0);
  settings.retentionDays = undefined;
  const queued = await ctx.api.store.page("outbox", { limit: 50 });
  assert.ok(queued.items.some((x) => x.data.orderId === r.orderId), "an e-mail of this order is still waiting");
  assert.equal((await Ret.runRetention(ctx, end + 31 * DAY)).erased, 1);
  const o = await D.getOrder(ctx, r.orderId);
  assert.deepEqual(o.customer, { name: "", email: "", address: "" });
  assert.deepEqual([o.tracking, o.privateNote, o.payment.checkoutUrl, o.linkResends], ["", "", undefined, undefined]);
  assert.ok(o.erased.at);
  // KEPT: id, number, date, lines, totals, tax, shipping price and country, payment reference, accepted terms, journal.
  assert.deepEqual([o.number, o.state, o.total, o.includedTax, o.currency, o.terms.id], [before.number, "delivered", 1250, before.includedTax, "EUR", TERMS_ID]);
  assert.deepEqual(o.lines.map((l) => [l.title, l.qty, l.unit, l.sum]), [["Plush fox", 1, 1250, 1250]]);
  assert.equal(o.payment.providerRef, before.payment.providerRef); assert.equal(o.at.getTime(), before.at.getTime()); assert.equal(o.shipping.price, before.shipping.price);
  const kept = JSON.stringify(o);
  for (const personal of ["Camille", "camille@example.org", "Example street", "TRK-0001", "Wrap as a gift"]) assert.ok(!kept.includes(personal), `« ${personal} » is gone`);
  assert.ok(!(await ctx.api.store.page("outbox", { limit: 50 })).items.some((x) => x.data.orderId === r.orderId), "the waiting e-mail went with it");
  assert.equal(await D.findOrderByToken(ctx, r.token), null, "the private tracking link stops working");
  assert.equal((await def.page(ctx, { segments: ["track", r.token] })).notFound, true);
  assert.deepEqual(ctx.calls.log.filter((l) => l.action === "shop.erased").map((l) => l.data), [{ orders: 1 }], "the journal of the core says how many, never whose");
  assert.ok(!JSON.stringify(ctx.calls.log).includes("Camille"));
  // Idempotent: again changes nothing, writes nothing.
  const snap = JSON.stringify(await D.getOrder(ctx, r.orderId));
  assert.equal((await Ret.runRetention(ctx, end + 400 * DAY)).erased, 0);
  assert.equal(JSON.stringify(await D.getOrder(ctx, r.orderId)), snap);
  assert.deepEqual(await Ret.erase(ctx, r.orderId, { manual: true }), { ok: true, already: true });
  assert.equal(ctx.calls.log.filter((l) => l.action === "shop.erased").length, 1);
});

test("the clock starts at delivery, cancellation or expiry, never earlier; an order still going on is never erased", async () => {
  const ctx = mk();
  const p = await product(ctx, { onHand: "20" });
  const waiting = await place(ctx, p);
  const paid = await place(ctx, p); await pay(ctx, paid.orderId, await refOf(ctx, paid.orderId));
  const shipped = await place(ctx, p); await pay(ctx, shipped.orderId, await refOf(ctx, shipped.orderId)); await O.setState(ctx, shipped.orderId, "shipped", { tracking: "TRK-1" });
  const cancelled = await place(ctx, p, { online: false }); await O.setState(ctx, cancelled.orderId, "cancelled");
  const expired = await place(ctx, p, { online: false }); const eo = await D.getOrder(ctx, expired.orderId);
  await D.saveOrder(ctx, { ...eo, holdUntil: Date.now() - 1 });        // only this one has waited too long
  await O.expireOrders(ctx);
  assert.equal((await D.getOrder(ctx, expired.orderId)).state, "expired");
  const far = Date.now() + 1000 * DAY;
  assert.equal((await Ret.runRetention(ctx, far)).erased, 2, "only the cancelled and the expired orders");
  for (const id of [waiting.orderId, paid.orderId, shipped.orderId]) assert.equal((await D.getOrder(ctx, id)).customer.name, "Camille Lune", "still going on");
  for (const id of [cancelled.orderId, expired.orderId]) assert.equal((await D.getOrder(ctx, id)).customer.name, "");
  assert.equal(Ret.endedAt(await D.getOrder(ctx, waiting.orderId)), null);
  assert.deepEqual(await Ret.erase(ctx, paid.orderId, { manual: true }), { ok: false, reason: "open" });
});

test("a hold stops the erasure: a dispute marked by the team, an unconfirmed refund, a second payment, a payment for a cancelled order; it ends when it is settled", async () => {
  const ctx = mk();
  const p = await product(ctx, { onHand: "20" });
  const far = Date.now() + 100 * DAY;
  // dispute
  const a = await delivered(ctx, p);
  await def.adminActions.saveOrder.run(ctx, { id: a.orderId, hold: "on" });
  assert.equal((await Ret.runRetention(ctx, far)).erased, 0); assert.equal(Ret.holdReason(await D.getOrder(ctx, a.orderId)), "dispute");
  assert.deepEqual(await Ret.erase(ctx, a.orderId, { manual: true }), { ok: false, reason: "hold", hold: "dispute" }, "even a manual erasure waits");
  assert.match((await def.adminActions.eraseNow.run(ctx, { id: a.orderId })).error, /kept for a dispute/);
  const listed = (await def.adminPanel(ctx, {})).find((b) => b.type === "table" && b.columns[0] === "Order").rows.find((x) => x[4].text === "Erasure on hold");
  assert.ok(listed, "the list says the erasure is on hold");
  assert.ok(!dialog(await def.adminPanel(ctx, { query: { order: a.orderId } })).secondaryAction, "no erase button while on hold");
  await def.adminActions.saveOrder.run(ctx, { id: a.orderId });
  assert.equal((await Ret.runRetention(ctx, far)).erased, 1, "the hold lifted: it goes");
  // open refund: held until the payment module confirms it (settled by the scheduled pass), but never longer than 45 days
  const b = await delivered(ctx, p);
  ctx.refundCounts.on = false;                                       // the payment module has accepted the refund but does not count it yet
  assert.ok((await def.adminActions.refund.run(ctx, refundForm(await D.getOrder(ctx, b.orderId), { amount: "3" }))).ok);
  assert.equal(Ret.holdReason(await D.getOrder(ctx, b.orderId)), "refund_open");
  const mid = Date.now() + 40 * DAY;
  assert.equal((await Ret.runRetention(ctx, mid)).erased, 0, "the refund is not confirmed: the data stays");
  ctx.status.get(await refOf(ctx, b.orderId)).refunded = 300;       // the payment module now says it is done
  assert.equal((await Ret.runRetention(ctx, mid)).erased, 1, "settled, then more than the delay since the refund: it goes");
  assert.equal(R.refundsOf(await D.getOrder(ctx, b.orderId))[0].state, "refunded");
  // a refund the module never confirms stops holding after 45 days
  const c = await delivered(ctx, p);
  assert.ok((await def.adminActions.refund.run(ctx, refundForm(await D.getOrder(ctx, c.orderId), { amount: "1" }))).ok);
  assert.equal(R.hasOpenRefund(await D.getOrder(ctx, c.orderId), Date.now() + 46 * DAY), false);
  // a second payment to give back
  ctx.refundCounts.on = true;
  const d = await twoPages(ctx);
  setPaid(ctx, d.ref2); await notify(ctx, d.ref2); setPaid(ctx, d.ref1); await new Promise((x) => setTimeout(x, 5)); await notify(ctx, d.ref1);
  await O.setState(ctx, d.r.orderId, "shipped", { tracking: "T" }); await O.setState(ctx, d.r.orderId, "delivered");
  assert.equal(Ret.holdReason(await D.getOrder(ctx, d.r.orderId)), "second_payment");
  assert.ok((await def.adminActions.refund.run(ctx, { ...refundForm(await D.getOrder(ctx, d.r.orderId)), payment: "second" })).ok);
  assert.equal(Ret.holdReason(await D.getOrder(ctx, d.r.orderId)), "refund_open", "then the unconfirmed refund holds it");
  // a payment that arrived for a cancelled order
  const e = await place(ctx, p);
  await O.setState(ctx, e.orderId, "cancelled");
  setPaid(ctx, await refOf(ctx, e.orderId)); await P.refreshOrder(ctx, await D.getOrder(ctx, e.orderId));
  assert.equal((await D.getOrder(ctx, e.orderId)).flag, "paid_after_cancel");
  assert.equal(Ret.holdReason(await D.getOrder(ctx, e.orderId)), "refund_due");
  assert.ok((await def.adminActions.refund.run(ctx, refundForm(await D.getOrder(ctx, e.orderId)))).ok, "it is refunded from the same window");
  const fresh = await D.getOrder(ctx, e.orderId);
  assert.equal(fresh.flag, "", "the money went back: nothing left to decide"); assert.equal(Ret.holdReason({ ...fresh, refunds: fresh.refunds.map((x) => ({ ...x, state: "refunded" })) }), "");
});

test("erasing by hand: for an order that is over, with the loss said first; refused while it goes on or is on hold; for the Administration only", async () => {
  const ctx = mk();
  const p = await product(ctx);
  const r = await delivered(ctx, p);
  const f = dialog(await def.adminPanel(ctx, { query: { order: r.orderId } }));
  assert.equal(f.secondaryAction.label, "Erase customer data now"); assert.equal(f.secondaryAction.action, "eraseNow");
  for (const word of ["name", "address", "e-mail", "private note", "tracking number", "cannot be undone", "order number", "items", "amounts", "tax", "payment reference"]) assert.match(f.secondaryAction.confirm, new RegExp(word), `the confirmation says « ${word} »`);
  const manager = mk({ rights: ["manage", "email.view"], store: ctx.api.store });
  assert.ok((await def.adminActions.eraseNow.run(manager, { id: r.orderId })).error);
  assert.ok(!dialog(await def.adminPanel(manager, { query: { order: r.orderId } })).secondaryAction, "no button for who may not use it");
  assert.equal((await D.getOrder(ctx, r.orderId)).customer.name, "Camille Lune");
  assert.match((await def.adminActions.eraseNow.run(ctx, { id: r.orderId })).ok, /Customer data erased\. The order number, items, amounts and payment reference stay/);
  assert.equal((await D.getOrder(ctx, r.orderId)).customer.email, "");
  const after = dialog(await def.adminPanel(ctx, { query: { order: r.orderId } }));
  assert.ok(!after.secondaryAction && !after.fields.some((x) => ["address", "name", "email", "note", "hold"].includes(x.name)), "an erased order shows no personal field");
  assert.equal((await def.adminPanel(ctx, {})).find((b) => b.type === "table" && b.columns[0] === "Order").rows[0][4].text, "Data erased");
  const open = await place(ctx, p, { online: false });
  assert.match((await def.adminActions.eraseNow.run(ctx, { id: open.orderId })).error, /not over/);
  assert.equal((await def.adminActions.saveOrder.run(ctx, { id: r.orderId, note: "Camille called", details: "1", firstName: "Camille", lastName: "Lune" })).ok !== undefined, true);
  assert.equal((await D.getOrder(ctx, r.orderId)).privateNote, "", "no note is written on an erased order");
  assert.equal((await D.getOrder(ctx, r.orderId)).customer.name, "");
});

test("an order written before this task (no history of its end, no journal, no hold, no erased mark) keeps working in the list, the window, the export and the erasure", async () => {
  const ctx = mk();
  const r = await place(ctx, await product(ctx), { online: false });
  const row = await ctx.api.store.get(r.orderId);
  const { history, refunds, hold, erased, doublePaid, ...old } = row.data;
  await ctx.api.store.update(r.orderId, { ...old, state: "delivered", history: [] }, { key: row.key });
  const o = await D.getOrder(ctx, r.orderId);
  assert.ok(Math.abs(Ret.endedAt(o) - o.at.getTime()) < 1, "no event in the history: the day the order was written");
  assert.deepEqual([R.refundsOf(o), R.secondDue(o), R.refundable(o), Ret.holdReason(o)], [[], null, 0, ""]);
  assert.ok((await def.adminPanel(ctx, {})).length > 3);
  assert.ok(dialog(await def.adminPanel(ctx, { query: { order: r.orderId } })).secondaryAction);
  assert.equal((await X.customerData(ctx, r.orderId)).orders.length, 1);
  assert.equal((await Ret.runRetention(ctx, o.at.getTime() + 31 * DAY)).erased, 1);
  const bare = await ctx.api.store.add("orders", { number: "N-1", lines: [], state: "awaiting_payment", total: 1, currency: "EUR", customer: { name: "", email: "", address: "" }, history: [] }, { key: "k1" });
  assert.equal((await Ret.runRetention(ctx, Date.now() + 1000 * DAY)).erased, 0, "a bare old order is left alone");
  assert.ok(bare);
});

// ── 5. The legal pages say what is true ─────────────────────────────────────────────────────────────────────────
test("the legal pages say exactly the delay in force and what is kept for the accounts; a changed setting marks the saved pages « Details changed »", async () => {
  const settings = { retentionDays: 45 };
  const ctx = mk({ settings });
  const identity = await St.readIdentity(ctx);
  const facts = await Legal.factsOf(ctx, identity);
  assert.equal(facts.retentionDays, 45);
  for (const lang of Legal.LANGS) {
    const text = Legal.generate("terms", lang, facts);
    assert.match(text, /\b45\b/, `${lang}: the number in force`);
    assert.doesNotMatch(text, /\b30\b/);
  }
  const t = Legal.generate("notice", "en", facts);
  for (const part of ["delivered, cancelled or expired", "longer while a dispute is open", "what the law requires for our accounts", "nothing personal", "order number", "payment reference"]) assert.match(t, new RegExp(part), `en: « ${part} »`);
  const f = Legal.generate("notice", "fr", facts);
  for (const part of ["après la livraison, l'annulation ou l'expiration", "tant qu'un litige est ouvert", "ce que la loi exige pour notre comptabilité", "Rien de personnel", "référence du paiement"]) assert.match(f, new RegExp(part), `fr: « ${part} »`);
  assert.doesNotMatch(t + f, /conform|compliant|conforme|7 years|sept ans/i, "no promise of compliance and no duration that was not checked");
  assert.equal((await Legal.publish(ctx, "terms", Legal.generateAll("terms", facts), facts)).changed, true);
  assert.equal((await Legal.states(ctx, facts)).terms, "published");
  settings.retentionDays = 90;
  const facts2 = await Legal.factsOf(ctx, identity);
  assert.equal((await Legal.states(ctx, facts2)).terms, "changed", "the saved text was written for 45 days");
  assert.equal((await Legal.publish(ctx, "terms", Legal.generateAll("terms", facts2), facts2)).changed, true);
  assert.equal((await Legal.states(ctx, facts2)).terms, "published");
  assert.match((await Legal.current(ctx, "terms")).texts.fr, /90 jours/);
  assert.match(manifest.privacy.en, /erased after the delay the site team has set/); assert.match(manifest.privacy.fr, /effacés après le délai fixé/);
});

// ── 6. The export of one customer's data ────────────────────────────────────────────────────────────────────────
test("the export holds one customer's own orders only, is for who may see contact details, and is rate-limited", async () => {
  const ctx = mk();
  const p = await product(ctx, { onHand: "30" });
  const a1 = await place(ctx, p), a2 = await place(ctx, p, { who: { ...good, email: "CAMILLE@example.org" } });
  const other = await place(ctx, p, { who: { ...good, firstName: "Lune", lastName: "Douce", email: "lune_douce@example.org" } });
  const data = await X.customerData(ctx, a1.orderId);
  assert.deepEqual(data.orders.map((o) => o.number).sort(), [(await D.getOrder(ctx, a1.orderId)).number, (await D.getOrder(ctx, a2.orderId)).number].sort(), "the same e-mail address, whatever the case");
  const text = JSON.stringify(data);
  assert.ok(text.includes("camille@example.org".toLowerCase()) && text.includes("Plush fox") && !text.includes("lune_douce") && !text.includes((await D.getOrder(ctx, other.orderId)).number), "nobody else's data");
  assert.ok(!/providerRef|tr_k|re_/.test(text), "no reference of the payment module");
  assert.equal(def.adminDownloads.customerData.right, "email.view");
  assert.ok(manifest.rights.some((r) => r.id === "email.view" && r.sensitive === true && r.default.editor === false));
  assert.equal(def.adminDownloads.customerData.contentType, "application/json");
  const out = async (params) => { let s = ""; for await (const chunk of def.adminDownloads.customerData.generate(ctx, params)) s += chunk; return JSON.parse(s); };
  assert.equal((await out({ id: a1.orderId })).orders.length, 2);
  assert.deepEqual(await out({ id: "../x" }), { error: "unknown order" });
  assert.deepEqual(await out({ id: "nope" }), { error: "unknown order" });
  let limited = false;
  for (let i = 0; i < L.LIMITS.exportsPerHour + 2; i++) if ((await out({ id: a1.orderId })).error?.includes("too many")) limited = true;
  assert.equal(limited, true, "rate-limited");
  const blocks = await def.adminPanel(ctx, { query: { export: a1.orderId } });
  assert.deepEqual(blocks.map((b) => b.type), ["heading", "links", "download"]); assert.deepEqual(blocks[2].params, { id: a1.orderId }); assert.equal(blocks[2].name, "customerData");
  const noRight = await def.adminPanel(mk({ rights: ["manage"], store: ctx.api.store }), { query: { export: a1.orderId } });
  assert.ok(!noRight.some((b) => b.type === "download"));
});

// ── 7. The AI assistant never sees a customer's personal data ───────────────────────────────────────────────────
const PERSONAL = /(^|[^a-z])(name|first_?name|last_?name|surname|address|street|city|zip|postcode|e-?mail|mail|phone|mobile|tel|customer|buyer|recipient|contact)([^a-z]|$)/i;
/** Every tool an assistant could call in a module: its declaration (the manifest), its handler, and the words of its arguments and results. */
function toolsOf(manifestJson, definition) {
  const declared = manifestJson.mcp ?? [];
  const handlers = Object.keys(definition.mcp ?? {});
  return { declared, handlers };
}
for (const [id, manifestJson, definition] of [["shop", manifest, def], ["payment-mollie", mollieManifest, mollieDef]]) {
  test(`${id}: no tool for an AI assistant returns or accepts a name, an address, an e-mail address or a phone number`, () => {
    const { declared, handlers } = toolsOf(manifestJson, definition);
    assert.ok(!(manifestJson.permissions ?? []).includes("mcp"), "the module asks for no permission to expose actions to assistants");
    assert.deepEqual(declared, [], "no declared tool"); assert.deepEqual(handlers, [], "no handler");
    // If a tool is ever added, its shape is checked here: no personal word in its name, its description, its arguments or its handler's source.
    for (const tool of declared) {
      assert.ok(!PERSONAL.test(JSON.stringify(tool)), `${id}.${tool.name}: a personal word in the declaration`);
      assert.ok(!PERSONAL.test(String(definition.mcp?.[tool.name] ?? "")), `${id}.${tool.name}: a personal word in the handler`);
    }
    assert.equal(Object.keys(manifestJson.i18n?.fr ?? {}).some((k) => k.startsWith("mcp.")), false);
    // The core's catalogue of rights for assistants (default rights) cannot reach the data either: the only data routes are the order list for the person who is signed in.
    assert.equal(typeof definition.mcp, "undefined");
  });
}
test("shop: nothing the assistant could reach shows an order's personal data (the digest and the journal of the core hold order numbers and counts only)", async () => {
  const ctx = mk();
  const r = await place(ctx, await product(ctx));
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  await def.adminActions.refund.run(ctx, refundForm(await D.getOrder(ctx, r.orderId), { amount: "2" }));
  await Ret.erase(ctx, r.orderId, { manual: true });
  const everything = JSON.stringify([ctx.calls.log, (await ctx.api.store.page("mailevents", { limit: 50 })).items.map((x) => x.data), (await ctx.api.store.page("outlog", { limit: 50 })).items.map((x) => x.data)]);
  for (const personal of ["Camille", "camille@example.org", "Example street", "Brussels"]) assert.ok(!everything.includes(personal), personal);
});

// ── 8. Words ────────────────────────────────────────────────────────────────────────────────────────────────────
test("the new texts exist in English and French with the same {variables}, and the journal events are declared in both languages", () => {
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  const keys = Object.keys(en).filter((k) => /refund|Refund|erase|Erase|hold|Hold|follow|export|Export|colItems|saveOrder|keepState|fCustomer|doublePaid|noRightContact|exAddress|exNote/.test(k));
  assert.ok(keys.length > 30);
  for (const k of keys) { assert.ok(k in fr, `fr has ${k}`); assert.equal(vars(en[k]), vars(fr[k]), k); }
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  for (const e of manifest.logEvents) { assert.ok(e.label.en && e.label.fr); for (const f of e.fields ?? []) assert.ok(e.label.en.includes(`{${f.key}}`) && e.label.fr.includes(`{${f.key}}`), `${e.key} ${f.key}`); }
  assert.ok(Object.keys(en).filter((k) => /^refundReason_/.test(k)).map((k) => k.slice(13)).sort().join() === [...L.REFUND_REASONS].sort().join());
});

// ── A9: the order list and window, the public tracking page, the checkout script ──────────────────────────────────
test("A9 order window: one main button, the state choice starts on the present state, a country is named, the secondary actions live in the row menu", async () => {
  const ctx = mk(); await Ship.saveConfig(ctx, Ship.normaliseConfig("zones", { homeCountry: "BE", price_home: "5.00", price_europe: "9.00", price_world: "" }).value);
  const p = await product(ctx);
  const r = await place(ctx, p, { country: "FR" });
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  const f = dialog(await def.adminPanel(ctx, { query: { order: r.orderId } }));
  assert.equal(f.extraActions, undefined); const ship = f.fields.find((x) => x.name === "shippingInfo").value; assert.match(ship, /\(France\)/); assert.doesNotMatch(ship, /\(FR\)/);
  const state = f.fields.find((x) => x.name === "state");
  assert.ok(state.options.every((o) => o.value !== ""), "no option is « leave as it is »");
  assert.deepEqual([state.value, state.options[0].value], ["paid", "paid"]);
  assert.ok(!JSON.stringify(en).includes("Keep as it is") && !JSON.stringify(fr).includes("Laisser tel quel"));
  // Saving with the present state moves nothing and is not an error; another state moves the order.
  assert.ok((await def.adminActions.saveOrder.run(ctx, { id: r.orderId, state: "paid" })).ok);
  assert.equal((await D.getOrder(ctx, r.orderId)).state, "paid");
  assert.ok((await def.adminActions.saveOrder.run(ctx, { id: r.orderId, state: "preparing" })).ok);
  assert.equal((await D.getOrder(ctx, r.orderId)).state, "preparing");
  // Marking as paid is refused on an order that is not waiting for a payment.
  assert.equal((await def.adminActions.markPaid.run(ctx, { id: r.orderId })).error, en.errNotWaiting);
  const menu = (await def.adminPanel(ctx, {})).find((b) => b.type === "table" && b.columns[0] === "Order").rowActions.filter((a) => a.action);
  assert.deepEqual(menu.map((a) => [a.action, a.inMenu, Boolean(a.confirm)]), [["resendLink", true, true], ["markPaid", true, true]]);
});
test("A9 order list: the empty follow-up column is gone, the date has no hyphen to break on, a count in the button says how many orders to resolve", async () => {
  const ctx = mk();
  const p = await product(ctx);
  const r = await place(ctx, p);
  const table = () => def.adminPanel(ctx, {}).then((b) => ({ t: b.find((x) => x.type === "table" && x.columns[0] === "Order"), blocks: b }));
  let { t } = await table();
  assert.deepEqual(t.columns, ["Order", "State", "Total", "Date"]); assert.ok(t.rows.every((row) => row.length === 4), "four columns: a card on a phone has four lines");
  assert.match(t.rows[0][3], /^[A-Za-z]{3}\u00a0\d{1,2},\u00a0\d{4}$/, "a month in letters (never 12/07/2026, read as 12 July in Europe), no « 2026-06-15 » that the browser cuts in two lines");
  const frCtx = mk({ store: ctx.api.store }); frCtx.locale = "fr";
  assert.match((await def.adminPanel(frCtx, {})).find((x) => x.type === "table" && x.columns[0] === "Order" || x.columns?.[0] === "Commande").rows[0][3], /^\d{1,2}\u00a0\p{L}+\.?\u00a0\d{4}$/u, "the spaces cannot break: « 15 juin 2026 » stays on one line");
  // A flagged order brings the column back.
  const o = await D.getOrder(ctx, r.orderId); o.flag = "amount"; await D.saveOrder(ctx, o);
  ({ t } = await table()); assert.equal(t.columns.length, 5);
  // Paid orders to resolve: no banner, a button with the exact count.
  const links = (b) => b.filter((x) => x.type === "links").flatMap((x) => x.items.map((i) => i.label));
  o.flag = ""; o.state = "paid_to_resolve"; await D.saveOrder(ctx, o);
  let { blocks } = await table();
  assert.ok(links(blocks).includes("View the paid order to resolve")); assert.ok(!blocks.some((b) => b.type === "banner" && /resolve/.test(b.text)));
  const r2 = await place(ctx, p); const o2 = await D.getOrder(ctx, r2.orderId); o2.state = "paid_to_resolve"; await D.saveOrder(ctx, o2);
  ({ blocks } = await table()); assert.ok(links(blocks).includes("View the first of 2 paid orders to resolve"));
  assert.equal(en.toResolveOne.length < 60 && fr.toResolveOne.length < 60, true);
});
test("A9 tracking page: the state is said once with its date, the country is named and the dates are written in the language of the page", async () => {
  const ctx = mk(); await Ship.saveConfig(ctx, Ship.normaliseConfig("zones", { homeCountry: "BE", price_home: "5.00", price_europe: "9.00", price_world: "" }).value);
  const r = await place(ctx, await product(ctx), { country: "FR" });
  let html = (await def.page(ctx, { segments: ["track", r.token] })).blocks[0].html;
  assert.equal((html.match(/Waiting for payment/g) ?? []).length, 1, "the waiting state is written once");
  assert.match(html, /Shipping \(France\)/); assert.doesNotMatch(html, /\(FR\)/); assert.doesNotMatch(html.replace(/<style>.*?<\/style>/s, "").replace(/datetime="[^"]*"/g, ""), /\d{4}-\d{2}-\d{2}/, "no raw date");
  await pay(ctx, r.orderId, await refOf(ctx, r.orderId));
  html = (await def.page(ctx, { segments: ["track", r.token] })).blocks[0].html;
  assert.equal((html.match(/Paid/g) ?? []).length, 1); assert.equal((html.match(/Waiting for payment/g) ?? []).length, 1, "a step before the present one is listed once");
  const fr2 = mk({ store: ctx.api.store, settings: {} }); fr2.locale = "fr"; fr2.t = ((m) => (k, v = {}) => String(m[k] ?? k).replace(/\{(\w+)\}/g, (x, n) => (n in v ? v[n] : x)))(fr);
  const frHtml = (await def.page(fr2, { segments: ["track", r.token] })).blocks[0].html;
  assert.match(frHtml, /Livraison \(France\)/); assert.match(frHtml, /<time[^>]*>\d{1,2} \p{L}+\.? \d{4} \d{2}:\d{2}<\/time>/u);
});
test("A9 checkout script: what was typed survives every redraw of the cart, a missing country is not an error, nothing is shown that cannot work", () => {
  const src = fs.readFileSync(`${DIR}/scripts/shop.js`, "utf8");
  assert.match(src, /var draft = \{ firstName: "", lastName: "", email: "", address: "", code: "", promoOpen: false, terms: "" \}/);
  assert.match(src, /root\.addEventListener\("input"/); assert.match(src, /restore\(f, cart, focused\)/);
  assert.ok(src.indexOf("root.textContent = \"\"") < src.indexOf("function restore"), "the cart is drawn again, then what was typed is put back");
  assert.match(src, /draft\.terms === cart\.terms\.id/, "the box stays ticked only for the version it was ticked for");
  assert.doesNotMatch(src, /SHIP\.mode === "zones" \? T\.countryPick/, "no country chosen yet is not an error: the menu says it");
  const pub = fs.readFileSync(`${DIR}/public.mjs`, "utf8");
  assert.doesNotMatch(pub, /\$\{a\.available <= 0 \? " disabled" : ""\}/);
});
test("A9c order list: the date never breaks, a long name or item list is cut with « … » and complete in the tooltip, the same item is written once", async () => {
  const ctx = mk();
  const p = await product(ctx, { title: "Illustrated postcard set" });
  const who = { ...good, firstName: "Camille", lastName: "Durand-Lemoine" };
  // Three clicks on the same item: three lines in the store, one in the list.
  let token = null;
  for (let i = 0; i < 3; i++) token = (await C.addToCart(ctx, token, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now())).token;
  const r = await O.checkout(ctx, token, { ...who, country: "" }, Date.now(), { holdMs: 60_000 });
  assert.equal(r.ok, true, JSON.stringify(r));
  const t = (await def.adminPanel(ctx, {})).find((x) => x.type === "table" && x.columns[0] === "Order");
  const [first, , , date] = t.rows[0];
  const [numberText, itemsText] = first.text.split("\n"), [numberTitle, itemsTitle] = first.title.split("\n");
  assert.equal(itemsTitle, "3 × Illustrated postcard set", "one line « 3 × … », not three");
  assert.equal(itemsText, itemsTitle, "short enough to be written whole on its own line");
  assert.match(numberTitle, /Camille Durand-Lemoine$/, "the whole name is in the tooltip");
  assert.ok(numberText.length <= 36 && numberText.endsWith("…"), "the name is cut with « … » on its line");
  assert.equal(t.truncate, undefined, "the cell has two lines: the core must not squeeze it onto one");
  assert.ok(!/ /.test(date) && / /.test(date), "no space that can break the date");
  // Short texts stay whole and carry no empty tooltip difference.
  const q = await product(ctx, { title: "Mug" });
  await place(ctx, q, { who: { ...good, firstName: "Lune", lastName: "Douce" } });
  const rows = (await def.adminPanel(ctx, {})).find((x) => x.type === "table" && x.columns[0] === "Order").rows;
  const short = rows.find((row) => /Mug/.test(row[0].title));
  assert.match(short[0].text.split("\n")[1], /^1 × Mug$/); assert.equal(short[0].text.split("\n")[1], short[0].title.split("\n")[1]);
  const longItems = await product(ctx, { title: "Hand-printed linen tote bag with a very long name indeed" });
  await place(ctx, longItems);
  const cut = (await def.adminPanel(ctx, {})).find((x) => x.type === "table" && x.columns[0] === "Order").rows.find((row) => /Hand-printed/.test(row[0].title));
  assert.ok(cut[0].text.split("\n")[1].length <= 36 && cut[0].text.split("\n")[1].endsWith("…"), "a long item list is cut with « … » and complete in the tooltip");
  // The search finds an item cut in the list (the tooltip is searched too, in the core's table).
  assert.ok(rows.every((row) => typeof row[0].title === "string" && row[0].title.includes("\n")));
});
test("A9c cart: the same item added several times is one line, and « Remove » takes it away with its stock", async () => {
  const ctx = mk();
  const p = await product(ctx, { onHand: "5" });
  const price = p.variants[0].price;
  let token = null;
  for (let i = 0; i < 3; i++) token = (await C.addToCart(ctx, token, { productId: p.id, variantId: p.variants[0].id, qty: 1 }, Date.now())).token;
  const other = await product(ctx, { title: "Moon print", onHand: "5" });
  await C.addToCart(ctx, token, { productId: other.id, variantId: other.variants[0].id, qty: 1 }, Date.now());
  const view = await C.viewCart(ctx, token);
  assert.equal(view.lines.length, 2); assert.equal(view.lines[0].qty, 3); assert.equal(view.lines[0].sum, 3 * price); assert.equal(view.total, 3 * price + other.variants[0].price);
  const gone = await C.removeLine(ctx, token, view.lines[0].rid);
  assert.equal(gone.ok, true);
  const after = await C.viewCart(ctx, token);
  assert.deepEqual(after.lines.map((l) => l.title), ["Moon print"]);
  // The three pieces are for sale again.
  const again = await C.addToCart(ctx, null, { productId: p.id, variantId: p.variants[0].id, qty: 5 }, Date.now());
  assert.equal(again.ok, true, JSON.stringify(again));
});
test("A9c shipping line: the home country is named in the language of the page, not by its code", async () => {
  for (const [locale, messages, word] of [["en", en, "By zone, Belgium"], ["fr", fr, "Par zone, Belgique"]]) {
    const ctx = mk(); ctx.locale = locale; ctx.messages = messages; ctx.t = (k, v) => { let s = messages[k] ?? k; for (const [a, b] of Object.entries(v ?? {})) s = s.replaceAll(`{${a}}`, b); return s; };
    await Ship.saveConfig(ctx, Ship.normaliseConfig("zones", { homeCountry: "BE", price_home: "5.00", price_europe: "9.00", price_world: "25.00" }).value);
    const text = JSON.stringify(await def.adminPanel(ctx, {}));
    assert.ok(text.includes(word), `${locale}: ${word}`); assert.ok(!/ BE /.test(text), "no bare country code"); assert.ok(!/Inside|Dans le pays/.test(text), "the country alone, not « Inside … » / « Dans le pays … »");
  }
});
