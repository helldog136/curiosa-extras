// Shop (beta): NETWORK ORDERS (modules/shop/netorder.mjs, netorderadmin.mjs, N6). Two simulated shops (a workshop and a shop that sells), each a fake context with its
// own store, linked by a fake `ctx.api.net` that calls the other shop's real routes and serves the files sent to each site (as tests/shop-net-product.test.mjs).
// Every name, address and amount is invented; amounts are round test numbers. Mutation checks at the end: the order kept without marking its quote used, and the visual
// read without checking that its path is under the shop that sold.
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
import { moduleSources, holderOf, writeCopies, withCompanions } from "./helpers/moduleFiles.mjs";

const L = await import("../modules/shop/lib.mjs");
const Net = await import("../modules/shop/net.mjs");
const Pair = await import("../modules/shop/pairing.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const D = await import("../modules/shop/data.mjs");
const C_ = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const Ret = await import("../modules/shop/retention.mjs");
const NO = await import("../modules/shop/netorder.mjs");
const M = await import("../modules/shop/mail.mjs");
const X = await import("../modules/shop/export.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const def = (await import("../modules/shop/index.mjs")).default;
const SHOP_DIR = new URL("../modules/shop/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, SHOP_DIR), "utf8"));
const manifest = read("module.json"), EN = read("locales/en.json"), FR = read("locales/fr.json");

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6, "autre.example.test": PUBLIC_V4 };
Addr.hooks.resolve = fakeResolver(HOSTS);
const FEES = "1.00 + 10 %";
const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";
const SHIPPING = { mode: "zones", homeCountry: "BE", prices: { home: 500, europe: 1000, world: null }, taxRate: 0, flat: 0, pickupInfo: "" };
/** The customer: invented, and looked for everywhere it must not be. */
const CUSTOMER = { firstName: "Camille", lastName: "Sentinelle", email: "camille.sentinelle@example.org", address: "7 Rue Imaginaire, 1000 Bruxelles", country: "BE" };
const SENTINELS = ["Sentinelle", "Rue Imaginaire", "camille.sentinelle"];
const art = (ext = "png") => `/uploads/${crypto.randomUUID()}.${ext}`;
/** The first bytes of an image as the core decodes them (text): see netorder.mjs `sniff`. */
const PNG_TEXT = `�PNG\r\n\u001a\n${"x".repeat(200)}`;

let n = 0;
function shop(name, host, { supplier = false, settings = {}, uploads = [], locale = "en" } = {}) {
  const key = `no${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", basePath: "shop", settings: { singleServer: true, ...settings }, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, messages: locale === "fr" ? FR : EN, locale, defaultLocale: "en", locales: ["en", "fr"], mailConfigured: true, uploads });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }, { collection: "config", key: "shipping", data: SHIPPING }]);
  if (supplier) ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS }]);
  if (supplier) plugInvoice(ctx);   // the way of settling the shops choose (shop.settlement): the real invoice module
  ctx.instance.id = `inst-${key}`;
  ctx.can = () => true;
  return { name, ctx, key, host };
}
/** The fake network: the other shop's real routes, the files sent to each site (`files`: host → path → { type, text }), answers that get lost (`lose`), forged answers (`forge`). */
function link(shops, net) {
  const byHost = new Map(shops.map((s) => [s.host, s]));
  for (const s of shops) {
    s.ctx.api.net = {
      request: async ({ url, method = "GET", body, maxBytes = 2 * 1024 * 1024 }) => {
        const u = new URL(url), target = byHost.get(u.host);
        net.sent.push({ from: s.host, url, body });
        if (net.down.has(u.host)) return { ok: false, error: "network" };
        if (u.pathname.startsWith("/uploads/")) {
          const f = net.files.get(u.host)?.get(u.pathname);
          if (!f) return { ok: true, status: 404, headers: {}, text: "" };
          return f.text.length > maxBytes ? { ok: false, error: "too_large" } : { ok: true, status: 200, headers: { "content-type": f.type }, text: f.text };
        }
        const forged = net.forge.get(`${u.host}${u.pathname}`);
        if (forged) return { ok: true, status: 200, headers: {}, json: forged };
        if (!target) return { ok: false, error: "network" };
        const fn = ROUTES[u.pathname.slice(`/m/${target.key}/`.length)];
        if (!fn) return { ok: true, status: 404, headers: {}, json: { ok: false } };
        const res = await fn(new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "content-type": "application/json", "x-forwarded-for": HOSTS[s.host] } }), target.ctx);
        const text = await res.text();
        if (net.lose.has(u.host)) { net.lose.delete(u.host); return { ok: false, error: "network" }; }   // the work is done there, the answer never comes back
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
const panel = (s, query = {}) => def.adminPanel(s.ctx, { query });
const run = (s, name, values = {}) => def.adminActions[name].run(s.ctx, values);
const qs = (href) => Object.fromEntries(new URLSearchParams(href.replace(/^\?/, "")));
const problems = (blocks, opts) => adminPageErgonomicsProblems(blocks, opts).map((p) => `${p.rule} ${p.message}`);
/** Run `fn` with the clock of both shops moved: the signed messages carry this time, so both sides read the same one. */
async function at(ms, fn) {
  const real = Date.now;
  Date.now = () => ms;
  try { return await fn(); } finally { Date.now = real; }
}

/** Two shops paired, a workshop product, a product of the shop that sells made with it (on sale), and the visual served by the shop that sells. */
async function world({ locale = "en" } = {}) {
  const visual = art();
  const net = { sent: [], down: new Set(), lose: new Set(), forge: new Map(), files: new Map([["lune.example.test", new Map([[visual, { type: "image/png", text: PNG_TEXT }]])], ["autre.example.test", new Map()]]) };
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true }), C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: FEES }, uploads: [visual, art()], locale });
  link([S, C], net);
  const ids = await pairUp(S, C);
  const r = D.normaliseProduct({ title: "Tote", price: "40.00", stockMode: "unlimited", published: "on" });
  const pid = await S.ctx.api.store.add("products", { ...r.value, supplier: { offered: true, templateUrl: TPL, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } } });
  openShop(C.ctx, { seller: false });
  const list = await panel(C, { make: "1" });
  const href = list.find((b) => b.type === "table").rowActions[0].href.replace("{id}", "0");
  const form = (await panel(C, qs(href))).find((b) => b.action === "makeProduct");
  const values = Object.fromEntries(form.fields.map((f) => [f.name, f.value]));
  const made = await run(C, "makeProduct", { ...values, visual: JSON.stringify([{ src: visual }]), rights: "on", price: "80.00" });
  assert.equal(made.ok, (locale === "fr" ? FR : EN).makeCreated, JSON.stringify(made));
  const cid = qs(made.redirect).preview;
  await designValidated(S, C, cid);   // the design validated by the workshop before « Put on sale » (T-084)
  assert.ok((await run(C, "setPublished", { id: cid, enabled: "1" })).ok);
  return { S, C, ...ids, pid, cid, visual, net };
}
/** A customer buys `qty` and the payment is confirmed (test mode). */
async function buy(w, qty = 1) {
  const add = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty });
  assert.equal(add.ok, true, add.reason);
  const placed = await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID });
  assert.equal(placed.ok, true, JSON.stringify(placed.errors ?? placed.reason));
  const paid = await O.markPaid(w.C.ctx, placed.orderId, { eventId: `test:${placed.orderId}` });
  assert.equal(paid.state, "paid");
  await NO.settle();
  return placed.orderId;
}
const netOrders = async (s, role) => (await NO.listNetOrders(s.ctx)).filter((x) => !role || x.role === role);
const outbox = (s) => s.ctx.api.store.dump("netOutbox");
async function flushBoth(w, now = Date.now()) { await NO.settle(); await NO.flush(w.C.ctx, now); await NO.flush(w.S.ctx, now); await NO.settle(); }
/** The workshop accepts the order in one click (the design was validated before the sale: no preview per order); accepted on both sides. */
async function acceptedNow(w) {
  const sx = (await netOrders(w.S, "workshop")).find((x) => x.state === "requested");
  assert.equal((await NO.accept(w.S.ctx, sx)).ok, true);
  await flushBoth(w);
}

// ── 1. The whole path ─────────────────────────────────────────────────────────────────────────────────────────
test("happy path: paid → sent through the outbox → accepted in one click (the design was validated before the sale, T-084) → shipped → delivered → erased after the delay → receipt; nothing personal where it must not be", async () => {
  const w = await world();
  const { S, C } = w;
  const orderId = await buy(w, 2);
  await flushBoth(w);
  const [cx] = await netOrders(C, "client");
  assert.equal(cx.state, "requested"); assert.equal(cx.orderId, orderId); assert.equal(cx.qty, 2);
  assert.ok(cx.sentAt, "acknowledged");
  assert.equal(outbox(C).length, 0, "the outbox entry (and the delivery address it held) is gone once acknowledged");
  assert.ok(!JSON.stringify(cx).includes("Sentinelle"), "the shop that sells keeps no copy of the delivery details in its network order");
  const [sx] = await netOrders(S, "workshop");
  assert.deepEqual([sx.id, sx.state, sx.qty, sx.unitCents, sx.currency], [cx.id, "requested", 2, 4000, "EUR"], "the amounts come from the workshop's own quote");
  assert.deepEqual(sx.delivery, { name: "Camille Sentinelle", address: CUSTOMER.address, country: "BE" }, "minimal: no e-mail, no phone");
  assert.ok(!JSON.stringify(sx).includes(CUSTOMER.email));
  assert.equal(sx.artwork.url, `https://lune.example.test${w.visual}`, "the visual of the validated design, read from the shop that sold under its pinned address");
  assert.equal(sx.designId, cx.design.id, "the order names its design"); assert.equal(sx.designKey, cx.design.key);
  assert.equal(sx.rights, true);
  assert.equal(await NO.toAcceptCount(S.ctx), 1, "an order to accept: one fact, one count");
  assert.equal(await def.dashboard.tasks["net-accept"](S.ctx), 1, "the dashboard task « Orders to make »");
  // the e-mail to the workshop: « New order to accept » and a link, nothing about the customer
  await M.flush(S.ctx); await M.settle();
  const mails = S.ctx.calls.mail.filter((m) => m.subject !== EN.designMailSubject);   // the design's e-mail came before the sale
  assert.equal(mails.length, 1); assert.equal(mails[0].subject, EN.netMailSubject);
  assert.match(mails[0].text, /\/admin\/instances\//);
  // the workshop's section and the window: accept in one click, no preview per order
  const page = await panel(S);
  // T4-3: the orders to make are a table of the tab Workshop, on their own (the main page keeps only the orders placed with workshops)
  const table = page.find((b) => b.type === "table" && b.tab === "workshop" && b.columns.includes(EN.netColShop) && b.columns.includes(EN.netColOrder));
  assert.ok(!page.some((b) => b.type === "table" && !b.tab && b.columns.includes(EN.netColShop) && b.columns.includes(EN.netColOrder)), "no network order on the main page of the workshop");
  assert.equal(table.searchable, true); assert.equal(table.pageSize, 50);
  assert.equal(table.rows[0][2].text, EN.netState_toAccept);
  assert.deepEqual(problems(page), []);
  const dlg = (await panel(S, { no: sx._row })).find((b) => b.action === "netOrderAccept");
  assert.equal(dlg.presentation, "dialog"); assert.equal(dlg.submitLabel, EN.netAccept);
  assert.deepEqual(await run(S, "netOrderAccept", { id: sx._row }), { ok: EN.netOrderAccepted });
  await flushBoth(w);
  assert.equal((await netOrders(S, "workshop"))[0].state, "accepted");
  assert.equal((await netOrders(C, "client"))[0].state, "accepted");
  // shipped with a tracking text, then delivered
  const ship = (await panel(S, { no: sx._row })).find((b) => b.action === "netOrderShip");
  assert.ok(ship.fields.some((f) => String(f.value).includes("Camille Sentinelle")) && !ship.title.includes("Camille"), "the workshop reads where to send it");
  assert.deepEqual(await run(S, "netOrderShip", { id: sx._row, tracking: "TRK-0001" }), { ok: EN.netOrderShipped });
  await flushBoth(w);
  assert.deepEqual([(await netOrders(C, "client"))[0].state, (await netOrders(C, "client"))[0].tracking], ["shipped", "TRK-0001"]);
  assert.deepEqual(await run(S, "netOrderDeliver", { id: sx._row }), { ok: EN.netOrderDelivered });
  await flushBoth(w);
  assert.equal((await netOrders(C, "client"))[0].state, "delivered");
  // no token opens the visual any more: the design's token was withdrawn when the design was validated, the order's own (R-D1) once the workshop answered
  const route = await ROUTES["net/artwork"](new Request(`https://lune.example.test/m/${C.key}/net/artwork?t=${"a".repeat(43)}`), C.ctx);
  assert.equal(route.status, 404);
  assert.equal(C.ctx.api.store.dump("netArtTokens").length, 2, "two tokens: the design's, and the order's own read token");
  assert.ok(C.ctx.api.store.dump("netArtTokens").every((r) => r.data.revoked === true));
  // erased after the delay (30 days by default), unless kept for a dispute; then the receipt
  const end = (await netOrders(S, "workshop"))[0].endedAt;
  await at(end + 29 * L.DAY, () => Ret.runRetention(S.ctx));
  assert.equal((await netOrders(S, "workshop"))[0].delivery.name, "Camille Sentinelle", "day 29: nothing yet");
  await at(end + 31 * L.DAY, async () => { await Ret.runRetention(S.ctx); await flushBoth(w, Date.now()); });
  const erased = (await netOrders(S, "workshop"))[0];
  assert.deepEqual(erased.delivery, { name: "", address: "", country: "BE" });
  assert.ok((await netOrders(C, "client"))[0].workshopErasedAt, "the shop that sold got the receipt");
  // sentinel: journal (both), mails, exports, everything the workshop sent back to the shop that sold
  const fromWorkshop = JSON.stringify(w.net.sent.filter((m) => m.from === S.host));
  const surfaces = { journalS: JSON.stringify(S.ctx.dumpLog()), journalC: JSON.stringify(C.ctx.dumpLog()), mailsS: JSON.stringify(S.ctx.calls.mail), fromWorkshop, outboxS: JSON.stringify(outbox(S)), exportS: JSON.stringify(await X.customerData(S.ctx, orderId)) };
  for (const [where, text] of Object.entries(surfaces)) for (const s of SENTINELS) assert.ok(!text.includes(s), `${where} carries « ${s} »`);
  for (const l of [...S.ctx.dumpLog(), ...C.ctx.dumpLog()].filter((x) => x.action.startsWith("shop.net.order") || x.action === "shop.net.erased")) {
    for (const v of Object.values(l.data ?? {})) assert.match(String(v), /^[A-Za-z0-9_-]+$/, "ids, states and counters only");
  }
});

test("dispute: an order kept for a dispute is not erased while its hold lasts; the hold ends by itself after DISPUTE_HOLD_MS (N6 review R1)", async () => {
  const w = await world();
  await buy(w); await flushBoth(w);
  const [sx] = await netOrders(w.S, "workshop");
  await acceptedNow(w); assert.deepEqual(await run(w.S, "netOrderDeliver", { id: sx._row }), { ok: EN.netOrderDelivered });
  assert.deepEqual(await run(w.S, "netOrderHold", { id: sx._row, hold: "on" }), { ok: EN.saved });
  await at(Date.now() + NO.DISPUTE_HOLD_MS - L.DAY, () => NO.runRetention(w.S.ctx));
  assert.equal((await netOrders(w.S, "workshop"))[0].delivery.name, "Camille Sentinelle");
  await at(Date.now() + NO.DISPUTE_HOLD_MS + L.DAY, () => NO.runRetention(w.S.ctx));
  assert.equal((await netOrders(w.S, "workshop"))[0].delivery.name, "", "a hold never keeps the details for ever");
});

// ── 2. Refusal ────────────────────────────────────────────────────────────────────────────────────────────────
test("refusal: a reason AND at least one idea, each said under its field; then the shop that sold reads both, its order is flagged, and nothing moves money", async () => {
  const w = await world();
  const orderId = await buy(w); await flushBoth(w);
  const [sx] = await netOrders(w.S, "workshop");
  const page = await panel(w.S, { refuse: sx._row });
  const form = page.find((b) => b.action === "netOrderRefuse");
  assert.deepEqual(form.fields.filter((f) => f.kind !== "hidden").map((f) => [f.name, f.kind, f.required]), [["reason", "select", true], ["ideas", "textarea", true]]);
  assert.deepEqual([form.fields.find((f) => f.name === "reason").value, form.fields.find((f) => f.name === "reason").options[0].value], ["", ""], "no reason chosen for the person");
  assert.ok(form.fields.find((f) => f.name === "ideas").example);
  assert.deepEqual(problems(page), []);
  assert.deepEqual(await run(w.S, "netOrderRefuse", { id: sx._row, reason: "rights", ideas: "" }), { errors: { ideas: EN.netErrIdeas } }, "no idea: refused, said under the field");
  assert.deepEqual(await run(w.S, "netOrderRefuse", { id: sx._row, reason: "", ideas: "a smaller print" }), { errors: { reason: EN.netErrReason } });
  for (const e of [EN.netErrIdeas, EN.netErrReason, FR.netErrIdeas, FR.netErrReason]) assert.deepEqual(errorMessageProblems(e), [], e);
  assert.equal((await netOrders(w.S, "workshop"))[0].state, "requested", "nothing changed");
  assert.equal((await run(w.S, "netOrderRefuse", { id: sx._row, reason: "rights", ideas: "A drawing of your own, or a plain bag" })).ok, EN.netOrderRefused);
  await flushBoth(w);
  const [cx] = await netOrders(w.C, "client");
  assert.deepEqual([cx.state, cx.reason, cx.ideas], ["refused", "rights", "A drawing of your own, or a plain bag"]);
  const order = await D.getOrder(w.C.ctx, orderId);
  assert.equal(order.flag, "net_refused"); assert.equal(order.state, "paid", "no automatic refund, no automatic cancel");
  assert.deepEqual(order.refunds ?? [], []);
  assert.equal(await NO.toRefundCount(w.C.ctx), 1, "the task « Refund to make »");
  const cp = await panel(w.C);
  const banner = cp.find((b) => b.type === "banner" && b.text.includes("cannot make order"));
  assert.ok(banner.text.includes(EN.netReason_rights) && banner.text.includes("A drawing of your own"), "what happened and the workshop's idea, in plain words");
  assert.equal(banner.href, `?refund=${orderId}`, "the way to the existing refund window");
  assert.ok(C_tokenRevoked(w), "no token of the visual is open");
  // a refused order is not accepted later
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { error: EN.netNotWaiting });
});
const C_tokenRevoked = (w) => w.C.ctx.api.store.dump("netArtTokens").every((r) => r.data.revoked === true);

// ── 3. What the workshop refuses ──────────────────────────────────────────────────────────────────────────────
/** A body as the shop that sells builds it: the quote, the line, the validated design (its id and key), the minimal delivery. */
async function body(w, over = {}) {
  const n = D.netOf(await D.getProduct(w.C.ctx, w.cid));
  const q = n.quote;
  const id = over.netOrderId ?? Net.newMessageId();
  // the order's own read token of the design's visual (R-D1), as the outbox of the shop that sells issues it
  const art = await NO.newArtToken(w.C.ctx, n.visual, id);
  return { netOrderId: id, quote: over.quote ?? q, lines: [{ workshopProductId: q.productId, optionId: q.variantId, qty: 1 }], design: over.design ?? { ...n.design }, artwork: { token: art.token, expiresAt: art.expiresAt }, delivery: { name: "Camille Sentinelle", address: CUSTOMER.address, country: "BE" }, artworkRights: true, ...(over.extra ?? {}) };
}
const send = async (w, b) => Pair.sendSigned(w.C.ctx, await Pair.getPairing(w.C.ctx, w.c), "order", "order", b);
test("refused by the workshop, with one fixed answer each: a changed quote, an expired quote, the same quote twice, an unknown field, a design that is not the validated one", async () => {
  const w = await world();
  const ok = await send(w, await body(w));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(ok.body.state, "requested");
  // the same quote for a second order
  const twice = await send(w, await body(w));
  assert.deepEqual([twice.ok, twice.code], [false, "refused"], "a quote is one order");
  // a changed quote (its price): the workshop's own digest says no
  const w2 = await world();
  const q = D.netOf(await D.getProduct(w2.C.ctx, w2.cid)).quote;
  const tampered = await send(w2, await body(w2, { quote: { ...q, unitCents: 1 } }));
  assert.deepEqual([tampered.ok, tampered.code], [false, "refused"]);
  // expired: the same message two weeks later
  const late = await at(Date.now() + 15 * L.DAY, async () => send(w2, await body(w2)));
  assert.deepEqual([late.ok, late.code], [false, "refused"]);
  // the body is strict: a visual (the old way), or any other unknown field, refuses the whole message
  for (const extra of [{ artwork: { path: w2.visual, token: "a".repeat(43), expiresAt: Date.now() } }, { note: "hello" }]) {
    const r = await send(w2, await body(w2, { extra }));
    assert.deepEqual([r.ok, r.code], [false, "refused"], Object.keys(extra)[0]);
  }
  // the design: another key, an unknown id, no design: the fixed answer « design »
  const n2 = D.netOf(await D.getProduct(w2.C.ctx, w2.cid));
  for (const design of [{ id: n2.design.id, key: "0".repeat(64) }, { id: Net.newMessageId(), key: n2.design.key }]) {
    const r = await send(w2, await body(w2, { design }));
    assert.deepEqual([r.ok, r.code], [false, "design"], JSON.stringify(design));
  }
  assert.deepEqual((await send(w2, await body(w2, { design: "none" }))).code, "refused", "no design object: malformed");
  assert.equal((await netOrders(w2.S, "workshop")).length, 0, "none of them was kept");
  // and none of them used the quote: the right order still goes through
  assert.equal((await send(w2, await body(w2))).ok, true);
  // the answer never carries what the other shop sent
  for (const r of [twice, tampered, late]) assert.ok(!JSON.stringify(r).includes("Sentinelle"));
});

// ── 4. The outbox ─────────────────────────────────────────────────────────────────────────────────────────────
test("outbox: an answer lost on the way is sent again with the SAME message id and a fresh nonce; the workshop keeps ONE order", async () => {
  const w = await world();
  w.net.lose.add("etoile.example.test");
  await buy(w);
  await NO.settle();
  const [e] = outbox(w.C);
  assert.equal(e.data.attempts, 1, "one try counted"); assert.ok(e.data.msgId);
  assert.equal((await netOrders(w.S, "workshop")).length, 1, "the workshop did the work");
  const first = w.net.sent.filter((m) => m.url.endsWith("/net/order")).map((m) => m.body);
  await NO.flush(w.C.ctx, Date.now() + 61_000);
  const all = w.net.sent.filter((m) => m.url.endsWith("/net/order")).map((m) => m.body);
  assert.equal(all.length, first.length + 1);
  const [a, b] = all.slice(-2);
  assert.equal(a.id, b.id, "the same message id"); assert.notEqual(a.nonce, b.nonce, "a fresh nonce");
  assert.deepEqual(a.body, b.body, "the same body");
  assert.equal(outbox(w.C).length, 0, "acknowledged: removed");
  assert.equal((await netOrders(w.S, "workshop")).length, 1, "no second order at the workshop");
});

test("outbox: a suspended pairing sends nothing and keeps the entry; after its delay the entry is dropped, never sent again, and the order asks for a refund", async () => {
  const w = await world();
  await Pair.suspendPairing(w.C.ctx, w.c, true);
  const orderId = await buy(w);
  await NO.flush(w.C.ctx);
  assert.equal((await netOrders(w.S, "workshop")).length, 0);
  assert.equal(outbox(w.C).length, 1); assert.equal(outbox(w.C)[0].data.attempts, 0, "a pause is not a failure");
  await at(Date.now() + 7 * L.DAY, () => NO.flush(w.C.ctx));
  assert.equal(outbox(w.C).length, 0, "dropped");
  assert.equal((await netOrders(w.C, "client"))[0].state, "failed");
  assert.equal((await D.getOrder(w.C.ctx, orderId)).flag, "net_failed");
  assert.equal(await NO.toRefundCount(w.C.ctx), 1);
  await Pair.suspendPairing(w.C.ctx, w.c, false);
  await NO.flush(w.C.ctx);
  assert.equal((await netOrders(w.S, "workshop")).length, 0, "never replayed");
});

test("a second order of the same product asks a fresh quote (a quote is one order), and both reach the workshop", async () => {
  const w = await world();
  await buy(w); await buy(w);
  await flushBoth(w);
  const ws = await netOrders(w.S, "workshop");
  assert.equal(ws.length, 2);
  assert.notEqual(ws[0].quoteId, ws[1].quoteId);
});

// ── 5. The order of states ────────────────────────────────────────────────────────────────────────────────────
test("states: an older message that asks the current state answers OK; one that asks another state is refused; a jump is refused", async () => {
  const w = await world();
  await buy(w); await flushBoth(w);
  const [sx] = await netOrders(w.S, "workshop");
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const msg = (b) => Pair.sendSigned(w.S.ctx, sp, "order", b.decision ? "order.answer" : "order.state", { netOrderId: sx.id, ...b });
  const seq = Date.now();
  assert.equal((await msg({ seq, decision: "accepted" })).ok, true);
  assert.equal((await msg({ seq: seq - 1, decision: "accepted" })).ok, true, "N-1 asking what is true: OK");
  assert.equal((await msg({ seq: seq - 1, decision: "refused", reason: "other", ideas: "x y z" })).code, "refused", "older and asking something else");
  assert.equal((await msg({ seq: seq + 1, state: "cancelled" })).ok, true);
  assert.equal((await msg({ seq: seq + 2, state: "shipped" })).code, "refused", "cancelled cannot be shipped");
  assert.equal((await netOrders(w.C, "client"))[0].state, "cancelled");
});

// ── 6. Rights ─────────────────────────────────────────────────────────────────────────────────────────────────
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (user, name) => { const d = decideAdminAction(user, "shop", def.adminActions, name); return Boolean(d && "handler" in d); };
test("rights: « handle orders between shops » is sensitive, Administration yes, Editorial no; owner, Administration and a custom role with that one right act; nobody else sees the section", async () => {
  const r = manifest.rights.find((x) => x.id === "network.orders");
  assert.deepEqual([r.sensitive, r.default], [true, { admin: true, editor: false }]);
  assert.ok(manifest.rights.length <= 20, "the cap of 20 rights");
  const ACTIONS = ["netOrderAccept", "netOrderRefuse", "netOrderShip", "netOrderDeliver", "netOrderHold"];
  for (const a of ACTIONS) {
    assert.equal(def.adminActions[a].right, "network.orders", a);
    assert.equal(may(person("owner"), a), true, `owner ${a}`);
    assert.equal(may(person("admin"), a), true, `Administration ${a}`);
    assert.equal(may(person("editor", ["shop:open"]), a), false, `Editorial ${a}`);
    assert.equal(may(person("none", ["shop:open", "shop:network.orders"]), a), true, `custom role with the one right ${a}`);
    assert.equal(may(person("none", ["shop:open", "shop:manage", "shop:network.pair"]), a), false, `managing or pairing is not handling orders ${a}`);
  }
  assert.deepEqual(manifest.dashboard.tasks.find((t) => t.id === "net-accept").right, "network.orders");
  assert.deepEqual(manifest.dashboard.tasks.find((t) => t.id === "net-refund").right, "setup");
  const w = await world();
  await buy(w); await flushBoth(w);
  const [sx] = await netOrders(w.S, "workshop");
  w.S.ctx.can = (x) => x === "manage";
  assert.ok(!(await panel(w.S)).some((b) => b.type === "heading" && b.text === EN.netOrdersTitle), "no section without the right (R35)");
  assert.ok(!(await panel(w.S)).some((b) => b.type === "heading" && b.text === EN.netMakeTitle), "no table of the orders to make without the right (R35)");
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { error: EN.noRightOrders }, "each action checks again");
  assert.match(EN.noRightOrders, /administration/i, "the refusal says who can help");
  w.S.ctx.can = (x) => x === "network.orders";
  assert.ok((await panel(w.S)).some((b) => b.type === "heading" && b.text === EN.netMakeTitle), "T4-3: the table « Orders to make » (the tab Workshop)");
  assert.ok(!(await panel(w.S)).some((b) => b.type === "heading" && b.text === EN.netOrdersTitle), "the workshop has placed no order: no table of the orders placed with workshops");
});

