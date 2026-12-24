// T-088 lot T4-3: the workshop's side of the shop's screens is its OWN part of the interface, ready to move to the module shop-custom-items.
//  1. Two tables, two schemas (R30): « Orders to make » and « Designs to validate » are tables of the tab Workshop; the main page keeps ONE table, the orders this shop
//     placed with workshops. Each has its own columns, a live search, a filter on the state, 50 a page and ONE button a row; no direction column, no repeated label.
//  2. The tab is grouped (the terms card, the two tables, the products offered) and each part asks for ITS right (R35): what the owner, the Administration, the
//     Editorial and a custom role with one right see. Without `network.orders` there is no table and no customer detail; a refusal says who can help.
//  3. The tables show once a shop is paired (or there is something to show); a shop with no pairing shows no table.
//  4. R25: the two sides say what waits on the other side, with the way there.
//  5. The products table of the shop carries no workshop action (the offer lives in the tab).
// Every name, address and amount is invented.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { decideAdminAction } from "@/core/modules/adminActionAccess";
import { rightsCatalogue, systemRights } from "@/core/auth/rights";
import { forbiddenWords, labelProblems, toneProblems, conditionalWording, fillerPhrases } from "./helpers/ergonomics.mjs";
import { world, buy, sync, latest, panel, run, problems, shop, EN, FR, MANIFEST, NO, def, CUSTOMER_SENTINELS } from "./helpers/netWorld.mjs";

const tab = (blocks) => blocks.filter((b) => b.tab === "workshop");
const tables = (blocks) => blocks.filter((b) => b.type === "table");
const heading = (blocks, text) => blocks.some((b) => b.type === "heading" && b.text === text);
const can = (...rights) => (r) => rights.includes(r);
/** One shop seen with some rights. */
async function as(s, rights, query = {}) { s.ctx.can = can(...rights); return panel(s, query); }

const catalogue = rightsCatalogue([{ moduleId: "shop", name: "shop", rights: MANIFEST.rights }]);
const person = (level, rights = []) => ({ id: "u", email: "lune_douce@example.org", name: "lune_douce", level, roles: [level], rights: new Set([...systemRights(level, catalogue), ...rights]), locale: null, advanced: false, totp: false, passkeys: 0, twoFactor: false, needsTwoFactor: false, mustChangePassword: false });
const ALL = ["manage", "email.view", "setup", "supplier.manage", "network.pair", "network.orders"];
/** What each kind of person holds in the shop (the core's own rights, from the manifest): the owner and the Administration all of it, the Editorial none, a custom role its one right. */
const ROLES = {
  owner: person("owner").rights, admin: person("admin").rights, editor: person("editor", ["shop:open"]).rights,
  "network.orders": new Set(["shop:open", "shop:network.orders"]), "supplier.manage": new Set(["shop:open", "shop:supplier.manage"]), "network.pair": new Set(["shop:open", "shop:network.pair"]), manage: new Set(["shop:open", "shop:manage"]),
};
const rightsOf = (set) => (r) => set.has(`shop:${r}`);

