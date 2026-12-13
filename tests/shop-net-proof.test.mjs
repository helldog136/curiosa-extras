// Shop (beta): the PROOF, the FRIEZE and « To do by you » of the network orders (modules/shop/netorder.mjs, netorderadmin.mjs, netfrieze.mjs, N8). Two simulated
// shops (a workshop and a shop that sells), each a fake context with its own store, linked by a fake `ctx.api.net` that calls the other shop's real routes and serves
// the files sent to each site (as tests/shop-net-orders.test.mjs). Every name, address and amount is invented. Mutation checks at the end: the proof's token not
// withdrawn on the answer, and an approved visual matched without its hash.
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

const L = await import("../modules/shop/lib.mjs");
const Pair = await import("../modules/shop/pairing.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const D = await import("../modules/shop/data.mjs");
const C_ = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const NO = await import("../modules/shop/netorder.mjs");
const Fz = await import("../modules/shop/netfrieze.mjs");
const Desk = await import("../modules/shop/desk.mjs");
const M = await import("../modules/shop/mail.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const def = (await import("../modules/shop/index.mjs")).default;
const SHOP_DIR = new URL("../modules/shop/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, SHOP_DIR), "utf8"));
const manifest = read("module.json"), EN = read("locales/en.json"), FR = read("locales/fr.json");

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6, "autre.example.test": PUBLIC_V4 };
Addr.hooks.resolve = fakeResolver(HOSTS);
const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";
/** The workshop's own previews: images sent to the workshop's site by a person of the workshop. */
const PREVIEW = "/uploads/00000000-0000-4000-8000-0000000000a1.png", PREVIEW2 = "/uploads/00000000-0000-4000-8000-0000000000a2.png";
const SHIPPING = { mode: "zones", homeCountry: "BE", prices: { home: 500, europe: 1000, world: null }, taxRate: 0, flat: 0, pickupInfo: "" };
/** The customer: invented, and looked for everywhere it must not be. */
const CUSTOMER = { firstName: "Camille", lastName: "Sentinelle", email: "camille.sentinelle@example.org", address: "7 Rue Imaginaire, 1000 Bruxelles", country: "BE" };
const SENTINELS = ["Sentinelle", "Rue Imaginaire", "camille.sentinelle"];
const art = (ext = "png") => `/uploads/${crypto.randomUUID()}.${ext}`;
const PNG_TEXT = `�PNG\r\n\u001a\n${"x".repeat(200)}`;

let n = 0;
function shop(name, host, { supplier = false, settings = {}, uploads = [], locale = "en" } = {}) {
  const key = `pf${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", basePath: "shop", settings: { singleServer: true, ...settings }, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, messages: locale === "fr" ? FR : EN, locale, defaultLocale: "en", locales: ["en", "fr"], mailConfigured: true, uploads });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }, { collection: "config", key: "shipping", data: SHIPPING }]);
  if (supplier) ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS }]);
  if (supplier) plugInvoice(ctx);   // the way of settling the shops choose (shop.settlement): the real invoice module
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
        if (net.down.has(u.host)) return { ok: false, error: "network" };
        if (u.pathname.startsWith("/uploads/")) {
          const f = net.files.get(u.host)?.get(u.pathname);
          if (!f) return { ok: true, status: 404, headers: {}, text: "" };
          return f.text.length > maxBytes ? { ok: false, error: "too_large" } : { ok: true, status: 200, headers: { "content-type": f.type }, text: f.text };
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

/** Two shops paired, a workshop product, a product of the shop that sells made with it (on sale), its visual served by the shop that sells. */
async function world({ locale = "en" } = {}) {
  const visual = art(), visual2 = art();
  const net = { sent: [], down: new Set(), files: new Map([["lune.example.test", new Map([[visual, { type: "image/png", text: PNG_TEXT }], [visual2, { type: "image/png", text: `${PNG_TEXT}y` }]])], ["autre.example.test", new Map()]]) };
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true, uploads: [PREVIEW, PREVIEW2], locale }), C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: "1.00 + 10 %" }, uploads: [visual, visual2], locale });
  link([S, C], net);
  const ids = await pairUp(S, C);
  const r = D.normaliseProduct({ title: "Tote", price: "40.00", stockMode: "unlimited", published: "on" });
  await S.ctx.api.store.add("products", { ...r.value, supplier: { offered: true, templateUrl: TPL, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } } });
  openShop(C.ctx, { seller: false });
  const w = { S, C, ...ids, visual, visual2, net };
  w.cid = await make(w, visual);
  return w;
}
/** The shop that sells makes a product with the workshop, with this visual, and puts it on sale. */
async function make(w, visual) {
  const list = await panel(w.C, { make: "1" });
  const form = (await panel(w.C, qs(list.find((b) => b.type === "table").rowActions[0].href.replace("{id}", "0")))).find((b) => b.action === "makeProduct");
  const values = Object.fromEntries(form.fields.map((f) => [f.name, f.value]));
  const made = await run(w.C, "makeProduct", { ...values, visual: JSON.stringify([{ src: visual }]), rights: "on", price: "80.00" });
  assert.equal(made.ok, (w.C.ctx.locale === "fr" ? FR : EN).makeCreated, JSON.stringify(made));
  const id = qs(made.redirect).preview;
  assert.ok((await run(w.C, "setPublished", { id, enabled: "1" })).ok);
  return id;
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
const orders = async (s, role) => (await NO.listNetOrders(s.ctx)).filter((x) => !role || x.role === role);
const latest = async (s, role) => (await orders(s, role)).sort((a, b) => b.createdAt - a.createdAt || (b._row > a._row ? 1 : -1))[0];
async function sync(w) { for (let i = 0; i < 2; i++) { await NO.settle(); await NO.flush(w.C.ctx); await NO.flush(w.S.ctx); await NO.settle(); } }
/** Buy, send it to the workshop, and the workshop sends a proof (through the screen's action). → { sx, cx } as they are then */
async function proofSent(w, { preview = PREVIEW, note = "4 thread colours on ecru fabric", dimensions = "8 cm wide" } = {}) {
  await buy(w); await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.deepEqual(await run(w.S, "netProofSend", { id: sx._row, preview: JSON.stringify([{ src: preview }]), note, dimensions }), { ok: EN.netProofSent });
  await sync(w);
  return { sx: await latest(w.S, "workshop"), cx: await latest(w.C, "client") };
}
const surfacesMail = (w) => w.C.ctx.calls.mail.filter((m) => m.subject === EN.netProofMailSubject).length;
const proofRoute = (w, href) => ROUTES["net/proof"](new Request(href), w.S.ctx);
const htmlOf = (blocks) => blocks.filter((b) => b.type === "html").map((b) => b.html).join("");
const stepsIn = (html) => [...html.matchAll(/<li data-step="(\w+)" data-mark="(\w+)"/g)].map((m) => `${m[1]}:${m[2]}`);

// ── 1. Approve ────────────────────────────────────────────────────────────────────────────────────────────────
test("approve: the workshop sends a proof (preview + note, size folded); the shop that sells opens it in a new tab and approves in one click; both are « In production »", async () => {
  const w = await world();
  await buy(w); await sync(w);
  const sx0 = await latest(w.S, "workshop");
  assert.equal(sx0.proofSkip, false, "a visual never approved: a proof is needed");
  // the workshop: « To do by you » says « Send a proof », the dashboard counts it once
  const sp = await panel(w.S);
  assert.equal(sp.findIndex((b) => b.type === "heading" && b.text === EN.netTodoTitle), 2, "first on the page, after the intro and the state of the shop");
  assert.ok(sp.some((b) => b.type === "links" && b.items[0].label.startsWith(EN.netTodoProof.split(" ·")[0]) && b.items[0].href === `?no=${sx0._row}`));
  assert.deepEqual([await NO.toProofCount(w.S.ctx), await NO.toAcceptCount(w.S.ctx), await def.dashboard.tasks["net-accept"](w.S.ctx)], [1, 0, 1], "« Orders to make » counts it once");
  assert.deepEqual(problems(sp), []);
  // the window: the preview and a note visible, the size folded; one button with a precise verb
  const form = (await panel(w.S, { no: sx0._row })).find((b) => b.action === "netProofSend");
  assert.deepEqual(form.fields.filter((f) => f.kind !== "hidden" && !f.folded).map((f) => f.name), ["preview", "note"]);
  assert.deepEqual(form.fields.filter((f) => f.folded).map((f) => f.name), ["dimensions"]);
  assert.equal(form.submitLabel, EN.netProofSend); assert.equal(form.presentation, "dialog");
  assert.deepEqual(problems(await panel(w.S, { no: sx0._row })), []);
  assert.deepEqual(await run(w.S, "netProofSend", { id: sx0._row, preview: JSON.stringify([{ src: PREVIEW }]), note: "4 thread colours on ecru fabric", dimensions: "8 cm wide" }), { ok: EN.netProofSent });
  await sync(w);
  const sx = await latest(w.S, "workshop"), cx = await latest(w.C, "client");
  assert.deepEqual([sx.state, cx.state, cx.proofSeq], ["proof", "proof", sx.proofSeq]);
  // the workshop's row says « Proof sent »: waiting is not a task
  assert.ok(!(await panel(w.S)).some((b) => b.type === "heading" && b.text === EN.netTodoTitle), "nothing to do on the workshop while it waits");
  // the shop that sells: one line, one button; an e-mail with no customer detail
  const cp = await panel(w.C);
  const line = cp.find((b) => b.type === "links" && b.items[0].href === `?no=${cx._row}`);
  assert.ok(line.items[0].label.startsWith(EN.netTodoApprove.split(" ·")[0]));
  assert.equal(await def.dashboard.tasks["net-proof-approve"](w.C.ctx), 1);
  await M.flush(w.C.ctx); await M.settle();
  assert.ok(w.C.ctx.calls.mail.some((m) => m.subject === EN.netProofMailSubject));
  // the proof page: the frieze (5 points, « Proof to approve » now), the LINK in a new tab under the workshop's pinned address, the note, two forms
  const page = await panel(w.C, { no: cx._row });
  const html = htmlOf(page);
  assert.deepEqual(stepsIn(html), ["requested:done", "proof:current", "production:next", "shipped:next", "delivered:next"]);
  const href = /<a href="([^"]+)" target="_blank" rel="noopener noreferrer"[^>]*>/.exec(html)?.[1].replace(/&amp;/g, "&");
  assert.match(html, /rel="noopener noreferrer" class="[^"]*min-h-\[44px\]/, "a 44 px tall target (R27, N10 visuals)");
  assert.ok(href?.startsWith(`https://etoile.example.test/m/${w.S.key}/net/proof?t=`), href);
  assert.ok(!/<img\b/i.test(html), "never an image of another site inside the page");
  assert.ok(html.includes("4 thread colours on ecru fabric") && html.includes("8 cm wide"));
  // ONE card (N8b, R32): « Approve the proof » the main button, « Ask for a change » an extra button of the same form, its message folded
  assert.deepEqual(page.filter((b) => b.type === "adminForm").map((b) => [b.action, b.submitLabel, b.submitStyle ?? "primary", JSON.stringify(b.extraActions)]), [["netProofApprove", EN.netApproveProof, "primary", JSON.stringify([{ label: EN.netAskChange, action: "netProofChange" }])]]);
  assert.ok(page.every((b) => b.type !== "adminForm" || b.fields.some((f) => f.kind !== "hidden")), "no form that is only a button in an empty card");
  assert.deepEqual(problems(page), []);
  // the link opens the preview on the workshop's site while its token holds
  const open = await proofRoute(w, href);
  assert.deepEqual([open.status, open.headers.get("location")], [302, PREVIEW]);
  // approve in one click
  assert.deepEqual(await run(w.C, "netProofApprove", { id: cx._row }), { ok: EN.netProofApproved, redirect: "?" });
  assert.equal((await latest(w.C, "client")).state, "accepted", "at once on this side");
  await sync(w);
  assert.equal((await latest(w.S, "workshop")).state, "accepted");
  assert.equal((await proofRoute(w, href)).status, 404, "the token is withdrawn on the answer");
  assert.equal((await latest(w.C, "client")).proof.token, "", "the shop that sells forgets the token once the workshop has the answer");
  // the frieze of the order ticket, both sides: « In production » now; the workshop's next step is « Mark as shipped »
  for (const [s, role] of [[w.S, "workshop"], [w.C, "client"]]) {
    const t = (await Desk.listTickets(s.ctx)).find((x) => x.type === "order");
    const tp = await panel(s, { ticket: t._row });
    assert.deepEqual(stepsIn(htmlOf(tp)), ["requested:done", "proof:done", "production:current", "shipped:next", "delivered:next"], role);
    assert.deepEqual(problems(tp), [], role);
  }
  assert.ok((await panel(w.S)).some((b) => b.type === "links" && b.items[0].label.startsWith(EN.netTodoShip.split(" ·")[0])));
  assert.deepEqual([await NO.toShipCount(w.S.ctx), await def.dashboard.tasks["net-accept"](w.S.ctx), await def.dashboard.tasks["net-proof-approve"](w.C.ctx)], [1, 1, 0]);
});

// ── 2. Change ─────────────────────────────────────────────────────────────────────────────────────────────────
test("change: one message (required, with an example) goes back to the workshop; its window shows it; a new proof follows; an answer to the OLD proof is refused", async () => {
  const w = await world();
  const { cx } = await proofSent(w);
  const first = (await latest(w.S, "workshop")).proofTokenHash;
  const form = (await panel(w.C, { no: cx._row })).find((b) => b.extraActions?.some((x) => x.action === "netProofChange"));
  assert.deepEqual(form.fields.filter((f) => f.kind !== "hidden").map((f) => [f.name, f.folded, Boolean(f.example)]), [["message", true, true]], "folded: the core opens it when the message is missing");
  assert.deepEqual(await run(w.C, "netProofChange", { id: cx._row, message: " " }), { errors: { message: EN.netErrChange } });
  assert.deepEqual(errorMessageProblems(EN.netErrChange), []); assert.deepEqual(errorMessageProblems(FR.netErrChange), []);
  assert.deepEqual(await run(w.C, "netProofChange", { id: cx._row, message: "Make the star 1 cm bigger" }), { ok: EN.netChangeSent, redirect: "?" });
  await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.deepEqual([sx.state, sx.change.message], ["requested", "Make the star 1 cm bigger"]);
  assert.equal(w.S.ctx.api.store.dump("netProofTokens").find((r) => r.key === first).data.revoked, true, "the first proof's token is withdrawn");
  // the frieze stays at « Proof to approve » (a new proof is awaited), on both sides
  assert.equal(Fz.stepsOf(sx).find((s) => s.mark === "current").key, "proof");
  assert.equal(Fz.stepsOf(await latest(w.C, "client")).find((s) => s.mark === "current").key, "proof");
  const dlg = (await panel(w.S, { no: sx._row })).find((b) => b.action === "netProofSend");
  assert.ok(dlg.title.includes("Make the star 1 cm bigger"), "the workshop reads the change in its window");
  // a second proof, then the answer to the first one (its proofSeq) is refused, the second is approved
  assert.deepEqual(await run(w.S, "netProofSend", { id: sx._row, preview: JSON.stringify([{ src: PREVIEW2 }]), note: "Star 1 cm bigger" }), { ok: EN.netProofSent });
  await sync(w);
  const sx2 = await latest(w.S, "workshop"), cx2 = await latest(w.C, "client");
  assert.deepEqual([cx2.state, cx2.proof.path, cx2.proofSeq], ["proof", PREVIEW2, sx2.proofSeq]);
  const cp = await Pair.getPairing(w.C.ctx, w.c);
  const old = await Pair.sendSigned(w.C.ctx, cp, "order", "order.approve", { netOrderId: cx.id, seq: Date.now() + 5, proofSeq: cx.proofSeq, artworkHash: NO.artworkHashOf(w.visual) });
  assert.deepEqual([old.ok, old.code], [false, "refused"], "an answer to an older proof");
  assert.equal((await latest(w.S, "workshop")).state, "proof");
  assert.ok((await run(w.C, "netProofApprove", { id: cx2._row })).ok);
  await sync(w);
  assert.equal((await latest(w.S, "workshop")).state, "accepted");
});

// ── 3. Reuse ──────────────────────────────────────────────────────────────────────────────────────────────────
test("reuse: an approved visual skips the proof on the next order of the same product (4-point frieze, accept in one click); another visual or changed content does not", async () => {
  const w = await world();
  const { cx } = await proofSent(w);
  await run(w.C, "netProofApprove", { id: cx._row }); await sync(w);
  const recC = w.C.ctx.api.store.dump("approvedArtworks"), recS = w.S.ctx.api.store.dump("approvedArtworks");
  assert.deepEqual(Object.keys(recC[0].data).sort(), ["approvedAt", "artworkHash", "optionId", "pairingId", "workshopProductId", "zone"], "the option and the print zone are part of what was approved (N8-1)");
  assert.deepEqual([recC[0].data.optionId, recC[0].data.zone, recS[0].data.zone], ["v1", "1000,1000,8000,8000", "1000,1000,8000,8000"]);
  assert.deepEqual([recC[0].data.pairingId, recS[0].data.pairingId, recC[0].data.artworkHash], [w.c, w.s, recS[0].data.artworkHash]);
  // the same product, the same visual
  await buy(w); await sync(w);
  const c2 = await latest(w.C, "client"), s2 = await latest(w.S, "workshop");
  assert.deepEqual([c2.proofSkip, s2.proofSkip], [true, true]);
  assert.deepEqual(Fz.stepsOf(c2).map((s) => s.key), ["requested", "production", "shipped", "delivered"], "four points");
  assert.deepEqual(stepsIn(Fz.friezeBlock(w.S.ctx, Fz.stepsOf(s2)).html), ["requested:current", "production:next", "shipped:next", "delivered:next"]);
  const table = (await panel(w.S)).find((b) => b.type === "table" && b.columns?.includes(EN.netColShop));
  assert.ok(table.rows.some((r) => r[2].text === EN.netState_toAccept));
  assert.deepEqual([await NO.toAcceptCount(w.S.ctx), await NO.toProofCount(w.S.ctx)], [1, 0]);
  assert.ok((await panel(w.S, { no: s2._row })).some((b) => b.action === "netOrderAccept"), "one click");
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: s2._row }), { ok: EN.netOrderAccepted });
  await sync(w);
  assert.equal((await latest(w.C, "client")).state, "accepted");
  // another visual of the same workshop product: a proof again
  const other = await make(w, w.visual2);
  await buy(w, other); await sync(w);
  assert.deepEqual([(await latest(w.C, "client")).proofSkip, (await latest(w.S, "workshop")).proofSkip], [false, false]);
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: (await latest(w.S, "workshop"))._row }), { error: EN.netNotWaiting });
  // the same path with another content at the workshop's reading: a proof again there
  w.net.files.get("lune.example.test").set(w.visual, { type: "image/png", text: `${PNG_TEXT}changed` });
  await buy(w); await sync(w);
  assert.equal((await latest(w.S, "workshop")).proofSkip, false, "the workshop compares the content it read too");
});

