// Curriculum vitae 0.3.0: the redesigned public page. ONE markup, TWO stylesheets ("Timeline", the default, and "Cards"), a header with computed figures, a period
// written as years and a computed duration, bullets, technology chips, skills by category, an optional career overview bar, and ONE linear print view for both.
import test from "node:test";
import assert from "node:assert/strict";
import { ctxFor, mcpCtx, tool, ALL, rows, act, panel, def, manifest, messages, data, sections, text } from "./helpers/cvKit.mjs";

const NOW = new Date("2026-12-06T00:00:00Z");
const NB = "[\\s\\u00a0]";   // the unit formatter writes a no-break space between a number and its unit
const page = (ctx) => def.page(ctx, { segments: [] });
const html = async (ctx) => (await page(ctx)).blocks[0].html;
const markup = (h) => h.slice(h.indexOf("</style>"));
const sheet = (h) => h.match(/<style>([\s\S]*?)<\/style>/)[1];
const printPart = (h) => { const s = sheet(h); return s.slice(s.indexOf("@media print{\n@page")); };
const flat = (h) => markup(h).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const J = (title, org, from, to, extra = {}) => ({ title, org, place: extra.place ?? "", tech: extra.tech ?? "", text: extra.text ?? "", period: from ? { from, to } : null, url: extra.url ?? "" });
/** An invented résumé: five jobs written out of order, two studies, categorised skills, languages. */
async function fill(ctx, { identity = true, tech = true } = {}) {
  const add = (id, row) => data.addRow(ctx, sections.sectionOf(id), { tr: { fr: { title: row.title, text: row.text ?? "" }, en: { title: `${row.title} (en)`, text: row.text ?? "" } }, org: row.org ?? "", place: row.place ?? "", tech: tech ? row.tech ?? "" : "", period: row.period ?? null, level: row.level ?? "", url: row.url ?? "" });
  await add("experience", J("Développeuse", "Coopérative Fil Rouge", "2014-01-01", "2016-01-31", { place: "Rennes", tech: "PHP, MySQL", text: "Maintenance d'un logiciel de stocks." }));
  await add("experience", J("Ingénieure principale", "Atelier Lumen", "2021-03-01", "", { place: "Lyon", tech: "Java 21, Kubernetes, java 21", text: "Responsable technique.\n- Pilote la migration vers 12 services.\n- Réduit le déploiement de 40 à 12 minutes." }));
  await add("experience", J("Stagiaire", "Bureau Arcade", "2013-04-01", "2013-06-30"));
  await add("experience", J("Développeuse full-stack", "Studio Petit Mouton", "2016-02-01", "2018-08-31", { tech: "TypeScript, React" }));
  await add("experience", J("Développeuse back-end", "Maison Verdier", "2018-09-01", "2021-02-28", { tech: "Kotlin, Kafka" }));
  await add("education", { ...J("Master informatique", "Université de la Loire", "2011-09-01", "2013-06-30", { place: "Angers", text: "Mémoire sur les tests de contrat." }) });
  await add("education", J("Licence informatique", "Université de la Loire", "2008-09-01", "2011-06-30"));
  await add("skills", { title: "Java", text: "Langages", level: "expert" });
  await add("skills", { title: "Kafka", text: "Plateforme" });
  await add("skills", { title: "Écoute" });
  await add("languages", { title: "Français", level: "native" });
  if (identity) await data.saveIdentity(ctx, { ...(await data.loadIdentity(ctx)), name: "Camille Exemple", tr: { fr: { title: "Ingénieure logiciel" } }, summary: { fr: "Treize ans à construire des plateformes de réservation." }, place: "Lyon", printStyle: "site" });
  else await data.saveIdentity(ctx, { ...(await data.loadIdentity(ctx)), printStyle: "site" });
}
const make = async (opts = {}, fillOpts) => { const { locale, settings } = opts; const ctx = ctxFor({ locale, settings }); ctx.now = NOW; await fill(ctx, fillOpts); return ctx; };

// ── The settings ────────────────────────────────────────────────────────────────────

