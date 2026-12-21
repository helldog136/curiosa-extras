// Partnerships 2.8.0: premium partners. The data (tier, hook, command, share), the shares that always add up to 100 on the premium partners only, the switch and the
// sort of the table, the "On screen" window, the right `premium.edit`, the assistant tool and the minimal export. Everything is invented (etoile_nord, lune_douce, Camille).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { assertAdminPageErgonomics, fillerPhrases, forbiddenWords } from "./helpers/ergonomics.mjs";
import { parseManifest } from "@/core/modules/manifest";

const DIR = new URL("../modules/partnerships", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json");
const messages = { en: readJson("locales/en.json"), fr: readJson("locales/fr.json") };
const def = (await import("../modules/partnerships/index.mjs")).default;
const data = await import("../modules/partnerships/data.mjs");
const find = (blocks, type) => blocks.filter((b) => b.type === type);
const actor = { name: "claude" };

/** The people who may change premium: the Administration (by the default of the manifest), never the Editors, or a custom role holding exactly the listed rights. */
const roles = (rights) => (right) => rights.includes(right);
const defaultRights = (role) => manifest.rights.filter((r) => r.default?.[role] === true).map((r) => r.id);
const ADMIN = roles(defaultRights("admin")), EDITOR = roles(defaultRights("editor")), ONLY_OPEN = roles(["open"]), ONLY_PREMIUM = roles(["premium.edit"]);

function setup({ locale = "en", can = ADMIN } = {}) {
  const ctx = fakeCtx({ key: "partnerships", locale, messages: messages[locale] });
  ctx.can = can;
  return ctx;
}
const add = (ctx, brand, extra = {}) => ctx.api.store.add("partners", { brand, status: "discussion", ...extra });
const rowOf = async (ctx, id) => (await ctx.api.store.get(id)).data;
const shares = async (ctx) => Object.fromEntries((await ctx.api.store.list("partners", { limit: 1000 })).filter((r) => r.data.tier === "premium").map((r) => [r.data.brand, r.data.share]));
const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const toggle = (ctx, id, on) => def.adminActions.setTier(ctx, { id, enabled: on ? "1" : "0" });
const panel = (ctx, query = {}) => def.adminPanel(ctx, { query });
const tableOf = async (ctx, query) => find(await panel(ctx, query), "table")[0];
const dialogOf = (blocks) => find(blocks, "adminForm").find((f) => f.presentation === "dialog");
const visible = (form) => form.fields.filter((f) => f.kind !== "hidden" && !f.folded);

// ── Manifest ───────────────────────────────────────────────────────────────────────────────────
test("manifest: 2.8.1, same data version (the new fields are optional), the right and the tool follow the rights model", () => {
  const r = parseManifest(manifest);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual([manifest.version, manifest.dataVersion, manifest.dataFloor, manifest.minCore], ["2.8.1", 2, 2, "0.63.0"]);
  assert.deepEqual(manifest.rights.map((x) => x.id), ["premium.edit"]);
  assert.deepEqual(manifest.rights[0].default, { admin: true, editor: false });
  for (const l of ["en", "fr"]) assert.ok(manifest.rights[0].label[l] && manifest.rights[0].help[l]);
  const tool = manifest.mcp.find((t) => t.name === "partner_premium_set");
  assert.deepEqual([tool.default, tool.level, tool.right, tool.readOnly ?? false, tool.destructive ?? false], [false, "publish", "premium.edit", false, false]);
  assert.deepEqual(tool.input.required, ["id", "premium"]);
  assert.ok(tool.label.en && tool.label.fr && /^[\x20-\x7e]+$/.test(tool.description), "English description, both labels");
  assert.equal(manifest.mcp.find((t) => t.name === "partners_list").default, true);
  assert.deepEqual(manifest.mcp.find((t) => t.name === "partners_list").input.properties.tier.enum, ["premium"]);
  assert.deepEqual(Object.keys(def.mcp).sort(), manifest.mcp.map((t) => t.name).sort());
});

// ── The shares: the total is always 100 on the premium partners, and only on them ─────────────
test("shares: the first premium partner takes 100, a second one an equal part, a third one arrives at its part and the others give in proportion", async () => {
  const ctx = setup();
  const [a, b, c] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce"), await add(ctx, "Camille")];
  assert.deepEqual((await toggle(ctx, a, true)).ok, "Marked as premium.");
  assert.deepEqual(await shares(ctx), { etoile_nord: 100 });
  await toggle(ctx, b, true);
  assert.deepEqual(await shares(ctx), { etoile_nord: 50, lune_douce: 50 });
  await toggle(ctx, c, true);
  const s = await shares(ctx);
  assert.equal(total(s), 100);
  assert.ok(s.Camille >= 33 && s.etoile_nord >= 33 && s.lune_douce >= 33, JSON.stringify(s));
});

test("shares: leaving the premium list gives the part back in proportion, drops the share of the file, and the last one leaves nothing behind", async () => {
  const ctx = setup();
  const [a, b, c] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce"), await add(ctx, "Camille")];
  for (const id of [a, b, c]) await toggle(ctx, id, true);
  await def.adminActions.saveScreen(ctx, { id: a, hook: "", command: "", split: JSON.stringify({ [a]: 60, [b]: 30, [c]: 10 }) });
  assert.deepEqual(await shares(ctx), { etoile_nord: 60, lune_douce: 30, Camille: 10 });
  assert.equal((await toggle(ctx, c, false)).ok, "No longer premium.");
  assert.deepEqual(await shares(ctx), { etoile_nord: 67, lune_douce: 33 });
  const left = await rowOf(ctx, c);
  assert.deepEqual([left.tier, left.share, "share" in left], [undefined, undefined, false], "a file that is not premium holds no share");
  await toggle(ctx, b, false);
  assert.deepEqual(await shares(ctx), { etoile_nord: 100 });
  await toggle(ctx, a, false);
  assert.deepEqual(await shares(ctx), {});
});

test("shares: 0 % stays premium and is never counted out; a new premium partner arrives next to a 0 %; all at 0 % means equal parts", async () => {
  const ctx = setup();
  const [a, b] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce")];
  await toggle(ctx, a, true); await toggle(ctx, b, true);
  await def.adminActions.saveScreen(ctx, { id: a, hook: "", command: "", split: JSON.stringify({ [a]: 100, [b]: 0 }) });
  assert.deepEqual(await shares(ctx), { etoile_nord: 100, lune_douce: 0 });
  assert.equal((await rowOf(ctx, b)).tier, "premium", "0 % is still premium");
  const c = await add(ctx, "Camille");
  await toggle(ctx, c, true);
  assert.deepEqual(await shares(ctx), { etoile_nord: 67, lune_douce: 0, Camille: 33 });
  // Every share at 0: the same equal parts everywhere (read, export and the window).
  const ctx0 = setup();
  const x = await add(ctx0, "etoile_nord", { tier: "premium", share: 0 }), y = await add(ctx0, "lune_douce", { tier: "premium", share: 0 });
  assert.deepEqual(data.premiumSplit(ctx0, await data.all(ctx0, "partners")), { [x]: 50, [y]: 50 });
  await data.rebalancePremium(ctx0);
  assert.deepEqual(await shares(ctx0), { etoile_nord: 50, lune_douce: 50 });
});

test("shares: more than 50 % is saved as asked (the window warns, nothing blocks); a file that is not premium is never counted and a stranger in the split is dropped", async () => {
  const ctx = setup();
  const [a, b, n] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce"), await add(ctx, "Camille")];
  await toggle(ctx, a, true); await toggle(ctx, b, true);
  const r = await def.adminActions.saveScreen(ctx, { id: a, hook: "", command: "", split: JSON.stringify({ [a]: 80, [b]: 20, [n]: 50 }) });
  assert.equal(r.ok, "Saved.");
  assert.deepEqual(await shares(ctx), { etoile_nord: 80, lune_douce: 20 });
  assert.equal("share" in (await rowOf(ctx, n)), false);
  assert.equal(data.isPremium({ data: await rowOf(ctx, n) }), false);
});

test("shares: whatever happens (switches, windows, tool, deletion) the premium shares add up to 100, whole numbers, in 300 random steps", async () => {
  const ctx = setup();
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await add(ctx, `marque_${i}`));
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let step = 0; step < 300; step++) {
    const id = ids[rnd(ids.length)];
    const kind = rnd(4);
    if (kind === 0) await toggle(ctx, id, rnd(2) === 0);
    else if (kind === 1) await def.mcp.partner_premium_set(ctx, { id, premium: true, share: rnd(101) }, actor);
    else if (kind === 2) {
      const premium = ids.filter((x) => data.isPremium({ data: undefined }) || true);
      const posted = Object.fromEntries(premium.map((x) => [x, rnd(101)]));
      await def.adminActions.saveScreen(ctx, { id, hook: "", command: "", split: JSON.stringify(posted) });
    } else if (kind === 3 && rnd(5) === 0) { await data.deletePartnerRecord(ctx, id); ids.splice(ids.indexOf(id), 1, await add(ctx, `neuve_${step}`)); }
    const rows = (await ctx.api.store.list("partners", { limit: 1000 })).map((r) => r.data);
    const premium = rows.filter((r) => r.tier === "premium");
    if (premium.length) {
      assert.equal(total(Object.fromEntries(premium.map((r, i) => [i, r.share]))), 100, `step ${step}: ${JSON.stringify(premium.map((r) => r.share))}`);
      for (const r of premium) assert.ok(Number.isInteger(r.share) && r.share >= 0 && r.share <= 100);
    }
    for (const r of rows.filter((x) => x.tier !== "premium")) assert.equal("share" in r, false, `step ${step}: a file that is not premium holds a share`);
  }
});

