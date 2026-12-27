// Shop (beta): « Create a product with a workshop » (modules/shop/netproduct.mjs, N5), on the shop that sells. Two simulated shops (a workshop and a shop that sells),
// each a fake context with its own store, linked by a fake `ctx.api.net` that calls the other shop's real routes (as tests/shop-network-catalog.test.mjs).
// Every name is invented; every amount is a round test number, never a real price, rate or fee. Mutation check at the end: the action without its floor check.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { plugInvoice } from "./helpers/settlement.mjs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { fakeResolver, PUBLIC_V4, PUBLIC_V6 } from "./helpers/fakeResolver.mjs";
import { makeTempDir, removeTempDir } from "./helpers/tmp.mjs";
import { SELLER, openShop, TERMS_ID } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems, errorMessageProblems, forbiddenWords, labelProblems, toneProblems, conditionalWording, fillerPhrases } from "./helpers/ergonomics.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";
import { designValidated } from "./helpers/netDesign.mjs";
import { moduleSources, holderOf, writeCopies } from "./helpers/moduleFiles.mjs";

const Money = await import("../modules/shop/money.mjs");
const L = await import("../modules/shop/lib.mjs");
const Pair = await import("../modules/shop/pairing.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const D = await import("../modules/shop/data.mjs");
const C_ = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const Cat = await import("../modules/shop/netcatalog.mjs");
const NM = await import("../modules/shop/netproduct.mjs");
const X = await import("../modules/shop/export.mjs");
const M = await import("../modules/shop/mail.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const def = (await import("../modules/shop/index.mjs")).default;
const SHOP_DIR = new URL("../modules/shop/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, SHOP_DIR), "utf8"));
const manifest = read("module.json"), EN = read("locales/en.json"), FR = read("locales/fr.json");

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6 };
Addr.hooks.resolve = fakeResolver(HOSTS);
/** Invented fixtures: made-up, easy-to-spot numbers that stand for no real price, fee or cost (12.34, 3.45, 0.89 + 7 %, 321, 4321). */
const FEES = "0.89 + 7 %";
const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";
const art = (ext = "png") => `/uploads/${crypto.randomUUID()}.${ext}`;

let n = 0;
function shop(name, host, { supplier = false, settings = {}, uploads = [], locale = "en" } = {}) {
  const key = `mk${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", basePath: "shop", settings: { singleServer: true, ...settings }, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, messages: locale === "fr" ? FR : EN, locale, defaultLocale: "en", locales: ["en", "fr"], mailConfigured: true, uploads });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }]);
  if (supplier) ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS },
    { collection: "config", key: "shipping", data: { mode: "zones", homeCountry: "BE", prices: { home: 123, europe: 345, world: null }, taxRate: 0, flat: 0, pickupInfo: "" } }]);
  if (supplier) plugInvoice(ctx);   // the way of settling the shops choose (shop.settlement): the real invoice module
  ctx.instance.id = `inst-${key}`;
  ctx.can = () => true;
  return { name, ctx, key, host };
}
function link(shops, { down = new Set() } = {}) {
  const byHost = new Map(shops.map((s) => [s.host, s]));
  for (const s of shops) {
    s.ctx.api.net = {
      request: async ({ url, method = "GET", body }) => {
        const u = new URL(url), target = byHost.get(u.host);
        if (!target || down.has(u.host)) return { ok: false, error: "network" };
        // the files sent to a site (the visual of a design, read once by the workshop): a PNG
        if (u.pathname.startsWith("/uploads/")) return { ok: true, status: 200, headers: { "content-type": "image/png" }, text: `\uFFFDPNG\r\n\u001a\n${"x".repeat(200)}` };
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
async function pairUp(S, C) {
  const inv = await Pair.createInvite(S.ctx);
  const req = await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  assert.equal(req.ok, true, `request: ${req.reason}`);
  const pending = (await Pair.listPairings(S.ctx)).find((p) => p.state === "pending" && p.peerId === req.pairing);
  assert.equal((await Pair.approvePairing(S.ctx, pending.id, { control: req.control })).ok, true);
  return { s: pending.id, c: req.pairing };
}
/** A product of the workshop offered to other shops, with dormant cost fields that must never leave it. */
async function offer(S, { title = "Tote", price = "12.34" } = {}) {
  const r = D.normaliseProduct({ title, price, stockMode: "unlimited", published: "on" });
  return S.ctx.api.store.add("products", { ...r.value, costCents: 321, marginBp: 4321, supplier: { offered: true, templateUrl: TPL, zone: { x: 10, y: 12.5, w: 80, h: 75 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } } });
}
const down = new Set();
async function world({ fees = FEES, uploads = [art()], locale = "en" } = {}) {
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test", { settings: fees === null ? {} : { paymentFeesWorstCase: fees }, uploads, locale });
  down.clear();
  link([S, C], { down });
  const ids = await pairUp(S, C);
  const pid = await offer(S);
  return { S, C, ...ids, pid, visual: uploads[0] };
}
const panel = (s, query = {}) => def.adminPanel(s.ctx, { query });
const run = (s, name, values = {}) => def.adminActions[name].run(s.ctx, values);
const dialogOf = (blocks) => blocks.find((b) => b.type === "adminForm" && b.action === "makeProduct");
const shown = (f) => f.fields.filter((x) => x.kind !== "hidden" && !x.folded);
const problems = (blocks, opts) => adminPageErgonomicsProblems(blocks, opts).map((p) => `${p.rule} ${p.message}`);
const qs = (href) => Object.fromEntries(new URLSearchParams(href.replace(/^\?/, "")));
const gallery = (src) => JSON.stringify([{ src }]);
/** Open the list, choose the first line: the page with its window. */
async function choose(C, line = "0") {
  const list = await panel(C, { make: "1" });
  const table = list.find((b) => b.type === "table");
  const href = table.rowActions[0].href.replace("{id}", line);
  const page = await panel(C, qs(href));
  return { list, page, form: dialogOf(page), values: { ...Object.fromEntries(dialogOf(page)?.fields.map((f) => [f.name, f.value]) ?? []), rights: "on" } };
}
/** Floor of the test workshop product (invented fixture: 12.34, shipping 3.45 to the worst zone, fees 0.89 + 7 %, no VAT). */
const FLOOR = Money.floorCents({ unit: 1234, ship: 345, fees: Money.parseFees(FEES), vat: 0 });

// ── 1. The way in ─────────────────────────────────────────────────────────────────────────────────────────────
test("the way in: next to « Add a product » only while a workshop is paired with its terms accepted; otherwise one sentence and the way to Paired shops, for who can pair", async () => {
  const C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: FEES } });
  openShop(C.ctx, { seller: false });
  let page = await panel(C);
  const links = (b) => b.filter((x) => x.type === "links").flatMap((x) => x.items);
  assert.ok(!links(page).some((l) => l.label === EN.makeCreate), "no workshop: no button");
  assert.ok(page.some((b) => b.type === "markdown" && b.text === EN.makeNoWorkshop));
  assert.deepEqual(links(page).find((l) => l.label === EN.makeOpenPairings).href, "?tab=pairings");
  C.ctx.can = (r) => r === "manage";
  page = await panel(C);
  assert.ok(!page.some((b) => b.text === EN.makeNoWorkshop) && !links(page).some((l) => l.label === EN.makeOpenPairings), "R35: no way to a tab this person cannot open");
  const w = await world();
  w.C.ctx.can = () => true;
  openShop(w.C.ctx, { seller: false });
  page = await panel(w.C);
  const products = page.find((b) => b.type === "links" && b.items.some((l) => l.label === EN.addProduct));
  assert.deepEqual(products.items.map((l) => l.label), [EN.addProduct, EN.makeCreate], "one row of actions, right under « Products »");
  assert.equal(products.items[1].href, "?make=1");
  assert.ok(!page.some((b) => b.text === EN.makeNoWorkshop));
  assert.deepEqual(problems(page), []);
  // newer terms to read: not ready (nothing is created on terms nobody accepted)
  await Pair.noteTerms(w.C.ctx, w.c, 2);
  assert.ok(!links(await panel(w.C)).some((l) => l.label === EN.makeCreate));
});

// ── 2. The list and the window ────────────────────────────────────────────────────────────────────────────────
test("the list: the workshop's products in one table with a live search and the workshop price; « Choose » opens a window with 2 visible fields and the rest folded", async () => {
  const { C } = await world();
  const { list, page, form, values } = await choose(C);
  const table = list.find((b) => b.type === "table");
  assert.equal(table.searchable, true); assert.equal(table.pageSize, 50);
  assert.deepEqual(table.columns, [EN.makeColProduct, EN.makeColPrice], "one workshop: no « Workshop » column (R14)");
  assert.deepEqual(table.rows, [["Tote", L.formatMoney(1234, "EUR", "en")]]);
  assert.equal(list.find((b) => b.type === "heading").text, EN.makeCreate);
  assert.deepEqual(problems(list), []);
  // the window
  assert.equal(form.presentation, "dialog"); assert.equal(form.submitLabel, EN.makeSubmit);
  assert.deepEqual(shown(form).map((f) => f.name), ["visual", "price", "rights"], "the short path: the visual, the price and the declaration that the visual may be printed, one click");
  assert.deepEqual([form.fields.find((f) => f.name === "rights").kind, form.fields.find((f) => f.name === "rights").required], ["switch", true]);
  const price = form.fields.find((f) => f.name === "price");
  assert.deepEqual([price.min, price.max, price.step], [undefined, undefined, undefined], "no bounds written in one notation for every language (R20): the help says the minimum in the site's format");
  assert.deepEqual(form.fields.filter((f) => f.folded).map((f) => f.name), ["title", "description", "margin"]);
  assert.deepEqual([form.fields.find((f) => f.name === "visual").kind, form.fields.find((f) => f.name === "visual").max], ["gallery", 1]);
  assert.equal(values.margin, String(D.DEFAULT_MARGIN_BP / 100), "the margin starts at the existing default, editable");
  assert.equal(values.title, "Tote");
  // the price: the proposal (workshop price + margin, rounded up), never below the floor, and the sentence under it says the lowest price
  const proposal = NM.proposedCents(1234, D.DEFAULT_MARGIN_BP);
  assert.equal(Math.round(Number(values.price) * 100), Math.max(proposal, FLOOR));
  const help = form.fields.find((f) => f.name === "price").help;
  assert.ok(help.startsWith("Not below ") && help.length <= 60, help);
  assert.deepEqual(problems(page), []);
  assert.equal(NM.proposedCents(999, 2000), 1199, "rounded UP: 1198.8 → 1199");
  assert.equal(NM.proposedCents(1000, 2000), 1200);
});

test("happy path: one click creates a DRAFT attributed to the workshop, with the references (not the workshop's private data), the quote and the claimed visual", async () => {
  const { S, C, c, pid, visual } = await world();
  const { values } = await choose(C);
  const r = await run(C, "makeProduct", { ...values, visual: gallery(visual) });
  assert.equal(r.ok, EN.makeCreated, JSON.stringify(r));
  const id = qs(r.redirect).preview;
  const p = await D.getProduct(C.ctx, id);
  assert.equal(p.status, "draft", "never published by creating it");
  assert.deepEqual(D.sourceOf(p), { name: "etoile_nord", url: "https://etoile.example.test/m/mk" + (Number(C.key.slice(2)) - 1), origin: "workshop" });
  const net = D.netOf(p);
  assert.deepEqual([net.pairing, net.productId, net.variantId, net.held], [c, pid, "v1", ""]);
  assert.equal(net.templateUrl, `https://etoile.example.test${TPL}`, "a reference to the workshop's template, not a copy");
  assert.deepEqual(net.zone, { x: 1000, y: 1250, w: 8000, h: 7500 });
  assert.equal(net.visual, visual);
  assert.equal(net.quote.unitCents, 1234, "the last known workshop price: the signed quote (its rise pauses the product)");
  assert.equal(p.costCents, null, "the workshop's own cost never comes here");
  assert.ok(!/[:\[,]\s*(321|4321)\s*[,}\]]/.test(JSON.stringify(p)), "nothing of the workshop's private fields (as JSON numbers: random ids may contain these digits)");
  assert.deepEqual(C.ctx.dumpFiles().filter((f) => f.owner === "me").map((f) => f.url), [visual], "the visual is kept by the shop");
  // the existing pause on a rise of the workshop price works on it (the quote kept is the last known workshop price)
  assert.equal((await Cat.applyQuote(C.ctx, id, { ...net.quote, unitCents: 2345 })).ok, false, "a changed quote is not signed: refused");
  const wp = await D.getProduct(S.ctx, pid);
  await S.ctx.api.store.update(pid, { ...Object.fromEntries(Object.entries(wp).filter(([k]) => k !== "id" && k !== "at")), variants: [{ ...wp.variants[0], price: 1734 }] });
  const risen = await Cat.askQuote(C.ctx, c, pid, "v1");
  assert.deepEqual(await Cat.applyQuote(C.ctx, id, risen.quote), { ok: true, paused: true }, "the workshop price went up: paused");
  assert.equal(D.netOf(await D.getProduct(C.ctx, id)).held, "price");
  // the window is the product's own window afterwards: saving keeps the references
  const newFloor = Money.floorCents({ unit: 1734, ship: 345, fees: Money.parseFees(FEES), vat: 0 });
  const saved = await run(C, "saveProduct", { id, title: "Tote with a fox", price: (newFloor / 100).toFixed(2), stockMode: "unlimited" });
  assert.equal(saved.ok, EN.saved, JSON.stringify(saved));
  assert.equal(D.netOf(await D.getProduct(C.ctx, id)).visual, visual);
  assert.equal(D.netOf(await D.getProduct(C.ctx, id)).templateUrl, net.templateUrl);
  // deleting the product removes its visual
  assert.ok((await run(C, "deleteProduct", { id })).ok);
  assert.deepEqual(C.ctx.dumpFiles().filter((f) => f.owner === "me"), [], "the visual left with the product");
});

