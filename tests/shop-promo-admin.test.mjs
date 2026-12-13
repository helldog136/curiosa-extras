// Shop (experimental, not published): the DISCOUNT-CODE SCREEN (A7). The tab "Promo codes": the list (live search, status switch with no repeated word, one visible action and a menu, an empty state with one action),
// the window (short path = a code and a discount, dates and limits folded), the preview computed with `priceOrder`, the confirmation of a code at 100 %, the setting a limited code needs, the dates in the site's
// time zone, the cart field of the public page, and the privacy sentence. All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems, errorMessageProblems, forbiddenWords, toneProblems } from "./helpers/ergonomics.mjs";
import { splitActions, cellText } from "@/core/adminkit/table";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const en = readJson("locales/en.json"), fr = readJson("locales/fr.json"), manifest = readJson("module.json");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");
const Promo = await import("../modules/shop/promo.mjs");
const PA = await import("../modules/shop/promoadmin.mjs");

let n = 0;
function mk({ rights = ["manage", "setup"], locale = "en", store, settings = { singleServer: true }, timezone = "UTC" } = {}) {
  const ctx = fakeCtx({ mailConfigured: true, key: `pa7${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings, timezone, logEvents: manifest.logEvents, site: { name: "Atelier", tagline: "", logo: null } });
  ctx.api.store = store ?? memStore({ start: Date.now() - 3_600_000 });
  openShop(ctx);
  ctx.instance.id = `pid${n}`;
  const set = new Set(rights);
  ctx.can = (r) => set.has(r);
  return ctx;
}
async function product(ctx, price = "15.50", over = {}) {
  const r = D.normaliseProduct({ title: "Plush fox", price, stockMode: "unlimited", published: "on", ...over });
  return D.getProduct(ctx, await D.saveProduct(ctx, null, r.value));
}
const panel = (ctx, query = {}) => def.adminPanel(ctx, { query });
const inTab = (blocks) => blocks.filter((b) => b.tab === "promos");
const tableOf = (blocks) => inTab(blocks).find((b) => b.type === "table");
const formOf = (blocks) => inTab(blocks).find((b) => b.type === "adminForm");
const save = (ctx, over = {}) => def.adminActions.savePromoCode.run(ctx, { id: "", code: "summer 20", kind: "percent", value: "20", ...over });
const rowsOf = (ctx) => ctx.api.store.dump("promos").map((r) => r.data);
const problems = (blocks, opts) => adminPageErgonomicsProblems(blocks, opts).map((p) => `${p.rule} ${p.message}`);
const spaces = (text) => String(text).replace(/[\u00a0\u202f]/g, " ");   // French writes a no-break space before "%" and "€"
const fold = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const search = (table, text) => table.rows.filter((r) => fold(text).split(/\s+/).filter(Boolean).every((w) => fold(r.map(cellText).join(" ")).includes(w)));

// ── The tab ─────────────────────────────────────────────────────────────────────────────────────────────────────
test("the tab: declared by the manifest, every block of it asks for it, and only the people who manage the shop see it", async () => {
  assert.deepEqual(manifest.tabs, [{ id: "promos", label: { en: "Promo codes", fr: "Codes promo" }, panel: true }, { id: "workshop", label: { en: "Workshop", fr: "Atelier" }, panel: true }, { id: "pairings", label: { en: "Paired shops", fr: "Boutiques jumelées" }, panel: true }]);
  const ctx = mk();
  const blocks = inTab(await panel(ctx));
  assert.deepEqual(blocks.map((b) => b.type), ["markdown", "links", "table"]);
  assert.equal(blocks[0].text, "Codes your customers type in the cart to get a discount.", "one sentence says what the page is for (R1)");
  assert.equal((await panel(ctx)).filter((b) => b.tab && b.tab !== "promos").length, 0, "the other blocks stay in the main tab");
  const viewer = mk({ rights: [], store: ctx.api.store });
  assert.equal(inTab(await panel(viewer)).length, 0, "without the right to manage the shop, nothing of it is drawn");
  assert.equal(inTab(await panel(viewer, { promo: "new" })).length, 0, "not even the window, whatever the address says");
  for (const name of ["savePromoCode", "previewPromo", "setPromoEnabled", "deletePromoCode"]) {
    assert.equal(def.adminActions[name].right, "manage", name);
    assert.deepEqual(await def.adminActions[name].run(viewer, { id: "x", code: "ABC", kind: "percent", value: "10" }), { error: en.noRight }, `${name} checks the right again`);
  }
});
test("the empty list says what to do with ONE action, offers an example code, and the page passes the kit", async () => {
  const ctx = mk();
  const blocks = await panel(ctx);
  const t = tableOf(blocks), links = inTab(blocks).find((b) => b.type === "links");
  assert.equal(t.empty, "No code yet. Add one, for example SUMMER20.");
  assert.equal(t.searchable, true); assert.equal(t.pageSize, 50); assert.deepEqual(t.columns, ["Code", "Discount", "Used", "Status"], "no code has dates: no empty column"); assert.deepEqual(t.filters, [{ column: 3 }]); assert.deepEqual(t.truncate, [0]);
  assert.deepEqual(links.items, [{ label: "Add a code", href: "?tab=promos&promo=new", presentation: "dialog" }], "the one action opens the window");
  assert.equal(inTab(blocks).filter((b) => b.type === "adminForm").length, 0, "no second form beside it");
  assert.deepEqual(problems(blocks), []);
});

// ── The list ────────────────────────────────────────────────────────────────────────────────────────────────────
test("the list: what tells the codes apart, a switch with no state word, the exception in a note, one visible action and a menu", async () => {
  const ctx = mk({ timezone: "Europe/Brussels" });
  const p = await product(ctx);
  const day = 24 * 3_600_000;
  assert.ok((await save(ctx, { code: "summer20", period: "2026-12-01/2026-12-24" })).ok);
  assert.ok((await save(ctx, { code: "five", kind: "fixed", value: "5,00", maxUses: "10", minOrder: "20.00", product: p.id })).ok);
  assert.ok((await save(ctx, { code: "old", value: "10", period: `${new Date(Date.now() - 9 * day).toISOString().slice(0, 10)}/${new Date(Date.now() - 2 * day).toISOString().slice(0, 10)}` })).ok);
  const id = (await Promo.findPromo(ctx, "SUMMER20")).id;
  assert.ok((await def.adminActions.setPromoEnabled.run(ctx, { id, enabled: "0" })).ok);
  const blocks = await panel(ctx), t = tableOf(blocks);
  assert.deepEqual(t.columns, ["Code", "Discount", "Dates", "Used", "Status"]);
  const byCode = Object.fromEntries(t.rows.map((r) => [cellText(r[0]), r]));
  assert.deepEqual(Object.keys(byCode).sort(), ["FIVE", "OLD", "SUMMER20"]);
  assert.equal(cellText(byCode.SUMMER20[1]), "−20%"); assert.equal(cellText(byCode.FIVE[1]), "−€5.00");
  assert.equal(byCode.FIVE[1].title, "Minimum order €20.00 · Only on Plush fox");
  assert.equal(spaces(byCode.SUMMER20[2]), "Dec 1 – 24, 2026", "a short range, the month in letters"); assert.ok(!/ /.test(byCode.SUMMER20[2]), "no space that can break the line"); assert.equal(byCode.FIVE[2], "–", "no dates: a dash among the others");
  assert.deepEqual([byCode.SUMMER20[3], byCode.FIVE[3]], ["0", "0 of 10"]);
  const sw = (code) => byCode[code][4].switch;
  assert.deepEqual([sw("SUMMER20").on, sw("FIVE").on, sw("OLD").on], [false, true, false], "a code whose dates are over is not shown as on");
  assert.match((await def.adminActions.setPromoEnabled.run(ctx, { id: (await Promo.findPromo(ctx, "OLD")).id, enabled: "1" })).error, /has ended/, "turning it on says to change the dates");
  assert.deepEqual([sw("SUMMER20").note, sw("FIVE").note, sw("OLD").note], ["Paused", undefined, "Ended"], "a word only for the exception (R37)");
  assert.equal(sw("FIVE").label, "Code FIVE"); assert.equal(sw("FIVE").onText, "Active"); assert.equal(sw("FIVE").offText, "Paused"); assert.equal(sw("FIVE").action, "setPromoEnabled");
  assert.deepEqual([...new Set(t.rows.map((r) => cellText(r[4])))].sort(), ["Active", "Ended", "Paused"], "pills to filter with");
  const { visible, menu } = splitActions(t.rowActions);
  assert.deepEqual(visible.map((a) => a.label), ["Edit"]); assert.deepEqual(menu.map((a) => a.label), ["Delete the code"]);
  assert.equal(t.rowActions[0].presentation, "dialog"); assert.equal(t.rowActions[1].danger, true);
  assert.match(t.rowActions[1].confirm, /stops working at once, even in carts\. Uses already paid stay in their orders\./, "says what is lost (R24)");
  assert.deepEqual(search(t, "five").map((r) => cellText(r[0])), ["FIVE"]);
  assert.deepEqual(search(t, "paused summer").map((r) => cellText(r[0])), ["SUMMER20"], "searches what is shown, status included");
  assert.deepEqual(problems(blocks), []);
  const frCtx = mk({ locale: "fr", store: ctx.api.store, timezone: "Europe/Brussels" });
  const ft = tableOf(await panel(frCtx));
  assert.deepEqual(ft.columns, ["Code", "Réduction", "Dates", "Utilisations", "Statut"]);
  const fr20 = ft.rows.find((r) => cellText(r[0]) === "SUMMER20");
  assert.equal(spaces(cellText(fr20[1])), "−20 %"); assert.equal(fr20[4].switch.note, "En pause"); assert.match(spaces(fr20[2]), /^1.24 déc\. 2026$/);
});
test("the status says used up and not started, and a limited code says it is not applied when the site is not declared to run on one server", async () => {
  const ctx = mk();
  assert.ok((await save(ctx, { code: "ONE", maxUses: "1" })).ok);
  assert.ok((await save(ctx, { code: "TWO", perPerson: "on" })).ok);
  assert.ok((await save(ctx, { code: "LATER", period: "2099-01-01/2099-01-31" })).ok);
  const one = await Promo.findPromo(ctx, "ONE");
  await ctx.api.store.add("promoUses", { promoId: one.id, code: "ONE", cartId: "c", orderId: "o", personKey: "", state: "confirmed", expiresAt: null, amountCents: 100, confirmedAt: Date.now() }, { key: one.id });
  const status = async (c) => Object.fromEntries(tableOf(await panel(c)).rows.map((r) => [cellText(r[0]), r[4].switch.note]));
  assert.deepEqual(await status(ctx), { ONE: "Used up", TWO: undefined, LATER: "Upcoming" });
  const off = mk({ store: ctx.api.store, settings: {} });
  assert.deepEqual(await status(off), { ONE: "Used up", TWO: "Not applied", LATER: "Upcoming" }, "the setting is turned off afterwards: the code that needs it says it is not applied");
});

// ── The window ──────────────────────────────────────────────────────────────────────────────────────────────────
test("the window of a new code: a code, a type of discount and a value in view (one click); dates and limits folded; one main verb; nothing destructive", async () => {
  const ctx = mk();
  await product(ctx, "12.50"); await product(ctx, "9.00", { title: "Mug" });
  const f = formOf(await panel(ctx, { tab: "promos", promo: "new" }));
  assert.equal(f.presentation, "dialog"); assert.equal(f.cancelHref, "?tab=promos"); assert.equal(f.title, "New code"); assert.equal(f.submitLabel, "Create the code");
  const shown = f.fields.filter((x) => x.kind !== "hidden" && !x.folded);
  assert.deepEqual(shown.map((x) => x.name), ["code", "kind", "value"], "tâche principale : un code et une réduction ; champs visibles : 3 ; clics : 1");
  assert.deepEqual(f.fields.filter((x) => x.folded).map((x) => x.name), ["period", "maxUses", "perPerson", "minOrder", "product", "confirmFull"]);
  assert.deepEqual(f.fields.find((x) => x.name === "kind").options.map((o) => o.label), ["Percentage (%)", "Amount (EUR)"], "two choices, the unit written in the choice");
  assert.equal(f.fields.find((x) => x.name === "kind").value, "percent");
  assert.equal(f.fields.find((x) => x.name === "period").kind, "period", "one control for the dates (R6)"); assert.equal(f.fields.find((x) => x.name === "period").openEnded, true);
  assert.equal(f.fields.find((x) => x.name === "code").help, "One code per order, no stacking.");
  assert.deepEqual(f.fields.find((x) => x.name === "product").options.map((o) => o.label), ["All products", "Plush fox", "Mug"]);
  assert.equal(f.secondaryAction, undefined, "a new code has nothing to delete");
  assert.deepEqual(f.extraActions, [{ label: "Preview the discount", action: "previewPromo" }]);
  assert.ok(f.fields.filter((x) => x.help).every((x) => x.help.length <= 60 || ["period", "perPerson", "confirmFull"].includes(x.name)), "a short help, a longer one goes into the bubble");
  assert.deepEqual(problems(await panel(ctx, { tab: "promos", promo: "new" })), []);
  const fr_ = formOf(await panel(mk({ locale: "fr", store: ctx.api.store }), { tab: "promos", promo: "new" }));
  assert.equal(fr_.submitLabel, "Créer le code"); assert.equal(fr_.fields.find((x) => x.name === "code").example, "ETE20");
});
test("the window of an existing code: its values, the exact amounts, a delete button that says what is lost, the target kept", async () => {
  const ctx = mk({ timezone: "Europe/Brussels" });
  const a = await product(ctx), b = await product(ctx, "9.00", { title: "Mug" });
  assert.ok((await save(ctx, { code: "TWO", kind: "fixed", value: "5.50", period: "2026-12-01/2026-12-24", maxUses: "20", perPerson: "on", minOrder: "30", product: a.id })).ok);
  const id = (await Promo.findPromo(ctx, "TWO")).id;
  const f = formOf(await panel(ctx, { tab: "promos", promo: id }));
  const val = (name) => f.fields.find((x) => x.name === name).value;
  assert.deepEqual([val("id"), val("code"), val("kind"), val("value"), val("period"), val("maxUses"), val("perPerson"), val("minOrder"), val("product")], [id, "TWO", "fixed", "5.50", "2026-12-01/2026-12-24", "20", "on", "30.00", a.id]);
  assert.equal(f.title, "Edit the code"); assert.equal(f.submitLabel, "Save the code");
  assert.equal(f.secondaryAction.label, "Delete the code"); assert.match(f.secondaryAction.confirm, /Uses already paid stay in their orders/); assert.equal(f.secondaryAction.action, "deletePromoCode");
  // a code that targets several products (not made by this window) keeps them unless the person chooses another target
  assert.ok((await Promo.savePromo(ctx, id, { code: "TWO", kind: "fixed", cents: 550, productIds: [a.id, b.id] })).ok);
  const f2 = formOf(await panel(ctx, { tab: "promos", promo: id }));
  assert.equal(f2.fields.find((x) => x.name === "product").value, "keep"); assert.equal(f2.fields.find((x) => x.name === "product").options.at(-1).label, "2 chosen products");
  assert.ok((await save(ctx, { id, code: "TWO", kind: "fixed", value: "5.50", product: "keep" })).ok);
  assert.deepEqual((await Promo.getPromo(ctx, id)).productIds, [a.id, b.id]);
  const gone = await panel(ctx, { tab: "promos", promo: "zzzzzz" });
  assert.equal(gone.find((b2) => b2.type === "banner" && b2.tab === "promos").text, "Not found.");
});

// ── Saving ──────────────────────────────────────────────────────────────────────────────────────────────────────
test("saving: the code is normalised, a percentage becomes hundredths, an amount becomes cents, an empty field is no limit", async () => {
  const ctx = mk();
  assert.deepEqual(await save(ctx, { code: " summer 20 ", value: "12,5" }), { ok: "Saved." });
  assert.deepEqual(await save(ctx, { code: "five", kind: "fixed", value: "5" }), { ok: "Saved." });
  const [a, b] = rowsOf(ctx);
  assert.deepEqual([a.code, a.kind, a.valueBp, a.startsAt, a.endsAt, a.maxUses, a.perPerson, a.minOrderCents, a.productIds, a.enabled], ["SUMMER20", "percent", 1250, null, null, null, false, 0, null, true]);
  assert.deepEqual([b.code, b.kind, b.cents], ["FIVE", "fixed", 500]);
  const id = (await Promo.findPromo(ctx, "FIVE")).id;
  assert.ok((await save(ctx, { id, code: "five", kind: "fixed", value: "6.25" })).ok);
  assert.equal(rowsOf(ctx).length, 2, "the same id changes the code, it does not add one");
  assert.equal((await Promo.getPromo(ctx, id)).cents, 625);
  assert.equal((await Promo.getPromo(ctx, id)).enabled, true);
  assert.deepEqual(await def.adminActions.savePromoCode.run(ctx, { id: "nope1", code: "x1", kind: "percent", value: "5" }), { error: "Not found." });
});
test("saving: every refusal is a sentence under its field with what to do and an example, in both languages", async () => {
  const ctx = mk();
  const all = [];
  const refused = async (over, ...fields) => {
    const r = await save(ctx, over);
    assert.deepEqual(Object.keys(r.errors ?? {}).sort(), fields.sort(), JSON.stringify(over));
    all.push(...Object.values(r.errors));
    return r.errors;
  };
  await refused({ code: "x" }, "code");
  await refused({ value: "0" }, "value");
  await refused({ value: "150" }, "value");
  await refused({ value: "abc" }, "value");
  await refused({ kind: "fixed", value: "0" }, "value");
  await refused({ kind: "fixed", value: "1.234" }, "value");
  await refused({ period: "12-01/12-24" }, "period");
  await refused({ period: "2026-12-24/2026-12-01" }, "period");
  await refused({ period: "2026-02-30/2026-03-01" }, "period");
  await refused({ maxUses: "0" }, "maxUses");
  await refused({ maxUses: "1.5" }, "maxUses");
  await refused({ minOrder: "abc" }, "minOrder");
  await refused({ product: "zzzzzz" }, "product");
  await refused({ value: "100" }, "confirmFull");
  assert.ok((await save(ctx)).ok);
  await refused({ code: "SUMMER20" }, "code");
  assert.equal(rowsOf(ctx).length, 1, "nothing was kept by a refusal");
  for (const text of all) assert.deepEqual(errorMessageProblems(text), [], text);
  assert.deepEqual(all.flatMap((x) => [...forbiddenWords(x), ...toneProblems(x, "en")]), []);
  const frCtx = mk({ locale: "fr", store: ctx.api.store });
  const r = await save(frCtx, { code: "x" });
  assert.equal(r.errors.code, "Écrivez 2 à 32 lettres ou chiffres, par exemple ETE20.");
});
test("a code at 100 % needs the box ticked in the window, and the box is the field in error when it is missing", async () => {
  const ctx = mk();
  const r = await save(ctx, { code: "FREE", value: "100" });
  assert.deepEqual(r.errors, { confirmFull: "Tick this box to give everything, or write a smaller discount, for example 10." });
  assert.equal(rowsOf(ctx).length, 0);
  assert.ok((await save(ctx, { code: "FREE", value: "100", confirmFull: "on" })).ok);
  assert.equal(rowsOf(ctx)[0].valueBp, 10_000);
  const id = (await Promo.findPromo(ctx, "FREE")).id;
  const f = formOf(await panel(ctx, { tab: "promos", promo: id }));
  assert.equal(f.fields.find((x) => x.name === "confirmFull").value, "on", "an existing 100 % code opens ticked: changing its dates does not ask again");
  assert.ok((await save(ctx, { id, code: "FREE", value: "100", confirmFull: "on", maxUses: "" })).ok);
  assert.match(en.promoConfirmFullHelp, /total of 0 is refused at the checkout/, "the box says what a total of 0 does");
  assert.match(fr.promoConfirmFullHelp, /refusé à la caisse/);
});
test("a limited code needs the one-server setting: the refusal is under the limit field and says where to turn it on; the banner offers the setting", async () => {
  const off = mk({ settings: {} });
  const r1 = await save(off, { maxUses: "5" });
  assert.deepEqual(r1.errors, { maxUses: "Turn on the setting “This site runs on one server” in the Settings tab, or remove this limit." });
  const r2 = await save(off, { perPerson: "on" });
  assert.deepEqual(Object.keys(r2.errors), ["perPerson"]);
  assert.equal(rowsOf(off).length, 0);
  assert.ok((await save(off, { code: "OPEN" })).ok, "a code with no limit works everywhere");
  const f = formOf(await panel(off, { tab: "promos", promo: "new" }));
  assert.equal(f.fields.find((x) => x.name === "maxUses").help, "Needs “This site runs on one server”, which is off.", "the state is shown, not an instruction that may not apply");
  assert.match(f.fields.find((x) => x.name === "perPerson").help, /^Needs “This site runs on one server”, which is off\. Counted by e-mail address/);
  assert.equal(inTab(await panel(off)).some((b) => b.type === "banner"), false, "no banner while no code is limited");
  const on = mk({ store: off.api.store });
  assert.ok((await save(on, { code: "FIVE", maxUses: "5" })).ok);
  assert.equal(formOf(await panel(on, { tab: "promos", promo: "new" })).fields.find((x) => x.name === "maxUses").help, "Empty: unlimited.");
  assert.equal(inTab(await panel(on)).some((b) => b.type === "banner"), false, "the setting is on: nothing to say");
  const back = mk({ store: off.api.store, settings: {} });
  const banner = inTab(await panel(back)).find((b) => b.type === "banner");
  assert.deepEqual([banner.text, banner.href, banner.tone], ["Codes with limited uses are not applied: the setting “This site runs on one server” is off.", "?tab=settings", "warning"]);
  const noSetup = mk({ store: off.api.store, settings: {}, rights: ["manage"] });
  assert.equal(inTab(await panel(noSetup)).some((b) => b.type === "banner"), false, "the person who cannot open the setting is not sent to it");
  const fid = (await Promo.findPromo(on, "FIVE")).id;
  assert.deepEqual(await def.adminActions.setPromoEnabled.run(back, { id: fid, enabled: "0" }), { ok: "Saved." });
  assert.deepEqual(await def.adminActions.setPromoEnabled.run(back, { id: fid, enabled: "1" }), { error: en.promoErrOneServer }, "turning it on again is refused with the same words");
  assert.deepEqual(await def.adminActions.setPromoEnabled.run(on, { id: fid, enabled: "1" }), { ok: "Saved." });
  assert.deepEqual(await def.adminActions.setPromoEnabled.run(on, { id: "nope1", enabled: "1" }), { error: "Not found." });
});
test("the one-use-per-person help says what it does not do and how long the count lasts, in a bubble, in both languages", () => {
  assert.match(en.promoPerPersonHelp, /not fraud protection/); assert.match(en.promoPerPersonHelp, /alias of the same mailbox/); assert.match(en.promoPerPersonHelp, /until the order's customer data is erased/);
  assert.match(fr.promoPerPersonHelp, /pas une protection contre la fraude/); assert.match(fr.promoPerPersonHelp, /alias de la même boîte/); assert.match(fr.promoPerPersonHelp, /jusqu'à l'effacement des données client de la commande/);
  assert.ok(en.promoPerPersonHelp.length > 60 && fr.promoPerPersonHelp.length > 60, "longer than a visible help: the core puts it in the bubble");
});

// ── Dates ───────────────────────────────────────────────────────────────────────────────────────────────────────
test("dates: whole days of the site's time zone, the last day included, open ends, round trip, a yearly period refused", async () => {
  const zone = "Europe/Brussels";
  const r = PA.readPeriod("2026-12-01/2026-12-24", zone);
  assert.equal(new Date(r.startsAt).toISOString(), "2026-11-30T23:00:00.000Z", "midnight in Brussels in winter");
  assert.equal(new Date(r.endsAt).toISOString(), "2026-12-24T23:00:00.000Z", "the 24th is included: it ends when the 25th starts");
  const summer = PA.readPeriod("2026-07-01/2026-07-01", zone);
  assert.equal(new Date(summer.startsAt).toISOString(), "2026-06-30T22:00:00.000Z"); assert.equal(summer.endsAt - summer.startsAt, 24 * 3_600_000);
  const change = PA.readPeriod("2026-03-29/2026-03-29", zone);   // the clock moves forward: a day of 23 hours
  assert.equal(change.endsAt - change.startsAt, 23 * 3_600_000);
  const utc = PA.readPeriod("2026-12-01/2026-12-24", "UTC"), ny = PA.readPeriod("2026-12-01/2026-12-24", "America/New_York");
  assert.equal(new Date(utc.startsAt).toISOString(), "2026-12-01T00:00:00.000Z"); assert.equal(new Date(ny.startsAt).toISOString(), "2026-12-01T05:00:00.000Z");
  assert.deepEqual(PA.readPeriod("2026-12-01/", zone).endsAt, null); assert.deepEqual(PA.readPeriod("/2026-12-24", zone).startsAt, null);
  assert.deepEqual(PA.readPeriod("", zone), { ok: true, startsAt: null, endsAt: null });
  assert.deepEqual([PA.readPeriod("11-01/11-30", zone).error, PA.readPeriod("/", zone).error, PA.readPeriod("2026-13-01/2026-13-02", zone).error, PA.readPeriod("nonsense", zone).error], ["yearly", "period", "period", "period"]);
  for (const value of ["2026-12-01/2026-12-24", "2026-12-01/", "/2026-12-24", "2026-03-29/2026-03-29", ""]) {
    const p = PA.readPeriod(value, zone);
    assert.equal(PA.periodValue({ startsAt: p.startsAt, endsAt: p.endsAt }, zone), value, `round trip of "${value}"`);
  }
  const ctx = mk({ timezone: zone });
  assert.ok((await save(ctx, { code: "WIN", period: "2026-12-01/2026-12-24" })).ok);
  const p = await Promo.findPromo(ctx, "WIN");
  assert.deepEqual([p.startsAt, p.endsAt], [Date.parse("2026-11-30T23:00:00Z"), Date.parse("2026-12-24T23:00:00Z")]);
  assert.equal((await save(ctx, { code: "YEAR", period: "11-01/11-30" })).errors.period, "A code cannot come back every year. Pick dates with a year, for example 1 December 2026.");
  // a code made elsewhere with exact moments keeps them when the window did not change the dates
  const exact = await Promo.savePromo(ctx, null, { code: "EXACT", kind: "percent", valueBp: 1000, startsAt: Date.parse("2026-12-01T09:30:00Z"), endsAt: Date.parse("2026-12-24T17:45:00Z") });
  const before = await Promo.getPromo(ctx, exact.id);
  assert.ok((await save(ctx, { id: exact.id, code: "EXACT", value: "10", period: PA.periodValue(before, zone), maxUses: "" })).ok);
  assert.deepEqual([(await Promo.getPromo(ctx, exact.id)).startsAt, (await Promo.getPromo(ctx, exact.id)).endsAt], [before.startsAt, before.endsAt]);
  assert.equal(PA.statusOf(ctx, p, 0, Date.parse("2026-12-24T22:59:59Z")), "active"); assert.equal(PA.statusOf(ctx, p, 0, Date.parse("2026-12-24T23:00:00Z")), "ended");
});

// ── The preview ─────────────────────────────────────────────────────────────────────────────────────────────────
test("the preview says what the code gives on one product, computed by priceOrder: the number shown is the number charged", async () => {
  const ctx = mk();
  const p = await product(ctx, "15.50");
  const preview = (over) => def.adminActions.previewPromo.run(ctx, { id: "", code: "x1", kind: "percent", value: "20", ...over });
  assert.deepEqual(await preview({}), { ok: "−20% takes €3.10 off “Plush fox” (€15.50)." }, "the example of the plan: −20 % gives −3.10 €");
  const lines = [{ productId: p.id, unitCents: 1550, qty: 1, taxRate: 0 }];
  assert.equal(Promo.discountOn({ kind: "percent", valueBp: 2000, minOrderCents: 0, productIds: null }, lines), 310, "the same function the cart uses");
  assert.deepEqual(await preview({ value: "12,5" }), { ok: "−12.5% takes €1.93 off “Plush fox” (€15.50)." }, "rounded down, never up");
  assert.deepEqual(await preview({ kind: "fixed", value: "5" }), { ok: "−€5.00 takes €5.00 off “Plush fox” (€15.50)." });
  assert.deepEqual(await preview({ kind: "fixed", value: "50" }), { ok: "−€50.00 is more than “Plush fox” costs (€15.50): the code takes €15.50 off, never more." }, "the ceiling");
  assert.deepEqual(await preview({ value: "100", confirmFull: "on" }), { ok: "−100% takes €15.50 off “Plush fox” (€15.50)." });
  assert.deepEqual(await preview({ minOrder: "20.00" }), { ok: "“Plush fox” (€15.50) is under the minimum order of €20.00: this code gives nothing on this item alone." });
  const mug = await product(ctx, "9.00", { title: "Mug" });
  assert.deepEqual(await preview({ product: mug.id }), { ok: "−20% takes €1.80 off “Mug” (€9.00)." }, "the targeted product is the one shown");
  assert.deepEqual((await preview({ value: "0" })).errors, { value: en.promoErrPercent }, "an error under the field, nothing computed");
  assert.equal(rowsOf(ctx).length, 0, "a preview saves nothing");
  const empty = mk();
  assert.deepEqual(await def.adminActions.previewPromo.run(empty, { id: "", code: "x1", kind: "percent", value: "20" }), { ok: "Add a product to see what this code gives." });
  const frCtx = mk({ locale: "fr", store: ctx.api.store });
  assert.equal(spaces((await def.adminActions.previewPromo.run(frCtx, { id: "", code: "x1", kind: "percent", value: "20" })).ok), "−20 % retire 3,10 € sur « Plush fox » (15,50 €).");
});

// ── Switch and delete ───────────────────────────────────────────────────────────────────────────────────────────
test("the switch says the state wanted (twice the same is the same), and deleting a code takes its discount out of the carts holding it", async () => {
  const ctx = mk();
  const p = await product(ctx, "15.50");
  assert.ok((await save(ctx, { code: "SUMMER20" })).ok);
  const id = (await Promo.findPromo(ctx, "SUMMER20")).id;
  for (let i = 0; i < 2; i++) assert.deepEqual(await def.adminActions.setPromoEnabled.run(ctx, { id, enabled: "0" }), { ok: "Saved." });
  assert.equal((await Promo.getPromo(ctx, id)).enabled, false);
  assert.ok((await def.adminActions.setPromoEnabled.run(ctx, { id, enabled: "1" })).ok);
  assert.equal((await Promo.getPromo(ctx, id)).enabled, true);
  const added = await C.addToCart(ctx, null, { productId: p.id, variantId: p.variants[0].id, qty: 1 });
  assert.equal((await C.applyPromo(ctx, added.token, "summer20", { ip: "i1" })).discountCents, 310);
  assert.equal((await C.viewCart(ctx, added.token)).discount, 310);
  assert.deepEqual(await def.adminActions.deletePromoCode.run(ctx, { id }), { ok: "Deleted." });
  assert.equal(rowsOf(ctx).length, 0);
  const view = await C.viewCart(ctx, added.token);
  assert.deepEqual([view.discount, view.promoCode], [0, ""], "the code is gone from the cart at once");
  assert.deepEqual(await def.adminActions.deletePromoCode.run(ctx, { id }), { ok: "Deleted." }, "twice is the same");
  assert.ok((await save(ctx, { code: "SUMMER20" })).ok, "the text can be used again, as a new code");
  assert.equal(ctx.api.store.dump("promoUses").length, 1, "the use already taken stays as the journal");
});

// ── The cart field of the public page ───────────────────────────────────────────────────────────────────────────
test("the public page offers the field to type a code only when a code is turned on, and carries the texts it needs", async () => {
  const ctx = mk();
  await product(ctx);
  const html = async (c) => (await def.page(c, { segments: [] })).blocks[0].html;
  assert.doesNotMatch(await html(ctx), /data-promo/, "no code: no field");
  assert.ok((await save(ctx, { code: "SUMMER20" })).ok);
  const h = await html(ctx);
  assert.match(h, /data-promo="1"/);
  const data = JSON.parse(h.match(/data-t="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
  assert.deepEqual([data.promoOpen, data.promoLabel, data.promoApply, data.promoRemove, data.promoLine], ["Promo code", "Your code", "Apply the code", "Remove the code", "Discount ({code})"]);
  assert.equal(data.promoInvalid, en.promoInvalid, "the one sentence of refusal, exactly as the server writes it");
  const id = (await Promo.findPromo(ctx, "SUMMER20")).id;
  await def.adminActions.setPromoEnabled.run(ctx, { id, enabled: "0" });
  assert.doesNotMatch(await html(ctx), /data-promo/, "every code paused: no field");
  const frData = JSON.parse((await def.page(mk({ locale: "fr", store: ctx.api.store }), { segments: [] })).blocks[0].html.match(/data-t="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'"));
  assert.deepEqual([frData.promoOpen, frData.promoApply, frData.promoLine], ["Code promo", "Appliquer le code", "Réduction ({code})"]);
  assert.equal(frData.promoInvalid, fr.promoInvalid, "a French page carries the French sentence of refusal, an English one the English sentence");
  assert.notEqual(frData.promoInvalid, data.promoInvalid);
});
test("the cart script: the field is folded, a refusal shows the server's sentence under the field, the discount line has its own way out, the checkout reads a code that stopped being good", () => {
  const src = fs.readFileSync(`${DIR}/scripts/shop.js`, "utf8");
  assert.match(src, /root\.dataset\.promo === "1"/); assert.match(src, /el\("details", \{ "class": "sh-promo" \}/); assert.match(src, /post\("promo", \{ code: code \}/);
  assert.match(src, /var why = T\.promoInvalid \|\| T\.generic/, "the page's own sentence, in the visitor's language, guesses no reason");
  assert.doesNotMatch(src, /r\.body\.message/, "the server's message is never shown: it is written in the site's default language");
  assert.match(src, /T\.promoLine \|\| ""\)\.replace\("\{code\}", cart\.promoCode\)/); assert.match(src, /"\\u2212" \+ money\(cart\.discount\)/);
  assert.match(src, /errs\.promo\) \{ say\(T\.promoInvalid, true\); load\(\)/);
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(src));
  assert.match(fs.readFileSync(`${DIR}/public.mjs`, "utf8"), /\.sh-promo summary\{[^}]*min-height:44px/, "a target of 44 px");
});

// ── Words, privacy, README ──────────────────────────────────────────────────────────────────────────────────────
test("the privacy text says the person key of a one-use-per-person code is kept until the order's data is erased, in 500 characters, in both languages, and keeps its other facts", () => {
  const { en: pe, fr: pf } = manifest.privacy;
  assert.ok(pe.length <= 500 && pf.length <= 500, `${pe.length} / ${pf.length}`);
  assert.match(pe, /for the accounts/); assert.match(pf, /\(comptabilité\)/, "both languages say why the order data stays");
  assert.match(pe, /one-use-per-person code also keeps your e-mail in coded form, erased with the rest/); assert.match(pf, /Un code « une fois par personne » garde l'e-mail codé, effacé de même/);
  for (const [text, words] of [[pe, [/holds no personal data/, /a payment waiting for a refund/, /dispute/, /erased after the delay the site team has set/, /Only the site team reads them/, /private link/, /payment reference stay for the accounts/, /Number, items, amounts and payment/]], [pf, [/sans donnée personnelle/, /un paiement qui attend un remboursement/, /litige/, /effacés après le délai fixé/, /Seule l'équipe les lit/, /lien privé/, /référence du paiement restent/, /Numéro, articles, montants et/]]]) for (const w of words) assert.match(text, w);
});
test("the texts of the screen: same variables in both languages, no word the person should not read, short sentences, neutral wording", () => {
  const keys = Object.keys(en).filter((k) => /^promo/.test(k));
  assert.ok(keys.length > 50);
  const vars = (s) => (s.match(/\{[a-z]+\}/g) ?? []).sort().join();
  for (const k of keys) {
    assert.ok(k in fr, k); assert.equal(vars(en[k]), vars(fr[k]), k);
    assert.deepEqual([...forbiddenWords(en[k]), ...toneProblems(en[k], "en")], [], k);
    assert.deepEqual([...forbiddenWords(fr[k]), ...toneProblems(fr[k], "fr")], [], k);
  }
  assert.ok(Object.keys(en).filter((k) => /^promoErr/.test(k)).every((k) => /for example|By example/i.test(en[k]) || k === "promoErrOneServer"), "an example in every error that asks for a value");
});
test("README: the screen is described, the one-server setting is in one plain sentence with the multi-process limit, and the old to-do about the privacy text is gone", () => {
  const readme = fs.readFileSync(`${DIR}/README.md`, "utf8");
  assert.match(readme, /Promo codes/); assert.match(readme, /the setting "This site runs on one server" is on \(Settings tab\)\. Several servers on the same data are not tested/);
  assert.match(readme, /Several servers on the same data are not tested/);
  assert.match(readme, /one use per person[^.]*until the order's customer data is erased/i);
  assert.doesNotMatch(readme, /does not yet say that a code limited/, "the privacy text now says it");
  assert.doesNotMatch(readme, /no screen for discount codes/);
  assert.doesNotMatch(readme, /sell for real|lawyer|accountant/i);
});

// ── Phase review (A8): an amount that covers everything, the paid uses, the delete message, the cart flag ──────────────
test("an amount as high as the CHEAPEST targeted price needs the same box as 100 %; a smaller amount does not; the preview never asks", async () => {
  const ctx = mk();
  const fox = await product(ctx, "15.50"), mug = await product(ctx, "9.00", { title: "Mug" });
  const huge = await save(ctx, { code: "HUGE", kind: "fixed", value: "100000" });
  assert.deepEqual(huge.errors, { confirmFull: en.promoErrFull }, "an enormous amount cannot go round the box");
  assert.equal(rowsOf(ctx).length, 0);
  assert.deepEqual((await save(ctx, { code: "EDGE", kind: "fixed", value: "15.50" })).errors, { confirmFull: en.promoErrFull }, "equal to the dearest price covers it");
  assert.deepEqual((await save(ctx, { code: "SMALL", kind: "fixed", value: "15.49" })).errors, { confirmFull: en.promoErrFull }, "15.49 gives the 9.00 mug away: the box, although it is under the dearest price");
  assert.deepEqual((await save(ctx, { code: "MUGEDGE", kind: "fixed", value: "9.00" })).errors, { confirmFull: en.promoErrFull }, "equal to the cheapest price covers it");
  assert.ok((await save(ctx, { code: "SMALL", kind: "fixed", value: "8.99" })).ok, "just under the cheapest: no box");
  assert.deepEqual((await save(ctx, { code: "MUGS", kind: "fixed", value: "9.00", product: mug.id })).errors, { confirmFull: en.promoErrFull }, "judged on the targeted products only");
  assert.ok((await save(ctx, { code: "MUGOK", kind: "fixed", value: "9.00", product: fox.id })).ok, "9.00 does not cover the targeted 15.50 product");
  assert.ok((await save(ctx, { code: "HUGE", kind: "fixed", value: "100000", confirmFull: "on" })).ok, "ticked: allowed");
  const id = (await Promo.findPromo(ctx, "HUGE")).id;
  assert.equal(formOf(await panel(ctx, { tab: "promos", promo: id })).fields.find((x) => x.name === "confirmFull").value, "on", "an existing code that covers everything opens ticked");
  assert.match((await def.adminActions.previewPromo.run(ctx, { id: "", code: "x1", kind: "fixed", value: "100000" })).ok, /the code takes €15\.50 off, never more/, "the preview shows the ceiling without asking");
  assert.ok((await save(ctx, { code: "FOXHI", kind: "fixed", value: "15.49", product: fox.id })).ok, "15.49 on the 15.50 fox alone: no box");
  assert.deepEqual((await save(ctx, { code: "FOXEQ", kind: "fixed", value: "15.50", product: fox.id })).errors, { confirmFull: en.promoErrFull });
  const two = [{ id: "a", variants: [{ price: 500 }, { price: 900 }] }, { id: "b", variants: [{ price: 2000 }] }];
  assert.ok(PA.coversAll({ kind: "fixed", cents: 500 }, two), "the cheapest variant of any product");
  assert.equal(PA.coversAll({ kind: "fixed", cents: 499 }, two), false);
  assert.equal(PA.coversAll({ kind: "fixed", cents: 500, productIds: ["b"] }, two), false, "targeting the dear product: judged on it only");
  assert.ok(PA.coversAll({ kind: "fixed", cents: 2000, productIds: ["b"] }, two));
  assert.ok(PA.coversAll({ kind: "percent", valueBp: 10_000 }, []), "100 % covers whatever there is");
  assert.equal(PA.coversAll({ kind: "fixed", cents: 100_000 }, []), false, "no product, nothing to cover");
});
test("the column of uses counts paid uses only; carts that hold a use are said only for a code with a limit", async () => {
  const ctx = mk();
  assert.ok((await save(ctx, { code: "OPEN" })).ok);
  assert.ok((await save(ctx, { code: "LIMITED", maxUses: "5" })).ok);
  const add = async (code, state, extra = {}) => { const p = await Promo.findPromo(ctx, code); await ctx.api.store.add("promoUses", { promoId: p.id, code, cartId: "c", orderId: "o", personKey: "", state, expiresAt: Date.now() + 600_000, amountCents: 100, confirmedAt: Date.now(), ...extra }, { key: p.id }); };
  await add("OPEN", "confirmed"); await add("OPEN", "reserved"); await add("LIMITED", "confirmed"); await add("LIMITED", "reserved"); await add("LIMITED", "reserved");
  const cells = Object.fromEntries(tableOf(await panel(ctx)).rows.map((r) => [cellText(r[0]), cellText(r[2])]));
  assert.deepEqual(cells, { OPEN: "1", LIMITED: "1 of 5, 2 in carts" });
  const fr_ = Object.fromEntries(tableOf(await panel(mk({ locale: "fr", store: ctx.api.store }))).rows.map((r) => [cellText(r[0]), cellText(r[2])]));
  assert.equal(fr_.LIMITED, "1 sur 5, 2 en attente dans des paniers");
});
test("deleting a code says that creating it again restarts its count", () => {
  assert.match(en.promoDeleteConfirm, /Creating the code again restarts its count at zero\./);
  assert.match(fr.promoDeleteConfirm, /Recréer le code remet son compte à zéro\./);
});
test("the cart flag is read from one small document, follows every change, and mends itself when it is missing or old", async () => {
  const ctx = mk();
  assert.equal(await Promo.anyEnabled(ctx), false);
  const reads = () => ctx.api.store.dump("promoFlag").length;
  assert.ok((await save(ctx, { code: "ON1" })).ok);
  assert.equal(await Promo.anyEnabled(ctx), true);
  const id = (await Promo.findPromo(ctx, "ON1")).id;
  await def.adminActions.setPromoEnabled.run(ctx, { id, enabled: "0" });
  assert.equal(await Promo.anyEnabled(ctx), false, "turned off: the field goes at once");
  await def.adminActions.setPromoEnabled.run(ctx, { id, enabled: "1" });
  assert.equal(await Promo.anyEnabled(ctx), true);
  await def.adminActions.deletePromoCode.run(ctx, { id });
  assert.equal(await Promo.anyEnabled(ctx), false, "deleted: the field goes at once");
  assert.equal(reads(), 1, "one document, rewritten, never one per change");
  // A wrong flag (a write that was lost) is recomputed once it is older than a minute; a fresh one is trusted without reading the codes.
  await ctx.api.store.add("promos", { code: "RAW", kind: "percent", valueBp: 500, startsAt: null, endsAt: null, maxUses: null, perPerson: false, minOrderCents: 0, productIds: null, enabled: true, createdAt: Date.now() }, { key: "RAW" });
  assert.equal(await Promo.anyEnabled(ctx), false, "a fresh flag is trusted");
  assert.equal(await Promo.anyEnabled(ctx, Date.now() + 61_000), true, "an old flag is recomputed from the codes");
  const empty = mk();
  await empty.api.store.add("promos", { code: "OLDDATA", kind: "percent", valueBp: 500, startsAt: null, endsAt: null, maxUses: null, perPerson: false, minOrderCents: 0, productIds: null, enabled: true, createdAt: Date.now() }, { key: "OLDDATA" });
  assert.equal(await Promo.anyEnabled(empty), true, "no flag yet (data from before): it is computed");
});