test("reuse needs the same option AND the same print zone (N8-1): a changed zone at the workshop, or a changed zone or option at the shop that sells, asks a proof again; an old record without them is never reused", async () => {
  const w = await world();
  const { cx } = await proofSent(w);
  await run(w.C, "netProofApprove", { id: cx._row }); await sync(w);
  // same everything: reused on both sides
  await buy(w); await sync(w);
  assert.deepEqual([(await latest(w.C, "client")).proofSkip, (await latest(w.S, "workshop")).proofSkip], [true, true], "same visual, option and zone: reused");
  // the workshop moves its print zone: the same visual needs a proof again there
  const prow = w.S.ctx.api.store.dump("products")[0];
  await w.S.ctx.api.store.update(prow.id, { ...prow.data, supplier: { ...prow.data.supplier, zone: { x: 20, y: 10, w: 70, h: 80 } } });
  await buy(w); await sync(w);
  const s3 = await latest(w.S, "workshop");
  assert.equal(s3.proofSkip, false, "a changed zone is not the approved look");
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: s3._row }), { error: EN.netNotWaiting }, "no one-click accept: a proof first");
  // at the shop that sells: another zone or another option of the record is not the approved look
  const look = { optionId: s3.variantId, zone: "1000,1000,8000,8000" };
  const hash = NO.artworkHashOf(w.visual);
  assert.equal(await NO.approvedFor(w.C.ctx, "client", w.c, s3.productId, hash, look), true);
  assert.equal(await NO.approvedFor(w.C.ctx, "client", w.c, s3.productId, hash, { ...look, zone: "2000,1000,7000,8000" }), false, "changed zone");
  assert.equal(await NO.approvedFor(w.C.ctx, "client", w.c, s3.productId, hash, { ...look, optionId: "v2" }), false, "changed option (its colour or size)");
  // a record written before N8-1 (no option, no zone): never reused
  for (const r of w.C.ctx.api.store.dump("approvedArtworks")) { const { optionId, zone, ...old } = r.data; await w.C.ctx.api.store.update(r.id, old); }
  assert.equal(await NO.approvedFor(w.C.ctx, "client", w.c, s3.productId, hash, look), false, "unknown option and zone: a proof");
});

