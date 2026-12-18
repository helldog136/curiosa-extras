// Shop (beta): MESSAGES AND TICKETS between paired shops (modules/shop/desk.mjs, desknet.mjs, N7), and the N6 review (erasure on the workshop). Two simulated shops
// (a workshop and a shop that sells), each a fake context with its own store, linked by a fake `ctx.api.net` that calls the other shop's real routes and serves the
// files sent to each site (as tests/shop-net-orders.test.mjs). Every name, address and text is invented. Mutation checks at the end: the order of `seq` not checked,
// and a message allowed to change another one.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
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

const L = await import("../modules/shop/lib.mjs");
const Pair = await import("../modules/shop/pairing.mjs");
const PairAdmin = await import("../modules/shop/pairadmin.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const D = await import("../modules/shop/data.mjs");
const C_ = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const Ret = await import("../modules/shop/retention.mjs");
const NO = await import("../modules/shop/netorder.mjs");
const M = await import("../modules/shop/mail.mjs");
const X = await import("../modules/shop/export.mjs");
const Desk = await import("../modules/shop/desk.mjs");
const DeskNet = await import("../modules/shop/desknet.mjs");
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
const CUSTOMER = { firstName: "Camille", lastName: "Sentinelle", email: "camille.sentinelle@example.org", address: "7 Rue Imaginaire, 1000 Bruxelles", country: "BE" };
const SENTINELS = ["Sentinelle", "Rue Imaginaire", "camille.sentinelle"];
const art = (ext = "png") => `/uploads/${crypto.randomUUID()}.${ext}`;
const PNG_TEXT = `�PNG\r\n\u001a\n${"x".repeat(200)}`;
const RLO = String.fromCharCode(0x202e), ZWSP = String.fromCharCode(0x200b), BEL = String.fromCharCode(7);

let n = 0;
function shop(name, host, { supplier = false, settings = {}, uploads = [], locale = "en" } = {}) {
  const key = `dk${++n}`;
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
/** Two shops paired; `order: true` adds the workshop product and the product made with it (for network orders). */
async function world({ locale = "en", order = false, uploads = [] } = {}) {
  const visual = art();
  const files = new Map([["lune.example.test", new Map([[visual, { type: "image/png", text: PNG_TEXT }]])], ["etoile.example.test", new Map()], ["autre.example.test", new Map()]]);
  const net = { sent: [], down: new Set(), files };
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true, uploads, locale }), C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: "1.00 + 10 %" }, uploads: [visual, ...uploads], locale });
  link([S, C], net);
  const ids = await pairUp(S, C);
  const w = { S, C, ...ids, net, visual };
  if (order) {
    const r = D.normaliseProduct({ title: "Tote", price: "40.00", stockMode: "unlimited", published: "on" });
    await S.ctx.api.store.add("products", { ...r.value, supplier: { offered: true, templateUrl: TPL, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } } });
    openShop(C.ctx, { seller: false });
    const list = await panel(C, { make: "1" });
    const href = list.find((b) => b.type === "table").rowActions[0].href.replace("{id}", "0");
    const form = (await panel(C, qs(href))).find((b) => b.action === "makeProduct");
    const values = Object.fromEntries(form.fields.map((f) => [f.name, f.value]));
    const made = await run(C, "makeProduct", { ...values, visual: JSON.stringify([{ src: visual }]), rights: "on", price: "80.00" });
    w.cid = qs(made.redirect).preview;
    await designValidated(S, C, w.cid);   // the design validated by the workshop before « Put on sale » (T-084)
    assert.ok((await run(C, "setPublished", { id: w.cid, enabled: "1" })).ok);
  }
  return w;
}
/** The order is accepted in one click (the design was validated before the sale: no preview per order), then the workshop delivers. */
async function approvedAndDelivered(w) {
  const sx = (await NO.listNetOrders(w.S.ctx)).find((x) => x.role === "workshop");
  assert.equal((await NO.accept(w.S.ctx, sx)).ok, true);
  await NO.settle(); await NO.flush(w.S.ctx); await NO.settle();
  assert.equal((await NO.deliver(w.S.ctx, (await NO.listNetOrders(w.S.ctx)).find((x) => x.id === sx.id))).ok, true);
}
async function buy(w, qty = 1) {
  const add = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty });
  const placed = await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID });
  assert.equal(placed.ok, true, JSON.stringify(placed.errors ?? placed.reason));
  await O.markPaid(w.C.ctx, placed.orderId, { eventId: `test:${placed.orderId}` });
  await NO.settle();
  await NO.flush(w.C.ctx); await NO.settle();
  return placed.orderId;
}
const tickets = (s) => Desk.listTickets(s.ctx);
const one = async (s, id) => (await tickets(s)).find((t) => t.id === id);
const thread = async (s, id) => Desk.messagesOf(s.ctx, await one(s, id));
async function sync(w, now = Date.now()) { for (let i = 0; i < 3; i++) { await Desk.settle(); await Desk.flush(w.C.ctx, now); await Desk.flush(w.S.ctx, now); } await Desk.settle(); }
/** C writes a new « design » ticket to S. → the ticket id */
async function opened(w, text = "Can the logo be 2 cm wider?", extra = {}) {
  const r = await run(w.C, "deskNew", { pairingId: w.c, type: "design", text, ...extra });
  assert.ok(r.ok, JSON.stringify(r));
  await sync(w);
  return (await tickets(w.C)).sort((a, b) => b.number - a.number)[0].id;
}
const peerOf = async (s, id) => DeskNet.peer(s.ctx, id);

