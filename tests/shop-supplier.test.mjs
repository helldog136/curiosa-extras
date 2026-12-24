// Shop (beta): the WORKSHOP mode, first part (lot B1). The pure rules (terms, version, print zone, template, product sheet), the tab and its window, the product window,
// the right "supplier.manage" (owner, Administration, Editorial, a custom role with the single right), the texts in both languages, and the proof that nothing of it leaves the shop
// (no route, no tool for an assistant, no public page, no export). All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems, forbiddenWords, labelProblems, toneProblems, FORM_FIELDS_MAX } from "./helpers/ergonomics.mjs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const en = readJson("locales/en.json"), fr = readJson("locales/fr.json"), manifest = readJson("module.json");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const S = await import("../modules/shop/supplier.mjs");
const X = await import("../modules/shop/export.mjs");

const up = (ext = "png") => `/uploads/${crypto.randomUUID()}.${ext}`;
const gallery = (...items) => JSON.stringify(items.map((i) => ({ src: i })));
let n = 0;
function mk({ rights = ["manage", "supplier.manage"], locale = "en", store, uploads = [] } = {}) {
  const ctx = fakeCtx({ key: `sup${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings: {}, site: { name: "Atelier", tagline: "", logo: null }, uploads, mailConfigured: true });
  ctx.api.store = store ?? memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx);
  ctx.instance.id = `sid${n}`;
  const set = new Set(rights);
  ctx.can = (r) => set.has(r);
  return ctx;
}
const panel = (ctx, query = {}) => def.adminPanel(ctx, { query });
const inTab = (blocks) => blocks.filter((b) => b.tab === "workshop");
const card = (blocks) => inTab(blocks).find((b) => b.type === "connection");
const form = (blocks, action) => blocks.find((b) => b.type === "adminForm" && b.action === action);
const visible = (f) => f.fields.filter((x) => x.kind !== "hidden" && !x.folded);
const problems = (blocks) => adminPageErgonomicsProblems(blocks).map((p) => `${p.rule} ${p.message}`);
async function product(ctx, over = {}) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "unlimited", published: "on", ...over });
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
const TERMS = { vatStatus: "notCharged" };
const saveWorkshop = (ctx, over = {}) => def.adminActions.saveWorkshop.run(ctx, { enabled: "on", ...TERMS, ...over });

// ── 1. The pure rules ────────────────────────────────────────────────────────────────────────
test("the print zone: four numbers in percent, inside the image, as text or as the stored object", () => {
  assert.deepEqual(S.normaliseZone("10, 20, 60, 50").value, { x: 10, y: 20, w: 60, h: 50 });
  assert.deepEqual(S.normaliseZone("10 20 60 50").value, { x: 10, y: 20, w: 60, h: 50 }, "spaces work too");
  assert.deepEqual(S.normaliseZone("10%; 20%; 60%; 50%").value, { x: 10, y: 20, w: 60, h: 50 });
  assert.deepEqual(S.normaliseZone("0,0,100,100").value, { x: 0, y: 0, w: 100, h: 100 }, "the whole image is allowed");
  assert.deepEqual(S.normaliseZone("12.5, 7.25, 40.5, 30").value, { x: 12.5, y: 7.25, w: 40.5, h: 30 });
  assert.deepEqual(S.normaliseZone({ x: 5, y: 5, w: 90, h: 10 }).value, { x: 5, y: 5, w: 90, h: 10 });
  assert.deepEqual(S.normaliseZone("33.3, 33.3, 33.4, 33.4").value, { x: 33.3, y: 33.3, w: 33.4, h: 33.4 }, "x + w = 66.7: no rounding trap");
  assert.deepEqual(S.normaliseZone("0.1, 0.2, 99.9, 99.8").value, { x: 0.1, y: 0.2, w: 99.9, h: 99.8 }, "x + w = 100 exactly, in floating point too");
  for (const bad of ["", "10, 20, 60", "10, 20, 60, 50, 5", "a, b, c, d", "10, 20, 60, abc", "1e1, 2, 3, 4", "-5, 0, 10, 10", "10, 20, 60, 50.123"]) assert.equal(S.normaliseZone(bad).error, "format", `« ${bad} »`);
  for (const bad of ["0, 0, 0, 10", "0, 0, 10, 0", "101, 0, 10, 10", "0, 101, 10, 10", "50, 0, 51, 10", "0, 50, 10, 51", "0, 0, 100.01, 10", "95, 95, 6, 6", "99.9, 0, 0.2, 10"]) assert.equal(S.normaliseZone(bad).error, "range", `« ${bad} »`);
  for (const bad of [null, undefined, 12, [], [1, 2, 3, 4], { x: "10", y: 10, w: 10, h: 10 }, { x: 10, y: 10, w: NaN, h: 10 }, { x: 10, y: 10, w: Infinity, h: 10 }]) assert.ok(S.normaliseZone(bad).error, JSON.stringify(bad));
  assert.equal(S.zoneText({ x: 10, y: 20, w: 60, h: 50 }), "10, 20, 60, 50"); assert.equal(S.zoneText(null), "");
});

test("the template: nothing, or one upload of the site in PNG, JPEG or WebP (no GIF, no other address)", () => {
  const ok = up("png");
  assert.deepEqual(S.parseTemplate("[]"), { src: "" }); assert.deepEqual(S.parseTemplate(undefined), { src: "" });
  for (const ext of ["png", "jpg", "webp"]) { const u = up(ext); assert.deepEqual(S.parseTemplate(gallery(u)), { src: u }, ext); }
  assert.deepEqual(S.parseTemplate(JSON.stringify([ok])), { src: ok }, "a plain list of addresses is read too");
  for (const bad of [gallery(up("gif")), gallery(up("mp4")), gallery(up("svg")), gallery("https://example.org/a.png"), gallery("/uploads/x.png"), gallery(`${ok}?c=1`), gallery(ok, up()), "not json", "{}", "[1]", "[null]"]) assert.equal(S.parseTemplate(bad).error, true, bad);
});

test("the terms: defaults, the version starts at 1 and goes up by one only when an answer really changed", () => {
  const first = S.normaliseTerms({ vatStatus: "charged" }, null);
  assert.equal(first.changed, true);
  assert.deepEqual(first.value, { schema: 1, version: 1, reprintPolicy: "defects", delayDays: 7, returns: "defects", returnCostBy: "client", artworkResponsibility: "client", vatStatus: "charged", settlementModes: ["invoice"] });
  const again = S.normaliseTerms({ vatStatus: "charged", delayDays: "7", returns: "defects" }, first.value);
  assert.equal(again.changed, false); assert.deepEqual(again.value, first.value, "the same answers: the same document, the same version");
  const six = S.normaliseTerms({ delayDays: "10" }, first.value);
  assert.equal(six.changed, true); assert.equal(six.value.version, 2); assert.equal(six.value.delayDays, 10); assert.equal(six.value.vatStatus, "charged", "an absent field keeps its stored value");
  const third = S.normaliseTerms({ returns: "accepted" }, six.value);
  assert.equal(third.value.version, 3);
  for (const [name, value] of [["reprintPolicy", "request"], ["returns", "accepted"], ["returnCostBy", "supplier"], ["artworkResponsibility", "shared"], ["vatStatus", "notCharged"], ["delayDays", "8"]]) {
    const r = S.normaliseTerms({ [name]: value }, first.value);
    assert.equal(r.value.version, 2, `${name} changed: one more version`);
    assert.equal(S.normaliseTerms({ [name]: String(first.value[name]) }, first.value).changed, false, `${name} sent as it is: nothing changes`);
  }
  assert.equal(S.normaliseTerms({ delayDays: 7 }, first.value).changed, false, "a number and its text are the same answer");
  assert.equal(S.normaliseTerms({ delayDays: "" }, six.value).value.delayDays, 7, "an empty field is the default shown beside it");
  assert.equal(S.normaliseTerms({ delayDays: "", vatStatus: "notCharged" }, null).value.delayDays, 7);
});

test("the terms: the delay is a whole number from 1 to 60, every answer is one of the known words, nothing is corrected silently", () => {
  const ok = (over) => S.normaliseTerms({ vatStatus: "notCharged", ...over }, null);
  for (const d of ["1", "60", 1, 60, " 30 "]) assert.equal(ok({ delayDays: d }).value.delayDays, Number(d), String(d));
  for (const d of ["0", "61", "-1", "1.5", "7 days", "abc", "1e1", "999", "9999", 0, 61, 1.5, NaN]) assert.equal(ok({ delayDays: d }).errors?.delayDays, "delayDays", String(d));
  for (const [name, bad] of [["reprintPolicy", "always"], ["returns", "maybe"], ["returnCostBy", "both"], ["artworkResponsibility", "supplier"], ["vatStatus", "subject"]]) assert.equal(ok({ [name]: bad }).errors?.[name], name, `${name}: ${bad}`);
  assert.equal(ok({ vatStatus: "" }).errors?.vatStatus, "vatStatus", "an empty answer is not a default");
  assert.equal(S.normaliseTerms({}, null).errors.vatStatus, "vatStatus", "the VAT status has no default");
  assert.deepEqual(Object.keys(S.normaliseTerms({ vatStatus: "x", delayDays: "0", returns: "z" }, null).errors).sort(), ["delayDays", "returns", "vatStatus"], "every wrong answer is told at once");
  for (const vat of ["charged", "notCharged"]) assert.equal(ok({ vatStatus: vat }).value.vatStatus, vat);
  assert.deepEqual(S.VAT_STATUSES, ["charged", "notCharged"]); assert.deepEqual(S.RETURNS, ["accepted", "defects"]); assert.deepEqual(S.REPRINT_POLICIES, ["defects", "request"]);
  for (const [name, gone] of [["reprintPolicy", "never"], ["returns", "refused"]]) assert.equal(ok({ [name]: gone }).errors?.[name], name, `${gone} is no longer offered`);
  for (const old of ["exempt", "registered"]) assert.equal(ok({ vatStatus: old }).errors?.vatStatus, "vatStatus", `${old} is not a choice`);
  const stored = ok({}).value;
  for (const [name, gone] of [["reprintPolicy", "never"], ["returns", "refused"], ["vatStatus", "exempt"], ["vatStatus", "registered"]]) assert.equal(S.termsOf({ ...stored, [name]: gone }), null, `a stored ${gone} makes the terms unreadable, never a guessed answer`);
  assert.deepEqual(Object.keys(ok({}).value).sort(), ["artworkResponsibility", "delayDays", "reprintPolicy", "returnCostBy", "returns", "schema", "settlementModes", "vatStatus", "version"], "the document holds these answers and nothing else: no free text, no tax sentence");
});

test("the settlement modes: a list, only the known modes, each once; unknown ones are dropped; an empty list is refused", () => {
  assert.deepEqual(S.SETTLEMENT_MODES, ["invoice", "paylink"]);
  assert.deepEqual(S.normaliseModes("paylink, invoice"), ["invoice", "paylink"], "the order of SETTLEMENT_MODES");
  assert.deepEqual(S.normaliseModes(["invoice"]), ["invoice"]);
  assert.deepEqual(S.normaliseModes(["invoice", "invoice", "card", "", null, 3]), ["invoice"]);
  assert.deepEqual(S.normaliseModes("invoice, card"), ["invoice"]);
  assert.deepEqual(S.normaliseModes(["card", "cash"]), []); assert.deepEqual(S.normaliseModes(undefined), []); assert.deepEqual(S.normaliseModes({ invoice: true }), []);
  const base = S.normaliseTerms({ vatStatus: "notCharged" }, null).value;
  assert.deepEqual(base.settlementModes, ["invoice"], "the default is the invoice");
  assert.equal(S.normaliseTerms({ settlementModes: ["invoice", "card"] }, base).changed, false, "an unknown mode is dropped, so nothing changed");
  assert.equal(S.normaliseTerms({ settlementModes: ["card"] }, base).errors.settlementModes, "settlementModes");
  assert.equal(S.normaliseTerms({ settlementModes: [] }, base).errors.settlementModes, "settlementModes");
});

test("stored terms are read with the same bounds: a damaged or foreign document counts as no terms", () => {
  const good = S.normaliseTerms({ vatStatus: "notCharged" }, null).value;
  assert.deepEqual(S.termsOf(good), good);
  assert.equal(S.termsOf(null), null); assert.equal(S.termsOf("x"), null);
  for (const bad of [{ schema: 2 }, { version: 0 }, { version: 1.5 }, { version: "2" }, { delayDays: 0 }, { delayDays: 61 }, { delayDays: "x" }, { returns: "x" }, { vatStatus: "subject" }, { settlementModes: [] }, { settlementModes: ["card"] }, { reprintPolicy: undefined }]) assert.equal(S.termsOf({ ...good, ...bad }), null, JSON.stringify(bad));
  assert.deepEqual(S.termsOf({ ...good, settlementModes: ["card", "invoice"] }).settlementModes, ["invoice"], "an unknown mode stored by a later version is dropped on reading");
  assert.equal(S.vatFromIdentity({ vatStatus: "subject" }), "charged"); assert.equal(S.vatFromIdentity({ vatStatus: "franchise" }), "notCharged");
  assert.equal(S.vatFromIdentity(null), ""); assert.equal(S.vatFromIdentity({ vatStatus: "" }), "");
});

test("a product's offer: offered only with a template and a zone; the sheet is optional free text with bounds; absent fields keep what is stored", () => {
  const t = up("webp");
  const r = S.normaliseSupplierProduct({ offered: "on", template: gallery(t), zone: "10, 10, 80, 80", material: "  Organic   cotton ", care: "Wash at 30 degrees", manufacturer: "Atelier Lune Douce" }, undefined);
  assert.deepEqual(r.value, { offered: true, templateUrl: t, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Organic cotton", care: "Wash at 30 degrees", manufacturer: "Atelier Lune Douce" } });
  assert.deepEqual(S.normaliseSupplierProduct({ offered: "on", zone: "10, 10, 80, 80" }, undefined).errors, { template: "templateNeeded" });
  assert.deepEqual(S.normaliseSupplierProduct({ offered: "on", template: gallery(t) }, undefined).errors, { zone: "zoneNeeded" });
  assert.deepEqual(S.normaliseSupplierProduct({ offered: "on", template: gallery(t), zone: "" }, undefined).errors, { zone: "zoneNeeded" });
  assert.deepEqual(S.normaliseSupplierProduct({ offered: "on", template: gallery(up("gif")), zone: "1, 1, 1, 1" }, undefined).errors, { template: "template" });
  assert.deepEqual(S.normaliseSupplierProduct({ offered: "on", template: gallery(t), zone: "50, 50, 60, 60" }, undefined).errors, { zone: "zone_range" });
  assert.deepEqual(S.normaliseSupplierProduct({ template: gallery(t), zone: "x" }, undefined).errors, { zone: "zone_format" }, "a wrong zone is refused even when the product is not offered");
  const notOffered = S.normaliseSupplierProduct({ template: "[]", zone: "" }, undefined);
  assert.deepEqual(notOffered.value, { offered: false, templateUrl: "", zone: null, gpsr: { material: "", care: "", manufacturer: "" } }, "not offered: nothing is required");
  const kept = S.normaliseSupplierProduct({ offered: "on" }, r.value);
  assert.deepEqual(kept.value, r.value, "fields that were not sent keep their stored value");
  assert.equal(S.normaliseSupplierProduct({ offered: "on", material: "x".repeat(900), template: gallery(t), zone: "1, 1, 1, 1" }, undefined).value.gpsr.material.length, S.GPSR_LIMITS.material);
  assert.equal(S.supplierOf({ supplier: { offered: "yes", templateUrl: "https://example.org/a.png", zone: { x: 200, y: 0, w: 1, h: 1 }, gpsr: "x" } }).offered, false, "damaged: read as empty, never trusted");
  assert.deepEqual(S.supplierOf({ supplier: { offered: true, templateUrl: "https://example.org/a.png", zone: { x: 200, y: 0, w: 1, h: 1 } } }), { offered: true, templateUrl: "", zone: null, gpsr: { material: "", care: "", manufacturer: "" } });
  assert.equal(S.supplierOf({}), null); assert.equal(S.supplierOf(null), null);
});

// ── 2. The tab and its window ─────────────────────────────────────────────────────────────
test("the manifest: a tab for the workshop, one new right for the Administration only, no setting added, no route, no tool", () => {
  assert.deepEqual(manifest.tabs.find((t) => t.id === "workshop"), { id: "workshop", label: { en: "Workshop", fr: "Atelier" }, panel: true });
  const right = manifest.rights.find((r) => r.id === "supplier.manage");
  assert.deepEqual(right.default, { admin: true, editor: false }); assert.equal(right.sensitive, true);
  assert.ok(right.label.en && right.label.fr && right.help.en.length <= 60 && right.help.fr.length <= 60);
  assert.equal(manifest.settings.some((s) => /supplier|workshop/i.test(s.key)), false, "nothing in the settings: the switch is in the tab (R5)");
  assert.equal(manifest.mcp, undefined); assert.equal(def.mcp, undefined);
  assert.equal(manifest.version, "0.5.1");
});

test("the tab: one sentence and one card; off it says so with one button, on it shows the terms in one line with the one Edit button; no field on the page", async () => {
  const ctx = mk();
  const off = inTab(await panel(ctx));
  assert.deepEqual(off.map((b) => b.type), ["markdown", "connection"]);
  assert.equal(off[0].text, en.workshopIntro);
  assert.deepEqual([off[1].state, off[1].title, off[1].primary.label, off[1].primary.presentation], ["notConfigured", "Make products for other shops", "Set up the workshop", "dialog"]);
  assert.equal(off.some((b) => b.type === "adminForm"), false, "no field until the button is pressed");
  assert.ok((await saveWorkshop(ctx, { delayDays: "10", returns: "accepted" })).ok);
  const on = inTab(await panel(ctx));
  const c = card(await panel(ctx));
  assert.deepEqual([c.state, c.summary, c.edit, c.primary], ["configured", "10 day(s) to make · returns accepted", { href: "?tab=workshop&workshop=1" }, undefined]);
  assert.equal(on.filter((b) => b.type === "adminForm").length, 0);
  assert.ok(["configured", "degraded", "notConfigured"].includes(c.state) && ["configured", "degraded", "notConfigured"].includes(off[1].state), "only the three states of the core (R33a)");
  // on, with damaged terms: degraded, with the reason and the way out
  const broken = mk(); await S.setEnabled(broken, true);
  const d = card(await panel(broken));
  assert.deepEqual([d.state, d.reason, d.edit, d.primary.label], ["degraded", "The terms could not be read. Save them again.", { href: "?tab=workshop&workshop=1" }, "Set up the workshop"]);
  assert.deepEqual(problems(await panel(ctx)), []); assert.deepEqual(problems(await panel(broken)), []);
});

test("the window: at most 4 fields in view (the switch and three answers), four folded (with the ways of settling), every answer prefilled, the VAT status from what the seller said, one precise button", async () => {
  const ctx = mk();
  const f = form(await panel(ctx, { tab: "workshop", workshop: "1" }), "saveWorkshop");
  const get_ = (name) => f.fields.find((x) => x.name === name);
  assert.equal(f.presentation, "dialog"); assert.equal(f.cancelHref, "?tab=workshop"); assert.equal(f.submitLabel, "Save the workshop"); assert.equal(f.tab, "workshop");
  assert.deepEqual(visible(f).map((x) => [x.name, x.kind]), [["enabled", "switch"], ["delayDays", "number"], ["returns", "segmented"], ["returnCostBy", "segmented"]]);
  assert.ok(visible(f).length <= 4 && visible(f).length <= FORM_FIELDS_MAX);
  assert.deepEqual(f.fields.filter((x) => x.folded).map((x) => x.name), ["vatStatus", "reprintPolicy", "artworkResponsibility", "settlementModes"]);
  assert.deepEqual([get_("settlementModes").value, get_("settlementModes").options.map((o) => o.value)], ["invoice", ["invoice", "paylink", "invoice,paylink"]], "the ways of settling: one, the other, or both (folded)");
  assert.equal(f.fields.find((x) => x.name === "delayDays").help, undefined, "one help only: the bounds and the default come with the field");
  const get = (name) => f.fields.find((x) => x.name === name);
  assert.deepEqual([get("delayDays").value, get("delayDays").min, get("delayDays").max, get("delayDays").unit, get("enabled").value], ["7", 1, 60, "days", ""], "the default is shown, with its unit and bounds (R20)");
  assert.equal(get("vatStatus").value, "notCharged", "the shop said it is not subject to VAT (the seller of the test shop): the answer starts from it");
  for (const x of f.fields.filter((y) => y.kind === "segmented")) assert.ok(x.options.length >= 2 && x.options.length <= 4, x.name);
  assert.deepEqual(problems([f]), []);
  const noIdentity = mk();   // a shop that never said how it is taxed starts with no VAT answer
  await noIdentity.api.store.remove((await noIdentity.api.store.getByKey("config", "seller")).id);
  assert.equal(form(await panel(noIdentity, { tab: "workshop", workshop: "1" }), "saveWorkshop").fields.find((x) => x.name === "vatStatus").value, "", "no VAT answer is invented");
});

test("saving the window: the terms are checked, the version goes up only on a real change, turning it off keeps the terms for later", async () => {
  const ctx = mk();
  const bad = await saveWorkshop(ctx, { delayDays: "90", vatStatus: "" });
  assert.match(bad.errors.delayDays, /whole number of days from 1 to 60, for example 7/); assert.match(bad.errors.vatStatus, /for example VAT charged/);
  assert.equal(await S.isEnabled(ctx), false, "nothing saved when an answer is wrong"); assert.equal(await S.readTerms(ctx), null);
  assert.ok((await saveWorkshop(ctx)).ok);
  assert.equal(await S.isEnabled(ctx), true); assert.equal((await S.readTerms(ctx)).version, 1);
  assert.ok((await saveWorkshop(ctx)).ok); assert.equal((await S.readTerms(ctx)).version, 1, "saved again with the same answers: still version 1");
  const rowsBefore = ctx.api.store.dump("config").length;
  assert.ok((await saveWorkshop(ctx, { returns: "accepted", delayDays: "14" })).ok);
  assert.deepEqual([(await S.readTerms(ctx)).version, (await S.readTerms(ctx)).returns, (await S.readTerms(ctx)).delayDays], [2, "accepted", 14]);
  assert.equal(ctx.api.store.dump("config").length, rowsBefore, "the terms are one document that is updated, not a pile of rows");
  assert.ok((await def.adminActions.saveWorkshop.run(ctx, { enabled: "", delayDays: "3", vatStatus: "charged" })).ok);
  assert.equal(await S.isEnabled(ctx), false); assert.deepEqual([(await S.readTerms(ctx)).version, (await S.readTerms(ctx)).delayDays], [2, 14], "off: only the switch moved, nothing typed beside it was saved");
  assert.ok((await saveWorkshop(ctx, { returns: "accepted", delayDays: "14" })).ok); assert.equal((await S.readTerms(ctx)).version, 2, "back on with the same answers: still version 2");
  const frCtx = mk({ locale: "fr" });
  assert.match((await saveWorkshop(frCtx, { delayDays: "0" })).errors.delayDays, /de 1 à 60, par exemple 7/);
});


// ── 3. A product ──────────────────────────────────────────────────────────────────────────
const productTable = (blocks) => blocks.find((b) => b.type === "table" && b.columns[0] === "Product");
const SHEET = { offered: "on", zone: "10, 10, 80, 80", material: "Organic cotton", care: "Wash at 30 degrees", manufacturer: "Atelier Lune Douce" };
const saveOffer = (ctx, id, over = {}) => def.adminActions.saveSupplierProduct.run(ctx, { id, ...SHEET, ...over });

test("the products table carries no workshop action (T4-3); the offer lives in the tab Workshop, only while the workshop is on and only for people with the right; the product window has 3 fields in view and the sheet folded", async () => {
  const ctx = mk();
  const p = await product(ctx);
  assert.deepEqual(productTable(await panel(ctx)).rowActions.map((a) => a.label), ["Edit", "Variants"], "workshop off: nothing new on the line");
  assert.ok(!JSON.stringify(inTab(await panel(ctx))).includes(en.workshopOfferAdd), "workshop off: no way to offer a product");
  assert.equal(form(await panel(ctx, { supplier: p.id }), "saveSupplierProduct"), undefined, "workshop off: the window is not drawn, whatever the address says");
  assert.ok((await saveWorkshop(ctx)).ok);
  // T4-3 (replaces the menu entry « For other shops » of the products table): the table of the shop carries no workshop action; the tab Workshop has its own way
  assert.deepEqual(productTable(await panel(ctx)).rowActions.map((a) => a.label), ["Edit", "Variants"], "the products table of the shop: no workshop action any more");
  const links = inTab(await panel(ctx)).filter((b) => b.type === "links").flatMap((b) => b.items);
  assert.deepEqual(links, [{ label: "Offer a product", href: "?tab=workshop&offer=1" }], "the tab: one way to offer a product");
  const pick = await panel(ctx, { offer: "1" });
  const candidates = pick.find((b) => b.type === "table");
  assert.deepEqual([candidates.searchable, candidates.rows.map((r) => r[0].text), candidates.rowActions], [true, ["Plush fox"], [{ label: "Offer", href: "?tab=workshop&supplier={id}", presentation: "dialog" }]], "a page of the products not offered yet, with a live search and one button a row");
  const f = form(await panel(ctx, { supplier: p.id }), "saveSupplierProduct");
  assert.equal(f.title, "Plush fox for other shops"); assert.equal(f.submitLabel, "Save the offer"); assert.equal(f.presentation, "dialog"); assert.equal(f.cancelHref, "?tab=workshop"); assert.equal(f.tab, "workshop", "the window belongs to the tab it came from");
  assert.deepEqual(visible(f).map((x) => [x.name, x.kind]), [["offered", "switch"], ["template", "gallery"], ["zone", undefined]], "three fields in view");
  assert.deepEqual(f.fields.filter((x) => x.folded).map((x) => x.name), ["material", "care", "manufacturer"]);
  assert.deepEqual(f.fields.filter((x) => x.kind === "gallery").map((x) => [x.accept, x.max]), [[["image"], 1]], "one image, no video");
  assert.equal(f.fields.find((x) => x.name === "zone").value, "10, 10, 80, 80", "a sensible zone is already there (R8)");
  for (const x of f.fields.filter((y) => y.folded)) assert.ok(x.example, `${x.name} has an example`);
  const zone = f.fields.find((x) => x.name === "zone"); assert.ok(!zone.example && /10, 10, 80, 80/.test(en.zoneHelp) && /10, 10, 80, 80/.test(fr.zoneHelp), "one help with its example, no second text");
  assert.deepEqual(problems([f]), []);
  const manager = mk({ rights: ["manage"], store: ctx.api.store });
  assert.deepEqual(productTable(await panel(manager)).rowActions.map((a) => a.label), ["Edit", "Variants"], "without the right: the line says nothing of the workshop");
  assert.equal(form(await panel(manager, { supplier: p.id }), "saveSupplierProduct"), undefined);
  assert.deepEqual((await panel(await mk({ rights: ["manage"], store: ctx.api.store }))).filter((b) => b.tab === "workshop"), [], "nor does the page");
  assert.deepEqual((await panel(ctx, { supplier: "nope!" })).filter((b) => b.action === "saveSupplierProduct"), [], "a bad address draws nothing");
  assert.equal((await panel(ctx, { supplier: "missing1" })).some((b) => b.type === "banner" && b.text === "Not found."), true);
});

test("saving an offer: the template is kept (claimed) and released when replaced or removed, the product keeps its other data, and a plain product save keeps the offer", async () => {
  const t1 = up("png"), t2 = up("jpg"), t3 = up("webp");
  const ctx = mk({ uploads: [t1, t2, t3] });
  const p = await product(ctx);
  assert.ok((await saveWorkshop(ctx)).ok);
  const refused = await saveOffer(ctx, p.id, { template: gallery(up("png")) });
  assert.match(refused.errors.template, /could not be kept/); assert.equal((await D.getProduct(ctx, p.id)).supplier, undefined, "nothing saved when the file cannot be kept");
  assert.deepEqual((await saveOffer(ctx, p.id, { template: "[]" })).errors, { template: "Add the template image to offer this product." });
  assert.deepEqual((await saveOffer(ctx, p.id, { template: gallery(t1), zone: "60, 60, 60, 60" })).errors, { zone: "Keep the zone inside the image, for example 10, 10, 80, 80." });
  assert.deepEqual((await saveOffer(ctx, p.id, { template: gallery(t1), zone: "ten" })).errors, { zone: "Write four numbers, for example 10, 10, 80, 80." });
  assert.ok((await saveOffer(ctx, p.id, { template: gallery(t1) })).ok);
  let saved = await D.getProduct(ctx, p.id);
  assert.deepEqual(saved.supplier, { offered: true, templateUrl: t1, zone: { x: 10, y: 10, w: 80, h: 80 }, gpsr: { material: "Organic cotton", care: "Wash at 30 degrees", manufacturer: "Atelier Lune Douce" } });
  assert.deepEqual([saved.title, saved.variants[0].price, saved.status], ["Plush fox", 1250, "published"], "the rest of the product is untouched");
  assert.deepEqual(ctx.dumpFiles().filter((f) => f.owner === "me").map((f) => f.url), [t1]);
  assert.ok((await saveOffer(ctx, p.id, { template: gallery(t2) })).ok);
  assert.deepEqual(ctx.dumpFiles().filter((f) => f.owner === "me").map((f) => f.url), [t2], "the replaced template is released");
  // the product window of the shop keeps the offer, and so do the stock, the variants and the sale switch
  assert.ok((await def.adminActions.saveProduct.run(ctx, { id: p.id, title: "Plush hare", price: "13.00", stockMode: "unlimited" })).ok);
  saved = await D.getProduct(ctx, p.id);
  assert.equal(saved.title, "Plush hare"); assert.equal(saved.supplier.templateUrl, t2, "a save of the product window does not lose the offer");
  await def.adminActions.setPublished.run(ctx, { id: p.id, enabled: "0" });
  assert.equal((await D.getProduct(ctx, p.id)).supplier.offered, true);
  assert.ok((await saveOffer(ctx, p.id, { offered: "", template: "[]", zone: "" })).ok);
  saved = await D.getProduct(ctx, p.id);
  assert.deepEqual([saved.supplier.offered, saved.supplier.templateUrl, saved.supplier.zone], [false, "", null]);
  assert.deepEqual(ctx.dumpFiles().filter((f) => f.owner === "me"), [], "the removed template is released");
  assert.ok((await saveOffer(ctx, p.id, { template: gallery(t3) })).ok);
  assert.ok((await def.adminActions.deleteProduct.run(ctx, { id: p.id })).ok);
  assert.deepEqual(ctx.dumpFiles().filter((f) => f.owner === "me"), [], "deleting the product releases its template");
  const off = mk({ store: ctx.api.store }); await S.setEnabled(off, false);
  const q = await product(off);
  assert.match((await saveOffer(off, q.id, { template: gallery(t1) })).error, /Turn on “Make products for other shops” first/, "an offer needs the workshop to be on");
});

// ── 4. The right ───────────────────────────────────────────────────────────────────────────
const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: manifest.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "etoile_nord@example.org", name: "etoile_nord", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const may = (user, name) => { const d = decideAdminAction(user, "shop", def.adminActions, name); return Boolean(d && "handler" in d); };
const NAMES = ["saveWorkshop", "saveSupplierProduct"];

test("the right « make products for other shops »: owner and Administration yes, Editorial no, a custom role only with that single right (and the right to open the page)", () => {
  for (const name of NAMES) assert.equal(def.adminActions[name].right, "supplier.manage", name);
  assert.equal(may(person("owner"), name0()), true);
  for (const name of NAMES) {
    assert.equal(may(person("owner"), name), true, `owner: ${name}`);
    assert.equal(may(person("admin"), name), true, `Administration: ${name}`);
    assert.equal(may(person("editor", ["shop:open"]), name), false, `Editorial: ${name}`);
    assert.equal(may(person("editor", ["shop:open", "shop:manage"]), name), false, `Editorial that also manages the shop: ${name}`);
    assert.equal(may(person("none", ["shop:open"]), name), false, `a custom role that can only open the page: ${name}`);
    assert.equal(may(person("none", ["shop:open", "shop:manage", "shop:setup"]), name), false, `a custom role with the other two rights: ${name}`);
    assert.equal(may(person("none", ["shop:open", "shop:supplier.manage"]), name), true, `a custom role with the single right: ${name}`);
    assert.equal(may(person("none", ["shop:supplier.manage"]), name), false, `the right without the right to open the page: ${name}`);
  }
  for (const name of ["saveProduct", "saveShipping", "refund"]) assert.equal(may(person("none", ["shop:open", "shop:supplier.manage"]), name), false, `the right opens nothing else: ${name}`);
});
const name0 = () => "saveWorkshop";

test("without the right nothing is drawn, nothing is saved, and the refusal says who can help; with it, everything is as before", async () => {
  const ctx = mk();
  const p = await product(ctx);
  assert.ok((await saveWorkshop(ctx)).ok);
  const denied = mk({ rights: ["manage", "setup", "email.view"], store: ctx.api.store });
  const blocks = await panel(denied, { tab: "workshop", workshop: "1", supplier: p.id });
  assert.deepEqual(blocks.filter((b) => b.tab === "workshop" || b.action === "saveWorkshop" || b.action === "saveSupplierProduct" || b.type === "connection" && b.id === "workshop"), [], "no card, no window, no field");
  assert.ok(!JSON.stringify(blocks).includes("other shops"), "no word of it, not even a menu entry");
  const before = JSON.stringify(ctx.api.store.dump("config"));
  for (const [name, values] of [["saveWorkshop", { enabled: "", delayDays: "30", vatStatus: "charged", returns: "accepted" }], ["saveSupplierProduct", { id: p.id, ...SHEET, template: "[]" }]]) {
    assert.deepEqual(await def.adminActions[name].run(denied, values), { error: en.noRightWorkshop }, name);
  }
  assert.match(en.noRightWorkshop, /Ask the administration/); assert.match(fr.noRightWorkshop, /Demandez à l'administration/);
  assert.equal(JSON.stringify(ctx.api.store.dump("config")), before, "refused: nothing changed");
  assert.equal((await D.getProduct(ctx, p.id)).supplier, undefined);
  const allowed = mk({ rights: ["supplier.manage"], store: ctx.api.store });
  assert.ok(card(await panel(allowed)), "the right alone draws the tab");
  assert.equal(productTable(await panel(allowed)).rowActions.map((a) => a.label).join(), "", "the products table has no workshop action; the right alone draws the card and the tab");
  assert.deepEqual(await panel(denied, { offer: "1" }), [{ type: "banner", tone: "warning", text: en.noRightWorkshop }, { type: "links", touch: true, items: [{ label: en.back, href: "?tab=workshop" }] }], "the page of the products to offer: a refusal that names who can help");
});

// ── 5. The texts ───────────────────────────────────────────────────────────────────────────
const NEW_KEYS = Object.keys(en).filter((k) => /workshop|Workshop|supplier|Supplier|^(fDelayDays|days|fReturns|returns_|fReturnCostBy|returnCostBy_|fReprint|reprint_|fArtwork|artwork_|fOffered|fTemplate|templateHelp|fZone|zoneHelp|fMaterial|exMaterial|fCare|exCare|fManufacturer|exManufacturer)/.test(k));
const LABELS = NEW_KEYS.filter((k) => /^(f[A-Z]|workshopTitle|workshopSetUp|saveWorkshop|saveSupplierProduct|workshopOffersTitle|workshopOfferAdd|workshopOfferPick|workshopOfferChoose|returns_|returnCostBy_|workshopVat_|reprint_|artwork_)/.test(k));
const HELPS = NEW_KEYS.filter((k) => /Help$/.test(k));
const SENTENCES = NEW_KEYS.filter((k) => /^(workshopIntro|workshopOff|workshopNoTerms|errWorkshop_|errSupplier_|noRightWorkshop|workshopOffError|workshopOfferNone)/.test(k));

test("texts: the new keys exist in both languages with the same {variables}; labels, helps and messages follow the rules of the kit (length, no colon, no code words, tone)", () => {
  assert.ok(NEW_KEYS.length >= 50 && LABELS.length >= 25 && HELPS.length === 2 && SENTENCES.length >= 15, `${NEW_KEYS.length} keys, ${LABELS.length} labels, ${HELPS.length} helps, ${SENTENCES.length} sentences`);
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of NEW_KEYS) { assert.ok(en[k] && fr[k], k); assert.equal(vars(fr[k]), vars(en[k]), k); }
  for (const [lang, l] of [["en", en], ["fr", fr]]) {
    for (const k of LABELS) { assert.ok(l[k].length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`); }
    for (const k of HELPS) { assert.ok(l[k].length <= 60, `${lang} ${k}: ${l[k].length} characters`); assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`); }
    for (const k of [...SENTENCES, ...HELPS]) { assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`); assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`); assert.ok(!/!/.test(l[k]), `${lang} ${k}: no exclamation mark`); }
    for (const k of ["workshopSumReturns_accepted", "workshopSumReturns_defects", "workshopSummary"]) assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`);
    for (const k of NEW_KEYS) assert.ok(!/\b(extension|plugin|fonctionnalit)/i.test(l[k]), `${lang} ${k}: « module » is the only word for an installed piece`);
    for (const k of NEW_KEYS) assert.ok(!/[€$£]|\b\d+\s?%|commission|price|prix|tarif|legal|juridique|loi\b|law\b/i.test(l[k].replace("in % of the image", "").replace("en % de l'image", "")), `${lang} ${k}: no money, no rate, no legal word`);
  }
  for (const k of ["fWorkshopEnabled", "fOffered"]) assert.notEqual(en[k], fr[k]);
  assert.equal(en.fWorkshopEnabled, "Make products for other shops");
  assert.equal(fr.workshopTitle, "Atelier");
  for (const l of [en, fr]) assert.match(l.workshopIntro, /\bplus?\b|yet|encore/i, "the intro says the exchange is not active yet");
  assert.match(en.workshopIntro, /Not active yet/); assert.match(fr.workshopIntro, /Pas encore actif/);
  assert.ok(en.workshopIntro.split(/\s+/).length <= 20 && fr.workshopIntro.split(/\s+/).length <= 20, "one short sentence (R1)");
});

