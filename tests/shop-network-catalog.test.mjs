// Shop (beta): the catalogue of a workshop, its frozen quotes and "never at a loss" (modules/shop/netcatalog.mjs, netprice.mjs, money.mjs floorCents and priceOrder).
// Two simulated shops (a workshop and a shop that sells), each a fake context with its own store, linked by a fake `ctx.api.net` that calls the other shop's real routes.
// Every name is invented; every amount is a round test number, never a real price, rate or fee. Mutation checks at the end: priceOrder without the floor cap,
// consumeQuote without the digest check: each must make its test fail.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { plugInvoice } from "./helpers/settlement.mjs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { fakeResolver, PUBLIC_V4, PUBLIC_V6 } from "./helpers/fakeResolver.mjs";
import { makeTempDir, removeTempDir } from "./helpers/tmp.mjs";
import { SELLER, openShop, TERMS_ID } from "./helpers/shopOpen.mjs";
import { seedValidated } from "./helpers/netDesign.mjs";

const Money = await import("../modules/shop/money.mjs");
const Net = await import("../modules/shop/net.mjs");
const Pair = await import("../modules/shop/pairing.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const State = await import("../modules/shop/state.mjs");
const D = await import("../modules/shop/data.mjs");
const C_ = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const Promo = await import("../modules/shop/promo.mjs");
const NP = await import("../modules/shop/netprice.mjs");
const Cat = await import("../modules/shop/netcatalog.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const Admin = await import("../modules/shop/admin.mjs");
const X = await import("../modules/shop/export.mjs");
const M = await import("../modules/shop/mail.mjs");
const PA = await import("../modules/shop/pairadmin.mjs");
const def = (await import("../modules/shop/index.mjs")).default;
const SHOP_DIR = new URL("../modules/shop/", import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL("module.json", SHOP_DIR), "utf8"));
const EN = JSON.parse(fs.readFileSync(new URL("locales/en.json", SHOP_DIR), "utf8"));
const FR = JSON.parse(fs.readFileSync(new URL("locales/fr.json", SHOP_DIR), "utf8"));
const DAY = 24 * 3_600_000;

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6, "soleil.example.test": "93.184.215.15" };
Addr.hooks.resolve = fakeResolver(HOSTS);
/** Round test numbers only: what the workshop charges and the worst-case fees typed by the seller. */
const FEES = "1.00 + 10 %";
const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";