test("T4-3 two tables: the workshop's orders and designs are tables of the tab Workshop with their own columns; the main page keeps one table, the orders placed with workshops", async () => {
  const w = await world();
  await buy(w); await sync(w);
  const S = await as(w.S, ALL), C = await as(w.C, ALL);
  // the workshop's shop
  const mine = tab(S);
  assert.ok(heading(mine, EN.netMakeTitle) && heading(mine, EN.designsTitle), "the two headings, in the tab");
  const [orders, designs, offered] = tables(mine);
  assert.equal(tables(mine).length, 3, "orders, designs and the products offered: three schemas, three tables");
  assert.deepEqual(tables(mine).filter((t) => t.columns.includes(EN.netColShop)).length, 2, "the orders and the designs are never in one table");
  assert.deepEqual(offered.columns, [EN.designColProduct]);
  assert.deepEqual(orders.columns, [EN.netColOrder, EN.netColShop, EN.netColState, EN.colDate], "orders to make: their own columns, no direction");
  assert.deepEqual(designs.columns, [EN.designColProduct, EN.netColShop, EN.designColVersion, EN.netColState], "designs to validate: their own columns");
  assert.ok(!tables(S).some((b) => !b.tab && b.columns.includes(EN.netColShop) && b.columns.includes(EN.netColOrder)), "nothing of the workshop in the tables of the main page");
  for (const t of [orders, designs]) {
    assert.equal(t.searchable, true, "live search, from the start");
    assert.equal(t.pageSize, 50); assert.equal(t.filters.length, 1, "a filter on the state");
    assert.deepEqual(t.rowActions.filter((a) => !a.inMenu).length, 1, "ONE button a row; the rare ones are in the menu");
    assert.ok(t.rowActions.length <= 3);
  }
  assert.deepEqual(orders.rowActions.map((a) => [a.label, a.inMenu === true]), [[EN.open, false], [EN.netRefuse, true], [EN.netSeeVisual, true]]);
  assert.equal(orders.rows.length, 1); assert.equal(designs.rows.length, 1);
  // the shop that sells: ONE table on the main page, never in the tab
  const placed = tables(C).filter((b) => b.columns.includes(EN.netColShop) && b.columns.includes(EN.netColOrder));
  assert.equal(placed.length, 1); assert.ok(!placed[0].tab, "on the main page");
  assert.ok(heading(C, EN.netOrdersTitle) && !heading(C, EN.netMakeTitle));
  assert.deepEqual(placed[0].columns, [EN.netColOrder, EN.netColShop, EN.netColState, EN.colDate], "no direction column: every row goes the same way (R14)");
  assert.deepEqual(placed[0].rowActions.map((a) => a.label), [EN.netLinkedOrder], "ONE button: it leads to the customer order it belongs to");
  assert.equal(placed[0].searchable, true);
  assert.deepEqual(tab(C).filter((b) => b.type === "table" || b.type === "heading"), [], "the shop that sells has nothing of the workshop in its tab");
  assert.deepEqual(problems(S), []); assert.deepEqual(problems(C), []);
});

test("T4-3 R35: each part of the tab asks for its own right; for the others the tab does not exist; no customer name or address in any list", async () => {
  const w = await world();
  await buy(w); await sync(w);
  const seen = {};
  for (const [name, set] of Object.entries(ROLES)) {
    w.S.ctx.can = rightsOf(set);
    const blocks = await panel(w.S);
    const t = tab(blocks);
    seen[name] = { tab: t.length > 0, card: t.some((b) => b.type === "connection"), make: heading(t, EN.netMakeTitle), designs: heading(t, EN.designsTitle), offers: heading(t, EN.workshopOffersTitle), main: heading(blocks, EN.netOrdersTitle) };
    // a list never carries the customer's name or address, whoever reads it (the window of a row does, for the right alone)
    for (const s of CUSTOMER_SENTINELS) assert.ok(!JSON.stringify(blocks).includes(s), `${name}: « ${s} » in a list`);
  }
  const mk = (card, make, offers) => ({ tab: card || make || offers, card, make, designs: make, offers, main: false });
  assert.deepEqual(seen.owner, mk(true, true, true), "owner");
  assert.deepEqual(seen.admin, mk(true, true, true), "Administration");
  assert.deepEqual(seen.editor, mk(false, false, false), "Editorial: no tab");
  assert.deepEqual(seen["network.orders"], mk(false, true, false), "network.orders alone: the two tables, no terms, no offer");
  assert.deepEqual(seen["supplier.manage"], mk(true, false, true), "supplier.manage alone: the terms and the offer, no order, no design");
  assert.deepEqual(seen["network.pair"], mk(false, false, false), "network.pair alone: the Paired shops tab, not this one");
  assert.deepEqual(seen.manage, mk(false, false, false), "manage alone: products, not this tab");
  // the window of an order and the page of a design: the right, and a refusal that names who can help
  const sx = await latest(w.S, "workshop"), dx = (await (await import("../modules/shop/netdesign.mjs")).listDesigns(w.S.ctx)).find((d) => d.role === "workshop");
  for (const name of ["editor", "network.pair", "supplier.manage", "manage"]) {
    w.S.ctx.can = rightsOf(ROLES[name]);
    for (const q of [{ no: sx._row }, { refuse: sx._row }, { design: dx._row }, { art: sx._row }]) {
      const blocks = await panel(w.S, q);
      assert.ok(blocks.some((b) => b.type === "banner" && b.text === EN.noRightOrders), `${name} ${JSON.stringify(q)}: the refusal`);
      assert.ok(!blocks.some((b) => b.type === "adminForm" && ["netOrderAccept", "netOrderRefuse", "designAnswer"].includes(b.action)), `${name} ${JSON.stringify(q)}: no form`);
      for (const s of CUSTOMER_SENTINELS) assert.ok(!JSON.stringify(blocks).includes(s), `${name} ${JSON.stringify(q)}: « ${s} »`);
    }
  }
  assert.match(EN.noRightOrders, /administration/i); assert.match(FR.noRightOrders, /administration/i);
  w.S.ctx.can = rightsOf(ROLES["network.orders"]);
  assert.ok((await panel(w.S, { no: sx._row })).some((b) => b.action === "netOrderAccept"), "with the right the window of the order is drawn");
  // the actions keep their right (unchanged by T4-3)
  const may = (u, a) => { const d = decideAdminAction(u, "shop", def.adminActions, a); return Boolean(d && "handler" in d); };
  for (const a of ["netOrderAccept", "netOrderRefuse", "netOrderShip", "netOrderDeliver", "netOrderHold", "designAnswer"]) {
    assert.equal(def.adminActions[a].right, "network.orders", a);
    assert.deepEqual([may(person("owner"), a), may(person("admin"), a), may(person("editor", ["shop:open"]), a), may(person("none", ["shop:open", "shop:network.orders"]), a), may(person("none", ["shop:open", "shop:supplier.manage"]), a)], [true, true, false, true, false], a);
  }
});

