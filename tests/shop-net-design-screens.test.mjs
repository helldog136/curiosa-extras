// Shop (beta): the SCREENS of the design negotiated before « Put on sale » (modules/shop/designadmin.mjs, T-084 D2), and the second read of the visual when the
// workshop accepts an order (netorder.mjs artworkAgain, R-D1). Two simulated shops (the workshop « etoile_nord », the shop that sells « lune_douce »), each a fake
// context with its own store, linked by a fake `ctx.api.net` that calls the other shop's real routes and serves the files sent to each site. Every name, address
// and amount is invented. Mutation checks at the end: the warning before a change of a validated design, and the comparison of the visual's content.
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
import { adminPageErgonomicsProblems, labelProblems, toneProblems, forbiddenWords } from "./helpers/ergonomics.mjs";
import { submitted, answered, designValidated, shopDesign, workshopDesign } from "./helpers/netDesign.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";
import { moduleSources, holderOf, writeCopies } from "./helpers/moduleFiles.mjs";

const Pair = await import("../modules/shop/pairing.mjs");
const Addr = await import("../modules/shop/netaddr.mjs");
const D = await import("../modules/shop/data.mjs");
const C_ = await import("../modules/shop/cart.mjs");
const O = await import("../modules/shop/orders.mjs");
const NO = await import("../modules/shop/netorder.mjs");
const ND = await import("../modules/shop/netdesign.mjs");
const DA = await import("../modules/shop/designadmin.mjs");
const Desk = await import("../modules/shop/desk.mjs");
const ROUTES = (await import("../modules/shop/routes.mjs")).default;
const def = (await import("../modules/shop/index.mjs")).default;
const SHOP_DIR = new URL("../modules/shop/", import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, SHOP_DIR), "utf8"));
const manifest = read("module.json"), EN = read("locales/en.json"), FR = read("locales/fr.json");

const TERMS = { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "notCharged", settlementModes: ["invoice"] };
const HOSTS = { "etoile.example.test": PUBLIC_V4, "lune.example.test": PUBLIC_V6 };
Addr.hooks.resolve = fakeResolver(HOSTS);
const TPL = "/uploads/00000000-0000-4000-8000-000000000001.png";
const SHIPPING = { mode: "zones", homeCountry: "BE", prices: { home: 500, europe: 1000, world: null }, taxRate: 0, flat: 0, pickupInfo: "" };
const CUSTOMER = { firstName: "Camille", lastName: "Sentinelle", email: "camille.sentinelle@example.org", address: "7 Rue Imaginaire, 1000 Bruxelles", country: "BE" };
const art = () => `/uploads/${crypto.randomUUID()}.png`;
const PNG_TEXT = `�PNG\r\n\u001a\n${"x".repeat(200)}`;

let n = 0;
function shop(name, host, { supplier = false, settings = {}, uploads = [], locale = "en" } = {}) {
  const key = `ds${++n}`;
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
const panel = (s, query = {}) => def.adminPanel(s.ctx, { query });
const run = (s, name, values = {}) => def.adminActions[name].run(s.ctx, values);
const qs = (href) => Object.fromEntries(new URLSearchParams(href.replace(/^\?/, "")));
const problems = (blocks) => adminPageErgonomicsProblems(blocks).map((p) => `${p.rule} ${p.message}`);
async function sync(w) { for (let i = 0; i < 2; i++) { await NO.settle(); await NO.flush(w.C.ctx); await NO.flush(w.S.ctx); await NO.settle(); } }

/** Two shops paired, a workshop product, a product of the shop that sells made with it through the screens: a DRAFT, its design a draft too. */
async function world({ locale = "en" } = {}) {
  const visual = art(), visual2 = art();
  const net = { down: new Set(), files: new Map([["lune.example.test", new Map([[visual, { type: "image/png", text: PNG_TEXT }], [visual2, { type: "image/png", text: `${PNG_TEXT}y` }]])]]) };
  const S = shop("etoile_nord", "etoile.example.test", { supplier: true, locale }), C = shop("lune_douce", "lune.example.test", { settings: { paymentFeesWorstCase: "1.00 + 10 %" }, uploads: [visual, visual2], locale });
  link([S, C], net);
  const inv = await Pair.createInvite(S.ctx);
  const req = await Pair.requestPairing(C.ctx, inv.link, { termsVersion: 1 });
  assert.equal(req.ok, true, req.reason);
  const pending = (await Pair.listPairings(S.ctx)).find((p) => p.state === "pending" && p.peerId === req.pairing);
  assert.equal((await Pair.approvePairing(S.ctx, pending.id, { control: req.control })).ok, true);
  const r = D.normaliseProduct({ title: "Tote", price: "40.00", stockMode: "unlimited", published: "on", variants: "Blue | 40.00 | 0" });
  const pid = await S.ctx.api.store.add("products", { ...r.value, supplier: { offered: true, templateUrl: TPL, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Cotton", care: "Wash cold", manufacturer: "Atelier Etoile" } } });
  openShop(C.ctx, { seller: false });
  const list = await panel(C, { make: "1" });
  const form = (await panel(C, qs(list.find((b) => b.type === "table").rowActions[0].href.replace("{id}", "0")))).find((b) => b.action === "makeProduct");
  const made = await run(C, "makeProduct", { ...Object.fromEntries(form.fields.map((f) => [f.name, f.value])), visual: JSON.stringify([{ src: visual }]), rights: "on", price: "80.00" });
  assert.ok(made.ok, JSON.stringify(made));
  return { S, C, s: pending.id, c: req.pairing, pid, visual, visual2, net, cid: qs(made.redirect).preview, T: locale === "fr" ? FR : EN };
}
async function buy(w) {
  const add = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty: 1 });
  assert.equal(add.ok, true, add.reason);
  const placed = await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID });
  assert.equal(placed.ok, true, JSON.stringify(placed.errors ?? placed.reason));
  await O.markPaid(w.C.ctx, placed.orderId, { eventId: `test:${placed.orderId}` });
  await sync(w);
  return placed.orderId;
}
const latest = async (s, role) => (await NO.listNetOrders(s.ctx)).filter((x) => x.role === role).sort((a, b) => b.createdAt - a.createdAt)[0];