test("shares: deleting a premium partner gives its part back to the others; deleting one that is not premium touches nothing", async () => {
  const ctx = setup();
  const [a, b, c] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce"), await add(ctx, "Camille")];
  await toggle(ctx, a, true); await toggle(ctx, b, true);
  await def.adminActions.saveScreen(ctx, { id: a, hook: "", command: "", split: JSON.stringify({ [a]: 70, [b]: 30 }) });
  const writes = ctx.calls.writes.length;
  await data.deletePartnerRecord(ctx, c);
  assert.deepEqual(await shares(ctx), { etoile_nord: 70, lune_douce: 30 });
  assert.equal(ctx.calls.writes.filter((w) => w.op === "update").length, ctx.calls.writes.slice(0, writes).filter((w) => w.op === "update").length, "no share rewritten");
  await data.deletePartnerRecord(ctx, a);
  assert.deepEqual(await shares(ctx), { lune_douce: 100 });
});

test("legacy files (no tier, hook, command or share) read and show as before: nothing to migrate", async () => {
  const ctx = setup();
  await add(ctx, "etoile_nord");
  assert.deepEqual(data.premiumSplit(ctx, await data.all(ctx, "partners")), {});
  assert.equal(def.migrations[2].length, 0, "no new conversion: migrations stays the empty marker");
  assertAdminPageErgonomics(await panel(ctx));
});