test("T4-3 R35: the tables show once a shop is paired; with no pairing nothing is drawn; the terms card stays (an invitation needs the terms first)", async () => {
  const bare = shop("camille", "camille.example.test", { workshop: true });
  bare.ctx.can = can(...ALL);
  const blocks = await panel(bare);
  assert.deepEqual(tables(tab(blocks)).filter((t) => t.columns.includes(EN.netColShop)), [], "no table of orders or designs: no pairing");
  assert.ok(!heading(blocks, EN.netMakeTitle) && !heading(blocks, EN.designsTitle));
  assert.ok(tab(blocks).some((b) => b.type === "connection"), "the terms card is there: the workshop is set up before the first invitation");
  // paired, no order yet: the two tables are there, empty, with a live search
  const w = await world();
  const t = tables(tab(await as(w.S, ALL))).filter((x) => x.columns.includes(EN.netColShop));
  assert.equal(t.length, 2);
  assert.deepEqual(t.map((x) => [x.searchable, x.empty]), [[true, EN.netMakeEmpty], [true, EN.designsEmpty]]);
  assert.equal(t[0].rows.length, 0, "no order to make yet");
  // and the shop that sells shows no table before its first order
  assert.ok(!heading(await as(w.C, ALL), EN.netOrdersTitle));
});

test("T4-3 R25: the two sides say what waits on the other side, with the way there; nothing while there is nothing", async () => {
  const w = await world();
  await buy(w); await sync(w);
  const links = (blocks) => blocks.filter((b) => b.type === "links").flatMap((b) => b.items);
  // the workshop alone: nothing placed with workshops, so no link to it; the shop that sells has no order to make, so no link either
  assert.ok(!links(await as(w.S, ALL)).some((i) => i.label === EN.netLinkPlaced.replace("{n}", "1")));
  assert.ok(!links(await as(w.C, ALL)).some((i) => i.label.startsWith("Orders to make")));
  // a shop that is both: it holds the other shop's rows too
  const copy = async (from, to, role) => {
    const rows = (await NO.listNetOrders(from.ctx)).filter((x) => x.role === role).map(({ _row, ...data }) => ({ collection: "netOrders", key: `copy-${role}-${_row}`, data }));
    to.ctx.api.store.seed(rows);
  };
  await copy(w.C, w.S, "client"); await copy(w.S, w.C, "workshop");
  const both = await as(w.S, ALL);
  assert.deepEqual(links(tab(both)).filter((i) => i.label === "Orders placed with workshops (1) →").map((i) => i.href), ["?"], "the tab leads to the orders placed with workshops");
  assert.deepEqual(links(both).filter((i) => i.label === "Orders to make (1) →").map((i) => i.href), ["?tab=workshop"], "the main page leads to the tab");
  assert.equal(EN.netLinkedOrder, "Linked order →"); assert.equal(FR.netLinkedOrder, "Commande liée →");
  // each table still holds its own role only
  const [orders] = tables(tab(both));
  assert.equal(orders.rows.length, 1, "the orders to make: the workshop rows only");
  const main = tables(both).filter((b) => !b.tab && b.columns.includes(EN.netColShop) && b.columns.includes(EN.netColOrder));
  assert.equal(main.length, 1); assert.ok(main[0].rows[0][0].text.includes("×") && main[0].rows.length === 1);
  // a person without the right sees neither link
  assert.ok(!JSON.stringify(await as(w.S, ["manage"])).includes("→"));
});

