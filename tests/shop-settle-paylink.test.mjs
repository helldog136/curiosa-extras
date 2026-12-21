// PAYMENT LINK between paired shops (N10, beta, TEST MODE ONLY): the module shop-settle-paylink, mode « paylink » of the contract « shop.settlement » v1, through the
// contract « payment.provider » v1. A fake payment module kept in memory (tests/helpers/settlement.mjs fakeProvider), and the REAL Mollie and SumUp modules for their
// own test/live answers (their `describe` only reads their stored settings: no network). Two simulated shops linked by a fake network, as tests/shop-settlement.test.mjs.
// Every name, key and amount is invented; amounts are round test numbers in cents.
// Mutation checks: the amount taken from the arguments, a state trusted from the caller instead of read back, the live refusal skipped.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { plugMode, fakeMode, conformance, fakeProvider, paylinkCtx, plugPaylink, PAYLINK_MANIFEST, PAYLINK_EN, PAYLINK_FR } from "./helpers/settlement.mjs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { fakeResolver, PUBLIC_V4, PUBLIC_V6 } from "./helpers/fakeResolver.mjs";
import { makeTempDir, removeTempDir } from "./helpers/tmp.mjs";
import { SELLER, openShop, TERMS_ID } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems, forbiddenWords, labelProblems, toneProblems, conditionalWording, fillerPhrases } from "./helpers/ergonomics.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";
import { designValidated } from "./helpers/netDesign.mjs";
import { moduleSources, holderOf, writeCopies } from "./helpers/moduleFiles.mjs";

