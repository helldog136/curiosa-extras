// Sponsors 1.4.0: the premium level of a sponsor card. Data (tier, hook, command, share), the shares that add up to 100 on the PUBLISHED premium cards only, the section of the
// card editor, the "On screen" tab, the right `premium.edit` checked on the server, the assistant tool, the exported card and the takeover of the premium partners.
// Everything is invented (etoile_nord, lune_douce, Camille).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { assertAdminPageErgonomics } from "./helpers/ergonomics.mjs";
import { parseManifest } from "@/core/modules/manifest";

const DIR = new URL("../modules/sponsors", import.meta.url).pathname;
const readJson = (p) => JSON.parse(fs.readFileSync(`${DIR}/${p}`, "utf8"));
const manifest = readJson("module.json");
const messages = { en: readJson("locales/en.json"), fr: readJson("locales/fr.json") };
const def = (await import("../modules/sponsors/index.mjs")).default;
const data = await import("../modules/sponsors/data.mjs");
const find = (blocks, type) => blocks.filter((b) => b.type === type);

const roles = (rights) => (right) => rights.includes(right);
const defaultRights = (role) => manifest.rights.filter((r) => r.default?.[role] === true).map((r) => r.id);
const ADMIN = roles(defaultRights("admin")), EDITOR = roles(defaultRights("editor")), ONLY_OPEN = roles(["open"]), ONLY_PREMIUM = roles(["premium.edit"]);

const card = (id, title, o = {}) => ({ id, title, summary: "", path: `/sponsors/${id}`, url: null, code: null, cover: null, publishedAt: new Date("2026-05-01T10:00:00Z"), tags: [], fields: {}, ...o });
/** `entries` is the live list of the PUBLISHED cards: a test publishes with push and unpublishes with splice, like the core would answer. */
function setup({ locale = "en", can = ADMIN, key = "sponsors", entries = [], topics = {} } = {}) {
  const ctx = fakeCtx({ key, moduleId: "sponsors", locale, messages: messages[locale], entries, topics });
  ctx.can = can;
  return ctx;
}
const cardRow = async (ctx, id) => (await ctx.api.store.list("cards", { limit: 1000 })).find((r) => r.data.entryId === id)?.data;
const shares = async (ctx) => Object.fromEntries((await ctx.api.store.list("cards", { limit: 1000 })).filter((r) => r.data.tier === "premium" && r.data.share !== undefined).map((r) => [r.data.entryId, r.data.share]));
const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const toggle = (ctx, id, on) => def.adminActions.setTier(ctx, { id, enabled: on ? "1" : "0" });
const panel = (ctx, query = {}) => def.adminPanel(ctx, { query });
const section = def.entryPanels.screen;
const target = (id, o = {}) => ({ id, title: "x", slug: "x", path: `/sponsors/${id}`, instance: "sponsors", published: true, ...o });
const saveSection = (ctx, id, values, o) => section.actions.save(ctx, target(id, o), values);
const cards = (ctx) => def.exports["sponsor.card"](ctx, { limit: 50 });

// ── Manifest ───────────────────────────────────────────────────────────────────────────────────
test("manifest: 1.4.0, the right and the tool follow the rights model, the section and the tab exist, the public fields are untouched", () => {
  const r = parseManifest(manifest);
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual([manifest.version, manifest.minCore], ["1.4.0", "0.63.0"]);
  for (const p of ["storage", "admin", "mcp"]) assert.ok(manifest.permissions.includes(p), p);
  assert.deepEqual(manifest.rights.map((x) => x.id), ["premium.edit"]);
  assert.deepEqual(manifest.rights[0].default, { admin: true, editor: false });
  for (const l of ["en", "fr"]) assert.ok(manifest.rights[0].label[l] && manifest.rights[0].help[l]);
  const tool = manifest.mcp.find((t) => t.name === "sponsor_premium_set");
  assert.deepEqual([tool.default, tool.level, tool.right, tool.readOnly ?? false, tool.destructive ?? false], [false, "publish", "premium.edit", false, false]);
  assert.deepEqual(tool.input.required, ["id", "premium"]);
  assert.ok(tool.label.en && tool.label.fr && /^[\x20-\x7e]+$/.test(tool.description), "English description, both labels");
  assert.deepEqual(Object.keys(def.mcp).sort(), manifest.mcp.map((t) => t.name).sort());
  assert.ok(manifest.i18n.fr["mcp.sponsor_premium_set"]);
  assert.deepEqual(manifest.entryPanels.map((p) => p.id), Object.keys(def.entryPanels));
  assert.deepEqual(manifest.tabs.map((t) => t.id), ["screen"]);
  // No `fieldSchema` field for the premium level: it would be printed on the public page.
  assert.deepEqual(manifest.content.fieldSchema.map((f) => f.key), ["partner"]);
  assert.deepEqual(Object.keys(def.tasks), ["premium-sync"]);
  const consumed = manifest.consumes.find((c) => c.topic === "partnership.partner").schema.map((s) => s.key);
  for (const k of ["tier", "hook", "command", "share"]) assert.ok(consumed.includes(k), k);
});