test("T4-3 the products table of the shop carries no workshop action; the offer lives in the tab Workshop (the same window, the same right)", async () => {
  const w = await world();
  for (const rights of [ALL, ["manage"], ["manage", "supplier.manage"]]) {
    const blocks = await as(w.S, rights);
    const products = blocks.find((b) => b.type === "table" && !b.tab && b.columns.includes(EN.colStock));
    assert.ok(products, "the products table");
    assert.ok(!products.rowActions.some((a) => String(a.href).includes("supplier")), `${rights.join()}: no « For other shops » on the line`);
  }
  const offers = tab(await as(w.S, ["supplier.manage"])).find((b) => b.type === "table" && b.columns[0] === EN.designColProduct);
  assert.deepEqual(offers.rowActions, [{ label: EN.edit, href: "?tab=workshop&supplier={id}", presentation: "dialog" }]);
  assert.equal(offers.searchable, true); assert.equal(offers.rows.length, 1);
  const win = (await panel(w.S, { supplier: w.steps.pid })).find((b) => b.action === "saveSupplierProduct");
  assert.equal(win.tab, "workshop"); assert.equal(win.cancelHref, "?tab=workshop");
  assert.equal(def.adminActions.saveSupplierProduct.right, "supplier.manage");
  // the dialogs of the orders come back to the tab
  const sx = await (async () => { await buy(w); await sync(w); return latest(w.S, "workshop"); })();
  w.S.ctx.can = can(...ALL);
  for (const q of [{ no: sx._row }, { refuse: sx._row }]) {
    const dialogs = (await panel(w.S, q)).filter((b) => b.type === "adminForm" && b.presentation === "dialog");
    assert.ok(dialogs.length === 1 && dialogs.every((b) => b.cancelHref === "?tab=workshop" && b.tab === "workshop"), JSON.stringify(q));
  }
  // the actions behave as before: accept, then the order leaves the « to accept » count
  assert.equal(await def.dashboard.tasks["net-accept"](w.S.ctx), 1);
  assert.deepEqual(await run(w.S, "netOrderAccept", { id: sx._row }), { ok: EN.netOrderAccepted });
});

test("T4-3 texts: the new keys exist in both languages with the same {variables}; labels short without a colon; sentences short, polite, plain", () => {
  const KEYS = ["netMakeTitle", "netMakeEmpty", "designsTitle", "designsEmpty", "netOrdersTitle", "netLinkedOrder", "netLinkPlaced", "netLinkMake", "workshopOffersTitle", "workshopOfferAdd", "workshopOfferPick", "workshopOfferChoose", "workshopOfferNone"];
  const LABELS = KEYS.filter((k) => !/Empty$|None$/.test(k));
  const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(FR).sort(), "same keys in both languages");
  for (const k of KEYS) { assert.ok(EN[k] && FR[k], k); assert.equal(vars(FR[k]), vars(EN[k]), k); }
  for (const [lang, l] of [["en", EN], ["fr", FR]]) for (const k of KEYS) {
    if (LABELS.includes(k)) { assert.ok(l[k].length <= 60, `${lang} ${k}`); assert.deepEqual(labelProblems(l[k]), [], `${lang} ${k}`); } else assert.deepEqual(toneProblems(l[k], lang), [], `${lang} ${k}`);
    assert.deepEqual(forbiddenWords(l[k], "shop"), [], `${lang} ${k}`);
    assert.deepEqual(conditionalWording(l[k]), [], `${lang} ${k}`); assert.deepEqual(fillerPhrases(l[k]), [], `${lang} ${k}`);
    assert.ok(!/!/.test(l[k]), `${lang} ${k}`);
  }
  for (const k of KEYS) assert.ok(!/\bveuillez\b|\btu\b|\btoi\b|\bton\b|\bta\b|\btes\b/i.test(FR[k]), k);
  for (const gone of ["netColDir", "netDir_in", "netDir_out", "supplierAction"]) assert.ok(!(gone in EN) && !(gone in FR), `${gone}: no longer used`);
  assert.ok(fs.readFileSync(new URL("../modules/shop/supplieradmin.mjs", import.meta.url), "utf8").includes("workshopOfferAdd"));
});