// ── 4. The token ──────────────────────────────────────────────────────────────────────────────────────────────
test("the proof's token: 7 days at most, hashed on the workshop, withdrawn on the answer, a refusal or the delivery; the page then says the link has ended", async () => {
  assert.equal(NO.TOKEN_TTL_MS, 7 * L.DAY);
  const w = await world();
  const { cx } = await proofSent(w);
  const href = NO.proofLink(await Pair.getPairing(w.C.ctx, w.c), cx);
  const token = new URL(href).searchParams.get("t");
  const rows = w.S.ctx.api.store.dump("netProofTokens");
  assert.equal(rows.length, 1); assert.ok(!JSON.stringify(rows).includes(token), "the workshop keeps its hash only");
  assert.ok(rows[0].data.expiresAt <= Date.now() + 7 * L.DAY);
  assert.equal((await at(Date.now() + 7 * L.DAY + 1000, () => proofRoute(w, href))).status, 404, "expired");
  assert.equal((await proofRoute(w, href.replace(/t=.*/, `t=${"a".repeat(43)}`))).status, 404, "unknown");
  assert.equal((await proofRoute(w, href)).status, 302);
  // past its time, the page says so and offers the change (never a dead link)
  const late = await at(Date.now() + 8 * L.DAY, () => panel(w.C, { no: cx._row }));
  assert.ok(htmlOf(late).includes(L.esc(EN.netProofGone)) && !htmlOf(late).includes("net/proof"));
  // refused after a change: no proof token stays open
  await run(w.C, "netProofChange", { id: cx._row, message: "Another colour" }); await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.ok((await run(w.S, "netOrderRefuse", { id: sx._row, reason: "feasibility", ideas: "A plain bag" })).ok);
  assert.ok(w.S.ctx.api.store.dump("netProofTokens").every((r) => r.data.revoked));
  // delivered: no token of a proof stays open
  const w2 = await world();
  const p2 = await proofSent(w2);
  await run(w2.C, "netProofApprove", { id: p2.cx._row }); await sync(w2);
  assert.ok((await run(w2.S, "netOrderDeliver", { id: (await latest(w2.S, "workshop"))._row })).ok);
  assert.ok(w2.S.ctx.api.store.dump("netProofTokens").every((r) => r.data.revoked));
  await sync(w2);
  assert.equal((await latest(w2.C, "client")).proof, null, "the shop that sells drops the proof when the order ends");
});

