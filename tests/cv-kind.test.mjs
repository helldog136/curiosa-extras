// Curriculum vitae 0.4.0: the kind of a job ("Professional" by default, "During studies", "Volunteer or community"). Only professional jobs count in the figures of the header;
// a pill (text) marks the others; a row without `kind` is professional, so nothing changes for stored data.
import test from "node:test";
import assert from "node:assert/strict";
import { ctxFor, mcpCtx, tool, ALL, rows, act, panel, def, manifest, messages, data, sections, text } from "./helpers/cvKit.mjs";

const view = await import("../modules/cv/view.mjs");
const NOW = new Date("2026-12-06T00:00:00Z");
const EXP = sections.sectionOf("experience");
const html = async (ctx) => (await def.page(ctx, { segments: [] })).blocks[0].html;
const markup = (h) => h.slice(h.indexOf("</style>"));
const sheet = (h) => h.match(/<style>([\s\S]*?)<\/style>/)[1];
const header = (h) => (markup(h).match(/<ul class="cv-facts">[\s\S]*?<\/ul>/) ?? [""])[0];
const facts = (h) => header(h).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

/** A résumé of invented jobs: [title, from, to, kind]. Nothing else is set; the identity has a place only so that a header exists. */
async function make(jobs, { locale, settings } = {}) {
  const ctx = ctxFor({ locale, settings }); ctx.now = NOW;
  for (const [title, from, to, kind = ""] of jobs) await data.addRow(ctx, EXP, { tr: { fr: { title, text: "" }, en: { title, text: "" } }, org: "", place: "", tech: "", kind, period: from ? { from, to: to ?? "" } : null, level: "", url: "" });
  await data.saveIdentity(ctx, { ...(await data.loadIdentity(ctx)), place: "Lyon", printStyle: "site" });
  return ctx;
}

// ── The field ───────────────────────────────────────────────────────────────────────────

test("form: one folded select 'Type de poste', Professional first and selected by default, label of 60 characters at most; no such field on the other lists", async () => {
  const ctx = ctxFor();
  const form = (await panel(ctx, { s: "experience", new: "1" })).find((b) => b.type === "adminForm" && b.action === "save");
  const field = form.fields.find((f) => f.name === "kind");
  assert.deepEqual([field.kind, field.folded, field.value, field.label], ["select", true, "professional", "Type de poste"]);
  assert.deepEqual(field.options.map((o) => [o.value, o.label]), [["professional", "Professionnel"], ["study", "Pendant les études"], ["volunteer", "Associatif ou bénévole"]]);
  const visible = form.fields.filter((f) => f.kind !== "hidden" && !f.folded);
  assert.ok(visible.length <= 2 && !visible.some((f) => f.name === "kind"), "short path unchanged (R2)");
  const en = (await panel(ctxFor({ locale: "en" }), { s: "experience", new: "1" })).find((b) => b.action === "save").fields.find((f) => f.name === "kind");
  assert.deepEqual([en.label, ...en.options.map((o) => o.label)], ["Type of job", "Professional", "During studies", "Volunteer or community"]);
  for (const id of ["education", "skills", "languages", "links"]) assert.ok(!(await panel(ctx, { s: id, new: "1" })).find((b) => b.action === "save").fields.some((f) => f.name === "kind"), id);
});

test("save: Professional writes nothing (the stored row is the one of 0.3.0); a kind is stored; an unknown value is an error under the field; editing keeps the kind", async () => {
  const ctx = ctxFor();
  assert.ok((await act(ctx, "save", { s: "experience", title_fr: "A", kind: "professional" })).ok);
  assert.ok((await act(ctx, "save", { s: "experience", title_fr: "B" })).ok);
  assert.ok((await act(ctx, "save", { s: "experience", title_fr: "C", kind: "study" })).ok);
  assert.ok((await act(ctx, "save", { s: "experience", title_fr: "D", kind: "volunteer" })).ok);
  const stored = Object.fromEntries(rows(ctx, "cv_experience").map((r) => [r.tr.fr.title, r]));
  assert.ok(!("kind" in stored.A) && !("kind" in stored.B), "no key for Professional");
  assert.deepEqual([stored.C.kind, stored.D.kind], ["study", "volunteer"]);
  const bad = await act(ctx, "save", { s: "experience", title_fr: "E", kind: "retired" });
  assert.match(bad.errors.kind, /Choisissez un type/);
  assert.equal(rows(ctx, "cv_experience").length, 4, "nothing written on error");
  assert.ok((await act(ctx, "save", { s: "experience", id: stored.C.id, title_fr: "C2", kind: "study" })).ok);
  assert.equal(rows(ctx, "cv_experience").find((r) => r.id === stored.C.id).kind, "study");
  assert.ok((await act(ctx, "save", { s: "experience", id: stored.C.id, title_fr: "C2", kind: "professional" })).ok);
  assert.ok(!("kind" in rows(ctx, "cv_experience").find((r) => r.id === stored.C.id)), "back to Professional: the key goes");
  // The edit form shows the stored kind.
  const edit = (await panel(ctx, { s: "experience", edit: stored.D.id })).find((b) => b.action === "save").fields.find((f) => f.name === "kind");
  assert.equal(edit.value, "volunteer");
});

