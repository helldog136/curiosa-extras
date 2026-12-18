// Shop (beta): the DESIGN validated by the workshop before « Put on sale » (modules/shop/netdesign.mjs, T-084 D1), and what it changes for the network orders
// (no preview per order any more, a frieze of four points). Two simulated shops (a workshop and a shop that sells), each a fake context with its own store, linked
// by a fake `ctx.api.net` that calls the other shop's real routes and serves the files sent to each site. Every name, address and amount is invented.
// Replaces tests/shop-net-proof.test.mjs (N8): the per-order proof no longer exists. Mutation checks at the end: the gate without its key comparison, and the
// workshop taking an order for a design that is not validated.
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
import { submitted, answered, designValidated, shopDesign, workshopDesign } from "./helpers/netDesign.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";
import { moduleSources, holderOf, writeCopies, withCompanions } from "./helpers/moduleFiles.mjs";

const L = await import("../modules/shop/lib.mjs");
const Net = await import("../modules/shop/net.mjs");
const Pair = await import("../modules/shop/pairing.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const D = await import("../modules/shop/data.mjs");
const C_ = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const NO = await import("../modules/shop/netorder.mjs");
const ND = await import("../modules/shop/netdesign.mjs");
const Fz = await import("../modules/shop/netfrieze.mjs");
const Desk = await import("../modules/shop/desk.mjs");
const St = await import("../modules/shop/state.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const def = (await import("../modules/shop/index.mjs")).default;
const SHOP_DIR = new URL("../modules/shop/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, SHOP_DIR), "utf8"));
const manifest = read("module.json"), EN = read("locales/en.json"), FR = read("locales/fr.json");

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6, "autre.example.test": PUBLIC_V4 };
Addr.hooks.resolve = fakeResolver(HOSTS);
const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";
const SHIPPING = { mode: "zones", homeCountry: "BE", prices: { home: 500, europe: 1000, world: null }, taxRate: 0, flat: 0, pickupInfo: "" };
/** The customer: invented, and looked for everywhere it must not be. */
const CUSTOMER = { firstName: "Camille", lastName: "Sentinelle", email: "camille.sentinelle@example.org", address: "7 Rue Imaginaire, 1000 Bruxelles", country: "BE" };
const SENTINELS = ["Sentinelle", "Rue Imaginaire", "camille.sentinelle"];
const art = (ext = "png") => `/uploads/${crypto.randomUUID()}.${ext}`;
const PNG_TEXT = `�PNG\r\n\u001a\n${"x".repeat(200)}`;

let n = 0;
function shop(name, host, { supplier = false, settings = {}, uploads = [], locale = "en" } = {}) {
  const key = `dg${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", basePath: "shop", settings: { singleServer: true, ...settings }, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, messages: locale === "fr" ? FR : EN, locale, defaultLocale: "en", locales: ["en", "fr"], mailConfigured: true, uploads });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }, { collection: "config", key: "shipping", data: SHIPPING }]);
  if (supplier) ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS }]);
  if (supplier) plugInvoice(ctx);
  ctx.instance.id = `inst-${key}`;
  ctx.can = () => true;
  return { name, ctx, key, host };
}
function link(shops, net) {
  const byHost = new Map(shops.map((s) => [s.host, s]));
  for (const s of shops) {
    s.ctx.api.net = {
      request: async ({ url, method = "GET", body, maxBytes = 2 * 1024 * 1024 }) => {
        const u = new URL(url), target = byHost.get(u.host);
        net.sent.push({ from: s.host, url, body });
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
async function at(ms, fn) {
  const real = Date.now;
  Date.now = () => ms;
  try { return await fn(); } finally { Date.now = real; }
}

/** Two shops paired, a workshop product (two options), a product of the shop that sells made with it: a DRAFT, its design a draft too. */
async function world({ locale = "en" } = {}) {
  const visual = art(), visual2 = art();
  const net = { sent: [], forge: new Map(), files: new Map([["lune.example.test", new Map([[visual, { type: "image/png", text: PNG_TEXT }], [visual2, { type: "image/png", text: `${PNG_TEXT}y` }]])], ["autre.example.test", new Map()]]) };
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true, locale }), C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: "1.00 + 10 %" }, uploads: [visual, visual2], locale });
  link([S, C], net);
  const ids = await pairUp(S, C);
  const r = D.normaliseProduct({ title: "Tote", price: "40.00", stockMode: "unlimited", published: "on", variants: "Blue | 40.00 | 0" });
  const pid = await S.ctx.api.store.add("products", { ...r.value, supplier: { offered: true, templateUrl: TPL, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } } });
  openShop(C.ctx, { seller: false });
  const w = { S, C, ...ids, pid, visual, visual2, net };
  w.cid = await make(w, visual);
  return w;
}
async function make(w, visual) {
  const list = await panel(w.C, { make: "1" });
  const form = (await panel(w.C, qs(list.find((b) => b.type === "table").rowActions[0].href.replace("{id}", "0")))).find((b) => b.action === "makeProduct");
  const values = Object.fromEntries(form.fields.map((f) => [f.name, f.value]));
  const made = await run(w.C, "makeProduct", { ...values, visual: JSON.stringify([{ src: visual }]), rights: "on", price: "80.00" });
  assert.equal(made.ok, (w.C.ctx.locale === "fr" ? FR : EN).makeCreated, JSON.stringify(made));
  return qs(made.redirect).preview;
}
async function buy(w, productId = w.cid) {
  const add = await C_.addToCart(w.C.ctx, null, { productId, variantId: "v1", qty: 1 });
  assert.equal(add.ok, true, add.reason);
  const placed = await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID });
  assert.equal(placed.ok, true, JSON.stringify(placed.errors ?? placed.reason));
  assert.equal((await O.markPaid(w.C.ctx, placed.orderId, { eventId: `test:${placed.orderId}` })).state, "paid");
  await NO.settle();
  return placed.orderId;
}
const latest = async (s, role) => (await NO.listNetOrders(s.ctx)).filter((x) => x.role === role).sort((a, b) => b.createdAt - a.createdAt || (b._row > a._row ? 1 : -1))[0];
async function sync(w) { for (let i = 0; i < 2; i++) { await NO.settle(); await NO.flush(w.C.ctx); await NO.flush(w.S.ctx); await NO.settle(); } }
const product = (w) => D.getProduct(w.C.ctx, w.cid);
const gate = async (w) => ND.saleGate(w.C.ctx, await product(w));
const putOnSale = (w) => run(w.C, "setPublished", { id: w.cid, enabled: "1" });
const abuseOf = async (s, id) => Number((await Pair.getPairing(s.ctx, id)).abuse?.count ?? 0);
const artworkRoute = (w, token) => ROUTES["net/artwork"](new Request(`https://lune.example.test/m/${w.C.key}/net/artwork?t=${token}`), w.C.ctx);
/** The token of the design's visual, as it travelled in the last `design.submit`. */
const lastToken = (w) => w.net.sent.filter((m) => m.body?.op === "design.submit").pop()?.body.body.artwork.token;

// ── 1. The whole negotiation ──────────────────────────────────────────────────────────────────────────────────
test("negotiation: sent → change requested (ideas required) → sent again (version 2) → validated → on sale → a customer buys → accepted WITHOUT any preview → shipped → delivered", async () => {
  const w = await world();
  const { S, C } = w;
  // a draft, its design a draft: « Put on sale » says the way forward
  assert.equal((await shopDesign(C, w.cid)).state, "draft");
  assert.deepEqual(await putOnSale(w), { error: EN.designGate_send });
  assert.equal((await panel(C, { preview: w.cid })).find((b) => b.type === "adminForm")?.action, "designSubmit", "the page's one way forward: send the design");
  assert.ok(!(await panel(C, { preview: w.cid })).some((b) => b.action === "setPublished"), "no button that cannot work");
  // sent: pending on both shops, the visual read ONCE under the pinned address, a ticket « design » on both sides
  const sd = await submitted(S, C, w.cid, { note: "Logo centred, white ink" });
  const cd = await shopDesign(C, w.cid);
  assert.deepEqual([cd.state, cd.version, sd.version, sd.key], ["pending", 1, 1, cd.key]);
  assert.equal(sd.artwork.url, `https://lune.example.test${w.visual}`, "a link to the shop's own site, opened in a new tab");
  assert.equal(sd.note, "Logo centred, white ink");
  assert.deepEqual(sd.placement, ND.FULL, "the whole zone by default");
  for (const s of [S, C]) assert.equal((await Desk.listTickets(s.ctx)).filter((t) => t.type === "design" && t.id === `g${cd.id}`).length, 1, `${s.name}: the design's ticket`);
  assert.deepEqual(await putOnSale(w), { error: EN.designGate_waiting });
  assert.equal(await def.dashboard.tasks["net-designs"](S.ctx), 1, "the workshop's dashboard: a design to validate");
  assert.ok((await panel(S)).some((b) => b.type === "links" && b.items[0].label.startsWith(EN.designTodoValidate.split(" ·")[0]) && b.items[0].href.startsWith("?design=")), "« To do by you » on the workshop: the design's page");
  const token = lastToken(w);
  assert.equal((await artworkRoute(w, token)).status, 200, "the token opens the visual's path while the workshop reads it");
  // a change asked without an idea: said under its field, nothing changes
  const bare = await run(S, "designAnswer", { id: sd._row, result: "change_requested", reason: "feasibility", ideas: "" });
  assert.deepEqual(bare, { errors: { ideas: EN.netErrIdeas } });
  assert.deepEqual(await run(S, "designAnswer", { id: sd._row, result: "change_requested", reason: "", ideas: "A smaller logo" }), { errors: { reason: EN.netErrReason } });
  const changed = await answered(S, C, w.cid, { result: "change_requested", reason: "feasibility", ideas: "A smaller logo, 8 cm wide" });
  assert.deepEqual([changed.state, changed.refusal], ["change_requested", { reason: "feasibility", ideas: "A smaller logo, 8 cm wide" }]);
  assert.deepEqual(await putOnSale(w), { error: EN.designGate_change });
  assert.equal((await artworkRoute(w, token)).status, 404, "the token is withdrawn on the answer");
  assert.equal(await def.dashboard.tasks["workshop-price"](C.ctx), 1, "the shop's dashboard: a workshop product to check");
  assert.ok((await panel(C)).some((b) => b.type === "links" && b.items[0].label === EN.designTodoChange.replace("{what}", "Tote") && b.items[0].href === `?preview=${w.cid}`));
  // sent again: version 2, a fresh token; validated
  const sd2 = await submitted(S, C, w.cid, { note: "Smaller logo" });
  assert.equal(sd2.version, 2);
  assert.notEqual(lastToken(w), token);
  const validated = await answered(S, C, w.cid, { result: "validated" });
  assert.deepEqual([validated.state, validated.validatedKey], ["validated", validated.key]);
  assert.equal(D.netOf(await product(w)).design.key, validated.key, "the product names its validated design");
  assert.deepEqual(await run(C, "designSubmit", { id: w.cid }), { error: EN.designErrState }, "a validated design is not sent again");
  // on sale; the preview page offers the one button
  assert.ok((await panel(C, { preview: w.cid })).some((b) => b.action === "setPublished"));
  assert.deepEqual(await putOnSale(w), { ok: EN.saved });
  // a customer buys: the order names the design, carries no visual; the workshop accepts in ONE click
  await buy(w); await sync(w);
  const orderMsg = w.net.sent.find((m) => m.body?.op === "order");
  assert.deepEqual(orderMsg.body.body.design, { id: validated.id, key: validated.key });
  assert.deepEqual(Object.keys(orderMsg.body.body.artwork).sort(), ["expiresAt", "token"], "no visual per order: only a read token of the validated design's visual (R-D1)");
  const sx = await latest(S, "workshop");
  assert.deepEqual([sx.state, sx.designId, sx.designKey], ["requested", validated.id, validated.key]);
  assert.deepEqual(Fz.stepsOf(sx).map((s) => s.key), ["requested", "production", "shipped", "delivered"], "four points");
  const dlg = (await panel(S, { no: sx._row })).find((b) => b.type === "adminForm");
  assert.equal(dlg.action, "netOrderAccept", "the next step is to accept: no preview to send");
  assert.equal(w.net.sent.filter((m) => /proof/.test(String(m.body?.op ?? "") + m.url)).length, 0, "no proof message, no proof address");
  assert.deepEqual(await run(S, "netOrderAccept", { id: sx._row }), { ok: EN.netOrderAccepted });
  await sync(w);
  assert.deepEqual(await run(S, "netOrderShip", { id: sx._row, tracking: "TRK-1" }), { ok: EN.netOrderShipped });
  assert.deepEqual(await run(S, "netOrderDeliver", { id: sx._row }), { ok: EN.netOrderDelivered });
  await sync(w);
  const cx = await latest(C, "client");
  assert.equal(cx.state, "delivered");
  assert.deepEqual(Fz.stepsOf(cx).map((s) => `${s.key}:${s.mark}`), ["requested:done", "production:done", "shipped:done", "delivered:done"]);
  // the journal: the design's id and its state only; no customer detail in any design message
  const lines = [...S.ctx.dumpLog(), ...C.ctx.dumpLog()].filter((x) => x.action === "shop.desk.state" && x.data.type === "design");
  assert.ok(lines.some((l) => l.data.ticket === `g${validated.id}` && l.data.state === "validated"), "the journal says the design's state on its ticket's line");
  for (const l of lines) { assert.deepEqual(Object.keys(l.data).sort(), ["state", "ticket", "type"]); for (const v of Object.values(l.data)) assert.match(String(v), /^[A-Za-z0-9_-]{1,40}$/); }
  const designMsgs = JSON.stringify(w.net.sent.filter((m) => /^design\./.test(String(m.body?.op))));
  for (const s of SENTINELS) assert.ok(!designMsgs.includes(s) && !JSON.stringify(S.ctx.api.store.dump("designs")).includes(s), s);
});

test("refused: a reason AND an idea; the shop reads both, « Put on sale » says so; a design the workshop no longer makes is refused with a FIXED reason", async () => {
  const w = await world();
  await submitted(w.S, w.C, w.cid);
  const d = await answered(w.S, w.C, w.cid, { result: "refused", reason: "rights", ideas: "A drawing of your own" });
  assert.deepEqual([d.state, d.refusal], ["refused", { reason: "rights", ideas: "A drawing of your own" }]);
  assert.deepEqual(await putOnSale(w), { error: EN.designGate_refused });
  assert.ok((await panel(w.C)).some((b) => b.type === "links" && b.items[0].label === EN.designTodoRefused.replace("{what}", "Tote")));
  // sent again after a refusal, but the workshop stopped offering the product meanwhile: never validated, a fixed refusal
  const sd = await submitted(w.S, w.C, w.cid);
  const row = await w.S.ctx.api.store.get(w.pid);
  await w.S.ctx.api.store.update(w.pid, { ...row.data, supplier: { ...row.data.supplier, offered: false } });
  assert.deepEqual(await run(w.S, "designAnswer", { id: sd._row, result: "validated" }), { ok: EN.designRefusedFixed });
  await sync(w);
  assert.deepEqual([(await shopDesign(w.C, w.cid)).state, (await shopDesign(w.C, w.cid)).refusal], ["refused", { reason: "capacity", ideas: EN.designIdeaNotOffered }]);
  // the print zone moved since the design was sent: the same
  await w.S.ctx.api.store.update(w.pid, { ...row.data });
  const sd3 = await submitted(w.S, w.C, w.cid);
  await w.S.ctx.api.store.update(w.pid, { ...row.data, supplier: { ...row.data.supplier, zone: { x: 20, y: 10, w: 70, h: 80 } } });
  assert.deepEqual(await run(w.S, "designAnswer", { id: sd3._row, result: "validated" }), { ok: EN.designRefusedFixed });
  await sync(w);
  assert.deepEqual((await shopDesign(w.C, w.cid)).refusal, { reason: "feasibility", ideas: EN.designIdeaZone });
});

// ── 2. A change after the validation ──────────────────────────────────────────────────────────────────────────
test("a change of the visual, the placement, the option or the zone after the validation: the design is a draft again and the product goes OFF SALE at once; the same values change nothing", async () => {
  for (const patch of [(w) => ({ visual: w.visual2 }), () => ({ placement: { x: 1000, y: 1000, w: 5000, h: 5000 } }), () => ({ optionId: "v2" }), () => ({ zone: { x: 1500, y: 1000, w: 7000, h: 8000 } })]) {
    const w = await world();
    await designValidated(w.S, w.C, w.cid);
    assert.deepEqual(await putOnSale(w), { ok: EN.saved });
    // the same values: nothing moves
    const same = await ND.changeLook(w.C.ctx, w.cid, { visual: w.visual, placement: { ...ND.FULL } });
    assert.deepEqual([same.ok, same.reset, (await product(w)).status], [true, false, "published"]);
    const what = patch(w);
    const r = await ND.changeLook(w.C.ctx, w.cid, what);
    assert.deepEqual([r.ok, r.reset], [true, true], JSON.stringify(what));
    const p = await product(w);
    assert.equal(p.status, "draft", `${Object.keys(what)[0]}: off sale, never a silent keep`);
    assert.deepEqual([(await shopDesign(w.C, w.cid)).state, D.netOf(p).design.key], ["draft", ""]);
    assert.deepEqual(await gate(w), { ok: false, reason: "send" });
    assert.ok((await putOnSale(w)).error, "« Put on sale » refuses");
    // the workshop keeps its validated copy for the orders already paid; the next version replaces it
    assert.equal((await workshopDesign(w.S, r.design.id)).state, "validated");
    if (what.optionId || what.zone) continue;   // the option and the zone of these tests name nothing the workshop makes
    await submitted(w.S, w.C, w.cid);
    assert.equal((await workshopDesign(w.S, r.design.id)).version, 2);
    await answered(w.S, w.C, w.cid, { result: "validated" });
    assert.deepEqual(await putOnSale(w), { ok: EN.saved }, "validated again: on sale again");
  }
});
test("an order that names the OLD key once a new version is sent: the workshop cannot accept it in one click, refuses at reception with the fixed answer « design », and the shop that sold gets the refund task", async () => {
  const w = await world();
  await designValidated(w.S, w.C, w.cid);
  await putOnSale(w);
  // an order that arrived before the change: « Accept » checks the design again and says what to do
  await buy(w); await sync(w);
  const first = await latest(w.S, "workshop");
  await ND.changeLook(w.C.ctx, w.cid, { placement: { x: 0, y: 0, w: 5000, h: 5000 } });
  await submitted(w.S, w.C, w.cid);   // version 2 waits at the workshop: the old key is not the current one any more
  assert.deepEqual(await NO.accept(w.S.ctx, first), { ok: false, reason: "design" });
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: first._row }), { error: EN.netErrDesignChanged });
  // an order paid on the old design that reaches the workshop only now (put aside during a suspension): refused at reception, nothing kept there
  await answered(w.S, w.C, w.cid, { result: "validated" });
  await ND.changeLook(w.C.ctx, w.cid, { placement: { ...ND.FULL } });
  await designValidated(w.S, w.C, w.cid);
  await putOnSale(w);
  await Pair.suspendPairing(w.C.ctx, w.c, true);
  const orderId = await buy(w); await sync(w);
  assert.equal(w.C.ctx.api.store.dump("netOutbox").find((e) => e.data.kind === "order")?.data.held, true, "put aside");
  await Pair.suspendPairing(w.C.ctx, w.c, false);
  await ND.changeLook(w.C.ctx, w.cid, { placement: { x: 0, y: 0, w: 4000, h: 4000 } });
  await submitted(w.S, w.C, w.cid);
  assert.deepEqual(await run(w.C, "netResend", { id: w.c }), { ok: EN.deskResent });
  await sync(w);
  const cx = await latest(w.C, "client");
  assert.deepEqual([cx.state, cx.failed], ["failed", "design"]);
  assert.equal((await D.getOrder(w.C.ctx, orderId)).flag, "net_failed");
  assert.ok(await NO.toRefundCount(w.C.ctx) >= 1, "the task « Refund to make »");
  assert.equal((await NO.listNetOrders(w.S.ctx)).filter((x) => x.id === cx.id).length, 0, "nothing kept at the workshop, no customer detail");
  assert.ok(w.S.ctx.dumpLog().some((l) => l.action === "shop.net.order" && l.data.state === "refused_design"));
});