// ── 7. N5 review: the declaration, the payment fees, a shared visual ──────────────────────────────────────────
test("creating a product with a workshop asks to confirm the visual may be printed; the price help says « payment fees »; a visual used by two products stays while one uses it", async () => {
  const w = await world();
  const list = await panel(w.C, { make: "1" });
  const page = await panel(w.C, qs(list.find((b) => b.type === "table").rowActions[0].href.replace("{id}", "0")));
  const form = page.find((b) => b.action === "makeProduct");
  const values = Object.fromEntries(form.fields.map((f) => [f.name, f.value]));
  const r = await run(w.C, "makeProduct", { ...values, visual: JSON.stringify([{ src: w.visual }]) });
  assert.deepEqual(r, { errors: { rights: EN.makeErrRights } });
  assert.deepEqual(errorMessageProblems(EN.makeErrRights), []); assert.deepEqual(errorMessageProblems(FR.makeErrRights), []);
  assert.match(EN.makePriceHelp, /payment fees/); assert.match(FR.makePriceHelp, /frais de paiement/);
  for (const l of [EN, FR]) for (const k of Object.keys(l)) if (/frais|fees/i.test(l[k])) assert.match(l[k], /frais de paiement|payment fees|frais de retour|fees setting/i, `${k}: « ${l[k]} »`);
  assert.ok(EN.makePriceHelp.replace("{min}", "123.45 €").length <= 60 && FR.makePriceHelp.replace("{min}", "123,45 €").length <= 60);
  // a second product with the same visual, then the first one goes: the file stays
  const second = await run(w.C, "makeProduct", { ...values, visual: JSON.stringify([{ src: w.visual }]), rights: "on", price: "80.00" });
  const id2 = qs(second.redirect).preview;
  assert.ok((await run(w.C, "deleteProduct", { id: w.cid })).ok);
  assert.ok(w.C.ctx.dumpFiles().some((f) => f.url === w.visual && f.owner === "me"), "still used by the other product");
  assert.ok((await run(w.C, "deleteProduct", { id: id2 })).ok);
  assert.ok(!w.C.ctx.dumpFiles().some((f) => f.url === w.visual && f.owner === "me"), "used by nothing: removed");
});
test("a visual announced by a paid order is kept when its product is deleted", async () => {
  const w = await world();
  await buy(w);
  assert.ok((await run(w.C, "deleteProduct", { id: w.cid })).ok);
  assert.ok(w.C.ctx.dumpFiles().some((f) => f.url === w.visual && f.owner === "me"));
});

