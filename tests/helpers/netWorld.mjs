// Test helper for the shop network (N11, end-to-end): two simulated shops, the workshop « etoile_nord » and the shop that sells « lune_douce », each a fake
// context with its own store, linked by a fake `ctx.api.net` that calls the other shop's REAL routes and serves the files sent to each site. Everything a person
// does goes through the module's own screens and actions (the tab « Workshop », « Paired shops », « Create a product with a workshop », the order windows),
// never through a shortcut, so that a test reads the path a person walks. Every name, address and amount is invented.
//
//  - `world({ mode, locale })`: the whole set-up through the screens; mode "invoice" (the real module shop-settle-invoice) or "paylink" (the real module
//    shop-settle-paylink with a fake payment module in test mode). → { S, C, s, c, cid, visual, net, control, steps }
//  - `buy(w)`, `sync(w)`, `latest(shop, role)`, `at(ms, fn)` (a fake clock for both shops), `panel`, `run`, `qs`, `problems`.
//  - `surfacesOf(...)`, `secretsOf(ctx)`: what the sentinel tests read.
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { plugInvoice, plugPaylink, fakeProvider } from "./settlement.mjs";
import { fakeCtx } from "./fakeCtx.mjs";
import { memStore } from "./contactsStore.mjs";
import { fakeResolver, PUBLIC_V4, PUBLIC_V6 } from "./fakeResolver.mjs";
import { SELLER, openShop, TERMS_ID } from "./shopOpen.mjs";
import { adminPageErgonomicsProblems } from "./ergonomics.mjs";
import { designValidated } from "./netDesign.mjs";

const SHOP_DIR = new URL("../../modules/shop/", import.meta.url);
const readJ = (f) => JSON.parse(fs.readFileSync(new URL(f, SHOP_DIR), "utf8"));
export const MANIFEST = readJ("module.json"), EN = readJ("locales/en.json"), FR = readJ("locales/fr.json");
export const Pair = await import("../../modules/shop/pairing.mjs");
export const PA = await import("../../modules/shop/pairadmin.mjs");
export const Addr = await import("../../modules/shop/netaddr.mjs");
export const D = await import("../../modules/shop/data.mjs");
export const C_ = await import("../../modules/shop/cart.mjs");
export const O = await import("../../modules/shop/orders.mjs");
export const NO = await import("../../modules/shop/netorder.mjs");
export const L = await import("../../modules/shop/lib.mjs");
export const ROUTES = (await import("../../modules/shop/routes.mjs")).default;
export const def = (await import("../../modules/shop/index.mjs")).default;

export const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6 };
Addr.hooks.resolve = fakeResolver(HOSTS);
/** The workshop's template: a file a person of the workshop sent to the workshop's site. */
export const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";
export const SHIPPING = { mode: "zones", homeCountry: "BE", prices: { home: 500, europe: 1000, world: null }, taxRate: 0, flat: 0, pickupInfo: "" };
/** The workshop's price: an odd number, looked for where a cost must never be (« 13.37 » = 1337 cents). */
export const WORKSHOP_PRICE = "13.37", WORKSHOP_CENTS = 1337;
/** The customer: invented. The phone is given at the checkout although the shop never asks it: it must be found nowhere. */
export const CUSTOMER = { firstName: "Camille", lastName: "Sentinelle", email: "camille.sentinelle@example.org", phone: "+32 470 99 88 77", address: "7 Rue Imaginaire, 1000 Bruxelles", country: "BE" };
export const CUSTOMER_SENTINELS = ["Sentinelle", "Rue Imaginaire", "camille.sentinelle", "470 99 88 77"];
export const PAGE_SECRET = "PAGESECRETq9";
const PNG_TEXT = `�PNG\r\n\u001a\n${"x".repeat(200)}`;
export const art = () => `/uploads/${crypto.randomUUID()}.png`;

