// Curriculum vitae (0.1.0) : les cinq listes et leur éditeur : ajouter en deux champs, modifier, ordre sans glisser-déposer, supprimer, l'exemple, les langues, la sauvegarde lisible.
import test from "node:test";
import assert from "node:assert/strict";
import { def, ctxFor, rows, act, panel, manifest, messages, text, sections, example } from "./helpers/cvKit.mjs";

const exp = (ctx) => rows(ctx, "cv_experience");
const tables = (blocks) => blocks.filter((b) => b.type === "table");

test("manifeste : un seul CV par instance, aucun réglage obligatoire, FR et EN à parité exacte", () => {
  assert.equal(manifest.instances, "single");
  assert.ok((manifest.settings ?? []).every((s) => s.optional === true), "rien d'obligatoire à régler (R8)");
  assert.ok((manifest.settings ?? []).length <= 7, "R5");
  const fr = Object.keys(messages("fr")).sort(), en = Object.keys(messages("en")).sort();
  assert.deepEqual(fr, en);
  for (const k of fr) assert.deepEqual([...messages("fr")[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), [...messages("en")[k].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), `variables de ${k}`);
});

test("ajouter un poste : deux champs visibles (poste, entreprise), le reste replié", async () => {
  const ctx = ctxFor();
  const form = (await panel(ctx, { s: "experience", new: "1" })).find((b) => b.type === "adminForm" && b.action === "save");
  assert.equal(form.presentation, "dialog");
  const visible = form.fields.filter((f) => f.kind !== "hidden" && !f.folded).map((f) => f.name);
  assert.deepEqual(visible, ["title_fr", "org"], "tâche principale : 2 champs visibles");
  const folded = form.fields.filter((f) => f.folded).map((f) => f.name);
  for (const n of ["title_en", "period", "place", "text_fr", "text_en", "url"]) assert.ok(folded.includes(n), `${n} est sous « Plus d'options »`);
  assert.equal(form.fields.find((f) => f.name === "period").openEnded, true, "début seul = en cours");
  assert.equal(form.submitLabel, "Enregistrer le poste");
  const add = (await panel(ctx, { s: "experience" })).find((b) => b.type === "links" && b.items[0].presentation === "dialog");
  assert.equal(add.items[0].label, "Ajouter un poste");
});

test("poste : écrit en deux champs, puis complété ; la période ouverte est « en cours »", async () => {
  const ctx = ctxFor();
  let r = await act(ctx, "save", { s: "experience", title_fr: "Responsable de projet", org: "Atelier Exemple" });
  assert.equal(r.ok, "Ajouté.");
  assert.equal(r.redirect, "?s=experience");
  let [row] = exp(ctx);
  assert.deepEqual(row.tr, { fr: { title: "Responsable de projet", text: "" } });
  assert.equal(row.org, "Atelier Exemple");
  assert.equal(row.pos, 1);
  r = await act(ctx, "save", { s: "experience", id: row.id, title_fr: "Responsable de projet", title_en: "Project lead", org: "Atelier Exemple", period: "2019-03-01/", place: "Bruxelles", text_en: "Leads <b>projects</b>." });
  assert.equal(r.ok, "Enregistré.");
  [row] = exp(ctx);
  assert.equal(row.period, "2019-03-01/");
  assert.equal(row.tr.en.title, "Project lead");
  assert.equal(exp(ctx).length, 1, "modifier ne crée pas une deuxième ligne");
  const table = tables(await panel(ctx, { s: "experience" }))[0];
  assert.deepEqual(table.truncate, [0, 1], "long text is cut in the title and the company (column numbers, as the core expects)");
  assert.equal(table.searchable, true);
  assert.match(table.rows[0][2], /^Depuis mars 2019$/, "emploi en cours, mois et année, jamais le jour");
});

test("poste : erreurs sous le bon champ, avec ce qu'il faut faire ; rien n'est enregistré par erreur", async () => {
  const ctx = ctxFor();
  let r = await act(ctx, "save", { s: "experience", title_fr: "  ", title_en: "" });
  assert.deepEqual(Object.keys(r.errors), ["title_fr"]);
  assert.match(r.errors.title_fr, /Écrivez l'intitulé du poste, par exemple/);
  r = await act(ctx, "save", { s: "experience", title_fr: "A", period: "/2020-01-01" });
  assert.match(r.errors.period, /date de début/, "une fin seule est refusée");
  r = await act(ctx, "save", { s: "experience", title_fr: "A", period: "11-01/11-30" });
  assert.ok(r.errors.period, "« chaque année » n'a pas de sens pour un CV");
  r = await act(ctx, "save", { s: "experience", title_fr: "A", period: "2020-05-01/2019-01-01" });
  assert.ok(r.errors.period, "une fin avant le début");
  r = await act(ctx, "save", { s: "experience", title_fr: "A", url: "javascript:alert(1)" });
  assert.match(r.errors.url, /https:\/\/www\.exemple\.org/);
  assert.equal((await act(ctx, "save", { s: "nope", title_fr: "x" })).error, "Cette liste n'existe pas. Rechargez la page.");
  assert.equal(exp(ctx).length, 0);
});

test("un lien exige une adresse ; une langue a un niveau (courant par défaut) ; une compétence a un niveau facultatif", async () => {
  const ctx = ctxFor();
  assert.ok((await act(ctx, "save", { s: "links", title_fr: "Mon site" })).errors.url);
  assert.equal((await act(ctx, "save", { s: "links", title_fr: "Mon site", url: "https://www.example.org/cv" })).ok, "Ajouté.");
  assert.equal(rows(ctx, "cv_links")[0].url, "https://www.example.org/cv");
  await act(ctx, "save", { s: "languages", title_fr: "Anglais" });
  assert.equal(rows(ctx, "cv_languages")[0].level, "fluent");
  await act(ctx, "save", { s: "languages", title_fr: "Zulu", level: "bogus" });
  assert.equal(rows(ctx, "cv_languages")[1].level, "fluent", "un niveau inconnu retombe sur la valeur sûre");
  await act(ctx, "save", { s: "skills", title_fr: "Accessibilité" });
  assert.equal(rows(ctx, "cv_skills")[0].level, undefined, "le niveau d'une compétence est facultatif");
  await act(ctx, "save", { s: "skills", title_fr: "Design", level: "expert" });
  assert.equal(rows(ctx, "cv_skills")[1].level, "expert");
});

test("ordre : monter, descendre (au clavier comme à la souris), sans glisser-déposer ; les bouts ne bougent pas", async () => {
  const ctx = ctxFor();
  for (const t of ["Un", "Deux", "Trois"]) await act(ctx, "save", { s: "experience", title_fr: t });
  const order = () => exp(ctx).sort((a, b) => a.pos - b.pos).map((r) => r.tr.fr.title);
  assert.deepEqual(order(), ["Un", "Deux", "Trois"]);
  const id = (t) => exp(ctx).find((r) => r.tr.fr.title === t).id;
  assert.equal((await act(ctx, "up", { id: id("Trois") })).redirect, "?s=experience");
  assert.deepEqual(order(), ["Un", "Trois", "Deux"]);
  await act(ctx, "down", { id: id("Un") });
  assert.deepEqual(order(), ["Trois", "Un", "Deux"]);
  await act(ctx, "up", { id: id("Trois") });
  await act(ctx, "down", { id: id("Deux") });
  assert.deepEqual(order(), ["Trois", "Un", "Deux"], "les bouts ne bougent pas");
  assert.deepEqual(exp(ctx).map((r) => r.pos).sort(), [1, 2, 3], "positions toujours 1, 2, 3");
  const acts = tables(await panel(ctx, { s: "experience" }))[0].rowActions;
  assert.deepEqual(acts.map((a) => [a.label, !!a.inMenu]), [["Modifier", false], ["Monter", true], ["Descendre", true], ["Supprimer", true]], "R16 : au plus deux actions visibles");
});

test("tableau : chaque liste coupe ses textes longs par numéros de colonnes, jamais par un booléen", async () => {
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  for (const s of sections.SECTIONS) {
    const t = tables(await panel(ctx, { s: s.id }))[0];
    assert.ok(Array.isArray(t.truncate) && t.truncate.every((n) => Number.isInteger(n) && n >= 0 && n < t.columns.length), s.id);
    assert.ok(t.rows.every((r) => r.length === t.columns.length), `${s.id}: one cell per column`);
  }
});

test("supprimer : la ligne disparaît, la confirmation dit ce qui sera perdu ; une ligne déjà partie est expliquée", async () => {
  const ctx = ctxFor();
  await act(ctx, "save", { s: "education", title_fr: "Licence" });
  const [row] = rows(ctx, "cv_education");
  const table = tables(await panel(ctx, { s: "education" }))[0];
  assert.match(table.rowActions.find((a) => a.action === "remove").confirm, /sera supprimée du CV.*définitive/, "same word as the button: delete (R12)");
  assert.equal((await act(ctx, "remove", { id: row.id })).ok, "Supprimé.");
  assert.equal(rows(ctx, "cv_education").length, 0);
  assert.equal((await act(ctx, "remove", { id: row.id })).error, "Cette ligne n'existe plus. Rechargez la page.");
  assert.equal((await act(ctx, "up", { id: "inconnu" })).error, "Cette ligne n'existe plus. Rechargez la page.");
});

test("exemple : un clic quand le CV est vide (Camille Exemple), jamais par-dessus un travail existant", async () => {
  const ctx = ctxFor();
  const empty = await panel(ctx, {});
  assert.equal(empty.find((b) => b.type === "adminForm").action, "seedExample");
  assert.match(empty[0].text, /Votre CV est vide/);
  const r = await act(ctx, "seedExample");
  assert.match(r.ok, /Exemple ajouté/);
  for (const s of sections.SECTIONS) assert.ok(rows(ctx, s.collection).length > 0, s.id);
  assert.equal(exp(ctx).find((x) => x.period === "2019-03-01/").tr.fr.title, "Développeuse web");
  assert.ok(!(await panel(ctx, {})).some((b) => b.type === "adminForm" && b.action === "seedExample"), "plus de bouton quand il y a du contenu");
  assert.match((await act(ctx, "seedExample")).error, /n'est pas vide/);
  const before = exp(ctx).length;
  await act(ctx, "seedExample");
  assert.equal(exp(ctx).length, before);
  assert.doesNotMatch(JSON.stringify(example.exampleRows(["fr", "en"])), /@|\+\d{6}/, "aucune coordonnée, aucun vrai nom");
});

test("langues : un seul champ visible sur un site à une langue ; les textes manquants retombent sur la langue du site", async () => {
  const one = ctxFor({ locales: ["fr"] });
  const form = (await panel(one, { s: "experience", new: "1" })).find((b) => b.type === "adminForm" && b.action === "save");
  assert.equal(form.fields.find((f) => f.name === "title_fr").required, true);
  assert.ok(!form.fields.some((f) => f.name === "title_en"), "pas de champ pour une langue qui n'existe pas");
  assert.ok(form.fields.some((f) => f.name === "text_fr" && f.label === "Description"));
  const two = ctxFor();
  await act(two, "save", { s: "experience", title_fr: "Poste", title_en: "Job" });
  assert.equal((await panel(two, { s: "experience" })).find((b) => b.type === "table").rows[0][0], "Poste");
  const onlyEn = ctxFor({ locale: "fr" });
  await act(onlyEn, "save", { s: "experience", title_fr: "", title_en: "Only English" });
  assert.equal(tables(await panel(onlyEn, { s: "experience" }))[0].rows[0][0], "Only English", "pas de titre dans la langue de l'écran ni du site : n'importe quelle langue");
});

test("texte : nettoyage, adresses sûres, périodes valides ; une sauvegarde abîmée ne plante pas une page", async () => {
  assert.equal(text.clean("  a ‮ b\u0000  c ", 50), "a b c");
  assert.equal(text.clean("x".repeat(500), 10), "xxxxxxxxxx");
  assert.equal(text.safeUrl("https://example.org/a b"), "");
  assert.equal(text.safeUrl("ftp://example.org"), "");
  assert.equal(text.safeUrl("http://example.org"), "http://example.org/");
  assert.deepEqual(text.parsePeriod("2019-03-01/"), { from: "2019-03-01", to: "" });
  assert.deepEqual(text.parsePeriod("2019-03-01/2020-02-29"), { from: "2019-03-01", to: "2020-02-29" });
  for (const bad of ["", "2019-02-30/", "2019-03-01/2018-01-01", "/2019-03-01", "11-01/11-30", "2019-13-01/", 5, null]) assert.equal(text.parsePeriod(bad), null, String(bad));
  assert.equal(text.periodLabel(text.parsePeriod("2018-06-01/2018-12-31"), "fr", "Depuis"), "juin 2018 – décembre 2018");
  const ctx = ctxFor();
  await ctx.api.store.add("cv_experience", { pos: "x", tr: { "bad lang": { title: "x" }, fr: { title: 5 } }, period: "n'importe quoi", url: "javascript:1", level: 3, org: { a: 1 } });
  const blocks = await panel(ctx, { s: "experience" });
  assert.ok(tables(blocks)[0].rows.length === 1, "la ligne abîmée s'affiche sans erreur");
});

test("sauvegarde lisible : un tableau par liste, lisible sans le site, aucune formule de tableur", async () => {
  const ctx = ctxFor();
  await act(ctx, "save", { s: "experience", title_fr: "=SOMME(A1)", org: "Atelier, Exemple", period: "2019-03-01/" });
  const files = await def.backup.readable(ctx);
  assert.deepEqual(files.map((f) => f.path), ["experience.csv", "education.csv", "skills.csv", "languages.csv", "links.csv"]);
  const csv = files[0].content;
  assert.ok(csv.startsWith("﻿"));
  assert.match(csv, /"'=SOMME\(A1\)"|'=SOMME\(A1\)/, "une cellule qui commence par = est neutralisée");
  assert.match(csv, /"Atelier, Exemple"/);
  assert.match(csv, /2019-03-01\//);
});

test("pas de page publique encore : le module n'en déclare pas et n'en a pas (rien n'est promis avant l'étape suivante)", () => {
  assert.equal(def.page, undefined);
  assert.equal(manifest.page, undefined);
  assert.equal(manifest.basePath, undefined);
  for (const lang of ["fr", "en"]) assert.doesNotMatch(manifest.description[lang], /facile et belle|easy and beautiful|bouton|button/i);
  assert.match(manifest.description.fr, /ne sont pas encore disponibles/);
  assert.match(manifest.description.en, /not available yet/);
});

test("textes : les erreurs disent quoi faire (R22), « supprimer » partout (R12), l'exemple ajouté ne dit que l'essentiel", () => {
  for (const lang of ["fr", "en"]) {
    const m = messages(lang);
    assert.ok(/Supprimez une ligne|Delete a row/.test(m.errFull), `${lang} errFull`);
    assert.ok(/Rechargez|Reload/.test(m.errUnknown), `${lang} errUnknown`);
    for (const k of Object.keys(m).filter((x) => x.endsWith(".confirmRemove"))) assert.ok(!/retir|remov/i.test(m[k]) && /supprim|delet/i.test(m[k]), `${lang} ${k}`);
    assert.equal(m.seeded.split(".").filter(Boolean).length, 1, `${lang} seeded: one sentence`);
  }
});