// ── 5. The proof body ─────────────────────────────────────────────────────────────────────────────────────────
test("the proof body accepts ONLY a relative preview path, a token, a short note and a size text: any other field, an address of a site or a picture refuses the message", async () => {
  const good = { netOrderId: "a".repeat(20), seq: 5, proof: { path: PREVIEW, token: "b".repeat(43), note: "4 colours", dimensions: "8 cm" } };
  assert.ok(NO.proofBody(good));
  assert.ok(NO.proofBody({ ...good, proof: { path: PREVIEW, token: "b".repeat(43) } }), "note and size are optional");
  const bad = [
    { ...good, image: "data:image/png;base64,AAAA" }, { ...good, customer: { name: "Camille Sentinelle" } }, { ...good, delivery: {} },
    { ...good, proof: { ...good.proof, url: "https://autre.example.test/x.png" } }, { ...good, proof: { ...good.proof, image: "data:image/png;base64,AAAA" } },
    { ...good, proof: { ...good.proof, name: "Camille" } }, { ...good, proof: { ...good.proof, address: "7 Rue Imaginaire" } },
    { ...good, proof: { ...good.proof, path: `https://autre.example.test${PREVIEW}` } }, { ...good, proof: { ...good.proof, path: `//autre.example.test${PREVIEW}` } },
    { ...good, proof: { ...good.proof, path: "/uploads/../secret.png" } }, { ...good, proof: { ...good.proof, path: `${PREVIEW}?x=1` } }, { ...good, proof: { ...good.proof, path: art("gif") } },
    { ...good, proof: { ...good.proof, path: art("svg") } }, { ...good, proof: { ...good.proof, token: "short" } },
    { ...good, proof: { ...good.proof, note: "x".repeat(NO.PROOF_NOTE_MAX + 1) } }, { ...good, proof: { ...good.proof, dimensions: { cm: 8 } } }, { ...good, proof: "x" }, null,
  ];
  for (const b of bad) assert.equal(NO.proofBody(b), null, JSON.stringify(b)?.slice(0, 120));
  // signed by the paired workshop with one more field: refused, counted as abuse, nothing changes
  const w = await world();
  await buy(w); await sync(w);
  const cx = await latest(w.C, "client");
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  const r = await Pair.sendSigned(w.S.ctx, sp, "order", "order.proof", { netOrderId: cx.id, seq: Date.now(), proof: { path: PREVIEW, token: "c".repeat(43), note: "", dimensions: "", image: "data:image/png;base64,AAAA" } });
  assert.deepEqual([r.ok, r.code], [false, "refused"]);
  assert.equal((await latest(w.C, "client")).state, "requested");
  assert.ok((await Pair.getPairing(w.C.ctx, w.c)).abuse?.count >= 1, "a broken rule counts against the pairing");
});