let n = 0;
/** One shop. `workshop`: it will make products for others (its settlement mode module is plugged). */
export function shop(name, host, { workshop = false, mode = "invoice", settings = {}, uploads = [], locale = "en" } = {}) {
  const key = `e2e${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", basePath: "shop", settings: { singleServer: true, ...settings }, siteUrl: `https://${host}`, permissions: MANIFEST.permissions, logEvents: MANIFEST.logEvents, messages: locale === "fr" ? FR : EN, locale, defaultLocale: "en", locales: ["en", "fr"], mailConfigured: true, uploads });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }, { collection: "config", key: "shipping", data: SHIPPING }]);
  ctx.instance.id = `inst-${key}`;
  ctx.can = () => true;
  const s = { name, ctx, key, host };
  if (workshop && mode === "invoice") s.inv = plugInvoice(ctx);
  if (workshop && mode === "paylink") { s.prov = fakeProvider({ secret: PAGE_SECRET }); s.pl = plugPaylink(ctx, s.prov); }
  return s;
}
/** The fake network: the other shop's real routes, the files of each site (`net.files`: host → path → { type, text }); every request is noted in `net.sent`. */
export function link(shops, net) {
  const byHost = new Map(shops.map((s) => [s.host, s]));
  for (const s of shops) {
    s.ctx.api.net = {
      request: async ({ url, method = "GET", body, maxBytes = 2 * 1024 * 1024 }) => {
        const u = new URL(url), target = byHost.get(u.host);
        net.sent.push({ from: s.host, url, body, at: Date.now() });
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
        net.answers.push({ to: s.host, url, status: res.status, text });
        return { ok: true, status: res.status, headers: Object.fromEntries(res.headers), ...(json === undefined ? { text } : { json }) };
      },
    };
  }
}
export const panel = (s, query = {}) => def.adminPanel(s.ctx, { query });
export const run = (s, name, values = {}) => def.adminActions[name].run(s.ctx, values);
export const qs = (href) => Object.fromEntries(new URLSearchParams(String(href).replace(/^\?/, "")));
export const problems = (blocks) => adminPageErgonomicsProblems(blocks).map((p) => `${p.rule} ${p.message}`);
export const form = (blocks, action) => blocks.find((b) => b.type === "adminForm" && b.action === action);
export const visible = (f) => f.fields.filter((x) => x.kind !== "hidden" && !x.folded);
/** Run `fn` with the clock of both shops moved (the signed messages carry this time, so both sides read the same one). */
export async function at(ms, fn) {
  const real = Date.now;
  Date.now = () => ms;
  try { return await fn(); } finally { Date.now = real; }
}

