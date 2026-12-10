// Shop (experimental, not published): the PRODUCTS administration (task A2): the list (search, filter, switch, two visible actions, empty state with an example),
// the window of a product (short path, folded details), the variants edited one at a time, and the products stored before (old shape) that keep working.
// All data is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { memStore } from "./helpers/contactsStore.mjs";
import { openShop } from "./helpers/shopOpen.mjs";
import { adminPageErgonomicsProblems } from "./helpers/ergonomics.mjs";
import { splitActions, cellText } from "@/core/adminkit/table";

const DIR = new URL("../modules/shop", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const en = readJson("locales/en.json"), fr = readJson("locales/fr.json");
const def = (await import("../modules/shop/index.mjs")).default;
const D = await import("../modules/shop/data.mjs");
const C = await import("../modules/shop/cart.mjs");

let n = 0;
function mk({ rights = ["manage", "email.view"], locale = "en", store } = {}) {
  const ctx = fakeCtx({ mailConfigured: true, key: `pa${++n}`, basePath: "shop", moduleId: "shop", locale, defaultLocale: "en", locales: ["en", "fr"], messages: locale === "en" ? en : fr, settings: {}, site: { name: "Atelier", tagline: "", logo: null } });
  ctx.api.store = store ?? memStore();
  openShop(ctx);
  ctx.instance.id = `pid${n}`;
  const set = new Set(rights);
  ctx.can = (r) => set.has(r);
  return ctx;
}
/** A product as the window saves it. */
async function add(ctx, over = {}) {
  const r = await def.adminActions.saveProduct.run(ctx, { title: "Plush fox", price: "12.50", stockMode: "tracked", onHand: "3", ...over });
  assert.ok(r.ok, JSON.stringify(r));
  return (await D.listProducts(ctx)).at(-1);
}
const blocksOf = async (ctx, query = {}) => def.adminPanel(ctx, { query });
const tableOf = (blocks, first) => blocks.filter((b) => b.type === "table").find((b) => b.columns[0] === first);
const formOf = (blocks) => blocks.find((b) => b.type === "adminForm");
const shown = (form) => form.fields.filter((f) => f.kind !== "hidden" && !f.folded);
const problems = (blocks, opts) => adminPageErgonomicsProblems(blocks, opts).map((p) => `${p.rule} ${p.message}`);
/** What the list does in the browser, written out: the search keeps the rows whose displayed text holds every word (case and accents ignored). */
const fold = (t) => String(t).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const search = (table, text) => table.rows.filter((r) => fold(text).split(/\s+/).filter(Boolean).every((w) => fold(r.map(cellText).join(" ")).includes(w)));
const pills = (table, col) => [...new Set(table.rows.map((r) => cellText(r[col])))];

// ── The list ────────────────────────────────────────────────────────────────────────────────────────────────────
test("the products list: live search from the start, status pills, 50 per page, long names cut, one visible action and a menu", async () => {
  const ctx = mk();
  await add(ctx, { title: "Plush fox" });
  await add(ctx, { title: "Écharpe en laine" });
  const t = tableOf(await blocksOf(ctx), "Product");
  assert.equal(t.searchable, true); assert.equal(t.pageSize, 50); assert.deepEqual(t.truncate, [0]); assert.deepEqual(t.filters, [{ column: 3 }]);
  assert.deepEqual(t.columns, ["Product", "Price", "In stock", "Status"]);
  assert.deepEqual(search(t, "echarpe").map((r) => cellText(r[0])), ["Écharpe en laine"], "accents and case are ignored");
  assert.deepEqual(search(t, "fox 12.50").map((r) => cellText(r[0])), ["Plush fox"], "every word, in what is shown");
  assert.equal(search(t, "zzz").length, 0);
  const { visible, menu } = splitActions(t.rowActions);
  assert.deepEqual(visible.map((a) => a.label), ["Edit"]); assert.deepEqual(menu.map((a) => a.label), ["Variants"]);
  assert.deepEqual(problems(await blocksOf(ctx)), [], "the kit finds nothing on the page");
});
test("the on-sale switch writes no state word, keeps object and state in its name, and filters by status", async () => {
  const ctx = mk();
  const a = await add(ctx, { title: "Plush fox" });
  await add(ctx, { title: "Mug" });
  assert.ok((await def.adminActions.setPublished.run(ctx, { id: a.id, enabled: "0" })).ok);
  const t = tableOf(await blocksOf(ctx), "Product");
  const cells = t.rows.map((r) => r[3]);
  assert.ok(cells.every((c) => c.switch && c.switch.action === "setPublished"));
  assert.deepEqual(cells.map((c) => c.switch.on), [false, true]);
  assert.deepEqual(cells.map((c) => c.switch.note), ["Paused", undefined], "a word only for the exception (R37)");
  assert.deepEqual(pills(t, 3).sort(), ["On sale", "Paused"], "two status pills to filter with");
  assert.equal(cells[0].switch.label, "Product Plush fox"); assert.equal(cells[0].switch.offText, "Paused");
  const fr_ = mk({ locale: "fr", store: ctx.api.store });
  assert.equal(tableOf(await blocksOf(fr_), "Produit").rows[0][3].switch.note, "En pause");
  const viewer = mk({ rights: [], store: ctx.api.store });
  const vt = tableOf(await blocksOf(viewer), "Product");
  assert.ok(vt.rows.every((r) => r[3].switch === undefined) && vt.rowActions.length === 0, "nothing to change for someone who cannot manage");
});
test("price and stock of a product with variants: 'from' the lowest price, the total, the detail in the tooltip", async () => {
  const ctx = mk();
  const p = await add(ctx);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Large", price: "24.00", onHand: "5" })).ok);
  const row = tableOf(await blocksOf(ctx), "Product").rows[0];
  assert.equal(row[1], "From €12.50"); assert.equal(row[2].text, "8"); assert.match(row[2].title, /Large: 5/);
});
test("an empty shop: one sentence, one action to add, one click for a paused example that visitors never see", async () => {
  const ctx = mk();
  const blocks = await blocksOf(ctx);
  assert.equal(tableOf(blocks, "Product"), undefined, "no empty table beside the empty state: ONE state, not two cards");
  const add_ = blocks.filter((b) => b.type === "links").flatMap((b) => b.items).filter((i) => i.href === "?edit=new");
  assert.deepEqual(add_.map((i) => i.label), ["Add a product"], "one main action, written once");
  const forms = blocks.filter((b) => b.type === "adminForm" && b.action !== "pauseShop");
  assert.equal(forms.length, 1, "the example is the only other control");
  const ex = forms[0];
  assert.equal(ex.action, "addExample"); assert.equal(ex.title, "No product yet, try an example");
  assert.equal(ex.submitLabel, "Add an example product"); assert.equal(ex.submitStyle, "secondary", "the example never competes with the main action");
  assert.equal(blocks.filter((b) => b.type === "heading").some((h) => h.text === "Orders"), false, "with no product and no order there is no orders list to read");
  assert.deepEqual(problems(blocks), []);
  assert.ok((await def.adminActions.addExample.run(ctx)).ok);
  const [p] = await D.listProducts(ctx);
  assert.equal(p.status, "draft", "paused: not on the public page"); assert.equal(p.title, "Example mug"); assert.equal(p.variants[0].price, 1250);
  assert.doesNotMatch((await def.page(ctx, { segments: [] })).blocks[0].html, /Example mug/);
  assert.equal((await def.adminActions.addExample.run(ctx)).redirect, "?");
  assert.equal((await D.listProducts(ctx)).length, 1, "only while the shop has no product");
  assert.ok(!(await blocksOf(ctx)).some((b) => b.type === "adminForm" && b.action === "addExample"), "gone once there is a product");
  assert.ok((await def.adminActions.addExample.run(mk({ rights: [] }))).error);
});

// ── The window of a product ─────────────────────────────────────────────────────────────────────────────────────
test("a new product: name, price and stock are the only visible fields; the rest is folded; precise verbs", async () => {
  const ctx = mk();
  const form = formOf(await blocksOf(ctx, { edit: "new" }));
  assert.deepEqual(shown(form).map((f) => f.name), ["title", "price", "onHand"]);
  assert.deepEqual(form.fields.filter((f) => f.folded).map((f) => f.name), ["stockMode", "photos", "description", "taxRate"]);
  assert.equal(form.submitLabel, "Add the product"); assert.equal(form.secondaryAction, undefined);
  assert.ok(!form.fields.some((f) => f.name === "variants" || f.name === "firstLabel"), "no free-text format any more");
  assert.deepEqual(problems([form]), []);
  const r = await def.adminActions.saveProduct.run(ctx, { title: "Plush fox", price: "12.50", onHand: "3" });
  assert.ok(r.ok, "the short path alone is enough");
  const [p] = await D.listProducts(ctx);
  assert.deepEqual([p.status, p.variants.length, p.variants[0].onHand, p.variants[0].stockMode, p.taxRate], ["published", 1, 3, "tracked", 0]);
});
test("an existing product: the same short path, a named delete that says what is lost", async () => {
  const ctx = mk();
  const p = await add(ctx);
  const form = formOf(await blocksOf(ctx, { edit: p.id }));
  assert.deepEqual(shown(form).map((f) => f.name), ["title", "price", "onHand"]);
  assert.equal(form.submitLabel, "Save the product"); assert.equal(form.secondaryAction.label, "Delete the product");
  assert.match(form.secondaryAction.confirm, /leaves the shop.*keep their lines/);
});
test("a product with variants: its window asks for the name only, and saving it never touches the variants", async () => {
  const ctx = mk();
  const p = await add(ctx);
  await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Large", price: "24.00", onHand: "5" });
  const form = formOf(await blocksOf(ctx, { edit: p.id }));
  assert.deepEqual(shown(form).map((f) => f.name), ["title"]);
  assert.ok(!form.fields.some((f) => f.name === "price" || f.name === "onHand" || f.name === "stockMode"));
  const before = (await D.getProduct(ctx, p.id)).variants;
  assert.ok((await def.adminActions.saveProduct.run(ctx, { id: p.id, title: "Big plush fox", description: "Soft." })).ok);
  const after = await D.getProduct(ctx, p.id);
  assert.equal(after.title, "Big plush fox"); assert.deepEqual(after.variants, before);
});

// ── Variants: one line, one small window ────────────────────────────────────────────────────────────────────────
test("a product without variants stays simple: price and stock on the product, an empty variants page that says what to do", async () => {
  const ctx = mk();
  const p = await add(ctx);
  assert.equal(p.variants.length, 1); assert.equal(p.variants[0].label, "");
  const page = await blocksOf(ctx, { variants: p.id });
  const t = tableOf(page, "Variant");
  assert.equal(t.rows.length, 0); assert.match(t.empty, /^No variant yet\./); assert.equal(t.searchable, true);
  assert.ok(page.some((b) => b.type === "links" && b.items.some((i) => i.label === "Add a variant" && i.presentation === "dialog")));
  assert.deepEqual(problems(page), []);
});
test("adding variants one by one: three visible fields, the first one gives the product's own option a name, ids never repeat", async () => {
  const ctx = mk();
  const p = await add(ctx, { title: "T-shirt", price: "20", onHand: "4" });
  const dlg = formOf(await blocksOf(ctx, { variants: p.id, variant: "new" }));
  assert.equal(dlg.presentation, "dialog"); assert.equal(dlg.cancelHref, `?variants=${p.id}`); assert.equal(dlg.submitLabel, "Add the variant"); assert.equal(dlg.secondaryAction, undefined);
  assert.deepEqual(shown(dlg).map((f) => f.name), ["label", "price", "onHand"]); assert.deepEqual(problems([dlg]), []);
  assert.equal(dlg.fields.find((f) => f.name === "price").value, "20.00", "starts from the product's price");
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Large", price: "24.00", onHand: "2" })).ok);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Small", price: "18.50", onHand: "7" })).ok);
  const got = await D.getProduct(ctx, p.id);
  assert.deepEqual(got.variants.map((v) => [v.id, v.label, v.price, v.onHand, v.stockMode]), [["v1", "{default}", 2000, 4, "tracked"], ["v2", "Large", 2400, 2, "tracked"], ["v3", "Small", 1850, 7, "tracked"]], "the first option is stored under a neutral name, never under a word of the admin language");
  const t = tableOf(await blocksOf(ctx, { variants: p.id }), "Variant");
  assert.deepEqual(t.rows.map((r) => r.map(cellText)), [["Standard", "€20.00", "4"], ["Large", "€24.00", "2"], ["Small", "€18.50", "7"]]);
  assert.deepEqual(t.rowActions.map((a) => [a.label, a.presentation]), [["Edit", "dialog"]]);
  const edit = formOf(await blocksOf(ctx, { variants: p.id, variant: "v2" }));
  assert.equal(edit.submitLabel, "Save the variant"); assert.equal(edit.secondaryAction.label, "Delete the variant"); assert.match(edit.secondaryAction.confirm, /keep their lines/);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "v2", label: "Large", price: "25.00", onHand: "9" })).ok);
  assert.deepEqual((await D.getProduct(ctx, p.id)).variants.map((v) => v.price), [2000, 2500, 1850], "only that variant changed");
  assert.ok((await def.adminActions.deleteVariant.run(ctx, { id: p.id, variant: "v2" })).ok);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Medium", price: "21", onHand: "1" })).ok);
  assert.deepEqual((await D.getProduct(ctx, p.id)).variants.map((v) => v.id), ["v1", "v3", "v4"], "a free id: nothing of the list is given twice");
});
test("variant errors are said under the field with an example; nothing is saved; the same name twice is refused", async () => {
  const ctx = mk();
  const p = await add(ctx);
  const bad = await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "", price: "zero", onHand: "x" });
  assert.match(bad.errors.label, /for example Large/); assert.match(bad.errors.price, /12\.50/); assert.match(bad.errors.onHand, /for example 3/);
  assert.equal((await D.getProduct(ctx, p.id)).variants.length, 1);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Large", price: "24", onHand: "1" })).ok);
  assert.match((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: " large ", price: "24", onHand: "1" })).errors.label, /different one/);
  assert.equal((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Standard", price: "24", onHand: "1" })).errors.label.length > 0, true, "the product's own option has a name too");
  for (let i = 0; i < 18; i++) assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: `Size ${i}`, price: "5", onHand: "1" })).ok);
  assert.match((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "One more", price: "5", onHand: "1" })).errors.label, /20 variants at most/);
  assert.equal((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "v99", label: "X", price: "5", onHand: "1" })).error, en.notFound);
});
test("variants: only for people who manage; a variant in a cart or an order waiting cannot be deleted; deleting down to one makes the product simple again", async () => {
  const ctx = mk();
  const p = await add(ctx);
  await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Large", price: "24", onHand: "5" });
  const viewer = mk({ rights: [], store: ctx.api.store });
  assert.ok((await def.adminActions.saveVariant.run(viewer, { id: p.id, variant: "", label: "Huge", price: "30", onHand: "1" })).error);
  assert.ok((await def.adminActions.deleteVariant.run(viewer, { id: p.id, variant: "v2" })).error);
  assert.ok(!(await blocksOf(viewer, { variants: p.id, variant: "new" })).some((b) => b.type === "adminForm"));
  assert.equal(tableOf(await blocksOf(viewer, { variants: p.id }), "Variant").rowActions.length, 0);
  assert.equal((await C.addToCart(ctx, null, { productId: p.id, variantId: "v2", qty: 1 }, Date.now())).ok, true);
  assert.match((await def.adminActions.deleteVariant.run(ctx, { id: p.id, variant: "v2" })).error, /cart or an order/);
  assert.equal((await D.getProduct(ctx, p.id)).variants.length, 2);
  assert.ok((await def.adminActions.deleteVariant.run(ctx, { id: p.id, variant: "v1" })).ok);
  const left = await D.getProduct(ctx, p.id);
  assert.deepEqual(left.variants.map((v) => [v.id, v.label]), [["v2", ""]], "alone again: no name, the product is simple");
  assert.deepEqual(shown(formOf(await blocksOf(ctx, { edit: p.id }))).map((f) => f.name), ["title", "price", "onHand"]);
  assert.ok((await def.adminActions.deleteVariant.run(ctx, { id: p.id, variant: "v2" })).ok, "the last one is never removed this way");
  assert.equal((await D.getProduct(ctx, p.id)).variants.length, 1);
});
test("one-of-a-kind products: a new variant is one of a kind too and asks for no stock", async () => {
  const ctx = mk();
  const p = await add(ctx, { title: "Hand-made owl", stockMode: "single", onHand: undefined });
  assert.deepEqual(shown(formOf(await blocksOf(ctx, { variants: p.id, variant: "new" }))).map((f) => f.name), ["label", "price"]);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Blue", price: "40" })).ok);
  assert.deepEqual((await D.getProduct(ctx, p.id)).variants.map((v) => [v.stockMode, v.onHand]), [["single", 1], ["single", 1]]);
});