test("stored data is never rewritten: rows with no kind, with a damaged kind or on another list read as before; shown/move keep the kind", async () => {
  const ctx = ctxFor();
  const a = await ctx.api.store.add("cv_experience", { s: "experience", pos: 1, tr: { fr: { title: "Ancien", text: "" } } });
  await ctx.api.store.add("cv_experience", { s: "experience", pos: 2, tr: { fr: { title: "Abîmé", text: "" } }, kind: { x: 1 } });
  const e = await ctx.api.store.add("cv_experience", { s: "experience", pos: 3, tr: { fr: { title: "Études", text: "" } }, kind: "study" });
  const before = JSON.stringify(rows(ctx, "cv_experience"));
  const loaded = await data.loadRows(ctx, EXP);
  assert.deepEqual(loaded.map((r) => r.kind), ["", "", "study"]);
  assert.equal(JSON.stringify(rows(ctx, "cv_experience")), before, "reading writes nothing");
  await act(ctx, "setShown", { id: e, enabled: "0" });
  await act(ctx, "setShown", { id: e, enabled: "1" });
  assert.equal(rows(ctx, "cv_experience").find((r) => r.id === e).kind, "study");
  assert.ok(!("kind" in rows(ctx, "cv_experience").find((r) => r.id === a)));
  assert.equal(data.shape(sections.sectionOf("education"), { id: "x", createdAt: 0, data: { kind: "study", tr: {} } }).kind, "", "only the jobs have a kind");
  assert.equal(text.kindOf("study") + text.kindOf("volunteer") + text.kindOf("professional") + text.kindOf(undefined) + text.kindOf("x"), "studyvolunteer");
});

// ── The figures ─────────────────────────────────────────────────────────────────────────