// ── 8. Texts ──────────────────────────────────────────────────────────────────────────────────────────────────
const KEYS = Object.keys(EN).filter((k) => /^net(Order|State|Reason|Dir|Col|Mail|Failed|Cancelled|Refused|Refuse|SeeVisual|Erased|What|Rights|Accept|Ship|Deliver|NotWaiting|F[RI]|ExIdeas|Visual|OpenVisual|Err)/.test(k) && !/^net(Approved|Ended|Refused$|Resumed|Suspended|Invite|Preview|Join|Terms|Revoked)/.test(k)).concat(["netMakeTitle", "netMakeEmpty", "netLinkedOrder", "netLinkPlaced", "netLinkMake", "noRightOrders", "flag_net_refused", "flag_net_failed", "makeFRights", "makeErrRights", "errNetFloor", "makePriceHelp", "makeMarginHelp"]);
const LABELS = ["netColOrder", "netColShop", "netColState", "netMakeTitle", "netLinkedOrder", "netLinkPlaced", "netLinkMake", "netRefuse", "netSeeVisual", "netAccept", "netShip", "netDeliver", "netFReason", "netFIdeas", "netOpenVisual", "netOrdersTitle", "makeFRights", "netState_toAccept", "netState_waiting"];
test("texts: both languages with the same {variables}; labels short; sentences short and polite; no code word, no hedge, no business or legal word", () => {
  assert.ok(KEYS.length >= 45, String(KEYS.length));
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of KEYS) { assert.ok(EN[k] && FR[k], k); assert.equal(vars(FR[k]), vars(EN[k]), k); }
  for (const [lang, l] of [["en", EN], ["fr", FR]]) {
    for (const k of LABELS) { assert.ok(l[k].length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); }
    for (const k of KEYS.filter((x) => !LABELS.includes(x))) assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
    for (const k of KEYS) {
      assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`);
      assert.ok(!/!(?!\w)/.test(l[k]), `${lang} ${k}`);
      assert.ok(!/[€$£]|commission|profit|bénéfice|legal|juridique|\bloi\b|\blaw\b|contract|contrat|quote|devis|signature|token|jeton/i.test(l[k]), `${lang} ${k}: no business, legal or technical word`);
      assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
      for (const sentence of l[k].split(/(?<=\.)\s+/)) assert.ok(sentence.split(/\s+/).length <= 20, `${lang} ${k}: ${sentence}`);
    }
  }
  for (const k of KEYS) assert.ok(!/\bveuillez\b|\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b/i.test(FR[k]), k);
  for (const f of withCompanions(SHOP_DIR, ["netorder.mjs", "netorderadmin.mjs"])) {
    const src = fs.readFileSync(new URL(f, SHOP_DIR), "utf8");
    for (const m of src.matchAll(/ctx\.t\(\s*"([A-Za-z_]+)"/g)) assert.ok(EN[m[1]] && FR[m[1]], `${f}: ${m[1]}`);
    for (const m of src.matchAll(/(?:say\(ctx, lang, |ownerNotice\(ctx, `[^`]+`, )"([A-Za-z_]+)"(?:, "([A-Za-z_]+)")?/g)) for (const k of [m[1], m[2]].filter(Boolean)) assert.ok(EN[k] && FR[k], k);
  }
  for (const r of NO.REFUSAL_REASONS) assert.ok(EN[`netReason_${r}`] && FR[`netReason_${r}`], r);
  for (const s of NO.STATES.filter((x) => x !== "requested")) assert.ok(EN[`netState_${s}`] && FR[`netState_${s}`], s);
  for (const e of ["shop.net.order", "shop.net.order.dropped", "shop.net.erased"]) assert.ok(manifest.logEvents.some((x) => x.key === e), e);
});
test("French pages: the kit's checks on the section and the windows", async () => {
  const w = await world({ locale: "fr" });
  await buy(w); await flushBoth(w);
  w.S.ctx.locale = "fr";
  const [sx] = await netOrders(w.S, "workshop");
  for (const q of [{}, { no: sx._row }, { refuse: sx._row }]) assert.deepEqual(problems(await panel(w.S, q)), [], JSON.stringify(q));
  assert.deepEqual(problems(await panel(w.C)), []);
});