// ── Products stored before: the stored shape did not change ─────────────────────────────────────────────────────
const OLD = { kind: "physical", photos: [], title: "Old plush", description: "", status: "published", taxRate: 2100, variants: [{ id: "v1", label: "Default", price: 1500, stockMode: "tracked", onHand: 3 }, { id: "v2", label: "Large", price: 2400, stockMode: "tracked", onHand: 5 }, { id: "v3", label: "Small", price: 1200, stockMode: "tracked", onHand: 0 }] };
test("a product saved by the old text format reads, lists, edits and sells as before", async () => {
  const ctx = mk();
  // Written the way the old window wrote it, through the same function (the text is still understood as an adapter).
  const viaText = D.normaliseProduct({ title: "Old plush", price: "15.00", stockMode: "tracked", onHand: "3", taxRate: "21", firstLabel: "Default", variants: "Large | 24.00 | 5\nSmall | 12.00 | 0", published: "on" });
  assert.deepEqual(viaText.value.variants, OLD.variants);
  const id = await ctx.api.store.add("products", OLD);
  const p = await D.getProduct(ctx, id);
  assert.deepEqual(p.variants, OLD.variants);
  const row = tableOf(await blocksOf(ctx), "Product").rows[0];
  assert.equal(row[1], "From €12.00"); assert.equal(row[2].text, "8");
  const list = tableOf(await blocksOf(ctx, { variants: id }), "Variant");
  assert.deepEqual(list.rows.map((r) => cellText(r[0])), ["Default", "Large", "Small"]);
  assert.equal(list.rows.length, 3);
  // Saving its window, then one variant, never loses another one.
  assert.ok((await def.adminActions.saveProduct.run(ctx, { id, title: "Old plush v2", taxRate: "21" })).ok);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id, variant: "v3", label: "Small", price: "13.00", onHand: "2" })).ok);
  const got = await D.getProduct(ctx, id);
  assert.deepEqual(got.variants.map((v) => [v.id, v.label, v.price, v.onHand]), [["v1", "Default", 1500, 3], ["v2", "Large", 2400, 5], ["v3", "Small", 1300, 2]]);
  assert.equal(got.taxRate, 2100);
  // And the shop sells it with the same prices.
  assert.equal((await C.addToCart(ctx, null, { productId: id, variantId: "v3", qty: 1 }, Date.now())).ok, true);
});
test("an old product with an unlabelled single variant, and one without the dormant fields, are untouched by a variant being added", async () => {
  const ctx = mk();
  const id = await ctx.api.store.add("products", { kind: "physical", photos: [], title: "Sticker", description: "", status: "draft", taxRate: 0, variants: [{ id: "v1", label: "", price: 300, stockMode: "unlimited", onHand: 0 }] });
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id, variant: "", label: "Holographic", price: "4.00", onHand: "10" })).ok);
  const got = await D.getProduct(ctx, id);
  assert.equal(got.status, "draft"); assert.ok(!("costCents" in got) && !("marginBp" in got), "nothing dormant is written into an old product");
  assert.deepEqual(got.variants.map((v) => [v.id, v.label, v.stockMode, v.onHand]), [["v1", "{default}", "unlimited", 0], ["v2", "Holographic", "tracked", 10]]);
  assert.equal(tableOf(await blocksOf(ctx), "Product").rows[0][2].text, "10 and unlimited", "one counted option and one unlimited: the counted total and a word for the rest, never a bare infinity");
});