test("the margin: changed while the price is left as proposed, the price follows it (rounded up); a typed price is the person's own", async () => {
  const { C, visual } = await world();
  const { values } = await choose(C);
  const r = await run(C, "makeProduct", { ...values, visual: gallery(visual), margin: "50" });
  const p = await D.getProduct(C.ctx, qs(r.redirect).preview);
  assert.equal(p.variants[0].price, NM.proposedCents(1234, 5000));
  assert.equal(p.marginBp, 5000);
  const { C: C2, visual: v2 } = await world();
  const w2 = (await choose(C2)).values;
  const r2 = await run(C2, "makeProduct", { ...w2, visual: gallery(v2), margin: "50", price: "70.00" });
  assert.equal((await D.getProduct(C2.ctx, qs(r2.redirect).preview)).variants[0].price, 7000);
  assert.deepEqual(await run(C2, "makeProduct", { ...w2, visual: gallery(v2), margin: "150" }), { errors: { margin: EN.makeErrMargin } });
  assert.deepEqual(errorMessageProblems(EN.makeErrMargin), []);
});

// ── 3. Never at a loss, never published without the fees ─────────────────────────────────────────────────────
test("floor: a price below the floor is refused under the price with the minimum; nothing is created and the visual is not kept", async () => {
  const { C, visual } = await world();
  const { values } = await choose(C);
  const below = ((FLOOR - 1) / 100).toFixed(2);
  const r = await run(C, "makeProduct", { ...values, visual: gallery(visual), price: below });
  assert.deepEqual(Object.keys(r), ["errors"]);
  assert.equal(r.errors.price, EN.errNetFloor.replace("{min}", L.formatMoney(FLOOR, "EUR", "en")).replace("{example}", L.formatMoney(Math.ceil(FLOOR / 100) * 100, "EUR", "en")));
  assert.ok(r.errors.price.split(/\s+/).length <= 20);
  assert.deepEqual(errorMessageProblems(r.errors.price), []);
  assert.equal((await D.listProducts(C.ctx)).length, 0);
  assert.deepEqual(C.ctx.dumpFiles().filter((f) => f.owner === "me"), []);
  const at = await run(C, "makeProduct", { ...values, visual: gallery(visual), price: (FLOOR / 100).toFixed(2) });
  assert.ok(at.ok, "at the floor exactly: created");
});