// ── What the tests read on a page ─────────────────────────────────────────────────────────────────────────────
/** The filled (main) buttons of a page: forms drawn in the page that are not secondary, and a link drawn as the main button. A window is counted apart. */
const mainButtons = (blocks) => blocks.filter((b) => (b.type === "adminForm" && b.presentation !== "dialog" && b.submitStyle !== "secondary") || (b.type === "html" && /data-primary/.test(b.html))).map((b) => b.submitLabel ?? "html");
const unesc = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const pills = (blocks) => blocks.filter((b) => b.type === "html").flatMap((b) => [...b.html.matchAll(/data-pill="(\w+)"[^>]*><span aria-hidden="true"[^>]*>[^<]*<\/span>([^<]+)</g)].map((m) => `${m[1]}:${unesc(m[2])}`));
const texts = (blocks) => JSON.stringify(blocks);
const linkLabels = (blocks) => blocks.filter((b) => b.type === "links").flatMap((b) => b.items.map((i) => i.label));
/** No secret, no token, no address of the other shop, no internal key, and never the word « proof » on a screen. */
function clean(blocks, w, where) {
  const t = texts(blocks);
  assert.ok(!/proof|épreuve|epreuve/i.test(t), `${where}: proof`);
  assert.ok(!/[0-9a-f]{64}/.test(t), `${where}: a key or a hash`);
  assert.ok(!/net\/artwork|\?t=|token/i.test(t), `${where}: a token or its address`);
  for (const s of [w.S, w.C]) for (const r of s.ctx.api.store.dump("netArtTokens")) assert.ok(!t.includes(r.key ?? "§"), `${where}: a token's hash`);
  assert.ok(!t.includes("/m/"), `${where}: the other shop's routes`);
  for (const sent of w.S.ctx.api.store.dump("netOrders")) if (sent.data.artToken) assert.ok(!t.includes(sent.data.artToken), `${where}: the order's read token`);
}
/** Fields a person sees in a form: neither hidden nor folded (R4: 5 at most). */
const visibleFields = (b) => (b.fields ?? []).filter((f) => f.kind !== "hidden" && !f.folded);

