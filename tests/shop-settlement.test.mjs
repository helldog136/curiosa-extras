// SETTLEMENT between paired shops (N9): the contract "shop.settlement" v1 (modules/shop/settlement.mjs) and its first mode, the module shop-settle-invoice.
// Two simulated shops (a workshop and a shop that sells) linked by a fake network, as tests/shop-net-orders.test.mjs; the workshop's mode is the REAL invoice module
// in its own fake context, a fake mode kept in memory, or none. Every name and amount is invented; amounts are round test numbers in cents.
// Mutation checks: an amount taken from the arguments, a stored quote used without checking its digest, an issued statement edited by a cancellation.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { plugInvoice, plugMode, fakeMode, conformance, INVOICE_MANIFEST, INVOICE_EN, INVOICE_FR } from "./helpers/settlement.mjs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { fakeResolver, PUBLIC_V4, PUBLIC_V6 } from "./helpers/fakeResolver.mjs";
import { makeTempDir, removeTempDir } from "./helpers/tmp.mjs";
import { SELLER, openShop, TERMS_ID } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems, forbiddenWords, labelProblems, toneProblems, conditionalWording, fillerPhrases } from "./helpers/ergonomics.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";
import { designValidated } from "./helpers/netDesign.mjs";

const Pair = await import("../modules/shop/pairing.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const D = await import("../modules/shop/data.mjs");
const C_ = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const NO = await import("../modules/shop/netorder.mjs");
const State = await import("../modules/shop/state.mjs");
const Settle = await import("../modules/shop/settlement.mjs");
const PA = await import("../modules/shop/pairadmin.mjs");
const Inv = await import("../modules/shop-settle-invoice/service.mjs");
const InvLib = await import("../modules/shop-settle-invoice/lib.mjs");
const invDef = (await import("../modules/shop-settle-invoice/index.mjs")).default;
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const def = (await import("../modules/shop/index.mjs")).default;
const SHOP_DIR = new URL("../modules/shop/", import.meta.url), INV_DIR = new URL("../modules/shop-settle-invoice/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, SHOP_DIR), "utf8"));
const manifest = read("module.json"), EN = read("locales/en.json"), FR = read("locales/fr.json");

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6 };
Addr.hooks.resolve = fakeResolver(HOSTS);
const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";
const SHIPPING = { mode: "zones", homeCountry: "BE", prices: { home: 500, europe: 1000, world: null }, taxRate: 0, flat: 0, pickupInfo: "" };
const CUSTOMER = { firstName: "Camille", lastName: "Sentinelle", email: "camille.sentinelle@example.org", address: "7 Rue Imaginaire, 1000 Bruxelles", country: "BE" };
const PNG_TEXT = `�PNG\r\n\u001a\n${"x".repeat(200)}`;
const art = () => `/uploads/${crypto.randomUUID()}.png`;

let n = 0;
/** A shop; a workshop gets its way of settling: "invoice" (the real module), "fake" (in memory), "notReady" (a fake mode that says it is not ready) or "none". */
function shop(name, host, { supplier = false, settings = {}, uploads = [], mode = "invoice" } = {}) {
  const key = `st${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", basePath: "shop", settings: { singleServer: true, ...settings }, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, messages: EN, locale: "en", defaultLocale: "en", locales: ["en", "fr"], mailConfigured: true, uploads });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }, { collection: "config", key: "shipping", data: SHIPPING }]);
  if (supplier) ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS }]);
  ctx.instance.id = `inst-${key}`;
  ctx.can = () => true;
  const s = { name, ctx, key, host };
  if (supplier && mode === "invoice") s.inv = plugInvoice(ctx);
  if (supplier && (mode === "fake" || mode === "notReady")) { s.fake = fakeMode({ ready: mode === "fake" }); s.unplug = plugMode(ctx, s.fake, { id: "id-fake-mode", name: "Fake mode" }); }
  return s;
}
function link(shops, net) {
  const byHost = new Map(shops.map((s) => [s.host, s]));
  for (const s of shops) {
    s.ctx.api.net = {
      request: async ({ url, method = "GET", body }) => {
        const u = new URL(url), target = byHost.get(u.host);
        if (u.pathname.startsWith("/uploads/")) {
          const f = net.files.get(u.host)?.get(u.pathname);
          return f ? { ok: true, status: 200, headers: { "content-type": f.type }, text: f.text } : { ok: true, status: 404, headers: {}, text: "" };
        }
        if (!target) return { ok: false, error: "network" };
        const fn = ROUTES[u.pathname.slice(`/m/${target.key}/`.length)];
        if (!fn) return { ok: true, status: 404, headers: {}, json: { ok: false } };
        const res = await fn(new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "content-type": "application/json", "x-forwarded-for": HOSTS[s.host] } }), target.ctx);
        const text = await res.text();
        let json; try { json = JSON.parse(text); } catch { json = undefined; }
        return { ok: true, status: res.status, headers: Object.fromEntries(res.headers), ...(json === undefined ? { text } : { json }) };
      },
    };
  }
}
const panel = (s, query = {}) => def.adminPanel(s.ctx, { query });
const run = (s, name, values = {}) => def.adminActions[name].run(s.ctx, values);
const qs = (href) => Object.fromEntries(new URLSearchParams(href.replace(/^\?/, "")));
const problems = (blocks) => adminPageErgonomicsProblems(blocks).map((p) => `${p.rule} ${p.message}`);

async function world({ mode = "invoice" } = {}) {
  const visual = art();
  const net = { files: new Map([["lune.example.test", new Map([[visual, { type: "image/png", text: PNG_TEXT }]])]]) };
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true, mode }), C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: "1.00 + 10 %" }, uploads: [visual] });
  link([S, C], net);
  const inv = await Pair.createInvite(S.ctx);
  const req = await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  assert.equal(req.ok, true, `request: ${req.reason}`);
  const pending = (await Pair.listPairings(S.ctx)).find((p) => p.state === "pending" && p.peerId === req.pairing);
  assert.equal((await Pair.approvePairing(S.ctx, pending.id, { control: req.control })).ok, true);
  const r = D.normaliseProduct({ title: "Tote", price: "40.00", stockMode: "unlimited", published: "on" });
  await S.ctx.api.store.add("products", { ...r.value, supplier: { offered: true, templateUrl: TPL, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } } });
  openShop(C.ctx, { seller: false });
  const list = await panel(C, { make: "1" });
  const form = (await panel(C, qs(list.find((b) => b.type === "table").rowActions[0].href.replace("{id}", "0")))).find((b) => b.action === "makeProduct");
  const values = Object.fromEntries(form.fields.map((f) => [f.name, f.value]));
  const made = await run(C, "makeProduct", { ...values, visual: JSON.stringify([{ src: visual }]), rights: "on", price: "80.00" });
  assert.equal(made.ok, EN.makeCreated, JSON.stringify(made));
  const cid = qs(made.redirect).preview;
  await designValidated(S, C, cid);   // the design validated by the workshop before « Put on sale » (T-084)
  assert.ok((await run(C, "setPublished", { id: cid, enabled: "1" })).ok);
  return { S, C, s: pending.id, c: req.pairing, cid, visual, net };
}
async function buy(w, qty = 1) {
  const add = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty });
  assert.equal(add.ok, true, add.reason);
  const placed = await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID });
  assert.equal(placed.ok, true, JSON.stringify(placed.errors ?? placed.reason));
  await O.markPaid(w.C.ctx, placed.orderId, { eventId: `test:${placed.orderId}` });
  await NO.settle();
  return placed.orderId;
}
async function sync(w) { for (let i = 0; i < 2; i++) { await NO.settle(); await NO.flush(w.C.ctx); await NO.flush(w.S.ctx); await NO.settle(); } }
const latest = async (s, role) => (await NO.listNetOrders(s.ctx)).filter((x) => x.role === role).sort((a, b) => b.createdAt - a.createdAt)[0];
/** An order paid, sent, accepted in one click on both sides. */
async function accepted(w, qty = 1) {
  await buy(w, qty); await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.equal(sx?.state, "requested", "the order arrived at the workshop");
  assert.equal((await NO.accept(w.S.ctx, sx)).ok, true);   // one click: the design was validated before the sale (no preview per order)
  await sync(w);
  return latest(w.S, "workshop");
}
async function mutant(dir, file, from, to) {
  const here = new URL(dir).pathname;
  let src = fs.readFileSync(path.join(here, file), "utf8");
  assert.ok(src.includes(from), "the mutation applies");
  src = src.replace(from, to).replace(/import\(`\.\/(\w+)\.mjs\$\{v\}`\)/g, (_m, f) => `import(${JSON.stringify(pathToFileURL(path.join(here, `${f}.mjs`)).href)})`);
  const tmp = makeTempDir("settle-mutant-");
  try { const f = path.join(tmp, file); fs.writeFileSync(f, src); return await import(pathToFileURL(f).href); } finally { removeTempDir(tmp); }
}

/** A valid order and quote for the contract (invented ids, round amounts). */
const SAMPLE = {
  netOrder: { id: "Order0000000000000001", number: "ORDER001", pairingId: "abcdefghijklmnop", peerName: "lune_douce", title: "Tote", qty: 2, shipZone: "europe", createdAt: Date.UTC(2026, 10, 3) },
  quote: { quoteId: "Quote0000000000000001", client: "ponmlkjihgfedcba", workshop: "abcdefghijklmnop", productId: "p1", variantId: "v1", unitCents: 1000, currency: "EUR", shipFrom: "BE",
    shipCents: { home: 500, europe: 700, world: null }, vatStatus: "notCharged", termsVersion: 1, issuedAt: Date.UTC(2026, 10, 1), validUntil: Date.UTC(2026, 10, 15) },
};
function invoiceAlone() {
  const ctx = fakeCtx({ key: `ia${++n}`, moduleId: "shop-settle-invoice", permissions: INVOICE_MANIFEST.permissions, logEvents: INVOICE_MANIFEST.logEvents, messages: INVOICE_EN, locale: "en",
    services: { "shop.settlement.consumer": { check: () => ({ ok: true, open: true }), notify: () => ({ ok: true }) } } });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.can = () => true;
  return ctx;
}
const methodsOf = (svc, ctx) => Object.fromEntries(Object.entries(svc).map(([m, fn]) => [m, (args) => fn(ctx, args)]));
const order = (i, pairingId = SAMPLE.netOrder.pairingId) => ({ ...SAMPLE.netOrder, id: `Order${String(i).padStart(16, "0")}`, number: `N${i}`, pairingId });

// ── 1. The contract ───────────────────────────────────────────────────────────────────────────────────────────
test("contract: the fake mode and the invoice module both keep shop.settlement v1 (conformance helper); the invoice module is mode « invoice », ready, no test-only switch", async () => {
  assert.equal(Settle.totalOf(SAMPLE.quote, SAMPLE.netOrder), 2 * 1000 + 700);
  assert.deepEqual(await conformance(fakeMode(), SAMPLE), []);
  const ctx = invoiceAlone();
  assert.deepEqual(await conformance(methodsOf(invDef.services["shop.settlement"], ctx), SAMPLE), []);
  const d = Settle.describeOf(invDef.services["shop.settlement"].describe(ctx));
  assert.deepEqual([d.mode, d.ready, d.testOnly, d.sandbox, d.name.en, d.name.fr], ["invoice", true, false, false, "Statement of orders", "Relevé de commandes"]);
  assert.deepEqual(INVOICE_MANIFEST.offers, [{ service: "shop.settlement", version: 1, each: true }]);
  assert.deepEqual(manifest.requires.find((r) => r.service === "shop.settlement"), { service: "shop.settlement", min: 1, optional: true }, "the shop works without any mode module");
  assert.deepEqual(manifest.offers.find((o) => o.service === "shop.settlement.consumer"), { service: "shop.settlement.consumer", version: 1 });
  // the shop never imports a mode module: only the service
  for (const f of fs.readdirSync(new URL(SHOP_DIR).pathname).filter((x) => x.endsWith(".mjs"))) assert.ok(!fs.readFileSync(new URL(f, SHOP_DIR), "utf8").includes("shop-settle-"), f);
  // the client role has nothing to do in this mode
  assert.deepEqual(await Inv.open(ctx, { ...SAMPLE, role: "client" }), { ok: false, reason: "role" });
});
test("mutation: a mode that takes the amount from the arguments fails the conformance helper", async () => {
  const Mut = await mutant(INV_DIR, "service.mjs", "shipZone: order.shipZone, ...a, date:", "shipZone: order.shipZone, ...a, totalCents: Number.isSafeInteger(args.amount) ? args.amount : a.totalCents, date:");
  const ctx = invoiceAlone();
  const svc = { describe: () => Mut.describe(), open: (c, a) => Mut.open(c, a), status: (c, a) => Mut.status(c, a), onEvent: (c, a) => Mut.onEvent(c, a), cancel: (c, a) => Mut.cancel(c, a) };
  const found = await conformance(methodsOf(svc, ctx), SAMPLE);
  assert.ok(found.some((p) => p.startsWith("status: the total comes from the quote only")), found.join("; "));
});

// ── 2. The whole path ─────────────────────────────────────────────────────────────────────────────────────────
test("path: accepted → a statement line at the workshop (amount = frozen quote) → the shop that sells sees « to be paid » → shipped → « Mark as paid » → paid on both sides; nothing of the customer in the statements", async () => {
  const w = await world();
  const sx = await accepted(w, 2);
  assert.equal(sx.state, "accepted");
  assert.equal(sx.settlement.mode, "invoice"); assert.equal(sx.settlement.state, "due");
  const [line] = w.S.inv.ctx.api.store.dump("lines");
  assert.deepEqual([line.data.qty, line.data.unitCents, line.data.itemsCents, line.data.shipCents, line.data.totalCents, line.data.currency, line.data.vatStatus], [2, 4000, 8000, 500, 8500, "EUR", "notCharged"], "unit × quantity + the quote's shipping to the customer's zone");
  assert.equal(line.data.peerName, "lune_douce");
  const cx = await latest(w.C, "client");
  assert.equal(cx.settlement.state, "due", "the shop that sells is told by a signed message");
  const row = (await panel(w.C)).find((b) => b.type === "table" && b.columns?.includes(EN.netColShop) && b.columns.includes(EN.netColOrder)).rows[0];
  assert.match(row.find((c) => c?.badge)?.title ?? "", new RegExp(EN.netSettle_due));
  // shipped: the event reaches the mode
  assert.ok((await NO.ship(w.S.ctx, sx, { tracking: "TRK-1" })).ok);
  assert.equal((await latest(w.S, "workshop")).settlement.events.shipped, true);
  // « Mark as paid » in the module's page
  const page = await invDef.adminPanel(w.S.inv.ctx, { query: {} });
  assert.deepEqual(problems(page), []);
  const lines = page.find((b) => b.type === "table");
  assert.equal(lines.searchable, true); assert.deepEqual(lines.filters, [{ column: 4 }]); assert.equal(lines.rows[0][4].text, INVOICE_EN.state_due);
  // N9 visuals review: « Mark as paid » only on a row « To be paid », in the column « To do », opening its window (never a button on every row)
  assert.equal(lines.rowActions, undefined);
  assert.deepEqual(lines.rows[0][5], { text: INVOICE_EN.markPaid, href: `?paid=${lines.rowIds[0]}` });
  const dlg = await invDef.adminPanel(w.S.inv.ctx, { query: { paid: lines.rowIds[0] } });
  assert.deepEqual([dlg[0].type, dlg[0].presentation, dlg[0].action, dlg[0].submitLabel, dlg[0].fields[0].value], ["adminForm", "dialog", "markPaid", INVOICE_EN.markPaid, lines.rowIds[0]]);
  assert.deepEqual(problems(dlg), []);
  assert.deepEqual(await invDef.adminActions.markPaid.run(w.S.inv.ctx, { id: lines.rowIds[0] }), { ok: INVOICE_EN.markedPaid, redirect: "?" });
  const after = (await invDef.adminPanel(w.S.inv.ctx, { query: {} })).find((b) => b.type === "table");
  assert.deepEqual([after.rows[0][4].text, after.rows[0][5]], [INVOICE_EN.state_paid, ""], "a paid row has nothing to do");
  assert.deepEqual((await invDef.adminPanel(w.S.inv.ctx, { query: { paid: lines.rowIds[0] } }))[0], { type: "banner", tone: "warning", text: INVOICE_EN.notDue });
  assert.deepEqual(await invDef.adminActions.markPaid.run(w.S.inv.ctx, { id: lines.rowIds[0] }), { error: INVOICE_EN.notDue }, "twice: nothing more");
  assert.equal((await latest(w.S, "workshop")).settlement.state, "paid", "read back through status, never taken from the notice");
  await sync(w);
  assert.equal((await latest(w.C, "client")).settlement.state, "paid", "paid on both sides");
  // N9-4: the shop that sells cannot check it: « Paid, according to the workshop »; the workshop reads its own word
  const crow = (await panel(w.C)).find((b) => b.type === "table" && b.columns?.includes(EN.netColShop) && b.columns.includes(EN.netColOrder)).rows[0];
  assert.match(crow.find((c) => c?.badge)?.title ?? "", new RegExp(EN.netSettleClient_paid));
  assert.equal(EN.netSettleClient_paid, "Paid, according to the workshop"); assert.equal(FR.netSettleClient_paid, "Payé, selon l'atelier");
  const wrow = (await panel(w.S)).find((b) => b.type === "table" && b.columns?.includes(EN.netColShop) && b.columns.includes(EN.netColOrder)).rows[0];
  assert.match(wrow.find((c) => c?.badge)?.title ?? "", new RegExp(EN.netSettle_paid));
  for (const c of ["lines", "statements", "refs"]) assert.ok(!/Sentinelle|Imaginaire|camille/i.test(JSON.stringify(w.S.inv.ctx.api.store.dump(c))), c);
  assert.ok(w.S.ctx.dumpLog().filter((l) => l.action === "shop.net.order").every((l) => Object.values(l.data).every((x) => /^[A-Za-z0-9_-]+$/.test(String(x)))));
  assert.ok(w.S.ctx.dumpLog().some((l) => l.action === "shop.net.order" && l.data.state === "settle_paid"), "the journal says the settlement moved, with ids and states only");
});

// ── 3. The amount ─────────────────────────────────────────────────────────────────────────────────────────────
test("amount: a stored quote whose amount was changed after it was issued is refused (its digest), nothing is opened; a mutant that skips the digest opens it", async () => {
  const w = await world({ mode: "fake" });
  await buy(w); await sync(w);
  const sx = await latest(w.S, "workshop");
  const r = w.S.ctx.api.store.dump("netOrders").find((x) => x.data.id === sx.id);
  await w.S.ctx.api.store.update(r.id, { ...r.data, quote: { ...r.data.quote, unitCents: 1 } });
  const tampered = await latest(w.S, "workshop");
  assert.equal(await Settle.frozenQuote(w.S.ctx, tampered), null);
  const x = { ...tampered, state: "accepted" };
  assert.deepEqual(await Settle.openFor(w.S.ctx, x), { ok: false, reason: "quote" });
  assert.equal(w.S.fake.opened.length, 0);
  // the untouched quote opens with the real amount
  const good = { ...sx, state: "accepted" };
  assert.equal((await Settle.frozenQuote(w.S.ctx, good)).unitCents, 4000);
  const Mut = await mutant(SHOP_DIR, "settlement.mjs", "if (r?.data?.pairing !== x.pairing || !/^[0-9a-f]{64}$/.test(digest) || Net.digestOf(b) !== digest) return null;", "");
  assert.equal((await Mut.frozenQuote(w.S.ctx, x)).unitCents, 1, "the mutant trusts the stored amount");
});

// ── 4. Statements ─────────────────────────────────────────────────────────────────────────────────────────────
test("statements: numbers continuous from 1 under 50 sequential issues and 10 at once (no gap, no duplicate); an issued statement never changes: a cancellation adds a credit line to the next one", async () => {
  const ctx = invoiceAlone();
  for (let i = 1; i <= 50; i++) {
    assert.ok((await Inv.open(ctx, { netOrder: order(i), quote: SAMPLE.quote, role: "workshop" })).ok);
    assert.deepEqual(await Inv.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 }), { ok: true, no: i });
  }
  // ten shops at once
  const pids = Array.from({ length: 10 }, (_, i) => `abcdefghijklmn${"abcdefghij"[i]}a`);
  for (const [i, p] of pids.entries()) await Inv.open(ctx, { netOrder: order(100 + i, p), quote: SAMPLE.quote, role: "workshop" });
  const many = await Promise.all(pids.map((p) => Inv.issue(ctx, p, { before: Date.now() + 1 })));
  const nos = [...many.map((r) => r.no), ...Array.from({ length: 50 }, (_, i) => i + 1)].sort((a, b) => a - b);
  assert.deepEqual(nos, Array.from({ length: 60 }, (_, i) => i + 1), "1 to 60, each once");
  assert.deepEqual(await Inv.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 }), { ok: false, reason: "empty" }, "nothing left: no empty statement, no number used");
  // a cancellation after the statement: the statement stays as it was, a credit line goes into the next one
  const before = JSON.stringify(ctx.api.store.dump("statements"));
  const ref = (await Inv.open(ctx, { netOrder: order(1), quote: SAMPLE.quote, role: "workshop" })).ref;
  assert.deepEqual(await Inv.onEvent(ctx, { ref, event: "cancelled" }), { ok: true, state: "cancelled" });
  assert.equal(JSON.stringify(ctx.api.store.dump("statements")), before, "no issued statement changed");
  const credit = ctx.api.store.dump("lines").find((r) => r.data.kind === "credit");
  assert.deepEqual([credit.data.totalCents, credit.data.creditOf, credit.data.statementNo], [-2700, 1, null]);
  const next = await Inv.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 });
  assert.deepEqual(next, { ok: true, no: 61 });
  assert.equal((await Inv.getStatement(ctx, 61)).totalCents, -2700);
  // a cancellation before any statement: the line simply never enters one
  const r2 = await Inv.open(ctx, { netOrder: order(200), quote: SAMPLE.quote, role: "workshop" });
  await Inv.cancel(ctx, { ref: r2.ref });
  assert.deepEqual(await Inv.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 }), { ok: false, reason: "empty" });
  // no code of the module writes a statement after it is made
  const src = fs.readFileSync(new URL("service.mjs", INV_DIR), "utf8");
  assert.equal((src.match(/"statements"/g) ?? []).length, 5, "statements: add, getByKey (three times: one in recover), page: never update or remove");
  // the monthly task: the month before, once
  const ctx2 = invoiceAlone();
  await Inv.open(ctx2, { netOrder: order(300), quote: SAMPLE.quote, role: "workshop" }, Date.UTC(2026, 10, 20));
  assert.deepEqual(await Inv.issueDue(ctx2, Date.UTC(2026, 10, 25)), [], "the month is not over");
  assert.deepEqual(await Inv.issueDue(ctx2, Date.UTC(2026, 11, 1, 1)), [1]);
  assert.deepEqual(await Inv.issueDue(ctx2, Date.UTC(2026, 11, 1, 2)), [], "replayed: nothing");
  assert.equal((await Inv.getStatement(ctx2, 1)).period, "2026-11");
});
test("N9-1: a stop between the write of a statement and the update of its counter is caught up: the next issue takes that statement as issued (counter and lines), never « taken »", async () => {
  const ctx = invoiceAlone();
  await Inv.open(ctx, { netOrder: order(1), quote: SAMPLE.quote, role: "workshop" });
  assert.deepEqual(await Inv.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 }), { ok: true, no: 1 });
  await Inv.open(ctx, { netOrder: order(2), quote: SAMPLE.quote, role: "workshop" });
  // the crash: the statement is written, then the store stops before the counter and the lines are updated
  const store = ctx.api.store, update = store.update.bind(store), add = store.add.bind(store);
  let crash = true;
  store.add = async (c, d, o) => { const r = await add(c, d, o); if (crash && c === "statements") { crash = false; throw new Error("stopped"); } return r; };
  await assert.rejects(Inv.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 }));
  store.add = add;
  assert.equal(ctx.api.store.dump("config")[0].data.last, 1, "the counter was not updated");
  assert.ok(await Inv.getStatement(ctx, 2), "statement 2 was written");
  // the next issue recovers: counter → 2, the line of order 2 belongs to statement 2, a new line goes into statement 3
  await Inv.open(ctx, { netOrder: order(3), quote: SAMPLE.quote, role: "workshop" });
  assert.deepEqual(await Inv.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 }), { ok: true, no: 3 });
  const lines = ctx.api.store.dump("lines").map((r) => [r.data.number, r.data.statementNo]).sort();
  assert.deepEqual(lines, [["N1", 1], ["N2", 2], ["N3", 3]]);
  assert.equal((await Inv.getStatement(ctx, 3)).lines.length, 1, "order 2 is not counted twice");
  assert.deepEqual(await Inv.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 }), { ok: false, reason: "empty" });
  void update;
});
test("N9-2: the shop compares every total a mode answers with its own frozen quote: a mode that reports another total opens nothing (cancelled at the mode), changes no state, is counted and says it", async () => {
  const w = await world({ mode: "fake" });
  const sx = await accepted(w);
  assert.equal(sx.settlement.state, "due");
  // a mode that now reports another total: the state it says is not applied
  const x = w.S.fake.refs.get(sx.settlement.ref);
  x.total += 1; w.S.fake.paid(sx.settlement.ref);
  assert.deepEqual(await Settle.refresh(w.S.ctx, sx), { ok: false, reason: "mismatch" });
  const y = await latest(w.S, "workshop");
  assert.deepEqual([y.settlement.state, y.settleMismatch], ["due", 1]);
  assert.ok(w.S.ctx.dumpLog().some((l) => l.action === "shop.net.order" && l.data.state === "settle_mismatch"));
  const row = (await panel(w.S)).find((b) => b.type === "table" && b.columns?.includes(EN.netColShop) && b.columns.includes(EN.netColOrder)).rows[0];
  assert.match(row.find((c) => c?.badge)?.title ?? "", new RegExp(EN.netSettleMismatch));
  // a mode whose opening answers another total: nothing kept, the opening is cancelled at the mode
  const w2 = await world({ mode: "fake" });
  const status = w2.S.fake.status;
  w2.S.fake.status = (a) => { const r = status(a); return r.ok ? { ...r, totalCents: r.totalCents * 2 } : r; };
  const x2 = await accepted(w2);
  assert.equal(x2.settlement, undefined, "nothing opened");
  assert.equal(x2.settleMismatch, 1);
  assert.equal([...w2.S.fake.refs.values()][0].state, "cancelled");
  await Settle.sync(w2.S.ctx);
  assert.equal((await latest(w2.S, "workshop")).settleMismatch, 1, "the pass does not open it again");
});
test("N9-3: no text promises numbers « without a gap » or equates a statement with an invoice", () => {
  const files = ["modules/shop-settle-invoice/README.md", "modules/shop-settle-invoice/module.json", "showcase/modules/shop-settle-invoice/entry.en.md", "showcase/modules/shop-settle-invoice/entry.fr.md", "showcase/modules/shop-settle-invoice/entry.json", "docs/changelog-parts/shop-settle-invoice.md"];
  for (const f of files) {
    const t = fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.ok(!/without a gap|sans trou|never skipped|continuous|continus/i.test(t), f);
    assert.ok(!/«\s*(Invoice|Facture)\s*»/.test(t), `${f}: never « Invoice » as a name`);
  }
});
test("mutation: a cancellation that corrects the issued statement instead of adding a credit line fails the test", async () => {
  const Mut = await mutant(INV_DIR, "service.mjs", "  if (credit && !(await ctx.api.store.getByKey(\"lines\", creditKey(l.netOrderId)))) {",
    "  if (credit) { const st = await ctx.api.store.getByKey(\"statements\", `n|${l.statementNo}`); if (st) await ctx.api.store.update(st.id, { ...st.data, totalCents: st.data.totalCents - l.totalCents }); }\n  if (false) {");
  const ctx = invoiceAlone();
  const ref = (await Mut.open(ctx, { netOrder: order(1), quote: SAMPLE.quote, role: "workshop" })).ref;
  await Mut.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 });
  const before = JSON.stringify(ctx.api.store.dump("statements"));
  await Mut.cancel(ctx, { ref });
  assert.notEqual(JSON.stringify(ctx.api.store.dump("statements")), before, "the mutant edits an issued statement: the real test above would fail");
});
test("files: one statement (its frozen lines, amounts as plain numbers, cells safe for a spreadsheet) and every line; right settlement.manage", async () => {
  const ctx = invoiceAlone();
  await Inv.open(ctx, { netOrder: { ...order(1), title: "=HYPERLINK(1)" }, quote: SAMPLE.quote, role: "workshop" });
  await Inv.issue(ctx, SAMPLE.netOrder.pairingId, { before: Date.now() + 1 });
  let csv = "";
  for await (const part of invDef.adminDownloads.statement.generate(ctx, { no: "1" })) csv += part;
  assert.match(csv, /"000001"/); assert.match(csv, /"27\.00"/); assert.match(csv, /"'=HYPERLINK\(1\)"/);
  let all = "";
  for await (const part of invDef.adminDownloads.lines.generate(ctx, {})) all += part;
  assert.equal(all.trim().split("\n").length, 2);
  assert.deepEqual(Object.values(invDef.adminDownloads).map((d) => d.right), ["settlement.manage", "settlement.manage"]);
  const page = await invDef.adminPanel(ctx, { query: { statement: "1" } });
  assert.ok(page.some((b) => b.type === "download" && b.name === "statement" && b.params.no === "1"));
  assert.deepEqual(problems(page), []);
});

// ── 5. Rights ─────────────────────────────────────────────────────────────────────────────────────────────────
test("rights: « Mark as paid » needs settlement.manage (sensitive; Administration yes, Editorial no; a custom role with that one right yes); without it the page shows the refusal only", async () => {
  const r = INVOICE_MANIFEST.rights.find((x) => x.id === "settlement.manage");
  assert.deepEqual([r.sensitive, r.default], [true, { admin: true, editor: false }]);
  const catalogue = rightsCatalogue([{ moduleId: "shop-settle-invoice", name: "shop-settle-invoice", rights: INVOICE_MANIFEST.rights }]);
  const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
  const may = (user) => { const d = decideAdminAction(user, "shop-settle-invoice", invDef.adminActions, "markPaid"); return Boolean(d && "handler" in d); };
  assert.equal(invDef.adminActions.markPaid.right, "settlement.manage");
  assert.equal(may(person("owner")), true);
  assert.equal(may(person("admin")), true);
  assert.equal(may(person("editor", ["shop-settle-invoice:open"])), false);
  assert.equal(may(person("none", ["shop-settle-invoice:open", "shop-settle-invoice:settlement.manage"])), true);
  const ctx = invoiceAlone();
  await Inv.open(ctx, { netOrder: order(1), quote: SAMPLE.quote, role: "workshop" });
  const row = ctx.api.store.dump("lines")[0].id;
  ctx.can = () => false;
  assert.deepEqual(await invDef.adminPanel(ctx, { query: {} }), [{ type: "banner", tone: "warning", text: INVOICE_EN.reserved }]);
  assert.deepEqual(await invDef.adminActions.markPaid.run(ctx, { id: row }), { error: INVOICE_EN.reserved }, "the action checks again");
  assert.match(INVOICE_EN.reserved, /administration/i);
});

// ── 6. Degraded ───────────────────────────────────────────────────────────────────────────────────────────────
test("degraded: no mode module → « Not configured » card with the offer to install, the row says « Degraded », the order waits at the shop that sells; installed but not ready → « Degraded » with a link to its page; ready → the order goes through", async () => {
  const w = await world({ mode: "none" });
  const tab = await PA.pairingBlocks(w.S.ctx, {});
  const card = tab.find((b) => b.type === "connection");
  assert.deepEqual([card.state, card.summary, card.reason, card.setup[0].type, card.setup[0].service], ["notConfigured", "lune_douce", EN.settleReasonMissing_invoice, "suggestInstall", "shop.settlement"]);
  assert.equal(card.title, "Settlement · Statement of orders");
  // N9 visuals review: « Degraded » is said once (the card); the row keeps its own state, its tooltip says its orders wait; the filter has no « Degraded »
  const table = tab.find((b) => b.type === "table");
  const pill = table.rows[0].find((c) => c?.badge);
  assert.deepEqual([pill.text, pill.title], [EN.pairState_paired, EN.settleRowTip]);
  assert.ok(!JSON.stringify(table).includes("Degraded"));
  assert.deepEqual(problems(tab), []);
  await buy(w); await sync(w);
  assert.equal(await latest(w.S, "workshop"), undefined, "the workshop takes no order");
  assert.equal(w.C.ctx.api.store.dump("netOutbox").length, 1, "it waits at the shop that sells");
  // installed, not ready
  const fake = fakeMode({ ready: false });
  const unplug = plugMode(w.S.ctx, fake, { id: "id-fake-mode" });
  const card2 = (await PA.pairingBlocks(w.S.ctx, {})).find((b) => b.type === "connection");
  assert.deepEqual([card2.state, card2.primary.href, card2.edit.href], ["degraded", "/admin/instances/id-fake-mode", "/admin/instances/id-fake-mode"], "one destination: the core draws one button");
  // ONE main button (R3): the card's; every other form of the tab is secondary
  const tab2 = await PA.pairingBlocks(w.S.ctx, {});
  assert.equal(tab2.filter((b) => b.type === "adminForm" && b.presentation !== "dialog" && b.submitStyle !== "secondary").length, 0);
  assert.deepEqual(problems(tab2), []);
  assert.equal((tab2.filter((b) => b.type === "connection").length), 1);
  // ready: no card, and the order goes through on the next pass
  fake.ready = true;
  assert.equal((await PA.pairingBlocks(w.S.ctx, {})).some((b) => b.type === "connection"), false, "all is well: nothing drawn");
  const e = w.C.ctx.api.store.dump("netOutbox")[0];
  await w.C.ctx.api.store.update(e.id, { ...e.data, nextAt: 0 });
  await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.equal(sx?.state, "requested");
  // the module goes away before the acceptance: no acceptance
  unplug();
  assert.deepEqual(await NO.accept(w.S.ctx, sx), { ok: false, reason: "settle" });
});

// ── 7. Kill switches ──────────────────────────────────────────────────────────────────────────────────────────
test("kill switch: a suspended pairing (or a paused shop) opens nothing, forwards nothing and refuses « Mark as paid »; once open again the next pass catches up", async () => {
  const w = await world({ mode: "fake" });
  const sx = await accepted(w);
  assert.equal(sx.settlement.state, "due");
  await Pair.suspendPairing(w.S.ctx, w.s, true);
  assert.equal(await Settle.gateOpen(w.S.ctx, w.s), false);
  // a shipment while suspended: the event waits
  await NO.ship(w.S.ctx, sx, {});
  assert.deepEqual(w.S.fake.events, []);
  assert.equal((await latest(w.S, "workshop")).settlement.events.shipped, false);
  // the mode says paid: the shop does not move while suspended
  w.S.fake.paid(sx.settlement.ref);
  assert.deepEqual(await Settle.consumer.check(w.S.ctx, { ref: sx.settlement.ref }), { ok: true, open: false, productOpen: true });
  assert.equal((await Settle.consumer.notify(w.S.ctx, { ref: sx.settlement.ref })).ok, false);
  assert.equal((await latest(w.S, "workshop")).settlement.state, "due");
  // nothing is opened while suspended either
  const fresh = { ...(await latest(w.S, "workshop")), settlement: null };
  assert.deepEqual(await Settle.openFor(w.S.ctx, fresh), { ok: false, reason: "closed" });
  // open again: the next pass sends the event and reads the state
  await Pair.suspendPairing(w.S.ctx, w.s, false);
  await Settle.sync(w.S.ctx);
  assert.deepEqual(w.S.fake.events.map((e) => e[1]), ["shipped"]);
  assert.equal((await latest(w.S, "workshop")).settlement.state, "paid");
  // a paused shop is a closed gate too
  await State.setPaused(w.S.ctx, true);
  assert.equal(await Settle.gateOpen(w.S.ctx, w.s), false);
  await State.setPaused(w.S.ctx, false);
});
test("kill switch with the invoice module: « Mark as paid » is refused while the pairing is suspended, with the way to fix it", async () => {
  const w = await world();
  await accepted(w);
  await Pair.suspendPairing(w.S.ctx, w.s, true);
  const row = w.S.inv.ctx.api.store.dump("lines")[0].id;
  assert.deepEqual(await invDef.adminActions.markPaid.run(w.S.inv.ctx, { id: row }), { error: INVOICE_EN.pairingClosed });
  assert.equal(w.S.inv.ctx.api.store.dump("lines")[0].data.state, "due");
});

// ── 8. Texts ──────────────────────────────────────────────────────────────────────────────────────────────────
const SHOP_KEYS = ["netSettleBlocked", "netSettle_due", "netSettle_paid", "netSettle_cancelled", "netSettleClient_paid", "netSettleMismatch", "settleCardTitle", "settleReasonMissing_invoice", "settleReasonNotReady", "settleSuggest_invoice", "settleOpenModule", "settleRowTip", "settle_invoice", "errWorkshop_settlementModes"];
const INV_LABELS = ["colTodo", "colOrder", "colShop", "colDate", "colAmount", "colState", "colStatement", "colMonth", "colItems", "colShipping", "markPaid", "open", "back", "downloadLines", "downloadStatement", "state_due", "state_paid", "state_cancelled", "state_credit"];
test("texts: both modules in both languages with the same {variables}; labels short; sentences short and polite; no code word, no hedge, no business, legal or tax word; « statement », never « invoice »", () => {
  assert.deepEqual(Object.keys(INVOICE_EN).sort(), Object.keys(INVOICE_FR).sort());
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  const sets = [["shop", EN, FR, SHOP_KEYS, ["netSettle_due", "netSettle_paid", "netSettle_cancelled", "netSettleClient_paid", "settleOpenModule", "settle_invoice"]], ["shop-settle-invoice", INVOICE_EN, INVOICE_FR, Object.keys(INVOICE_EN), INV_LABELS]];
  for (const [id, en, fr, keys, labels] of sets) {
    for (const k of keys) { assert.ok(en[k] && fr[k], `${id} ${k}`); assert.equal(vars(fr[k]), vars(en[k]), `${id} ${k}`); }
    for (const [lang, l] of [["en", en], ["fr", fr]]) {
      for (const k of labels) { assert.ok(l[k].length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); }
      for (const k of keys) {
        if (!labels.includes(k)) assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
        assert.deepEqual(forbiddenWords(l[k], id), [], `${lang} ${k}`);
        assert.ok(!/!(?!\w)/.test(l[k]), `${lang} ${k}`);
        assert.ok(!/[€$£]|commission|profit|bénéfice|legal|légal|juridique|\bloi\b|\blaw\b|fiscal|tax advice|invoice|facture|contract|contrat|quote|devis\b|signature|token|jeton/i.test(l[k]), `${lang} ${k}: no business, legal, tax or technical word`);
        assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
        for (const sentence of l[k].split(/(?<=\.)\s+/)) assert.ok(sentence.split(/\s+/).length <= 20, `${lang} ${k}: ${sentence}`);
      }
    }
  }
  const shown = [INVOICE_MANIFEST.name, INVOICE_MANIFEST.description, INVOICE_MANIFEST.privacy, ...INVOICE_MANIFEST.rights.flatMap((r) => [r.label, r.help]), ...INVOICE_MANIFEST.logEvents.map((e) => e.label)];
  assert.ok(!/invoice|facture|légal|legal|fiscal/i.test(JSON.stringify(shown)), "what a person reads of the manifest says « statement »");
});