// ── 0. The boundary ───────────────────────────────────────────────────────────────────────────────────────────
test("boundary: desk.mjs imports nothing of the shop but desknet.mjs (and node:crypto); it never touches a key or a secret", () => {
  const src = fs.readFileSync(new URL("desk.mjs", SHOP_DIR), "utf8");
  const specs = [...src.matchAll(/\bimport\s*(?:[^"'`()]*?\sfrom\s*)?["'`]([^"'`]+)["'`]/g), ...src.matchAll(/\bimport\(\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1].replace("${v}", ""));
  assert.ok(specs.length >= 2, specs.join());
  for (const s of specs) assert.ok(["node:crypto", "./desknet.mjs"].includes(s), `desk.mjs imports ${s}`);
  assert.doesNotMatch(src, /secrets|privateKey|peerKey|peerUrl|sendSigned|store\.(?:get|getByKey|page|list)\(\s*"(?:pairings|netOrders|orders|products|config)"/, "no key, no address of the other shop, no row of another part of the shop");
  assert.ok(fs.readFileSync(new URL("README.md", SHOP_DIR), "utf8").includes("Messaging is included in the shop for this beta."));
  const net = fs.readFileSync(new URL("desknet.mjs", SHOP_DIR), "utf8");
  assert.doesNotMatch(net, /import\([^)]*\/desk\.mjs/, "the interface never imports the messaging (it registers itself)");
});

// ── 1. A whole conversation, both ways ────────────────────────────────────────────────────────────────────────
test("conversation: a design ticket written by the shop, answered by the workshop, resolved, closed by the other shop; a new message after « Closed » opens a linked ticket", async () => {
  const w = await world();
  const id = await opened(w);
  let c = await one(w.C, id), s = await one(w.S, id);
  assert.ok(s, "the ticket exists on both shops with the same id");
  assert.deepEqual([c.type, s.type, Desk.shownOf(c), Desk.shownOf(s)], ["design", "design", "waiting", "open"]);
  assert.equal(await Desk.waitingCount(w.S.ctx), 1); assert.equal(await Desk.waitingCount(w.C.ctx), 0);
  assert.equal((await thread(w.C, id))[0].sent, true, "acknowledged");
  // the workshop answers from the ticket page: one field, one click
  const page = await panel(w.S, { ticket: s._row });
  const form = page.find((b) => b.action === "deskReply");
  assert.deepEqual(form.fields.filter((f) => f.kind !== "hidden" && !f.folded).map((f) => f.name), ["text"]);
  assert.equal(form.submitLabel, EN.deskSend);
  assert.deepEqual(await run(w.S, "deskReply", { id: s._row, text: "Yes, 2 cm is fine." }), { ok: EN.deskSent });
  await sync(w);
  c = await one(w.C, id); s = await one(w.S, id);
  assert.deepEqual([Desk.shownOf(c), Desk.shownOf(s)], ["open", "waiting"]);
  assert.deepEqual((await thread(w.C, id)).map((m) => [m.from, m.text]), [["me", "Can the logo be 2 cm wider?"], ["peer", "Yes, 2 cm is fine."]]);
  assert.deepEqual((await thread(w.S, id)).map((m) => [m.from, m.text]), [["peer", "Can the logo be 2 cm wider?"], ["me", "Yes, 2 cm is fine."]]);
  // C proposes « Resolved »; C cannot close it itself; S closes it
  assert.deepEqual(await run(w.C, "deskResolve", { id: c._row }), { ok: EN.deskResolved });
  await sync(w);
  assert.deepEqual([(await one(w.S, id)).state, (await one(w.S, id)).resolvedBy], ["resolved", "peer"]);
  assert.deepEqual(await run(w.C, "deskClose", { id: c._row }), { error: EN.deskErrState }, "the shop that resolved does not close");
  const sp = await panel(w.S, { ticket: s._row });
  assert.ok(sp.some((b) => b.type === "links" && b.items.some((i) => i.label === EN.deskClose)), "« Close the ticket » for the other shop");
  const confirm = (await panel(w.S, { ticket: s._row, close: "1" })).find((b) => b.action === "deskClose");
  assert.deepEqual([confirm.presentation, confirm.title], ["dialog", EN.deskCloseConfirm], "the window says what is lost");
  assert.deepEqual(await run(w.S, "deskClose", { id: s._row }), { ok: EN.deskClosed });
  await sync(w);
  assert.deepEqual([(await one(w.C, id)).state, (await one(w.S, id)).state], ["closed", "closed"]);
  // not reversible: a new message after « Closed » opens a NEW ticket linked to it
  const again = await run(w.C, "deskReply", { id: c._row, text: "One more question." });
  assert.ok(again.ok && again.redirect, JSON.stringify(again));
  await sync(w);
  const next = (await tickets(w.C)).find((t) => t.linkedTo === id);
  assert.ok(next && next.id !== id); assert.equal((await one(w.C, id)).state, "closed");
  assert.equal((await one(w.S, next.id)).linkedTo, id, "the other shop knows the link");
});

test("order ticket: made by itself with each network order, on both sides, with the same id; a message on it reaches the other shop", async () => {
  const w = await world({ order: true });
  await buy(w);
  const [x] = await NO.listNetOrders(w.C.ctx);
  const c = (await tickets(w.C)).find((t) => t.type === "order"), s = (await tickets(w.S)).find((t) => t.type === "order");
  assert.equal(c.id, `o${x.id}`); assert.equal(s.id, c.id); assert.equal(c.orderId, x.id);
  const quiet = await panel(w.S, { ticket: s._row });
  assert.ok(!quiet.some((b) => b.type === "table" && b.columns.includes(EN.deskColFrom)), "no message yet: no empty « From / Message / Date » card (N8b)");
  assert.ok(quiet.some((b) => b.action === "deskReply"), "the reply says what to do");
  assert.deepEqual(await run(w.S, "deskReply", { id: s._row, text: "The order is ready." }), { ok: EN.deskSent });
  await sync(w);
  assert.equal((await thread(w.C, c.id))[0].text, "The order is ready.");
  // an order ticket is not closed while its order goes on
  assert.equal((await Desk.setState(w.C.ctx, await one(w.C, c.id), "resolved")).ok, true);
  await sync(w);
  assert.equal((await Desk.setState(w.S.ctx, await one(w.S, c.id), "closed")).reason, "orderOpen");
  await at(Date.now() + Desk.AUTO_CLOSE_MS + L.DAY, () => Desk.runRetention(w.S.ctx));
  assert.equal((await one(w.S, c.id)).state, "resolved", "not even by itself");
});

// ── 2. Order, gap, resend, duplicates ─────────────────────────────────────────────────────────────────────────
test("order: a gap answers « need » and nothing is invented; the sender sends again from its own copy; an older message again answers OK; the same id twice keeps one message", async () => {
  const w = await world();
  const id = await opened(w);
  const t = await one(w.C, id);
  const peer = await peerOf(w.S, w.s);
  // a gap, straight at the receiver: answered, not stored
  const gap = await Desk.onMessage(w.S.ctx, peer, { op: "desk.msg", body: { ticketId: id, seq: 3, text: "third", files: [], at: Date.now(), epoch: 0, reopen: false } });
  assert.deepEqual(gap, { ok: true, body: { ticketId: id, need: 2 } });
  assert.equal((await thread(w.S, id)).length, 1, "no message invented");
  // message 2 is written but its outbox entry is lost; message 3 then meets the gap and the sender sends 2 again from its copy
  await run(w.C, "deskReply", { id: t._row, text: "second" });
  await Desk.settle();
  w.net.down.add("etoile.example.test");
  await run(w.C, "deskReply", { id: t._row, text: "third" });
  await Desk.settle();
  for (const r of w.C.ctx.api.store.dump("deskOutbox")) if (r.data.body.seq === 2) await w.C.ctx.api.store.remove(r.id);
  // put message 2 back as « not sent yet » on S's side: S never got it (rewind S)
  const s2 = w.S.ctx.api.store.dump("deskMsgs").find((r) => r.data.text === "second");
  if (s2) { await w.S.ctx.api.store.remove(s2.id); const st = await one(w.S, id); await w.S.ctx.api.store.update(st._row, { ...st, _row: undefined, inSeq: 1 }); }
  w.net.down.clear();
  await sync(w, Date.now() + 2 * 60_000);
  assert.deepEqual((await thread(w.S, id)).filter((m) => m.from === "peer").map((m) => [m.seq, m.text]), [[1, "Can the logo be 2 cm wider?"], [2, "second"], [3, "third"]]);
  // an older message again: OK, nothing added
  const again = await Desk.onMessage(w.S.ctx, peer, { op: "desk.msg", body: { ticketId: id, seq: 2, text: "second", files: [], at: Date.now(), epoch: 0, reopen: false } });
  assert.deepEqual(again, { ok: true, body: { ticketId: id, inSeq: 3 } });
  // the same signed message id twice (an outbox retry): one message
  const body = { ticketId: id, seq: 4, text: "fourth", files: [], at: Date.now(), epoch: 0, reopen: false };
  const a = await DeskNet.send(w.C.ctx, w.c, "desk.msg", body, { id: `d${id}.m4` });
  const b = await DeskNet.send(w.C.ctx, w.c, "desk.msg", body, { id: `d${id}.m4` });
  assert.deepEqual([a.ok, b.ok], [true, true]);
  assert.equal((await thread(w.S, id)).filter((m) => m.text === "fourth").length, 1);
  // the same id with another content is refused (net.mjs id_conflict)
  const c = await DeskNet.send(w.C.ctx, w.c, "desk.msg", { ...body, text: "changed" }, { id: `d${id}.m4` });
  assert.equal(c.ok, false);
  assert.ok(!(await thread(w.S, id)).some((m) => m.text === "changed"), "a message never changes");
});

// ── 3. The collision rule ─────────────────────────────────────────────────────────────────────────────────────
test("collision: two changes at the same time end the same on both shops, the more advanced state wins, never back without a message written after it", async () => {
  assert.deepEqual(Desk.RANK, { active: 0, resolved: 1, closed: 2 });
  const w = await world();
  const id = await opened(w);
  await run(w.S, "deskResolve", { id: (await one(w.S, id))._row });
  await sync(w);
  assert.deepEqual([(await one(w.C, id)).state, (await one(w.C, id)).epoch], ["resolved", 1]);
  // the network is down both ways: C closes (epoch 2) while S writes (a reply after « Resolved » reopens: epoch 2)
  w.net.down.add("etoile.example.test"); w.net.down.add("lune.example.test");
  assert.ok((await run(w.C, "deskClose", { id: (await one(w.C, id))._row })).ok);
  assert.ok((await run(w.S, "deskReply", { id: (await one(w.S, id))._row, text: "Wait, one detail." })).ok);
  await Desk.settle();
  assert.deepEqual([(await one(w.C, id)).state, (await one(w.S, id)).state, (await one(w.C, id)).epoch, (await one(w.S, id)).epoch], ["closed", "active", 2, 2]);
  w.net.down.clear();
  await sync(w, Date.now() + 2 * 60_000);
  assert.deepEqual([(await one(w.C, id)).state, (await one(w.S, id)).state], ["closed", "closed"], "closed > active: the same on both");
  assert.ok((await thread(w.C, id)).some((m) => m.text === "Wait, one detail."), "the message is kept (append-only)");
  // an older change is ignored and answers the current state
  const old = await Desk.onMessage(w.C.ctx, await peerOf(w.C, w.c), { op: "desk.state", body: { ticketId: id, state: "resolved", epoch: 1, at: Date.now() } });
  assert.deepEqual(old, { ok: true, body: { ticketId: id, state: "closed", epoch: 2 } });
  // a state message can never set « active »: only a message does
  assert.equal((await Desk.onMessage(w.C.ctx, await peerOf(w.C, w.c), { op: "desk.state", body: { ticketId: id, state: "active", epoch: 3, at: Date.now() } })).ok, false);
});

test("collision: a reply sent at the same time as « Resolved », written before it was seen, does not undo it", async () => {
  const w = await world();
  const id = await opened(w);
  w.net.down.add("etoile.example.test"); w.net.down.add("lune.example.test");
  await run(w.C, "deskResolve", { id: (await one(w.C, id))._row });
  await run(w.S, "deskReply", { id: (await one(w.S, id))._row, text: "Here is a detail." });
  w.net.down.clear();
  await sync(w, Date.now() + 2 * 60_000);
  assert.deepEqual([(await one(w.C, id)).state, (await one(w.S, id)).state], ["resolved", "resolved"]);
});

// ── 4. T6: who changes what ───────────────────────────────────────────────────────────────────────────────────
test("T6: « Resolved » from an open ticket; « Closed » only by the other shop or by itself after the delay; a forged « Closed » is refused and counted", async () => {
  const w = await world();
  const id = await opened(w);
  const peer = await peerOf(w.S, w.s);
  // S never resolved: a « Closed » from C at the next epoch is refused (abuse)
  const forged = await Desk.onMessage(w.S.ctx, peer, { op: "desk.state", body: { ticketId: id, state: "closed", epoch: 1, at: Date.now() } });
  assert.deepEqual(forged, { ok: false, code: "refused", abuse: true });
  assert.equal((await Desk.setState(w.C.ctx, await one(w.C, id), "closed")).reason, "state", "closed needs « Resolved » first");
  await run(w.C, "deskResolve", { id: (await one(w.C, id))._row });
  await sync(w);
  assert.equal((await Desk.setState(w.S.ctx, await one(w.S, id), "resolved")).reason, "state", "already resolved");
  // nobody closes: it closes by itself after AUTO_CLOSE_MS, on both shops
  const later = Date.now() + Desk.AUTO_CLOSE_MS + 60_000;
  await at(later, async () => { await Desk.runRetention(w.C.ctx); await sync(w, later); });
  assert.deepEqual([(await one(w.C, id)).state, (await one(w.S, id)).state], ["closed", "closed"]);
});

// ── 5. T1: plain text ─────────────────────────────────────────────────────────────────────────────────────────
test("T1: plain text only; control, bidi and hidden characters removed from messages; 1000 characters", async () => {
  assert.equal(Desk.plainText(`ab${RLO}c${ZWSP}d${BEL}e`), "abcde");
  const w = await world();
  const html = `<img src=x onerror=alert(1)> [link](https://autre.example.test) **bold** ${RLO}gnp.exe`;
  const id = await opened(w, html);
  const s = await one(w.S, id);
  assert.equal((await thread(w.S, id))[0].text, html.replace(RLO, ""), "kept as text, without the bidi character");
  const page = await panel(w.S, { ticket: s._row });
  for (const b of page) if (b.type === "markdown" || b.type === "html") assert.ok(!JSON.stringify(b).includes("onerror"), "never in a Markdown or HTML block");
  const cell = page.find((b) => b.type === "table").rows[0][1];
  assert.equal(cell.text, html.replace(RLO, ""), "a table cell: the core writes it as text");
  // 1000 characters: refused under the field when written, refused (and counted) when received
  assert.deepEqual(await run(w.C, "deskReply", { id: (await one(w.C, id))._row, text: "x".repeat(1100) }), { errors: { text: EN.deskErrTextLong.replace("{max}", "1000") } });
  const long = await Desk.onMessage(w.S.ctx, await peerOf(w.S, w.s), { op: "desk.msg", body: { ticketId: id, seq: 2, text: "x".repeat(1200), files: [], at: Date.now(), epoch: 0, reopen: false } });
  assert.deepEqual(long, { ok: false, code: "refused", abuse: true });
  for (const k of ["deskErrText", "deskErrTextLong", "deskErrType", "deskErrShop", "deskErrOrder"]) for (const l of [EN, FR]) assert.deepEqual(errorMessageProblems(l[k]), [], k);
});

test("text only: a message whose files are not empty is refused and never stored; no file field; no file API is called; the warning exists in both languages", async () => {
  const w = await world();
  const id = await opened(w, "First words");
  const peer = await peerOf(w.S, w.s);
  const calls = [];
  for (const s of [w.S, w.C]) for (const k of Object.keys(s.ctx.api.files ?? {})) { const f = s.ctx.api.files[k]; s.ctx.api.files[k] = async (...a) => { calls.push(k); return f(...a); }; }
  const before = w.net.sent.length;
  for (const files of [["/uploads/00000000-0000-0000-0000-000000000000.png"], ["https://autre.example.test/x.png", "x"], 42, "x"]) {
    const r = await Desk.onMessage(w.S.ctx, peer, { op: "desk.msg", body: { ticketId: id, seq: 2, text: "With files", files, at: Date.now(), epoch: 0, reopen: false } });
    assert.deepEqual(r, { ok: false, code: "refused", abuse: true }, JSON.stringify(files));
  }
  const open = await Desk.onMessage(w.S.ctx, peer, { op: "desk.open", body: { ticketId: "zzzzzzzzzzzz", type: "problem", subject: "x", orderId: "", linkedTo: "", createdAt: Date.now(), first: { ticketId: "zzzzzzzzzzzz", seq: 1, text: "x", files: ["/uploads/a.png"], at: Date.now(), epoch: 0, reopen: false } } });
  assert.equal(open.ok, false);
  assert.ok(!(await tickets(w.S)).some((t) => t.id === "zzzzzzzzzzzz"), "no ticket made");
  assert.ok(!(await thread(w.S, id)).some((x) => x.text === "With files"), "nothing stored");
  assert.equal(w.net.sent.length, before, "nothing was read from the other site");
  const s = await one(w.S, id);
  assert.ok(!JSON.stringify(await panel(w.S, { ticket: s._row })).includes("uploads"), "never shown");
  // what is sent holds no file field; a value `files` in a form is not read
  await run(w.C, "deskReply", { id: (await one(w.C, id))._row, text: "Plain reply", files: JSON.stringify([{ src: "/uploads/00000000-0000-0000-0000-000000000000.png" }]) });
  await sync(w);
  const sent = (await thread(w.S, id)).find((x) => x.text === "Plain reply");
  assert.ok(sent && !("files" in sent));
  const ok = await Desk.onMessage(w.S.ctx, peer, { op: "desk.msg", body: { ticketId: id, seq: 3, text: "Empty list", files: [], at: Date.now(), epoch: 0, reopen: false } });
  assert.equal(ok.ok, true, "an empty list is the same as none");
  assert.ok(!w.net.sent.some((x) => JSON.stringify(x.body ?? "").includes("files")), "no file field on the wire");
  assert.deepEqual(calls, [], "no file API is called by the messaging");
  // the screens: no file field, ONE warning under the message and the reply fields, short, in both languages
  const dlg = (await panel(w.C, { newmsg: "1" })).find((b) => b.action === "deskNew");
  const form = (await panel(w.C, { ticket: (await one(w.C, id))._row })).find((b) => b.action === "deskReply");
  for (const f of [dlg, form]) {
    assert.ok(!f.fields.some((x) => x.kind === "gallery" || x.kind === "file" || x.name === "files"));
    assert.equal(f.fields.find((x) => x.name === "text").help, EN.deskNoContact);
  }
  assert.ok(EN.deskNoContact && FR.deskNoContact && EN.deskNoContact !== FR.deskNoContact);
  assert.match(EN.deskNoContact, /name.*address.*phone.*e-mail.*parcel photo/); assert.match(FR.deskNoContact, /nom.*adresse.*téléphone.*courriel.*photo de colis/);
  for (const l of [EN, FR]) assert.ok(l.deskNoContact.length <= 60);
  for (const k of Object.keys(EN)) assert.ok(!/^desk(Picture|FPictures|ErrFile)/.test(k), `${k}: no picture text is left`);
  const src = fs.readFileSync(new URL("desk.mjs", SHOP_DIR), "utf8") + fs.readFileSync(new URL("desknet.mjs", SHOP_DIR), "utf8");
  assert.doesNotMatch(src, /api\.files|checkImage|FILE_MAX|FILES_PER|gallery/, "no file handling is left");
});

// ── 6. T2: no assistant tool ──────────────────────────────────────────────────────────────────────────────────
test("T2: no tool for an assistant reads or sums up a ticket", () => {
  assert.equal(def.mcp, undefined);
  assert.ok(!JSON.stringify(manifest.mcp ?? []).match(/desk|ticket|message/i));
  for (const f of fs.readdirSync(new URL(".", SHOP_DIR)).filter((x) => x.endsWith(".mjs"))) {
    const src = fs.readFileSync(new URL(f, SHOP_DIR), "utf8");
    if (/\bmcp\b/.test(src)) assert.doesNotMatch(src, /desk/i, f);
  }
});

// ── 7. T4: limits, grouped e-mails ────────────────────────────────────────────────────────────────────────────
/**
 * T4: the other shop's own outbox (the replies, sent in the background by `flushSoon`) and a flood that skips its own limit. The outbox is settled BEFORE the flood:
 * otherwise a background pass races the flood, one of its replies meets the full limit and is answered « limit » too, an abuse the flood does not see. Which pass
 * sends which reply depends on the millisecond of each `Date.now()` (desk.mjs flushNow: `nextAt > now`), so the race made the count of « limit » flaky.
 */
async function floodAfterReplies() {
  const w = await world();
  const id = await opened(w);
  const t = await one(w.C, id);
  let last;
  for (let i = 0; i < Desk.MSGS_PER_MINUTE; i++) last = await run(w.C, "deskReply", { id: t._row, text: `m${i}` });
  await Desk.settle();
  assert.equal((await one(w.S, id)).inSeq, Desk.MSGS_PER_MINUTE, "the opening message and the 9 replies arrived: the receiving limit of the minute is full");
  // the receiving side: a shop that ignores its own limit gets « limit », and its pairing is suspended after repeated abuse
  let seq = (await one(w.S, id)).inSeq;
  const answers = [];
  for (let i = 1; i <= 30; i++) {
    const r = await DeskNet.send(w.C.ctx, w.c, "desk.msg", { ticketId: id, seq: seq + 1, text: `flood ${i}`, files: [], at: Date.now(), epoch: 0, reopen: false }, { id: `flood${i}x${id}` });
    answers.push(r.code ?? "ok");
    if (r.ok) seq++;
  }
  return { w, last, answers };
}
/** Run `fn` with `Date.now` replaced by `clock`. */
async function clocked(clock, fn) {
  const real = Date.now;
  Date.now = clock;
  try { return await fn(); } finally { Date.now = real; }
}
const FLOOD_ANSWERS = [...Array(Pair.ABUSE_MAX).fill("limit"), ...Array(30 - Pair.ABUSE_MAX).fill("closed")];

test("T4: limits per pairing when sending (a sentence) and when receiving (the fixed answer « limit », counted as abuse); repeated abuse suspends the pairing and makes a task", async () => {
  const T0 = Math.floor(Date.now() / 60_000) * 60_000 + 30_000;
  const { w, last, answers } = await at(T0, floodAfterReplies);
  assert.deepEqual(last, { error: EN.deskErrLimit }, "the opening message counted: the 10th reply of the minute is over");
  assert.deepEqual(errorMessageProblems(EN.deskErrLimit).filter((p) => !/exemple/.test(p)), []);
  assert.deepEqual(answers, FLOOD_ANSWERS, "ABUSE_MAX answers « limit », then the suspended pairing answers « closed »");
  assert.equal((await Pair.getPairing(w.S.ctx, w.s)).state, "suspended");
  assert.equal((await Pair.getPairing(w.S.ctx, w.s)).suspendedBy, "auto");
  assert.equal(await PairAdmin.taskCount(w.S.ctx), 1, "« Pairings to check »");
});

test("T4 (regression): the count of « limit » does not depend on the clock: frozen at the start, in the middle or at the end of a minute, or moving across a minute", async () => {
  const minute = Math.floor(Date.now() / 60_000) * 60_000;
  const clocks = {
    "frozen at :00.000": () => minute,
    "frozen at :30.000": () => minute + 30_000,
    "frozen at :59.999": () => minute + 59_999,
    "1 ms per read, from 5 ms before a minute": ((t) => () => t++)(minute + 60_000 - 5),
    "50 ms per read, from 2 s before a minute": ((t) => () => (t += 50))(minute + 60_000 - 2_000),
  };
  for (const [name, clock] of Object.entries(clocks)) {
    const { w, answers } = await clocked(clock, floodAfterReplies);
    assert.deepEqual(answers, FLOOD_ANSWERS, name);
    assert.equal((await Pair.getPairing(w.S.ctx, w.s)).suspendedBy, "auto", name);
  }
});

test("T4/T9: 200 messages in one ticket make a bounded queue and ONE e-mail, with the ticket number and a link, never the subject nor a word of a message", async () => {
  const w = await world();
  const id = await opened(w, "A private word: margarita");
  await M.flush(w.S.ctx); await M.settle();
  const before = w.S.ctx.calls.mail.length;
  const peer = await peerOf(w.S, w.s);
  const start = Date.now() - (Date.now() % Desk.MAIL_PERIOD_MS) + 2 * Desk.MAIL_PERIOD_MS + 1000;   // one mail period, a fresh hour of the limits (the first message had its own e-mail)
  let accepted = 0, limited = 0;
  for (let i = 0; i < 200; i++) {
    const now = start + i * 6_500;
    const r = await at(now, () => Desk.onMessage(w.S.ctx, peer, { op: "desk.msg", body: { ticketId: id, seq: 2 + accepted, text: `word${i} margarita`, files: [], at: now, epoch: 0, reopen: false } }, now));
    if (r.ok) accepted++; else { assert.deepEqual(r, { ok: false, code: "limit", abuse: true }); limited++; }
  }
  assert.deepEqual([accepted, limited], [Desk.MSGS_PER_HOUR, 200 - Desk.MSGS_PER_HOUR], "a bounded queue: 120 in the hour, the rest refused with « limit »");
  await at(start + 200 * 6_500, async () => { await M.flush(w.S.ctx, Date.now()); await M.settle(); });
  const mails = w.S.ctx.calls.mail.slice(before);
  assert.equal(mails.length, 1, "one e-mail for the ticket and the period");
  const t = await one(w.S, id);
  assert.equal(mails[0].subject, EN.deskMailSubject.replace("{number}", String(t.number)));
  assert.match(mails[0].text, new RegExp(`/admin/instances/inst-${w.S.key}\\?ticket=${t._row}`));
  assert.doesNotMatch(JSON.stringify(mails), /margarita|private word/i);
});

// ── 8. T7, T8: no money, no customer data ─────────────────────────────────────────────────────────────────────
test("T7/T8: a message never moves money nor an order; a text that looks personal gets a warning only; no customer detail in mails, journal, exports or messages", async () => {
  const w = await world({ order: true });
  const orderId = await buy(w);
  const snapshot = async () => JSON.stringify([await NO.listNetOrders(w.C.ctx), await NO.listNetOrders(w.S.ctx), await D.getOrder(w.C.ctx, orderId)].map((x) => JSON.parse(JSON.stringify(x, (k, v) => (k === "_row" ? undefined : v)))));
  const before = await snapshot();
  const c = (await tickets(w.C)).find((t) => t.type === "order");
  for (const text of ["Please refund the customer now", "Cancel the order", "Mark it as shipped and paid"]) await run(w.C, "deskReply", { id: c._row, text });
  await sync(w);
  assert.equal(await snapshot(), before, "nothing changed in any order");
  const warn = await run(w.C, "deskReply", { id: c._row, text: "Write to them at lune.client@example.org" });
  assert.deepEqual(warn, { ok: EN.deskSentPersonal }, "a warning after sending, not a promise of protection");
  assert.equal(Desk.looksPersonal("call +32 470 00 00 00"), true); assert.equal(Desk.looksPersonal("The logo is 2 cm wide"), false);
  assert.doesNotMatch(EN.deskSentPersonal + FR.deskSentPersonal, /protect|safe|sécur|protég/i);
  await sync(w); await M.flush(w.S.ctx); await M.flush(w.C.ctx); await M.settle();
  const surfaces = { journalS: JSON.stringify(w.S.ctx.dumpLog()), journalC: JSON.stringify(w.C.ctx.dumpLog()), mails: JSON.stringify([...w.S.ctx.calls.mail, ...w.C.ctx.calls.mail].filter((m) => /ticket/i.test(m.subject))),
    msgs: JSON.stringify([...w.S.ctx.api.store.dump("deskMsgs"), ...w.C.ctx.api.store.dump("deskMsgs"), ...w.S.ctx.api.store.dump("deskTickets")]), export: JSON.stringify(await X.customerData(w.C.ctx, orderId)) };
  for (const [where, text] of Object.entries(surfaces)) for (const s of SENTINELS) if (where !== "export") assert.ok(!text.includes(s), `${where} carries « ${s} »`);
  assert.ok(!surfaces.export.includes("refund the customer"), "the export of a customer holds no message");
});

// ── 9. T10: rights ────────────────────────────────────────────────────────────────────────────────────────────
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (user, name) => { const d = decideAdminAction(user, "shop", def.adminActions, name); return Boolean(d && "handler" in d); };
test("T10/R35: the messages (problem tickets included) need « handle orders between shops »: owner and Administration yes, Editorial no, a custom role with that one right yes", async () => {
  for (const a of Object.keys(Desk.actions)) {
    assert.equal(def.adminActions[a].right, "network.orders", a);
    assert.equal(may(person("owner"), a), true, `owner ${a}`);
    assert.equal(may(person("admin"), a), true, `Administration ${a}`);
    assert.equal(may(person("editor", ["shop:open"]), a), false, `Editorial ${a}`);
    assert.equal(may(person("none", ["shop:open", "shop:network.orders"]), a), true, `custom role ${a}`);
    assert.equal(may(person("none", ["shop:open", "shop:manage", "shop:network.pair"]), a), false, `managing or pairing is not enough ${a}`);
  }
  assert.equal(manifest.dashboard.tasks.find((t) => t.id === "desk-waiting").right, "network.orders");
  const w = await world();
  const r = await run(w.C, "deskNew", { pairingId: w.c, type: "problem", text: "The parcel arrived torn." });
  assert.ok(r.ok);
  await sync(w);
  const s = (await tickets(w.S))[0];
  w.S.ctx.can = (x) => x === "manage";
  const page = await panel(w.S);
  assert.ok(!page.some((b) => b.type === "heading" && b.text === EN.deskTitle), "no section without the right");
  assert.deepEqual(await panel(w.S, { ticket: s._row }), [{ type: "banner", tone: "warning", text: EN.noRightOrders }, { type: "links", touch: true, items: [{ label: EN.back, href: "?" }] }]);
  assert.deepEqual(await run(w.S, "deskReply", { id: s._row, text: "x" }), { error: EN.noRightOrders });
  w.S.ctx.can = (x) => x === "network.orders";
  assert.ok((await panel(w.S)).some((b) => b.type === "heading" && b.text === EN.deskTitle));
});

// ── 10. T11: erasure at the end of a pairing ──────────────────────────────────────────────────────────────────
test("T11: ending a pairing asks the other shop (signed desk.erase) to erase the messages after the delay; both erase them; the orders stay", async () => {
  const w = await world({ order: true });
  await buy(w);
  const id = await opened(w, "With words only");
  assert.equal((await Pair.endPairing(w.C.ctx, w.c)).ok, true);
  const asked = await Desk.eraseInfo(w.S.ctx, w.s);
  assert.equal(asked.asked, true, "the other shop noted the request");
  assert.equal((await Desk.eraseInfo(w.C.ctx, w.c)).told, true);
  const page = await panel(w.C, { ticket: (await one(w.C, id))._row });
  assert.ok(page.some((b) => b.type === "banner" && b.text.startsWith("The pairing ended. Erasure requested")), "« erasure requested », not guaranteed");
  assert.ok(!page.some((b) => b.action === "deskReply"), "read-only");
  await at(Date.now() + 29 * L.DAY, async () => { await Desk.runRetention(w.C.ctx); await Desk.runRetention(w.S.ctx); });
  assert.ok((await tickets(w.C)).length && (await tickets(w.S)).length, "day 29: nothing yet");
  await at(Date.now() + Desk.ERASE_AFTER_END_MS + L.DAY, async () => { await Desk.runRetention(w.C.ctx); await Desk.runRetention(w.S.ctx); });
  assert.deepEqual([(await tickets(w.C)).length, (await tickets(w.S)).length], [0, 0]);
  assert.deepEqual([w.C.ctx.api.store.dump("deskMsgs").length, w.S.ctx.api.store.dump("deskMsgs").length], [0, 0]);
  assert.equal((await NO.listNetOrders(w.C.ctx)).length, 1, "the network orders are not erased"); assert.equal((await NO.listNetOrders(w.S.ctx)).length, 1);
});

// ── 11. T12: suspension ───────────────────────────────────────────────────────────────────────────────────────
test("T12: a suspended pairing makes tickets read-only, receives nothing, puts waiting messages aside, never sends them again without a click, drops them after the delay", async () => {
  const w = await world();
  const id = await opened(w);
  const t = await one(w.C, id);
  // a message waits (the other shop cannot be reached), then the pairing is suspended
  w.net.down.add("etoile.example.test");
  await run(w.C, "deskReply", { id: t._row, text: "waiting one" });
  await Desk.settle();
  w.net.down.clear();
  await Pair.suspendPairing(w.C.ctx, w.c, true);
  await Desk.flush(w.C.ctx, Date.now() + 2 * 60_000);
  assert.equal(w.C.ctx.api.store.dump("deskOutbox")[0].data.held, true);
  const page = await panel(w.C, { ticket: t._row });
  assert.ok(page.some((b) => b.type === "banner" && b.text === EN.deskReadOnlySuspended));
  assert.ok(!page.some((b) => b.type === "adminForm"));
  assert.deepEqual(await run(w.C, "deskReply", { id: t._row, text: "x" }), { error: EN.deskReadOnlySuspended });
  // what the other shop sends meanwhile is refused (fixed answer), and nothing shows here
  const r = await DeskNet.send(w.S.ctx, w.s, "desk.msg", { ticketId: id, seq: 1, text: "hidden", files: [], at: Date.now(), epoch: 0, reopen: false });
  assert.equal(r.ok, false);
  assert.ok(!(await thread(w.C, id)).some((m) => m.text === "hidden"));
  // resumed: the message put aside does NOT leave by itself
  await Pair.suspendPairing(w.C.ctx, w.c, false);
  await Desk.flush(w.C.ctx, Date.now() + 20 * 60_000);
  assert.equal((await thread(w.S, id)).length, 1, "not replayed without a click");
  const resend = (await panel(w.C, { ticket: t._row })).find((b) => b.action === "deskResend");
  assert.equal(resend.submitLabel, EN.deskResend);
  assert.deepEqual(await run(w.C, "deskResend", { id: t._row }), { ok: EN.deskResent });
  await sync(w, Date.now() + 21 * 60_000);
  assert.deepEqual((await thread(w.S, id)).map((m) => m.text), ["Can the logo be 2 cm wider?", "waiting one"]);
  // dropped after OUTBOX_MAX_AGE_MS
  w.net.down.add("etoile.example.test");
  await run(w.C, "deskReply", { id: t._row, text: "too late" });
  await Desk.settle();
  await Desk.flush(w.C.ctx, Date.now() + Desk.OUTBOX_MAX_AGE_MS + L.DAY);
  assert.equal(w.C.ctx.api.store.dump("deskOutbox").length, 0);
  assert.equal((await thread(w.C, id)).find((m) => m.text === "too late").sent, "dropped");
});

// ── 12. T13, T14, T15 ─────────────────────────────────────────────────────────────────────────────────────────
test("T13: the journal keeps ticket ids, seq, sizes and kinds only", async () => {
  const w = await world();
  const id = await opened(w, "A word nobody logs: margarita");
  await run(w.S, "deskReply", { id: (await one(w.S, id))._row, text: "margarita again" });
  await sync(w);
  const lines = [...w.S.ctx.dumpLog(), ...w.C.ctx.dumpLog()].filter((l) => l.action.startsWith("shop.desk"));
  assert.ok(lines.length >= 4);
  for (const l of lines) {
    for (const [k, v] of Object.entries(l.data ?? {})) { assert.ok(["ticket", "seq", "size", "type", "state", "count", "tickets"].includes(k), k); assert.match(String(v), /^[A-Za-z0-9_-]+$/); }
    assert.ok(manifest.logEvents.some((e) => e.key === l.action), l.action);
  }
  assert.doesNotMatch(JSON.stringify(lines), /margarita/);
});

test("T14: the live search runs on the server over this shop's subjects and messages, with plain words (never a regular expression), bounded", async () => {
  const w = await world();
  await opened(w, "The sleeve print is blurry");
  await opened(w, "New colour for the mug");
  const s = await panel(w.S, { [Desk.SEARCH_PARAM]: "SLEEVE" });
  const table = s.find((b) => b.type === "table" && b.columns.includes(EN.deskColTicket));
  assert.equal(table.searchable, "server"); assert.equal(table.searchParam, Desk.SEARCH_PARAM);
  assert.equal(table.rows.length, 1);
  assert.equal((await panel(w.S, { [Desk.SEARCH_PARAM]: "(.*" })).find((b) => b.columns?.includes(EN.deskColTicket)).rows.length, 0, "a regular expression is read as plain text");
  assert.equal((await panel(w.S, { [Desk.SEARCH_PARAM]: "colour mug" })).find((b) => b.columns?.includes(EN.deskColTicket)).rows.length, 1, "every word");
  assert.equal(Desk.matches({}, ["abc"], `abc${"x".repeat(200)}`), false, "bounded to SEARCH_MAX: the query is cut, not run in full");
  assert.doesNotMatch(fs.readFileSync(new URL("desk.mjs", SHOP_DIR), "utf8"), /new RegExp/);
  assert.deepEqual(table.filters, [{ column: 3 }], "ONE row of filters, on the state (N8b, R30: never two rows of « All »); the kind is a pill and is searched");
});

test("T15: open « design » tickets per pairing are bounded, when sending and when receiving", async () => {
  const w = await world();
  for (let i = 0; i < Desk.OPEN_DESIGN_MAX; i++) {
    const r = await run(w.C, "deskNew", { pairingId: w.c, type: "design", text: `design ${i}` });
    assert.ok(r.ok, JSON.stringify(r));
  }
  assert.deepEqual(await run(w.C, "deskNew", { pairingId: w.c, type: "design", text: "one too many" }), { error: EN.deskErrTooManyOpen });
  await sync(w);
  assert.equal((await tickets(w.S)).length, Desk.OPEN_DESIGN_MAX);
  const r = await Desk.onMessage(w.S.ctx, await peerOf(w.S, w.s), { op: "desk.open", body: { ticketId: "zzzzzzzzzzzz", type: "design", subject: "x", orderId: "", linkedTo: "", createdAt: Date.now(), first: { ticketId: "zzzzzzzzzzzz", seq: 1, text: "x", files: [], at: Date.now(), epoch: 0, reopen: false } } });
  assert.deepEqual(r, { ok: false, code: "limit", abuse: true });
});

// ── 13. Screens and texts ─────────────────────────────────────────────────────────────────────────────────────
test("screens: the section (one table, pills coloured AND written, filters), « New message » in one field and one click, the ticket page; the kit's checks in both languages", async () => {
  for (const locale of ["en", "fr"]) {
    const T = locale === "fr" ? FR : EN;
    const w = await world({ locale });
    const before = await panel(w.C);
    const head = before.findIndex((b) => b.type === "heading" && b.text === T.deskTitle);
    assert.ok(head >= 0);
    assert.equal(before[head + 2].empty, T.deskEmpty, "the empty state says what to do");
    const dlg = (await panel(w.C, { newmsg: "1" })).find((b) => b.action === "deskNew");
    assert.equal(dlg.presentation, "dialog");
    const visible = dlg.fields.filter((f) => f.kind !== "hidden" && !f.folded);
    assert.deepEqual(visible.map((f) => f.name), ["type", "text"], "one shop: no choice; the kind has a value: one field to fill");
    assert.ok(visible.find((f) => f.name === "text").example);
    const id = await opened(w);
    await run(w.C, "deskNew", { pairingId: w.c, type: "problem", text: "The parcel arrived torn." });
    await sync(w);
    const page = await panel(w.S);
    const table = page.find((b) => b.type === "table" && b.columns.includes(T.deskColTicket));
    assert.equal(table.rows.length, 2);
    for (const r of table.rows) { assert.ok(r[2].badge && r[2].text); assert.ok(r[3].badge && r[3].text); }
    assert.equal(table.rowActions[0].href, "?ticket={id}");
    for (const q of [{}, { newmsg: "1" }]) assert.deepEqual(problems(await panel(w.C, q)), [], `${locale} ${JSON.stringify(q)}`);
    assert.deepEqual(problems(page), [], `${locale} main`);
    const s = await one(w.S, id);
    assert.deepEqual(problems(await panel(w.S, { ticket: s._row })), [], `${locale} ticket`);
    await run(w.C, "deskResolve", { id: (await one(w.C, id))._row }); await sync(w);
    assert.deepEqual(problems(await panel(w.S, { ticket: s._row, close: "1" })), [], `${locale} close`);
    const forms = (await panel(w.S, { ticket: s._row })).filter((b) => b.type === "adminForm" && b.presentation !== "dialog");
    assert.equal(forms.filter((f) => f.submitStyle !== "secondary").length, 1, "one main button");
  }
});

const DESK_KEYS = Object.keys(EN).filter((k) => k.startsWith("desk") || k === "netHoldHelp");
const DESK_LABELS = ["deskTitle", "deskNew", "deskColTicket", "deskColShop", "deskColType", "deskColState", "deskColFrom", "deskColMessage", "deskFShop", "deskFType", "deskFText", "deskFSubject", "deskFOrder", "deskFReply", "deskSend", "deskResolve", "deskClose", "deskResend", "deskReplyNew"];
test("texts: both languages with the same {variables}; labels short; sentences short, polite, no code word, no hedge, no business or legal word", () => {
  assert.ok(DESK_KEYS.length >= 60, String(DESK_KEYS.length));
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of DESK_KEYS) { assert.ok(EN[k] && FR[k], k); assert.equal(vars(FR[k]), vars(EN[k]), k); }
  for (const [lang, l] of [["en", EN], ["fr", FR]]) {
    for (const k of DESK_LABELS) { assert.ok(l[k].length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); }
    for (const k of ["deskNoContact", "netHoldHelp"]) assert.ok(l[k].length <= 60, `${lang} ${k}: a help is one short line`);
    for (const k of DESK_KEYS.filter((x) => !DESK_LABELS.includes(x) && x !== "deskMailBody")) assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
    for (const k of DESK_KEYS) {
      assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`);
      assert.ok(!/!(?!\w)/.test(l[k]), `${lang} ${k}`);
      assert.ok(!/[€$£]|commission|profit|bénéfice|legal|juridique|\bloi\b|\blaw\b|contract|contrat|quote|devis|signature|token|jeton/i.test(l[k]), `${lang} ${k}`);
      assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
      for (const sentence of l[k].split(/(?<=\.)\s+/)) assert.ok(sentence.split(/\s+/).length <= 20, `${lang} ${k}: ${sentence}`);
    }
  }
  for (const k of DESK_KEYS) assert.ok(!/\bveuillez\b|\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b/i.test(FR[k]), k);
  const src = fs.readFileSync(new URL("desk.mjs", SHOP_DIR), "utf8");
  for (const m of src.matchAll(/ctx\.t\(\s*"([A-Za-z_]+)"/g)) assert.ok(EN[m[1]] && FR[m[1]], m[1]);
  for (const m of src.matchAll(/"(desk(?:Err|State_|Type_)?[A-Za-z_]*)"/g)) if (/^desk[A-Z]/.test(m[1]) && !Object.keys(Desk.actions).includes(m[1]) && !["deskTickets", "deskMsgs", "deskOutbox", "deskRate", "deskErase", "deskCounter"].includes(m[1])) assert.ok(EN[m[1]], m[1]);
  for (const s of Desk.SHOWN) assert.ok(EN[`deskState_${s}`] && FR[`deskState_${s}`], s);
  for (const t of Desk.TYPES) assert.ok(EN[`deskType_${t}`] && FR[`deskType_${t}`], t);
});

// ── 14. N6 review: erasure on the workshop ────────────────────────────────────────────────────────────────────
test("N6 R1: the workshop erases the name and address 90 days after the order arrived whatever its state; a dispute hold delays it and ends by itself", async () => {
  assert.equal(NO.NET_MAX_KEEP_MS, 90 * L.DAY); assert.equal(NO.DISPUTE_HOLD_MS, 90 * L.DAY);
  const w = await world({ order: true });
  await buy(w); await buy(w);
  const [a, b] = await NO.listNetOrders(w.S.ctx);
  assert.equal((await NO.accept(w.S.ctx, a)).ok, true);   // in progress (accepted, never shipped), never ends
  const t0 = Date.now();
  await NO.setHold(w.S.ctx, b, true, t0 + 60 * L.DAY);   // put on later: it ends 150 days after the order arrived
  await at(t0 + 89 * L.DAY, () => NO.runRetention(w.S.ctx));
  assert.ok((await NO.listNetOrders(w.S.ctx)).every((x) => x.delivery.name === "Camille Sentinelle"), "day 89: nothing yet");
  await at(t0 + 91 * L.DAY, () => NO.runRetention(w.S.ctx));
  const after = new Map((await NO.listNetOrders(w.S.ctx)).map((x) => [x.id, x]));
  assert.equal(after.get(a.id).delivery.name, "", "an order in progress: erased after 90 days");
  assert.equal(after.get(b.id).delivery.name, "Camille Sentinelle", "kept for a dispute");
  assert.equal(NO.holdActive(after.get(b.id), t0 + 91 * L.DAY), true);
  await at(t0 + 60 * L.DAY + NO.DISPUTE_HOLD_MS + L.DAY, () => NO.runRetention(w.S.ctx));
  assert.equal((await NO.listNetOrders(w.S.ctx)).find((x) => x.id === b.id).delivery.name, "", "the hold ended by itself");
});

test("N6 R2: the shop that sold erases its customer's details; it relays a signed erase.request; the workshop erases name and address and sends its receipt", async () => {
  const w = await world({ order: true });
  const orderId = await buy(w);
  const [sx] = await NO.listNetOrders(w.S.ctx);
  await approvedAndDelivered(w);
  await NO.flush(w.S.ctx); await NO.settle();
  await O.setState(w.C.ctx, orderId, "preparing"); await O.setState(w.C.ctx, orderId, "shipped"); await O.setState(w.C.ctx, orderId, "delivered");
  const r = await Ret.erase(w.C.ctx, orderId, { manual: true });
  assert.equal(r.erased, true, JSON.stringify(r));
  await NO.settle(); await NO.flush(w.C.ctx); await NO.settle(); await NO.flush(w.S.ctx); await NO.settle();
  const s = (await NO.listNetOrders(w.S.ctx))[0];
  assert.deepEqual([s.delivery.name, s.delivery.address], ["", ""]);
  assert.ok((await NO.listNetOrders(w.C.ctx))[0].workshopErasedAt, "the receipt came back");
  assert.ok(w.net.sent.some((m) => m.body?.op === "erase.request"));
});

// ── 14b. Privacy: closed tickets, order tickets ───────────────────────────────────────────────────────────────
test("privacy: a closed ticket is erased CLOSED_KEEP_MS (180 days) after it was closed; an open one stays", async () => {
  assert.equal(Desk.CLOSED_KEEP_MS, 180 * L.DAY);
  const w = await world();
  const id = await opened(w), keep = await opened(w, "Another one");
  await run(w.C, "deskResolve", { id: (await one(w.C, id))._row }); await sync(w);
  const s = await one(w.S, id);
  assert.ok((await Desk.setState(w.S.ctx, s, "closed")).ok); await sync(w);
  assert.equal((await one(w.C, id)).state, "closed");
  const t0 = Date.now();
  await at(t0 + 179 * L.DAY, async () => { await Desk.runRetention(w.C.ctx); await Desk.runRetention(w.S.ctx); });
  assert.ok((await one(w.C, id)) && (await one(w.S, id)), "day 179: still there");
  await at(t0 + 181 * L.DAY, async () => { await Desk.runRetention(w.C.ctx); await Desk.runRetention(w.S.ctx); });
  for (const x of [w.C, w.S]) {
    assert.equal(await one(x, id), undefined, "ticket erased");
    assert.ok(!x.ctx.api.store.dump("deskMsgs").some((m) => m.data?.ticketId === id || m.ticketId === id), "its messages too");
  }
  assert.ok(await one(w.C, keep) && await one(w.S, keep), "an open ticket is not erased");
});

test("privacy: the messages of an ORDER ticket go with the order's customer details: at the shop that sold (signed relay to the workshop) and at the workshop (signed relay back)", async () => {
  for (const origin of ["client", "workshop"]) {
    const w = await world({ order: true });
    const orderId = await buy(w);
    const [ct] = (await tickets(w.C)).filter((t) => t.type === "order"), [st] = (await tickets(w.S)).filter((t) => t.type === "order");
    assert.ok(ct && st && ct.id === st.id);
    await run(w.C, "deskReply", { id: ct._row, text: "Please ship it soon" }); await sync(w);
    await run(w.S, "deskReply", { id: st._row, text: "On it" }); await sync(w);
    assert.equal((await thread(w.C, ct.id)).length, 2); assert.equal((await thread(w.S, ct.id)).length, 2);
    const sentBefore = w.net.sent.length;
    if (origin === "client") {
      const [sx] = await NO.listNetOrders(w.S.ctx);
      await approvedAndDelivered(w);
      await NO.flush(w.S.ctx); await NO.settle();
      await O.setState(w.C.ctx, orderId, "preparing"); await O.setState(w.C.ctx, orderId, "shipped"); await O.setState(w.C.ctx, orderId, "delivered");
      assert.equal((await Ret.erase(w.C.ctx, orderId, { manual: true })).erased, true);
      assert.equal((await thread(w.C, ct.id)).length, 0, "erased at once where the details went");
      await NO.settle(); await sync(w); await NO.flush(w.C.ctx); await NO.settle(); await NO.flush(w.S.ctx); await NO.settle();
    } else {
      const t0 = Date.now();
      await at(t0 + 91 * L.DAY, () => NO.runRetention(w.S.ctx));
      assert.equal((await thread(w.S, ct.id)).length, 0, "erased at once where the details went");
      await at(t0 + 91 * L.DAY, () => sync(w));
    }
    assert.ok(w.net.sent.slice(sentBefore).some((m) => m.body?.op === "desk.erase" || JSON.stringify(m.body ?? "").includes("desk.erase") || m.url.includes("desk")), `${origin}: a signed message reached the other shop`);
    for (const x of [w.C, w.S]) {
      assert.equal((await thread(x, ct.id)).length, 0, `${origin}: erased on both shops`);
      const t = await one(x, ct.id);
      assert.ok(t && t.textErasedAt, "the ticket stays, its words do not");
      assert.equal((await panel(x, { ticket: t._row })).find((b) => b.type === "table").empty, EN.deskTextErased);
    }
  }
});

test("privacy: the signed erase for one ticket only erases an ORDER ticket of that pairing; the pairing-end erase keeps working", async () => {
  const w = await world();
  const id = await opened(w);
  const peer = await peerOf(w.S, w.s);
  assert.deepEqual(await Desk.onMessage(w.S.ctx, peer, { op: "desk.erase", body: { ticketId: id } }), { ok: false, code: "refused", abuse: true });
  assert.deepEqual(await Desk.onMessage(w.S.ctx, peer, { op: "desk.erase", body: { ticketId: "../x" } }), { ok: false, code: "refused", abuse: true });
  assert.equal((await thread(w.S, id)).length, 1, "a design ticket is untouched");
  assert.equal((await Desk.onMessage(w.S.ctx, peer, { op: "desk.erase", body: { ticketId: "onothing12345" } })).ok, true, "an unknown order ticket: nothing to do");
  assert.equal((await Desk.onMessage(w.S.ctx, peer, { op: "desk.erase", body: { after: Date.now() } })).ok, true);
});

// ── 15. Mutations ─────────────────────────────────────────────────────────────────────────────────────────────
async function mutant(file, pairs) {
  const here = new URL(SHOP_DIR).pathname;
  const sources = moduleSources(here, file);
  for (const [from, to] of pairs) { const at = holderOf(sources, file, from); let src = sources[at]; assert.ok(src.includes(from), `the mutation applies: ${from.slice(0, 60)}`); src = src.replace(from, to); sources[at] = src; }
  const dir = makeTempDir("desk-mutant-");
  try {
    const f = writeCopies(sources, file, here, dir);
    return await import(pathToFileURL(f).href);
  } finally { removeTempDir(dir); }
}
const restore = () => DeskNet.registerReceiver({ onMessage: Desk.onMessage, beforeEnd: Desk.beforeEnd });
test("mutation: without the check of `seq`, a message after a gap is kept out of order", async () => {
  const w = await world();
  const id = await opened(w);
  const peer = await peerOf(w.S, w.s);
  const body = { ticketId: id, seq: 5, text: "fifth", files: [], at: Date.now(), epoch: 0, reopen: false };
  assert.equal((await Desk.onMessage(w.S.ctx, peer, { op: "desk.msg", body })).body.need, 2, "the real file asks for what is missing");
  const Mut = await mutant("desk.mjs", [["if (b.seq > Number(t.inSeq) + 1) return { ok: true, body: { ticketId: t.id, need: Number(t.inSeq) + 1 } };", ""], ["if (b.seq !== Number(x.inSeq) + 1) return null;", ""]]);
  restore();
  const r = await Mut.onMessage(w.S.ctx, peer, { op: "desk.msg", body });
  assert.equal(r.ok, true);
  assert.ok((await thread(w.S, id)).some((m) => m.text === "fifth"), "the mutant keeps it with a hole before it");
});
test("mutation: a message allowed to replace an earlier one changes the other shop's words", async () => {
  const w = await world();
  const id = await opened(w);
  const peer = await peerOf(w.S, w.s);
  const body = { ticketId: id, seq: 1, text: "rewritten", files: [], at: Date.now(), epoch: 0, reopen: false };
  assert.deepEqual((await Desk.onMessage(w.S.ctx, peer, { op: "desk.msg", body })).body, { ticketId: id, inSeq: 1 });
  assert.equal((await thread(w.S, id))[0].text, "Can the logo be 2 cm wider?", "the real file: append-only");
  const Mut = await mutant("desk.mjs", [
    ["if (b.seq <= Number(t.inSeq)) return { ok: true, body: { ticketId: t.id, inSeq: t.inSeq } };", "if (b.seq <= Number(t.inSeq)) { for (const m of await messagesOf(ctx, t)) if (m.from === \"peer\" && m.seq === b.seq) await ctx.api.store.update(m._row, { ...m, _row: undefined, text: b.text }); return { ok: true, body: { ticketId: t.id, inSeq: t.inSeq } }; }"],
  ]);
  restore();
  await Mut.onMessage(w.S.ctx, peer, { op: "desk.msg", body });
  assert.equal((await thread(w.S, id))[0].text, "rewritten", "the mutant lets the other shop rewrite its message");
});