// ── Texts ───────────────────────────────────────────────────────────────────────────────────────────────────────
test("every text of the products administration exists in English and French, with the same variables, and the removed banners are gone", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  const vars = (s) => (s.match(/\{[a-z]+\}/g) ?? []).sort().join();
  for (const k of Object.keys(en)) assert.equal(vars(en[k]), vars(fr[k]), k);
  for (const k of ["mailWaitingBanner", "noStockLimit", "draft", "fFirstLabel", "fVariants"]) assert.ok(!(k in en), `${k} is gone`);
  const src = fs.readFileSync(`${DIR}/admin.mjs`, "utf8");
  const used = [...src.matchAll(/\bctx\.t\(\s*"([A-Za-z0-9_]+)"/g)].map((m) => m[1]);
  for (const k of used) assert.ok(k in en, `${k} missing from the texts`);
  assert.doesNotMatch(src, /mailWaitingBanner|noStockLimit/);
  for (const k of ["variantsAction", "variantsTitle", "addVariant", "newVariant", "editVariant", "saveVariant", "deleteVariant"]) assert.ok(en[k] && fr[k]);
  for (const [k, v] of Object.entries(en)) if (/^(f[A-Z]|col|save|add|delete|edit|new)/.test(k) && !/Banner|Confirm|Submit$/.test(k)) assert.ok(v.length <= 60 && !v.endsWith(":"), `${k}: short label without a colon`);
});
test("the window and the variants page in French, on the same data", async () => {
  const ctx = mk({ locale: "fr" });
  const r = await def.adminActions.saveProduct.run(ctx, { title: "Peluche renard", price: "12.50", onHand: "3" });
  assert.ok(r.ok);
  const [p] = await D.listProducts(ctx);
  assert.ok((await def.adminActions.saveVariant.run(ctx, { id: p.id, variant: "", label: "Grand", price: "24", onHand: "2" })).ok);
  assert.equal((await D.getProduct(ctx, p.id)).variants[0].label, "{default}");
  assert.equal(tableOf(await blocksOf(ctx, { variants: p.id }), "Variante").rows[0][0], "Standard", "translated when shown, in the language of the person looking");
  assert.equal(formOf(await blocksOf(ctx, { variants: p.id, variant: "new" })).submitLabel, "Ajouter la variante");
  assert.equal(tableOf(await blocksOf(ctx), "Produit").rows[0][1], "À partir de 12,50 €".replace("12,50 €", "12,50 €"));
});