// ── 3. The gate ───────────────────────────────────────────────────────────────────────────────────────────────
test("gate: « Put on sale » refuses each state that is not validated, a stale key, a suspended pairing and newer terms, each with its way forward; the product window's switch too", async () => {
  const w = await world();
  const expect = async (reason) => {
    assert.deepEqual(await gate(w), { ok: false, reason });
    assert.equal((await putOnSale(w)).error, reason === "terms" ? EN.errNetTermsReview : EN[`designGate_${reason}`]);
    const saved = await run(w.C, "saveProduct", { id: w.cid, title: "Tote", price: "80.00", stockMode: "unlimited", published: "on" });
    assert.equal(saved.error ?? saved.errors?.price, reason === "terms" ? EN.errNetTermsReview : EN[`designGate_${reason}`], "the window's « on sale » too");
    assert.equal((await product(w)).status, "draft");
  };
  await expect("send");
  await submitted(w.S, w.C, w.cid); await expect("waiting");
  await answered(w.S, w.C, w.cid, { result: "change_requested", reason: "other", ideas: "Darker ink" }); await expect("change");
  await submitted(w.S, w.C, w.cid);
  await answered(w.S, w.C, w.cid, { result: "refused", reason: "capacity", ideas: "Next month" }); await expect("refused");
  await designValidated(w.S, w.C, w.cid);
  assert.equal((await gate(w)).ok, true);
  // a stale key: the visual changed behind the design's back (no `changeLook`): validated, but for ANOTHER key
  const row = await w.C.ctx.api.store.get(w.cid);
  await w.C.ctx.api.store.update(w.cid, { ...row.data, net: { ...row.data.net, visual: w.visual2 } });
  await expect("send");
  await w.C.ctx.api.store.update(w.cid, row.data);
  assert.equal((await gate(w)).ok, true);
  // the pairing suspended (by either shop), then newer terms to read
  await Pair.suspendPairing(w.C.ctx, w.c, true);
  await expect("pairing");
  await Pair.suspendPairing(w.C.ctx, w.c, false);
  const p = await Pair.getPairing(w.C.ctx, w.c);
  await Pair.changePairing(w.C.ctx, w.c, (x) => ({ ...x, termsVersionSeen: Number(p.termsVersionAccepted) + 1 }));
  await expect("terms");
});