test("languages: EN and FR have the same keys and the same {variables}; no model name anywhere in the module files", () => {
  const keys = (o) => Object.keys(o).sort();
  assert.deepEqual(keys(messages.fr), keys(messages.en));
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of keys(messages.en)) assert.equal(vars(messages.fr[k]), vars(messages.en[k]), k);
  for (const f of ["README.md", "module.json", "index.mjs", "admin.mjs", "tools.mjs", "data.mjs"]) assert.doesNotMatch(fs.readFileSync(`${DIR}/${f}`, "utf8"), /claude-|sonnet|opus|haiku/i, f);
});

// ── The right: checked on the SERVER, in every action ──────────────────────────────────────────
test("rights: the Editors are refused by every action (the actions of an editor section are open to them), with the way out; the Administration is accepted", async () => {
  for (const [name, can] of [["editor", EDITOR], ["only open", ONLY_OPEN]]) {
    const ctx = setup({ can, entries: [card("e1", "Etoile Nord")] });
    for (const r of [await toggle(ctx, "e1", true), await def.adminActions.saveScreen(ctx, { id: "e1", hook: "x", command: "" }), await saveSection(ctx, "e1", { premium: "on", hook: "x", command: "" })]) {
      assert.equal(r.error, "Reserved to the Administration. Ask the person who runs the site.", name);
    }
    assert.equal(await cardRow(ctx, "e1"), undefined, `${name}: nothing written`);
    assert.deepEqual(await section.render(ctx, target("e1"), {}), [], `${name}: the section is not drawn for someone who cannot use it`);
    const tab = await panel(ctx);
    const table = find(tab, "table")[0];
    assert.deepEqual(table.rowActions, [], "no button");
    assert.ok(!table.rows.some((r) => r[1]?.switch), "no switch for who may not change it");
  }
  const admin = setup({ entries: [card("e1", "Etoile Nord")] });
  assert.equal((await toggle(admin, "e1", true)).ok, "Marked as premium.");
  assert.equal((await saveSection(admin, "e1", { premium: "on", hook: "Hello", command: "etoile" })).ok, "Saved.");
  assert.deepEqual(await cardRow(admin, "e1"), { entryId: "e1", tier: "premium", share: 100, hook: "Hello", command: "!etoile" });
  const custom = setup({ can: ONLY_PREMIUM, entries: [card("e1", "Etoile Nord")] });
  assert.equal((await toggle(custom, "e1", true)).ok, "Marked as premium.", "a custom role holding only this right may use it");
  const old = setup({ entries: [card("e1", "Etoile Nord")] });
  delete old.can;
  assert.ok((await toggle(old, "e1", true)).error, "an old core without ctx.can: refused");
});

test("rights: the title and the picture of a card are not touched by anything here; the actions only know their own collection", async () => {
  const entries = [card("e1", "Etoile Nord", { cover: "https://img.example/a.png" })];
  const ctx = setup({ entries });
  await toggle(ctx, "e1", true);
  assert.equal(entries[0].title, "Etoile Nord");
  assert.deepEqual((await ctx.api.store.list("cards")).map((r) => Object.keys(r.data).sort()), [["entryId", "share", "tier"]]);
  assert.ok(!ctx.calls.writes.some((w) => w.collection !== "cards"), "only the collection of this level is written");
  assert.equal((await toggle(ctx, "unknown", true)).error, "This sponsor was not found. Reload the page and try again.");
  assert.equal((await def.adminActions.setTier(ctx, { id: "e1", enabled: "maybe" })).error, "This sponsor was not found. Reload the page and try again.");
});

// ── The section of the card editor ─────────────────────────────────────────────────────────────
test("section: premium, hook and command in sight (3 fields), the others' cards are not shown; each instance shows it on its own cards only", async () => {
  const ctx = setup({ entries: [card("e1", "Etoile Nord")] });
  const [form] = await section.render(ctx, target("e1"), {});
  assert.equal(form.type, "adminForm");
  assert.deepEqual(form.fields.map((f) => f.name), ["premium", "hook", "command"]);
  assert.ok(form.fields.slice(1).every((f) => f.example), "a free field has an example");
  assert.deepEqual(await section.render(ctx, target("e1", { instance: "mes-partenariats" }), {}), [], "a card of another instance of this module: not here");
  assert.equal((await saveSection(ctx, "e1", { premium: "on", hook: "x", command: "" }, { instance: "mes-partenariats" })).error, "This sponsor was not found. Reload the page and try again.");
  assert.equal(await cardRow(ctx, "e1"), undefined);
  assertAdminPageErgonomics([form]);
});