test("fees setting empty: the draft is created, but « Put on sale » is replaced by the sentence that says what to fill in, with the way there; the switch refuses too", async () => {
  const { S, C, visual } = await world({ fees: null });
  const { form, values } = await choose(C);
  assert.equal(form.fields.find((f) => f.name === "price").help, EN.makeFeesHelp);
  assert.ok(EN.makeFeesHelp.length <= 60 && FR.makeFeesHelp.length <= 60);
  const r = await run(C, "makeProduct", { ...values, visual: gallery(visual) });
  assert.equal(r.ok, EN.makeCreated);
  const id = qs(r.redirect).preview;
  await designValidated(S, C, id);   // the design is validated (T-084): what blocks now is the fees setting only
  const page = await panel(C, { preview: id });
  const banner = page.find((b) => b.type === "banner");
  assert.deepEqual([banner.text, banner.href], [EN.errNetFees, "?tab=settings"]);
  assert.ok(!page.some((b) => b.action === "setPublished"), "no button that cannot work");
  assert.deepEqual(await run(C, "setPublished", { id, enabled: "1" }), { error: EN.errNetFees });
  assert.equal((await D.getProduct(C.ctx, id)).status, "draft");
  assert.deepEqual(problems(page), []);
});

// The workshop price « 12.34 » (an invented fixture) as a whole amount (not inside a longer number or a clock reading with milliseconds). It still finds a real leak.
const WORKSHOP_PRICE = /(?<![0-9A-Za-z])12[.,]34(?![0-9])/;
test("the workshop price is found as an amount and not in a clock reading", () => {
  for (const leak of ["12.34", "12,34", "Price: 12.34 EUR", '{"price":"12.34"}', "12,34€"]) assert.ok(WORKSHOP_PRICE.test(leak), leak);
  for (const clock of ["2026-12-26T13:26:12.340Z", "2026-12-26T13:26:12.341Z", "2026-12-26T13:26:12.349Z", "112.34", "12.341"]) assert.ok(!WORKSHOP_PRICE.test(clock), clock);
});