// ── 4. The protocol ───────────────────────────────────────────────────────────────────────────────────────────
/** A signed message of one shop to the other, straight through the real route (every check of pairing.mjs). */
const signed = async (from, pairingId, op, body) => Pair.sendSigned(from.ctx, await Pair.getPairing(from.ctx, pairingId), "design", op, body);
const answerBody = (d, over = {}) => ({ designId: d.id, version: d.version, seq: Date.now() + 1, result: "validated", ...over });
test("design.answer: forged, tampered, replayed, older seq, older version, another pairing, a suspended pairing: refused with a fixed answer, nothing changes", async () => {
  const w = await world();
  await submitted(w.S, w.C, w.cid);
  const d = await shopDesign(w.C, w.cid);
  // forged: signed with another key (a stranger who knows the ids)
  const stranger = Net.generateKeyPair();
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const forged = Net.makeEnvelope({ op: "design.answer", from: sp.id, to: sp.peerId, body: answerBody(d), privateKey: stranger.privateKey });
  const post = (env) => ROUTES["net/design"](new Request(`https://lune.example.test/m/${w.C.key}/net/design`, { method: "POST", body: JSON.stringify(env), headers: { "content-type": "application/json", "x-forwarded-for": PUBLIC_V4 } }), w.C.ctx);
  assert.equal((await post(forged)).status, 401);
  // tampered: a good signature, then the body changed
  const good = Net.makeEnvelope({ op: "design.answer", from: sp.id, to: sp.peerId, body: answerBody(d), privateKey: (await Pair.myKey(w.S.ctx)).privateKey });
  assert.equal((await post({ ...good, body: { ...good.body, result: "refused" } })).status, 401);
  assert.equal((await shopDesign(w.C, w.cid)).state, "pending", "nothing changed");
  // the real one passes once; its replay is refused
  assert.equal((await post(good)).status, 200);
  assert.equal((await shopDesign(w.C, w.cid)).state, "validated");
  assert.notEqual((await post(good)).status, 200, "a replay");
  // an older seq asking something else, an older version: refused; the same state again: OK (idempotent)
  assert.deepEqual([(await signed(w.S, w.s, "design.answer", answerBody(d, { seq: 5, result: "refused", reason: "other", ideas: "x" }))).code], ["refused"]);
  assert.equal((await signed(w.S, w.s, "design.answer", answerBody(d, { seq: 6 }))).ok, true, "what is already true: OK");
  assert.equal((await signed(w.S, w.s, "design.answer", answerBody(d, { version: 0 }))).code, "refused");
  assert.equal((await shopDesign(w.C, w.cid)).state, "validated");
  // another pairing names this design: refused
  const w2 = await world();
  const other = await ND.onMessage(w.C.ctx, await Pair.getPairing(w2.C.ctx, w2.c), { op: "design.answer", body: answerBody(d, { result: "refused", reason: "other", ideas: "x" }) });
  assert.equal(other.ok, false);
  // a suspended pairing: nothing is received
  await Pair.suspendPairing(w.C.ctx, w.c, true);
  assert.equal((await signed(w.S, w.s, "design.answer", answerBody(d, { seq: Date.now() + 9 }))).ok, false);
});
test("kill switches at three levels: the workshop paused, the pairing suspended (put aside until a click), the workshop's product no longer offered", async () => {
  const w = await world();
  // 1. the whole workshop paused: the submission waits (« closed »), the design stays pending, then leaves once open again
  await St.setPaused(w.S.ctx, true);
  assert.ok((await run(w.C, "designSubmit", { id: w.cid })).ok);
  await sync(w);
  assert.equal((await ND.listDesigns(w.S.ctx)).length, 0, "nothing received while paused");
  assert.equal(w.C.ctx.api.store.dump("netOutbox").length, 1, "kept in the outbox");
  await St.setPaused(w.S.ctx, false);
  for (const e of w.C.ctx.api.store.dump("netOutbox")) await w.C.ctx.api.store.update(e.id, { ...e.data, nextAt: 0 });   // its next try (10 minutes later)
  await sync(w);
  assert.equal((await workshopDesign(w.S, (await shopDesign(w.C, w.cid)).id))?.state, "pending");
  // 2. the pairing suspended: the workshop's answer is put aside, sent only after « Send again »
  await Pair.suspendPairing(w.S.ctx, w.s, true);
  const sd = await workshopDesign(w.S, (await shopDesign(w.C, w.cid)).id);
  assert.ok((await run(w.S, "designAnswer", { id: sd._row, result: "validated" })).ok);
  await sync(w);
  assert.equal(w.S.ctx.api.store.dump("netOutbox")[0].data.held, true);
  await Pair.suspendPairing(w.S.ctx, w.s, false); await sync(w);
  assert.equal((await shopDesign(w.C, w.cid)).state, "pending", "never sent again by itself");
  assert.deepEqual(await run(w.S, "netResend", { id: w.s }), { ok: EN.deskResent });
  await sync(w);
  assert.equal((await shopDesign(w.C, w.cid)).state, "validated");
  // 3. the workshop's product no longer offered: a new design for it is refused; the shop's design is a draft again (« not sent »)
  const row = await w.S.ctx.api.store.get(w.pid);
  await w.S.ctx.api.store.update(w.pid, { ...row.data, supplier: { ...row.data.supplier, offered: false } });
  await ND.changeLook(w.C.ctx, w.cid, { placement: { x: 0, y: 0, w: 9000, h: 9000 } });
  assert.ok((await run(w.C, "designSubmit", { id: w.cid })).ok);
  await sync(w);
  const back = await shopDesign(w.C, w.cid);
  assert.deepEqual([back.state, back.notSent], ["draft", true]);
  assert.ok((await panel(w.C)).some((b) => b.type === "links" && b.items[0].label === EN.designTodoNotSent.replace("{what}", "Tote")));
});