test("section: an empty hook and an empty command are allowed; too long a hook and a bad command give an error under their field, nothing is saved", async () => {
  const ctx = setup({ entries: [card("e1", "Etoile Nord")] });
  assert.equal((await saveSection(ctx, "e1", { premium: "on", hook: "", command: "" })).ok, "Saved.");
  assert.deepEqual(await cardRow(ctx, "e1"), { entryId: "e1", tier: "premium", share: 100 });
  const r = await saveSection(ctx, "e1", { premium: "on", hook: "x".repeat(46), command: "two words" });
  assert.deepEqual(Object.keys(r.errors).sort(), ["command", "hook"]);
  assert.match(r.errors.hook, /45 characters at most.*Games for every evening/);
  assert.match(r.errors.command, /!etoile/);
  assert.deepEqual(await cardRow(ctx, "e1"), { entryId: "e1", tier: "premium", share: 100 });
  await saveSection(ctx, "e1", { premium: "on", hook: "  Games\n for you ", command: "Etoile_1" });
  assert.deepEqual([(await cardRow(ctx, "e1")).hook, (await cardRow(ctx, "e1")).command], ["Games for you", "!Etoile_1"]);
});

test("section: leaving premium keeps the text, drops the share; a row that holds nothing is removed", async () => {
  const ctx = setup({ entries: [card("e1", "Etoile Nord")] });
  await saveSection(ctx, "e1", { premium: "on", hook: "Hello", command: "" });
  await saveSection(ctx, "e1", { premium: "", hook: "Hello", command: "" });
  assert.deepEqual(await cardRow(ctx, "e1"), { entryId: "e1", hook: "Hello" });
  await saveSection(ctx, "e1", { premium: "", hook: "", command: "" });
  assert.equal(await cardRow(ctx, "e1"), undefined);
  assert.equal((await ctx.api.store.list("cards")).length, 0);
});

// ── The shares ─────────────────────────────────────────────────────────────────────────────────
test("shares: the first premium card takes 100, a second one an equal part, a third one arrives at its part and the others give in proportion", async () => {
  const entries = [card("a", "etoile_nord"), card("b", "lune_douce"), card("c", "Camille")];
  const ctx = setup({ entries });
  await toggle(ctx, "a", true);
  assert.deepEqual(await shares(ctx), { a: 100 });
  await toggle(ctx, "b", true);
  assert.deepEqual(await shares(ctx), { a: 50, b: 50 });
  await toggle(ctx, "c", true);
  const s = await shares(ctx);
  assert.equal(total(s), 100);
  assert.ok(Object.values(s).every((x) => x >= 33), JSON.stringify(s));
});

test("shares: leaving gives the part back in proportion, the card holds no share any more, the last one leaves nothing behind", async () => {
  const entries = [card("a", "etoile_nord"), card("b", "lune_douce"), card("c", "Camille")];
  const ctx = setup({ entries });
  for (const id of ["a", "b", "c"]) await toggle(ctx, id, true);
  await def.adminActions.saveScreen(ctx, { id: "a", hook: "", command: "", split: JSON.stringify({ a: 60, b: 30, c: 10 }) });
  assert.deepEqual(await shares(ctx), { a: 60, b: 30, c: 10 });
  await toggle(ctx, "c", false);
  assert.deepEqual(await shares(ctx), { a: 67, b: 33 });
  assert.equal(await cardRow(ctx, "c"), undefined, "nothing left on a card that is not premium");
  await toggle(ctx, "b", false);
  assert.deepEqual(await shares(ctx), { a: 100 });
  await toggle(ctx, "a", false);
  assert.deepEqual(await shares(ctx), {});
  assert.equal((await ctx.api.store.list("cards")).length, 0);
});

test("shares: 0 % stays premium and is never shown; a new premium card arrives next to a 0 %; all at 0 % means equal parts", async () => {
  const entries = [card("a", "etoile_nord"), card("b", "lune_douce"), card("c", "Camille")];
  const ctx = setup({ entries });
  await toggle(ctx, "a", true); await toggle(ctx, "b", true);
  await def.adminActions.saveScreen(ctx, { id: "a", hook: "", command: "", split: JSON.stringify({ a: 100, b: 0 }) });
  assert.deepEqual(await shares(ctx), { a: 100, b: 0 });
  assert.equal((await cardRow(ctx, "b")).tier, "premium");
  const table = find(await panel(ctx), "table")[0];
  assert.equal(table.rows.find((r) => r[0] === "lune_douce")[1].switch.note, "0 %, not shown");
  await toggle(ctx, "c", true);
  assert.deepEqual(await shares(ctx), { a: 67, b: 0, c: 33 });
  const zero = setup({ entries: [card("x", "etoile_nord"), card("y", "lune_douce")] });
  await zero.api.store.add("cards", { entryId: "x", tier: "premium", share: 0 });
  await zero.api.store.add("cards", { entryId: "y", tier: "premium", share: 0 });
  assert.deepEqual(data.premiumSplit(zero, await data.rows(zero), new Set(["x", "y"])), { x: 50, y: 50 });
  await data.rebalance(zero);
  assert.deepEqual(await shares(zero), { x: 50, y: 50 });
});