/** The workshop turns its mode on and writes its terms, then offers one product: both through the tab « Workshop » and the product's window. → the product id */
export async function setUpWorkshop(S, { mode }) {
  const tab = await panel(S, { tab: "workshop", workshop: "1" });
  const win = form(tab, "saveWorkshop");
  assert.ok(win, "the window of the workshop");
  const values = Object.fromEntries(win.fields.map((f) => [f.name, f.value]));
  assert.deepEqual(await run(S, "saveWorkshop", { ...values, enabled: "on", settlementModes: mode }), { ok: S.ctx.t("saved") });
  const r = D.normaliseProduct({ title: "Tote", price: WORKSHOP_PRICE, stockMode: "unlimited", published: "on" });
  const pid = await S.ctx.api.store.add("products", r.value);
  const dlg = form(await panel(S, { supplier: pid }), "saveSupplierProduct");
  assert.ok(dlg, "the window « For other shops » of the product");
  assert.deepEqual(await run(S, "saveSupplierProduct", { id: pid, offered: "on", template: JSON.stringify([{ src: TPL }]), zone: "10, 10, 80, 80", material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" }), { ok: S.ctx.t("saved") });
  return pid;
}
/**
 * Pair through the screens: the workshop invites; the shop that sells pastes the link, READS the terms (they are on the page before the one button), asks; its tab
 * shows the control number; the workshop TYPES that number. → { s, c, control, termsBeforeButton }
 */
export async function pairViaScreens(S, C) {
  const inv = await run(S, "netInvite");
  const { link: invite } = PA.stashGet(S.ctx, "invite", qs(inv.redirect).invite);
  const pre = await run(C, "netPreview", { link: invite });
  const token = qs(pre.redirect).join;
  const page = await PA.pairingBlocks(C.ctx, qs(pre.redirect));
  const terms = page.findIndex((b) => b.type === "table" && !b.searchable), ask = page.findIndex((b) => b.type === "adminForm" && b.action === "netJoin");
  const termsBeforeButton = terms >= 0 && ask > terms;
  assert.equal((await Pair.listPairings(C.ctx)).length, 0, "reading the terms stores nothing");
  assert.equal((await run(C, "netJoin", { token })).redirect, PA.HERE);
  // the number to give: only on the tab of the shop that asked, never on the workshop's
  const shown = (await PA.pairingBlocks(C.ctx, {})).map((b) => b.text ?? "").join(" ");
  const control = /\*\*(\d{6})\*\*/.exec(shown)?.[1];
  assert.ok(control, "the shop that asked shows the control number");
  assert.ok(!JSON.stringify(await PA.pairingBlocks(S.ctx, {})).includes(control), "the workshop never shows it (F2)");
  const [sp] = (await Pair.listPairings(S.ctx)).filter((p) => p.state === "pending");
  assert.equal((await run(S, "netApprove", { id: sp.id, control: `${control.slice(0, 3)} ${control.slice(3)}` })).ok, S.ctx.t("netApproved"));
  const [cp] = await Pair.listPairings(C.ctx);
  assert.deepEqual([sp && (await Pair.getPairing(S.ctx, sp.id)).state, cp.state], ["paired", "paired"]);
  return { s: sp.id, c: cp.id, control, termsBeforeButton };
}
/**
 * The shop that sells creates a product from the workshop's catalogue (the visual and the price; the declaration), sends its design, the workshop validates it,
 * then the product goes on sale. → { cid, shown }
 */
export async function makeViaCatalogue(C, visual, S) {
  const list = await panel(C, { make: "1" });
  const win = form(await panel(C, qs(list.find((b) => b.type === "table").rowActions[0].href.replace("{id}", "0"))), "makeProduct");
  const shown = visible(win).filter((f) => f.kind !== "switch").map((f) => f.name);
  const values = Object.fromEntries(win.fields.map((f) => [f.name, f.value]));
  const made = await run(C, "makeProduct", { ...values, visual: JSON.stringify([{ src: visual }]), rights: "on", price: "80.00" });
  assert.equal(made.ok, C.ctx.t("makeCreated"), JSON.stringify(made));
  const cid = qs(made.redirect).preview;
  assert.ok((await run(C, "setPublished", { id: cid, enabled: "1" })).error, "never on sale before the workshop validated its design");
  await designValidated(S, C, cid);
  assert.ok((await run(C, "setPublished", { id: cid, enabled: "1" })).ok);
  return { cid, shown };
}
/** The whole set-up through the screens. */
export async function world({ mode = "invoice", locale = "en" } = {}) {
  const visual = art();
  const net = { sent: [], answers: [], files: new Map([["lune.example.test", new Map([[visual, { type: "image/png", text: PNG_TEXT }]])]]) };
  const S = shop("etoile_nord", "etoile.example.test", { workshop: true, mode, uploads: [TPL], locale });
  const C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: "1.00 + 10 %" }, uploads: [visual], locale });
  link([S, C], net);
  const steps = {};
  steps.pid = await setUpWorkshop(S, { mode });
  const paired = await pairViaScreens(S, C);
  openShop(C.ctx, { seller: false });
  const made = await makeViaCatalogue(C, visual, S);
  Object.assign(steps, { termsBeforeButton: paired.termsBeforeButton, makeFields: made.shown });
  return { S, C, s: paired.s, c: paired.c, control: paired.control, cid: made.cid, visual, net, steps };
}
/** A customer buys (test mode) and the payment is confirmed. → the customer order id */
export async function buy(w, qty = 1) {
  const add = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty });
  assert.equal(add.ok, true, add.reason);
  const placed = await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID });
  assert.equal(placed.ok, true, JSON.stringify(placed.errors ?? placed.reason));
  assert.equal((await O.markPaid(w.C.ctx, placed.orderId, { eventId: `test:${placed.orderId}` })).state, "paid");
  await NO.settle();
  w.track = placed.token;
  return placed.orderId;
}
/** Every outbox of both shops, twice (an answer may queue a message). */
export async function sync(w) { for (let i = 0; i < 2; i++) { await NO.settle(); await NO.flush(w.C.ctx); await NO.flush(w.S.ctx); await NO.settle(); } }
export const latest = async (s, role) => (await NO.listNetOrders(s.ctx)).filter((x) => x.role === role).sort((a, b) => b.createdAt - a.createdAt || (b._row > a._row ? 1 : -1))[0];
/** The values of every sealed secret of a shop (its private key, its instance secret). */
export async function secretsOf(ctx) {
  const out = [];
  for (const name of await ctx.api.secrets.names()) { const v = await ctx.api.secrets.get(name); if (v) out.push(v); }
  return out;
}
/** A 6-digit number as a word of its own (never inside a longer number such as a time). */
export const hasNumber = (text, digits) => new RegExp(`(?<!\\d)${digits}(?!\\d)`).test(text);