// ── 5. The visual of a design ─────────────────────────────────────────────────────────────────────────────────
/** A `design.submit` body as the shop that sells builds it, with a live token for `path` (or for the real visual). */
async function submitBody(w, over = {}, artOver = {}) {
  const d = await ND.ensureDesign(w.C.ctx, w.cid);
  const look = ND.lookOf(await product(w), d.placement);
  const path = artOver.path ?? look.path;
  const t = await NO.newArtToken(w.C.ctx, D.VISUAL_URL.test(path) ? path : look.path, d.id);
  return { designId: d.id, workshopProductId: look.optionId ? D.netOf(await product(w)).productId : "", optionId: look.optionId, zone: look.zone, placement: d.placement,
    artwork: { path, token: t.token, hash: NO.artworkHashOf(path), expiresAt: t.expiresAt, type: path.split(".").pop(), dims: "", ...artOver }, note: "", version: 1, seq: Date.now() + 1, ...over };
}
test("the visual: a path of another site, a wrong type, a forged image, a file too big, or a hash of ANOTHER visual is refused; nothing is kept", async () => {
  const w = await world();
  const before = await abuseOf(w.S, w.s);
  for (const p of [`https://autre.example.test${art()}`, `//autre.example.test${art()}`, "/uploads/../secret.png", art("gif"), art("svg")]) {
    assert.equal((await signed(w.C, w.c, "design.submit", await submitBody(w, {}, { path: p, hash: NO.artworkHashOf(p) }))).code, "refused", p);
  }
  const notPng = art();
  w.net.files.get("lune.example.test").set(notPng, { type: "image/png", text: "GIF89a" + "x".repeat(100) });
  assert.equal((await signed(w.C, w.c, "design.submit", await submitBody(w, {}, { path: notPng, hash: NO.artworkHashOf(notPng) }))).code, "refused", "the content is not a PNG");
  const big = art();
  w.net.files.get("lune.example.test").set(big, { type: "image/png", text: PNG_TEXT + "x".repeat(NO.ARTWORK_MAX_BYTES) });
  assert.equal((await signed(w.C, w.c, "design.submit", await submitBody(w, {}, { path: big, hash: NO.artworkHashOf(big) }))).code, "refused", "too big");
  assert.equal((await signed(w.C, w.c, "design.submit", await submitBody(w, {}, { hash: NO.artworkHashOf(w.visual2) }))).code, "refused", "the hash of another visual");
  assert.ok(await abuseOf(w.S, w.s) > before, "a broken rule counts against the pairing");
  assert.equal((await ND.listDesigns(w.S.ctx)).length, 0, "none was kept");
  assert.equal((await signed(w.C, w.c, "design.submit", await submitBody(w))).ok, true, "the right one goes through");
});
test("schema-strict bodies: an unknown or a missing field in design.submit, design.answer or design.withdraw refuses the whole message and is counted against the pairing", async () => {
  const w = await world();
  const base = await submitBody(w);
  let count = await abuseOf(w.S, w.s);
  for (const body of [{ ...base, extra: 1 }, { ...base, artwork: { ...base.artwork, url: "https://autre.example.test/x.png" } }, { ...base, placement: { ...base.placement, z: 1 } }, (({ note, ...x }) => x)(base), { ...base, placement: { x: 0, y: 0, w: 10_001, h: 100 } }, { ...base, note: 5 }]) {
    assert.equal((await signed(w.C, w.c, "design.submit", body)).code, "refused", JSON.stringify(Object.keys(body)));
    const next = await abuseOf(w.S, w.s);
    assert.ok(next > count, "counted"); count = next;
  }
  assert.equal((await signed(w.C, w.c, "design.submit", base)).ok, true);
  const d = await shopDesign(w.C, w.cid);
  let cc = await abuseOf(w.C, w.c);
  for (const body of [{ ...answerBody(d), extra: true }, answerBody(d, { result: "refused" }), answerBody(d, { result: "change_requested", reason: "rights" }), answerBody(d, { reason: "rights" }), answerBody(d, { result: "maybe" })]) {
    assert.equal((await signed(w.S, w.s, "design.answer", body)).code, "refused", JSON.stringify(body));
    const next = await abuseOf(w.C, w.c);
    assert.ok(next > cc, "counted"); cc = next;
  }
  assert.equal((await signed(w.C, w.c, "design.withdraw", { designId: d.id, version: 1, seq: Date.now() + 5, why: "x" })).code, "refused");
});
test("limits per pairing: designs waiting for the workshop are bounded (T15) on both shops; submissions per hour too", async () => {
  const w = await world();
  // OPEN_MAX designs waiting: the next one is refused here, said in words
  const ids = [w.cid];
  for (let i = 1; i <= ND.OPEN_MAX; i++) ids.push(await make(w, w.visual));
  for (const id of ids.slice(0, ND.OPEN_MAX)) assert.ok((await run(w.C, "designSubmit", { id })).ok, id);
  assert.deepEqual(await run(w.C, "designSubmit", { id: ids[ND.OPEN_MAX] }), { error: EN.designErrTooManyOpen });
  await sync(w);
  assert.equal((await ND.toValidate(w.S.ctx)).length, ND.OPEN_MAX);
  // and on the workshop, whatever the other shop says: a signed submission above the bound answers « limit »
  const extra = await ND.ensureDesign(w.C.ctx, ids[ND.OPEN_MAX]);
  const look = ND.lookOf(await D.getProduct(w.C.ctx, ids[ND.OPEN_MAX]), extra.placement);
  const t = await NO.newArtToken(w.C.ctx, look.path, extra.id);
  const r = await signed(w.C, w.c, "design.submit", { designId: extra.id, workshopProductId: w.pid, optionId: look.optionId, zone: look.zone, placement: extra.placement, artwork: { path: look.path, token: t.token, hash: look.artworkHash, expiresAt: t.expiresAt, type: "png", dims: "" }, note: "", version: 1, seq: Date.now() + 1 });
  assert.equal(r.code, "limit");
  // the hourly limit on sending
  const w2 = await world();
  for (let i = 0; i < ND.SUBMITS_PER_HOUR; i++) { await run(w2.C, "designSubmit", { id: w2.cid }); await ND.withdraw(w2.C.ctx, w2.cid); }
  assert.deepEqual(await run(w2.C, "designSubmit", { id: w2.cid }), { error: EN.designErrLimit });
});
test("withdraw: a waiting design comes back to a draft here, the workshop stops reading it, the token is withdrawn", async () => {
  const w = await world();
  await submitted(w.S, w.C, w.cid);
  const token = lastToken(w);
  assert.deepEqual(await run(w.C, "designWithdraw", { id: w.cid }), { ok: EN.designWithdrawn });
  await sync(w);
  const d = await shopDesign(w.C, w.cid);
  assert.equal(d.state, "draft");
  assert.equal((await workshopDesign(w.S, d.id)).state, "withdrawn");
  assert.equal((await artworkRoute(w, token)).status, 404);
  assert.equal(await def.dashboard.tasks["net-designs"](w.S.ctx), 0);
  assert.deepEqual(await run(w.C, "designWithdraw", { id: w.cid }), { error: EN.designErrState }, "nothing to take back");
});