test("shares: the window saves the split as asked (over 50 % included); a card that is not premium or not published is never counted; a stranger in the split is dropped", async () => {
  const entries = [card("a", "etoile_nord"), card("b", "lune_douce"), card("n", "Camille")];
  const ctx = setup({ entries });
  await toggle(ctx, "a", true); await toggle(ctx, "b", true);
  const r = await def.adminActions.saveScreen(ctx, { id: "a", hook: "", command: "", split: JSON.stringify({ a: 80, b: 20, n: 50, ghost: 10 }) });
  assert.equal(r.ok, "Saved.");
  assert.deepEqual(await shares(ctx), { a: 80, b: 20 });
  assert.equal(await cardRow(ctx, "n"), undefined);
  assert.equal((await def.adminActions.saveScreen(ctx, { id: "a", hook: "", command: "", split: "{not json" })).error, "The shares could not be read. Close the window and try again.");
  assert.deepEqual(await shares(ctx), { a: 80, b: 20 }, "an unreadable split never becomes equal parts");
  assert.equal((await def.adminActions.saveScreen(ctx, { id: "ghost", hook: "", command: "" })).error, "This sponsor was not found. Reload the page and try again.");
});

test("shares: whatever happens (switches, windows, tool, unpublication, deletion, publication) the published premium cards add up to 100, in 300 random steps", async () => {
  const entries = [];
  const ctx = setup({ entries });
  const live = new Set(), all = [];
  for (let i = 0; i < 6; i++) { const c = card(`m${i}`, `marque_${i}`); all.push(c); entries.push(c); live.add(c.id); }
  let seed = 11;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let step = 0; step < 300; step++) {
    const c = all[rnd(all.length)];
    const kind = rnd(5);
    if (kind === 0) await toggle(ctx, c.id, rnd(2) === 0);
    else if (kind === 1) await def.mcp.sponsor_premium_set(ctx, { id: c.id, premium: true, share: rnd(101) }).catch((e) => { if (!/not found/.test(e.message)) throw e; });
    else if (kind === 2) await def.adminActions.saveScreen(ctx, { id: c.id, hook: "", command: "", split: JSON.stringify(Object.fromEntries(all.map((x) => [x.id, rnd(101)]))) });
    else if (kind === 3) { // publication / unpublication / deletion all look the same to a module: the card is, or is not, in the published list
      if (entries.includes(c)) entries.splice(entries.indexOf(c), 1); else entries.push(c);
      await data.rebalance(ctx);
    } else await saveSection(ctx, c.id, { premium: rnd(2) ? "on" : "", hook: "", command: "" }, { published: entries.includes(c) });
    const pub = new Set(entries.map((e) => e.id));
    const rows = (await ctx.api.store.list("cards", { limit: 1000 })).map((r) => r.data);
    const counted = rows.filter((r) => r.tier === "premium" && pub.has(r.entryId));
    if (counted.length) {
      assert.equal(total(Object.fromEntries(counted.map((r, i) => [i, r.share]))), 100, `step ${step}: ${JSON.stringify(counted)}`);
      for (const r of counted) assert.ok(Number.isInteger(r.share) && r.share >= 0 && r.share <= 100);
    }
    for (const r of rows.filter((x) => x.tier !== "premium" || !pub.has(x.entryId))) assert.equal("share" in r, false, `step ${step}: a card that does not count holds a share`);
    // What the overlay reads is always 100 as well, even before the rebalance wrote it.
    const read = (await cards(ctx)).filter((x) => x.tier === "premium");
    if (read.length) assert.equal(total(Object.fromEntries(read.map((x, i) => [i, x.share]))), 100);
  }
});

// ── Draft, unpublication, deletion ─────────────────────────────────────────────────────────────
test("draft: a draft can be premium and keeps its text; it holds no share and is not exported until it is published, then it takes an equal part", async () => {
  const a = card("a", "etoile_nord"), d = card("d", "lune_douce");
  const entries = [a];
  const ctx = setup({ entries });
  await toggle(ctx, "a", true);
  const r = await saveSection(ctx, "d", { premium: "on", hook: "Coming soon", command: "lune" }, { published: false });
  assert.equal(r.ok, "Saved. A draft takes its share once published.");
  assert.deepEqual(await cardRow(ctx, "d"), { entryId: "d", tier: "premium", hook: "Coming soon", command: "!lune" });
  assert.deepEqual(await shares(ctx), { a: 100 }, "the draft takes nothing from the published card");
  assert.deepEqual((await cards(ctx)).map((c) => [c.id, c.tier, c.share]), [["a", "premium", 100]]);
  entries.push(d); // publication
  assert.deepEqual((await cards(ctx)).map((c) => [c.id, c.share]), [["a", 50], ["d", 50]], "read at once, before anything is written");
  await data.rebalance(ctx);
  assert.deepEqual(await shares(ctx), { a: 50, d: 50 });
  const exported = (await cards(ctx)).find((c) => c.id === "d");
  assert.deepEqual([exported.tier, exported.hook, exported.command], ["premium", "Coming soon", "!lune"]);
});