// ── 6. No customer image, no personal data ────────────────────────────────────────────────────────────────────
test("no customer image and no personal data can enter a proof: the preview is the workshop's own file, the note and the size refuse the customer's details", async () => {
  const w = await world();
  await buy(w); await sync(w);
  const sx = await latest(w.S, "workshop");
  // a file the workshop's person did not send to the workshop's site (the visual of the shop that sells, a made-up one): refused under the field
  for (const src of [w.visual, art()]) assert.deepEqual(await run(w.S, "netProofSend", { id: sx._row, preview: JSON.stringify([{ src }]) }), { errors: { preview: EN.errPhotoKept } }, src);
  for (const preview of [`https://autre.example.test${PREVIEW}`, "[]", "x"]) assert.deepEqual(await run(w.S, "netProofSend", { id: sx._row, preview }), { errors: { preview: EN.netErrPreview } });
  // the customer's name, address, an e-mail or a phone in the note or the size: refused, said under the field with an example
  for (const [field, text] of [["note", "For Camille Sentinelle"], ["note", "Send to 7 Rue Imaginaire"], ["note", "mail camille.sentinelle@example.org"], ["dimensions", "call +32 470 12 34 56"], ["note", "bruxelles delivery"]]) {
    assert.deepEqual(await run(w.S, "netProofSend", { id: sx._row, preview: JSON.stringify([{ src: PREVIEW }]), [field]: text }), { errors: { [field]: EN.netErrPersonal } }, text);
  }
  assert.deepEqual(errorMessageProblems(EN.netErrPersonal), []); assert.deepEqual(errorMessageProblems(FR.netErrPersonal), []);
  assert.deepEqual(await run(w.S, "netProofSend", { id: sx._row, preview: JSON.stringify([{ src: PREVIEW }]), note: "x".repeat(NO.PROOF_NOTE_MAX + 1) }), { errors: { note: EN.netErrLong.replace("{max}", String(NO.PROOF_NOTE_MAX)) } });
  assert.equal((await latest(w.S, "workshop")).state, "requested", "nothing left");
  assert.equal(w.S.ctx.api.store.dump("netProofTokens").length, 0);
  // the real proof, then the sentinel everywhere it travels or shows
  assert.deepEqual(await run(w.S, "netProofSend", { id: sx._row, preview: JSON.stringify([{ src: PREVIEW }]), note: "4 colours", dimensions: "8 cm" }), { ok: EN.netProofSent });
  await sync(w);
  const cx = await latest(w.C, "client");
  await M.flush(w.C.ctx); await M.settle();
  const proofs = w.net.sent.filter((m) => m.body?.op === "order.proof");
  assert.equal(proofs.length >= 1, true);
  assert.equal(surfacesMail(w), 1, "the owner is told once");
  for (const m of proofs) assert.deepEqual(Object.keys(m.body.body.proof).sort(), ["dimensions", "note", "path", "token"]);
  const surfaces = { messages: JSON.stringify(proofs), clientRow: JSON.stringify(cx), page: JSON.stringify(await panel(w.C, { no: cx._row })), mails: JSON.stringify(w.C.ctx.calls.mail.filter((m) => m.subject === EN.netProofMailSubject)), journal: JSON.stringify([...w.S.ctx.dumpLog(), ...w.C.ctx.dumpLog()]), tokens: JSON.stringify(w.S.ctx.api.store.dump("netProofTokens")) };
  for (const [where, text] of Object.entries(surfaces)) for (const s of SENTINELS) assert.ok(!text.includes(s), `${where} carries « ${s} »`);
});