let n = 0;
function shop(name, host, { supplier = false, settings = {} } = {}) {
  const key = `cat${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", settings: { singleServer: true, ...settings }, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, messages: EN, mailConfigured: true });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }]);
  if (supplier) ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS },
    { collection: "config", key: "shipping", data: { mode: "zones", homeCountry: "BE", prices: { home: 500, europe: 1000, world: null }, taxRate: 0, flat: 0, pickupInfo: "" } }]);
  if (supplier) plugInvoice(ctx);   // the way of settling the shops choose (shop.settlement): the real invoice module
  ctx.can = () => true;
  return { name, ctx, key, host, base: `https://${host}/m/${key}`, ip: HOSTS[host] ?? "93.184.215.99" };
}
function link(shops) {
  const wire = { sent: [] };
  const byHost = new Map(shops.map((s) => [s.host, s]));
  for (const s of shops) {
    s.ctx.api.net = {
      request: async ({ url, method = "GET", body }) => {
        const u = new URL(url);
        const target = byHost.get(u.host);
        if (!target) return { ok: false, error: "network" };
        const payload = body === undefined ? undefined : structuredClone(body);
        wire.sent.push({ from: s.name, route: u.pathname, payload });
        const fn = ROUTES[u.pathname.slice(`/m/${target.key}/`.length)];
        if (!fn) return { ok: true, status: 404, headers: {}, json: { ok: false } };
        const res = await fn(new Request(url, { method, body: payload === undefined ? undefined : JSON.stringify(payload), headers: { "content-type": "application/json", "x-forwarded-for": s.ip } }), target.ctx);
        const text = await res.text();
        let json; try { json = JSON.parse(text); } catch { json = undefined; }
        return { ok: true, status: res.status, headers: Object.fromEntries(res.headers), ...(json === undefined ? { text } : { json }) };
      },
    };
  }
  return wire;
}
async function raw(target, route, payload, ip) {
  const res = await ROUTES[route](new Request(`${target.base}/${route}`, { method: "POST", body: JSON.stringify(payload), headers: { "content-type": "application/json", "x-forwarded-for": ip } }), target.ctx);
  const text = await res.text();
  return { status: res.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}
async function pairUp(S, C) {
  const inv = await Pair.createInvite(S.ctx);
  const req = await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  assert.equal(req.ok, true, `request: ${req.reason}`);
  const pending = (await Pair.listPairings(S.ctx)).find((p) => p.state === "pending" && p.peerId === req.pairing);
  assert.equal((await Pair.approvePairing(S.ctx, pending.id, { control: req.control })).ok, true);
  return { s: pending.id, c: req.pairing };
}
/** A product of the workshop, offered to other shops (or not), with dormant cost fields that must never leave the shop. */
async function offer(S, { title = "Tote", price = "10.00", offered = true } = {}) {
  const r = D.normaliseProduct({ title, price, stockMode: "unlimited", published: "on" });
  return S.ctx.api.store.add("products", { ...r.value, costCents: 500, marginBp: 2000, supplier: { offered, templateUrl: TPL, zone: { x: 10, y: 12.5, w: 80, h: 75 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } } });
}
/** A product of the shop that sells, made by the workshop: its frozen quote and its price (N5 adds the screen that creates it). */
async function sellOnClient(C, pairing, quote, price = "30.00") {
  const r = D.normaliseProduct({ title: "Tote by the workshop", price, stockMode: "unlimited", published: "on" });
  const id = await C.ctx.api.store.add("products", { ...r.value, net: { pairing, productId: quote.productId, variantId: quote.variantId, quote, held: "", visual: `/uploads/${crypto.randomUUID()}.png`, zone: { x: 1000, y: 1000, w: 8000, h: 8000 } } });
  await seedValidated(C, id);   // its design, validated by the workshop (T-084): these tests are about the floor and the quotes
  return id;
}
async function world({ fees = FEES } = {}) {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test", { settings: fees === null ? {} : { paymentFeesWorstCase: fees } });
  const wire = link([S, C]);
  const ids = await pairUp(S, C);
  const pid = await offer(S);
  return { S, C, wire, ...ids, pid };
}
const priv = async (s) => (await Pair.myKey(s.ctx)).privateKey;

// ── 1. The floor: pure vectors ────────────────────────────────────────────────────────────────────────────────
test("floorCents: vectors (VAT on and off, fees, shipping), rounded up only, empty fees = no floor", () => {
  const F = (fixedCents, bp) => ({ fixedCents, bp });
  const cases = [
    [{ unit: 1000, ship: 0, fees: F(0, 0), vat: 0 }, 1000],
    [{ unit: 1000, ship: 0, fees: F(0, 0), vat: 2000 }, 1200],
    [{ unit: 1000, ship: 500, fees: F(0, 0), vat: 0 }, 1500],
    [{ unit: 1000, ship: 0, fees: F(100, 0), vat: 0 }, 1100],
    [{ unit: 900, ship: 0, fees: F(0, 1000), vat: 0 }, 1000],
    [{ unit: 1000, ship: 1000, fees: F(100, 1000), vat: 0 }, 2334],         // 2100 / 0.9 = 2333.33… → up
    [{ unit: 1000, ship: 0, fees: F(0, 1000), vat: 2500 }, 1429],           // 1000 · 10000 · 12500 / (10000·9000 − 1000·2500) = 1428.57… → up
    [{ unit: 1, ship: 0, fees: F(0, 1), vat: 0 }, 2],                       // never rounded down
  ];
  for (const [input, want] of cases) assert.equal(Money.floorCents(input), want, JSON.stringify(input));
  assert.equal(Money.floorCents({ unit: 1000, ship: 0, fees: null, vat: 0 }), null, "fees empty → no floor → not publishable");
  assert.equal(Money.floorCents({ unit: 1000, ship: 0, fees: F(0, 10_000), vat: 0 }), null, "fees that take everything → no floor");
  assert.throws(() => Money.floorCents({ unit: 10.5, ship: 0, fees: F(0, 0) }), RangeError);
  assert.throws(() => Money.floorCents({ unit: 100, ship: -1, fees: F(0, 0) }), RangeError);
  // the invariant on a grid: at the floor the shop loses nothing, one cent less it would
  for (const unit of [100, 1000, 4321]) for (const ship of [0, 500]) for (const fixed of [0, 100]) for (const bp of [0, 300, 1000]) for (const vat of [0, 600, 2100]) {
    const P = Money.floorCents({ unit, ship, fees: F(fixed, bp), vat });
    const net = (p) => p - fixed - (p * bp) / 10_000 - (p * vat) / (10_000 + vat);
    assert.ok(net(P) >= unit + ship - 1e-9, `covers at ${P}`);
    assert.ok(net(P - 1) < unit + ship, `the smallest such price (${P})`);
  }
});
test("payment fees: read from one field (amount, percent or both), empty or unreadable = null", () => {
  assert.deepEqual(Money.parseFees("1.00 + 10 %"), { fixedCents: 100, bp: 1000 });
  assert.deepEqual(Money.parseFees("10% + 1,00"), { fixedCents: 100, bp: 1000 });
  assert.deepEqual(Money.parseFees("2 %"), { fixedCents: 0, bp: 200 });
  assert.deepEqual(Money.parseFees("1"), { fixedCents: 100, bp: 0 });
  for (const bad of ["", "  ", "abc", "1 + 2 + 3", "60 %", "1 % + 2 %", "-1", "1.234"]) assert.equal(Money.parseFees(bad), null, bad);
  assert.equal(Money.feesText(Money.parseFees("1 + 10 %")), "1.00 + 10 %");
});
test("the floor by shipping zone: the worst delivered zone while the country is unknown, the country's zone after, a zone not delivered = no floor", () => {
  const b = { unitCents: 1000, shipFrom: "BE", shipCents: { home: 500, europe: 1000, world: null } };
  const fees = { fixedCents: 0, bp: 0 };
  assert.deepEqual(NP.floorOf(b, { fees }), { ok: true, floor: 2000 }, "worst delivered zone: europe");
  assert.deepEqual(NP.floorOf(b, { fees, country: "BE" }), { ok: true, floor: 1500 });
  assert.deepEqual(NP.floorOf(b, { fees, country: "FR" }), { ok: true, floor: 2000 });
  assert.deepEqual(NP.floorOf(b, { fees, country: "JP" }), { ok: false, reason: "undelivered" });
  assert.deepEqual(NP.floorOf(b, { fees: null }), { ok: false, reason: "fees" });
  assert.deepEqual(NP.floorOf({ ...b, shipCents: { home: null, europe: null, world: null } }, { fees }), { ok: false, reason: "undelivered" });
  assert.deepEqual(NP.floorOf(b, { fees, qty: 3, country: "BE" }), { ok: true, floor: 3500 }, "the shipping once per line");
});

// ── 2. priceOrder caps every discount at the floor ────────────────────────────────────────────────────────────
test("priceOrder: a 100 % code, a fixed code bigger than the margin, a code on several lines: a line with a floor never goes below it", () => {
  const net = { productId: "n1", unitCents: 3000, qty: 1, floorCents: 2000 };
  const own = { productId: "o1", unitCents: 1000, qty: 1 };
  const full = Money.priceOrder([net], { kind: "percent", valueBp: 10_000 });
  assert.equal(full.lines[0].discountCents, 1000);
  assert.equal(full.totalCents, 2000, "100 %: capped at the floor");
  const fixed = Money.priceOrder([net], { kind: "fixed", cents: 2500 });
  assert.equal(fixed.discountCents, 1000, "a fixed amount bigger than the margin is capped");
  const both = Money.priceOrder([net, own], { kind: "fixed", cents: 1800 });
  assert.equal(both.lines[0].sumCents - both.lines[0].discountCents >= 2000, true);
  assert.equal(both.discountCents, 1800, "what the network line cannot take goes to the shop's own line");
  const mixedFull = Money.priceOrder([net, own], { kind: "percent", valueBp: 10_000 });
  assert.deepEqual(mixedFull.lines.map((l) => l.discountCents), [1000, 1000]);
  assert.equal(mixedFull.totalCents, 2000);
  const below = Money.priceOrder([{ ...net, floorCents: 3500 }], { kind: "percent", valueBp: 5000 });
  assert.equal(below.discountCents, 0, "a price already at or below its floor takes no discount");
  assert.deepEqual(Money.priceOrder([own], { kind: "percent", valueBp: 2000 }), Money.priceOrder([{ ...own, floorCents: undefined }], { kind: "percent", valueBp: 2000 }), "no floor: unchanged");
  assert.throws(() => Money.priceOrder([{ ...net, floorCents: -1 }]), RangeError);
  // generated carts: every line with a floor stays at or above it, whatever the code
  let s = 7;
  const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
  for (let i = 0; i < 2000; i++) {
    const lines = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, k) => {
      const unitCents = 100 + Math.floor(r() * 5000), qty = 1 + Math.floor(r() * 3);
      return r() < 0.5 ? { productId: `p${k}`, unitCents, qty, floorCents: Math.floor(r() * unitCents * qty * 1.2) } : { productId: `p${k}`, unitCents, qty };
    });
    const promo = r() < 0.5 ? { kind: "percent", valueBp: Math.floor(r() * 10_001) } : { kind: "fixed", cents: Math.floor(r() * 20_000) };
    const out = Money.priceOrder(lines, promo);
    lines.forEach((l, k) => { if (l.floorCents !== undefined) assert.ok(out.lines[k].discountCents <= Math.max(0, l.unitCents * l.qty - l.floorCents), `cart ${i} line ${k}`); });
    assert.equal(out.lines.reduce((a, l) => a + l.discountCents, 0), out.discountCents);
  }
});