test("unpublication and deletion: the part goes back to the other premium cards; a card published again arrives at an equal part", async () => {
  const [a, b, c] = [card("a", "etoile_nord"), card("b", "lune_douce"), card("c", "Camille")];
  const entries = [a, b, c];
  const ctx = setup({ entries });
  for (const id of ["a", "b", "c"]) await toggle(ctx, id, true);
  await def.adminActions.saveScreen(ctx, { id: "a", hook: "", command: "", split: JSON.stringify({ a: 60, b: 30, c: 10 }) });
  entries.splice(entries.indexOf(c), 1);
  assert.deepEqual((await cards(ctx)).map((x) => [x.id, x.share]), [["a", 67], ["b", 33]], "read at once");
  await def.tasks["premium-sync"].run(ctx);
  assert.deepEqual(await shares(ctx), { a: 67, b: 33 });
  assert.deepEqual(await cardRow(ctx, "c"), { entryId: "c", tier: "premium" }, "still premium, no share while it is not published");
  entries.push(c);
  await def.tasks["premium-sync"].run(ctx);
  const s = await shares(ctx);
  assert.equal(total(s), 100);
  assert.ok(s.c >= 33, JSON.stringify(s));
  // Both others leave the list: the last one takes 100.
  entries.splice(0, 2);
  await def.tasks["premium-sync"].run(ctx);
  assert.deepEqual(await shares(ctx), { c: 100 });
});

test("a single premium card shows 100; nothing premium shows no share anywhere", async () => {
  const ctx = setup({ entries: [card("a", "etoile_nord"), card("b", "lune_douce")] });
  assert.deepEqual((await cards(ctx)).map((c) => Object.keys(c).filter((k) => ["tier", "hook", "command", "share"].includes(k))), [[], []]);
  await toggle(ctx, "b", true);
  assert.equal((await cards(ctx)).find((c) => c.id === "b").share, 100);
});

// ── The exported card and the public page ──────────────────────────────────────────────────────
test("sponsor.card: the four fields for a premium card only; a card that is not premium is exactly what it was; the public slots do not change", async () => {
  const entries = [card("a", "Etoile Nord", { summary: "s", code: "ETOILE", fields: { partner: "p1" } }), card("b", "lune_douce")];
  const ctx = setup({ entries, topics: { "partnership.partner": [{ id: "p1", title: "Etoile Nord", logo: "https://img.example/l.png" }] } });
  const before = await cards(ctx);
  await saveSection(ctx, "a", { premium: "on", hook: "Games", command: "etoile" });
  const after = await cards(ctx);
  const { tier, hook, command, share, ...rest } = after[0];
  assert.deepEqual([tier, hook, command, share], ["premium", "Games", "!etoile", 100]);
  assert.deepEqual(rest, before[0], "same card, plus the four fields");
  assert.deepEqual(after[1], before[1]);
  assert.equal(after[0].logo, "https://img.example/l.png", "the logo of the linked partner is still the fallback");
  await saveSection(ctx, "a", { premium: "on", hook: "", command: "" });
  const bare = (await cards(ctx))[0];
  assert.deepEqual([bare.tier, "hook" in bare && bare.hook !== undefined, "command" in bare && bare.command !== undefined, bare.share], ["premium", false, false, 100], "empty text is simply absent");
  // The public page: the notice only, the same on every card, whatever the premium level.
  const slot = def.slots["entry.top"]({ ...ctx, page: { key: "sponsors" }, entry: { id: "a" } });
  assert.match(slot[0].text, /Commercial partnership/);
  assert.doesNotMatch(JSON.stringify(slot), /premium|hook|share/i);
  assert.deepEqual(manifest.content.fieldSchema.map((f) => f.key), ["partner"]);
});

test("two instances of the module: each keeps its own premium cards and its own total of 100", async () => {
  const one = setup({ key: "sponsors", entries: [card("a", "etoile_nord"), card("b", "lune_douce")] });
  const two = setup({ key: "mes-partenariats", entries: [card("z", "Camille")] });
  await toggle(one, "a", true); await toggle(one, "b", true); await toggle(two, "z", true);
  assert.deepEqual(await shares(one), { a: 50, b: 50 });
  assert.deepEqual(await shares(two), { z: 100 });
  assert.deepEqual(await section.render(two, target("a", { instance: "sponsors" }), {}), []);
  assert.equal((await section.render(two, target("z", { instance: "mes-partenariats" }), {})).length, 1);
});

