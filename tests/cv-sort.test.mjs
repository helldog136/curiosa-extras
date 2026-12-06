// Curriculum vitae 0.3.0: the automatic order of experience and education ("Order of experience and education": "By date" by default, "Manual" = the order of 0.2.x).
// One pure comparator (`compareByDate` in data.mjs) is shared by the editor, the public page (and so the PDF) and the assistant tools; nothing stored changes.
import test from "node:test";
import assert from "node:assert/strict";
import { ctxFor, mcpCtx, tool, ALL, rows, act, panel, def, manifest, messages, data, sections } from "./helpers/cvKit.mjs";

const row = (title, period, pos = 1, createdAt = 0) => ({ title, pos, createdAt, period: period ? parse(period) : null });
const parse = (p) => { const [from, to = ""] = p.split("/"); return { from, to }; };
const titles = (list) => list.map((r) => r.title);
const sorted = (list) => titles([...list].sort(data.compareByDate));
const exp = (ctx) => rows(ctx, "cv_experience");
const shownTitles = async (ctx, section = "experience") => (await panel(ctx, { s: section })).find((b) => b.type === "table").rows.map((r) => r[0]);

test("comparator: ongoing first, then end date descending, then start date descending", () => {
  const list = [
    row("closed 2019", "2015-01-01/2019-06-30"),
    row("ongoing old", "2010-01-01/"),
    row("closed 2022", "2020-01-01/2022-03-31"),
    row("ongoing new", "2023-05-01/"),
    row("closed 2022 started later", "2021-06-01/2022-03-31"),
  ];
  assert.deepEqual(sorted(list), ["ongoing new", "ongoing old", "closed 2022 started later", "closed 2022", "closed 2019"]);
});

test("comparator: equal dates fall back to position, then to creation time", () => {
  const same = "2020-01-01/2021-01-01";
  assert.deepEqual(sorted([row("b", same, 2), row("a", same, 1), row("c", same, 3)]), ["a", "b", "c"]);
  assert.deepEqual(sorted([row("late", same, 1, 20), row("early", same, 1, 10)]), ["early", "late"]);
  assert.deepEqual(sorted([row("p2", "2020-01-01/", 2), row("p1", "2020-01-01/", 1)]), ["p1", "p2"], "two ongoing rows from the same day");
});

test("comparator: rows without a period come last, in position order", () => {
  const list = [row("none 2", "", 2), row("dated", "2001-01-01/2002-01-01", 9), row("none 1", "", 1), row("ongoing", "2024-01-01/", 8)];
  assert.deepEqual(sorted(list), ["ongoing", "dated", "none 1", "none 2"]);
});

test("comparator: pure (does not change its input) and orderRows follows the mode and the list", () => {
  const exper = sections.sectionOf("experience"), skills = sections.sectionOf("skills");
  const list = [row("old", "2001-01-01/2002-01-01", 1), row("new", "2020-01-01/", 2)];
  const copy = structuredClone(list);
  assert.deepEqual(titles(data.orderRows(list, exper, "date")), ["new", "old"]);
  assert.deepEqual(list, copy);
  assert.deepEqual(titles(data.orderRows(list, exper, "manual")), ["old", "new"], "Manual = position, as before");
  assert.deepEqual(titles(data.orderRows(list, skills, "date")), ["old", "new"], "skills never follow dates");
});

test("setting: one segmented choice, \"By date\" by default, \"Manual\", FR and EN, nothing mandatory", () => {
  const s = manifest.settings;
  const o = s.find((x) => x.key === "order");
  assert.deepEqual([o.key, o.type, o.display, o.default, o.optional], ["order", "select", "segmented", "date", true]);
  assert.deepEqual([o.label.en, o.label.fr], ["Order of experience and education", "Ordre de l'expérience et de la formation"]);
  assert.deepEqual(o.options.map((x) => [x.value, x.label.en, x.label.fr]), [["date", "By date", "Par date"], ["manual", "Manual", "Manuel"]]);
  for (const t of [o.label, ...o.options.map((x) => x.label)]) assert.ok(t.en.length <= 60 && t.fr.length <= 60 && !/:$/.test(t.en + t.fr));
  assert.equal(manifest.version, "0.4.0");
  assert.deepEqual(Object.keys(messages("fr")).sort(), Object.keys(messages("en")).sort());
  assert.ok(messages("fr").errMoveByDate && messages("en").errMoveByDate);
});

async function fill(ctx) {
  // Created in this order (so `pos` 1..6); the title is in French and in English.
  const add = (title_fr, title_en, period) => act(ctx, "save", { s: "experience", title_fr, title_en, ...(period ? { period } : {}) });
  await add("Ancien poste", "Old job", "2012-01-01/2015-12-31");
  await add("Sans dates", "No dates");
  await add("Poste actuel", "Current job", "2023-02-01/");
  await add("Poste récent", "Recent job", "2016-01-01/2022-12-31");
  await add("Autre sans dates", "Other no dates");
  await add("Stage", "Internship", "2016-01-01/2022-12-31");
}