test("settings: Presentation is a segmented choice, Timeline first and by default; career overview and period format are folded; at most 7 simple settings", () => {
  const by = Object.fromEntries(manifest.settings.map((s) => [s.key, s]));
  assert.deepEqual([by.look.type, by.look.display, by.look.default, by.look.optional, by.look.rare], ["select", "segmented", "timeline", true, undefined]);
  assert.deepEqual(by.look.options.map((o) => [o.value, o.label.en, o.label.fr]), [["timeline", "Timeline", "Frise"], ["cards", "Cards", "Cartes"]]);
  assert.deepEqual([by.look.label.en, by.look.label.fr], ["Presentation", "Présentation"]);
  assert.deepEqual([by.overview.type, by.overview.default, by.overview.rare, by.overview.label.en, by.overview.label.fr], ["boolean", false, true, "Career overview", "Repère de carrière"]);
  assert.deepEqual([by.periodFormat.display, by.periodFormat.default, by.periodFormat.rare], ["segmented", "years", true]);
  assert.deepEqual(by.periodFormat.options.map((o) => o.value), ["years", "dates"]);
  assert.ok(manifest.settings.every((s) => s.optional === true), "nothing to set");
  assert.ok(manifest.settings.filter((s) => !s.rare && !s.advanced).length <= 7, "R5");
  const texts = manifest.settings.flatMap((s) => [s.label, s.help, ...(s.options ?? []).map((o) => o.label)].filter(Boolean));
  for (const t of texts) for (const l of ["en", "fr"]) assert.ok(t[l].length <= 60 && !/:\s*$/.test(t[l]) && !/!/.test(t[l]), t[l]);
  assert.equal(manifest.version, "0.5.0");
});

test("settings: no value, an unknown value or a wrong type means Timeline, years and no extra bar", async () => {
  for (const settings of [{}, { look: "grid" }, { look: 3 }, { look: null }]) {
    const out = await html(await make({ settings }));
    assert.match(out, /data-cv-look="timeline"/);
    assert.ok(sheet(out).includes("grid-template-columns:11.5rem"), "the timeline sheet");
    assert.doesNotMatch(markup(out), /cv-strip/);
  }
  const unknownFormat = await html(await make({ settings: { periodFormat: "iso" } }));
  assert.match(unknownFormat, /<span class="d">/, "years and duration");
  assert.match(await html(await make({ settings: { look: "cards" } })), /data-cv-look="cards"/);
});

// ── One markup, two stylesheets ───────────────────────────────────────────────────────

test("one markup, two sheets: the markup is the same except the look attribute; each sheet has its own rules and the print rules are identical", async () => {
  const timeline = await html(await make({ settings: { look: "timeline", overview: true } }));
  const cards = await html(await make({ settings: { look: "cards" } }));
  const norm = (h) => markup(h).replace(/ data-cv-look="[a-z]+"/, "");
  assert.equal(norm(timeline), norm(cards), "same markup (the overview bar is shown in both here)");
  assert.ok(sheet(timeline).includes("grid-template-columns:11.5rem") && !sheet(timeline).includes(".cv-idcard{padding:1.6rem"));
  assert.ok(sheet(cards).includes(".cv-idcard{padding:1.6rem") && !sheet(cards).includes("grid-template-columns:11.5rem"));
  assert.equal(printPart(timeline), printPart(cards), "print and PDF are the same for both");
  const shared = sheet(timeline).split("\n").filter((l) => l && sheet(cards).includes(l)).join("\n").length / sheet(timeline).length;
  assert.ok(shared > 0.6, `the sheets share most of their rules (${Math.round(shared * 100)} %)`);
});