// ── The tab ────────────────────────────────────────────────────────────────────────────────────
test("tab: published cards only, premium first, one switch per line writing no word, live search, the window with the shares when there are two premium cards", async () => {
  const ctx = setup({ entries: [card("b", "lune_douce"), card("a", "etoile_nord"), card("c", "Camille")] });
  await toggle(ctx, "c", true);
  const blocks = await panel(ctx);
  assert.ok(blocks.every((b) => b.tab === "screen"));
  const table = find(blocks, "table")[0];
  assert.equal(table.searchable, true);
  assert.deepEqual(table.rows.map((r) => r[0]), ["Camille", "etoile_nord", "lune_douce"]);
  assert.deepEqual(table.rows[0][1], { text: "Premium", switch: { on: true, action: "setTier", label: "Camille", onText: "premium sponsor: on", offText: "premium sponsor: off" } });
  assert.equal(table.rows[1][1].text, "", "no word repeated on the other lines");
  assert.deepEqual(table.filters, [{ column: 1, allLabel: "All sponsors" }]);
  assert.equal(table.rows[0][2], "100 %");
  assert.equal(table.rows[1][2], "");
  assert.ok(def.adminActions[table.rows[0][1].switch.action]);
  assertAdminPageErgonomics(blocks);
  // One premium card: the window has no shares field. Two: it has.
  let dialog = find(await panel(ctx, { screen: "c" }), "adminForm")[0];
  assert.deepEqual(dialog.fields.map((f) => f.name), ["id", "hook", "command"]);
  await toggle(ctx, "a", true);
  dialog = find(await panel(ctx, { screen: "a" }), "adminForm")[0];
  const sharesField = dialog.fields.find((f) => f.kind === "shares");
  assert.deepEqual(sharesField.shares.map((s) => s.id).sort(), ["a", "c"]);
  assert.equal(JSON.parse(sharesField.value).a + JSON.parse(sharesField.value).c, 100);
  assert.equal(dialog.presentation, "dialog");
  assert.ok(dialog.fields.filter((f) => f.kind !== "hidden").length <= 5);
  assertAdminPageErgonomics([dialog]);
  // A window asked for a draft or an unknown card is not drawn.
  assert.equal(find(await panel(ctx, { screen: "ghost" }), "adminForm").length, 0);
});

test("tab: with no published card the page says so; in French the texts are the French ones", async () => {
  const ctx = setup({ locale: "fr" });
  const blocks = await panel(ctx);
  assert.deepEqual(blocks.map((b) => b.type), ["markdown", "markdown"]);
  assert.match(blocks[1].text, /Aucun sponsor publié/);
  assertAdminPageErgonomics(blocks);
});

// ── The assistant tool ─────────────────────────────────────────────────────────────────────────
test("tool: sets premium, hook, command and share with the same function as the switch; refuses what is wrong with a message an assistant can act on", async () => {
  const entries = [card("a", "etoile_nord"), card("b", "lune_douce")];
  const ctx = setup({ entries });
  const r = await def.mcp.sponsor_premium_set(ctx, { id: "a", premium: true, hook: "Hello", command: "etoile", share: 100 });
  assert.deepEqual([r.premium, r.share], [true, 100]);
  const r2 = await def.mcp.sponsor_premium_set(ctx, { id: "b", premium: true, share: 25 });
  assert.deepEqual(r2.premiumSponsors.map((p) => [p.id, p.share]).sort(), [["a", 75], ["b", 25]]);
  assert.deepEqual(entries.map((e) => e.title), ["etoile_nord", "lune_douce"], "never a title");
  const list = await def.mcp.sponsor_premium_list(ctx);
  assert.deepEqual(list.map((x) => [x.id, x.tier, x.hook, x.command, x.share]), [["a", "premium", "Hello", "!etoile", 75], ["b", "premium", null, null, 25]]);
  for (const [args, re] of [[{ id: "a", premium: "yes" }, /true or false/], [{ id: "a", premium: true, hook: "x".repeat(46) }, /45 characters/], [{ id: "a", premium: true, command: "a b" }, /command/], [{ id: "a", premium: true, share: 101 }, /0 to 100/], [{ id: "a", premium: false, hook: "x" }, /only apply/], [{ id: "ghost", premium: true }, /not found/]]) {
    await assert.rejects(def.mcp.sponsor_premium_set(ctx, args), (e) => e.expose === true && re.test(e.message), JSON.stringify(args));
  }
  await def.mcp.sponsor_premium_set(ctx, { id: "b", premium: false });
  assert.deepEqual(await shares(ctx), { a: 100 });
});

