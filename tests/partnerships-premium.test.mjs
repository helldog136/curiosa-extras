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
// The interface no longer has a switch or a window (2.9.0): the data functions and the assistant tool are what is left of the old place.
const toggle = (ctx, id, on) => data.setPremium(ctx, id, on, { by: "admin" });
const saveScreen = (ctx, v) => data.saveOnScreen(ctx, v.id, { hook: v.hook, command: v.command, logo: v.logo, split: v.split, by: "admin" });
const panel = (ctx, query = {}) => def.adminPanel(ctx, { query });
const tableOf = async (ctx, query) => find(await panel(ctx, query), "table")[0];
const dialogOf = (blocks) => find(blocks, "adminForm").find((f) => f.presentation === "dialog");
const visible = (form) => form.fields.filter((f) => f.kind !== "hidden" && !f.folded);

// ── Manifest ───────────────────────────────────────────────────────────────────────────────────
test("manifest: 2.9.0, same data version (the new fields are optional), the right and the tool follow the rights model", () => {
  const r = parseManifest(manifest);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual([manifest.version, manifest.dataVersion, manifest.dataFloor, manifest.minCore], ["2.9.0", 2, 2, "0.63.0"]);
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
  assert.equal((await toggle(ctx, a, true)).brand, "etoile_nord");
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
  await saveScreen(ctx, { id: a, hook: "", command: "", split: JSON.stringify({ [a]: 60, [b]: 30, [c]: 10 }) });
  assert.deepEqual(await shares(ctx), { etoile_nord: 60, lune_douce: 30, Camille: 10 });
  assert.equal((await toggle(ctx, c, false)).brand, "Camille");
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
  await saveScreen(ctx, { id: a, hook: "", command: "", split: JSON.stringify({ [a]: 100, [b]: 0 }) });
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
  const r = await saveScreen(ctx, { id: a, hook: "", command: "", split: JSON.stringify({ [a]: 80, [b]: 20, [n]: 50 }) });
  assert.ok(r);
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
      await saveScreen(ctx, { id, hook: "", command: "", split: JSON.stringify(posted) });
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
  await saveScreen(ctx, { id: a, hook: "", command: "", split: JSON.stringify({ [a]: 70, [b]: 30 }) });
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
const SPONSOR_CARD = (id, partner, tier) => ({ id, name: "Etoile Nord", partner, ...(tier ? { tier, share: 100 } : {}) });
const withCards = (ctx, cards, instances = [{ key: "sponsoring", module: "sponsors" }]) => { ctx.api.topics.collect = async (topic) => (topic === "sponsor.card" ? cards : []); ctx.api.instances = { list: async () => instances }; return ctx; };

test("2.9.0 table: no switch, no \"On screen\" entry; a written pill on the premium files only, premium first, a filter that reads the column", async () => {
  const ctx = setup();
  const [a, b, c] = [await add(ctx, "Camille", { status: "publie" }), await add(ctx, "lune_douce", { status: "a_contacter" }), await add(ctx, "etoile_nord", { status: "discussion" })];
  await toggle(ctx, a, true);
  withCards(ctx, []);
  const table = await tableOf(ctx);
  const col = table.columns.indexOf("Premium");
  assert.equal(col, 2);
  assert.deepEqual(table.filters, [{ column: 1, allLabel: "All statuses" }, { column: col, allLabel: "All partners" }]);
  assert.deepEqual(table.rows.map((r) => r[0]), ["Camille", "etoile_nord", "lune_douce"], "premium first, then the usual order (status, then name)");
  assert.deepEqual(table.rowIds, [a, c, b]);
  const pill = table.rows[0][col];
  assert.deepEqual([pill.text, pill.badge, pill.switch], ["Premium", "accent", undefined]);
  assert.equal(table.rows[1][col], "", "a line that is not premium has no word to repeat (R14)");
  assert.equal(JSON.stringify(table).includes("setTier"), false);
  assert.ok(!table.rowActions.some((x) => /screen/.test(x.href) || x.label === "On screen"), "no \"On screen\" entry");
  assert.deepEqual(table.rowActions.map((x) => x.label), ["Open", "Edit", "Delete the partner"]);
  assert.equal(def.adminActions.setTier, undefined);
  assert.equal(def.adminActions.saveScreen, undefined);
  assert.deepEqual(find(await panel(ctx, { screen: a }), "adminForm").filter((f) => f.presentation === "dialog"), [], "the old window address opens nothing");
});

test("2.9.0 table: a file is premium by itself OR when its linked Sponsoring page (sponsor.card.partner = the file) is; a page that is not premium adds nothing", async () => {
  const ctx = setup();
  const [a, b, c] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce"), await add(ctx, "Camille")];
  withCards(ctx, [SPONSOR_CARD("e1", a, "premium"), SPONSOR_CARD("e2", b), { id: "e3", name: "Other", partner: "nobody", tier: "premium" }]);
  const t = await tableOf(ctx);
  const by = Object.fromEntries(t.rows.map((r, i) => [r[0], r[2]]));
  assert.equal(by.etoile_nord.text, "Premium");
  assert.equal(by.lune_douce, "", "a linked page without a tier is not premium");
  assert.equal(by.Camille, "");
  assert.equal(t.rows[0][0], "etoile_nord", "premium first");
  const own = setup();
  const d = await add(own, "lune_douce");
  await toggle(own, d, true);
  assert.equal((await tableOf(withCards(own, []))).rows[0][2].text, "Premium", "premium on the file itself still counts");
  // The page stands for the file once it is premium or taken over: taken over and unticked = not premium (like the overlay); not taken over yet = the file's own level.
  withCards(own, [{ ...SPONSOR_CARD("e9", d), taken: true }]);
  assert.equal((await tableOf(own)).rows[0][2], "", "taken over and unticked: not premium any more");
  withCards(own, [SPONSOR_CARD("e9", d)]);
  assert.equal((await tableOf(own)).rows[0][2].text, "Premium", "the page does not stand for the file yet: the file's own level counts");
});

test("2.9.0 link: the partner page leads to the Sponsoring page, or to its creation when the file has none; the pill is a pill, without a link of its own (R25, R30)", async () => {
  const ctx = setup();
  const [a, b] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce")];
  await toggle(ctx, b, true);
  withCards(ctx, [SPONSOR_CARD("e1", a, "premium")]);
  const t = await tableOf(ctx);
  const cell = (brand) => t.rows.find((r) => r[0] === brand)[2];
  assert.deepEqual([cell("etoile_nord").text, cell("etoile_nord").href, cell("etoile_nord").title], ["Premium", undefined, undefined], "a pill: the core draws no link on it");
  assert.equal(cell("lune_douce").text, "Premium", "premium on the file, no page yet");
  const links = (blocks) => find(blocks, "links").flatMap((l) => l.items).map((i) => [i.label, i.href]);
  assert.deepEqual(links(await panel(ctx, { partner: a })).filter((x) => /Sponsoring/.test(x[0])), [["Open the Sponsoring page →", "/admin/entries/e1"]]);
  assert.deepEqual(links(await panel(ctx, { partner: b })).filter((x) => /Sponsoring/.test(x[0])), [["Create the Sponsoring page →", "/admin/entries/new?c=sponsoring"]]);
  const fr = withCards(setup({ locale: "fr" }), []);
  assert.deepEqual(links(await panel(fr, { partner: await add(fr, "Camille") })).filter((x) => /Sponsoring/.test(x[0])), [["Créer la fiche Sponsoring →", "/admin/entries/new?c=sponsoring"]]);
  // Without the Sponsors module: no link to invent on the partner page, the pill stays.
  const alone = withCards(setup(), [], []);
  const id = await add(alone, "etoile_nord"); await toggle(alone, id, true);
  assert.equal((await tableOf(alone)).rows[0][2].text, "Premium");
  assert.deepEqual(links(await panel(alone, { partner: id })).filter((x) => /Sponsoring/.test(x[0])), []);
});

test("2.9.0 a page taken over by name has no link field: the pill shows and the button finds it; two pages of that name find none", async () => {
  const ctx = setup();
  const a = await add(ctx, "Etoile Nord");
  await toggle(ctx, a, true);
  const named = { id: "e7", name: "  ÉTOILE   nord ", tier: "premium", share: 100 };
  withCards(ctx, [named]);
  const cell = (await tableOf(ctx)).rows[0][2];
  assert.equal(cell.text, "Premium");
  const links = (blocks) => find(blocks, "links").flatMap((l) => l.items).map((i) => [i.label, i.href]).filter((x) => /Sponsoring/.test(x[0]));
  assert.deepEqual(links(await panel(ctx, { partner: a })), [["Open the Sponsoring page →", "/admin/entries/e7"]]);
  // A non premium page found by name: the file is not premium through it, and the button says Open.
  const quiet = setup();
  const b = await add(quiet, "Lune Douce");
  withCards(quiet, [{ id: "e8", name: "lune douce" }]);
  assert.deepEqual(links(await panel(quiet, { partner: b })), [["Open the Sponsoring page →", "/admin/entries/e8"]]);
  // Two pages of the same name: unique match fails, so "Create".
  withCards(ctx, [named, { id: "e9", name: "Etoile Nord" }]);
  assert.deepEqual(links(await panel(ctx, { partner: a })), [["Create the Sponsoring page →", "/admin/entries/new?c=sponsoring"]]);
});

test("2.9.0 the same page for every role: the pill and the link need no right, the data stays protected by premium.edit", async () => {
  const base = setup();
  const id = await add(base, "etoile_nord");
  await toggle(base, id, true);
  assert.deepEqual([ADMIN("premium.edit"), EDITOR("premium.edit"), ONLY_OPEN("premium.edit"), ONLY_PREMIUM("premium.edit")], [true, false, false, true]);
  const shape = [];
  for (const can of [ADMIN, EDITOR, ONLY_OPEN, ONLY_PREMIUM]) {
    const ctx = withCards(setup({ can }), []);
    ctx.api.store = base.api.store;
    const t = await tableOf(ctx);
    shape.push(JSON.stringify([t.columns, t.rows.map((r) => r[2]), t.rowActions]));
  }
  assert.equal(new Set(shape).size, 1);
});

test("2.9.0 the data functions behind the tool: asking twice for the same state changes nothing more; an unknown file is refused", async () => {
  const ctx = setup();
  const [a, b] = [await add(ctx, "etoile_nord"), await add(ctx, "lune_douce")];
  await toggle(ctx, a, true); await toggle(ctx, b, true);
  await toggle(ctx, a, true);
  assert.deepEqual(await shares(ctx), { etoile_nord: 50, lune_douce: 50 });
  assert.ok(!(await toggle(ctx, "nope", true)));
  assert.ok(!(await toggle(ctx, "article:xyz", true)), "an article without a file has no file to mark");
  assert.ok(!(await saveScreen(ctx, { id: "nope", hook: "", command: "" })));
});

test("2.9.0 saving what is on screen through the data function keeps the other fields; the hook and the command are cleaned by the same rules as the tool", async () => {
  const ctx = setup();
  const a = await add(ctx, "etoile_nord", { brief: "never touched", benefits: "never touched either", chances: 40 });
  await toggle(ctx, a, true);
  await saveScreen(ctx, { id: a, hook: "Games for every evening", command: "!etoile", logo: "" });
  let row = await rowOf(ctx, a);
  assert.deepEqual([row.hook, row.command, row.tier, row.share, row.brief, row.benefits, row.chances], ["Games for every evening", "!etoile", "premium", 100, "never touched", "never touched either", 40]);
  await saveScreen(ctx, { id: a, hook: "", command: "" });
  row = await rowOf(ctx, a);
  assert.deepEqual(["hook" in row, "command" in row, row.tier], [false, false, "premium"]);
  assert.equal(data.cleanHook("x".repeat(46)).error, "hookTooLong");
  assert.equal(data.cleanHook("x".repeat(45)).value.length, 45);
  assert.equal(data.cleanCommand("two words").error, "commandInvalid");
});

test("2.9.0 manifest: reads sponsor.card, the tool says the setting is now done on the Sponsoring page, and still works", () => {
  const c = manifest.consumes.find((x) => x.topic === "sponsor.card");
  assert.deepEqual(c.schema.map((f) => `${f.key}:${f.type}${f.required ? "!" : ""}`), ["id:string!", "name:string!", "partner:string", "taken:boolean", "tier:string"]);
  assert.ok(c.label.en && c.label.fr);
  const tool = manifest.mcp.find((t) => t.name === "partner_premium_set");
  assert.match(tool.description, /Sponsoring page/);
  assert.match(manifest.i18n.fr["mcp.partner_premium_set"], /fiche Sponsoring/);
  assert.equal(typeof def.mcp.partner_premium_set, "function");
  assert.ok(manifest.provides.some((p) => p.topic === "partnership.partner"), "the topic stays one more version");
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
  await saveScreen(ctx, { id: a, hook: "Games for every evening", command: "!etoile" });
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
  const newKeys = ["premium", "premiumFieldDenied", "sponsorOpen", "sponsorCreate", "hook", "hookTooLong", "command", "commandInvalid", "allStatuses", "allPartners"];
  for (const k of newKeys) {
    for (const l of ["en", "fr"]) {
      const text = messages[l][k];
      assert.ok(text && text.trim(), `${l}:${k}`);
      assert.deepEqual(fillerPhrases(text), [], `${l}:${k} is filler`);
      assert.deepEqual(forbiddenWords(text, "partnerships"), [], `${l}:${k}`);
    }
    assert.deepEqual([...messages.en[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), [...messages.fr[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), k);
  }
  for (const k of ["premiumOn", "premiumOff", "premiumZero", "premiumSet", "premiumUnset", "premiumDenied", "onScreen", "screenTitle", "screenSubmit", "hookHelp", "exHook", "commandHelp", "exCommand", "shareLabel", "shareInvalid", "shareSearch", "shareNoMatch", "shareNever"]) {
    assert.ok(!(k in messages.en) && !(k in messages.fr), `${k}: a text of the old window or switch is out of both files`);
  }
  assert.ok(messages.en.sponsorOpen.length <= 60 && messages.fr.sponsorCreate.length <= 60);
});

test("pages with premium partners obey the ergonomics rules (field budget, wording, window) in English and in French", async () => {
  for (const locale of ["en", "fr"]) {
    const ctx = setup({ locale });
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push(await add(ctx, `marque_${i}`));
    for (const id of ids.slice(0, 3)) await toggle(ctx, id, true);
    withCards(ctx, [SPONSOR_CARD("e1", ids[3], "premium")]);
    for (const query of [{}, { partner: ids[0] }, { partner: ids[3] }, { edit: ids[0] }]) assertAdminPageErgonomics(await panel(ctx, query));
    const pill = (await tableOf(ctx)).rows[0][2];
    assert.equal(pill.text, locale === "fr" ? "Premium" : "Premium");
    assert.equal(pill.switch, undefined);
  }
});
