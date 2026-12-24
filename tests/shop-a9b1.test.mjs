// Shop (experimental, not published): the PRESENTATION lot of the administration (A9b-1), point by point: one empty state, the setup steps with their own button, labels without a colon,
// the state of the shop as a sentence with its button, the legal states in the person's words, "Sold out" for a stock of zero, big switches, the country alone.
// (The order card and the discount-code rows are checked in shop-orders-data.test.mjs and shop-promo-admin.test.mjs.) All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop, FAKE_PROVIDER } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems } from "./helpers/ergonomics.mjs";
import { cellText } from "@/core/adminkit/table";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const en = readJson("locales/en.json"), fr = readJson("locales/fr.json"), manifest = readJson("module.json");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const Ship = await import("../modules/shop/shipping.mjs");

let n = 0;
/** A shop context with one fake payment module. `open: false`: nothing is set up (no details, no payment code, no legal page); `legal: false`: only the legal pages are missing. */
function mk({ rights = ["manage", "setup", "email.view"], locale = "en", store, open = true, legal = open } = {}) {
  const methods = { describe: () => ({ ready: open, name: "Fake", mode: "test" }) };
  const ctx = fakeCtx({ mailConfigured: true, key: `a9b${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings: {}, logEvents: manifest.logEvents, site: { name: "Atelier", tagline: "", logo: null }, serviceInstances: { "payment.provider": [{ instance: "fake", name: "Fake", methods }] } });
  ctx.api.store = store ?? memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx, { seller: open && !store, payment: false, legal: legal && !store, choose: open ? FAKE_PROVIDER : null });   // a set-up shop: the seller chose the fake payment module
  ctx.instance.id = `a9bid${n}`;
  const set = new Set(rights);
  ctx.can = (r) => set.has(r);
  return ctx;
}
async function product(ctx, over = {}) {
  const r = D.normaliseProduct({ title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "5", published: "on", ...over });
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
const panel = (ctx, query = {}) => def.adminPanel(ctx, { query });
const problems = (blocks) => adminPageErgonomicsProblems(blocks).map((p) => `${p.rule} ${p.message}`);

/** Every sentence the person reads in the blocks of the page (not the tooltips): sentences, headings, titles, labels, states, cells. */
function visible(blocks) {
  const out = [];
  const add = (t) => { if (typeof t === "string" && t.trim()) out.push(t); };
  for (const b of blocks) {
    if (b.type === "markdown" || b.type === "heading") add(b.text);
    if (b.type === "adminForm") { add(b.title); add(b.submitLabel); }
    if (b.type === "connection") { add(b.title); add(b.summary); add(b.reason); add(b.primary?.label); for (const r of b.rows ?? []) { add(r.text); add(r.reason); add(r.primary?.label); } }
    if (b.type === "links") for (const i of b.items) add(i.label);
    if (b.type === "table") { b.columns.forEach(add); for (const r of b.rows) for (const c of r) { add(cellText(c)); add(typeof c === "object" ? c.switch?.note : ""); } }
  }
  return out;
}

test("#12 an empty shop shows ONE empty state: one main action, one example, no second card, no empty list", async () => {
  for (const locale of ["en", "fr"]) {
    const blocks = await panel(mk({ locale }));
    const forms = blocks.filter((b) => b.type === "adminForm" && b.action === "addExample");
    assert.equal(forms.length, 1, locale);
    assert.ok(forms[0].title && forms[0].submitStyle === "secondary", "the example is one click and secondary");
    const adds = blocks.filter((b) => b.type === "links").flatMap((b) => b.items).filter((i) => i.href === "?edit=new");
    assert.equal(adds.length, 1, "the main action is written once");
    assert.ok(!blocks.some((b) => b.type === "table" && b.rows.length === 0 && b.tab === undefined), "no empty table next to it");
    assert.deepEqual(problems(blocks), []);
  }
});

test("#13 three steps, each with its own button; a step that is done says what is configured and offers « Edit »", async () => {
  const steps = (await panel(mk({ open: false }))).filter((b) => b.type === "connection");
  assert.equal(steps.length, 3, "no more than three");
  assert.ok(steps[0].primary.label, "step 1: its own button");
  assert.ok(steps[1].primary?.label || steps[1].setup.some((x) => x.type === "suggestInstall"), "step 2: the module to open, or the offer to add one");
  assert.match(steps[2].setup[0].text, /first/, "step 3 waits for step 1 and says so: it does not copy the button of step 1");
  assert.ok(steps.every((s) => s.state === "notConfigured"));
  const after = (await panel(mk({ legal: false }))).filter((b) => b.type === "connection");
  assert.deepEqual(after.map((s) => [s.id, s.state]), [["step-seller", "configured"], ["step-payment", "configured"], ["step-legal", "notConfigured"]]);
  assert.ok(after.slice(0, 2).every((s) => s.summary && s.edit?.href), "configured: one summary line and « Edit »");
  assert.ok(after[2].primary.label, "the legal step has its own button too");
  assert.equal(manifest.minCore, "0.62.0", "a beta module needs the core that reads catalogue/beta-index.json (the cards of the setup steps need 0.36.0 at least; the stock, the uses of a code and the nonces use conditional writes: 0.62.0)");
});

test("#14 no sentence, label or state of the page contains a colon, in English and in French, with each shipping mode and when closed", async () => {
  for (const locale of ["en", "fr"]) {
    for (const mode of ["none", "flat", "zones"]) {
      const ctx = mk({ locale });
      await product(ctx);
      if (mode === "flat") await Ship.saveConfig(ctx, Ship.normaliseConfig("flat", { flat: "5.00" }).value);
      if (mode === "zones") await Ship.saveConfig(ctx, Ship.normaliseConfig("zones", { homeCountry: "BE", price_home: "5.00", price_europe: "9.00", price_world: "15.00" }).value);
      for (const t of visible(await panel(ctx))) assert.ok(!/:/.test(t), `${locale}/${mode}: « ${t} »`);
    }
    for (const t of visible(await panel(mk({ locale, open: false })))) assert.ok(!/:/.test(t), `${locale}/closed: « ${t} »`);
  }
  for (const k of ["shipSummaryFlat", "shipSummaryZones", "shipSummaryNone", "legalTemplateNote", "legalState_none", "legalState_changed", "shopIsOpenTest"]) for (const l of [en, fr]) assert.ok(!/:/.test(l[k]), k);
});

test("N5 the home country is written alone, in the language of the page, never « Inside … » or « Dans le pays … »", async () => {
  for (const [locale, messages, country] of [["en", en, "Belgium"], ["fr", fr, "Belgique"]]) {
    const ctx = mk({ locale });
    await Ship.saveConfig(ctx, Ship.normaliseConfig("zones", { homeCountry: "BE", price_home: "5.00", price_europe: "9.00", price_world: "15.00" }).value);
    const line = (await panel(ctx)).find((b) => b.type === "markdown" && /Belgi/.test(b.text)).text;
    assert.match(line, new RegExp(`, ${country} `)); assert.doesNotMatch(line, /Inside|Dans le pays/);
    assert.equal(messages.zone_home, "{country}");
  }
});

test("#10 the state of the shop is a sentence with its button, never a table of one pill", async () => {
  for (const locale of ["en", "fr"]) {
    const blocks = await panel(mk({ locale }));
    assert.ok(!blocks.some((b) => b.type === "table" && b.columns.length === 1 && b.rows.length === 1), "no one-cell table");
    assert.equal(blocks[1].type, "adminForm"); assert.ok(blocks[1].title && blocks[1].submitLabel);
  }
});

test("#9 the description of the module is one short sentence (20 words at most) and says it is in beta", () => {
  for (const l of ["en", "fr"]) {
    const t = manifest.description[l];
    assert.ok(t.split(/\s+/).length <= 20, t); assert.equal((t.match(/\./g) ?? []).length, 1, "one sentence"); assert.ok(!/:/.test(t));
  }
  assert.match(manifest.description.en, /Beta/); assert.match(manifest.description.fr, /bêta/);
});

test("#15 a legal page that is not online says the action, one that is out of date says why; no internal state word", () => {
  for (const [l, a, b] of [[en, "To publish", "To review, details changed"], [fr, "À publier", "À relire, coordonnées changées"]]) {
    assert.equal(l.legalState_none, a); assert.equal(l.legalState_changed, b);
    assert.ok(l.legalNoneTip.length <= 60);
  }
});

test("#4 a stock of zero says « Sold out »; « Low stock » only while some are left; a variant that is gone says it in the tooltip", async () => {
  const ctx = mk({ locale: "fr" });
  await product(ctx, { title: "Zero", onHand: "0" });
  await product(ctx, { title: "Two", onHand: "2" });
  await product(ctx, { title: "Many", onHand: "50" });
  const table = async () => (await panel(ctx)).find((b) => b.type === "table" && b.columns[0] === "Produit");
  const by = Object.fromEntries((await table()).rows.map((r) => [cellText(r[0]), r]));
  assert.equal(by.Zero[2].text, "Épuisé"); assert.equal(by.Zero[3].switch.note, undefined);
  assert.equal(by.Two[2].text, "2"); assert.equal(by.Two[3].switch.note, "Stock bas");
  assert.equal(by.Many[2].text, "50"); assert.equal(by.Many[3].switch.note, undefined);
  const p = await product(ctx, { title: "Sizes", onHand: "4" });
  await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Large", price: "24.00", onHand: "0" });
  const row = (await table()).rows.find((r) => cellText(r[0]) === "Sizes");
  assert.match(row[2].title, /Large: Épuisé/);
  assert.equal(row[2].text, "4", "one option is gone, the other is not: the sum is shown");
});

test("#20 no small checkbox is left in the administration: a yes/no is a switch whose whole label is the target", async () => {
  for (const f of ["admin.mjs", "promoadmin.mjs"]) assert.doesNotMatch(fs.readFileSync(`${DIR}/${f}`, "utf8"), /kind: "checkbox"/, f);
  const code = (await panel(mk(), { tab: "promos", promo: "new" })).find((b) => b.type === "adminForm" && b.action === "savePromoCode");
  assert.equal(code.fields.find((f) => f.name === "confirmFull").kind, "switch");
});