test("tool: a draft already set from the editor can be reached; an id made up is refused and writes nothing", async () => {
  const ctx = setup({ entries: [] });
  await saveSection(ctx, "d1", { premium: "on", hook: "", command: "" }, { published: false });
  const r = await def.mcp.sponsor_premium_set(ctx, { id: "d1", premium: true, hook: "Soon" });
  assert.equal(r.published, false);
  assert.equal((await cardRow(ctx, "d1")).hook, "Soon");
  await assert.rejects(def.mcp.sponsor_premium_set(ctx, { id: "made-up", premium: true }), /not found/);
  assert.equal(await cardRow(ctx, "made-up"), undefined);
});

// ── Takeover of the premium partners of the Partnerships module ────────────────────────────────
const partner = (id, title, o = {}) => ({ id, title, status: "accepte", tier: "premium", hook: "Games for every evening", command: "!etoile", share: 100, ...o });
const run = (ctx) => def.tasks["premium-sync"].run(ctx);

test("takeover: a premium partner with a published card that does not link to it (same name) moves to the card, with the same hook, command and share; the card exports them; running again changes nothing", async () => {
  const entries = [card("e1", "Etoile  NORD"), card("e2", "lune_douce")];
  const ctx = setup({ entries, topics: { "partnership.partner": [partner("p1", "Etoile Nord")] } });
  await run(ctx);
  assert.deepEqual(await cardRow(ctx, "e1"), { entryId: "e1", tier: "premium", hook: "Games for every evening", command: "!etoile", share: 100 });
  const exported = (await cards(ctx)).find((c) => c.id === "e1");
  assert.deepEqual([exported.tier, exported.hook, exported.command, exported.share], ["premium", "Games for every evening", "!etoile", 100]);
  assert.equal((await cards(ctx)).find((c) => c.id === "e2").tier, undefined);
  const writes = ctx.calls.writes.length;
  await run(ctx); await run(ctx);
  assert.equal(ctx.calls.writes.length, writes, "nothing written the second time");
  // Taken over ONCE: the person turns the card off, the partner is still premium over there, the card stays off.
  await toggle(ctx, "e1", false);
  await run(ctx);
  assert.deepEqual(await cardRow(ctx, "e1"), { entryId: "e1", hook: "Games for every evening", command: "!etoile" }, "off: only the text stays");
});

test("takeover: the link of the card (partner) comes first, even when the names differ; accents and case never matter, a word that only contains the name does not match", async () => {
  const ctx = setup({ entries: [card("e1", "Boutique du coin", { fields: { partner: "p1" } }), card("e2", "Étoile Nord"), card("e3", "Etoile Nord Shop")], topics: { "partnership.partner": [partner("p1", "Etoile Nord", { share: 40 }), partner("p2", "etoile nord", { share: 60, hook: "", command: "" })] } });
  await run(ctx);
  assert.deepEqual(await cardRow(ctx, "e1"), { entryId: "e1", tier: "premium", hook: "Games for every evening", command: "!etoile", share: 40 });
  assert.deepEqual(await cardRow(ctx, "e2"), { entryId: "e2", tier: "premium", share: 60 });
  assert.equal(await cardRow(ctx, "e3"), undefined);
  assert.equal(total(await shares(ctx)), 100);
});

test("takeover: two cards of the same name, or no card, copy nothing and the partner is reported in the tab with a way to the list (only then)", async () => {
  const ctx = setup({ entries: [card("e1", "Etoile Nord"), card("e2", "etoile nord"), card("e3", "lune_douce")], topics: { "partnership.partner": [partner("p1", "Etoile Nord"), partner("p2", "Nobody", { share: 0 })] } });
  await run(ctx);
  assert.equal((await ctx.api.store.list("cards")).length, 0);
  const blocks = await panel(ctx);
  const warn = blocks.find((b) => b.type === "markdown" && /premium partners have no sponsor card yet/.test(b.text));
  assert.ok(warn);
  assert.match(warn.text, /2 premium partners have no sponsor card yet \(Etoile Nord, Nobody\)/);
  assert.deepEqual(find(blocks, "links")[0].items, [{ label: "Open the sponsor list", href: "/admin/entries" }]);
  // The partner is found later (a card is renamed): the next pass takes it over, the report goes away.
  const entries = await ctx.api.entries.list();
  entries.splice(1, 1);
  await run(ctx);
  assert.equal((await cardRow(ctx, "e1")).tier, "premium");
  assert.match(find(await panel(ctx), "markdown").map((b) => b.text).join("\n"), /1 premium partner has no sponsor card yet \(Nobody\)/);
  // Nothing to report: no line, no button.
  const quiet = setup({ entries: [card("e1", "Etoile Nord")], topics: { "partnership.partner": [partner("p1", "Etoile Nord")] } });
  await run(quiet);
  assert.equal(find(await panel(quiet), "links").length, 0);
});