test("texts: neutral and polite in French (vous, no « Veuillez »), and every message the code can ask for exists", () => {
  for (const k of NEW_KEYS) { assert.ok(!/\bveuillez\b|\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b/i.test(fr[k]), k); }
  const src = ["supplieradmin.mjs", "supplier.mjs"].map((f) => fs.readFileSync(`${DIR}/${f}`, "utf8")).join("\n");
  for (const m of src.matchAll(/ctx\.t\("([A-Za-z_]+)"/g)) assert.ok(en[m[1]] && fr[m[1]], `ctx.t("${m[1]}") is written in both languages`);
  for (const code of ["delayDays", "returns", "returnCostBy", "vatStatus", "reprintPolicy", "artworkResponsibility", "settlementModes"]) assert.ok(en[`errWorkshop_${code}`] && fr[`errWorkshop_${code}`], `error of ${code}`);
  for (const code of ["template", "templateNeeded", "zone_format", "zone_range", "zoneNeeded"]) assert.ok(en[`errSupplier_${code}`] && fr[`errSupplier_${code}`], `error of ${code}`);
  for (const lang of [en, fr]) for (const code of ["delayDays", "vatStatus"]) assert.match(lang[`errWorkshop_${code}`], /\d|VAT charged|TVA facturée/, "an example in the message");
});

// ── 6. Nothing leaves the shop ───────────────────────────────────────────────────────────
test("nothing of the workshop is exposed: only the terms document leaves through the shop network, no tool for an assistant, and no public page, cart, tracking page or export carries a supplier field", async () => {
  assert.deepEqual(Object.keys(def.routes).sort(), ["add", "cart", "checkout", "net/artwork", "net/catalog", "net/design", "net/desk", "net/order", "net/pair", "net/quote", "net/revoke", "net/suspend", "net/terms", "pay", "promo", "remove"], "the routes of the shop and the ten of the shop network, no other");
  assert.equal(def.mcp, undefined); assert.equal(manifest.mcp, undefined); assert.ok(!(manifest.permissions ?? []).includes("mcp"));
  assert.equal(Object.keys(manifest.i18n?.fr ?? {}).some((k) => k.startsWith("mcp.")), false);
  assert.deepEqual(Object.keys(def).sort(), ["adminActions", "adminBadge", "adminDownloads", "adminPanel", "dashboard", "hooks", "page", "routes", "services", "tasks"], "the module hands the core no new entry point (the dashboard only counts pairings to check)");
  assert.deepEqual(Object.keys(def.dashboard), ["tasks"]); assert.deepEqual(Object.keys(def.dashboard.tasks), ["pairings", "workshop-price", "net-accept", "net-designs", "net-refund", "desk-waiting"]);
  assert.deepEqual(Object.keys(def.services), ["payment.consumer", "shop.settlement.consumer", "shop.network"], "one service only for the settlement modes (N9): check and notify by a ref, nothing of the workshop; and the contract shop.network v1 (T-088 T2b)");
  assert.deepEqual(Object.keys(def.services["shop.settlement.consumer"]), ["check", "notify"]);
  assert.deepEqual(Object.keys(def.adminDownloads), ["customerData"]);
  assert.deepEqual((manifest.offers ?? []).map((o) => o.service), ["payment.consumer", "shop.settlement.consumer", "shop.network"]);

  const t = up("png");
  const ctx = mk({ uploads: [t] });
  const p = await product(ctx, { stockMode: "tracked", onHand: "5" });
  assert.ok((await saveWorkshop(ctx, { delayDays: "21" })).ok);
  assert.ok((await saveOffer(ctx, p.id, { template: gallery(t), material: "SENTINEL-MATERIAL", care: "SENTINEL-CARE", manufacturer: "SENTINEL-MAKER" })).ok);
  const secrets = [t, "SENTINEL-MATERIAL", "SENTINEL-CARE", "SENTINEL-MAKER", "templateUrl", "gpsr", "supplierTerms", "reprintPolicy", "settlementModes", "returnCostBy", "artworkResponsibility", "delayDays"];
  const leaks = (what, text) => { for (const s of secrets) assert.ok(!text.includes(s), `${what} carries « ${s} »`); };
  const page = await def.page(ctx, { segments: [] });
  leaks("the shop page", JSON.stringify(page));
  const post = (route, fields, cookie) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return new Request(`https://example.test/m/x/${route}`, { method: "POST", body: f, headers: { "x-forwarded-for": "203.0.113.9", accept: "application/json", ...(cookie ? { cookie } : {}) } }); };
  const add = await def.routes.add(post("add", { productId: p.id, variantId: "v1", qty: "1" }), ctx);
  leaks("the add answer", await add.clone().text());
  const token = /shop_cart=([a-z2-7]{32})/.exec(add.headers.get("set-cookie") ?? "")?.[1];
  assert.ok(token);
  const cart = await def.routes.cart(new Request("https://example.test/m/x/cart", { headers: { cookie: `shop_cart=${token}` } }), ctx);
  leaks("the cart", await cart.text());
  const good = { firstName: "Camille", lastName: "Lune", email: "camille@example.org", address: "1 Example street, 1000 Brussels, Belgium", terms: "terms-1-00000001" };
  const co = await def.routes.checkout(post("checkout", good, `shop_cart=${token}`), ctx);
  const body = await co.json();
  assert.equal(body.ok, true); leaks("the checkout answer", JSON.stringify(body));
  const order = (await D.listOrders(ctx))[0];
  leaks("the stored order", JSON.stringify(order));
  const tracking = await def.page(ctx, { segments: ["track", body.url.split("/").pop()] });
  leaks("the tracking page", JSON.stringify(tracking));
  leaks("the customer data file", JSON.stringify(await X.customerData(ctx, order.id)));
  const download = []; for await (const chunk of X.adminDownloads.customerData.generate(ctx, { id: order.id })) download.push(chunk);
  leaks("the download", download.join(""));
  // the shop network: `net/terms` reads the terms document (`supplierTerms`) and nothing else of the workshop; the product sheets stay out of it
  const setting = ctx.setting; ctx.setting = (k) => (k === "singleServer" ? true : setting(k));   // the person who owns the site says it runs on one server
  await (await import("../modules/shop/pairing.mjs")).createInvite(ctx);   // makes the shop's key, as the first invite does
  const net = await def.routes["net/terms"](new Request("https://example.test/m/x/net/terms", { method: "GET", headers: { "x-forwarded-for": "203.0.113.7" } }), ctx);
  const netText = await net.text();
  if (net.status === 200) {
    const doc = JSON.parse(netText);
    assert.deepEqual(Object.keys(doc).sort(), ["keyHash", "name", "terms", "termsVersion", "v"], "the answer has the fields of the terms and nothing else");
    assert.deepEqual(Object.keys(doc.terms).sort(), ["artworkResponsibility", "delayDays", "reprintPolicy", "returnCostBy", "returns", "settlementModes", "vatStatus"], "the terms are the terms document, no product field");
  }
  for (const s of [t, "SENTINEL-MATERIAL", "SENTINEL-CARE", "SENTINEL-MAKER", "templateUrl", "gpsr", "supplier"]) assert.ok(!netText.includes(s), `net/terms carries « ${s} »`);
  // the only place the data is read again is the administration page of the people with the right
  assert.ok(JSON.stringify(await panel(ctx, { supplier: p.id })).includes("SENTINEL-MATERIAL"));
  assert.ok(!JSON.stringify(await panel(mk({ rights: ["manage", "email.view", "setup"], store: ctx.api.store }), { supplier: p.id })).includes("SENTINEL-MATERIAL"), "and not the page of the others");
});