// ── The table: switch, filter, order ───────────────────────────────────────────────────────────
test("table: one switch per line for who may change it, named after the partner, writing no word; the filter reads the Premium column; premium partners come first", async () => {
  const ctx = setup();
  const [a, b, c] = [await add(ctx, "Camille", { status: "publie" }), await add(ctx, "lune_douce", { status: "a_contacter" }), await add(ctx, "etoile_nord", { status: "discussion" })];
  await toggle(ctx, a, true);
  const table = await tableOf(ctx);
  const col = table.columns.indexOf("Premium");
  assert.equal(col, 2);
  assert.deepEqual(table.filters, [{ column: 1, allLabel: "All statuses" }, { column: col, allLabel: "All partners" }], "two pill rows, never two identical \"All\"");
  // The date: local digits and slashes only (nothing to break on), and the ISO form in the title, which the core's live search reads (R15).
  assert.ok(table.rows.every((r) => /^\d{2}\/\d{2}\/\d{4}$/.test(r[col + 2].text) && /^\d{4}-\d{2}-\d{2}$/.test(r[col + 2].title)), "a date never wraps and is found in both forms");
  const fr = setup({ locale: "fr" });
  await add(fr, "etoile_nord");
  const d = (await tableOf(fr)).rows[0].find((c) => c?.title);
  assert.match(d.text, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.equal(d.text, d.title.split("-").reverse().join("/"), "day first in French");
  assert.deepEqual(table.rows.map((r) => r[0]), ["Camille", "etoile_nord", "lune_douce"], "premium first, then the usual order (status, then name)");
  const sw = table.rows[0][col];
  assert.deepEqual(sw, { text: "Premium", switch: { on: true, action: "setTier", label: "Camille", onText: "premium partner: on", offText: "premium partner: off" } });
  assert.equal(table.rows[1][col].text, "", "a line that is not premium has no word to repeat");
  assert.equal(table.rows[1][col].switch.on, false);
  assert.ok(def.adminActions[sw.switch.action]);
  assert.deepEqual(table.rowIds, [a, c, b]);
});

test("table: a line that moved to premium goes up, and the order of the others does not change; a search or a filter keeps the order (the core filters the rows it is given)", async () => {
  const ctx = setup();
  const ids = {};
  for (const [brand, status] of [["lune_douce", "discussion"], ["etoile_nord", "accepte"], ["Camille", "a_contacter"], ["marque_rose", "discussion"]]) ids[brand] = await add(ctx, brand, { status });
  const before = (await tableOf(ctx)).rows.map((r) => r[0]);
  assert.deepEqual(before, ["lune_douce", "marque_rose", "etoile_nord", "Camille"], "in discussion first, then accepted, then to contact");
  await toggle(ctx, ids.Camille, true);
  assert.deepEqual((await tableOf(ctx)).rows.map((r) => r[0]), ["Camille", "lune_douce", "marque_rose", "etoile_nord"]);
  await toggle(ctx, ids.marque_rose, true);
  assert.deepEqual((await tableOf(ctx)).rows.map((r) => r[0]), ["marque_rose", "Camille", "lune_douce", "etoile_nord"], "among the premium partners the usual order applies too");
  const table = await tableOf(ctx);
  assert.equal(table.searchable, true, "live search stays; the order is the order of the rows");
});

test("table: a premium partner at 0 % says so on its own line, and only there", async () => {
  const ctx = setup();
  const [a, b] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce")];
  await toggle(ctx, a, true); await toggle(ctx, b, true);
  assert.ok(!(await tableOf(ctx)).rows.some((r) => r[2].switch.note), "no exception, no word");
  await def.adminActions.saveScreen(ctx, { id: a, hook: "", command: "", split: JSON.stringify({ [a]: 100, [b]: 0 }) });
  const t = await tableOf(ctx);
  assert.deepEqual(t.rows.map((r) => [r[0], r[2].switch.note]), [["etoile_nord", undefined], ["lune_douce", "0 %, not shown"]]);
  const lone = setup();
  await toggle(lone, await add(lone, "etoile_nord"), true);
  assert.equal((await tableOf(lone)).rows[0][2].switch.note, undefined, "a single premium partner takes 100: never a 0 % note");
});

test("table: a person without the right sees a written pill and no switch; with nobody premium the column does not exist; the 'On screen' entry needs the right", async () => {
  const admin = setup({ can: ADMIN });
  const id = await add(admin, "etoile_nord");
  await add(admin, "lune_douce");
  await toggle(admin, id, true);
  const asEditor = setup({ can: EDITOR });
  asEditor.api.store = admin.api.store; // the same site
  const t = await tableOf(asEditor);
  assert.deepEqual(t.rows[0][2], { text: "Premium", badge: "accent" });
  assert.equal(t.rows[1][2], "");
  assert.ok(!t.rowActions.some((a) => a.href === "?screen={id}"), "no entry the person cannot open (R35)");
  assert.ok(admin && (await tableOf(admin)).rowActions.some((a) => a.href === "?screen={id}" && a.inMenu && a.presentation === "dialog"));
  const none = setup({ can: EDITOR });
  await add(none, "Camille");
  assert.deepEqual((await tableOf(none)).columns.includes("Premium"), false);
  assert.deepEqual(find(await panel(asEditor, { screen: id }), "adminForm").filter((f) => f.presentation === "dialog"), [], "the window does not open for who cannot save it");
});

// ── Rights ─────────────────────────────────────────────────────────────────────────────────────
test("rights: the Administration can, the Editors and a role with another right cannot, a role with this one right can; a refusal writes nothing and says who helps", async () => {
  const base = setup();
  const id = await add(base, "etoile_nord");
  assert.deepEqual([ADMIN("premium.edit"), EDITOR("premium.edit"), ONLY_OPEN("premium.edit"), ONLY_PREMIUM("premium.edit")], [true, false, false, true]);
  for (const [name, can, allowed] of [["Administration", ADMIN, true], ["Editors", EDITOR, false], ["a role with the right 'open' only", ONLY_OPEN, false], ["a role with 'premium.edit' only", ONLY_PREMIUM, true]]) {
    const ctx = setup({ can });
    ctx.api.store = base.api.store;
    const before = ctx.calls.writes.length;
    const r1 = await toggle(ctx, id, true);
    const r2 = await def.adminActions.saveScreen(ctx, { id, hook: "Games for every evening", command: "!etoile" });
    if (allowed) { assert.ok(r1.ok && r2.ok, name); await toggle(ctx, id, false); }
    else {
      assert.match(r1.error, /^Reserved to the Administration\. Ask the person who runs the site\.$/, name);
      assert.equal(r2.error, r1.error, name);
      assert.equal(ctx.calls.writes.length, before, `${name}: nothing written`);
      assert.equal((await rowOf(base, id)).tier, undefined, name);
    }
  }
  const noCan = setup({ can: undefined });
  noCan.can = undefined; // an old core, or a call outside the administration: the absence of `can` is a refusal
  noCan.api.store = base.api.store;
  assert.ok((await toggle(noCan, id, true)).error);
});

test("the switch says the state wanted, never flips: asking twice for the same state changes nothing more; a bad request or an unknown file is an error", async () => {
  const ctx = setup();
  const [a, b] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce")];
  await toggle(ctx, a, true); await toggle(ctx, b, true);
  await toggle(ctx, a, true);
  assert.deepEqual(await shares(ctx), { etoile_nord: 50, lune_douce: 50 });
  assert.equal((await def.adminActions.setTier(ctx, { id: a, enabled: "maybe" })).error, "Not found.");
  assert.equal((await toggle(ctx, "nope", true)).error, "Not found.");
  assert.equal((await toggle(ctx, "article:xyz", true)).error, "Not found.", "an article without a file has no file to mark");
});

// ── The "On screen" window ─────────────────────────────────────────────────────────────────────
test("window: hook and command in sight, the split only when two or more partners are premium, the logo under 'More options'; nothing is required; the window needs the entry's address", async () => {
  const ctx = setup();
  const [a, b, c] = [await add(ctx, "etoile_nord", { logo: "/uploads/etoile.png" }), await add(ctx, "lune_douce"), await add(ctx, "Camille")];
  let form = dialogOf(await panel(ctx, { screen: c }));
  assert.equal(form.presentation, "dialog");
  assert.equal(form.action, "saveScreen");
  assert.deepEqual(visible(form).map((f) => f.name), ["hook", "command"], "not premium: two fields");
  await toggle(ctx, a, true);
  form = dialogOf(await panel(ctx, { screen: a }));
  assert.deepEqual(visible(form).map((f) => f.name), ["hook", "command"], "one premium partner: nothing to share");
  await toggle(ctx, b, true);
  form = dialogOf(await panel(ctx, { screen: a }));
  assert.deepEqual(visible(form).map((f) => f.name), ["hook", "command", "split"], "the short path: two fields and the part");
  const split = form.fields.find((f) => f.name === "split");
  assert.equal(split.kind, "shares");
  assert.deepEqual(split.shares.map((s) => s.label), ["etoile_nord", "lune_douce"], "only the premium partners");
  assert.deepEqual(JSON.parse(split.value), { [a]: 50, [b]: 50 });
  assert.deepEqual(split.shares[0].image, { src: "/uploads/etoile.png", alt: "etoile_nord" });
  assert.deepEqual(form.fields.filter((f) => f.folded).map((f) => f.name), ["logo"]);
  assert.ok(form.fields.every((f) => !f.required), "nothing is required");
  const hookField = form.fields.find((f) => f.name === "hook"), cmdField = form.fields.find((f) => f.name === "command");
  assert.deepEqual([hookField.help, cmdField.help], [undefined, undefined], "no help line to repeat the error under the field: the limit and the default are placeholders");
  assert.deepEqual([hookField.placeholder, cmdField.placeholder], ["45 characters at most", "Empty: the bot's !command"]);
  assert.match(form.title, /^On screen — etoile_nord$/);
  assert.equal(form.submitLabel, "Save what is on screen");
  assert.equal(form.cancelHref, "?");
  assert.ok(def.adminActions[form.action]);
  assertAdminPageErgonomics(await panel(ctx, { screen: a }));
  assert.deepEqual(find(await panel(ctx, { screen: "article:xyz" }), "adminForm").filter((f) => f.presentation === "dialog"), []);
});

test("window: saving writes the hook, the command (the ! is added) and the split; empty fields clear them; the other fields of the file stay as they are", async () => {
  const ctx = setup();
  const a = await add(ctx, "etoile_nord", { brief: "never touched", benefits: "never touched either", chances: 40 });
  await toggle(ctx, a, true);
  assert.equal((await def.adminActions.saveScreen(ctx, { id: a, hook: "  Games   for every evening ", command: "etoile", logo: "" })).ok, "Saved.");
  let row = await rowOf(ctx, a);
  assert.deepEqual([row.hook, row.command, row.tier, row.share, row.brief, row.benefits, row.chances], ["Games for every evening", "!etoile", "premium", 100, "never touched", "never touched either", 40]);
  await def.adminActions.saveScreen(ctx, { id: a, hook: "", command: "" });
  row = await rowOf(ctx, a);
  assert.deepEqual(["hook" in row, "command" in row, row.tier], [false, false, "premium"]);
  assert.equal((await def.adminActions.saveScreen(ctx, { id: "nope", hook: "", command: "" })).error, "Not found.");
});

test("window: a hook over 45 characters, a command that is not one word and a split that is not readable are told under their field, with an example, and nothing is written", async () => {
  const ctx = setup();
  const a = await add(ctx, "etoile_nord", { hook: "kept" });
  const before = ctx.calls.writes.length;
  const r = await def.adminActions.saveScreen(ctx, { id: a, hook: "x".repeat(46), command: "two words" });
  assert.deepEqual(Object.keys(r.errors).sort(), ["command", "hook"]);
  assert.equal(r.errors.hook, "Write 45 characters at most");
  assert.equal(r.errors.command, "Write one word of letters or digits");
  // The example is the line under the field (never said twice): the message says the rule only.
  assert.equal(ctx.calls.writes.length, before);
  assert.equal((await rowOf(ctx, a)).hook, "kept");
  const bad = await def.adminActions.saveScreen(ctx, { id: a, hook: "new", command: "", split: "{not json" });
  assert.equal(bad.error, "The shares could not be read. Close the window and try again.");
  assert.equal(ctx.calls.writes.length, before, "an unreadable split never becomes equal shares");
  assert.equal((await def.adminActions.saveScreen(ctx, { id: a, hook: "x".repeat(45), command: "!a_1" })).ok, "Saved.", "45 is allowed");
  const fr = setup({ locale: "fr" });
  const f = await add(fr, "etoile_nord");
  assert.equal((await def.adminActions.saveScreen(fr, { id: f, hook: "x".repeat(50), command: "!ok" })).errors.hook, "Écrivez 45 caractères au plus");
});

// ── The assistant tool ─────────────────────────────────────────────────────────────────────────
test("tool: partner_premium_set turns a partner premium with its hook, command and share, and returns the split; it is the same function as the switch", async () => {
  const ctx = setup({ can: undefined });
  const [a, b] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce")];
  const r1 = await def.mcp.partner_premium_set(ctx, { id: a, premium: true, hook: "Games for every evening", command: "etoile" }, actor);
  assert.deepEqual(r1, { id: a, brand: "etoile_nord", premium: true, share: 100, premiumPartners: [{ id: a, brand: "etoile_nord", share: 100 }] });
  const r2 = await def.mcp.partner_premium_set(ctx, { id: b, premium: true, share: 30 }, actor);
  assert.deepEqual(r2.premiumPartners.map((p) => [p.brand, p.share]), [["etoile_nord", 70], ["lune_douce", 30]]);
  assert.equal(r2.share, 30);
  const row = await rowOf(ctx, a);
  assert.deepEqual([row.hook, row.command, row.updatedBy], ["Games for every evening", "!etoile", "agent:claude"]);
  const r3 = await def.mcp.partner_premium_set(ctx, { id: a, premium: false }, actor);
  assert.deepEqual([r3.premium, r3.share, r3.premiumPartners], [false, null, [{ id: b, brand: "lune_douce", share: 100 }]]);
  assert.equal((await rowOf(ctx, a)).hook, "Games for every evening", "the hook stays for later");
});

test("tool: every refusal is exposed and writes nothing (unknown file, bad types, hook, command, share, a share for a partner that is not premium)", async () => {
  const ctx = setup({ can: undefined });
  const a = await add(ctx, "etoile_nord");
  const before = ctx.calls.writes.length;
  const refused = (args, re) => assert.rejects(def.mcp.partner_premium_set(ctx, args, actor), (e) => e.expose === true && re.test(e.message), JSON.stringify(args));
  await refused({ id: "nope", premium: true }, /partnership not found/);
  await refused({ id: a, premium: "yes" }, /premium must be true or false/);
  await refused({ id: a, premium: true, hook: "x".repeat(46) }, /hook is 45 characters/);
  await refused({ id: a, premium: true, command: "two words" }, /command is a word/);
  await refused({ id: a, premium: true, share: 101 }, /whole number from 0 to 100/);
  await refused({ id: a, premium: true, share: 1.5 }, /whole number from 0 to 100/);
  for (const extra of [{ share: 10 }, { hook: "Games" }, { command: "!etoile" }, { hook: "", command: "" }]) await refused({ id: a, premium: false, ...extra }, /only apply to a premium partner/);
  assert.equal(ctx.calls.writes.length, before, "no write at all");
});

test("tool: partners_list gets a tier filter and says tier and share; the file read by partner_get shows the new fields", async () => {
  const ctx = setup({ can: undefined });
  const [a, b] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce")];
  await def.mcp.partner_premium_set(ctx, { id: a, premium: true, hook: "Games" }, actor);
  assert.deepEqual((await def.mcp.partners_list(ctx, { tier: "premium" })).map((p) => [p.brand, p.tier, p.share]), [["etoile_nord", "premium", 100]]);
  const all = await def.mcp.partners_list(ctx, {});
  assert.deepEqual(all.map((p) => [p.brand, p.tier, p.share]).sort(), [["etoile_nord", "premium", 100], ["lune_douce", null, null]]);
  const got = await def.mcp.partner_get(ctx, { id: a });
  assert.deepEqual([got.tier, got.hook, got.share], ["premium", "Games", 100]);
  assert.equal(b.length > 0, true);
});

test("tool: partner_update, partner_create and the CSV import cannot set tier, hook, command or share", async () => {
  const ctx = setup({ can: undefined });
  const a = await add(ctx, "etoile_nord");
  await def.mcp.partner_update(ctx, { id: a, tier: "premium", hook: "x", command: "!x", share: 90, sector: "Games" }, actor);
  const created = await def.mcp.partner_create(ctx, { brand: "lune_douce", tier: "premium", share: 10 }, actor);
  await data.importPartners(ctx, "brand,tier,hook,command,share\nCamille,premium,Hi,!hi,50\n");
  for (const r of await ctx.api.store.list("partners", { limit: 100 })) for (const k of ["tier", "hook", "command", "share"]) assert.equal(k in r.data, false, `${r.data.brand}.${k}`);
  assert.equal((await rowOf(ctx, a)).sector, "Games");
  assert.ok(created.id);
});

// ── The export ─────────────────────────────────────────────────────────────────────────────────
test("export partnership.partner: tier, hook, command and share for a premium partner only, and nothing commercial", async () => {
  const ctx = setup();
  const a = await add(ctx, "etoile_nord", { url: "https://etoile.example", logo: "/uploads/e.png", benefits: "SECRET benefits", brief: "SECRET brief", mail: "SECRET mail", products: "SECRET products", source: "SECRET source", contact: "SECRET contact", contactIds: ["c1"] });
  const b = await add(ctx, "lune_douce", { hook: "prepared but not premium", command: "!lune", benefits: "SECRET" });
  await toggle(ctx, a, true);
  await def.adminActions.saveScreen(ctx, { id: a, hook: "Games for every evening", command: "!etoile" });
  await ctx.api.store.add("journal", { partnerId: a, date: "2026-01-01", author: "admin", text: "SECRET journal" });
  const out = await def.exports["partnership.partner"](ctx);
  const A = out.find((x) => x.id === a), B = out.find((x) => x.id === b);
  assert.deepEqual(A, { id: a, title: "etoile_nord", status: "discussion", url: "https://etoile.example", logo: "/uploads/e.png", tier: "premium", hook: "Games for every evening", command: "!etoile", share: 100 });
  assert.deepEqual(Object.keys(B).filter((k) => B[k] !== undefined).sort(), ["id", "status", "title"], "a partner that is not premium exports no tier, hook, command or share");
  assert.ok(!JSON.stringify(out).includes("SECRET"));
  assert.deepEqual(Object.keys(A).sort(), ["command", "hook", "id", "logo", "share", "status", "tier", "title", "url"]);
});

// ── Texts ──────────────────────────────────────────────────────────────────────────────────────
test("texts: the new texts have no reassurance or filler, no forbidden word, and exist in both languages with the same variables", () => {
  const newKeys = ["premium", "premiumOn", "premiumOff", "premiumZero", "premiumSet", "premiumUnset", "premiumDenied", "premiumFieldDenied", "onScreen", "screenTitle", "screenSubmit", "hook", "hookHelp", "exHook", "hookTooLong", "command", "commandHelp", "exCommand", "commandInvalid", "shareLabel", "shareInvalid", "shareSearch", "shareNoMatch", "shareNever", "allStatuses", "allPartners"];
  for (const k of newKeys) {
    for (const l of ["en", "fr"]) {
      const text = messages[l][k];
      assert.ok(text && text.trim(), `${l}:${k}`);
      assert.deepEqual(fillerPhrases(text), [], `${l}:${k} is filler`);
      assert.deepEqual(forbiddenWords(text, "partnerships"), [], `${l}:${k}`);
    }
    assert.deepEqual([...messages.en[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), [...messages.fr[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), k);
  }
  assert.ok(messages.en.hookHelp.replace("{n}", "45").length <= 60 && messages.en.commandHelp.length <= 60);
  assert.equal(messages.fr.commandHelp, "Vide : !commande du bot");
  assert.equal(messages.fr.premiumOn, "partenaire premium : activé", "the accessible name of the switch: « <partner>, partenaire premium : activé »");
});

test("pages with premium partners obey the ergonomics rules (field budget, wording, window) in English and in French", async () => {
  for (const locale of ["en", "fr"]) {
    const ctx = setup({ locale });
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push(await add(ctx, `marque_${i}`));
    for (const id of ids.slice(0, 3)) await toggle(ctx, id, true);
    await def.adminActions.saveScreen(ctx, { id: ids[0], hook: "", command: "", split: JSON.stringify({ [ids[0]]: 100, [ids[1]]: 0, [ids[2]]: 0 }) });
    for (const query of [{}, { screen: ids[0] }, { screen: ids[3] }, { edit: ids[0] }]) assertAdminPageErgonomics(await panel(ctx, query));
    const sw = (await tableOf(ctx)).rows[0][2].switch;
    assert.equal(`${sw.label}, ${sw.onText}`.endsWith(locale === "fr" ? "partenaire premium : activé" : "premium partner: on"), true);
  }
});