test("print: one linear column, no timeline, no bar, no cards, \"Technologies:\" written before the list, same for both presentations", async () => {
  for (const look of ["timeline", "cards"]) {
    const out = await html(await make({ settings: { look } }));
    const print = printPart(out);
    assert.match(print, /@page\{size:A4;margin:16mm\}/);
    assert.match(print, /\.cv-bar,\.cv-strip,\.cv-axis\{display:none!important\}/, "no button, no bar");
    assert.match(print, /\.cv-job::before,\.cv-job::after\{display:none!important\}/, "no timeline");
    assert.match(print, /\.cv-jobs,\.cv-edu,\.cv-skills\{display:block!important\}/, "no grid");
    assert.match(print, /\.cv-job,\.cv-study,[^{]*\{[^}]*display:block!important[^}]*border:0!important[^}]*background:none!important/, "no cards");
    assert.match(print, /\.cv-main,\.cv-head,\.cv-foot\{display:block!important/);
    assert.match(print, /\.cv-techlabel\{display:inline/, "the label of the technologies is printed");
    assert.match(print, /\.cv-techs li:not\(:last-child\)::after\{content:", "\}/, "technologies are running text with commas");
    assert.match(sheet(out), /\.cv-techlabel\{display:none\}/, "on screen the chips need no label");
  }
});

test("print: the label before the technologies is a real text in the language of the page", async () => {
  const fr = flat(await html(await make({ locale: "fr" })));
  assert.match(fr, /Technologies : Java 21 Kubernetes/);
  const en = flat(await html(await make({ locale: "en" })));
  assert.match(en, /Technologies: Java 21 Kubernetes/);
});

// ── The content ────────────────────────────────────────────────────────────────────────

test("jobs: newest first, ongoing badge in text, years and computed duration, <time datetime>, title > company > period > text", async () => {
  const out = await html(await make());
  const jobs = [...markup(out).matchAll(/<li class="cv-job[^"]*">/g)];
  assert.equal(jobs.length, 5);
  assert.deepEqual([...out.matchAll(/<li class="cv-job[^>]*><div class="cv-main"><div class="cv-head"><h3><span>([^<]+)</g)].map((m) => m[1]), ["Ingénieure principale", "Développeuse back-end", "Développeuse full-stack", "Développeuse", "Stagiaire"]);
  const first = out.slice(out.indexOf('<li class="cv-job now">'), out.indexOf("</li>", out.indexOf('<li class="cv-job now">')));
  assert.match(first, /<span class="cv-now">En cours<\/span>/, "the badge is text");
  assert.match(first, /Depuis <time datetime="2021-03-01" title="mars 2021">2021<\/time>/);
  assert.match(first, new RegExp(`<span class="d">5${NB}ans 9${NB}mois</span>`), "March 2021 to December 2026, computed");
  assert.ok(first.indexOf("<h3>") < first.indexOf('class="cv-meta"') && first.indexOf('class="cv-meta"') < first.indexOf('class="cv-when"') && first.indexOf('class="cv-when"') < first.indexOf('class="cv-text"'), "reading order");
  assert.match(out, new RegExp(`<time datetime="2018-09-01" title="septembre 2018">2018</time> – <time datetime="2021-02-28" title="février 2021">2021</time></span><span class="d">2${NB}ans 6${NB}mois</span>`));
  assert.match(out, new RegExp(`<span class="d">3${NB}mois</span>`), "a three-month internship");
  assert.match(out, new RegExp(`<span class="d">2${NB}ans 1${NB}mois</span>`), "January 2014 to January 2016: the end date counts");
  assert.equal([...out.matchAll(/cv-now">/g)].length, 1, "one ongoing badge");
});

test("English page: duration and units in English", async () => {
  const out = await html(await make({ locale: "en" }));
  assert.match(out, new RegExp(`<span class="d">2${NB}years 6${NB}months</span>`));
  assert.match(out, /Since <time datetime="2021-03-01" title="March 2021">2021/);
  assert.match(out, /<span class="cv-now">Ongoing<\/span>/);
});

test("period format \"Short dates\": the months, no duration", async () => {
  const out = await html(await make({ settings: { periodFormat: "dates" } }));
  assert.match(out, /<time datetime="2018-09-01" title="septembre 2018">sept\.\s2018<\/time> – <time datetime="2021-02-28" title="février 2021">févr\.\s2021<\/time>/);
  assert.doesNotMatch(markup(out), /class="d"/, "the duration belongs to the years format");
  assert.match(out, /cv-now">En cours/, "the badge stays");
});

test("bullets: lines starting with \"- \" are a list, the others stay a paragraph, all escaped", async () => {
  const ctx = await make();
  const out = await html(ctx);
  assert.match(out, /<div class="cv-text"><p>Responsable technique\.<\/p><ul class="cv-bullets"><li>Pilote la migration vers 12 services\.<\/li><li>Réduit le déploiement de 40 à 12 minutes\.<\/li><\/ul><\/div>/);
  const evil = await make({}, { identity: false });
  await act(evil, "save", { s: "experience", title_fr: "<img src=x onerror=alert(1)>", org: "<b>Org</b>", text_fr: "- <script>x</script>", tech: "<i>a</i>, \"b\"" });
  const o = markup(await html(evil));
  assert.doesNotMatch(o, /<img|<script|<b>|<i>/i);
  assert.match(o, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(o, /<li>&lt;i&gt;a&lt;\/i&gt;<\/li><li>&quot;b&quot;<\/li>/);
});

test("technologies: chips in a list with its label, trimmed, without doubles; none written when the job has none", async () => {
  const out = await html(await make());
  assert.match(out, /<div class="cv-foot"><span class="cv-techlabel">Technologies\u00a0: <\/span><ul class="cv-techs" aria-label="Technologies"><li>Java 21<\/li><li>Kubernetes<\/li><\/ul><\/div>/);
  assert.equal([...out.matchAll(/class="cv-techs"/g)].length, 4, "the internship has none: no empty list");
});

test("skills: one block per category, the others under \"Other\" last; without any category, one plain list", async () => {
  const out = await html(await make());
  assert.deepEqual([...out.matchAll(/<h3 class="cv-group-title">([^<]+)</g)].map((m) => m[1]), ["Langages", "Plateforme", "Autres"]);
  assert.match(out, /<ul class="cv-list cv-tags" aria-label="Autres"><li class="cv-tag"><span>Écoute<\/span>/);
  const en = await html(await make({ locale: "en" }));
  assert.match(en, /<h3 class="cv-group-title">Other<\/h3>/);
  const plain = ctxFor(); plain.now = NOW;
  await act(plain, "save", { s: "skills", title_fr: "Écoute" });
  const p = markup(await html(plain));
  assert.doesNotMatch(p, /cv-group|cv-skills/);
  assert.match(p, /<ul class="cv-list cv-tags" aria-label="Compétences">/);
});

test("education: blocks with degree, school and place, years, text kept; no duration", async () => {
  const out = await html(await make());
  assert.match(out, /<li class="cv-study"><h3><span>Master informatique<\/span><\/h3><p class="cv-meta">Université de la Loire · Angers<\/p><p class="cv-when"><span class="y"><time datetime="2011-09-01" title="septembre 2011">2011<\/time> – <time datetime="2013-06-30" title="juin 2013">2013<\/time><\/span><\/p><div class="cv-text"><p>Mémoire sur les tests de contrat\.<\/p><\/div><\/li>/);
  assert.ok(out.indexOf("Master informatique") < out.indexOf("Licence informatique"));
});

test("a résumé with none of the new fields: no chips, one list of skills, no header, no bar; it still renders in both presentations", async () => {
  for (const look of ["timeline", "cards"]) {
    const ctx = ctxFor({ settings: { look } }); ctx.now = NOW;
    await legacyRows(ctx);
    const m = markup(await html(ctx));
    assert.doesNotMatch(m, /cv-techs|cv-foot|cv-idcard|cv-group|cv-skills/);
    assert.match(m, /<h3><span>Développeuse web<\/span><\/h3><p class="cv-meta">Atelier Exemple<\/p>/);
    assert.match(m, /<p class="cv-text"|<div class="cv-text"><p>Création de sites\.<\/p>/);
  }
});
async function legacyRows(ctx) {
  await data.addRow(ctx, sections.sectionOf("experience"), { tr: { fr: { title: "Développeuse web", text: "Création de sites." } }, org: "Atelier Exemple", place: "", period: { from: "2019-03-01", to: "" }, level: "", url: "" });
  await data.addRow(ctx, sections.sectionOf("skills"), { tr: { fr: { title: "Accessibilité", text: "" } }, org: "", place: "", period: null, level: "advanced", url: "" });
}

test("rows are never rewritten by rendering, and a stored row with no new field reads as before", async () => {
  const ctx = ctxFor();
  await ctx.api.store.add("cv_experience", { s: "experience", pos: 1, tr: { fr: { title: "Poste", text: "Texte." } }, org: "Atelier Exemple", period: "2020-01-01/" });
  const before = JSON.stringify(ctx.dumpStore());
  await html(ctx);
  await html(ctx);
  assert.equal(JSON.stringify(ctx.dumpStore()), before);
  assert.equal((await data.loadRows(ctx, sections.sectionOf("experience")))[0].tech, "");
});

// ── The header ─────────────────────────────────────────────────────────────────────────

test("header: summary, then computed figures and the place; the figures are computed from the rows, never typed", async () => {
  const ctx = await make();
  const out = await html(ctx);
  assert.match(out, /<header class="cv-idcard"><h2 class="cv-sr">Résumé<\/h2><p class="cv-summary">Treize ans à construire des plateformes de réservation\.<\/p><ul class="cv-facts"><li class="cv-id-item"><strong>13<\/strong> ans d&#39;expérience<\/li><li class="cv-id-item"><strong>5<\/strong> postes<\/li><li class="cv-id-item">Lyon<\/li><\/ul><\/header>/);
  ctx.now = new Date("2030-04-01T00:00:00Z");
  assert.match(await html(ctx), /<strong>16<\/strong> ans d&#39;expérience/, "computed again from the date, not stored (the gaps between the fixture jobs are not counted)");
  const en = await html(await make({ locale: "en" }));
  assert.match(en, /<strong>13<\/strong> years of experience<\/li><li class="cv-id-item"><strong>5<\/strong> positions/);
});

test("header: one position or no dated position writes no meaningless figure; no identity at all means no header", async () => {
  const one = ctxFor(); one.now = NOW;
  await data.addRow(one, sections.sectionOf("experience"), { tr: { fr: { title: "Poste", text: "" } }, org: "", place: "", period: { from: "2024-01-01", to: "" }, level: "", url: "" });
  await data.saveIdentity(one, { ...(await data.loadIdentity(one)), name: "Camille Exemple", printStyle: "site" });
  const o = markup(await html(one));
  assert.match(o, /<strong>2<\/strong> ans d&#39;expérience/);
  assert.doesNotMatch(o, /postes?<\/li>/);
  const none = ctxFor(); none.now = NOW;
  await legacyRows(none);
  assert.doesNotMatch(markup(await html(none)), /<header/);
  const young = ctxFor(); young.now = NOW;
  await data.addRow(young, sections.sectionOf("experience"), { tr: { fr: { title: "Poste", text: "" } }, org: "", place: "", period: { from: "2026-06-01", to: "" }, level: "", url: "" });
  await data.saveIdentity(young, { ...(await data.loadIdentity(young)), place: "Lyon", printStyle: "site" });
  assert.doesNotMatch(markup(await html(young)), /ans d&#39;expérience|années|years/);
});

// ── The career overview ────────────────────────────────────────────────────────────────

test("career overview: always with Cards, optional with Timeline; decoration only, widths proportional to the durations, no inline style", async () => {
  const cards = await html(await make({ settings: { look: "cards" } }));
  const bar = cards.match(/<div class="cv-strip" aria-hidden="true">(.*?)<\/div><div class="cv-axis" aria-hidden="true"><span>(\d+)<\/span><span>([^<]+)<\/span><\/div>/);
  assert.ok(bar, "the bar and its axis, both aria-hidden");
  assert.equal(bar[1], "<i></i><i></i><i></i><i></i><i class=\"now\"></i>", "five segments, the ongoing one marked, nothing else inside");
  assert.deepEqual([bar[2], bar[3]], ["2013", "Aujourd&#39;hui"]);
  assert.doesNotMatch(markup(cards), /style=/);
  const css = sheet(cards);
  const widths = [...css.matchAll(/\.cv-strip i:nth-child\((\d)\)\{flex:(\d+)\}/g)].map((m) => Number(m[2]));
  assert.deepEqual(widths, [3, 25, 31, 30, 69], "months: internship, 2014-16, 2016-18, 2018-21, 2021-now (chronological)");
  assert.equal(cards.indexOf('class="cv-strip"') > cards.indexOf("<h2 id=\"cv-h-experience\">"), true);
  assert.doesNotMatch(markup(await html(await make({ settings: { look: "timeline" } }))), /cv-strip/);
  const on = await html(await make({ settings: { look: "timeline", overview: true } }));
  assert.match(on, /<div class="cv-strip" aria-hidden="true">/);
  assert.match(await html(await make({ settings: { look: "timeline", overview: "true" } })), /cv-strip/);
  const noDates = ctxFor({ settings: { look: "cards" } }); await legacyRows(noDates);
  assert.doesNotMatch(markup(await html(noDates)), /cv-strip/, "one dated job: nothing to compare");
});

// ── Structure and accessibility ────────────────────────────────────────────────────────

test("structure: h1 from the core, h2 per section, h3 per item, ol for jobs, ul with a label for lists, the timeline carries no text", async () => {
  const out = await html(await make());
  const m = markup(out);
  assert.doesNotMatch(m, /<h1|<title/i);
  assert.match(m, /<ol class="cv-list cv-jobs">/);
  assert.equal([...m.matchAll(/<ul class="cv-(?:list cv-)?(?:tags|techs)"[^>]*>/g)].every((x) => /aria-label="[^"]+"/.test(x[0])), true, "every chip list is named");
  const order = [...m.matchAll(/<h([123])/g)].map((x) => Number(x[1]));
  for (let i = 1; i < order.length; i++) assert.ok(order[i] - order[i - 1] <= 1, "no heading level is skipped");
  assert.doesNotMatch(m, /cv-line|cv-dot/, "the line and the dots are CSS pseudo-elements: no element, nothing to announce");
  assert.match(sheet(out), /\.cv-job::before\{content:""/);
});

test("colours are tokens of the skin: no colour literal outside the print rules", async () => {
  for (const look of ["timeline", "cards"]) {
    const css = sheet(await html(await make({ settings: { look } })));
    const screen = css.slice(0, css.indexOf("@media print"));
    assert.doesNotMatch(screen, /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
    assert.match(screen, /var\(--v-accent\)/);
    assert.match(screen, /var\(--v-line\)/);
  }
});

test("mobile: the timeline and the cards fall back to one column under 40rem", async () => {
  assert.match(sheet(await html(await make())), /@media \(max-width:40rem\)\{[^@]*\.cv-job\{display:block;padding-left:1\.7rem\}/);
  assert.match(sheet(await html(await make({ settings: { look: "cards" } }))), /@media \(max-width:40rem\)\{\n\.cv-jobs\{grid-template-columns:1fr\}/);
});

// ── The technologies field ─────────────────────────────────────────────────────────────

test("tech: a folded field of the job form with an example; saved clean; too long refused under the field", async () => {
  const ctx = ctxFor();
  const form = (await panel(ctx, { s: "experience", new: "1" })).find((b) => b.type === "adminForm" && b.action === "save");
  const f = form.fields.find((x) => x.name === "tech");
  assert.deepEqual([f.folded, f.label, f.example], [true, "Technologies", "Java, Spring Boot"]);
  assert.deepEqual(form.fields.filter((x) => x.kind !== "hidden" && !x.folded).map((x) => x.name), ["title_fr", "org"], "the short path is unchanged");
  assert.equal((await panel(ctx, { s: "education", new: "1" })).find((b) => b.type === "adminForm" && b.action === "save").fields.some((x) => x.name === "tech"), false);
  await act(ctx, "save", { s: "experience", title_fr: "Poste", tech: " Java ,  java, Spring Boot ,, " });
  assert.equal(rows(ctx, "cv_experience")[0].tech, "Java, Spring Boot");
  const bad = await act(ctx, "save", { s: "experience", title_fr: "Poste", tech: "x".repeat(201) });
  assert.match(bad.errors.tech, /200/);
  await act(ctx, "save", { s: "experience", title_fr: "Sans", tech: "" });
  assert.equal("tech" in rows(ctx, "cv_experience").find((r) => r.tr.fr.title === "Sans"), false, "an empty field writes nothing");
});

test("tech: the assistant writes it with the editor rules, reads it back, never with contact details; the backup keeps it", async () => {
  const ctx = mcpCtx();
  const { id } = await tool(ctx, "cv_row_add", { section: "experience", title: "Poste", tech: "Java, Kafka" }, ALL);
  assert.equal(rows(ctx, "cv_experience")[0].tech, "Java, Kafka");
  const read = await tool(ctx, "cv_read", { section: "experience" });
  assert.equal(read.sections[0].rows[0].tech, "Java, Kafka");
  assert.ok(read.sections[0].fields.includes("tech"));
  await assert.rejects(tool(ctx, "cv_row_update", { id, tech: "Java, camille@example.test" }, ALL), /e-mail/);
  await assert.rejects(tool(ctx, "cv_row_add", { section: "education", title: "Licence", tech: "Java" }, ALL), /no field "tech"/);
  const csv = (await def.backup.readable(ctx)).find((f) => f.path === "experience.csv").content;
  assert.match(csv, /technologies/);
  assert.match(csv, /Java, Kafka/);
  const schema = manifest.mcp.find((t) => t.name === "cv_row_add").input.properties.tech;
  assert.equal(schema.maxLength, 200);
});

test("text tools: durations and parts of a period are exact", () => {
  const p = text.parsePeriod("2018-09-01/2021-02-28");
  assert.equal(text.monthsOf(p), 30);
  assert.equal(text.monthsOf(text.parsePeriod("2020-01-15/2020-01-20")), 1, "at least one month");
  assert.equal(text.monthsOf(text.parsePeriod("2021-03-01/"), NOW), 69);
  assert.equal(text.monthsOf(text.parsePeriod("2020-01-31/2020-02-29")), 1);
  assert.deepEqual(text.periodParts(p, "fr", "years"), { from: "2018", to: "2021", same: false });
  assert.deepEqual(text.periodParts(text.parsePeriod("2013-04-01/2013-06-30"), "fr", "years"), { from: "2013", to: "2013", same: true });
  assert.equal(text.periodParts(text.parsePeriod("2013-04-01/2013-06-30"), "fr", "dates").same, false);
  assert.deepEqual(text.techList("A, a, B,, C"), ["A", "B", "C"]);
  assert.equal(text.techList(Array.from({ length: 30 }, (_, i) => `t${i}`).join(",")).length, 15);
});

test("texts: the new keys exist in French and English with the same variables, short and without colon in labels", () => {
  const keys = ["fieldTech", "exampleTech", "ongoing", "techLabel", "catOther", "axisToday", "factYearsOne", "factYears", "factPositionsOne", "factPositions"];
  for (const k of keys) {
    assert.ok(messages("fr")[k] && messages("en")[k], k);
    for (const l of ["fr", "en"]) assert.ok(messages(l)[k].length <= 60 && !/!/.test(messages(l)[k]), `${l} ${k}`);
  }
  for (const k of ["fieldTech", "ongoing", "techLabel", "catOther"]) for (const l of ["fr", "en"]) assert.ok(!/:/.test(messages(l)[k]), `${l} ${k}`);
  assert.deepEqual(Object.keys(messages("fr")).sort(), Object.keys(messages("en")).sort());
});

test("figures and axis stop at the last end date when no job is ongoing, and go to today only when one is", async () => {
  const mk = async (periods, now) => {
    const ctx = ctxFor({ settings: { look: "cards" } }); ctx.now = new Date(now);
    for (const [from, to] of periods) await data.addRow(ctx, sections.sectionOf("experience"), { tr: { fr: { title: "Poste", text: "" } }, org: "", place: "", period: { from, to }, level: "", url: "" });
    await data.saveIdentity(ctx, { ...(await data.loadIdentity(ctx)), place: "Lyon", printStyle: "site" });
    return markup(await html(ctx));
  };
  const closed = [["2010-01-01", "2012-06-30"], ["2013-01-01", "2014-12-31"]];
  const a = await mk(closed, "2026-12-06T00:00:00Z");
  assert.match(a, /<strong>4<\/strong> ans d&#39;expérience/, "2.5 + 2 years of periods, the gap of 2012-07 to 2012-12 is not counted, and nothing runs to today");
  assert.match(a, /<span>2010<\/span><span>2014<\/span>/, "the axis ends at the year of the last end");
  assert.doesNotMatch(a, /Aujourd/);
  assert.equal(a.match(/<strong>(\d+)<\/strong> ans/)[1], (await mk(closed, "2031-01-01T00:00:00Z")).match(/<strong>(\d+)<\/strong> ans/)[1], "the figure does not grow with the date");
  const b = await mk([...closed, ["2020-01-01", ""]], "2026-12-06T00:00:00Z");
  assert.match(b, /<strong>11<\/strong> ans d&#39;expérience/, "2.5 + 2 + 6.9 years, the ongoing one runs to today");
  assert.match(b, /<span>2010<\/span><span>Aujourd&#39;hui<\/span>/);
});

test("T-066: the page has no width cap of its own on screen (same width as the header of the page), the reading measures stay in characters", async () => {
  for (const look of ["timeline", "cards"]) {
    const ctx = ctxFor({ settings: { look } });
    await act(ctx, "seedExample");
    const css = sheet(await html(ctx));
    assert.match(css, /\.cv\{max-width:none;/, look + ": no rem cap on the whole page");
    assert.doesNotMatch(css, /\.cv\{max-width:56rem/);
    assert.match(css, /\.cv-summary\{max-width:60ch/);
    assert.match(css, /\.cv-text\{max-width:64ch/);
    assert.match(css, /\.cv-bullets\{max-width:64ch/);
    assert.match(css, /\.cv-text,\.cv-bullets,\.cv-summary\{max-width:none\}/, look + ": print keeps the full width of the page");
  }
});