// ── 9. Mutation ───────────────────────────────────────────────────────────────────────────────────────────────
async function mutant(file, from, to) {
  const here = new URL(SHOP_DIR).pathname;
  const sources = moduleSources(here, file);
  const at = holderOf(sources, file, from);
  let src = sources[at];
  assert.ok(src.includes(from), "the mutation applies");
  sources[at] = src.replace(from, to);
  const dir = makeTempDir("no-mutant-");
  try {
    const f = writeCopies(sources, file, here, dir);
    return await import(pathToFileURL(f).href);
  } finally { removeTempDir(dir); }
}
const env = (b) => ({ op: "order", body: b });
test("mutation: the order kept without marking its quote used takes the same quote twice", async () => {
  const w = await world();
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  assert.equal((await NO.onMessage(w.S.ctx, sp, env(await body(w)))).ok, true);
  assert.equal((await NO.onMessage(w.S.ctx, sp, env(await body(w)))).ok, false, "the real file: one quote, one order");
  const w2 = await world();
  const sp2 = await Pair.getPairing(w2.S.ctx, w2.s);
  const Mut = await mutant("netorder.mjs", "const used = await Cat.consumeQuote(ctx, p.id, b.quote, now);", "const used = { ok: true, quote: NP.quoteBody(b.quote) };");
  assert.equal((await Mut.onMessage(w2.S.ctx, sp2, env(await body(w2)))).ok, true);
  assert.equal((await Mut.onMessage(w2.S.ctx, sp2, env(await body(w2)))).ok, true, "the mutant takes the same quote twice");
});
test("mutation: the visual (of a design) read without checking its path is fetched from another site", async () => {
  const w = await world();
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const evil = art();
  w.net.files.get("autre.example.test").set(evil, { type: "image/png", text: PNG_TEXT });
  const a = { path: `https://autre.example.test${evil}`, token: "a".repeat(43), expiresAt: Date.now() + L.DAY };
  // a shop that sells and lies about its visual (it answers the token with that path)
  w.net.forge.set(`lune.example.test/m/${w.C.key}/net/artwork`, { ok: true, path: a.path });
  assert.deepEqual(await NO.fetchArtwork(w.S.ctx, sp, a), { ok: false, code: "refused" }, "the real file reads only under the pinned address");
  // the path is checked where the visual is read: the shop's host (host.mjs fetchArtwork, T-088 T4-2), which the workshop side calls
  const Mut = await mutant("host.mjs", "if (!NO.ART_PATH.test(path) || expiresAt <= t", "if (expiresAt <= t");
  const r = await Mut.host.fetchArtwork(w.S.ctx, { pairingId: sp.id, path: a.path, token: a.token, expiresAt: a.expiresAt });
  assert.equal(r.ok, true, "the mutant reads a file of another site");
  assert.ok(w.net.sent.some((m) => m.url.startsWith("https://autre.example.test/")));
});