// ── 7. seq and idempotence ────────────────────────────────────────────────────────────────────────────────────
test("seq: the same proof again answers OK and changes nothing; an older one is refused; an approval again answers OK; a wrong visual hash is refused as abuse", async () => {
  const w = await world();
  const { sx, cx } = await proofSent(w);
  const sp = await Pair.getPairing(w.S.ctx, w.s), cp = await Pair.getPairing(w.C.ctx, w.c);
  const proof = { path: PREVIEW, token: cx.proof.token, note: cx.proof.note, dimensions: cx.proof.dimensions };
  const again = await Pair.sendSigned(w.S.ctx, sp, "order", "order.proof", { netOrderId: sx.id, seq: sx.proofSeq, proof });
  assert.equal(again.ok, true, "N-1 asking what is true: OK");
  assert.deepEqual((await latest(w.C, "client")).proof, cx.proof, "nothing changed");
  const older = await Pair.sendSigned(w.S.ctx, sp, "order", "order.proof", { netOrderId: sx.id, seq: sx.proofSeq - 1, proof: { ...proof, path: PREVIEW2 } });
  assert.deepEqual([older.ok, older.code], [false, "refused"]);
  // a wrong visual hash: refused, abuse
  const wrong = await Pair.sendSigned(w.C.ctx, cp, "order", "order.approve", { netOrderId: cx.id, seq: Date.now(), proofSeq: cx.proofSeq, artworkHash: "0".repeat(64) });
  assert.deepEqual([wrong.ok, wrong.code], [false, "refused"]);
  assert.equal((await latest(w.S, "workshop")).state, "proof");
  // one more field in an approval: refused
  const extra = await Pair.sendSigned(w.C.ctx, cp, "order", "order.approve", { netOrderId: cx.id, seq: Date.now() + 1, proofSeq: cx.proofSeq, artworkHash: NO.artworkHashOf(w.visual), note: "x" });
  assert.equal(extra.ok, false);
  // the real approval, then the same message again (a lost answer): OK, one state
  const seq = Date.now() + 10;
  const body = { netOrderId: cx.id, seq, proofSeq: cx.proofSeq, artworkHash: NO.artworkHashOf(w.visual) };
  assert.equal((await Pair.sendSigned(w.C.ctx, cp, "order", "order.approve", body)).ok, true);
  assert.equal((await Pair.sendSigned(w.C.ctx, cp, "order", "order.approve", body)).ok, true, "idempotent");
  assert.equal((await latest(w.S, "workshop")).state, "accepted");
  // an answer that could never be delivered puts the order back at « Proof to approve » on the shop that sells
  const w2 = await world();
  const p2 = await proofSent(w2);
  w2.net.down.add("etoile.example.test");
  await run(w2.C, "netProofApprove", { id: p2.cx._row });
  assert.equal((await latest(w2.C, "client")).state, "accepted");
  await at(Date.now() + NO.OUTBOX_MAX_AGE_MS + L.DAY, () => NO.flush(w2.C.ctx));
  assert.equal((await latest(w2.C, "client")).state, "proof", "the person can answer again");
});

// ── 8. Rights and « To do by you » ────────────────────────────────────────────────────────────────────────────
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (user, name) => { const d = decideAdminAction(user, "shop", def.adminActions, name); return Boolean(d && "handler" in d); };
test("rights: proofs need « handle orders between shops »; the tasks and lines show only to who can open them; a refund is ONE line, not repeated by « need your attention »", async () => {
  for (const a of ["netProofSend", "netProofApprove", "netProofChange"]) {
    assert.equal(def.adminActions[a].right, "network.orders", a);
    assert.equal(may(person("owner"), a), true); assert.equal(may(person("admin"), a), true);
    assert.equal(may(person("editor", ["shop:open"]), a), false, `Editorial ${a}`);
    assert.equal(may(person("none", ["shop:open", "shop:network.orders"]), a), true, `custom role ${a}`);
    assert.equal(may(person("none", ["shop:open", "shop:manage", "shop:setup"]), a), false, `manage and setup are not enough ${a}`);
  }
  assert.ok(manifest.dashboard.tasks.length <= 6, "the core's cap of six tasks");
  for (const id of ["net-proof-approve", "net-accept", "desk-waiting"]) assert.equal(manifest.dashboard.tasks.find((t) => t.id === id).right, "network.orders", id);
  const w = await world();
  const { cx } = await proofSent(w);
  w.C.ctx.can = (x) => x === "manage";
  assert.ok(!(await panel(w.C)).some((b) => b.type === "heading" && b.text === EN.netTodoTitle), "no line without the right (R35)");
  assert.ok(!(await panel(w.C, { no: cx._row })).some((b) => b.action === "netProofApprove"), "no proof page either");
  assert.deepEqual(await run(w.C, "netProofApprove", { id: cx._row }), { error: EN.noRightOrders }, "each action checks again");
  w.C.ctx.can = () => true;
  // a refusal: ONE warning with the way to the refund, no « need your attention » for the same order
  await run(w.C, "netProofChange", { id: cx._row, message: "Another colour" }); await sync(w);
  await run(w.S, "netOrderRefuse", { id: (await latest(w.S, "workshop"))._row, reason: "capacity", ideas: "Next month" }); await sync(w);
  const page = await panel(w.C);
  const banners = page.filter((b) => b.type === "banner");
  assert.equal(banners.length, 1, JSON.stringify(banners));
  assert.ok(banners[0].href.startsWith("?refund="));
  assert.ok(!page.some((b) => b.type === "banner" && b.text === EN.flaggedBanner.replace("{n}", "1")));
  w.C.ctx.can = (x) => x === "setup";
  assert.equal((await panel(w.C)).filter((b) => b.type === "banner" && b.href?.startsWith("?refund=")).length, 1, "the person who refunds sees it");
  // the waiting messages are lines too, one each
  w.C.ctx.can = () => true;
  const t = (await Desk.listTickets(w.S.ctx)).find((x) => x.type === "order");
  await run(w.S, "deskReply", { id: t._row, text: "Sorry about that" }); await Desk.settle(); await Desk.flush(w.S.ctx); await Desk.settle();
  const lines = (await panel(w.C)).filter((b) => b.type === "links" && b.items[0].href?.startsWith("?ticket="));
  assert.equal(lines.length, 1);
  assert.ok(lines[0].items[0].label.length <= 60);
});

