// Shop (beta): SEVERAL workshops for one shop that sells (T-082). The Products table of the shop says where each product comes from (a written and coloured pill,
// a quick filter with its counts, the live search covers it); the list « Create a product with a workshop » shows a workshop column and its filter only when two
// workshops or more are ready, flags a workshop that does not answer without hiding the others, and leaves out a suspended one; each product keeps its own design.
// Four simulated shops (the workshops « etoile_nord », « aurore_brune », « brume_claire », the shop that sells « lune_douce »), each a fake context with its own
// store, linked by a fake `ctx.api.net` that calls the other shops' real routes. Every name, address and amount is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { plugInvoice } from "./helpers/settlement.mjs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { fakeResolver, PUBLIC_V4, PUBLIC_V6 } from "./helpers/fakeResolver.mjs";
import { SELLER, openShop } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems, labelProblems } from "./helpers/ergonomics.mjs";
import { designValidated, shopDesign, workshopDesign, submitted } from "./helpers/netDesign.mjs";

const Pair = await import("../modules/shop/pairing.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const D = await import("../modules/shop/data.mjs");
const ND = await import("../modules/shop/netdesign.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const def = (await import("../modules/shop/index.mjs")).default;
const SHOP_DIR = new URL("../modules/shop/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, SHOP_DIR), "utf8"));
const manifest = read("module.json"), EN = read("locales/en.json"), FR = read("locales/fr.json");

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "aurore.example.test": PUBLIC_V4, "brume.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6 };
Addr.hooks.resolve = fakeResolver(HOSTS);
const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";
const SHIPPING = { mode: "zones", homeCountry: "BE", prices: { home: 500, europe: 1000, world: null }, taxRate: 0, flat: 0, pickupInfo: "" };
const PNG_TEXT = `�PNG\r\n\u001a\n${"x".repeat(200)}`;
const LEAK = "SECRET_STACK_TRACE at internal.js:42";

let n = 0;
function shop(name, host, { supplier = false, settings = {}, uploads = [], locale = "en" } = {}) {
  const key = `mw${++n}`;
  const ctx = fakeCtx({ key, moduleId: "shop", basePath: "shop", settings: { singleServer: true, ...settings }, siteUrl: `https://${host}`, permissions: manifest.permissions, logEvents: manifest.logEvents, messages: locale === "fr" ? FR : EN, locale, defaultLocale: "en", locales: ["en", "fr"], mailConfigured: true, uploads });
  ctx.api.store = memStore({ start: Date.now() - 3_600_000 });
  ctx.api.store.seed([{ collection: "config", key: "seller", data: { ...SELLER, name } }, { collection: "config", key: "shipping", data: SHIPPING }]);
  if (supplier) { ctx.api.store.seed([{ collection: "config", key: "supplier", data: { enabled: true } }, { collection: "config", key: "supplierTerms", data: TERMS }]); plugInvoice(ctx); }
  ctx.instance.id = `inst-${key}`;
  ctx.can = () => true;
  return { name, ctx, key, host };
}
/** `net.down`: hosts that do not answer; `net.broken`: hosts that answer an error page with a raw text (never shown). */
function link(shops, net) {
  const byHost = new Map(shops.map((s) => [s.host, s]));
  for (const s of shops) {
    s.ctx.api.net = {
      request: async ({ url, method = "GET", body }) => {
        const u = new URL(url), target = byHost.get(u.host);
        if (net.down.has(u.host)) return { ok: false, error: "timeout" };
        if (net.broken.has(u.host)) return { ok: true, status: 500, headers: { "content-type": "text/plain" }, text: LEAK };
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
const cellText = (c) => (typeof c === "string" ? c : c?.text ?? "");

/** Pair `S` (a workshop) with `C` (the shop that sells) and give `S` one product offered to the network. → the pairing id on `C` */
async function pairWith(S, C, title) {
  const inv = await Pair.createInvite(S.ctx);
  const req = await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  assert.equal(req.ok, true, req.reason);
  const pending = (await Pair.listPairings(S.ctx)).find((p) => p.state === "pending" && p.peerId === req.pairing);
  assert.equal((await Pair.approvePairing(S.ctx, pending.id, { control: req.control })).ok, true);
  const r = D.normaliseProduct({ title, price: "40.00", stockMode: "unlimited", published: "on" });
  await S.ctx.api.store.add("products", { ...r.value, supplier: { offered: true, templateUrl: TPL, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: `Atelier ${title}` } } });
  return req.pairing;
}
/** Three workshops paired with one shop that sells. */
async function world({ locale = "en" } = {}) {
  const visuals = [1, 2, 3].map(() => `/uploads/${crypto.randomUUID()}.png`);
  const net = { down: new Set(), broken: new Set(), files: new Map([["lune.example.test", new Map(visuals.map((x, i) => [x, { type: "image/png", text: `${PNG_TEXT}${i}` }]))]]) };
  const A = shop("etoile_nord", "etoile.example.test", { supplier: true, locale }), B = shop("aurore_brune", "aurore.example.test", { supplier: true, locale }), X = shop("brume_claire", "brume.example.test", { supplier: true, locale });
  const C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: "1.00 + 10 %" }, uploads: visuals, locale });
  link([A, B, X, C], net);
  const ids = { A: await pairWith(A, C, "Tote"), B: await pairWith(B, C, "Mug"), X: await pairWith(X, C, "Cap") };
  openShop(C.ctx, { seller: false });
  return { A, B, X, C, ids, net, visuals, T: locale === "fr" ? FR : EN };
}
/** Make a product from the line of the list whose product cell starts with `title`. → its id */
async function make(w, title, visual) {
  const list = await panel(w.C, { make: "1" });
  const t = list.find((b) => b.type === "table");
  const i = t.rows.findIndex((r) => cellText(r[0]).startsWith(title));
  assert.ok(i >= 0, `${title} is in the list`);
  const form = (await panel(w.C, qs(t.rowActions[0].href.replace("{id}", t.rowIds[i])))).find((b) => b.action === "makeProduct");
  const made = await run(w.C, "makeProduct", { ...Object.fromEntries(form.fields.map((f) => [f.name, f.value])), visual: JSON.stringify([{ src: visual }]), rights: "on", price: "80.00" });
  assert.ok(made.ok, JSON.stringify(made));
  return qs(made.redirect).preview;
}

// ── (b) the list « Create a product with a workshop » ─────────────────────────────────────────────────────────
test("three workshops: one answers, one does not (its raw answer never shown), one suspended: the list shows the first, flags the second on its own line, leaves out the third", async () => {
  for (const locale of ["en", "fr"]) {
    const w = await world({ locale });
    const T = w.T;
    assert.equal((await Pair.suspendPairing(w.C.ctx, w.ids.X, true)).ok, true);
    w.net.broken.add("aurore.example.test");
    const page = await panel(w.C, { make: "1" });
    const t = page.find((b) => b.type === "table");
    assert.deepEqual(t.columns, [T.makeColProduct, T.makeColPrice, T.makeColWorkshop], `${locale}: two ready workshops: the workshop column`);
    assert.deepEqual(t.filters, [{ column: 2 }], "and its quick filter (R30)");
    assert.deepEqual(t.rows.map((r) => cellText(r[0])), ["Tote"], "the workshop that answers");
    assert.deepEqual(t.rows[0][2], { text: "etoile_nord", badge: "info" }, "a written and coloured pill");
    assert.equal(t.searchable, true);
    const json = JSON.stringify(page);
    const flagged = page.filter((b) => b.type === "markdown" && b.text.replace(/\\/g, "") === T.makeUnreachable.replace("{name}", "aurore_brune"));
    assert.equal(flagged.length, 1, `${locale}: the silent workshop is flagged once, with a fixed sentence`);
    assert.ok(page.indexOf(flagged[0]) < page.indexOf(t), "on its own line, above the list it does not hide");
    assert.ok(!json.includes("SECRET_STACK_TRACE") && !json.includes("internal.js"), "never its raw answer");
    assert.ok(!json.includes("brume_claire") && !json.includes("Cap"), "the suspended workshop is left out");
    assert.equal(page.filter((b) => b.type === "links" && b.items.some((x) => x.label === T.makeRetry)).length, 1, "ONE « Try again » for every workshop that did not answer");
    assert.deepEqual(problems(page), [], locale);
  }
});
test("a workshop that is slow (no answer in time) is flagged the same way; the others stay listed", async () => {
  const w = await world();
  w.net.down.add("aurore.example.test");
  const page = await panel(w.C, { make: "1" });
  const t = page.find((b) => b.type === "table");
  assert.deepEqual(t.rows.map((r) => [cellText(r[0]), cellText(r[2])]).sort(), [["Cap", "brume_claire"], ["Tote", "etoile_nord"]]);
  assert.equal(page.filter((b) => b.type === "markdown" && b.text.replace(/\\/g, "") === EN.makeUnreachable.replace("{name}", "aurore_brune")).length, 1);
});
test("two workshops that do not answer: one sentence each, and ONE « Try again » for both (never two identical buttons)", async () => {
  const w = await world();
  w.net.down.add("aurore.example.test");
  w.net.broken.add("brume.example.test");
  const page = await panel(w.C, { make: "1" });
  const sentences = page.filter((b) => b.type === "markdown" && /aurore_brune|brume_claire/.test(b.text.replace(/\\/g, "")));
  assert.equal(sentences.length, 2, JSON.stringify(page.map((b) => b.text ?? b.type)));
  const retries = page.filter((b) => b.type === "links" && b.items.some((x) => x.label === EN.makeRetry));
  assert.equal(retries.length, 1);
  assert.ok(page.indexOf(retries[0]) > page.indexOf(sentences[1]), "after the sentences");
  assert.deepEqual(problems(page), []);
});
test("one ready workshop only: no workshop column, no filter (nothing to tell apart, R14)", async () => {
  const w = await world();
  await Pair.suspendPairing(w.C.ctx, w.ids.B, true);
  await Pair.suspendPairing(w.C.ctx, w.ids.X, true);
  const t = (await panel(w.C, { make: "1" })).find((b) => b.type === "table");
  assert.deepEqual([t.columns.length, t.filters], [2, undefined]);
});

// ── (a) the Products table: the origin ────────────────────────────────────────────────────────────────────────
test("Products table: an ORIGIN column (« My products » / « by <workshop> », written and coloured), its quick filter as the ONE row of pills, the live search covers it; « Edit » still opens the product window", async () => {
  for (const locale of ["en", "fr"]) {
    const w = await world({ locale });
    const T = w.T;
    await run(w.C, "addExample", {});
    const only = (await panel(w.C)).find((b) => b.type === "table" && b.columns.includes(T.colStatus));
    assert.ok(!only.columns.includes(T.colOrigin), `${locale}: own products only: no origin column (R14)`);
    await make(w, "Tote", w.visuals[0]);
    await make(w, "Mug", w.visuals[1]);
    const t = (await panel(w.C)).find((b) => b.type === "table" && b.columns.includes(T.colStatus));
    assert.deepEqual(t.columns, [T.colProduct, T.colOrigin, T.colPrice, T.colStock, T.colStatus]);
    assert.deepEqual(t.filters, [{ column: 1 }], "ONE row of filter pills: the origin's (R30); never a second row that starts with « All » again (R14)");
    assert.equal(t.searchable, true, "the live search reads every shown cell, the origin too (R15)");
    const origins = t.rows.map((r) => r[1]);
    assert.deepEqual(origins.map((c) => c.badge).sort(), ["info", "info", "neutral"]);
    assert.deepEqual(origins.map((c) => c.text).sort(), [T.originMine, T.madeBy.replace("{name}", "aurore_brune"), T.madeBy.replace("{name}", "etoile_nord")].sort());
    const tote = t.rowIds[t.rows.findIndex((r) => cellText(r[0]).startsWith("Tote"))];
    assert.deepEqual(t.rowActions[0], { label: T.edit, href: "?edit={id}", presentation: "dialog" });
    assert.ok((await panel(w.C, { edit: tote })).some((b) => b.action === "saveProduct"), "the product window");
    assert.deepEqual(labelProblems(T.colOrigin), []);
    assert.deepEqual(labelProblems(T.originMine), []);
    assert.deepEqual(problems(await panel(w.C)), [], locale);
  }
});

// ── (c) each product keeps its own design ─────────────────────────────────────────────────────────────────────
test("two products from two workshops have independent designs: validating one, or moving its visual, leaves the other as it was", async () => {
  const w = await world();
  const tote = await make(w, "Tote", w.visuals[0]);
  const mug = await make(w, "Mug", w.visuals[1]);
  const dt = await shopDesign(w.C, tote), dm = await shopDesign(w.C, mug);
  assert.notEqual(dt.id, dm.id);
  assert.notEqual(dt.pairingId, dm.pairingId);
  await designValidated(w.A, w.C, tote);
  assert.deepEqual([(await shopDesign(w.C, tote)).state, (await shopDesign(w.C, mug)).state], ["validated", "draft"]);
  assert.equal(await workshopDesign(w.B, dt.id), null, "the other workshop never sees it");
  await submitted(w.B, w.C, mug);
  assert.equal((await workshopDesign(w.A, (await shopDesign(w.C, mug)).id)), null);
  // a new placement on the validated one: it alone goes back to a draft
  const r = await ND.changeLook(w.C.ctx, tote, { placement: ND.presetPlacement("top", "small") });
  assert.equal(r.reset, true);
  assert.deepEqual([(await shopDesign(w.C, tote)).state, (await shopDesign(w.C, mug)).state], ["draft", "pending"]);
  assert.deepEqual((await shopDesign(w.C, mug)).placement, ND.FULL, "the other keeps its own placement");
});

// ── (d) the Products table: pills per group ───────────────────────────────────────────────────────────────────
test("Products table: ONE group of filter pills, at most 10 pills, no second « All » (the core draws one row per filter, each with its own « All »); the status stays reachable through the search", async () => {
  const w = await world();
  const T = w.T;
  await run(w.C, "addExample", {});
  const only = (await panel(w.C)).find((b) => b.type === "table" && b.columns.includes(T.colStatus));
  assert.deepEqual(only.filters, [{ column: only.columns.indexOf(T.colStatus) }], "own products only: the status pills");
  await make(w, "Tote", w.visuals[0]);
  await make(w, "Mug", w.visuals[1]);
  const t = (await panel(w.C)).find((b) => b.type === "table" && b.columns.includes(T.colStatus));
  assert.equal(t.filters.length, 1, "one filter = one group = one « All »");
  const pills = [...new Set(t.rows.map((r) => cellText(r[t.filters[0].column])))];
  assert.ok(pills.length + 1 <= 10, "at most 10 pills in the group (R19), « All » included");
  assert.ok(t.rows.some((r) => cellText(r[t.columns.indexOf(T.colStatus)]) !== ""), "the status is a column the live search reads");
  assert.equal(t.searchable, true);
});