test("editor: by date by default (mixed rows, two languages), without Move up / Move down; stored data untouched", async () => {
  for (const [locale, expected] of [["fr", ["Poste actuel", "Poste récent", "Stage", "Ancien poste", "Sans dates", "Autre sans dates"]], ["en", ["Current job", "Recent job", "Internship", "Old job", "No dates", "Other no dates"]]]) {
    const ctx = ctxFor({ locale });
    await fill(ctx);
    const before = JSON.stringify(ctx.dumpStore());
    assert.deepEqual(await shownTitles(ctx), expected, `${locale}: equal dates keep the order of creation, rows without a period come last`);
    const table = (await panel(ctx, { s: "experience" })).find((b) => b.type === "table");
    assert.deepEqual(table.rowActions.map((a) => a.label), locale === "fr" ? ["Modifier", "Supprimer"] : ["Edit", "Delete"]);
    assert.equal(JSON.stringify(ctx.dumpStore()), before, "reading writes nothing");
    assert.deepEqual(exp(ctx).map((r) => r.pos).sort(), [1, 2, 3, 4, 5, 6]);
  }
});

test("editor: a move in \"By date\" mode is refused with what to do, and changes nothing", async () => {
  const ctx = ctxFor();
  await fill(ctx);
  const before = JSON.stringify(ctx.dumpStore());
  const r = await act(ctx, "up", { id: exp(ctx)[2].id });
  assert.match(r.error, /Manuel/);
  assert.equal(r.redirect, undefined);
  assert.equal(JSON.stringify(ctx.dumpStore()), before);
});

test("editor: education follows the dates too; skills, languages and links keep position order", async () => {
  const ctx = ctxFor();
  await act(ctx, "save", { s: "education", title_fr: "Licence", period: "2008-09-01/2011-06-30" });
  await act(ctx, "save", { s: "education", title_fr: "Master", period: "2011-09-01/2013-06-30" });
  assert.deepEqual(await shownTitles(ctx, "education"), ["Master", "Licence"]);
  for (const [s, extra] of [["skills", {}], ["languages", {}], ["links", { url: "https://www.example.org" }]]) {
    for (const t of ["Z", "A", "M"]) await act(ctx, "save", { s, title_fr: t, ...extra });
    assert.deepEqual(await shownTitles(ctx, s), ["Z", "A", "M"], s);
    const acts = (await panel(ctx, { s })).find((b) => b.type === "table").rowActions.map((a) => a.action);
    assert.ok(acts.includes("up") && acts.includes("down"), `${s} keeps Move up / Move down`);
  }
});

test("Manual mode: the order of 0.2.x (position), Move up / Move down work", async () => {
  const ctx = ctxFor({ settings: { order: "manual" } });
  await fill(ctx);
  assert.deepEqual(await shownTitles(ctx), ["Ancien poste", "Sans dates", "Poste actuel", "Poste récent", "Autre sans dates", "Stage"]);
  const table = (await panel(ctx, { s: "experience" })).find((b) => b.type === "table");
  assert.deepEqual(table.rowActions.map((a) => a.action ?? "edit"), ["edit", "up", "down", "remove"]);
  const r = await act(ctx, "up", { id: exp(ctx).find((x) => x.tr.fr.title === "Stage").id });
  assert.equal(r.redirect, "?s=experience");
  assert.deepEqual((await shownTitles(ctx)).slice(-2), ["Stage", "Autre sans dates"]);
});

test("an unknown value of the setting behaves like the default", async () => {
  const ctx = ctxFor({ settings: { order: "anything" } });
  await fill(ctx);
  assert.equal((await shownTitles(ctx))[0], "Poste actuel");
});

test("public page and PDF text: shown rows in date order (by date) or position order (manual)", async () => {
  const order = async (ctx) => {
    for (const r of ctx.dumpStore().filter((x) => x.collection === "cv_experience")) await act(ctx, "setShown", { id: r.id, enabled: "1" });
    const { blocks } = await def.page(ctx, { segments: [] });
    return [...blocks[0].html.matchAll(/<h3><span[^>]*>([^<]+)<\/span>/g)].map((m) => m[1]);
  };
  const byDate = ctxFor({ locale: "en" });
  await fill(byDate);
  assert.deepEqual(await order(byDate), ["Current job", "Recent job", "Internship", "Old job", "No dates", "Other no dates"]);
  const manual = ctxFor({ locale: "en", settings: { order: "manual" } });
  await fill(manual);
  assert.deepEqual(await order(manual), ["Old job", "No dates", "Current job", "Recent job", "Other no dates", "Internship"]);
});

test("assistant tools: cv_read gives the order shown; cv_row_move is refused by date, works in Manual", async () => {
  const ctx = mcpCtx();
  await fill(ctx);
  const read = await tool(ctx, "cv_read", { section: "experience" });
  assert.deepEqual(read.sections[0].rows.map((r) => [r.position, r.texts.fr.title]).slice(0, 3), [[1, "Poste actuel"], [2, "Poste récent"], [3, "Stage"]]);
  await assert.rejects(tool(ctx, "cv_row_move", { id: exp(ctx)[0].id, direction: "down" }, ALL), /follows the dates/);
  const skill = await tool(ctx, "cv_row_add", { section: "skills", title: "Gardening" }, ALL);
  assert.equal((await tool(ctx, "cv_row_move", { id: skill.id, direction: "up" }, ALL)).moved, 0, "skills can always be moved");
  const manual = mcpCtx({ settings: { order: "manual" } });
  await fill(manual);
  const last = exp(manual).find((r) => r.tr.fr.title === "Stage");
  assert.equal((await tool(manual, "cv_row_move", { id: last.id, direction: "up" }, ALL)).moved, 1);
});