test("takeover: a card that already has a row is never overwritten; two partners claiming one card copy nothing; a partner that is not premium is ignored", async () => {
  const ctx = setup({ entries: [card("e1", "Etoile Nord"), card("e2", "Camille")], topics: { "partnership.partner": [partner("p1", "Etoile Nord"), partner("p2", "Camille", { tier: undefined }), partner("p3", "lune_douce")] } });
  await ctx.api.store.add("cards", { entryId: "e1", tier: "premium", hook: "Mine", share: 100 });
  await run(ctx);
  assert.deepEqual(await cardRow(ctx, "e1"), { entryId: "e1", tier: "premium", hook: "Mine", share: 100 });
  assert.equal(await cardRow(ctx, "e2"), undefined);
  const twice = setup({ entries: [card("e1", "Boutique", { fields: { partner: "p1" } })], topics: { "partnership.partner": [partner("p1", "Etoile Nord"), partner("p2", "Boutique")] } });
  await run(twice);
  assert.equal((await twice.api.store.list("cards")).length, 0, "p1 links to the card and p2 has its name: two claims, nothing is guessed");
});

test("takeover: a draft card is not visible to a module, so its partner waits and is reported; once the card is published it is taken over", async () => {
  const entries = [];
  const ctx = setup({ entries, topics: { "partnership.partner": [partner("p1", "Etoile Nord")] } });
  await run(ctx);
  assert.equal((await ctx.api.store.list("cards")).length, 0);
  assert.match(find(await panel(ctx), "markdown").map((b) => b.text).join("\n"), /Etoile Nord/);
  entries.push(card("e1", "Etoile Nord"));
  await run(ctx);
  assert.deepEqual(await shares(ctx), { e1: 100 });
});

test("takeover: with two premium partners the shares carry over and add up to 100 on the published cards; the old subject is read as it is (never written)", async () => {
  const partners = [partner("p1", "Etoile Nord", { share: 70 }), partner("p2", "lune_douce", { share: 30, hook: "", command: "" })];
  const ctx = setup({ entries: [card("e1", "Etoile Nord"), card("e2", "lune_douce")], topics: { "partnership.partner": partners } });
  await run(ctx);
  assert.deepEqual(await shares(ctx), { e1: 70, e2: 30 });
  assert.deepEqual(partners.map((p) => p.share), [70, 30]);
});

test("takeover: without the Partnerships module (no topic) nothing happens, and nothing is reported", async () => {
  const ctx = setup({ entries: [card("e1", "Etoile Nord")] });
  await run(ctx);
  assert.equal((await ctx.api.store.list("cards")).length, 0);
  assert.equal(find(await panel(ctx), "links").length, 0);
});

// ── Two sponsors instances: one takeover per partner for the whole site (C-443-1) ──────────────
const topicCard = (c) => ({ id: c.id, name: c.title, partner: c.fields?.partner });
test("takeover with two instances: two cards of the same name on the site copy nothing in either instance, and both report the partner", async () => {
  const a = card("e1", "Etoile Nord"), b = card("f1", "Etoile Nord");
  const topics = { "partnership.partner": [partner("p1", "Etoile Nord")], "sponsor.card": [topicCard(a), topicCard(b)] };
  const one = setup({ key: "sponsors", entries: [a], topics }), two = setup({ key: "sponsors-2", entries: [b], topics });
  await run(one); await run(two);
  assert.equal(await cardRow(one, "e1"), undefined);
  assert.equal(await cardRow(two, "f1"), undefined);
  for (const ctx of [one, two]) assert.match(find(await panel(ctx), "markdown").map((x) => x.text).join("\n"), /Etoile Nord/);
});
test("takeover with two instances: a card that is the only one of its name on the site is taken over by ITS instance only, the other instance copies and reports nothing", async () => {
  const a = card("e1", "Etoile Nord"), b = card("f1", "lune_douce");
  const topics = { "partnership.partner": [partner("p1", "Etoile Nord")], "sponsor.card": [topicCard(a), topicCard(b)] };
  const one = setup({ key: "sponsors", entries: [a], topics }), two = setup({ key: "sponsors-2", entries: [b], topics });
  await run(two); await run(one); await run(two); await run(one);
  assert.equal((await cardRow(one, "e1")).tier, "premium");
  assert.equal(await cardRow(two, "f1"), undefined);
  assert.doesNotMatch(find(await panel(two), "markdown").map((x) => x.text).join("\n"), /Etoile Nord/);
});

test("sponsor.card: `taken` marks the card a premium partner was taken over onto, even when the card is not premium any more; a card never taken over has none", async () => {
  const ctx = setup({ entries: [card("e1", "Etoile Nord"), card("e2", "lune_douce")], topics: { "partnership.partner": [partner("p1", "Etoile Nord")] } });
  assert.equal((await cards(ctx)).some((c) => "taken" in c), false, "nothing before the takeover");
  await run(ctx);
  await toggle(ctx, "e1", false);
  const out = await cards(ctx);
  assert.deepEqual([out.find((c) => c.id === "e1").taken, out.find((c) => c.id === "e1").tier, out.find((c) => c.id === "e2").taken], [true, undefined, undefined]);
});