test("header: only professional jobs count in the years and the positions; 'professional' is written only when a job is not professional", async () => {
  const jobs = [["Développeuse", "2018-01-01", "", ""], ["Ingénieure", "2014-01-01", "2017-12-31", ""], ["Tutorat", "2011-01-01", "2012-12-31", "study"], ["Animatrice", "2013-07-01", "2013-08-31", "volunteer"]];
  const mixed = facts(await html(await make(jobs)));
  assert.match(mixed, /\|12\| ans d&#39;expérience professionnelle\|/, "2014 to today, the study job of 2011 does not count");
  assert.match(mixed, /\|2\| postes professionnels\|/);
  const allPro = facts(await html(await make(jobs.map(([t, f, to]) => [t, f, to, ""]))));
  assert.match(allPro, /\|15\| ans d&#39;expérience\|/);
  assert.doesNotMatch(allPro, /professionnelle/, "the word appears only when a job is not professional");
  assert.match(allPro, /\|4\| postes\|/);
  const en = facts(await html(await make(jobs, { locale: "en" })));
  assert.match(en, /\|12\| years of professional experience\|2\| professional positions\|/);
});

test("header: a missing kind is professional: nothing changes for a résumé stored before 0.4.0", async () => {
  const ctx = ctxFor(); ctx.now = NOW;
  for (const [t, f, to] of [["A", "2010-01-01", "2012-06-30"], ["B", "2013-01-01", "2014-12-31"]]) await ctx.api.store.add("cv_experience", { s: "experience", pos: 1, tr: { fr: { title: t, text: "" } }, period: `${f}/${to}` });
  await data.saveIdentity(ctx, { ...(await data.loadIdentity(ctx)), place: "Lyon", printStyle: "site" });
  const out = await html(ctx);
  assert.match(facts(out), /\|4\| ans d&#39;expérience\|2\| postes\|/, "2.5 + 2 years: the gap of 2012-07 to 2012-12 does not count (0.3.0 said 5)");
  assert.doesNotMatch(markup(out), /cv-kind|professionnelle/);
});

test("header: overlapping periods are counted once (a span, never a sum)", async () => {
  const out = facts(await html(await make([["A", "2015-01-01", "2020-12-31", ""], ["B", "2017-01-01", "2019-12-31", ""], ["C", "2016-01-01", "2022-12-31", ""]])));
  assert.match(out, /\|8\| ans d&#39;expérience\|3\| postes\|/, "2015 to 2022 = 8 years, not 6 + 3 + 7");
});

test("header: gaps do not count; a non-professional job between two professional ones is a gap; an ongoing professional job runs to today", async () => {
  // The case of the review: 3 years, 5 years of studies, then 8 years 11 months ongoing = 11 years 11 months, not 16.
  const jobs = [["A", "2010-01-01", "2012-12-31", ""], ["Études", "2013-01-01", "2017-12-31", "study"], ["B", "2018-01-01", "", ""]];
  assert.match(facts(await html(await make(jobs))), /\|11\| ans d&#39;expérience professionnelle\|2\| postes professionnels\|/);
  assert.match(facts(await html(await make(jobs, { locale: "en" }))), /\|11\| years of professional experience\|2\| professional positions\|/);
  // With no type chosen the study job is a professional one and the period is continuous: 16 years, as before.
  assert.match(facts(await html(await make(jobs.map(([t, f, to]) => [t, f, to, ""])))), /\|16\| ans d&#39;expérience\|3\| postes\|/);
  // An unemployment gap between two professional jobs does not count either.
  assert.match(facts(await html(await make([["A", "2010-01-01", "2011-12-31", ""], ["B", "2016-01-01", "2017-12-31", ""]]))), /\|4\| ans d&#39;expérience\|2\| postes\|/);
  // Touching periods (the day after) are one period; the figure does not lose a month at the join.
  assert.match(facts(await html(await make([["A", "2010-01-01", "2012-06-30", ""], ["B", "2012-07-01", "2014-12-31", ""]]))), /\|5\| ans d&#39;expérience\|/);
  // The union itself.
  assert.equal(view.unionMonths([{ from: "2020-01-01", to: "2020-12-31" }, { from: "2020-06-01", to: "2021-05-31" }, { from: "2023-01-01", to: "2023-06-30" }], NOW), 17 + 6);   // 2020-01 to 2021-05, then 2023-01 to 2023-06
  assert.equal(view.unionMonths([{ from: "2026-01-01", to: "" }], NOW), 11);
  assert.equal(view.unionMonths([], NOW), 0);
});

test("header: an overlapping non-professional job neither extends nor adds to the figure; one counted job writes no number of positions", async () => {
  const out = facts(await html(await make([["Poste", "2019-01-01", "2021-12-31", ""], ["Tutorat", "2010-01-01", "2020-06-30", "study"], ["Camp", "2018-01-01", "", "volunteer"]])));
  assert.match(out, /\|3\| ans d&#39;expérience professionnelle\|/, "2019 to 2021 only: the study job of 2010 and the ongoing volunteer one are out");
  assert.doesNotMatch(out, /postes?\|/);
});

test("header: no professional row at all writes no years and no positions, even with an ongoing non-professional job", async () => {
  for (const jobs of [[["Tutorat", "2012-01-01", "2014-12-31", "study"], ["Camp", "2016-01-01", "2018-12-31", "volunteer"]], [["Camp", "2010-01-01", "", "volunteer"]], [["Camp", "2010-01-01", "", "volunteer"], ["Assistant", "2012-01-01", "", "study"]]]) {
    const out = await html(await make(jobs));
    assert.doesNotMatch(facts(out), /ans d|postes?|\d/, JSON.stringify(jobs));
    assert.match(facts(out), /Lyon/, "the header itself stays");
    assert.match(markup(out), /cv-kind/, "the rows are still on the page");
  }
});

test("header: an ongoing counted job runs to today; an ongoing non-professional one does not push the end of the counted ones", async () => {
  const closed = [["A", "2010-01-01", "2014-12-31", ""], ["B", "2012-01-01", "", "volunteer"]];
  assert.match(facts(await html(await make(closed))), /\|5\| ans d&#39;expérience professionnelle\|/, "2010 to the end of 2014 (one counted job), not to today");
  const ongoing = [...closed, ["C", "2020-01-01", "", ""]];
  assert.match(facts(await html(await make(ongoing))), /\|11\| ans d&#39;expérience professionnelle\|2\| postes professionnels\|/, "5 years + 2020 to today (6y11m); the gap 2015-2019 is out");
  assert.doesNotMatch(markup(await html(await make(closed, { settings: { overview: true } }))), /Aujourd/, "the career bar ends at the last counted end");
});

test("header: counted rows without dates count as positions but add no years; a résumé of undated professional rows has no years", async () => {
  const out = facts(await html(await make([["A", "", "", ""], ["B", "", "", ""], ["C", "2015-01-01", "2016-12-31", "study"]])));
  assert.match(out, /\|2\| postes professionnels\|/);
  assert.doesNotMatch(out, /ans d/);
  const one = facts(await html(await make([["A", "2020-01-01", "2023-12-31", ""], ["B", "", "", ""], ["C", "", "", "study"]])));
  assert.match(one, /\|4\| ans d&#39;expérience professionnelle\|2\| postes professionnels\|/);
});

test("header: singular forms are exact in both languages", async () => {
  const jobs = [["A", "2025-11-01", "2026-12-05", ""], ["T", "2020-01-01", "2021-01-01", "study"]];
  assert.match(facts(await html(await make(jobs))), /\|1\| an d&#39;expérience professionnelle\|/);
  assert.match(facts(await html(await make(jobs, { locale: "en" }))), /\|1\| year of professional experience\|/);
});

// ── The pill and the print ──────────────────────────────────────────────────────────────

test("pill: written in text on non-professional jobs only, in both looks; nothing on Professional rows; the page and the print say it", async () => {
  const jobs = [["Poste pro", "2018-01-01", "", ""], ["Stage", "2013-04-01", "2013-06-30", "study"], ["Camp d'été", "2012-07-01", "2012-08-31", "volunteer"]];
  for (const look of ["timeline", "cards"]) {
    const out = await html(await make(jobs, { settings: { look } }));
    const m = markup(out);
    assert.equal((m.match(/class="cv-kind"/g) ?? []).length, 2, look);
    assert.match(m, /<p class="cv-meta"><span class="cv-kind"><span class="cv-kp">\(<\/span>Pendant les études<span class="cv-kp">\)<\/span><\/span><\/p>/);
    assert.match(m, /Associatif ou bénévole/);
    const pro = m.slice(m.indexOf("Poste pro"), m.indexOf("Stage"));
    assert.doesNotMatch(pro, /cv-kind|Professionnel/, "nothing on a Professional row (R14)");
    const css = sheet(out);
    assert.match(css, /\.cv-kp\{display:none\}/, "the parentheses are for print only");
    assert.match(css.slice(css.indexOf("@media print")), /\.cv-kp\{display:inline\}/);
    assert.match(css.slice(css.indexOf("@media print")), /\.cv-kind\{display:inline!important;[^}]*border:0!important/, "plain text in print");
  }
  assert.match(markup(await html(await make(jobs, { locale: "en" }))), /During studies[\s\S]*Volunteer or community/);
});

test("pill: sits after the company and place on the same line; it is escaped text of the catalogue, never typed text", async () => {
  const ctx = ctxFor(); ctx.now = NOW;
  await data.addRow(ctx, EXP, { tr: { fr: { title: "Stage", text: "" } }, org: "Atelier <b>Lumen</b>", place: "Lyon", tech: "", kind: "study", period: { from: "2013-04-01", to: "2013-06-30" }, level: "", url: "" });
  const m = markup(await html(ctx));
  assert.match(m, /<p class="cv-meta">Atelier &lt;b&gt;Lumen&lt;\/b&gt; · Lyon <span class="cv-kind">/);
  assert.equal(data.shape(EXP, { id: "x", createdAt: 0, data: { kind: "<script>", tr: {} } }).kind, "");
});

test("print text reads the kind in words: '(Pendant les études)' after the company", async () => {
  const ctx = await make([["Stage", "2013-04-01", "2013-06-30", "study"]]);
  const flat = markup(await html(ctx)).replace(/<[^>]+>/g, "");
  assert.match(flat, /\(Pendant les études\)/);
});

test("career overview bar: only the counted jobs, so it agrees with the figures (README says so)", async () => {
  const out = markup(await html(await make([["A", "2010-01-01", "2012-12-31", ""], ["B", "2014-01-01", "2016-12-31", ""], ["Tutorat", "2005-01-01", "2006-12-31", "study"]], { settings: { overview: true } })));
  assert.equal((out.match(/<i[ >]/g) ?? []).length, 2);
  assert.match(out, /<span>2010<\/span><span>2016<\/span>/);
  const one = markup(await html(await make([["A", "2010-01-01", "2012-12-31", ""], ["Tutorat", "2005-01-01", "2006-12-31", "study"]], { settings: { overview: true } })));
  assert.doesNotMatch(one, /cv-strip/, "fewer than two counted jobs: no bar");
});

test("sort and display are unchanged by the kind: same order, same period lines", async () => {
  const jobs = [["A", "2010-01-01", "2012-12-31", "study"], ["B", "2014-01-01", "2016-12-31", ""], ["C", "2018-01-01", "", "volunteer"]];
  const withKind = markup(await html(await make(jobs))).replace(/<span class="cv-kind">[\s\S]*?<\/span><\/span><\/p>/g, "</p>").replace(/<p class="cv-meta"><\/p>/g, "");
  const without = markup(await html(await make(jobs.map(([a, b, c]) => [a, b, c, ""]))));
  const order = (h) => [...h.matchAll(/<h3><span>(.)<\/span>/g)].map((m) => m[1]).join("");
  assert.equal(order(withKind), "CBA");
  assert.equal(order(without), "CBA");
});

// ── The assistant tools and the export ──────────────────────────────────────────────────

test("assistant: cv_row_add and cv_row_update accept the kind; cv_read returns it; an unknown value is refused with the list; other lists refuse the field", async () => {
  const ctx = mcpCtx();
  const added = await tool(ctx, "cv_row_add", { section: "experience", title: "Tutorat", kind: "study", period: "2012-09-01/2013-06-30" }, ALL);
  const plain = await tool(ctx, "cv_row_add", { section: "experience", title: "Poste", period: "2014-01-01/" }, ALL);
  let read = (await tool(ctx, "cv_read", { section: "experience" })).sections[0];
  assert.ok(read.fields.includes("kind"));
  assert.deepEqual(Object.fromEntries(read.rows.map((r) => [r.texts.fr.title, r.kind])), { Tutorat: "study", Poste: "professional" });
  assert.ok(!("kind" in rows(ctx, "cv_experience").find((r) => r.id === plain.id)), "default stored as nothing");
  await tool(ctx, "cv_row_update", { id: plain.id, kind: "volunteer" }, ALL);
  await tool(ctx, "cv_row_update", { id: added.id, title: "Tutorat de maths" }, ALL);
  read = (await tool(ctx, "cv_read", { section: "experience" })).sections[0];
  assert.deepEqual(Object.fromEntries(read.rows.map((r) => [r.texts.fr.title, r.kind])), { "Tutorat de maths": "study", Poste: "volunteer" }, "a change of another field keeps the kind");
  await tool(ctx, "cv_row_update", { id: plain.id, kind: "professional" }, ALL);
  assert.ok(!("kind" in rows(ctx, "cv_experience").find((r) => r.id === plain.id)));
  assert.equal(rows(ctx, "cv_experience").find((r) => r.id === plain.id).shown, false, "an added row is hidden, and stays so");
  // The schema (enforced by the core before the tool) and the tool itself (defence in depth).
  await assert.rejects(tool(ctx, "cv_row_add", { section: "experience", title: "X", kind: "retired" }, ALL), /bad kind/);
  await assert.rejects(def.mcp.cv_row_add(ctx, { section: "experience", title: "X", kind: "retired" }), /Unknown kind "retired"\. Kinds: professional, study, volunteer/);
  await assert.rejects(def.mcp.cv_row_update(ctx, { id: added.id, kind: "retired" }), /Unknown kind/);
  await assert.rejects(tool(ctx, "cv_row_add", { section: "education", title: "X", kind: "study" }, ALL), /no field "kind"/);
  const edu = (await tool(ctx, "cv_read", { section: "education" })).sections[0];
  assert.ok(!edu.fields.includes("kind"));
  const decl = (name) => manifest.mcp.find((t) => t.name === name).input.properties.kind;
  for (const n of ["cv_row_add", "cv_row_update"]) assert.deepEqual(decl(n).enum, ["professional", "study", "volunteer"]);
});

test("export: experience.csv gets the 'kind' column LAST, only for experience; other lists are as before", async () => {
  const ctx = await make([["Poste", "2018-01-01", "", ""], ["Stage", "2013-04-01", "2013-06-30", "study"]]);
  const files = await def.backup.readable(ctx);
  const lines = files.find((f) => f.path === "experience.csv").content.replace(/^﻿/, "").split("\r\n");
  const head = lines[0].split(",");
  assert.deepEqual(head.slice(-2), ["technologies", "kind"]);
  assert.deepEqual(lines.slice(1, 3).map((l) => l.split(",").at(-1)).sort(), ["professional", "study"]);
  for (const id of ["education", "skills", "languages", "links"]) assert.ok(!files.find((f) => f.path === `${id}.csv`).content.includes("kind"), id);
});

// ── The words ───────────────────────────────────────────────────────────────────────────

test("texts: FR and EN keys of the kind are in exact parity, short, without colon, without exclamation", () => {
  const en = messages("en"), fr = messages("fr");
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  for (const k of ["fieldKind", "kind.professional", "kind.study", "kind.volunteer", "errKind", "factProYearsOne", "factProYears", "factProPositionsOne", "factProPositions"]) {
    for (const m of [en, fr]) assert.ok(m[k] && m[k].length <= 60 && !/:\s*$/.test(m[k]) && !/!/.test(m[k]), k);
  }
  assert.deepEqual([fr["kind.study"], fr["kind.volunteer"], en["kind.study"], en["kind.volunteer"]], ["Pendant les études", "Associatif ou bénévole", "During studies", "Volunteer or community"]);
  assert.equal(manifest.version, "0.4.0");
});

test("assistant: changing only the kind keeps a published row published; any change of text, dates, level or address hides it again (approval safeguard kept)", async () => {
  const ctx = mcpCtx();
  const { id } = await tool(ctx, "cv_row_add", { section: "experience", title: "Stage", org: "Atelier Lumen", period: "2013-04-01/2013-06-30" }, ALL);
  assert.equal(rows(ctx, "cv_experience")[0].shown, false, "cv_row_add: hidden");
  const show = async () => { await act(ctx, "setShown", { id, enabled: "1" }); assert.ok(!("shown" in rows(ctx, "cv_experience")[0])); };
  await show();
  const r = await tool(ctx, "cv_row_update", { id, kind: "study" }, ALL);
  assert.equal(r.shown, true);
  assert.match(r.note, /SHOWN.*change immediately.*Tell the person/, "the assistant must warn the person: the public figures change at once");
  assert.match(manifest.mcp.find((t) => t.name === "cv_row_update").description, /change immediately: tell the person/);
  assert.match(manifest.i18n.fr["mcp.cv_row_update"], /changent aussitôt : prévenez la personne/);
  assert.ok(!("shown" in rows(ctx, "cv_experience")[0]), "still shown");
  assert.equal(rows(ctx, "cv_experience")[0].kind, "study");
  assert.match(manifest.mcp.find((t) => t.name === "cv_row_update").description, /only the kind changes/);
  assert.match(manifest.i18n.fr["mcp.cv_row_update"], /seul le type change/);
  // The same value again, or the title given with its current value: no text changed, nothing hidden.
  await tool(ctx, "cv_row_update", { id, kind: "study", title: "Stage" }, ALL);
  assert.ok(!("shown" in rows(ctx, "cv_experience")[0]));
  // Any text-like field hides the row again.
  for (const args of [{ title: "Stage d'été" }, { text: "- Un point" }, { org: "Autre atelier" }, { place: "Lyon" }, { tech: "Java" }, { period: "2013-04-01/2013-07-31" }, { url: "https://www.example.org" }, { locale: "en", title: "Internship" }]) {
    await show();
    const out = await tool(ctx, "cv_row_update", { id, ...args }, ALL);
    assert.equal(out.shown, false, JSON.stringify(args));
    assert.equal(rows(ctx, "cv_experience")[0].shown, false, JSON.stringify(args));
  }
  // Kind together with a text change: text rule wins. A hidden row stays hidden when only the kind changes.
  await show();
  await tool(ctx, "cv_row_update", { id, kind: "volunteer", title: "Bénévolat" }, ALL);
  assert.equal(rows(ctx, "cv_experience")[0].shown, false);
  await tool(ctx, "cv_row_update", { id, kind: "professional" }, ALL);
  assert.equal(rows(ctx, "cv_experience")[0].shown, false, "hidden stays hidden");
});