// ── 9. Frieze ─────────────────────────────────────────────────────────────────────────────────────────────────
test("frieze: five points in order (four when the visual was approved), a shape AND a word each, the current one marked for screen readers, nothing unescaped, no script or style", () => {
  const ctx = { locale: "en", t: (k) => EN[k] ?? k };
  const base = { role: "client", createdAt: Date.UTC(2026, 11, 12), stamps: {} };
  const cases = [
    [{ ...base, state: "requested" }, ["requested:current", "proof:next", "production:next", "shipped:next", "delivered:next"]],
    [{ ...base, state: "proof" }, ["requested:done", "proof:current", "production:next", "shipped:next", "delivered:next"]],
    [{ ...base, state: "requested", change: { message: "x" } }, ["requested:done", "proof:current", "production:next", "shipped:next", "delivered:next"]],
    [{ ...base, state: "accepted" }, ["requested:done", "proof:done", "production:current", "shipped:next", "delivered:next"]],
    [{ ...base, state: "shipped", proofSkip: true }, ["requested:done", "production:done", "shipped:current", "delivered:next"]],
    [{ ...base, state: "delivered" }, ["requested:done", "proof:done", "production:done", "shipped:done", "delivered:done"]],
  ];
  for (const [x, want] of cases) assert.deepEqual(stepsIn(Fz.friezeBlock(ctx, Fz.stepsOf(x)).html), want, JSON.stringify(x));
  for (const s of ["refused", "cancelled", "failed"]) assert.equal(Fz.stepsOf({ ...base, state: s }), null, s);
  const html = Fz.friezeBlock(ctx, Fz.stepsOf({ ...base, state: "proof", stamps: { proof: Date.UTC(2026, 11, 13) } })).html;
  assert.match(html, /^<ol [^>]*aria-label="Where the order is">/);
  assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
  assert.match(html, /<li data-step="proof" data-mark="current" aria-current="step"><span aria-hidden="true">●<\/span> <span class="sr-only">Now <\/span><strong>Proof to approve<\/strong> <time datetime="2026-12-13">/);
  assert.match(html, /<span aria-hidden="true">✓<\/span> <span class="sr-only">Done <\/span>Requested/);
  assert.match(html, /<span aria-hidden="true">○<\/span> <span class="sr-only">To come <\/span>In production<\/li>/);
  assert.ok(!/<script|style=|on\w+=/i.test(html));
  assert.ok(/flex-col/.test(html) && /sm:flex-row/.test(html), "vertical on a phone, a row from the sm width");
  // every text is escaped
  const evil = Fz.friezeBlock({ locale: "en", t: () => "<b>x</b>" }, Fz.stepsOf({ ...base, state: "proof" })).html;
  assert.ok(!evil.includes("<b>") && evil.includes("&lt;b&gt;"));
  assert.equal(Fz.friezeBlock(ctx, null), null);
});