// ── 6. No customer data, rights, texts ────────────────────────────────────────────────────────────────────────
test("no customer data: the note, the size text and the ideas refuse an e-mail, a phone or a bank account (a heuristic on the text), said under the field", async () => {
  const w = await world();
  for (const note of ["Write to camille.sentinelle@example.org", "Call +32 470 99 88 77", "Pay BE71 0961 2345 6769"]) assert.deepEqual(await run(w.C, "designSubmit", { id: w.cid, note }), { errors: { note: EN.designErrPersonal } }, note);
  assert.deepEqual(await run(w.C, "designSubmit", { id: w.cid, note: "x".repeat(ND.NOTE_MAX + 1) }), { errors: { note: EN.designErrLong.replace("{max}", String(ND.NOTE_MAX)) } });
  const sd = await submitted(w.S, w.C, w.cid);
  assert.deepEqual(await run(w.S, "designAnswer", { id: sd._row, result: "refused", reason: "other", ideas: "Mail camille.sentinelle@example.org" }), { errors: { ideas: EN.designErrPersonal } });
  for (const k of ["designErrPersonal", "designErrLong", "designErrResult", "netErrIdeas", "netErrReason"]) for (const l of [EN, FR]) assert.deepEqual(errorMessageProblems(l[k].replace("{max}", "300")), [], k);
});
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "lune_douce@example.org", name: "lune_douce", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (u, a) => { const d = decideAdminAction(u, "shop", def.adminActions, a); return Boolean(d && "handler" in d); };
test("rights: the shop that sells prepares and sends with « manage the shop »; the workshop answers with « handle orders between shops »; the lines show only to who can act", async () => {
  for (const [a, right] of [["designSubmit", "manage"], ["designWithdraw", "manage"], ["designAnswer", "network.orders"]]) {
    assert.equal(def.adminActions[a].right, right, a);
    assert.equal(may(person("owner"), a), true); assert.equal(may(person("admin"), a), true);
    assert.equal(may(person("editor", ["shop:open"]), a), false, `Editorial ${a}`);
    assert.equal(may(person("none", ["shop:open", `shop:${right}`]), a), true, `a custom role with ${right}: ${a}`);
    const other = right === "manage" ? "network.orders" : "manage";
    assert.equal(may(person("none", ["shop:open", `shop:${other}`, "shop:setup"]), a), false, `${other} is not enough for ${a}`);
  }
  assert.ok(manifest.dashboard.tasks.length <= 6, "the core's cap of six tasks");
  assert.deepEqual(manifest.dashboard.tasks.map((t) => [t.id, t.right]).filter(([id]) => ["net-designs", "workshop-price"].includes(id)), [["workshop-price", "manage"], ["net-designs", "network.orders"]]);
  const w = await world();
  const sd = await submitted(w.S, w.C, w.cid);
  w.S.ctx.can = (x) => x === "manage";
  assert.ok(!(await panel(w.S)).some((b) => b.type === "links" && b.items[0].href?.startsWith("?design=")), "no line without the right (R35)");
  assert.deepEqual(await run(w.S, "designAnswer", { id: sd._row, result: "validated" }), { error: EN.noRightOrders }, "each action checks again");
  w.S.ctx.can = () => true;
  await answered(w.S, w.C, w.cid, { result: "change_requested", reason: "other", ideas: "Darker ink" });
  w.C.ctx.can = (x) => x === "network.orders";
  assert.ok(!(await panel(w.C)).some((b) => b.type === "links" && b.items[0].href === `?preview=${w.cid}`), "the change asked shows to who manages the shop");
  assert.deepEqual(await run(w.C, "designSubmit", { id: w.cid }), { error: EN.noRight });
});
const NEW_KEYS = Object.keys(EN).filter((k) => /^design|^netErrDesignChanged$/.test(k));
test("texts: both languages with the same keys and {variables}; short, polite, no code, business or legal word; never « proof » or « épreuve » on a screen", () => {
  assert.ok(NEW_KEYS.length >= 25, String(NEW_KEYS.length));
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of Object.keys(EN)) assert.equal(vars(FR[k]), vars(EN[k]), k);
  for (const [lang, l] of [["en", EN], ["fr", FR]]) {
    for (const k of NEW_KEYS) {
      if (/^designTodo/.test(k)) { assert.ok(l[k].replace("{what}", "Tote").length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); }
      else assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
      assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`);
      assert.ok(!/!(?!\w)/.test(l[k]), `${lang} ${k}`);
      assert.ok(!/[€$£]|commission|profit|bénéfice|marge|margin|legal|juridique|\bloi\b|\blaw\b|contract|contrat|liabilit|responsabilit|quote|devis|signature|token|jeton|invoice|facture/i.test(l[k]), `${lang} ${k}: no business, legal or technical word`);
      assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
      for (const sentence of l[k].split(/(?<=\.)\s+/)) assert.ok(sentence.split(/\s+/).length <= 20, `${lang} ${k}: ${sentence}`);
    }
    for (const k of NEW_KEYS) assert.ok(!/\bveuillez\b|\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b/i.test(FR[k]), k);
  }
  // the words: « design » and « aperçu » / « preview », never « proof » or « épreuve », in the texts, the manifest and the journal labels
  for (const [where, text] of [["en", JSON.stringify(EN)], ["fr", JSON.stringify(FR)], ["manifest", JSON.stringify({ d: manifest.dashboard, l: manifest.logEvents, r: manifest.rights, t: manifest.tabs, p: manifest.privacy })]]) assert.ok(!/proof|épreuve|epreuve/i.test(text), where);
  for (const f of withCompanions(SHOP_DIR, ["netdesign.mjs", "netorder.mjs", "netorderadmin.mjs", "netproduct.mjs", "netfrieze.mjs", "desknet.mjs", "admin.mjs"])) {
    const src = fs.readFileSync(new URL(f, SHOP_DIR), "utf8");
    for (const m of src.matchAll(/ctx\.t\(\s*"([A-Za-z_]+)"/g)) assert.ok(EN[m[1]] && FR[m[1]], `${f}: ${m[1]}`);
    for (const m of src.matchAll(/"(design(?:Gate_|Err|Todo|Answered_|Idea|Mail|Sent|Withdrawn|RefusedFixed)[A-Za-z_]*)"/g)) assert.ok(EN[m[1]] && FR[m[1]], `${f}: ${m[1]}`);
  }
  for (const r of ["send", "waiting", "change", "refused", "pairing"]) assert.ok(EN[`designGate_${r}`] && FR[`designGate_${r}`], r);
  for (const r of ND.RESULTS) assert.ok(EN[`designAnswered_${r}`] && FR[`designAnswered_${r}`], r);
  for (const r of ND.REASONS) assert.ok(EN[`netReason_${r}`] && FR[`netReason_${r}`], r);
  assert.ok(manifest.logEvents.length <= 30, "the core's cap of journal events");
  assert.deepEqual(manifest.logEvents.find((e) => e.key === "shop.desk.state").fields.map((f) => f.key), ["ticket", "state", "type"], "a design's state is written on its ticket's line");
});

// ── 7. The frieze and the pages ───────────────────────────────────────────────────────────────────────────────
const stepsIn = (html) => [...html.matchAll(/<li data-step="(\w+)" data-mark="(\w+)"/g)].map((m) => `${m[1]}:${m[2]}`);
test("frieze: four points in order (« Payment » too with a payment link), a shape AND a word each, the current one marked for screen readers, nothing unescaped", () => {
  const ctx = { locale: "en", t: (k) => EN[k] ?? k };
  const base = { role: "client", createdAt: Date.UTC(2026, 11, 12), stamps: {} };
  const cases = [
    [{ ...base, state: "requested" }, ["requested:current", "production:next", "shipped:next", "delivered:next"]],
    [{ ...base, state: "accepted" }, ["requested:done", "production:current", "shipped:next", "delivered:next"]],
    [{ ...base, state: "shipped" }, ["requested:done", "production:done", "shipped:current", "delivered:next"]],
    [{ ...base, state: "delivered" }, ["requested:done", "production:done", "shipped:done", "delivered:done"]],
    [{ ...base, state: "accepted", settlement: { mode: "paylink", state: "pending" } }, ["requested:done", "payment:current", "production:next", "shipped:next", "delivered:next"]],
  ];
  for (const [x, want] of cases) assert.deepEqual(stepsIn(Fz.friezeBlock(ctx, Fz.stepsOf(x)).html), want, JSON.stringify(x));
  for (const s of ["refused", "cancelled", "failed", "proof"]) assert.equal(Fz.stepsOf({ ...base, state: s }), null, s);
  const html = Fz.friezeBlock(ctx, Fz.stepsOf({ ...base, state: "accepted", stamps: { accepted: Date.UTC(2026, 11, 13) } })).html;
  assert.match(html, /^<ol [^>]*aria-label="Where the order is">/);
  assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
  assert.match(html, /<li data-step="production" data-mark="current" aria-current="step"><span aria-hidden="true">●<\/span> <span class="sr-only">Now <\/span><strong>In production<\/strong> <time datetime="2026-12-13">/);
  assert.ok(!/<script|style=|on\w+=/i.test(html));
  assert.ok(/flex-col/.test(html) && /sm:flex-row/.test(html), "vertical on a phone, a row from the sm width");
  const evil = Fz.friezeBlock({ locale: "en", t: () => "<b>x</b>" }, Fz.stepsOf({ ...base, state: "requested" })).html;
  assert.ok(!evil.includes("<b>") && evil.includes("&lt;b&gt;"));
  assert.deepEqual(Fz.STEPS, ["requested", "payment", "production", "shipped", "delivered"]);
});
test("pages in both languages: the kit's checks on the product's page at each state of its design, « To do by you » on both shops, the order window", async () => {
  for (const locale of ["en", "fr"]) {
    const w = await world({ locale });
    const pages = async () => { for (const [s, q] of [[w.C, { preview: w.cid }], [w.C, {}], [w.S, {}]]) assert.deepEqual(problems(await panel(s, q)), [], `${locale} ${JSON.stringify(q)}`); };
    await pages();
    await submitted(w.S, w.C, w.cid); await pages();
    await answered(w.S, w.C, w.cid, { result: "change_requested", reason: "other", ideas: "Darker ink" }); await pages();
    await designValidated(w.S, w.C, w.cid); await pages();
    await putOnSale(w);
    await buy(w); await sync(w);
    assert.deepEqual(problems(await panel(w.S, { no: (await latest(w.S, "workshop"))._row })), [], `${locale}: the order window`);
  }
});

// ── 8. Mutations ──────────────────────────────────────────────────────────────────────────────────────────────
async function mutant(file, from, to) {
  const here = new URL(SHOP_DIR).pathname;
  const sources = moduleSources(here, file);
  const at = holderOf(sources, file, from);
  let src = sources[at];
  assert.ok(src.includes(from), "the mutation applies");
  sources[at] = src.replace(from, to);
  const dir = makeTempDir("dg-mutant-");
  try {
    const f = writeCopies(sources, file, here, dir);
    return await import(pathToFileURL(f).href);
  } finally { removeTempDir(dir); }
}
test("mutation: the gate without its key comparison puts on sale a product whose visual changed after the validation", async () => {
  const w = await world();
  await designValidated(w.S, w.C, w.cid);
  const row = await w.C.ctx.api.store.get(w.cid);
  await w.C.ctx.api.store.update(w.cid, { ...row.data, net: { ...row.data.net, visual: w.visual2 } });
  assert.deepEqual(await gate(w), { ok: false, reason: "send" }, "the real file: a stale key is refused");
  const Mut = await mutant("netdesign.mjs", "if (d.state !== \"validated\" || !look || !L.sameHash(d.validatedKey, look.key) || !L.sameHash(d.key, look.key)) return { ok: false, reason: \"send\" };", "if (d.state !== \"validated\") return { ok: false, reason: \"send\" };");
  assert.equal((await Mut.saleGate(w.C.ctx, await product(w))).ok, true, "the mutant lets it go on sale");
});
test("mutation: the workshop that takes an order without checking its design is validated accepts an order for a design still waiting", async () => {
  const w = await world();
  await designValidated(w.S, w.C, w.cid);
  await putOnSale(w);
  await ND.changeLook(w.C.ctx, w.cid, { placement: { x: 0, y: 0, w: 5000, h: 5000 } });
  await submitted(w.S, w.C, w.cid);   // version 2 waits: the workshop's design is pending
  const d = await workshopDesign(w.S, (await shopDesign(w.C, w.cid)).id);
  const q = D.netOf(await product(w)).quote;
  const ref = { id: d.id, key: d.key };
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  assert.equal(await ND.designForOrder(w.S.ctx, sp, ref, { productId: q.productId, variantId: q.variantId }), null, "the real file: not validated, no order");
  const Mut = await mutant("netdesign.mjs", "if (!d || d.state !== \"validated\" || !L.sameHash(d.validatedKey, ref.key) || !L.sameHash(d.key, ref.key)) return null;", "if (!d || !L.sameHash(d.key, ref.key)) return null;");
  assert.notEqual(await Mut.designForOrder(w.S.ctx, sp, ref, { productId: q.productId, variantId: q.variantId }), null, "the mutant takes it");
});