// ── 3. Catalogue ──────────────────────────────────────────────────────────────────────────────────────────────
test("catalogue: the paired shop reads the offered products only, with final prices, template, zone and sheet; never a cost, a stock or a customer", async () => {
  const { S, C, c, pid } = await world();
  await offer(S, { title: "Not offered", offered: false });
  // a customer of the workshop exists: nothing of it may travel
  S.ctx.api.store.seed([{ collection: "orders", data: { number: "N-1", lines: [], customer: { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street" } } }]);
  const cat = await Cat.fetchCatalog(C.ctx, c);
  assert.equal(cat.ok, true, cat.reason);
  assert.equal(cat.items.length, 1);
  const [it] = cat.items;
  assert.equal(it.productId, pid);
  assert.deepEqual(it.variants, [{ variantId: "v1", label: "", unitCents: 1000 }]);
  assert.equal(it.templateUrl, `https://etoile.example.test${TPL}`);
  assert.deepEqual(it.zone, { x: 1000, y: 1250, w: 8000, h: 7500 }, "hundredths of a percent: whole numbers only travel");
  assert.deepEqual(it.sheet, { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" });
  assert.equal(cat.termsVersion, 1);
  assert.equal(cat.vatStatus, "notCharged");
  assert.equal(cat.next, null);
});
test("catalogue: what leaves the workshop has a fixed list of fields (no cost, margin, stock, customer)", async () => {
  const { S, C, c, s } = await world();
  S.ctx.api.store.seed([{ collection: "orders", data: { number: "N-1", lines: [], customer: { email: "camille@example.org" } } }]);
  const env = Net.makeEnvelope({ op: "catalog.list", from: c, to: s, body: { cursor: 0 }, privateKey: await priv(C) });
  const r = await raw(S, "net/catalog", env, C.ip);
  assert.equal(r.status, 200);
  for (const word of ["costCents", "marginBp", "onHand", "stockMode", "customer", "camille", "email", "supplier", "status", "description"]) assert.ok(!r.text.includes(word), `the catalogue carries « ${word} »`);
  assert.deepEqual(Object.keys(r.json.body.items[0]).sort(), ["productId", "sheet", "templateUrl", "title", "variants", "zone"]);
  assert.deepEqual(Object.keys(r.json.body).sort(), ["items", "next", "reqDigest", "reqNonce", "termsVersion", "vatStatus"]);
});
test("catalogue: pages of 50 at most", async () => {
  const { S, C, c } = await world();
  for (let i = 0; i < 54; i++) await offer(S, { title: `Tote ${i}` });
  const one = await Cat.fetchCatalog(C.ctx, c, 0);
  assert.equal(one.items.length, Cat.CATALOG_PAGE);
  assert.equal(one.next, 50);
  const two = await Cat.fetchCatalog(C.ctx, c, one.next);
  assert.equal(two.items.length, 5);
  assert.equal(two.next, null);
});

// ── 4. Quotes ─────────────────────────────────────────────────────────────────────────────────────────────────
test("quote: signed by the workshop, frozen, its digest kept by the workshop until validUntil + 30 days", async () => {
  const { S, C, c, s, pid } = await world();
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  assert.equal(q.ok, true, q.reason);
  assert.equal(q.body.unitCents, 1000);
  assert.deepEqual(q.body.shipCents, { home: 500, europe: 1000, world: null });
  assert.equal(q.body.shipFrom, "BE");
  assert.equal(q.body.vatStatus, "notCharged");
  assert.equal(q.body.termsVersion, 1);
  assert.equal(q.body.client, c);
  assert.equal(q.body.workshop, s);
  assert.ok(q.body.validUntil - q.body.issuedAt === Cat.QUOTE_TTL_MS);
  assert.match(q.body.quoteId, /^[A-Za-z0-9][A-Za-z0-9_-]{15,}$/);
  const [row] = S.ctx.api.store.dump("netQuotes");
  assert.equal(row.key, q.body.quoteId);
  assert.equal(row.data.digest, Net.digestOf(NP.quoteBody(q.quote)));
  assert.equal(row.data.expiresAt, q.body.validUntil + Cat.QUOTE_KEEP_MS);
  assert.equal(row.data.pairing, s);
  // purged by the cleanup only after validUntil + 30 days
  await Pair.cleanupNetwork(S.ctx, q.body.validUntil + 29 * DAY);
  assert.equal(S.ctx.api.store.dump("netQuotes").length, 1);
  await Pair.cleanupNetwork(S.ctx, q.body.validUntil + 31 * DAY);
  assert.equal(S.ctx.api.store.dump("netQuotes").length, 0);
});
test("quote: one quote = one order; a second use, a changed copy, an expired one and one of another pairing are refused", async () => {
  const { S, C, c, s, pid } = await world();
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  const tampered = { ...q.quote, unitCents: 100 };
  assert.deepEqual(await Cat.consumeQuote(S.ctx, s, tampered), { ok: false, reason: "tampered" });
  assert.deepEqual(await Cat.consumeQuote(S.ctx, "aaaaaaaaaaaaaaaa", q.quote), { ok: false, reason: "pairing" });
  assert.deepEqual(await Cat.consumeQuote(S.ctx, s, q.quote, q.body.validUntil + 1), { ok: false, reason: "expired" });
  assert.deepEqual(await Cat.consumeQuote(S.ctx, s, { ...q.quote, quoteId: "AAAAAAAAAAAAAAAAAAAAAA" }), { ok: false, reason: "unknown" });
  const ok = await Cat.consumeQuote(S.ctx, s, q.quote);
  assert.equal(ok.ok, true);
  assert.deepEqual(await Cat.consumeQuote(S.ctx, s, q.quote), { ok: false, reason: "used" }, "replayed");
  // two orders at once on the same quote: exactly one passes
  const q2 = await Cat.askQuote(C.ctx, c, pid, "v1");
  const both = await Promise.all([Cat.consumeQuote(S.ctx, s, q2.quote), Cat.consumeQuote(S.ctx, s, q2.quote)]);
  assert.deepEqual(both.map((x) => x.ok).sort(), [false, true]);
  assert.equal(both.find((x) => !x.ok).reason, "used");
});
test("quote: the shop that sells refuses a quote with a bad signature, of another pairing, expired, or for another product", async () => {
  const { C, c, pid } = await world();
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  const p = await Pair.getPairing(C.ctx, c);
  assert.equal(Cat.checkQuote(q.quote, p).ok, true);
  assert.equal(Cat.checkQuote({ ...q.quote, unitCents: 1 }, p).reason, "signature");
  const stranger = Net.generateKeyPair();
  const forged = { ...q.body, unitCents: 1 };
  assert.equal(Cat.checkQuote({ ...forged, sig: Net.sign(stranger.privateKey, NP.quoteSignedText(forged)) }, p).reason, "signature", "signed by a key that is not the pinned one");
  assert.equal(Cat.checkQuote(q.quote, { ...p, id: "bbbbbbbbbbbbbbbb" }).reason, "pairing");
  assert.equal(Cat.checkQuote(q.quote, p, { now: q.body.validUntil }).reason, "expired");
  assert.equal(Cat.checkQuote(q.quote, p, { productId: "other" }).reason, "product");
  assert.equal(Cat.checkQuote({ ...q.quote, vatStatus: "maybe" }, p).reason, "malformed");
});
test("quote: a replayed question is refused (fixed answer), and a paired shop has a daily count of quotes", async () => {
  const { S, C, c, s, wire, pid } = await world();
  await Cat.askQuote(C.ctx, c, pid, "v1");
  const sent = wire.sent.find((x) => x.payload?.op === "quote.ask").payload;
  const again = await raw(S, "net/quote", sent, C.ip);
  assert.equal(again.status, 401);
  assert.equal(again.text, JSON.stringify({ ok: false, error: "refused" }));
  assert.equal(S.ctx.api.store.dump("netQuotes").length, 1, "no second quote for a copy");
  const sp = await Pair.getPairing(S.ctx, s);
  const { _row, ...data } = sp;
  await S.ctx.api.store.update(_row, { ...data, quotes: { day: Math.floor(Date.now() / DAY), count: Cat.QUOTES_PER_DAY } });
  const env = Net.makeEnvelope({ op: "quote.ask", from: c, to: s, body: { productId: pid, variantId: "v1" }, privateKey: await priv(C) });
  const over = await raw(S, "net/quote", env, C.ip);
  assert.equal(over.text, JSON.stringify({ ok: false, error: "limit" }));
});

// ── 5. Kill switches and roles: fixed refusals ────────────────────────────────────────────────────────────────
test("kill switches: shop paused, pairing suspended, workshop mode off, product not offered: fixed answers, nothing issued", async () => {
  const { S, C, c, s, pid } = await world();
  const ask = async (op, body) => raw(S, op === "catalog.list" ? "net/catalog" : "net/quote", Net.makeEnvelope({ op, from: c, to: s, body, privateKey: await priv(C) }), C.ip);
  const closed = JSON.stringify({ ok: false, error: "closed" });
  // the product is not offered any more: its pause
  const row = await S.ctx.api.store.get(pid);
  await S.ctx.api.store.update(pid, { ...row.data, supplier: { ...row.data.supplier, offered: false } });
  let r = await ask("quote.ask", { productId: pid, variantId: "v1" });
  assert.deepEqual([r.status, r.text], [503, closed]);
  assert.equal((await ask("catalog.list", { cursor: 0 })).json.body.items.length, 0, "and it leaves the catalogue");
  await S.ctx.api.store.update(pid, row.data);
  // the workshop mode is off
  const sup = S.ctx.api.store.dump("config").find((x) => x.key === "supplier");
  await S.ctx.api.store.update(sup.id, { enabled: false });
  r = await ask("catalog.list", { cursor: 0 });
  assert.deepEqual([r.status, r.text], [503, closed]);
  await S.ctx.api.store.update(sup.id, { enabled: true });
  // the shop is paused
  await State.setPaused(S.ctx, true);
  r = await ask("quote.ask", { productId: pid, variantId: "v1" });
  assert.deepEqual([r.status, r.text], [503, closed]);
  assert.equal((await Cat.askQuote(C.ctx, c, pid, "v1")).ok, false);
  await State.setPaused(S.ctx, false);
  // the pairing is suspended (by the workshop): both directions stop
  await Pair.suspendPairing(S.ctx, s, true);
  r = await ask("catalog.list", { cursor: 0 });
  assert.deepEqual([r.status, r.text], [503, closed]);
  assert.deepEqual(await Cat.fetchCatalog(C.ctx, c), { ok: false, reason: "closed", level: "pairing" }, "the shop that sells does not even ask");
  assert.equal(S.ctx.api.store.dump("netQuotes").length, 0, "no quote was issued through any switch");
  await Pair.suspendPairing(S.ctx, s, false);
  assert.equal((await Cat.askQuote(C.ctx, c, pid, "v1")).ok, true, "everything open again");
});
test("roles: only a workshop answers the catalogue; a shop that sells is never asked a quote; an unknown option is a plain refusal", async () => {
  const { S, C, c, s } = await world();
  // the workshop asks the shop that sells: the shop refuses and counts it as a broken rule of the paired shop
  const env = Net.makeEnvelope({ op: "catalog.list", from: s, to: c, body: { cursor: 0 }, privateKey: await priv(S) });
  const r = await raw(C, "net/catalog", env, S.ip);
  assert.deepEqual([r.status, r.text], [401, JSON.stringify({ ok: false, error: "refused" })]);
  assert.equal((await Pair.getPairing(C.ctx, c)).abuse.count, 1);
  assert.deepEqual(await Cat.fetchCatalog(S.ctx, s), { ok: false, reason: "unknown" }, "a workshop has no workshop to read");
  const unknown = await raw(S, "net/quote", Net.makeEnvelope({ op: "quote.ask", from: c, to: s, body: { productId: "nothing", variantId: "v1" }, privateKey: await priv(C) }), C.ip);
  assert.deepEqual([unknown.status, unknown.text], [401, JSON.stringify({ ok: false, error: "refused" })]);
  assert.equal((await Pair.getPairing(S.ctx, s)).abuse, undefined, "a product gone since the catalogue is not a broken rule");
  // an unsigned stranger gets the same fixed answer and never reaches the handler
  const stranger = Net.generateKeyPair();
  const forged = await raw(S, "net/catalog", Net.makeEnvelope({ op: "catalog.list", from: c, to: s, body: { cursor: 0 }, privateKey: stranger.privateKey }), "203.0.113.50");
  assert.deepEqual([forged.status, forged.text], [401, JSON.stringify({ ok: false, error: "refused" })]);
});

// ── 6. Never at a loss, in the shop that sells ────────────────────────────────────────────────────────────────
test("saving the price of a workshop product: the sentence under the field says the minimum and why; fees empty → not publishable", async () => {
  const { C, c, pid } = await world();
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  const id = await sellOnClient(C, c, q.quote, "30.00");
  const floor = Money.floorCents({ unit: 1000, ship: 1000, fees: Money.parseFees(FEES), vat: 0 });   // the seller does not charge VAT (SELLER: franchise)
  const save = (price, extra = {}) => Admin.adminActions.saveProduct.run(C.ctx, { id, title: "Tote by the workshop", price, stockMode: "unlimited", published: "on", ...extra });
  const low = await save("20.00");
  assert.equal(low.errors.price, EN.errNetFloor.replace("{min}", `€${(floor / 100).toFixed(2)}`).replace("{example}", `€${(Math.ceil(floor / 100)).toFixed(2)}`));
  assert.ok(low.errors.price.split(/\s+/).length <= 20, "one short sentence: the minimum and an example (R13, R22)");
  assert.ok((await save((floor / 100).toFixed(2))).ok, "at the floor exactly: accepted");
  // VAT on: the floor goes up with the product's rate
  const seller = C.ctx.api.store.dump("config").find((x) => x.key === "seller");
  await C.ctx.api.store.update(seller.id, { ...seller.data, vatStatus: "subject", vatNumber: "BE0000000000" });
  const withVat = await save((floor / 100).toFixed(2), { taxRate: "20" });
  assert.match(withVat.errors.price, /at least/, "the same price no longer covers the VAT");
  await C.ctx.api.store.update(seller.id, seller.data);
  // the fees setting is empty: nothing made by a workshop can be sold
  const setting = C.ctx.setting;
  C.ctx.setting = (k) => (k === "paymentFeesWorstCase" ? "" : setting(k));
  assert.deepEqual(await save("99.00"), { errors: { price: EN.errNetFees } });
  assert.deepEqual(await Admin.adminActions.setPublished.run(C.ctx, { id, enabled: "1" }), { error: EN.errNetFees });
  const added = await C_.addToCart(C.ctx, null, { productId: id, variantId: "v1", qty: 1 });
  assert.deepEqual([added.ok, added.reason], [false, "unknown"], "the cart refuses it too");
  C.ctx.setting = setting;
});
test("cart and checkout: a 100 % code or a fixed code bigger than the margin never takes a workshop line below its floor; the order keeps a copy of the frozen quote", async () => {
  const { C, c, pid } = await world();
  openShop(C.ctx, { seller: false });
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  const id = await sellOnClient(C, c, q.quote, "30.00");
  const floor = Money.floorCents({ unit: 1000, ship: 1000, fees: Money.parseFees(FEES), vat: 0 });
  for (const [code, promo] of [["FULL100", { kind: "percent", valueBp: 10_000, confirmFull: true }], ["BIGFIXED", { kind: "fixed", cents: 2900 }]]) {
    assert.ok((await Promo.savePromo(C.ctx, null, { code, ...promo })).ok);
    const add = await C_.addToCart(C.ctx, null, { productId: id, variantId: "v1", qty: 1 });
    assert.equal(add.ok, true, add.reason);
    assert.equal((await C_.applyPromo(C.ctx, add.token, code, { ip: "x" })).discountCents, 3000 - floor, code);
    const view = await C_.viewCart(C.ctx, add.token);
    assert.equal(view.total - view.discount, floor, `${code}: the cart shows the floor`);
    const r = await O.checkout(C.ctx, add.token, { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels", terms: TERMS_ID });
    assert.equal(r.ok, true, JSON.stringify(r.errors ?? r.reason));
    assert.equal(r.order.total, floor, `${code}: paid = the floor`);
    const n = D.netOf(await D.getProduct(C.ctx, id));
    assert.deepEqual(r.order.lines[0].net, { pairing: c, productId: pid, variantId: "v1", currency: "EUR", quote: q.quote, visual: n.visual, zone: n.zone, design: n.design, rights: false }, "the frozen quote and its currency are copied, never computed again; the validated design is named");
    assert.match(r.order.lines[0].net.design.key, /^[0-9a-f]{64}$/);
  }
});
test("checkout re-reads the frozen quote: an expired quote or a product paused for a price change is refused before anything is taken", async () => {
  const { C, c, pid } = await world();
  openShop(C.ctx, { seller: false });
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  const id = await sellOnClient(C, c, q.quote, "30.00");
  const add = await C_.addToCart(C.ctx, null, { productId: id, variantId: "v1", qty: 1 });
  const form = { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels", terms: TERMS_ID };
  const C2 = add.token;
  // the cart lives 5 minutes: the end of the quote is simulated by moving its end into the past (the cart and the checkout run now)
  const row = await C.ctx.api.store.get(id);
  await C.ctx.api.store.update(id, { ...row.data, net: { ...row.data.net, quote: { ...q.quote, validUntil: Date.now() - 1 } } });
  assert.deepEqual(await O.checkout(C.ctx, C2, form), { ok: false, reason: "changed" });
  await C.ctx.api.store.update(id, { ...row.data, net: { ...row.data.net, held: "price" } });
  assert.deepEqual(await O.checkout(C.ctx, C2, form), { ok: false, reason: "changed" });
  assert.equal((await D.listOrders(C.ctx)).length, 0);
});

// ── 7. The workshop's price goes up ───────────────────────────────────────────────────────────────────────────
test("the workshop's price goes up: the product is paused at the next quote, the dashboard says « Workshop price changed », a price at the new floor ends it", async () => {
  const { S, C, c, pid } = await world();
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  const id = await sellOnClient(C, c, q.quote, "30.00");
  assert.equal(await def.dashboard.tasks["workshop-price"](C.ctx), 0);
  // the same price again: nothing changes
  assert.deepEqual(await Cat.applyQuote(C.ctx, id, (await Cat.askQuote(C.ctx, c, pid, "v1")).quote), { ok: true, paused: false });
  // the workshop raises its price
  const row = await S.ctx.api.store.get(pid);
  await S.ctx.api.store.update(pid, { ...row.data, variants: [{ ...row.data.variants[0], price: 2000 }] });
  // the quote ends soon: the scheduled task asks again
  const p = await C.ctx.api.store.get(id);
  await C.ctx.api.store.update(id, { ...p.data, net: { ...p.data.net, quote: { ...p.data.net.quote, validUntil: Date.now() + DAY } } });
  assert.deepEqual(await Cat.refreshQuotes(C.ctx), { asked: 1 });
  const paused = await D.getProduct(C.ctx, id);
  assert.equal(paused.status, "draft", "off sale");
  assert.equal(D.netOf(paused).held, "price");
  assert.equal(NP.quoteBody(D.netOf(paused).quote).unitCents, 2000, "the new quote is kept");
  assert.equal(await def.dashboard.tasks["workshop-price"](C.ctx), 1);
  assert.deepEqual(C.ctx.dumpLog().filter((l) => l.action === "shop.net.paused").map((l) => l.data), [{ product: id }]);
  assert.equal((await C_.addToCart(C.ctx, null, { productId: id, variantId: "v1", qty: 1 })).ok, false);
  // the person saves a price at the new floor: the pause is over
  const floor = Money.floorCents({ unit: 2000, ship: 1000, fees: Money.parseFees(FEES), vat: 0 });
  const save = (price) => Admin.adminActions.saveProduct.run(C.ctx, { id, title: "Tote", price, stockMode: "unlimited", published: "on" });
  assert.ok((await save("30.00")).errors.price, "the old price is now below the floor");
  assert.ok((await save((floor / 100).toFixed(2))).ok);
  assert.equal(D.netOf(await D.getProduct(C.ctx, id)).held, "");
  assert.equal(await def.dashboard.tasks["workshop-price"](C.ctx), 0);
  // newer terms at the workshop: the quote is refused (not kept), the product pauses
  const t = S.ctx.api.store.dump("config").find((x) => x.key === "supplierTerms");
  await S.ctx.api.store.update(t.id, { ...TERMS, version: 2, delayDays: 9 });
  assert.deepEqual(await Cat.applyQuote(C.ctx, id, (await Cat.askQuote(C.ctx, c, pid, "v1")).quote), { ok: false, reason: "terms", paused: true });
});
test("rose(): price, shipping, a zone dropped, terms: up; the same or lower: not up", () => {
  const b = { unitCents: 1000, termsVersion: 1, shipFrom: "BE", shipCents: { home: 500, europe: 1000, world: null } };
  assert.equal(Cat.rose(null, b), false);
  assert.equal(Cat.rose(b, { ...b }), false);
  assert.equal(Cat.rose(b, { ...b, unitCents: 900 }), false);
  assert.equal(Cat.rose(b, { ...b, unitCents: 1100 }), true);
  assert.equal(Cat.rose(b, { ...b, termsVersion: 2 }), true);
  assert.equal(Cat.rose(b, { ...b, shipCents: { ...b.shipCents, europe: 1100 } }), true);
  assert.equal(Cat.rose(b, { ...b, shipCents: { ...b.shipCents, europe: null } }), true);
  assert.equal(Cat.rose(b, { ...b, shipCents: { ...b.shipCents, world: 2000 } }), false, "a new zone is not a rise");
});

// ── 8. Reserve N-1: an already-applied state answers OK ───────────────────────────────────────────────────────
test("reserve N-1: the outbox sending a state message again gets OK with the current state; an older message asking for another state is still refused", async () => {
  const { S, C, c, s, wire } = await world();
  assert.equal((await Pair.suspendPairing(C.ctx, c, true)).told, true);
  const sent = wire.sent.filter((x) => x.payload?.op === "suspend").pop().payload;
  const again = await raw(S, "net/suspend", Net.retry(sent, { privateKey: await priv(C) }), C.ip);
  assert.equal(again.status, 200, "same id, fresh nonce: idempotent");
  assert.equal(again.json.op, "suspend.ok");
  assert.equal(again.json.body.state, "suspended");
  // a different message, older, that says the same state: OK too, nothing changes
  const same = Net.makeEnvelope({ op: "suspend", from: c, to: s, body: { suspended: true, seq: sent.body.seq - 1 }, privateKey: await priv(C) });
  assert.equal((await raw(S, "net/suspend", same, C.ip)).status, 200);
  // older and asking the opposite: refused, the newer suspension holds
  const stale = Net.makeEnvelope({ op: "suspend", from: c, to: s, body: { suspended: false, seq: sent.body.seq - 1 }, privateKey: await priv(C) });
  const r = await raw(S, "net/suspend", stale, C.ip);
  assert.deepEqual([r.status, r.text], [401, JSON.stringify({ ok: false, error: "refused" })]);
  assert.equal((await Pair.getPairing(S.ctx, s)).holds.peer, true);
});

// ── 9. Manifest, rights and texts ─────────────────────────────────────────────────────────────────────────────
test("manifest: the fees setting has no default and an example; the task « Workshop price changed » is for the right to manage; no new right", () => {
  const f = manifest.settings.find((x) => x.key === "paymentFeesWorstCase");
  assert.equal(f.type, "text");
  assert.equal("default" in f, false, "no value in the repository: the seller types it");
  assert.equal(f.optional, true);
  assert.ok(f.example.en && f.example.fr);
  for (const lang of ["en", "fr"]) { assert.ok(f.label[lang].length <= 60 && !/:\s*$/.test(f.label[lang])); assert.ok(f.help[lang].length <= 60); }
  const task = manifest.dashboard.tasks.find((t) => t.id === "workshop-price");
  assert.equal(task.right, "manage");
  assert.deepEqual(manifest.rights.map((r) => r.id), ["manage", "email.view", "setup", "supplier.manage", "network.pair", "network.orders"]);
  assert.ok(manifest.logEvents.some((e) => e.key === "shop.net.paused"));
  assert.equal(Admin.adminActions.saveProduct.right ?? "manage", "manage");
});
test("texts: the new sentences in both languages with the same {variables}, short, polite, no code word, no exclamation", () => {
  const keys = ["errNetFloor", "errNetFees", "errNetUndelivered", "errNetQuote"];
  const banned = /\b(clé|slug|instance|token|jeton|webhook|route|service|identifiant|payload|api|json|cache|hash|key|signature|quote|devis|nonce|digest)\b/i;
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  for (const k of keys) {
    assert.ok(EN[k] && FR[k], k);
    assert.equal(vars(EN[k]), vars(FR[k]), k);
    for (const s of [EN[k], FR[k]]) {
      assert.ok(!banned.test(s), `${k}: « ${s} »`);
      assert.ok(!s.includes("!") && !/veuillez/i.test(s) && !/\b(tu|toi|ton|ta|tes)\b/i.test(s), k);
      for (const sentence of s.split(/(?<=\.)\s+/)) assert.ok(sentence.split(/\s+/).length <= 20, `${k}: ${sentence}`);
    }
  }
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort(), "FR and EN have the same keys");
  for (const l of [manifest.dashboard.tasks.find((t) => t.id === "workshop-price").label, manifest.settings.find((x) => x.key === "paymentFeesWorstCase").help]) assert.ok(!banned.test(l.en) && !banned.test(l.fr));
});

// ── 9b. Currency, terms, sentinel, rounding ───────────────────────────────────────────────────────────────────
test("G1 currency: the signed quote carries the workshop's currency; a quote in another currency is refused with one fixed reason; the order line copies it", async () => {
  const { C, c, pid } = await world();
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  assert.equal(q.body.currency, "EUR", "an amount never travels without its currency");
  const p = await Pair.getPairing(C.ctx, c);
  assert.equal(Cat.checkQuote(q.quote, p, { currency: "EUR" }).ok, true);
  assert.deepEqual(Cat.checkQuote(q.quote, p, { currency: "USD" }), { ok: false, reason: "currency" });
  assert.equal(NP.quoteBody({ ...q.body, currency: undefined }), null, "no currency: malformed");
  assert.equal(NP.quoteBody({ ...q.body, currency: "eur" }), null);
  assert.equal(Cat.checkQuote({ ...q.quote, currency: "USD" }, p).reason, "signature", "the currency is signed: changing it breaks the signature");
  // the shop that sells works in another currency: asking is refused, a quote already kept is never used
  const id = await sellOnClient(C, c, q.quote, "30.00");
  const setting = C.ctx.setting;
  C.ctx.setting = (k) => (k === "currency" ? "USD" : setting(k));
  try {
    assert.deepEqual(await Cat.askQuote(C.ctx, c, pid, "v1"), { ok: false, reason: "currency" });
    assert.deepEqual(await Cat.applyQuote(C.ctx, id, q.quote), { ok: false, reason: "currency" });
    assert.deepEqual(await NP.productFloor(C.ctx, await D.getProduct(C.ctx, id)), { ok: false, reason: "currency" });
    assert.equal((await C_.addToCart(C.ctx, null, { productId: id, variantId: "v1", qty: 1 })).ok, false, "the cart refuses it");
    assert.deepEqual(await Admin.adminActions.saveProduct.run(C.ctx, { id, title: "Tote", price: "99.00", stockMode: "unlimited", published: "on" }), { errors: { price: EN.errNetCurrency } });
  } finally { C.ctx.setting = setting; }
});

test("G6 new terms: visible « to review », no silent acceptance, explicit acceptance updates the accepted version, and the pause is not permanent", async () => {
  const { S, C, c, pid } = await world();
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  const id = await sellOnClient(C, c, q.quote, "30.00");
  const t = S.ctx.api.store.dump("config").find((x) => x.key === "supplierTerms");
  await S.ctx.api.store.update(t.id, { ...TERMS, version: 2, delayDays: 9 });
  // the next quote is under version 2: refused, not kept, the product pauses, the pairing says it
  const q2 = await Cat.askQuote(C.ctx, c, pid, "v1");
  assert.equal(q2.body.termsVersion, 2);
  assert.deepEqual(await Cat.applyQuote(C.ctx, id, q2.quote), { ok: false, reason: "terms", paused: true });
  assert.equal(NP.quoteBody(D.netOf(await D.getProduct(C.ctx, id)).quote).termsVersion, 1, "the quote under new terms is not kept");
  const cp = await Pair.getPairing(C.ctx, c);
  assert.deepEqual([cp.termsVersionAccepted, cp.termsVersionSeen], [1, 2]);
  assert.deepEqual(PA.stateOf(cp), { key: "terms", tone: "warn" });
  assert.equal(await def.dashboard.tasks.pairings(C.ctx), 1, "the dashboard says something waits");
  const tab = await PA.pairingBlocks(C.ctx, {});
  const read = tab.find((b) => b.action === "netReadTerms");
  assert.equal(read.title, EN.pairTermsChangedTitle.replace("{name}", "etoile_nord"));
  // the silent-acceptance bug: saving a price must NOT end the pause while the new terms are not accepted, and nothing can be sold
  const save = (price) => Admin.adminActions.saveProduct.run(C.ctx, { id, title: "Tote", price, stockMode: "unlimited", published: "on" });
  assert.deepEqual(await save("99.00"), { errors: { price: EN.errNetTermsReview } });
  assert.deepEqual(await Admin.adminActions.setPublished.run(C.ctx, { id, enabled: "1" }), { error: EN.errNetTermsReview });
  assert.equal(D.netOf(await D.getProduct(C.ctx, id)).held, "price");
  assert.equal((await C_.addToCart(C.ctx, null, { productId: id, variantId: "v1", qty: 1 })).ok, false);
  assert.equal((await Pair.getPairing(C.ctx, c)).termsVersionAccepted, 1, "nothing accepted it silently");
  // accepting a version never read is refused; a direct call without the page's token asks nothing
  assert.deepEqual(await Pair.acceptTerms(C.ctx, c, 3), { ok: false, reason: "terms_changed" });
  assert.deepEqual(await def.adminActions.netAcceptTerms.run(C.ctx, { token: "abcdefghijklmnop" }), { error: EN.errNetJoinExpired });
  // read, then accept: the accepted version moves, the quotes are asked again
  const r = await def.adminActions.netReadTerms.run(C.ctx, { id: c });
  const token = new URLSearchParams(r.redirect.slice(1)).get("terms");
  const page = await PA.pairingBlocks(C.ctx, { terms: token });
  assert.ok(page.some((b) => b.type === "table" && !b.searchable && b.rows.some((row) => row[1] === EN.pairTermDays.replace("{n}", "9"))), "the new terms are shown before the button");
  assert.equal(page.find((b) => b.action === "netAcceptTerms").submitLabel, EN.pairAcceptTerms);
  assert.deepEqual(await def.adminActions.netAcceptTerms.run(C.ctx, { token }), { ok: EN.netTermsAccepted, redirect: "?tab=pairings" });
  assert.equal((await Pair.getPairing(C.ctx, c)).termsVersionAccepted, 2);
  assert.ok(C.ctx.dumpLog().some((l) => l.action === "shop.net.accepted"));
  assert.equal(await def.dashboard.tasks.pairings(C.ctx), 0);
  const kept = D.netOf(await D.getProduct(C.ctx, id));
  assert.equal(NP.quoteBody(kept.quote).termsVersion, 2, "the quote under the accepted terms is kept");
  // the permanent-pause bug: a price at the floor ends the pause, and the next quote under the same terms does not pause again
  const floor = Money.floorCents({ unit: 1000, ship: 1000, fees: Money.parseFees(FEES), vat: 0 });
  assert.ok((await save((floor / 100).toFixed(2))).ok);
  assert.equal(D.netOf(await D.getProduct(C.ctx, id)).held, "");
  assert.deepEqual(await Cat.applyQuote(C.ctx, id, (await Cat.askQuote(C.ctx, c, pid, "v1")).quote), { ok: true, paused: false }, "not paused again for the same terms");
  assert.equal((await C_.addToCart(C.ctx, null, { productId: id, variantId: "v1", qty: 1 })).ok, true, "sold again");
});

test("G5 sentinel: the cost, the workshop price and the quote of a workshop product never reach the customer export, the order page, the e-mails, an assistant tool or the journal", async () => {
  const { S, C, c } = await world();
  openShop(C.ctx, { seller: false });
  const sentinelPid = await offer(S, { title: "Sentinel tote", price: "13.37" });
  const q = await Cat.askQuote(C.ctx, c, sentinelPid, "v1");
  assert.equal(q.body.unitCents, 1337);
  const r0 = D.normaliseProduct({ title: "Sunny tote", price: "40.00", stockMode: "unlimited", published: "on" });
  const id = await C.ctx.api.store.add("products", { ...r0.value, costCents: 424242, marginBp: 4343, net: { pairing: c, productId: q.quote.productId, variantId: q.quote.variantId, quote: q.quote, held: "" } });
  const add = await C_.addToCart(C.ctx, null, { productId: id, variantId: "v1", qty: 1 });
  assert.equal(add.ok, true, add.reason);
  const placed = await O.checkout(C.ctx, add.token, { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels", terms: TERMS_ID });
  assert.equal(placed.ok, true, JSON.stringify(placed.errors ?? placed.reason));
  assert.equal((await D.getOrder(C.ctx, placed.orderId)).lines[0].net.quote.quoteId, q.body.quoteId, "the order keeps it, for the workshop only");
  await O.afterPlaced(C.ctx, placed.orderId, placed.token); await M.settle(); await M.flush(C.ctx); await M.settle();
  assert.ok(C.ctx.calls.mail.length >= 1, "an e-mail was sent (the check below is not empty)");
  const surfaces = {
    export: JSON.stringify(await X.customerData(C.ctx, placed.orderId)),
    track: (await def.page(C.ctx, { segments: ["track", placed.token] })).blocks[0].html,
    mails: JSON.stringify(C.ctx.calls.mail),
    journal: JSON.stringify(C.ctx.dumpLog()),
    tools: JSON.stringify({ mcp: manifest.mcp ?? null, tools: def.mcp ?? def.tools ?? null }),
  };
  const numbers = ["424242", "4343", "1337", "13.37", "13,37"];   // the workshop's private numbers: searched as WHOLE numbers (random ids can contain these digits by chance)
  const sentinels = [q.body.quoteId, q.quote.sig, "costCents", "marginBp", "unitCents", "quote", "workshop"];
  // the pairing ids are this shop's own line ids: the journal names them by design (« paired », « requested »), every other surface never does
  for (const [where, text] of Object.entries(surfaces)) for (const x of where === "journal" ? sentinels : [...sentinels, c, q.body.workshop]) assert.ok(!text.toLowerCase().includes(String(x).toLowerCase()), `${where} carries « ${String(x).slice(0, 12)} »`);
  for (const [where, text] of Object.entries(surfaces)) for (const n of numbers) assert.ok(!new RegExp(`(^|[^0-9A-Za-z_-])${n.replace(/[.]/g, "\\.")}([^0-9A-Za-z_-]|$)`).test(text), `${where} carries the number « ${n} »`);
  assert.equal(manifest.mcp, undefined, "the shop has no tool for an assistant");
});

test("G4 rounding: the floor is the exact value rounded UP, never down; an exact value stays as it is", () => {
  const F = (fixedCents, bp) => ({ fixedCents, bp });
  // exact reference: ceil(costs · 10000 · (10000 + vat) / (10000 · (10000 − bp) − bp · vat)), in integers
  const ref = ({ unit, ship, fees, vat }) => {
    const num = BigInt(unit + ship + fees.fixedCents) * 10_000n * BigInt(10_000 + vat), den = 10_000n * BigInt(10_000 - fees.bp) - BigInt(fees.bp) * BigInt(vat);
    return { up: Number((num + den - 1n) / den), down: Number(num / den), exact: num % den === 0n };
  };
  const vectors = [
    [{ unit: 999, ship: 0, fees: F(0, 1), vat: 0 }, 1000],      // 999.0999… → 1000
    [{ unit: 9999, ship: 1, fees: F(0, 0), vat: 0 }, 10_000],   // exact: unchanged
    [{ unit: 1, ship: 0, fees: F(0, 0), vat: 1 }, 2],            // 1.0001 → 2
    [{ unit: 100, ship: 0, fees: F(0, 0), vat: 2100 }, 121],     // exact 121
    [{ unit: 101, ship: 0, fees: F(0, 0), vat: 2100 }, 123],     // 122.21 → 123
    [{ unit: 333, ship: 0, fees: F(0, 3333), vat: 0 }, 500],     // 499.5… → 500
    [{ unit: 1, ship: 1, fees: F(1, 4999), vat: 600 }, 7],
  ];
  for (const [input, want] of vectors) {
    const got = Money.floorCents(input), r = ref(input);
    assert.equal(got, want, JSON.stringify(input));
    assert.equal(got, r.up, `rounded up: ${JSON.stringify(input)}`);
    if (!r.exact) assert.equal(got, r.down + 1, "never the value rounded down");
  }
  let s = 11;
  const rnd = (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s % n; };
  for (let i = 0; i < 3000; i++) {
    const input = { unit: 1 + rnd(100_000), ship: rnd(5000), fees: F(rnd(500), rnd(5001)), vat: rnd(2701) };
    const got = Money.floorCents(input), r = ref(input);
    assert.equal(got, r.up, JSON.stringify(input));
    assert.ok(r.exact ? got === r.down : got === r.down + 1, JSON.stringify(input));
  }
});

// ── 10. Mutation checks ───────────────────────────────────────────────────────────────────────────────────────
/** A copy of one shop file with one change; its neighbours are imported by absolute address (the same instances as the tests use). */
async function mutant(file, from, to) {
  const here = SHOP_DIR.pathname;
  let src = fs.readFileSync(new URL(file, SHOP_DIR), "utf8");
  assert.ok(src.includes(from), `mutation target in ${file} not found: the test must follow the code`);
  src = src.replace(from, to).replace(/import\(`\.\/(\w+)\.mjs\$\{v\}`\)/g, (_m, f) => `import(${JSON.stringify(pathToFileURL(path.join(here, `${f}.mjs`)).href)})`);
  const dir = makeTempDir("cat-mutant-");
  try {
    const f = path.join(dir, file);
    fs.writeFileSync(f, src);
    return await import(pathToFileURL(f).href);
  } finally { removeTempDir(dir); }
}
const fullCode = (M) => M.priceOrder([{ productId: "n1", unitCents: 3000, qty: 1, floorCents: 2000 }], { kind: "percent", valueBp: 10_000 }).totalCents;
test("mutation: priceOrder without the floor cap lets a 100 % code take a workshop line to 0", async () => {
  assert.equal(fullCode(Money), 2000);
  const M = await mutant("money.mjs", "room: floor === null ? sum : Math.max(0, sum - floor)", "room: sum");
  assert.equal(fullCode(M), 0, "the mutant sells at a loss: the real file does not (see above)");
});
test("mutation: consumeQuote without the digest check accepts a changed quote", async () => {
  const { S, C, c, s, pid } = await world();
  const q = await Cat.askQuote(C.ctx, c, pid, "v1");
  const tampered = { ...q.quote, unitCents: 100 };
  assert.equal((await Cat.consumeQuote(S.ctx, s, tampered)).reason, "tampered");
  const M = await mutant("netcatalog.mjs", `if (!sameDigest(Net.digestOf(body), String(r.data.digest))) return { ok: false, reason: "tampered" };`, "");
  assert.equal((await M.consumeQuote(S.ctx, s, tampered)).ok, true, "the mutant takes an order at a price the workshop never quoted");
});