// ── 10. Texts ─────────────────────────────────────────────────────────────────────────────────────────────────
const NEW_KEYS = Object.keys(EN).filter((k) => /^net(Todo|Frieze|Step_|State_(proof|toProof|toApprove|proofSent)|SeeProof|ProofSend|FPreview|PreviewHelp|FNote|ExNote|FSize|ExSize|ChangeAsked|ProofTitle|OpenProof|ProofGone|ApproveProof|AskChange|FChange|ExChange|Err(Preview|Long|Personal|Change)|ProofSent|ProofApproved|ChangeSent|ProofMail)/.test(k));
const LABELS = ["netTodoTitle", "netSeeProof", "netProofSend", "netFPreview", "netFNote", "netFSize", "netApproveProof", "netAskChange", "netFChange", "netOpenProof", "netState_proof", "netState_toProof", "netState_toApprove", "netState_proofSent", "netFriezeLabel", "netFrieze_done", "netFrieze_current", "netFrieze_next", "netStep_requested", "netStep_proof", "netStep_production", "netStep_shipped", "netStep_delivered"];
test("texts: both languages with the same {variables}; labels short without colon; polite, short sentences; no code, business or legal word", () => {
  assert.ok(NEW_KEYS.length >= 44, String(NEW_KEYS.length));
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of NEW_KEYS) { assert.ok(EN[k] && FR[k], k); assert.equal(vars(FR[k]), vars(EN[k]), k); }
  for (const [lang, l] of [["en", EN], ["fr", FR]]) {
    for (const k of LABELS) { assert.ok(l[k].length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); }
    for (const k of ["netPreviewHelp"]) assert.ok(l[k].length <= 60, `${lang} ${k}`);
    for (const k of NEW_KEYS.filter((x) => !LABELS.includes(x))) assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
    for (const k of NEW_KEYS) {
      assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`);
      assert.ok(!/!(?!\w)/.test(l[k]), `${lang} ${k}`);
      assert.ok(!/[€$£]|commission|profit|bénéfice|marge|margin|legal|juridique|\bloi\b|\blaw\b|contract|contrat|liabilit|responsabilit|quote|devis|signature|token|jeton|invoice|facture/i.test(l[k]), `${lang} ${k}: no business, legal or technical word`);
      assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
      for (const sentence of l[k].split(/(?<=\.)\s+/)) assert.ok(sentence.split(/\s+/).length <= 20, `${lang} ${k}: ${sentence}`);
    }
  }
  for (const k of NEW_KEYS) assert.ok(!/\bveuillez\b|\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b/i.test(FR[k]), k);
  for (const k of ["netErrPreview", "netErrLong", "netErrPersonal", "netErrChange"]) for (const l of [EN, FR]) assert.deepEqual(errorMessageProblems(l[k].replace("{max}", "300")), [], k);
  for (const f of ["netorder.mjs", "netorderadmin.mjs", "netfrieze.mjs", "desknet.mjs"]) {
    const src = fs.readFileSync(new URL(f, SHOP_DIR), "utf8");
    for (const m of src.matchAll(/ctx\.t\(\s*"([A-Za-z_]+)"/g)) assert.ok(EN[m[1]] && FR[m[1]], `${f}: ${m[1]}`);
    for (const m of src.matchAll(/"(net(?:Todo|SeeProof|ProofSend|Accept|Ship|ProofMail)[A-Za-z_]*)"/g)) assert.ok(EN[m[1]] && FR[m[1]], `${f}: ${m[1]}`);
  }
  for (const s of Fz.STEPS) assert.ok(EN[`netStep_${s}`] && FR[`netStep_${s}`], s);
  for (const m of ["done", "current", "next"]) assert.ok(EN[`netFrieze_${m}`] && FR[`netFrieze_${m}`], m);
  for (const t of manifest.dashboard.tasks.filter((x) => x.id.startsWith("net-"))) { assert.ok(t.label.en.includes("{n}") && t.label.fr.includes("{n}"), t.id); assert.deepEqual(toneProblems(t.label.fr, "fr"), [], t.id); }
});
test("French pages: the kit's checks on « To do by you », the proof page, the windows and the order ticket", async () => {
  const w = await world({ locale: "fr" });
  w.S.ctx.locale = "fr"; w.C.ctx.locale = "fr";
  await buy(w); await sync(w);
  const sx = await latest(w.S, "workshop");
  for (const q of [{}, { no: sx._row }]) assert.deepEqual(problems(await panel(w.S, q)), [], JSON.stringify(q));
  await run(w.S, "netProofSend", { id: sx._row, preview: JSON.stringify([{ src: PREVIEW }]), note: "4 couleurs" }); await sync(w);
  const cx = await latest(w.C, "client");
  for (const q of [{}, { no: cx._row }]) assert.deepEqual(problems(await panel(w.C, q)), [], JSON.stringify(q));
  assert.ok(htmlOf(await panel(w.C, { no: cx._row })).includes("Épreuve à valider"));
  assert.deepEqual(problems(await panel(w.S, { no: sx._row })), [], "the workshop's order page while the proof waits");
});

// ── 11. Mutation ──────────────────────────────────────────────────────────────────────────────────────────────
async function mutant(file, from, to) {
  const here = new URL(SHOP_DIR).pathname;
  let src = fs.readFileSync(path.join(here, file), "utf8");
  assert.ok(src.includes(from), "the mutation applies");
  src = src.replace(from, to).replace(/import\(`\.\/(\w+)\.mjs\$\{v\}`\)/g, (_m, f) => `import(${JSON.stringify(pathToFileURL(path.join(here, `${f}.mjs`)).href)})`);
  const dir = makeTempDir("pf-mutant-");
  try {
    const f = path.join(dir, file);
    fs.writeFileSync(f, src);
    return await import(pathToFileURL(f).href);
  } finally { removeTempDir(dir); }
}
const decision = (w, cx) => ({ op: "order.approve", body: { netOrderId: cx.id, seq: Date.now() + 100, proofSeq: cx.proofSeq, artworkHash: NO.artworkHashOf(w.visual) } });
test("mutation: without withdrawing the token on the answer, the proof stays open after it was approved", async () => {
  const w = await world();
  const { cx } = await proofSent(w);
  const href = NO.proofLink(await Pair.getPairing(w.C.ctx, w.c), cx);
  const sp = await Pair.getPairing(w.S.ctx, w.s);
  assert.equal((await NO.onMessage(w.S.ctx, sp, decision(w, cx))).ok, true);
  assert.equal((await proofRoute(w, href)).status, 404, "the real file withdraws it");
  const w2 = await world();
  const p2 = await proofSent(w2);
  const href2 = NO.proofLink(await Pair.getPairing(w2.C.ctx, w2.c), p2.cx);
  const Mut = await mutant("netorder.mjs", "  if (!done) return no(\"refused\");\n  await revokeProof(ctx, x);", "  if (!done) return no(\"refused\");");
  assert.equal((await Mut.onMessage(w2.S.ctx, await Pair.getPairing(w2.S.ctx, w2.s), decision(w2, p2.cx))).ok, true);
  assert.equal((await latest(w2.S, "workshop")).state, "accepted");
  assert.equal((await ROUTES["net/proof"](new Request(href2), w2.S.ctx)).status, 302, "the mutant leaves the proof open");
});
test("mutation: matching an approved visual without its hash reuses the approval for ANOTHER visual", async () => {
  const w = await world();
  const { cx } = await proofSent(w);
  await run(w.C, "netProofApprove", { id: cx._row }); await sync(w);
  const sx = await latest(w.S, "workshop");
  const other = NO.artworkHashOf(w.visual2);
  const look = { optionId: sx.variantId, zone: sx.zone };
  assert.equal(await NO.approvedFor(w.C.ctx, "client", w.c, sx.productId, other, look), false, "the real file: another visual needs its proof");
  assert.equal(await NO.approvedFor(w.S.ctx, "workshop", w.s, sx.productId, other, { ...look, contentHash: sx.contentHash }), false);
  const Mut = await mutant("netorder.mjs", "rows.some((r) => L.sameHash(r.data?.artworkHash, hash) && ", "rows.some((r) => ");
  assert.equal(await Mut.approvedFor(w.C.ctx, "client", w.c, sx.productId, other, look), true, "the mutant reuses it wrongly");
});