// ── 1. The shop that sells: the section « Design » at each state ──────────────────────────────────────────────
test("shop that sells: the section « Design » at each state: one pill, at most one main button, the one next step, the workshop's words, the warning before a change", async () => {
  for (const locale of ["en", "fr"]) {
    const w = await world({ locale });
    const T = w.T;
    const page = (q = {}) => panel(w.C, { preview: w.cid, ...q });
    const check = async (state, { main, action, links = [], warning = null }) => {
      const b = await page();
      assert.deepEqual(pills(b), [`${DA.SHOP_TONE[state]}:${T[`designState_${state}`]}`], `${locale} ${state}: one pill`);
      assert.deepEqual(mainButtons(b), main, `${locale} ${state}: main buttons`);
      if (action) assert.ok(b.some((x) => x.type === "adminForm" && x.action === action), `${locale} ${state}: ${action}`);
      for (const l of links) assert.ok(linkLabels(b).includes(T[l]), `${locale} ${state}: ${l}`);
      const warns = [T.designWarnOnSale, T.designWarnValidated].filter((x) => texts(b).includes(x.replace(/'/g, "&#39;")));
      assert.deepEqual(warns, warning ? [T[warning]] : [], `${locale} ${state}: the warning`);
      for (const f of b.filter((x) => x.type === "adminForm")) assert.ok(visibleFields(f).length <= 5, "R4");
      assert.deepEqual(problems(b), [], `${locale} ${state}`);
      clean(b, w, `${locale} ${state}`);
      assert.ok(!b.some((x) => x.type === "banner" && Object.keys(T).some((k) => k.startsWith("designGate_") && T[k] === x.text)), `${locale} ${state}: the state is never said twice (R33.7)`);
      return b;
    };
    // draft: « Send the design to the workshop », the note visible with its example, the size folded; the visual in the print zone with its placement
    const draft = await check("draft", { main: [T.designSend], action: "designSubmit" });
    const form = draft.find((x) => x.action === "designSubmit");
    assert.deepEqual(visibleFields(form).map((f) => f.name), ["note"]); assert.equal(form.fields.find((f) => f.name === "dims").folded, true);
    assert.ok(form.fields.find((f) => f.name === "note").example);
    const html = draft.find((x) => x.type === "html" && x.html.includes("data-placement")).html;
    assert.match(html, /data-zone="" style="position:absolute;left:10\.00%;top:10\.00%;width:80\.00%;height:80\.00%/);
    assert.match(html, /data-placement="" style="position:absolute;left:0\.00%;top:0\.00%;width:100\.00%;height:100\.00%/, "the whole zone by default");
    assert.ok(!/<script|\son\w+=/i.test(html));
    // waiting: nothing to do, « Withdraw the design » secondary, « See the messages »
    await submitted(w.S, w.C, w.cid);
    await check("pending", { main: [], action: "designWithdraw", links: ["designSeeMessages"] });
    // change requested: the ideas in plain words, « Send the changed design » (visual and note), « See the messages »
    await answered(w.S, w.C, w.cid, { result: "change_requested", reason: "other", ideas: "A smaller logo, 8 cm wide" });
    const cr = await check("change_requested", { main: [T.designSendChanged], action: "designChange", links: ["designSeeMessages"] });
    assert.ok(texts(cr).includes("A smaller logo, 8 cm wide"));
    const said = cr.find((x) => x.type === "html" && x.html.includes("data-from-workshop")).html;
    assert.ok(said.indexOf(L_esc(T.designFromWorkshop)) < said.indexOf("A smaller logo"), "a short label before the workshop's words");
    const chg = cr.find((x) => x.action === "designChange");
    assert.deepEqual(visibleFields(chg).map((f) => f.name), ["visual", "note"]);
    assert.deepEqual([chg.fields.find((f) => f.name === "visual").value, chg.fields.find((f) => f.name === "visual").min, chg.fields.find((f) => f.name === "visual").required], ["[]", undefined, undefined], "starts empty: no « Maximum reached » tile");
    // refused: the reason and the ideas; « Change the design » opens a window
    await submitted(w.S, w.C, w.cid);
    await answered(w.S, w.C, w.cid, { result: "refused", reason: "rights", ideas: "A drawing of your own" });
    const rf = await check("refused", { main: [], links: ["designChange", "designSeeMessages"] });
    assert.ok(texts(rf).includes(T.netReason_rights) && texts(rf).includes("A drawing of your own") && texts(rf).includes(L_esc(T.designFromWorkshop)));
    const dlg = (await page({ change: "1" })).find((x) => x.presentation === "dialog");
    assert.deepEqual([dlg.action, dlg.submitLabel, dlg.cancelHref], ["designChange", T.designSendChanged, `?preview=${w.cid}`]);
    // validated, not on sale: « Put on sale » is the one main button; a change says it needs a new validation
    await designValidated(w.S, w.C, w.cid);
    await check("validated", { main: [T.makePublish], links: ["designChange"], warning: "designWarnValidated" });
    // on sale: no main button; the warning says the product goes off sale
    assert.ok((await run(w.C, "setPublished", { id: w.cid, enabled: "1" })).ok);
    await check("validated", { main: [], links: ["designChange"], warning: "designWarnOnSale" });
    // not sent: a draft that could not leave
    const d = await shopDesign(w.C, w.cid);
    await w.C.ctx.api.store.update(d._row, { ...Object.fromEntries(Object.entries(d).filter(([k]) => k !== "_row")), state: "draft", notSent: true });
    await check("notSent", { main: [T.designSend], action: "designSubmit" });
  }
});

test("shop that sells: after a change asked, « Send the changed design » with the visual left empty sends the current visual again (version 2)", async () => {
  const w = await world();
  await submitted(w.S, w.C, w.cid);
  await answered(w.S, w.C, w.cid, { result: "change_requested", reason: "other", ideas: "Darker ink" });
  assert.deepEqual(await run(w.C, "designChange", { id: w.cid, visual: "[]", note: "Ink darker now" }), { ok: EN.designSent });
  await sync(w);
  const sd = await workshopDesign(w.S, (await shopDesign(w.C, w.cid)).id);
  assert.deepEqual([sd.state, sd.version, sd.artwork.url], ["pending", 2, `https://lune.example.test${w.visual}`]);
});
test("shop that sells: the workshop has OPEN_MAX designs to answer: the section says so where « Send » is (no form, no window), in plain words", async () => {
  const w = await world();
  const d = await shopDesign(w.C, w.cid);
  for (let i = 0; i < ND.OPEN_MAX; i++) w.C.ctx.api.store.seed([{ collection: "designs", key: `s|fill${String(i).padStart(14, "0")}`, data: { id: `fill${String(i).padStart(14, "0")}`, role: "shop", pairingId: d.pairingId, state: "pending" } }]);
  const b = await panel(w.C, { preview: w.cid });
  assert.ok(!b.some((x) => x.action === "designSubmit"), "nothing to send now");
  assert.deepEqual(b.filter((x) => x.type === "markdown" && x.text === EN.designErrTooManyOpen).length, 1, "said once, where the action is");
  assert.deepEqual(toneProblems(EN.designErrTooManyOpen, "en"), []);
});
test("shop that sells: « Send the changed design » with a new visual makes a validated design a draft, takes the product off sale, and sends version 2; the same visual is refused under its field", async () => {
  const w = await world();
  await designValidated(w.S, w.C, w.cid);
  assert.ok((await run(w.C, "setPublished", { id: w.cid, enabled: "1" })).ok);
  assert.deepEqual(await run(w.C, "designChange", { id: w.cid, visual: JSON.stringify([{ src: w.visual }]), note: "" }), { errors: { visual: EN.designErrSameVisual } }, "once, under the field");
  assert.deepEqual(await run(w.C, "designChange", { id: w.cid, visual: JSON.stringify([{ src: w.visual2 }]), note: "camille.sentinelle@example.org" }), { errors: { note: EN.designErrPersonal } });
  assert.equal((await D.getProduct(w.C.ctx, w.cid)).status, "published", "nothing changed by a refused form");
  assert.deepEqual(await run(w.C, "designChange", { id: w.cid, visual: JSON.stringify([{ src: w.visual2 }]), note: "Darker ink" }), { ok: EN.designSent });
  assert.equal((await D.getProduct(w.C.ctx, w.cid)).status, "draft", "off sale at once");
  await sync(w);
  const sd = await workshopDesign(w.S, (await shopDesign(w.C, w.cid)).id);
  assert.deepEqual([sd.state, sd.version, sd.note, sd.artwork.url], ["pending", 2, "Darker ink", `https://lune.example.test${w.visual2}`]);
  // a person without « manage the shop » cannot
  w.C.ctx.can = (x) => x === "network.orders";
  assert.deepEqual(await run(w.C, "designChange", { id: w.cid, visual: JSON.stringify([{ src: w.visual }]) }), { error: EN.noRight });
});

// ── 2. The workshop: the table « Designs », the design's page, its windows ────────────────────────────────────
test("workshop: ONE table « Designs » (search, filter, pill, shop, product, version, one row button), a page with one purpose sentence, « Validate the design » as the one main button, two windows", async () => {
  for (const locale of ["en", "fr"]) {
    const w = await world({ locale });
    const T = w.T;
    const sd = await submitted(w.S, w.C, w.cid, { note: "Logo centred, white ink" });
    const main = await panel(w.S);
    const tables = main.filter((b) => b.type === "table" && b.columns.includes(T.designColVersion));
    assert.equal(tables.length, 1, "one table (R30)");
    const t = tables[0];
    assert.deepEqual(t.columns, [T.designColProduct, T.netColShop, T.designColVersion, T.netColState]);
    assert.deepEqual([t.searchable, t.pageSize, t.filters], [true, 50, [{ column: 3 }]]);
    assert.deepEqual(t.rows[0], [{ text: "Tote", title: "Tote" }, "lune_douce", "1", { text: T.designWState_pending, badge: "warn" }]);
    assert.deepEqual(t.rowActions, [{ label: T.open, href: "?design={id}" }], "at most two row actions: one");
    assert.deepEqual(problems(main), [], locale);
    // « To do by you »: one line, to the design's page; the dashboard says the same count
    const todo = main.filter((b) => b.type === "links" && b.items[0].href === `?design=${sd._row}`);
    assert.equal(todo.length, 1);
    assert.equal(await def.dashboard.tasks["net-designs"](w.S.ctx), 1);
    // the page
    const page = await panel(w.S, { design: sd._row });
    assert.deepEqual(mainButtons(page), [T.designValidate], `${locale}: one main button`);
    assert.deepEqual(pills(page), [`warn:${T.designWState_pending}`]);
    const htmls = page.filter((b) => b.type === "html").map((b) => b.html).join("");
    assert.ok(htmls.includes(L_esc(T.designPagePurpose.replace("{name}", "lune_douce"))), "R1: one sentence of purpose");
    assert.match(htmls, new RegExp(`<a href="https://lune\\.example\\.test${w.visual}" target="_blank" rel="noopener noreferrer"[^>]*style="[^"]*min-height:44px;min-width:44px`), "the shop's visual, a link in a new tab, a 44 px target (R27)");
    assert.ok(htmls.includes("Logo centred, white ink") && htmls.includes(L_esc(T.designPlaceWhole)) && !htmls.includes("{default}"), htmls);
    assert.deepEqual(linkLabels(page).filter((l) => [T.designAskChange, T.designRefuse].includes(l)), [T.designAskChange, T.designRefuse]);
    assert.deepEqual(problems(page), [], `${locale} page`);
    clean(page, w, `${locale} workshop page`);
    // the windows
    const ask = (await panel(w.S, { design: sd._row, answer: "change" })).find((b) => b.presentation === "dialog");
    assert.deepEqual(visibleFields(ask).map((f) => [f.name, f.required, Boolean(f.example)]), [["ideas", true, true]]);
    const refuse = (await panel(w.S, { design: sd._row, answer: "refuse" })).find((b) => b.presentation === "dialog");
    assert.deepEqual([refuse.danger, refuse.submitLabel], [true, T.designRefuse], "red, and says what it does");
    assert.deepEqual(visibleFields(refuse).map((f) => f.name), ["reason", "ideas"]);
    const reason = refuse.fields.find((f) => f.name === "reason");
    assert.deepEqual([reason.kind, reason.value, reason.options.length, reason.options[0]], ["select", "", 5, { value: "", label: T.netReasonPick }], "nothing preselected: the person chooses");
    assert.deepEqual(await run(w.S, "designAnswer", { id: sd._row, result: "refused", ideas: "Next month" }), { errors: { reason: T.netErrReason } }, "none chosen: said under the field");
    assert.ok(refuse.fields.find((f) => f.name === "reason").help, "what a refusal implies");
    for (const d of [ask, refuse]) assert.deepEqual(problems([d]), [], locale);
    // an error is said ONCE, under its field
    assert.deepEqual(await run(w.S, "designAnswer", { id: sd._row, result: "change_requested", reason: "other", ideas: "" }), { errors: { ideas: T.netErrIdeas } });
    assert.deepEqual(await run(w.S, "designAnswer", { id: sd._row, result: "refused", reason: "", ideas: "Next month" }), { errors: { reason: T.netErrReason } });
    // answered: no form any more, the pill says it, the table too
    assert.ok((await run(w.S, "designAnswer", { id: sd._row, result: "validated" })).ok);
    const after = await panel(w.S, { design: sd._row });
    assert.deepEqual([mainButtons(after), pills(after)], [[], [`ok:${T.designWState_validated}`]]);
    assert.ok(!after.some((b) => b.type === "html" && b.html.includes(L_esc(T.designPagePurpose.replace("{name}", "lune_douce")))), "no sentence about a task that is done");
    assert.equal(await def.dashboard.tasks["net-designs"](w.S.ctx), 0);
    assert.ok(!(await panel(w.S)).some((b) => b.type === "links" && b.items[0].href === `?design=${sd._row}`));
  }
});
const L_esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

test("« To do by you » and the dashboard tell the same facts once: the workshop's design to validate, the shop's change requested and design refused; the ticket leads to the design", async () => {
  const w = await world();
  await submitted(w.S, w.C, w.cid);
  await answered(w.S, w.C, w.cid, { result: "change_requested", reason: "other", ideas: "Darker ink" });
  const lines = (await panel(w.C)).filter((b) => b.type === "links" && b.items.length === 1 && b.items[0].href === `?preview=${w.cid}`);
  assert.deepEqual(lines.map((b) => b.items[0].label), [EN.designTodoChange.replace("{what}", "Tote")], "once");
  assert.equal(await def.dashboard.tasks["workshop-price"](w.C.ctx), 1);
  await submitted(w.S, w.C, w.cid);
  await answered(w.S, w.C, w.cid, { result: "refused", reason: "capacity", ideas: "Next month" });
  assert.deepEqual((await panel(w.C)).filter((b) => b.type === "links" && b.items[0]?.href === `?preview=${w.cid}`).map((b) => b.items[0].label), [EN.designTodoRefused.replace("{what}", "Tote")]);
  assert.ok(manifest.dashboard.tasks.length <= 6, "the core's six tasks");
  // the design's ticket: « Open the design » leads to the page where it is answered or changed
  for (const [s, href] of [[w.C, `?preview=${w.cid}`], [w.S, `?design=${(await workshopDesign(w.S, (await shopDesign(w.C, w.cid)).id))._row}`]]) {
    const t = (await Desk.listTickets(s.ctx)).find((x) => x.type === "design");
    const page = await panel(s, { ticket: t._row });
    assert.ok(page.some((b) => b.type === "links" && b.items[0].label === EN.designOpen && b.items[0].href === href), s.name);
  }
});

// ── 3. Rights ─────────────────────────────────────────────────────────────────────────────────────────────────
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "lune_douce@example.org", name: "lune_douce", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (u, a) => { const d = decideAdminAction(u, "shop", def.adminActions, a); return Boolean(d && "handler" in d); };
test("rights: owner and Administration do all; Editorial nothing; a custom role with ONE right sees and does only its part (manage / network.orders / supplier.manage / network.pair)", async () => {
  const need = { designSubmit: "manage", designWithdraw: "manage", designChange: "manage", designAnswer: "network.orders" };
  for (const [a, right] of Object.entries(need)) {
    assert.equal(def.adminActions[a].right, right, a);
    assert.equal(may(person("owner"), a), true, `owner ${a}`); assert.equal(may(person("admin"), a), true, `admin ${a}`);
    assert.equal(may(person("editor", ["shop:open"]), a), false, `Editorial ${a}`);
    for (const one of ["manage", "network.orders", "supplier.manage", "network.pair"]) assert.equal(may(person("none", ["shop:open", `shop:${one}`]), a), one === right, `custom ${one}: ${a}`);
  }
  // what each one SEES (R35): the section « Design » for manage; the table « Designs », the design's page and « See the messages » for network.orders
  const w = await world();
  const sd = await submitted(w.S, w.C, w.cid);
  for (const one of ["manage", "network.orders", "supplier.manage", "network.pair"]) {
    w.C.ctx.can = (x) => x === one; w.S.ctx.can = (x) => x === one;
    const product = await panel(w.C, { preview: w.cid });
    assert.equal(product.some((b) => b.type === "heading" && b.text === EN.designTitle), one === "manage", `${one}: the section « Design »`);
    assert.equal(linkLabels(product).includes(EN.designSeeMessages), false, `${one}: the messages need both rights here`);
    assert.equal((await panel(w.S)).some((b) => b.type === "heading" && b.text === EN.designsTitle), one === "network.orders", `${one}: the table « Designs »`);
    assert.equal((await panel(w.S, { design: sd._row })).some((b) => b.action === "designAnswer"), one === "network.orders", `${one}: the design's page`);
  }
  w.C.ctx.can = (x) => x === "manage" || x === "network.orders";
  assert.ok(linkLabels(await panel(w.C, { preview: w.cid })).includes(EN.designSeeMessages), "with both rights: « See the messages »");
});

// ── 4. Texts ──────────────────────────────────────────────────────────────────────────────────────────────────
test("texts of the screens: both languages, the same keys and {variables}; labels short and without a colon; polite and plain; « design » and « aperçu », never « proof »", () => {
  const keys = Object.keys(EN).filter((k) => /^design(State_|WState_|Title|sTitle|Send|Withdraw|SendChanged|Change|SeeMessages|Open|Warn|F|Ex|Col|Version|Place|PagePurpose|Validate|AskChange|Refuse|ErrSameVisual|IdeaFileChanged)|^netErr(DesignFile|ArtworkUnavailable)$/.test(k));
  assert.ok(keys.length >= 40, String(keys.length));
  for (const k of keys) assert.ok(k in FR, k);
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of keys) assert.equal(vars(FR[k]), vars(EN[k]), k);
  const label = /^design(State_|WState_|Title|sTitle|Send|Withdraw|SendChanged|Change|SeeMessages|Open|F|Col|Validate|AskChange|Refuse$|RefuseTitle)/;
  for (const [lang, l] of [["en", EN], ["fr", FR]]) for (const k of keys) {
    if (label.test(k)) { assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); assert.ok(l[k].length <= 60, `${lang} ${k}`); }
    else assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
    if (/Help$/.test(k)) assert.ok(l[k].length <= 60, `${lang} ${k}`);
    assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`);
    assert.ok(!/proof|épreuve|token|jeton|quote|devis|€|marge|margin|contrat|contract|\bloi\b|\blaw\b/i.test(l[k]), `${lang} ${k}`);
    for (const s of l[k].split(/(?<=\.)\s+/)) assert.ok(s.split(/\s+/).length <= 20, `${lang} ${k}`);
  }
  for (const k of keys) assert.ok(!/\bveuillez\b|\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b|!/i.test(FR[k]), k);
});

// ── 5. The other shop's words on every screen (R-D3) ──────────────────────────────────────────────────────────
const HOSTILE = `<img src=x onerror=alert(1)>[link](javascript:alert(1))‮evil\u0007${"z".repeat(5000)}`;
test("hostile text from the other shop (a tag, a Markdown link, a direction character, 5 000 characters) is plain text on both sides: escaped, cleaned, bounded, never Markdown", async () => {
  const w = await world();
  // the workshop reads the shop's note, size and name; the shop reads the workshop's ideas, note and name
  const sd = await submitted(w.S, w.C, w.cid);
  await w.S.ctx.api.store.update(sd._row, { ...Object.fromEntries(Object.entries(sd).filter(([k]) => k !== "_row")), note: HOSTILE, artwork: { ...sd.artwork, dims: HOSTILE } });
  await Pair.changePairing(w.S.ctx, w.s, (x) => ({ ...x, peerName: HOSTILE }));
  await answered(w.S, w.C, w.cid, { result: "change_requested", reason: "other", ideas: "Darker ink" });
  const cd = await shopDesign(w.C, w.cid);
  await w.C.ctx.api.store.update(cd._row, { ...Object.fromEntries(Object.entries(cd).filter(([k]) => k !== "_row")), refusal: { reason: "other", ideas: HOSTILE }, answerNote: HOSTILE });
  const sd2 = await workshopDesign(w.S, cd.id);
  await w.S.ctx.api.store.update(sd2._row, { ...Object.fromEntries(Object.entries(sd2).filter(([k]) => k !== "_row")), state: "pending" });
  const pages = [await panel(w.C, { preview: w.cid }), await panel(w.C), await panel(w.S), await panel(w.S, { design: sd2._row })];
  for (const blocks of pages) {
    for (const b of blocks) {
      const raw = b.type === "html" ? b.html : b.type === "markdown" ? b.text : "";
      assert.ok(!/<img[^>]*onerror|href="javascript/i.test(raw), `no tag, no handler, no script link: ${raw.slice(0, 300)}`);
      assert.ok(!/[‪-‮⁦-⁩\u0000-\u0008]/.test(JSON.stringify(b).replace(/\\u[0-9a-f]{4}/gi, "")) && !/[‪-‮⁦-⁩\u0007]/.test(raw), `no direction or control character: ${JSON.stringify(b).slice(0, 300)}`);
      if (b.type === "markdown") assert.ok(!raw.includes("javascript:"), "the other shop's words never go through Markdown");
      if (b.type === "table") for (const r of b.rows) for (const c of r) { const t = typeof c === "string" ? c : c.text; assert.ok(!/[‪-‮]/.test(t) && t.length <= 200, "a cell: cleaned and bounded"); }
    }
    const longest = Math.max(...blocks.filter((b) => b.type === "html").map((b) => (b.html.match(/z+/g) ?? [""]).reduce((a, x) => Math.max(a, x.length), 0)), 0);
    assert.ok(longest <= ND.IDEAS_MAX, `bounded: ${longest}`);
  }
  const shopHtml = pages[0].filter((b) => b.type === "html").map((b) => b.html).join("");
  assert.ok(shopHtml.includes("&lt;img src=x onerror=alert(1)&gt;[link](javascript:alert(1))evil"), "shown as the text it is, escaped");
  const wsHtml = pages[3].filter((b) => b.type === "html").map((b) => b.html).join("");
  assert.ok(wsHtml.includes("&lt;img src=x onerror=alert(1)&gt;"));
  // the e-mails carry no text of the other shop
  await (await import("../modules/shop/mail.mjs")).flush(w.S.ctx);
  for (const s of [w.S, w.C]) for (const m of s.ctx.calls.mail) assert.ok(!/onerror|javascript|zzzz/.test(`${m.subject}${m.text}${m.html ?? ""}`), "no other shop's words in a mail");
});

// ── 6. R-D1: the visual read again when the workshop accepts an order ─────────────────────────────────────────
async function sold(w) {
  await designValidated(w.S, w.C, w.cid);
  assert.ok((await run(w.C, "setPublished", { id: w.cid, enabled: "1" })).ok);
  await buy(w);
  const sx = await latest(w.S, "workshop");
  assert.equal(sx?.state, "requested");
  return sx;
}
test("R-D1: the same address with other bytes after the validation: the workshop's « Accept » reads the visual again, refuses the order with a fixed reason, and the shop that sold gets the refund task", async () => {
  const w = await world();
  const sx = await sold(w);
  w.net.files.get("lune.example.test").set(w.visual, { type: "image/png", text: `${PNG_TEXT}CHANGED` });
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { error: EN.netErrDesignFile });
  assert.equal((await latest(w.S, "workshop")).state, "refused");
  await sync(w);
  const cx = await latest(w.C, "client");
  assert.deepEqual([cx.state, cx.reason, cx.ideas], ["refused", "feasibility", EN.designIdeaFileChanged]);
  assert.equal(await def.dashboard.tasks["net-refund"](w.C.ctx), 1, "the refund task");
  assert.ok(w.C.ctx.api.store.dump("netArtTokens").every((r) => r.data.revoked), "the order's token is withdrawn on the answer");
});
test("R-D1: the same bytes: accepted, the order's token then withdrawn; the shop's site silent: nothing changes, the person tries later", async () => {
  const w = await world();
  const sx = await sold(w);
  w.net.down.add("lune.example.test");
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { error: EN.netErrArtworkUnavailable });
  assert.equal((await latest(w.S, "workshop")).state, "requested");
  w.net.down.delete("lune.example.test");
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { ok: EN.netOrderAccepted });
  await sync(w);
  assert.equal((await latest(w.C, "client")).state, "accepted");
  assert.ok(w.C.ctx.api.store.dump("netArtTokens").every((r) => r.data.revoked));
  // an order message without its read token is refused whole (strict body)
  assert.ok(NO.ORDER_FIELDS.includes("artwork"));
});

// ── 7. Mutations ──────────────────────────────────────────────────────────────────────────────────────────────
async function mutant(file, from, to, { only = null } = {}) {
  const here = new URL(SHOP_DIR).pathname;
  const sources = moduleSources(here, file);
  // `only`: the one file of the pair to change, when the line is in both (a verbatim copy in the workshop file, T-088 T4-2: each file keeps its own)
  const at = only ?? holderOf(sources, file, from);
  let src = sources[at];
  assert.ok(src.includes(from), "the mutation applies");
  sources[at] = src.replace(from, to);
  const dir = makeTempDir("ds-mutant-");
  try {
    const f = writeCopies(sources, file, here, dir);
    return await import(pathToFileURL(f).href);
  } finally { removeTempDir(dir); }
}
/** The warning a validated design shows before « Change the design » (what a change loses). */
const warned = (blocks) => blocks.some((b) => b.type === "html" && b.html.includes("data-warning") && b.html.includes(EN.designWarnOnSale));
test("mutation: without the warning before a change, the page of a product on sale no longer says that a change takes it off sale", async () => {
  const w = await world();
  await designValidated(w.S, w.C, w.cid);
  assert.ok((await run(w.C, "setPublished", { id: w.cid, enabled: "1" })).ok);
  const p = await D.getProduct(w.C.ctx, w.cid);
  const g = await ND.saleGate(w.C.ctx, p);
  assert.equal(warned(await DA.shopSection(w.C.ctx, p, g)), true, "the real file warns");
  const Mut = await mutant("designadmin.mjs", 'if (d.state === "validated") blocks.push(', "if (false) blocks.push(");
  assert.equal(warned(await Mut.shopSection(w.C.ctx, p, g)), false, "the mutant does not: this test catches it");
});
test("mutation: the workshop that accepts without comparing the visual's content accepts a file changed behind the same address", async () => {
  const w = await world();
  const sx = await sold(w);
  w.net.files.get("lune.example.test").set(w.visual, { type: "image/png", text: `${PNG_TEXT}CHANGED` });
  assert.equal(await NO.artworkAgain(w.S.ctx, sx), "changed", "the real file sees it");
  const Mut = await mutant("netorder.mjs", 'return L.sameHash(r.contentHash, d.artwork.contentHash) ? "same" : "changed";', 'return "same";');
  assert.equal(await Mut.artworkAgain(w.S.ctx, sx), "same", "the mutant does not");
});

// ── 8. R-D1b / R-D1d: an expired check is not a changed visual; one live read token per order ─────────────────
/** Make the read token of a workshop's order end `ago` ms before now (the order waited past it). */
async function expire(w, sx, ago = 60_000) {
  const r = await w.S.ctx.api.store.get(sx._row);
  await w.S.ctx.api.store.update(sx._row, { ...r.data, artExpiresAt: Date.now() - ago });
  return NO.byRow(w.S.ctx, sx._row);
}
test("R-D1b: an order accepted after its read token expired is NOT refused as « visual changed »: it stays waiting, the window says the check expired and leads to « Refuse »; no refund task", async () => {
  for (const locale of ["en", "fr"]) {
    const w = await world({ locale });
    const sx = await expire(w, await sold(w));
    assert.equal(await NO.artworkAgain(w.S.ctx, sx), "expired");
    assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { error: w.T.netErrArtworkExpired });
    assert.equal((await latest(w.S, "workshop")).state, "requested", "still waiting");
    await sync(w);
    assert.equal((await latest(w.C, "client")).state, "requested");
    assert.equal(await def.dashboard.tasks["net-refund"](w.C.ctx), 0, "no refund task for a reason that is not true");
    const dlg = await panel(w.S, { no: sx._row });
    assert.deepEqual(dlg.filter((b) => b.type === "banner").map((b) => [b.text, b.href]), [[w.T.netErrArtworkExpired, `?tab=workshop&refuse=${sx._row}`]]);
    assert.ok(!dlg.some((b) => b.action === "netOrderAccept"), "nothing to accept any more");
    assert.deepEqual(toneProblems(w.T.netErrArtworkExpired, locale), []);
    assert.ok(!/proof|épreuve|token|jeton/i.test(w.T.netErrArtworkExpired));
    // the person refuses with a reason of their own: then (and only then) the shop that sold gets the refund task
    assert.ok((await run(w.S, "netOrderRefuse", { id: sx._row, reason: "capacity", ideas: "Order again next week" })).ok);
    await sync(w);
    assert.deepEqual([(await latest(w.C, "client")).reason, await def.dashboard.tasks["net-refund"](w.C.ctx)], ["capacity", 1]);
  }
});
test("R-D1b: a token a few minutes from its end counts as expired (the two clocks); a token still valid and a real change of the file still refuse with « visual changed »", async () => {
  const w = await world();
  const sx = await sold(w);
  assert.equal(await NO.artworkAgain(w.S.ctx, await expire(w, sx, -60_000)), "expired", "one minute left: within the margin");
  const r = await w.S.ctx.api.store.get(sx._row);
  await w.S.ctx.api.store.update(sx._row, { ...r.data, artExpiresAt: sx.artExpiresAt });
  w.net.files.get("lune.example.test").set(w.visual, { type: "image/png", text: `${PNG_TEXT}CHANGED` });
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { error: EN.netErrDesignFile }, "the real change path is unchanged");
});
test("mutation: without the expiry check, an expired order reads as a « changed » visual (and would be refused with a false reason)", async () => {
  const w = await world();
  const sx = await expire(w, await sold(w));
  assert.equal(await NO.artworkAgain(w.S.ctx, sx), "expired", "the real file");
  const Mut = await mutant("netorder.mjs", 'if (artworkExpired(x, now)) return "expired";', "");
  assert.equal(await Mut.artworkAgain(w.S.ctx, sx), "changed", "the mutant: this test catches it");
});
/** Live read tokens of a network order of the shop that sells (its id is the token's `ref`). */
const liveTokens = (w, id) => w.C.ctx.api.store.dump("netArtTokens").filter((r) => r.data.ref === id && !r.data.revoked && r.data.expiresAt > Date.now());
async function orderBuiltTwice(w, NOmod) {
  await designValidated(w.S, w.C, w.cid);
  assert.ok((await run(w.C, "setPublished", { id: w.cid, enabled: "1" })).ok);
  w.net.down.add("etoile.example.test");   // the workshop's site is silent: the order stays in the outbox
  const add = await C_.addToCart(w.C.ctx, null, { productId: w.cid, variantId: "v1", qty: 1 });
  const placed = await O.checkout(w.C.ctx, add.token, { ...CUSTOMER, terms: TERMS_ID });
  await O.markPaid(w.C.ctx, placed.orderId, { eventId: `test:${placed.orderId}` });
  await NO.settle();
  await NO.flush(w.C.ctx);   // built once, not delivered
  // the entry as it was before its body was kept (a write lost): the next pass builds the body again
  const row = w.C.ctx.api.store.dump("netOutbox").find((r) => r.data.kind === "order");
  const { body, msgId, ...rest } = row.data;
  assert.ok(body, "built once");
  await w.C.ctx.api.store.update(row.id, { ...rest, nextAt: 0, attempts: 0, delivery: { name: "Camille Sentinelle", address: CUSTOMER.address, country: "BE" } });
  await NOmod.flush(w.C.ctx);
  return (await NO.listNetOrders(w.C.ctx)).find((x) => x.role === "client");
}
test("R-D1d: a body built again withdraws the earlier read token: ONE live token per order, and the order is still accepted with it", async () => {
  const w = await world();
  const cx = await orderBuiltTwice(w, NO);
  assert.equal(w.C.ctx.api.store.dump("netArtTokens").filter((r) => r.data.ref === cx.id).length, 2, "built twice");
  assert.equal(liveTokens(w, cx.id).length, 1, "one live token");
  w.net.down.delete("etoile.example.test");
  for (const r of w.C.ctx.api.store.dump("netOutbox")) await w.C.ctx.api.store.update(r.id, { ...r.data, nextAt: 0 });   // the next try is due
  await sync(w);
  const sx = await latest(w.S, "workshop");
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { ok: EN.netOrderAccepted });
});
test("mutation: without withdrawing the earlier token, a body built again leaves two live tokens for one order", async () => {
  const w = await world();
  const Mut = await mutant("netorder.mjs", "if (x.artTokenHash) await revokeToken(ctx, x.artTokenHash);\n  const art", "const art");
  const cx = await orderBuiltTwice(w, Mut);
  assert.equal(liveTokens(w, cx.id).length, 2, "the mutant: this test catches it");
});

// ── 9. T-080: the placement chosen by the shop ────────────────────────────────────────────────────────────────
const EXPECT = { small: 3000, medium: 5000, large: 7500, whole: 10000 };
test("T-080: each position × size maps to the right rectangle inside the zone; the rectangle reads back as the same choice; the exact text round-trips", () => {
  for (const size of ND.SIZES) for (const position of ND.POSITIONS) {
    const r = ND.presetPlacement(position, size), s = EXPECT[size], free = 10_000 - s, mid = free / 2;
    const want = size === "whole" ? { ...ND.FULL } : { x: { left: 0, right: free }[position] ?? mid, y: { top: 0, bottom: free }[position] ?? mid, w: s, h: s };
    assert.deepEqual(r, want, `${position} ${size}`);
    assert.deepEqual(ND.placementOf(r), r, "inside the zone");
    assert.deepEqual(ND.presetOf(r), size === "whole" ? { position: "center", size } : { position, size });
    for (const locale of ["en", "fr"]) assert.deepEqual(ND.parseExact(ND.exactText(r, locale)), r, `${locale} exact text`);
  }
  assert.equal(ND.presetPlacement("middle", "small"), null);
  assert.equal(ND.presetOf({ x: 100, y: 0, w: 5000, h: 5000 }), null, "typed exactly");
});
test("T-080: bounds: inside the zone, 5 % at least, four numbers only; checked on the server whatever the browser sends", () => {
  for (const bad of ["90; 90; 50; 50", "0; 0; 2; 2", "0; 0; 101; 50", "25; 25; 50", "25; 25; 50; 50; 1", "a; b; c; d", "-5; 0; 50; 50", "25.555; 0; 50; 50", ""]) assert.equal(ND.parseExact(bad), null, bad);
  assert.deepEqual(ND.parseExact("12,5, 10, 50, 50"), { x: 1250, y: 1000, w: 5000, h: 5000 }, "a decimal comma (French) and comma-space separators");
  assert.equal(ND.placementOf({ x: 0, y: 0, w: ND.MIN_SIDE_BP - 1, h: 5000 }), null, "too small");
  assert.deepEqual(ND.placementFromForm({ position: "top", size: "small", exact: "x", exactWas: "x" }), { ok: true, placement: ND.presetPlacement("top", "small") });
  assert.deepEqual(ND.placementFromForm({ position: "top", size: "huge", exact: "", exactWas: "" }), { ok: false, errors: { size: "choice" } });
  assert.deepEqual(ND.placementFromForm({ position: "top", size: "small", exact: "90; 90; 50; 50", exactWas: "0; 0; 100; 100" }), { ok: false, errors: { exact: "exact" } }, "the exact field wins once changed");
});
test("T-080: the window « Change the placement »: two plain fields in view (a list of five places, four side-by-side sizes), the exact rectangle folded; the preview and the summary on the page", async () => {
  for (const locale of ["en", "fr"]) {
    const w = await world({ locale });
    const T = w.T;
    const page = await panel(w.C, { preview: w.cid });
    assert.ok(linkLabels(page).includes(T.designPlaceChange));
    assert.ok(texts(page).includes(L_esc(T.designPlaceWhole)), "the summary: the whole zone by default (N5 keeps its 2 fields)");
    const dlg = (await panel(w.C, { preview: w.cid, place: "1" })).find((b) => b.presentation === "dialog");
    assert.deepEqual([dlg.action, dlg.submitLabel, dlg.cancelHref], ["designPlace", T.designPlaceSave, `?preview=${w.cid}`]);
    assert.deepEqual(visibleFields(dlg).map((f) => [f.name, f.kind, f.value, Boolean(f.label)]), [["position", "select", "center", true], ["size", "segmented", "whole", true]]);
    assert.deepEqual(dlg.fields.find((f) => f.name === "position").options.map((o) => o.value), ND.POSITIONS);
    assert.equal(dlg.fields.find((f) => f.name === "size").options.length, 4, "R19: 2 to 4 choices side by side");
    const exact = dlg.fields.find((f) => f.name === "exact");
    assert.deepEqual([exact.folded, Boolean(exact.example), exact.help.length <= 60], [true, true, true]);
    assert.deepEqual(problems([dlg]), [], locale);
    for (const k of ["designPlaceChange", "designPlaceSave", "designFPosition", "designFPlaceSize", "designFExact", ...ND.POSITIONS.map((x) => `designPos_${x}`), ...ND.SIZES.map((x) => `designSize_${x}`), "designSizeExact"]) {
      assert.deepEqual(labelProblems(T[k]), [], `${locale} ${k}`); assert.ok(T[k].length <= 60);
    }
    for (const k of ["designErrExact", "designErrPlaceChoice", "designPlacedReset", "designPlaceWarnOnSale", "designPlaceWarnValidated", "designPlaceWarnPending", "designExactHelp"]) assert.deepEqual(toneProblems(T[k], locale), [], `${locale} ${k}`);
    // keyboard only: the action takes the plain form values; the preview shows the new place, with its text alternative
    assert.deepEqual(await run(w.C, "designPlace", { id: w.cid, position: "top", size: "medium", exact: exact.value, exactWas: exact.value }), { ok: T.designPlaced }, "a draft stays a draft");
    const after = await panel(w.C, { preview: w.cid });
    const html = after.find((x) => x.type === "html" && x.html.includes("data-placement")).html;
    assert.match(html, /data-placement="" style="position:absolute;left:25\.00%;top:0\.00%;width:50\.00%;height:50\.00%/);
    assert.match(html, /<img [^>]*alt="[^"]+"/);
    assert.ok(html.includes(L_esc(T.designPlacePreset.replace("{size}", T.designSize_medium).replace("{position}", T.designPos_top))));
    // an exact rectangle out of the zone: said under its field, with an example; nothing changed
    assert.deepEqual(await run(w.C, "designPlace", { id: w.cid, position: "top", size: "medium", exact: "80; 80; 50; 50", exactWas: "" }), { errors: { exact: T.designErrExact } });
    assert.deepEqual((await shopDesign(w.C, w.cid)).placement, ND.presetPlacement("top", "medium"));
    // a rectangle typed exactly: the window starts on « Exact values » (no size checked for the person)
    assert.ok((await run(w.C, "designPlace", { id: w.cid, exact: "10; 20; 30; 40", exactWas: "" })).ok);
    const d2 = (await panel(w.C, { preview: w.cid, place: "1" })).find((b) => b.presentation === "dialog");
    assert.deepEqual([d2.fields.find((f) => f.name === "size").kind, d2.fields.find((f) => f.name === "size").value], ["select", ""]);
    assert.ok((await run(w.C, "designPlace", { id: w.cid, position: "center", size: "", exact: d2.fields.find((f) => f.name === "exact").value, exactWas: d2.fields.find((f) => f.name === "exactWas").value })).ok);
    assert.deepEqual((await shopDesign(w.C, w.cid)).placement, { x: 1000, y: 2000, w: 3000, h: 4000 }, "kept as typed");
    // the workshop reads it after the design is sent: the same frame, the placement in words and numbers
    const sd = await submitted(w.S, w.C, w.cid);
    assert.deepEqual(sd.placement, { x: 1000, y: 2000, w: 3000, h: 4000 });
    const wp = (await panel(w.S, { design: sd._row })).filter((b) => b.type === "html").map((b) => b.html).join("");
    assert.match(wp, /data-zone="" style="position:absolute;left:10\.00%;top:10\.00%;width:80\.00%;height:80\.00%/);
    assert.match(wp, /data-placement="" style="position:absolute;left:10\.00%;top:20\.00%;width:30\.00%;height:40\.00%/);
    assert.match(wp, /role="img" aria-label="[^"]+"/, "a name for screen readers");
    assert.ok(!/<img /.test(wp), "no image of the other site");
  }
});
test("T-080 (D1 rule through this control): a new placement on a validated design on sale makes it a draft and takes the product off sale; the window and the page warn first; pending: back from the workshop", async () => {
  const w = await world();
  await designValidated(w.S, w.C, w.cid);
  assert.ok((await run(w.C, "setPublished", { id: w.cid, enabled: "1" })).ok);
  const dlg = (await panel(w.C, { preview: w.cid, place: "1" })).find((b) => b.presentation === "dialog");
  assert.equal(dlg.fields.find((f) => f.name === "position").help, EN.designPlaceWarnOnSale, "the window warns");
  assert.ok(warned(await panel(w.C, { preview: w.cid })), "the page still warns, always visible");
  const exact = dlg.fields.find((f) => f.name === "exact").value;
  assert.deepEqual(await run(w.C, "designPlace", { id: w.cid, position: "center", size: "whole", exact, exactWas: exact }), { ok: EN.designPlaced }, "the same place: nothing changes");
  assert.equal((await shopDesign(w.C, w.cid)).state, "validated");
  assert.deepEqual(await run(w.C, "designPlace", { id: w.cid, position: "bottom", size: "large", exact, exactWas: exact }), { ok: EN.designPlacedReset });
  assert.deepEqual([(await shopDesign(w.C, w.cid)).state, (await D.getProduct(w.C.ctx, w.cid)).status], ["draft", "draft"]);
  assert.equal((await ND.saleGate(w.C.ctx, await D.getProduct(w.C.ctx, w.cid))).ok, false);
  // waiting for the workshop: a new placement takes it back (the workshop is told)
  const sd = await submitted(w.S, w.C, w.cid);
  assert.ok((await panel(w.C, { preview: w.cid, place: "1" })).find((b) => b.presentation === "dialog").fields.find((f) => f.name === "position").help === EN.designPlaceWarnPending);
  assert.deepEqual(await run(w.C, "designPlace", { id: w.cid, position: "left", size: "small", exact: "", exactWas: "" }), { ok: EN.designPlacedReset });
  await sync(w);
  assert.equal((await workshopDesign(w.S, sd.id)).state, "withdrawn");
  // without « manage the shop »: no window, no action
  w.C.ctx.can = (x) => x === "network.orders";
  assert.deepEqual(await run(w.C, "designPlace", { id: w.cid, position: "left", size: "small" }), { error: EN.noRight });
  assert.equal(def.adminActions.designPlace.right, "manage");
});
test("mutation: a placement check that ignores the bounds accepts a rectangle out of the zone", async () => {
  assert.equal(ND.placementFromForm({ exact: "90; 90; 50; 50", exactWas: "" }).ok, false, "the real file refuses");
  const Mut = await mutant("netdesign.mjs", "|| x.w < MIN_SIDE_BP || x.h < MIN_SIDE_BP || x.x + x.w > 10_000 || x.y + x.h > 10_000", "", { only: "netdesign.mjs" });
  assert.equal(Mut.placementFromForm({ exact: "90; 90; 50; 50", exactWas: "" }).ok, true, "the mutant accepts it: this test catches it");
});
test("mutation: without the reset on a change, a validated design keeps its state after a new placement", async () => {
  const w = await world();
  await designValidated(w.S, w.C, w.cid);
  const Mut = await mutant("netdesign.mjs", 'if (same || d.state === "draft")', "if (true)");
  await Mut.changeLook(w.C.ctx, w.cid, { placement: ND.presetPlacement("top", "small") });
  assert.equal((await shopDesign(w.C, w.cid)).state, "validated", "the mutant keeps it: the test above (which reads « draft ») catches it");
});