const Pair = await import("../modules/shop/pairing.mjs");
const SL = await import("../modules/shop/lib.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const D = await import("../modules/shop/data.mjs");
const C_ = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const NO = await import("../modules/shop/netorder.mjs");
const NOA = await import("../modules/shop/netorderadmin.mjs");
const DN = await import("../modules/shop/desknet.mjs");
const Fz = await import("../modules/shop/netfrieze.mjs");
const State = await import("../modules/shop/state.mjs");
const Settle = await import("../modules/shop/settlement.mjs");
const PL = await import("../modules/shop-settle-paylink/service.mjs");
const PLL = await import("../modules/shop-settle-paylink/lib.mjs");
const plDef = (await import("../modules/shop-settle-paylink/index.mjs")).default;
const molDef = (await import("../modules/payment-mollie/index.mjs")).default;
const MolLib = await import("../modules/payment-mollie/lib.mjs");
const sumDef = (await import("../modules/payment-sumup/index.mjs")).default;
const SumS = await import("../modules/payment-sumup/service.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const def = (await import("../modules/shop/index.mjs")).default;
const ROOT = new URL("../", import.meta.url);
const SHOP_DIR = new URL("../modules/shop/", import.meta.url), PL_DIR = new URL("../modules/shop-settle-paylink/", import.meta.url);
const readJ = (u) => JSON.parse(fs.readFileSync(u, "utf8"));
const manifest = readJ(new URL("module.json", SHOP_DIR)), EN = readJ(new URL("locales/en.json", SHOP_DIR)), FR = readJ(new URL("locales/fr.json", SHOP_DIR));

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["paylink"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6 };
Addr.hooks.resolve = fakeResolver(HOSTS);
const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";
const SHIPPING = { mode: "zones", homeCountry: "BE", prices: { home: 500, europe: 1000, world: null }, taxRate: 0, flat: 0, pickupInfo: "" };
const CUSTOMER = { firstName: "Camille", lastName: "Sentinelle", email: "camille.sentinelle@example.org", address: "7 Rue Imaginaire, 1000 Bruxelles", country: "BE" };
const PNG_TEXT = `\uFFFDPNG\r\n\u001a\n${"x".repeat(200)}`;
/** Sentinels: a payment page secret and a key; neither may reach a journal, a mail, an answer of this module. */
const PAGE_SECRET = "PAGESECRET7q";
const LIVE_KEY = `live_${"Zz9SENTINELkey"}${"x".repeat(10)}`;

let n = 0;
function shop(name, host, { supplier = false, settings = {}, uploads = [], provider = null } = {}) {
  const key = `pl${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", basePath: "shop", settings: { singleServer: true, ...settings }, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, messages: EN, locale: "en", defaultLocale: "en", locales: ["en", "fr"], mailConfigured: true, uploads });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }, { collection: "config", key: "shipping", data: SHIPPING }]);
  if (supplier) ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS }]);
  ctx.instance.id = `inst-${key}`;
  ctx.can = () => true;
  const s = { name, ctx, key, host };
  if (supplier) { s.prov = provider ?? fakeProvider({ secret: PAGE_SECRET }); s.pl = plugPaylink(ctx, s.prov); }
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
const art = () => `/uploads/${crypto.randomUUID()}.png`;

async function world({ provider = null } = {}) {
  const visual = art();
  const net = { files: new Map([["lune.example.test", new Map([[visual, { type: "image/png", text: PNG_TEXT }]])]]) };
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true, provider }), C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: "1.00 + 10 %" }, uploads: [visual] });
  link([S, C], net);
  const inv = await Pair.createInvite(S.ctx);
  const req = await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  assert.equal(req.ok, true, `request: ${req.reason}`);
  const pending = (await Pair.listPairings(S.ctx)).find((p) => p.state === "pending" && p.peerId === req.pairing);
  assert.equal(pending.settlementMode, "paylink", "the only way the workshop offers");
  assert.equal((await Pair.approvePairing(S.ctx, pending.id, { control: req.control })).ok, true);
  const r = D.normaliseProduct({ title: "Tote", price: "40.00", stockMode: "unlimited", published: "on" });
  const pid = await S.ctx.api.store.add("products", { ...r.value, supplier: { offered: true, templateUrl: TPL, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } } });
  openShop(C.ctx, { seller: false });
  const list = await panel(C, { make: "1" });
  const form = (await panel(C, qs(list.find((b) => b.type === "table").rowActions[0].href.replace("{id}", "0")))).find((b) => b.action === "makeProduct");
  const values = Object.fromEntries(form.fields.map((f) => [f.name, f.value]));
  const made = await run(C, "makeProduct", { ...values, visual: JSON.stringify([{ src: visual }]), rights: "on", price: "80.00" });
  assert.equal(made.ok, EN.makeCreated, JSON.stringify(made));
  const cid = qs(made.redirect).preview;
  await designValidated(S, C, cid);   // the design validated by the workshop before « Put on sale » (T-084)
  assert.ok((await run(C, "setPublished", { id: cid, enabled: "1" })).ok);
  return { S, C, s: pending.id, c: req.pairing, cid, pid: typeof pid === "object" ? pid.id : pid, net };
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
/** An order paid by the customer, sent, accepted in one click on both sides, its payment link open. */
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
  const sources = moduleSources(here, file);
  const at = holderOf(sources, file, from);
  let src = sources[at];
  assert.ok(src.includes(from), "the mutation applies");
  sources[at] = src.replace(from, to);
  const tmp = makeTempDir("paylink-mutant-");
  try { const f = writeCopies(sources, file, here, tmp); return await import(pathToFileURL(f).href); } finally { removeTempDir(tmp); }
}
const svcOf = (M) => ({ describe: (c) => M.describe(c), open: (c, a) => M.open(c, a), status: (c, a) => M.status(c, a), onEvent: (c, a) => M.onEvent(c, a), cancel: (c, a) => M.cancel(c, a) });
const methodsOf = (svc, ctx) => Object.fromEntries(Object.entries(svc).map(([m, fn]) => [m, (args) => fn(ctx, args)]));

const SAMPLE = {
  netOrder: { id: "Order0000000000000001", number: "ORDER001", pairingId: "abcdefghijklmnop", peerName: "lune_douce", title: "Tote", qty: 2, shipZone: "europe", createdAt: Date.UTC(2026, 10, 3) },
  quote: { quoteId: "Quote0000000000000001", client: "ponmlkjihgfedcba", workshop: "abcdefghijklmnop", productId: "p1", variantId: "v1", unitCents: 1000, currency: "EUR", shipFrom: "BE",
    shipCents: { home: 500, europe: 700, world: null }, vatStatus: "notCharged", termsVersion: 1, issuedAt: Date.UTC(2026, 10, 1), validUntil: Date.UTC(2026, 10, 15) },
};
const order = (i) => ({ ...SAMPLE.netOrder, id: `Order${String(i).padStart(16, "0")}`, number: `N${i}` });
const openOne = async (ctx, i = 1, extra = {}) => PL.open(ctx, { netOrder: order(i), quote: SAMPLE.quote, role: "workshop", ...extra });
const lineOf = (ctx) => ctx.api.store.dump("paylinks")[0];
const logOf = (ctx) => (ctx.dumpLog ? ctx.dumpLog() : ctx.calls.log);

// ── 1. The contract ───────────────────────────────────────────────────────────────────────────────────────────
test("contract: the payment-link module keeps shop.settlement v1 (the same conformance helper as the invoice module); mode « paylink », test only, ready with a payment module in test mode", async () => {
  const prov = fakeProvider();
  const { ctx, methods } = paylinkCtx({ providers: prov });
  assert.deepEqual(await conformance(methods, SAMPLE), []);
  const d = Settle.describeOf(await methods.describe({}));
  assert.deepEqual([d.mode, d.ready, d.testOnly, d.sandbox, d.name.en, d.name.fr], ["paylink", true, true, true, "Payment link (test)", "Lien de paiement (test)"]);
  assert.equal(prov.created[0].amount, 2 * 1000 + 700, "the page is made for the amount of the quote, not the 1 cent of the arguments");
  assert.deepEqual(PAYLINK_MANIFEST.offers, [{ service: "shop.settlement", version: 1, each: true }]);
  assert.ok(PAYLINK_MANIFEST.requires.some((r) => r.service === "payment.provider" && r.optional === true));
  assert.deepEqual(await PL.open(ctx, { ...SAMPLE, role: "client" }), { ok: false, reason: "role" });
  // no payment module: not ready, nothing opened
  const none = paylinkCtx({ providers: [] });
  assert.equal((await none.methods.describe({})).ready, false);
  assert.deepEqual(await PL.open(none.ctx, { ...SAMPLE, role: "workshop" }), { ok: false, reason: "notReady" });
  // the shop accepts the action of open and of status (an https page only)
  const a = Settle.openAnswerOf(await openOne(ctx, 2));
  assert.equal(a.state, "pending"); assert.match(a.action.href, /^https:\/\/pay\.example\.test\/c\//); assert.equal(a.action.label, "Pay");
  assert.equal(Settle.statusAnswerOf(await PL.status(ctx, { ref: a.ref }), a.ref).action.href, a.action.href);
  assert.equal(Settle.openAnswerOf({ ok: true, ref: "abcdefgh", state: "pending", action: { label: "Pay", href: "javascript:alert(1)" } }).action, undefined);
});
test("mutation: a payment-link module that takes the amount from the arguments fails the conformance helper", async () => {
  const Mut = await mutant(PL_DIR, "service.mjs", "  const a = L.amountOf(quote, order);\n  if (!a) return { ok: false, reason: \"invalid\" };\n  const s = await pick(ctx);",
    "  const a0 = L.amountOf(quote, order);\n  const a = a0 && Number.isSafeInteger(args.amount) ? { ...a0, totalCents: args.amount } : a0;\n  if (!a) return { ok: false, reason: \"invalid\" };\n  const s = await pick(ctx);");
  const { ctx } = paylinkCtx({ providers: fakeProvider() });
  const found = await conformance(methodsOf(svcOf(Mut), ctx), SAMPLE);
  assert.ok(found.some((p) => p.startsWith("status: the total comes from the quote only")), found.join("; "));
});

// ── 2. Live mode is refused, three ways, on every call ────────────────────────────────────────────────────────
async function liveRefusals(M) {
  const out = [];
  // 1. a payment module that says it is in real-payment mode
  const p1 = fakeProvider({ mode: "live" });
  const a = paylinkCtx({ providers: p1 });
  out.push(["live mode", await M.open(a.ctx, { ...SAMPLE, role: "workshop" }), p1.created.length, (await M.describe(a.ctx)).ready]);
  // 2. the real Mollie module holding a key that starts like a real-money key: its OWN detector (isLiveKey) reports it
  const mol = fakeCtx({ key: "molx", moduleId: "payment-mollie", permissions: ["routes", "storage", "admin", "secrets"], secrets: { mollieCode: LIVE_KEY }, siteUrl: "https://etoile.example.test", messages: {} });
  const molMethods = Object.fromEntries(Object.entries(molDef.services["payment.provider"]).map(([k, fn]) => [k, (args) => fn(mol, args)]));
  const b = paylinkCtx({ providers: [{ instance: "mollie", name: "Mollie", methods: molMethods }] });
  out.push(["live key", await M.open(b.ctx, { ...SAMPLE, role: "workshop" }), 0, (await M.describe(b.ctx)).ready]);
  // 3. the real SumUp module switched to real payments (it has no test mode: ready means live)
  const sum = fakeCtx({ key: "sumx", moduleId: "payment-sumup", permissions: ["routes", "storage", "admin", "secrets"], secrets: { sumupAccess: "INVENTED-access-0000", sumupMerchant: "MINVENTED" }, siteUrl: "https://etoile.example.test", messages: {} });
  await SumS.setLive(sum, true);
  const sumMethods = Object.fromEntries(Object.entries(sumDef.services["payment.provider"]).map(([k, fn]) => [k, (args) => fn(sum, args)]));
  const c = paylinkCtx({ providers: [{ instance: "sumup", name: "SumUp", methods: sumMethods }, ...[fakeProvider()].map((x) => ({ instance: "zz-test", name: "Fakepay", methods: { describe: () => x.describe(), createCheckout: (q) => x.createCheckout(q), getStatus: (q) => x.getStatus(q) } }))] });
  out.push(["live sumup beside a test module", await M.open(c.ctx, { ...SAMPLE, role: "workshop" }), 0, (await M.describe(c.ctx)).ready]);
  return { out, mol };
}
test("live refused: a payment module in real-payment mode, a real-money key (Mollie's own detector), SumUp in real payments: not ready, every open refused with the fixed answer, nothing made", async () => {
  const { out, mol } = await liveRefusals(PL);
  for (const [why, r, created, ready] of out) {
    assert.deepEqual(r, { ok: false, reason: "testOnly", message: "test mode only in this beta" }, why);
    assert.equal(created, 0, why); assert.equal(ready, false, why);
  }
  assert.equal(MolLib.isLiveKey(LIVE_KEY), true, "the same detector Mollie uses");
  assert.deepEqual((await molDef.services["payment.provider"].describe(mol)).problems, ["live_key"]);
  // a Mollie test key: ready (the same real module)
  const molT = fakeCtx({ key: "molt", moduleId: "payment-mollie", permissions: ["routes", "storage", "admin", "secrets"], secrets: { mollieCode: `test_${"Ab3dE5gH7jK9mN1pQ3sT5vX7zB9dF"}` }, siteUrl: "https://etoile.example.test", messages: {} });
  const t = paylinkCtx({ providers: [{ instance: "mollie", name: "Mollie", methods: { describe: () => molDef.services["payment.provider"].describe(molT) } }] });
  assert.equal((await PL.describe(t.ctx)).ready, true);
  // this module never holds a key: no « secrets » permission, no call to the sealed store, no key name in its code
  assert.ok(!PAYLINK_MANIFEST.permissions.includes("secrets"));
  for (const f of fs.readdirSync(PL_DIR).filter((x) => x.endsWith(".mjs"))) assert.ok(!/secrets|mollieCode|sumupAccess/.test(fs.readFileSync(new URL(f, PL_DIR), "utf8")), f);
});
test("live refused at runtime: a link opened in test mode is never confirmed once a payment module turns live (no read, no « paid »), « New payment link » is refused; back in test mode it is read again", async () => {
  const prov = fakeProvider();
  const { ctx } = paylinkCtx({ providers: prov });
  const r = await openOne(ctx);
  prov.pay("fp_1");
  prov.mode = "live";
  const reads = prov.reads;
  assert.equal((await PL.status(ctx, { ref: r.ref })).state, "pending", "never paid while live");
  assert.equal(prov.reads, reads, "nothing is read from a module while one is live");
  assert.equal((await PL.describe(ctx)).ready, false);
  assert.equal((await openOne(ctx, 2)).reason, "testOnly");
  assert.ok(logOf(ctx).some((l) => l.action === "settle.paylink.refused"));
  prov.mode = "test";
  assert.equal((await PL.status(ctx, { ref: r.ref })).state, "paid");
});
test("mutation: a module that skips the live refusal opens a link with a live payment module: the test above fails", async () => {
  const Mut = await mutant(PL_DIR, "service.mjs", "  if (s.live) { await log(ctx, \"settle.paylink.refused\", { order: order.number }); return refusal(); }\n  return L.withLock(`${ctx.instance.key}|open|${order.id}`",
    "  return L.withLock(`${ctx.instance.key}|open|${order.id}`");
  const { out } = await liveRefusals(Mut);
  assert.ok(out.some(([, r]) => r.ok !== false || r.reason !== "testOnly"), "the mutant does not refuse");
});

// ── 3. Paid only by reading back ──────────────────────────────────────────────────────────────────────────────
test("paid only by reading back: a caller, a return address or the other shop saying « paid » changes nothing; the payment module's answer does; twice (or five at once) is one confirmation", async () => {
  const prov = fakeProvider();
  const { ctx } = paylinkCtx({ providers: prov });
  const r = await openOne(ctx);
  assert.equal((await PL.status(ctx, { ref: r.ref, state: "paid", paid: true })).state, "pending");
  const back = await plDef.routes.back(new Request(`https://etoile.example.test/m/${ctx.instance.key}/back?state=paid&ref=${r.ref}`), ctx);
  assert.equal(back.status, 200); assert.equal(await back.text(), PAYLINK_EN.backText);
  assert.equal((await PL.status(ctx, { ref: r.ref })).state, "pending", "the return address changed nothing");
  prov.pay("fp_1");
  const all = await Promise.all(Array.from({ length: 5 }, () => PL.status(ctx, { ref: r.ref })));
  assert.ok(all.every((x) => x.state === "paid"));
  assert.equal((await PL.status(ctx, { ref: r.ref })).state, "paid");
  assert.equal(logOf(ctx).filter((l) => l.action === "settle.paylink.paid").length, 1, "one confirmation");
  assert.equal((await PL.status(ctx, { ref: r.ref })).action, undefined, "no « Pay » once paid");
});
test("mutation: a module that trusts the state the caller gives instead of reading it back marks the order paid: the test above fails", async () => {
  const Mut = await mutant(PL_DIR, "service.mjs", "  const l = await reread(ctx, l0, now);   // never from an argument: the payment module says the state",
    "  const l = args?.state === \"paid\" ? { ...l0, state: \"paid\" } : await reread(ctx, l0, now);");
  const { ctx } = paylinkCtx({ providers: fakeProvider() });
  const r = await Mut.open(ctx, { netOrder: order(1), quote: SAMPLE.quote, role: "workshop" });
  assert.equal((await Mut.status(ctx, { ref: r.ref, state: "paid" })).state, "paid", "the mutant trusts the caller");
});
test("amount: a payment read back with another amount or currency is not paid, counted; the shop refuses a mode whose total differs from its frozen quote (N9-2)", async () => {
  const prov = fakeProvider();
  const { ctx } = paylinkCtx({ providers: prov });
  const r = await openOne(ctx, 1, { amount: 1, totalCents: 1 });
  assert.equal(prov.created[0].amount, 2700);
  prov.pay("fp_1", 1);
  assert.equal((await PL.status(ctx, { ref: r.ref })).state, "pending");
  assert.equal(lineOf(ctx).data.mismatch, 1);
  assert.ok(logOf(ctx).some((l) => l.action === "settle.paylink.mismatch"));
  const page = await plDef.adminPanel(ctx, { query: {} });
  assert.equal(page.find((b) => b.type === "table").rows[0][4].title, PAYLINK_EN.tipMismatch);
});

// ── 4. Expiry, cancellation, a new link ───────────────────────────────────────────────────────────────────────
test("expiry: an unpaid link ends after EXPIRY_MS (2 days) as « failed », « New payment link » makes the next attempt (same ref, same amount), money on the old page is « To give back »", async () => {
  assert.equal(PLL.EXPIRY_MS, 2 * 24 * 3_600_000);
  const prov = fakeProvider();
  const { ctx } = paylinkCtx({ providers: prov });
  const t0 = Date.now();
  const r = await PL.open(ctx, { netOrder: order(1), quote: SAMPLE.quote, role: "workshop" }, t0);
  assert.equal((await PL.status(ctx, { ref: r.ref }, t0 + PLL.EXPIRY_MS - 1000)).state, "pending");
  const ended = await PL.status(ctx, { ref: r.ref }, t0 + PLL.EXPIRY_MS);
  assert.equal(ended.state, "failed"); assert.equal(ended.action, undefined);
  const line = { ...lineOf(ctx).data, _row: lineOf(ctx).id };
  assert.equal(PL.canRedo(line), true);
  const page = await plDef.adminPanel(ctx, { query: {} });
  const row = page.find((b) => b.type === "table").rows[0];
  assert.deepEqual([row[4].text, row[5].text, row[5].href], [PAYLINK_EN.state_failed, PAYLINK_EN.redo, `?redo=${line._row}`]);
  assert.deepEqual(await plDef.adminActions.redo.run(ctx, { id: line._row }), { ok: PAYLINK_EN.redone, redirect: "?" });
  const again = await PL.status(ctx, { ref: r.ref });
  assert.equal(again.state, "pending"); assert.equal(again.ref, r.ref);
  assert.deepEqual(prov.created.map((c) => [c.idempotencyKey, c.amount]), [[`paylink:${order(1).id}:1`, 2700], [`paylink:${order(1).id}:2`, 2700]]);
  assert.deepEqual(await plDef.adminActions.redo.run(ctx, { id: line._row }), { error: PAYLINK_EN.notToRedo }, "a waiting link needs no new one");
  // the first page paid anyway: shown, never kept quietly
  prov.pay("fp_1");
  prov.pay("fp_2");
  await PL.status(ctx, { ref: r.ref });
  assert.equal(lineOf(ctx).data.state, "paid", "the current page is the one that counts");
});
test("cancellation: a refusal or a cancellation of the order cuts the open link; a paid order cancelled later is « To give back »; a cut link paid anyway is « To give back »", async () => {
  const prov = fakeProvider();
  const { ctx } = paylinkCtx({ providers: prov });
  const r = await openOne(ctx);
  assert.deepEqual(await PL.onEvent(ctx, { ref: r.ref, event: "refused" }), { ok: true, state: "cancelled" });
  assert.equal((await PL.status(ctx, { ref: r.ref })).action, undefined);
  prov.pay("fp_1");
  await PL.watch(ctx);
  assert.equal(lineOf(ctx).data.giveBack, true);
  assert.equal(lineOf(ctx).data.state, "held", "money on a cut link: held, to give back");
  const r2 = await openOne(ctx, 2);
  prov.pay("fp_2");
  assert.equal((await PL.status(ctx, { ref: r2.ref })).state, "paid");
  assert.deepEqual(await PL.cancel(ctx, { ref: r2.ref }), { ok: true, state: "paid" });
  const pills = (await plDef.adminPanel(ctx, { query: {} })).find((b) => b.type === "table").rows.map((x) => x[4].text);
  assert.deepEqual(pills.sort(), [PAYLINK_EN.state_giveBack, PAYLINK_EN.state_giveBack]);
});

// ── 5. The whole path between two shops ───────────────────────────────────────────────────────────────────────
test("path: accepted → a payment link at the workshop's payment module (amount = frozen quote) → the shop that sells sees « Pay » (order page, ticket, to do) → not made before paid → paid read back → made; the shop that sells reads « Paid, according to the workshop »", async () => {
  const w = await world();
  const sx = await accepted(w, 2);
  assert.equal(sx.state, "accepted");
  assert.deepEqual([sx.settlement.mode, sx.settlement.state], ["paylink", "pending"]);
  assert.equal(w.S.prov.created[0].amount, 2 * 4000 + 500, "unit × quantity + the quote's shipping to the customer's zone");
  assert.match(w.S.prov.created[0].returnUrl, /^https:\/\/etoile\.example\.test\/m\/pay\d+\/back$/);
  // the shop that sells: the « Pay » link (https only), on its order page and in the order's ticket, and in « To do by you »
  const cx = await latest(w.C, "client");
  assert.equal(cx.settlement.state, "pending");
  assert.match(cx.settlement.action.href, new RegExp(`^https://pay\\.example\\.test/c/${PAGE_SECRET}`));
  assert.equal(NO.todoOf(cx), "pay");
  const page = await NOA.pageOf(w.C.ctx, cx._row);
  // P-1: the host written in clear, then ONE link that opens in a new tab with no referrer (never a same-tab chip)
  const payHtml = page.find((b) => b.type === "html" && b.html.includes('rel="noopener noreferrer"'))?.html ?? "";
  assert.ok(payHtml.includes(EN.netPayLeave.replace("{host}", "pay.example.test")), payHtml);
  assert.ok(payHtml.includes(`href="${cx.settlement.action.href}" target="_blank" rel="noopener noreferrer"`) && payHtml.includes(`>${EN.netPay}</a>`));
  assert.ok(!page.some((b) => b.type === "links" && b.items.some((i) => i.href === cx.settlement.action.href)), "never a chip that leaves in the same tab");
  assert.ok(page.some((b) => b.type === "html" && b.html.includes('data-step="payment"') && b.html.includes('data-mark="current"')));
  assert.deepEqual(problems(page), []);
  const todo = await NOA.todoBlocks(w.C.ctx);
  assert.ok(todo.some((b) => b.type === "links" && b.items[0].label.startsWith("Pay · ") && b.items[0].href === `?no=${cx._row}`));
  const o = await DN.order(w.C.ctx, cx.id);
  assert.deepEqual([o.todo.label, o.todo.href, o.todo.pay], ["netPay", cx.settlement.action.href, true]);
  // the order's ticket: « Pay » is THE main button (its host in clear, a new tab), « Send » steps back (N10 visuals, R3, P-1)
  const tk = (await (await import("../modules/shop/desk.mjs")).listTickets(w.C.ctx)).find((t) => t.type === "order");
  const tp = await def.adminPanel(w.C.ctx, { query: { ticket: tk._row } });
  const payB = tp.find((b) => b.type === "html" && b.html.includes('rel="noopener noreferrer"'));
  assert.ok(payB.html.includes(EN.netPayLeave.replace("{host}", "pay.example.test")) && payB.html.includes("data-primary") && payB.html.includes("min-h-[44px]"));
  assert.equal(tp.find((b) => b.action === "deskReply").submitStyle, "secondary");
  assert.equal(tp.filter((b) => b.type === "adminForm" && !b.submitStyle).length, 0, "no other main button than « Pay »");
  assert.ok(!tp.some((b) => b.type === "links" && b.items.some((i) => i.href === cx.settlement.action.href)));
  // the workshop: not made before paid
  assert.deepEqual(await NO.ship(w.S.ctx, sx, { tracking: "TRK-1" }), { ok: false, reason: "unpaid" });
  assert.deepEqual(await NO.deliver(w.S.ctx, sx), { ok: false, reason: "unpaid" });
  assert.deepEqual(await run(w.S, "netOrderShip", { id: sx._row, tracking: "TRK-1" }), { error: EN.netNotPaid });
  assert.equal(NO.todoOf(sx), null, "nothing to ship yet");
  assert.equal(Fz.stepsOf(sx).find((s) => s.mark === "current").key, "payment");
  // paid at the payment module: read back by the module's pass, then by the shop
  w.S.prov.pay("fp_1");
  await PL.watch(w.S.pl.ctx);
  const paid = await latest(w.S, "workshop");
  assert.equal(paid.settlement.state, "paid");
  assert.equal(paid.settlement.action, undefined);
  assert.equal(Fz.stepsOf(paid).find((s) => s.mark === "current").key, "production");
  assert.equal(NO.todoOf(paid), "ship");
  assert.ok((await NO.ship(w.S.ctx, paid, { tracking: "TRK-1" })).ok);
  await sync(w);
  const cpaid = await latest(w.C, "client");
  assert.equal(cpaid.settlement.state, "paid"); assert.equal(cpaid.settlement.action, undefined);
  const row = (await panel(w.C)).find((b) => b.type === "table" && b.columns?.includes(EN.netColShop) && b.columns.includes(EN.netColOrder)).rows[0];
  assert.match(row.find((c) => c?.badge)?.title ?? "", new RegExp(EN.netSettleClient_paid));
  assert.equal(NO.todoOf(cpaid), null);
});
test("order.settle: an action that is not an https page, or given with another state than « pending », refuses the message; the state never comes from the action", async () => {
  const w = await world();
  await accepted(w);
  const cx = await latest(w.C, "client");
  const bad = [{ href: "http://pay.example.test/x" }, { href: "javascript:alert(1)" }, { href: "https://u:p@pay.example.test/" }, { href: "https://pay.example.test/", label: "x" }];
  for (const action of bad) {
    const body = { netOrderId: cx.id, seq: Date.now() + 10_000, settlement: { mode: "paylink", state: "pending", action } };
    assert.equal(NO.payHref(action.href) === "" || Object.keys(action).length > 1, true);
    const p = await Pair.getPairing(w.C.ctx, w.c);
    const r = await Pair.sendSigned(w.S.ctx, await Pair.getPairing(w.S.ctx, w.s), "order", "order.settle", body);
    assert.equal(r.ok, false, JSON.stringify(action)); void p;
  }
  const r = await Pair.sendSigned(w.S.ctx, await Pair.getPairing(w.S.ctx, w.s), "order", "order.settle", { netOrderId: cx.id, seq: Date.now() + 20_000, settlement: { mode: "paylink", state: "paid", action: { href: "https://pay.example.test/x" } } });
  assert.equal(r.ok, false, "an action only with « pending »");
  assert.equal((await latest(w.C, "client")).settlement.state, "pending");
});

// ── P-1. The « Pay » address ─────────────────────────────────────────────────────────────────────────────────
test("P-1 the « Pay » address: https on a public name only (no http, no user or password, no IP literal, no other port, no local name); its host is written in clear", () => {
  for (const ok of ["https://pay.example.test/c/x1", "https://checkout.pay.example.test/c?id=1#a"]) assert.equal(NO.payHref(ok), new URL(ok).toString(), ok);
  const bad = ["http://pay.example.test/c", "https://u:p@pay.example.test/c", "https://u@pay.example.test/c", "https://93.184.215.99/c", "https://[2001:db8::1]/c", "https://0x7f.1/c", "https://2130706433/c",
    "https://pay.example.test:8443/c", "https://localhost/c", "https://pay.local/c", "https://pay.internal/c", "javascript:alert(1)", "//pay.example.test/c", "/c", "https://pay.example.test/c d", `https://pay.example.test/${"x".repeat(500)}`, 42, null];
  for (const b of bad) assert.equal(NO.payHref(b), "", String(b));
  assert.equal(NO.payHost("https://Pay.Example.TEST/c/x"), "pay.example.test");
  assert.equal(NO.payHost("http://pay.example.test/c"), "");
  // the paylink module: held to the hosts its payment module declares; a module that declares none is not (the host is then only written by the shop that sells)
  assert.equal(PLL.httpsUrl("https://pay.example.test/c/1", ["pay.example.test"]), "https://pay.example.test/c/1");
  assert.equal(PLL.httpsUrl("https://phish.example.test/c/1", ["pay.example.test"]), "");
  assert.equal(PLL.httpsUrl("https://phish.example.test/c/1", []), "https://phish.example.test/c/1");
  for (const b of ["http://pay.example.test/c", "https://u:p@pay.example.test/c", "https://93.184.215.99/c", "https://pay.example.test:444/c"]) assert.equal(PLL.httpsUrl(b, []), "", b);
  assert.deepEqual(PLL.checkoutHostsOf({ checkoutHosts: ["Pay.Example.Test", "10.0.0.1", "localhost", 7] }), ["pay.example.test"]);
});
test("P-1b: out of test mode, a payment module that declares no host list is refused (never ready, no address kept); Mollie and SumUp declare none yet", async () => {
  for (const mode of ["live", undefined]) {
    assert.equal(PLL.providerView("p", { mode, ready: true }).ready, false, `mode ${mode}, no hosts`);
    assert.equal(PLL.providerView("p", { mode, ready: true, checkoutHosts: [] }).ready, false);
  }
  assert.equal(PLL.providerView("p", { mode: "test", ready: true }).ready, true, "test mode: a module that declares no host is still usable (the host is written in clear)");
  // the address check itself: required hosts and none declared → refused, whatever the address
  assert.equal(PLL.httpsUrl("https://pay.example.test/c/1", [], { requireHosts: true }), "");
  assert.equal(PLL.httpsUrl("https://pay.example.test/c/1", ["pay.example.test"], { requireHosts: true }), "https://pay.example.test/c/1");
  // the real path: a module in real-payment mode that declares no hosts opens nothing
  const prov = fakeProvider();
  const { ctx } = paylinkCtx({ providers: prov });
  prov.mode = "live"; prov.hosts = [];
  assert.equal((await PL.pick(ctx)).provider, null);
  assert.equal((await openOne(ctx)).ok, false);
  assert.equal(ctx.api.store.dump("paylinks").filter((r) => r.data.checkoutUrl).length, 0);
  // dormant today: neither payment module declares its hosts, so real money would need them to declare checkoutHosts first (README, « Beta limits »)
  for (const dir of ["payment-mollie", "payment-sumup"]) {
    const src = fs.readdirSync(new URL(`../modules/${dir}/`, import.meta.url)).filter((f) => f.endsWith(".mjs")).map((f) => fs.readFileSync(new URL(`../modules/${dir}/${f}`, import.meta.url), "utf8")).join("\n");
    assert.ok(!src.includes("checkoutHosts"), dir);
  }
  assert.match(fs.readFileSync(new URL("../modules/shop-settle-paylink/README.md", import.meta.url), "utf8"), /declare the hosts of their payment pages/);
});
test("P-1: a payment module that makes its page on ANOTHER host than the ones it declares: no link is opened, nothing reaches the shop that sells", async () => {
  const prov = fakeProvider({ pageHost: "phish.example.test" });
  const { ctx } = paylinkCtx({ providers: prov });
  assert.deepEqual(await openOne(ctx), { ok: false, reason: "unavailable" });
  assert.equal(ctx.api.store.dump("paylinks").filter((r) => r.data.checkoutUrl).length, 0, "no address kept");
  // the same module on its declared host: opened (the real path of the hosts used by the fake)
  prov.pageHost = "pay.example.test";
  assert.equal((await openOne(ctx, 2)).state, "pending");
});
test("P-1: a workshop that sends a « Pay » address of any host: the shop that sells writes that host in clear next to « Pay » (opened in a new tab); an IP literal or http is refused", async () => {
  const w = await world();
  await accepted(w);
  const cx = await latest(w.C, "client");
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const sendP = (href, seq) => Pair.sendSigned(w.S.ctx, sp, "order", "order.settle", { netOrderId: cx.id, seq, settlement: { mode: "paylink", state: "pending", action: { href } } });
  for (const [i, href] of ["https://93.184.215.99/c", "http://other.example.test/c", "https://u:p@other.example.test/c", "https://other.example.test:8443/c"].entries()) {
    assert.equal((await sendP(href, Date.now() + 1000 + i)).ok, false, href);
  }
  assert.ok((await sendP("https://other.example.test/c/1", Date.now() + 5000)).ok);
  const y = await latest(w.C, "client");
  assert.equal(y.settlement.action.href, "https://other.example.test/c/1");
  const html = (await NOA.pageOf(w.C.ctx, y._row)).filter((b) => b.type === "html").map((b) => b.html).join("");
  assert.ok(html.includes(SL.esc(EN.netPayLeave.replace("{host}", "other.example.test"))), "the host is spelled out before the person leaves");
  assert.ok(html.includes('href="https://other.example.test/c/1" target="_blank" rel="noopener noreferrer"'));
});
test("mutation: a shop that accepts any https « Pay » address takes an IP literal: the test above fails", async () => {
  const Mut = await mutant(SHOP_DIR, "netorder.mjs", "if (x.protocol !== \"https:\" || x.username || x.password || !Net.checkPeerAddress(`https://${x.host}`).ok) return \"\";", "if (x.protocol !== \"https:\") return \"\";");
  assert.equal(NO.payHref("https://93.184.215.99/c"), "");
  assert.notEqual(Mut.payHref("https://93.184.215.99/c"), "", "the mutant takes it");
  assert.notEqual(Mut.payHref("https://u:p@pay.example.test/c"), "", "and credentials");
});
test("mutation: a payment-link module that ignores the declared hosts opens a page on another host: the test above fails", async () => {
  const Mut = await mutant(PL_DIR, "lib.mjs", "  if (Array.isArray(hosts) && hosts.length && !hosts.includes(host)) return \"\";\n", "");
  assert.equal(Mut.httpsUrl("https://phish.example.test/c/1", ["pay.example.test"]), "https://phish.example.test/c/1", "the mutant takes it");
});

// ── 6. Kill switches ──────────────────────────────────────────────────────────────────────────────────────────
for (const [name, stop, resume] of [
  ["the shop paused (emergency control)", (w) => State.setPaused(w.S.ctx, true), (w) => State.setPaused(w.S.ctx, false)],
  ["the pairing suspended", (w) => Pair.suspendPairing(w.S.ctx, w.s, true), (w) => Pair.suspendPairing(w.S.ctx, w.s, false)],
  ["the product no longer offered", async (w) => { const r = w.S.ctx.api.store.dump("products")[0]; await w.S.ctx.api.store.update(r.id, { ...r.data, supplier: { ...r.data.supplier, offered: false } }); },
    async (w) => { const r = w.S.ctx.api.store.dump("products")[0]; await w.S.ctx.api.store.update(r.id, { ...r.data, supplier: { ...r.data.supplier, offered: true } }); }],
]) {
  test(`kill switch, ${name}: the open link is cut, no new link is made; once open again « Payment to redo » leads to a new one`, async () => {
    const w = await world();
    const sx = await accepted(w);
    assert.equal(sx.settlement.state, "pending");
    await stop(w);
    const cut = await PL.watch(w.S.pl.ctx);
    assert.equal(cut.cut, 1);
    const line = { ...lineOf(w.S.pl.ctx).data, _row: lineOf(w.S.pl.ctx).id };
    assert.deepEqual([line.state, line.cause], ["cancelled", "stopped"]);
    assert.deepEqual(await PL.redo(w.S.pl.ctx, line), { ok: false, reason: "closed" }, "no new link while stopped");
    assert.equal(w.S.prov.created.length, 1);
    // the money arrives anyway on the cut page: shown « To give back », never « paid »
    w.S.prov.pay("fp_1");
    await PL.watch(w.S.pl.ctx);
    assert.deepEqual([lineOf(w.S.pl.ctx).data.state, lineOf(w.S.pl.ctx).data.giveBack], ["held", true]);
    assert.equal((await PL.redo(w.S.pl.ctx, { ...lineOf(w.S.pl.ctx).data, _row: lineOf(w.S.pl.ctx).id })).ok, false, "a line with money to give back is not redone");
    await resume(w);
    await Settle.sync(w.S.ctx);
    const y = await latest(w.S, "workshop");
    assert.equal(y.settlement.state, "held");
    assert.equal(NO.todoOf(y), null, "never « paid », never made, never redone");
    const row = (await panel(w.S)).find((b) => b.type === "table" && b.columns?.includes(EN.netColShop) && b.columns.includes(EN.netColOrder)).rows[0];
    assert.match(row.find((c) => c?.badge)?.title ?? "", new RegExp(EN.netPay_held));
  });
}
test("kill switch then redo: once open again, « New payment link » makes a new page; the shop that sells gets the new « Pay » address", async () => {
  const w = await world();
  await accepted(w);
  await State.setPaused(w.S.ctx, true);
  await PL.watch(w.S.pl.ctx);
  await State.setPaused(w.S.ctx, false);
  await Settle.sync(w.S.ctx);
  const cut = await latest(w.S, "workshop");
  assert.deepEqual([cut.settlement.state, NO.todoOf(cut)], ["cancelled", "redo"]);
  const todo = await NOA.todoBlocks(w.S.ctx);
  assert.ok(todo.some((b) => b.type === "links" && b.items[0].label.startsWith("Payment to redo") && b.items[0].href === `/admin/instances/${cut.settlement.provider}`));
  assert.equal((await DN.order(w.S.ctx, cut.id)).todo.label, "netPaymentRedo");
  assert.equal(await def.dashboard.tasks["net-accept"](w.S.ctx), 1, "« Orders to make » counts a payment to redo");
  const row = lineOf(w.S.pl.ctx).id;
  assert.deepEqual(await plDef.adminActions.redo.run(w.S.pl.ctx, { id: row }), { ok: PAYLINK_EN.redone, redirect: "?" });
  const y = await latest(w.S, "workshop");
  assert.equal(y.settlement.state, "pending");
  assert.match(y.settlement.action.href, /c\/PAGESECRET7q2$/);
  await sync(w);
  assert.match((await latest(w.C, "client")).settlement.action.href, /c\/PAGESECRET7q2$/);
});

// ── 7. Nothing secret leaves ──────────────────────────────────────────────────────────────────────────────────
test("sentinels: no journal, mail, answer of a screen or tool of this module holds a key or the payment page's secret; the module has no tool, no download, no export", async () => {
  const w = await world();
  const sx = await accepted(w);
  w.S.prov.pay("fp_1");
  await PL.watch(w.S.pl.ctx);
  await NO.ship(w.S.ctx, await latest(w.S, "workshop"), {});
  await sync(w);
  for (const s of [w.S, w.C]) {
    const out = JSON.stringify([logOf(s.ctx), s.ctx.calls.mail, s.ctx.api.store.dump("mailOutbox")]);
    assert.ok(!out.includes(PAGE_SECRET) && !out.includes("SENTINEL"), s.name);
  }
  const pl = JSON.stringify([logOf(w.S.pl.ctx), w.S.pl.ctx.calls.mail, w.S.pl.ctx.calls.secrets, w.S.pl.ctx.api.store.dump("paylinkRefs")]);
  assert.ok(!pl.includes(PAGE_SECRET) && !pl.includes("SENTINEL"));
  assert.ok(logOf(w.S.pl.ctx).every((l) => Object.values(l.data ?? {}).every((x) => /^[A-Za-z0-9_-]{1,12}$/.test(String(x)))), "the journal keeps order numbers only");
  assert.deepEqual(Object.keys(plDef).sort(), ["adminActions", "adminPanel", "routes", "services", "tasks"]);
  const page = JSON.stringify(await plDef.adminPanel(w.S.pl.ctx, { query: {} }));
  assert.ok(!page.includes(PAGE_SECRET), "the module's page never shows the page address");
  void sx;
});

// ── 8. The page, rights, texts, registry ──────────────────────────────────────────────────────────────────────
test("page: one sentence, the test-mode warning always, a card only when something blocks (one main button), one table with search, a state filter and « To do » only on the rows that need it", async () => {
  const prov = fakeProvider();
  const { ctx } = paylinkCtx({ providers: prov });
  await openOne(ctx, 1); await openOne(ctx, 2);
  prov.pay("fp_2"); await PL.status(ctx, { ref: lineOf(ctx).data.ref });
  await PL.watch(ctx);
  const page = await plDef.adminPanel(ctx, { query: {} });
  assert.deepEqual(problems(page), []);
  assert.deepEqual(page.slice(0, 2).map((b) => b.type), ["markdown", "banner"]);
  assert.equal(page[1].text, PAYLINK_EN.testOnlyBanner);
  assert.equal(page.some((b) => b.type === "connection"), false, "all is well: no card");
  const t = page.find((b) => b.type === "table");
  assert.equal(t.searchable, true); assert.deepEqual(t.filters, [{ column: 4 }]); assert.equal(t.rowActions, undefined, "no button repeated on every row");
  const todos = t.rows.map((r) => (typeof r[5] === "object" ? r[5].text : ""));
  assert.deepEqual(todos.sort(), ["", PAYLINK_EN.checkNow].sort());
  // the windows of the row links
  const pending = t.rowIds[t.rows.findIndex((r) => typeof r[5] === "object")];
  const dlg = await plDef.adminPanel(ctx, { query: { check: pending } });
  assert.equal(dlg[0].presentation, "dialog"); assert.equal(dlg[0].submitLabel, PAYLINK_EN.checkNow);
  assert.deepEqual(problems(dlg), []);
  assert.deepEqual(await plDef.adminActions.check.run(ctx, { id: pending }), { ok: PAYLINK_EN.checked_pending, redirect: "?" });
  // no payment module: « Not configured » with the offer to install; a live one: « Degraded » with ONE main button
  const none = paylinkCtx({ providers: [] });
  const c1 = (await plDef.adminPanel(none.ctx, { query: {} })).find((b) => b.type === "connection");
  assert.deepEqual([c1.state, c1.setup[0].type, c1.setup[0].service], ["notConfigured", "suggestInstall", "payment.provider"]);
  const live = paylinkCtx({ providers: fakeProvider({ mode: "live" }) });
  const p2 = await plDef.adminPanel(live.ctx, { query: {} });
  const c2 = p2.find((b) => b.type === "connection");
  assert.deepEqual([c2.state, c2.reason, c2.primary.href], ["degraded", PAYLINK_EN.reasonLive, "/admin/instances/id-prov1"]);
  assert.equal(p2.filter((b) => b.type === "adminForm" && b.submitStyle !== "secondary").length, 0, "the card's button is the only main one");
  assert.deepEqual(problems(p2), []);
  // « Degraded » is said once: the card; no row of the table repeats it
  assert.ok(!JSON.stringify(t.rows).includes("Degraded"));
});
test("rights: every manual thing needs settlement.manage (sensitive; Administration yes, Editorial no; a custom role with that one right yes); without it the page shows the refusal only", async () => {
  const r = PAYLINK_MANIFEST.rights.find((x) => x.id === "settlement.manage");
  assert.deepEqual([r.sensitive, r.default], [true, { admin: true, editor: false }]);
  const catalogue = rightsCatalogue([{ moduleId: "shop-settle-paylink", name: "shop-settle-paylink", rights: PAYLINK_MANIFEST.rights }]);
  const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
  for (const action of Object.keys(plDef.adminActions)) {
    const may = (user) => { const d = decideAdminAction(user, "shop-settle-paylink", plDef.adminActions, action); return Boolean(d && "handler" in d); };
    assert.equal(plDef.adminActions[action].right, "settlement.manage", action);
    assert.equal(may(person("owner")), true, action);
    assert.equal(may(person("admin")), true, action);
    assert.equal(may(person("editor", ["shop-settle-paylink:open"])), false, action);
    assert.equal(may(person("none", ["shop-settle-paylink:open", "shop-settle-paylink:settlement.manage"])), true, action);
  }
  const { ctx } = paylinkCtx({ providers: fakeProvider() });
  await openOne(ctx);
  ctx.can = () => false;
  assert.deepEqual(await plDef.adminPanel(ctx, { query: {} }), [{ type: "banner", tone: "warning", text: PAYLINK_EN.reserved }]);
  for (const a of ["redo", "check"]) assert.deepEqual(await plDef.adminActions[a].run(ctx, { id: lineOf(ctx).id }), { error: PAYLINK_EN.reserved }, a);
});
const PL_LABELS = ["cardTitle", "openPaymentModule", "colOrder", "colShop", "colDate", "colAmount", "colState", "colTodo", "state_pending", "state_paid", "state_failed", "state_cancelled", "state_giveBack", "redo", "checkNow"];
const SHOP_NEW = ["settle_paylink", "settleBoth", "fSettleModes", "netPay_pending", "netPay_paid", "netPay_failed", "netPay_cancelled", "netSettleClient_paid", "netSettleMismatch", "netStep_payment", "netTodoPay", "netTodoRedo", "netPay", "netPaymentRedo", "netNotPaid", "netPayTitle", "settleReasonMissing_paylink", "settleSuggest_paylink", "settleRowTip"];
test("texts: both languages with the same {variables}; labels short; sentences short and polite; no code word, no hedge; no business, legal or tax word; no amount, rate or fee", () => {
  assert.deepEqual(Object.keys(PAYLINK_EN).sort(), Object.keys(PAYLINK_FR).sort());
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  const sets = [["shop", EN, FR, SHOP_NEW, ["settle_paylink", "settleBoth", "fSettleModes", "netStep_payment", "netPay", "netPaymentRedo", "netPay_pending", "netPay_paid", "netPay_failed", "netPay_cancelled", "netSettleClient_paid"]], ["shop-settle-paylink", PAYLINK_EN, PAYLINK_FR, Object.keys(PAYLINK_EN), PL_LABELS]];
  for (const [id, en, fr, keys, labels] of sets) {
    for (const k of keys) { assert.ok(en[k] && fr[k], `${id} ${k}`); assert.equal(vars(fr[k]), vars(en[k]), `${id} ${k}`); }
    for (const [lang, l] of [["en", en], ["fr", fr]]) {
      for (const k of labels) { assert.ok(l[k].length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); }
      for (const k of keys) {
        if (!labels.includes(k)) assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
        assert.deepEqual(forbiddenWords(l[k], id), [], `${lang} ${k}`);
        assert.ok(!/!(?!\w)/.test(l[k]), `${lang} ${k}`);
        assert.ok(!/[€$£%]|\d|commission|profit|bénéfice|legal|légal|juridique|\bloi\b|\blaw\b|fiscal|tax|taxe|invoice|facture|contract|contrat|quote|devis\b|signature|token|jeton|\bkey\b|\bclé\b|frais|\bfees?\b|\brate\b|\btaux\b/i.test(l[k]), `${lang} ${k}: no business, legal, tax or technical word, no number`);
        assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
        for (const sentence of l[k].split(/(?<=\.)\s+/)) assert.ok(sentence.split(/\s+/).length <= 20, `${lang} ${k}: ${sentence}`);
      }
    }
  }
  const shown = [PAYLINK_MANIFEST.name, PAYLINK_MANIFEST.description, PAYLINK_MANIFEST.privacy, ...PAYLINK_MANIFEST.rights.flatMap((r) => [r.label, r.help]), ...PAYLINK_MANIFEST.logEvents.map((e) => e.label)];
  assert.ok(!/invoice|facture|légal|legal|fiscal|commission|[€$£]|\d/i.test(JSON.stringify(shown)), "what a person reads of the manifest");
  assert.match(PAYLINK_MANIFEST.description.en, /test mode only/i); assert.match(PAYLINK_MANIFEST.description.fr, /mode test seulement/i);
});
test("registry: not yet published (catalogue/unpublished.json), in neither index.json nor beta-index.json; a showcase entry; a reason to have no place; the shop lists the two ways of settling", () => {
  assert.ok(readJ(new URL("catalogue/unpublished.json", ROOT)).includes("shop-settle-paylink"));
  assert.ok(!readJ(new URL("catalogue/beta.json", ROOT)).includes("shop-settle-paylink"));
  assert.ok(!readJ(new URL("catalogue/index.json", ROOT)).modules.some((m) => m.id === "shop-settle-paylink"));
  assert.ok(!readJ(new URL("catalogue/beta-index.json", ROOT)).modules.some((m) => m.id === "shop-settle-paylink"));
  assert.ok(fs.existsSync(new URL("showcase/modules/shop-settle-paylink/entry.json", ROOT)));
  assert.match(fs.readFileSync(new URL("tests/places.test.mjs", ROOT), "utf8"), /"shop-settle-paylink": "not yet published/);
  const readme = fs.readFileSync(new URL("README.md", SHOP_DIR), "utf8");
  assert.match(readme, /\*\*Statement of orders\*\* \(mode `invoice`/); assert.match(readme, /\*\*Payment link\*\* \(mode `paylink`/);
  assert.ok(!/only `invoice`, shown as "Statement of orders", in this beta/.test(readme), "the old list of modes is gone");
  assert.ok(manifest.dashboard.tasks.length <= 6, "the core allows 6 dashboard tasks: a payment to redo is counted in « Orders to make »");
});
test("the invoice mode keeps its own rule: shipped without waiting for any payment", async () => {
  const fake = fakeMode();
  assert.equal(await NO.productionAllowed({ api: { store: { getByKey: async () => null } }, instance: { key: "x" } }, { settlement: { mode: "invoice", state: "due" } }), true);
  void fake; void plugMode;
});