// ── 4. Preview, putting on sale, « by <name> » everywhere, nothing private ───────────────────────────────────
test("preview, then « Put on sale »; « by etoile_nord » on the shop page, in the cart, on the order page and in the e-mail; no workshop price, quote or cost reaches them", async () => {
  const { S, C, c, visual } = await world();
  openShop(C.ctx, { seller: false });
  const { values } = await choose(C);
  const id = qs((await run(C, "makeProduct", { ...values, visual: gallery(visual), price: "80.00" })).redirect).preview;
  await designValidated(S, C, id);   // the design validated by the workshop: « Put on sale » can work
  const page = await panel(C, { preview: id });
  const html = page.find((b) => b.type === "html").html;
  assert.match(html, new RegExp(`src="${visual}"`));
  assert.match(html, /alt="Your visual in the print zone of Tote"/);
  assert.match(html, /left:10\.00%;top:12\.50%;width:80\.00%;height:75\.00%/, "the zone in percent");
  assert.ok(!/<script|https:\/\/etoile/.test(html), "static, and no image of another site");
  const put = page.find((b) => b.action === "setPublished");
  assert.equal(put.submitLabel, EN.makePublish);
  assert.deepEqual(problems(page), []);
  assert.deepEqual(await run(C, "setPublished", Object.fromEntries(put.fields.map((f) => [f.name, f.value]))), { ok: EN.saved });
  assert.equal((await D.getProduct(C.ctx, id)).status, "published");
  // the shop page and the cart
  const shopHtml = (await def.page(C.ctx, { segments: [] })).blocks[0].html;
  assert.match(shopHtml, /<h3>Tote<\/h3><p class="sh-muted">by etoile_nord<\/p>/);
  const add = await C_.addToCart(C.ctx, null, { productId: id, variantId: "v1", qty: 1 });
  assert.equal(add.ok, true, add.reason);
  assert.equal((await C_.viewCart(C.ctx, add.token)).lines[0].by, "etoile_nord");
  // the order page and the e-mail
  const placed = await O.checkout(C.ctx, add.token, { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels", terms: TERMS_ID });
  assert.equal(placed.ok, true, JSON.stringify(placed.errors ?? placed.reason));
  await O.afterPlaced(C.ctx, placed.orderId, placed.token); await M.settle(); await M.flush(C.ctx); await M.settle();
  const track = (await def.page(C.ctx, { segments: ["track", placed.token] })).blocks[0].html;
  assert.match(track, /Tote · by etoile_nord/);
  const mails = JSON.stringify(C.ctx.calls.mail);
  assert.match(mails, /Tote: made by etoile_nord/);
  const surfaces = { export: JSON.stringify(await X.customerData(C.ctx, placed.orderId)), track, mails, shop: shopHtml, journal: JSON.stringify(C.ctx.dumpLog()) };
  const q = D.netOf(await D.getProduct(C.ctx, id)).quote;
  // the pairing id is this shop's own line id: the journal names it by design (« paired »), every other surface never does
  for (const [where, text] of Object.entries(surfaces)) { for (const x of [q.quoteId, q.sig, "netQuotes", "templateUrl", ...(where === "journal" ? [] : [c])]) assert.ok(!text.includes(String(x)), `${where} carries « ${String(x).slice(0, 12)} »`);
    /* the workshop price is searched as a whole amount: a clock reading such as « 13:26:12.340Z » (seconds 12, milliseconds 34x) holds the same characters (T-163) */
    assert.ok(!WORKSHOP_PRICE.test(text), `${where} carries the workshop price`);
    /* the workshop's private numbers are searched as whole numbers: random ids may contain these digits by chance */
    assert.ok(!/(^|[^0-9A-Za-z_-])(321|4321)([^0-9A-Za-z_-]|$)/.test(text), `${where} carries a private number`); }
});

// ── 5. A workshop that does not answer ────────────────────────────────────────────────────────────────────────
test("a workshop that does not answer: one fixed sentence (never its own words) and « Try again »; the window does not open on an old list", async () => {
  const { C } = await world();
  down.add("etoile.example.test");
  const page = await panel(C, { make: "1" });
  assert.ok(page.some((b) => b.type === "markdown" && b.text === EN.makeUnreachable.replace("{name}", "etoile\\_nord")));
  const retry = page.find((b) => b.type === "links" && b.items.some((l) => l.label === EN.makeRetry));
  assert.equal(retry.items[0].href, "?make=1");
  assert.ok(!page.some((b) => b.type === "table"), "no empty list that would say « no product »");
  assert.deepEqual(problems(page), []);
  down.clear();
  assert.ok((await panel(C, { make: "1" })).some((b) => b.type === "table"), "it answers again: the list is back");
  // an address with a list nobody read: the window says so, with the way back
  const stale = await panel(C, { make: "1", t: "abcdefghijklmnop", pick: "0" });
  assert.ok(stale.some((b) => b.type === "banner" && b.text === EN.makeExpired && b.href === "?make=1"));
  assert.ok(!dialogOf(stale), "the line of an old list never opens on a new one");
  assert.deepEqual(await run(C, "makeProduct", { t: "abcdefghijklmnop", pick: "0", visual: "[]", price: "50.00" }), { error: EN.makeExpired });
});

test("the visual: one PNG, JPEG or WebP image of this site, said under its field; a file that cannot be kept is said there too", async () => {
  const { C, visual } = await world({ uploads: [art()] });
  const { values } = await choose(C);
  for (const bad of ["[]", gallery(art("gif")), gallery("https://example.org/a.png"), JSON.stringify([{ src: visual }, { src: art() }]), "not json"]) {
    const r = await run(C, "makeProduct", { ...values, visual: bad });
    assert.deepEqual(r, { errors: { visual: EN.makeErrVisual } }, bad);
  }
  assert.deepEqual(errorMessageProblems(EN.makeErrVisual), []);
  const r = await run(C, "makeProduct", { ...values, visual: gallery(art()) });   // a file nobody sent to this shop
  assert.deepEqual(r, { errors: { visual: EN.errPhotoKept } });
  assert.equal((await D.listProducts(C.ctx)).length, 0);
});

// ── 6. Rights ─────────────────────────────────────────────────────────────────────────────────────────────────
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (user, name) => { const d = decideAdminAction(user, "shop", def.adminActions, name); return Boolean(d && "handler" in d); };
test("rights: creating asks for « manage the shop » (owner, Administration, a custom role with that right; not Editorial); pairing stays « pair the shop »; every step checks again", async () => {
  assert.equal(def.adminActions.makeProduct.right, "manage");
  assert.equal(may(person("owner"), "makeProduct"), true);
  assert.equal(may(person("admin"), "makeProduct"), true);
  assert.equal(may(person("editor", ["shop:open"]), "makeProduct"), false, "Editorial");
  assert.equal(may(person("none", ["shop:open", "shop:manage"]), "makeProduct"), true, "a custom role with the single right");
  assert.equal(may(person("none", ["shop:open", "shop:network.pair"]), "makeProduct"), false, "pairing is not creating");
  assert.equal(def.adminActions.netJoin.right, "network.pair");
  const { C, visual } = await world();
  const { values } = await choose(C);
  for (const rights of [[], ["network.pair", "setup", "supplier.manage", "email.view"]]) {
    const set = new Set(rights);
    C.ctx.can = (r) => set.has(r);
    assert.deepEqual(await run(C, "makeProduct", { ...values, visual: gallery(visual) }), { error: EN.noRight });
    for (const q of [{ make: "1" }, { preview: "x1" }]) assert.equal((await panel(C, q))[0].text, EN.noRight, JSON.stringify(q));
    assert.ok(!(await panel(C)).some((b) => b.type === "links" && b.items.some((l) => l.label === EN.makeCreate)), "no button for who cannot create");
  }
  assert.match(EN.noRight, /administration/i, "the refusal says who can help (R35)");
  assert.equal((await D.listProducts(C.ctx)).length, 0);
});

// ── 7. Texts ──────────────────────────────────────────────────────────────────────────────────────────────────
const KEYS = Object.keys(EN).filter((k) => /^make[A-Z]/.test(k)).concat(["madeBy", "mailMadeBy"]);
const LABELS = ["makeCreate", "makeOpenPairings", "makeRetry", "makeColProduct", "makeColPrice", "makeColWorkshop", "makeChoose", "makeMore", "makeSubmit", "makeFVisual", "makeFPrice", "makeFMargin", "makePublish"];
const HELPS = ["makePriceHelp", "makeFeesHelp", "makeVisualHelp", "makeMarginHelp"];
test("texts: both languages with the same {variables}; labels and helps short; sentences short and polite; no code word, no hedge, no business or legal word", () => {
  assert.ok(KEYS.length >= 30, `${KEYS.length}`);
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of KEYS) { assert.ok(EN[k] && FR[k], k); assert.equal(vars(FR[k]), vars(EN[k]), k); }
  for (const [lang, l] of [["en", EN], ["fr", FR]]) {
    for (const k of LABELS) { assert.ok(l[k].length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); }
    for (const k of HELPS) assert.ok(l[k].replace("{min}", "123.45 €").length <= 60, `${lang} ${k}`);
    for (const k of KEYS.filter((x) => !LABELS.includes(x))) assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
    for (const k of KEYS) {
      assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`);
      assert.ok(!/!(?!\w)/.test(l[k]), `${lang} ${k}`);
      assert.ok(!/[€$£]|commission|profit|bénéfice|legal|juridique|\bloi\b|\blaw\b|contract|contrat|quote|devis|signature/i.test(l[k]), `${lang} ${k}: no business, legal or technical word`);
      assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
    }
  }
  for (const k of KEYS) assert.ok(!/\bveuillez\b|\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b/i.test(FR[k]), k);
  const src = fs.readFileSync(new URL("netproduct.mjs", SHOP_DIR), "utf8");
  for (const m of src.matchAll(/ctx\.t\(\s*"([A-Za-z_]+)"/g)) assert.ok(EN[m[1]] && FR[m[1]], m[1]);
});
test("French pages: the kit's checks on the list, the window and the preview", async () => {
  const { C, visual } = await world({ locale: "fr" });
  const { list, page, values } = await choose(C);
  assert.deepEqual(problems(list), []); assert.deepEqual(problems(page), []);
  const id = qs((await run(C, "makeProduct", { ...values, visual: gallery(visual) })).redirect).preview;
  const prev = await panel(C, { preview: id });
  assert.deepEqual(problems(prev), []);
  for (const b of [...list, ...page, ...prev]) for (const txt of [b.text, b.title, b.submitLabel, b.empty, ...(b.fields ?? []).flatMap((f) => [f.label, f.help]), ...(b.columns ?? [])].filter((x) => typeof x === "string")) assert.deepEqual(forbiddenWords(txt, "shop"), [], txt);
});

// ── 8. Mutation ───────────────────────────────────────────────────────────────────────────────────────────────
async function mutant(file, from, to) {
  const here = new URL(SHOP_DIR).pathname;
  const sources = moduleSources(here, file);
  const at = holderOf(sources, file, from);
  let src = sources[at];
  assert.ok(src.includes(from), "the mutation applies");
  sources[at] = src.replace(from, to);
  const dir = makeTempDir("mk-mutant-");
  try {
    const f = writeCopies(sources, file, here, dir);
    return await import(pathToFileURL(f).href);
  } finally { removeTempDir(dir); }
}
test("mutation: the action without its floor check creates a product below the floor", async () => {
  const { C, visual } = await world();
  const { values } = await choose(C);
  const below = { ...values, visual: gallery(visual), price: ((FLOOR - 1) / 100).toFixed(2) };
  assert.ok((await run(C, "makeProduct", below)).errors?.price, "the real file refuses");
  const Mut = await mutant("netproduct.mjs", "if (f.ok && price < f.floor) return { errors: { price: floorError(ctx, f.floor) } };", "");
  const r = await Mut.actions.makeProduct(C.ctx, below);
  assert.ok(r.ok, "the mutant sells at a loss");
  assert.equal((await D.listProducts(C.ctx))[0].variants[0].price, FLOOR - 1);
});
