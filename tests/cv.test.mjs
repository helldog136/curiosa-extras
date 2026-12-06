// Curriculum vitae (0.1.x) : les cinq listes et leur éditeur : ajouter en deux champs, modifier, ordre sans glisser-déposer, supprimer, l'exemple, les langues, la sauvegarde lisible ;
// et le côté assistant IA : outils MCP, même validation que l'éditeur, lignes d'IA masquées jusqu'à ce que la personne les affiche, aucune coordonnée.
import test from "node:test";
import fs from "node:fs";
import assert from "node:assert/strict";
import { DIR, def, ctxFor, mcpCtx, tool, ALL, rows, act, panel, manifest, messages, text, sections, example, data } from "./helpers/cvKit.mjs";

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
  const add = (await panel(ctx, { s: "experience" })).find((b) => b.type === "links" && b.items[0].label === "Ajouter un poste");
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
  const ctx = ctxFor({ settings: { order: "manual" } });  // "Manual": the order of 0.2.x (the default "By date" is in cv-sort.test.mjs)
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
  assert.deepEqual(files.map((f) => f.path), ["experience.csv", "education.csv", "skills.csv", "languages.csv", "links.csv", "identity.csv"]);
  const csv = files[0].content;
  assert.ok(csv.startsWith("﻿"));
  assert.match(csv, /"'=SOMME\(A1\)"|'=SOMME\(A1\)/, "une cellule qui commence par = est neutralisée");
  assert.match(csv, /"Atelier, Exemple"/);
  assert.match(csv, /2019-03-01\//);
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

// ── Le côté assistant IA (outils MCP) ───────────────────────────────────────────────────

const refused = async (promise, re) => { await assert.rejects(promise, (e) => { if (re) assert.match(e.message, re); return true; }); };
const shownOf = (ctx, collection) => rows(ctx, collection).map((r) => r.shown !== false);

test("outils : cinq outils, lecture accordée d'office, écritures jamais, retrait destructif, tous réservés à qui peut ouvrir le module", () => {
  const byName = Object.fromEntries(manifest.mcp.map((t) => [t.name, t]));
  assert.deepEqual(Object.keys(byName), ["cv_read", ...ALL]);
  assert.ok(manifest.permissions.includes("mcp"));
  assert.equal(byName.cv_read.readOnly, true);
  for (const n of ALL) { assert.ok(!byName[n].readOnly, n); assert.notEqual(byName[n].default, true, `${n}: écriture jamais accordée d'office`); }
  assert.equal(byName.cv_row_remove.destructive, true);
  for (const t of manifest.mcp) {
    assert.equal(t.right, "open", `${t.name}: le droit de l'éditeur`);
    assert.ok(manifest.i18n.fr[`mcp.${t.name}`], `${t.name}: texte français`);
    for (const d of [t.description, manifest.i18n.fr[`mcp.${t.name}`]]) assert.ok(d.split(/(?<=\.)\s/)[0].length <= 140, `${t.name}: première phrase ≤ 140`);
  }
  assert.deepEqual(Object.keys(manifest.i18n.fr).sort(), manifest.mcp.map((t) => `mcp.${t.name}`).sort());
  for (const t of manifest.mcp) for (const prop of Object.keys(t.input.properties ?? {})) assert.doesNotMatch(prop, /mail|phone|tel|address|adresse|contact/i, `${t.name}: aucun champ de coordonnées`);
  assert.deepEqual(Object.keys(def.mcp).sort(), manifest.mcp.map((t) => t.name).sort(), "déclaré = implémenté");
});

test("refus d'écriture sans droit : un accès qui n'a que la lecture ne voit pas les écritures ; le retrait doit être accordé à part", async () => {
  const ctx = mcpCtx();
  assert.deepEqual((await tool(ctx, "cv_read")).sections.map((s) => s.count), [0, 0, 0, 0, 0]);
  for (const n of ALL) await refused(tool(ctx, n, { id: "x", section: "skills", title: "A", direction: "up" }), /unknown tool/);
  await refused(tool(ctx, "cv_row_remove", { id: "x" }, ["cv_row_add"]), /unknown tool/);
  assert.equal((await tool(ctx, "cv_row_add", { section: "skills", title: "Accessibilité" }, ["cv_row_add"])).shown, false);
  assert.equal(rows(ctx, "cv_skills").length, 1);
  assert.equal(ctx.can("open"), false, "aucune personne derrière un outil : le module ne s'appuie pas sur ctx.can");
});

test("une ligne ajoutée par l'IA est masquée par défaut ; la personne l'affiche avec l'interrupteur, sans mot d'état répété", async () => {
  const ctx = mcpCtx({ settings: { order: "manual" } });  // "Manual": the row added by the assistant stays second, whatever its period
  await act(ctx, "save", { s: "experience", title_fr: "Poste de la personne" });
  const added = await tool(ctx, "cv_row_add", { section: "experience", title: "Poste proposé par l'IA", org: "Atelier Exemple", period: "2020-01-01/" }, ALL);
  assert.equal(added.shown, false);
  assert.match(added.note, /hidden from the résumé until the person shows it/);
  assert.deepEqual(shownOf(ctx, "cv_experience"), [true, false]);
  assert.equal(rows(ctx, "cv_experience")[1].shown, false, "le champ de données");
  assert.equal(rows(ctx, "cv_experience")[0].shown, undefined, "une ligne de l'éditeur n'écrit rien : affichée");
  const table = (await panel(ctx, { s: "experience" })).find((b) => b.type === "table");
  assert.equal(table.columns.at(-1), "Afficher dans le CV");
  assert.deepEqual(table.truncate, [0, 1]);
  assert.ok(table.rows.every((r) => r.length === table.columns.length));
  const [mine, theirs] = table.rows.map((r) => r.at(-1));
  assert.equal(mine.text, "", "R37 : la valeur habituelle n'écrit aucun mot");
  assert.equal(mine.switch.on, true);
  assert.equal(theirs.text, "Masquée", "R37 : seule l'exception est écrite");
  assert.equal(theirs.switch.on, false);
  assert.deepEqual([theirs.switch.label, theirs.switch.onText, theirs.switch.offText], ["Poste proposé par l'IA", "affichée dans le CV", "masquée du CV"], "le nom accessible garde l'objet et l'état");
  assert.equal(theirs.switch.action, "setShown");
  const id = table.rowIds[1];
  assert.equal((await act(ctx, "setShown", { id, enabled: "1" })).ok, "Affichée dans le CV.");
  assert.deepEqual(shownOf(ctx, "cv_experience"), [true, true]);
  await act(ctx, "setShown", { id, enabled: "1" });
  assert.deepEqual(shownOf(ctx, "cv_experience"), [true, true], "l'action dit l'état voulu : un double clic ne défait rien");
  assert.equal((await act(ctx, "setShown", { id, enabled: "0" })).ok, "Masquée du CV.");
  assert.deepEqual(shownOf(ctx, "cv_experience"), [true, false]);
  assert.match((await act(ctx, "setShown", { id: "inconnu", enabled: "1" })).error, /n'existe plus/);
  const links = (await panel(mcpCtx(), { s: "links" })).find((b) => b.type === "table");
  assert.equal(links.columns.at(-1), "Afficher dans le CV");
  assert.deepEqual(links.truncate, [0, 1], "la colonne de l'interrupteur n'est jamais coupée");
});

test("les cinq listes : une ligne d'IA par liste, toujours masquée, avec ses champs propres", async () => {
  const ctx = mcpCtx();
  const add = (a) => tool(ctx, "cv_row_add", a, ALL);
  await add({ section: "experience", title: "Poste", org: "Studio Lune", place: "Bruxelles", period: "2018-06-01/2018-12-31", text: "Décrit." });
  await add({ section: "education", title: "Licence", org: "Université Exemple" });
  await add({ section: "skills", title: "Accessibilité", level: "expert" });
  await add({ section: "languages", title: "Anglais" });
  await add({ section: "links", title: "Mon site", url: "https://www.example.org/cv" });
  for (const s of sections.SECTIONS) assert.deepEqual(shownOf(ctx, s.collection), [false], s.id);
  assert.equal(rows(ctx, "cv_languages")[0].level, "fluent", "même valeur par défaut que l'éditeur");
  assert.equal(rows(ctx, "cv_skills")[0].level, "expert");
  assert.equal(rows(ctx, "cv_experience")[0].s, "experience");
  await refused(add({ section: "skills", title: "X", org: "Atelier" }), /has no field "org"/);
  await assert.rejects(add({ section: "nope", title: "X" }), "une liste inconnue est refusée avant le module");
  assert.equal(rows(ctx, "cv_skills").length, 1);
});

test("même validation que l'éditeur : mêmes refus, mêmes messages, mêmes données enregistrées", async () => {
  const ed = ctxFor(), ai = mcpCtx();
  const cases = [
    ["experience", { title: "A", period: "/2020-01-01" }, { title_fr: "A", period: "/2020-01-01" }],
    ["experience", { title: "A", period: "11-01/11-30" }, { title_fr: "A", period: "11-01/11-30" }],
    ["experience", { title: "A", period: "2020-05-01/2019-01-01" }, { title_fr: "A", period: "2020-05-01/2019-01-01" }],
    ["experience", { title: "A", url: "javascript:alert(1)" }, { title_fr: "A", url: "javascript:alert(1)" }],
    ["experience", { title: "  " }, { title_fr: "  " }],
    ["links", { title: "Mon site" }, { title_fr: "Mon site" }],
    ["links", { title: "Mon site", url: "ftp://example.org" }, { title_fr: "Mon site", url: "ftp://example.org" }],
  ];
  for (const [s, args, form] of cases) {
    const expected = (await act(ed, "save", { s, ...form })).errors;
    assert.ok(expected, `l'éditeur refuse ${JSON.stringify(form)}`);
    await assert.rejects(tool(ai, "cv_row_add", { section: s, ...args }, ALL), (e) => Object.values(expected).every((m) => e.message.includes(m)) && /^Not saved\./.test(e.message));
  }
  assert.equal(rows(ai, "cv_experience").length + rows(ai, "cv_links").length, 0, "rien n'est enregistré par erreur");
  // Mêmes données : l'éditeur et l'IA enregistrent la même chose, l'IA ajoutant seulement « masquée ».
  const form = { s: "experience", title_fr: "  Chef   de projet ‮", title_en: "Project lead", org: " Atelier Exemple ", period: "2019-03-01/", place: "Bruxelles", text_fr: "Ligne 1\n\n\n\nLigne 2", url: "http://example.org" };
  await act(ed, "save", form);
  await tool(ai, "cv_row_add", { section: "experience", title: form.title_fr, org: form.org, period: form.period, place: form.place, text: form.text_fr, url: form.url }, ALL);
  await tool(ai, "cv_row_update", { id: rows(ai, "cv_experience")[0].id, locale: "en", title: "Project lead" }, ALL);
  const strip = (r) => { const { id, shown, ...rest } = r; return rest; };
  assert.deepEqual(strip(rows(ai, "cv_experience")[0]), strip(rows(ed, "cv_experience")[0]));
  assert.equal(rows(ai, "cv_experience")[0].shown, false);
});

test("modifier : les champs omis sont gardés, une langue s'ajoute, la ligne redevient masquée ; l'éditeur ne l'affiche jamais en la modifiant", async () => {
  const ctx = mcpCtx();
  await act(ctx, "save", { s: "experience", title_fr: "Poste", org: "Atelier Exemple", period: "2019-03-01/", place: "Bruxelles", text_fr: "Texte" });
  const id = rows(ctx, "cv_experience")[0].id;
  assert.equal(rows(ctx, "cv_experience")[0].shown, undefined);
  const r = await tool(ctx, "cv_row_update", { id, locale: "en", title: "Job" }, ALL);
  assert.equal(r.shown, false);
  const row = rows(ctx, "cv_experience")[0];
  assert.deepEqual([row.tr.fr.title, row.tr.fr.text, row.tr.en.title, row.org, row.period, row.place, row.shown, row.pos], ["Poste", "Texte", "Job", "Atelier Exemple", "2019-03-01/", "Bruxelles", false, 1]);
  await tool(ctx, "cv_row_update", { id, place: "", period: "" }, ALL);
  assert.deepEqual([rows(ctx, "cv_experience")[0].place, rows(ctx, "cv_experience")[0].period], [undefined, undefined], "un texte vide efface un champ facultatif");
  await act(ctx, "setShown", { id, enabled: "1" });
  await act(ctx, "save", { s: "experience", id, title_fr: "Poste revu", org: "Atelier Exemple" });
  assert.equal(rows(ctx, "cv_experience")[0].shown, undefined, "la personne a affiché la ligne : modifier à la main ne la masque pas");
  await act(ctx, "setShown", { id, enabled: "0" });
  await act(ctx, "save", { s: "experience", id, title_fr: "Poste revu 2" });
  assert.equal(rows(ctx, "cv_experience")[0].shown, false, "modifier à la main ne montre jamais une ligne masquée");
  await refused(tool(ctx, "cv_row_update", { id, title: "", locale: "fr" }, ALL), /title: Écrivez l'intitulé du poste/);
  await refused(tool(ctx, "cv_row_update", { id, locale: "zz" }, ALL), /Unknown language/);
  await refused(tool(ctx, "cv_row_update", { id: "inconnu", title: "x" }, ALL), /No row has this id/);
  assert.equal(rows(ctx, "cv_experience").length, 1);
});

test("aucune coordonnée par les outils : refusée à l'écriture, jamais renvoyée à la lecture", async () => {
  const ctx = mcpCtx();
  for (const bad of [{ title: "Écrire à camille@example.org" }, { title: "Poste", text: "Appelez le +32 471 23 45 67" }, { title: "Poste", org: "camille.exemple@atelier.example" }, { title: "Poste", text: "Tél. 0471 23 45 67" }]) {
    await refused(tool(ctx, "cv_row_add", { section: "experience", ...bad }, ALL), /Contact details never go through these tools/);
  }
  assert.equal(rows(ctx, "cv_experience").length, 0);
  await tool(ctx, "cv_row_add", { section: "experience", title: "Poste", text: "De 2019 2020 2021 à 2022 : projets de 2015-09-01 à 2018-06-30." }, ALL);
  assert.equal(rows(ctx, "cv_experience").length, 1, "des années ne sont pas un numéro de téléphone");
  // Une coordonnée écrite à la main par la personne n'est jamais lue par l'IA.
  await act(ctx, "save", { s: "experience", title_fr: "Écrire à camille@example.org", org: "0471 23 45 67", text_fr: "Mon courriel : camille@example.org ou +32 471 23 45 67." });
  const read = JSON.stringify(await tool(ctx, "cv_read"));
  assert.doesNotMatch(read, /@|0471|\+32/);
  assert.match(read, /Écrire à …/);
  const id = rows(ctx, "cv_experience").find((r) => r.tr.fr.title.startsWith("Écrire")).id;
  await refused(tool(ctx, "cv_row_update", { id, text: "camille@example.org" }, ALL), /Contact details/);
  assert.equal(text.hasContact("camille@example.org"), true);
  assert.equal(text.emailOf("camille@example.test?subject=Hi"), "", "a mailto carries the address only");
  assert.equal(text.emailOf("camille@example.test&cc=x@y.test"), "");
  assert.equal(text.hasContact("2019-03-01/2020-05-01 et 2019 2020"), false);
  assert.equal(text.maskContact("a@b.example et +32 471 23 45 67"), "… et …");
});

test("lire : tout le CV, avec l'état affiché / masqué, les langues, les champs de chaque liste ; ou une seule liste", async () => {
  const ctx = mcpCtx();
  await act(ctx, "seedExample");
  await tool(ctx, "cv_row_add", { section: "skills", title: "Conception", level: "advanced" }, ALL);
  const all = await tool(ctx, "cv_read");
  assert.deepEqual(all.languages, ["fr", "en"]);
  assert.deepEqual(all.sections.map((s) => s.id), ["experience", "education", "skills", "languages", "links"]);
  const skills = all.sections.find((s) => s.id === "skills");
  assert.deepEqual(skills.fields, ["title", "level"]);
  assert.deepEqual(skills.levels, ["beginner", "intermediate", "advanced", "expert"]);
  assert.deepEqual(skills.rows.map((r) => [r.position, r.shown]), [[1, true], [2, true], [3, false]]);
  const first = all.sections[0].rows[0];
  assert.deepEqual([first.texts.fr.title, first.texts.en.title, first.org, first.period], ["Développeuse web", "Web developer", "Atelier Exemple", "2019-03-01/"]);
  assert.ok(first.id);
  assert.deepEqual((await tool(ctx, "cv_read", { section: "links" })).sections.map((s) => s.id), ["links"]);
  assert.doesNotMatch(JSON.stringify(all), /@/, "aucune coordonnée");
});

test("déplacer : comme Monter / Descendre, de plusieurs places si besoin ; ne change pas ce qui est affiché", async () => {
  const ctx = mcpCtx();
  for (const t of ["Un", "Deux", "Trois"]) await act(ctx, "save", { s: "skills", title_fr: t });
  await tool(ctx, "cv_row_add", { section: "skills", title: "Quatre" }, ALL);
  const order = () => rows(ctx, "cv_skills").sort((a, b) => a.pos - b.pos).map((r) => r.tr.fr.title);
  const id = (t) => rows(ctx, "cv_skills").find((r) => r.tr.fr.title === t).id;
  assert.deepEqual(await tool(ctx, "cv_row_move", { id: id("Quatre"), direction: "up", steps: 2 }, ALL), { id: id("Quatre"), list: "skills", moved: 2, position: 2 });
  assert.deepEqual(order(), ["Un", "Quatre", "Deux", "Trois"]);
  assert.equal((await tool(ctx, "cv_row_move", { id: id("Un"), direction: "up" }, ALL)).moved, 0, "le haut de la liste ne bouge pas");
  assert.equal((await tool(ctx, "cv_row_move", { id: id("Un"), direction: "down", steps: 50 }, ALL)).position, 4);
  assert.deepEqual(order(), ["Quatre", "Deux", "Trois", "Un"]);
  assert.deepEqual(rows(ctx, "cv_skills").map((r) => r.pos).sort(), [1, 2, 3, 4]);
  assert.equal(rows(ctx, "cv_skills").find((r) => r.tr.fr.title === "Quatre").shown, false, "toujours masquée");
  assert.equal(rows(ctx, "cv_skills").find((r) => r.tr.fr.title === "Un").shown, undefined, "toujours affichée");
  await refused(tool(ctx, "cv_row_move", { id: id("Un"), direction: "left" }, ALL), /bad direction/);
  await refused(tool(ctx, "cv_row_move", { id: "inconnu", direction: "up" }, ALL), /No row has this id/);
});

test("retirer : destructif, une ligne à la fois, dans sa liste ; un identifiant inconnu est expliqué", async () => {
  const ctx = mcpCtx();
  await act(ctx, "seedExample");
  const before = sections.SECTIONS.map((s) => rows(ctx, s.collection).length);
  const [victim] = rows(ctx, "cv_languages");
  assert.deepEqual(await tool(ctx, "cv_row_remove", { id: victim.id }, ["cv_row_remove"]), { removed: victim.id, list: "languages" });
  assert.deepEqual(sections.SECTIONS.map((s) => rows(ctx, s.collection).length), before.map((n, i) => (i === 3 ? n - 1 : n)));
  await refused(tool(ctx, "cv_row_remove", { id: victim.id }, ["cv_row_remove"]), /No row has this id/);
  await refused(tool(ctx, "cv_row_remove", { id: victim.id }, []), /unknown tool/);
});

test("une liste pleine est dite à l'assistant ; la sauvegarde lisible garde l'état affiché / masqué", async () => {
  const ctx = mcpCtx();
  for (let n = 0; n < 200; n++) await ctx.api.store.add("cv_skills", { s: "skills", pos: n + 1, tr: { fr: { title: `C${n}`, text: "" } } });
  await refused(tool(ctx, "cv_row_add", { section: "skills", title: "De trop" }, ALL), /list is full \(200 rows at most\)/);
  const small = mcpCtx();
  await tool(small, "cv_row_add", { section: "links", title: "Mon site", url: "https://www.example.org" }, ALL);
  await act(small, "save", { s: "links", title_fr: "Autre", url: "https://www.example.org/2" });
  const csv = (await def.backup.readable(small)).find((f) => f.path === "links.csv").content.split("\r\n");
  assert.match(csv[0], /,url,shown$/);
  assert.deepEqual([csv[1].slice(-1), csv[2].slice(-1)], ["0", "1"]);
});

test("textes de l'interrupteur : courts, sans réassurance, FR et EN à parité", () => {
  for (const k of ["colShown", "hiddenState", "switchOn", "switchOff", "shownDone", "hiddenDone"]) {
    assert.ok(messages("fr")[k] && messages("en")[k], k);
    for (const lang of ["fr", "en"]) { const t = messages(lang)[k]; assert.ok(t.length <= 60 && !/[:!]/.test(t), `${lang} ${k}`); }
  }
  assert.equal(messages("fr").colShown, "Afficher dans le CV");
});

// ── La page publique et la vue d'impression ───────────────────────────────────────────

const page = (ctx) => def.page(ctx, { segments: [] });
const html = async (ctx) => (await page(ctx)).blocks[0].html;
const first = (ctx, collection) => rows(ctx, collection)[0];
/** A résumé kept on the look of 0.1.0 (the choice « Site skin »): the tests of the page and of the print view of the skin start from it. */
const asSite = async (ctx) => { const id = await data.loadIdentity(ctx); await data.saveIdentity(ctx, { ...id, printStyle: "site" }); };

test("manifeste : la page est déclarée sur son chemin, le script du bouton existe, petit et sans rien d'extérieur", () => {
  assert.equal(manifest.page, true);
  assert.equal(manifest.basePath, "cv");
  assert.ok(manifest.permissions.includes("pages"));
  const js = fs.readFileSync(`${DIR}/scripts/cv.js`, "utf8");
  assert.ok(js.length < 32 * 1024);
  assert.match(js, /window\.print\(\)/);
  assert.doesNotMatch(js, /eval|new Function|https?:\/\/|fetch\(|XMLHttpRequest/);
});

test("page : seules les lignes affichées apparaissent ; une liste sans ligne affichée n'existe pas", async () => {
  const ctx = ctxFor();
  await act(ctx, "save", { s: "experience", title_fr: "Poste visible", org: "Atelier Exemple" });
  await act(ctx, "save", { s: "experience", title_fr: "Poste masqué", org: "Studio Secret" });
  await act(ctx, "save", { s: "skills", title_fr: "Compétence masquée" });
  const [, hiddenJob] = rows(ctx, "cv_experience");
  await act(ctx, "setShown", { id: hiddenJob.id, enabled: "0" });
  await act(ctx, "setShown", { id: first(ctx, "cv_skills").id, enabled: "0" });
  const out = await html(ctx);
  assert.match(out, /Poste visible/);
  assert.match(out, /Atelier Exemple/);
  assert.doesNotMatch(out, /Poste masqué|Studio Secret|Compétence masquée/);
  assert.match(out, /<h2 id="cv-h-experience">Expérience<\/h2>/);
  for (const absent of ["skills", "education", "languages", "links"]) assert.doesNotMatch(out, new RegExp(`cv-h-${absent}`), `liste vide = section absente (${absent})`);
});

test("page : un CV sans aucune ligne affichée n'existe pas pour un visiteur (introuvable), sans bouton ni script ni phrase sans action", async () => {
  const ctx = ctxFor();
  let r = await page(ctx);
  assert.equal(r.notFound, true);
  assert.deepEqual(r.blocks, []);
  assert.equal(r.scripts, undefined);
  await act(ctx, "save", { s: "links", title_fr: "Mon site", url: "https://www.example.org" });
  await act(ctx, "setShown", { id: first(ctx, "cv_links").id, enabled: "0" });
  r = await page(ctx);
  assert.equal(r.notFound, true, "toutes les lignes masquées = page introuvable");
  assert.equal(r.blocks.length, 0);
  await act(ctx, "setShown", { id: first(ctx, "cv_links").id, enabled: "1" });
  r = await page(ctx);
  assert.notEqual(r.notFound, true, "dès qu'une ligne est affichée, la page existe");
});

test("page : un texte hostile est échappé partout, une adresse dangereuse n'est jamais un lien", async () => {
  const ctx = ctxFor();
  const evil = `<img src=x onerror=alert(1)>"'<script>alert(2)</script>`;
  await act(ctx, "save", { s: "experience", title_fr: evil, org: evil, place: evil, text_fr: evil, url: "javascript:alert(3)" });
  await act(ctx, "save", { s: "links", title_fr: evil, url: "https://www.example.org/?a=1&b=\"2\"" });
  await act(ctx, "save", { s: "skills", title_fr: evil });
  const out = await html(ctx);
  assert.doesNotMatch(out, /<img|<script|javascript:/i);
  assert.doesNotMatch(out, /<[^>]*\sonerror=/i, "aucun attribut dangereux");
  assert.match(out, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(out, /href="https:\/\/www\.example\.org\/\?a=1&amp;b=%22?2%22?"|href="https:\/\/www\.example\.org\/\?a=1&amp;b=&quot;2&quot;"/);
  assert.equal([...out.matchAll(/<a /g)].length, 1, "seule l'adresse sûre devient un lien");
});

test("page : le bouton « Imprimer ou enregistrer en PDF » est en haut, caché sans JavaScript, et le script vient du module (aucun script en ligne)", async () => {
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  const r = await page(ctx);
  const out = r.blocks[0].html;
  assert.deepEqual(r.scripts, ["cv.js"]);
  assert.doesNotMatch(out, /<script/i, "aucun script en ligne");
  assert.doesNotMatch(out, /\son[a-z]+=/i, "aucun gestionnaire en ligne");
  assert.match(out, /<button type="button" class="cv-print" data-cv-print hidden>Imprimer ou enregistrer en PDF<\/button>/);
  assert.ok(out.indexOf("data-cv-print") < out.indexOf("<section"), "le bouton précède le CV");
  assert.equal([...out.matchAll(/<button/g)].length, 1, "un seul bouton");
});

test("page : le titre vient du cœur (un seul h1 : celui du cœur), les listes ont un h2 chacune, l'ordre est celui des listes", async () => {
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  const r = await page(ctx);
  assert.equal(r.title, "CV");
  assert.equal(r.description, undefined, "no list enumerated in the description: only shown rows are drawn");
  const out = r.blocks[0].html;
  assert.doesNotMatch(out, /<h1|<title/i);
  const order = [...out.matchAll(/<h2 id="cv-h-(\w+)">/g)].map((m) => m[1]);
  assert.deepEqual(order, ["experience", "education", "skills", "languages", "links"]);
  assert.deepEqual(await def.page(ctx, { segments: ["autre"] }), { notFound: true, blocks: [] });
});

test("page : périodes lisibles, niveaux en mots, liens, repli de langue signalé, aucune coordonnée", async () => {
  const fr = ctxFor();
  await act(fr, "seedExample");
  await asSite(fr);
  const out = await html(fr);
  assert.match(out, /<span class="cv-period">Depuis mars 2019<\/span>/);
  assert.match(out, /<span class="cv-period">juin 2018 – décembre 2018<\/span>/);
  assert.match(out, /<span class="cv-period">septembre 2015 – juin 2018<\/span>/);
  assert.match(out, /<span>Accessibilité<\/span> <span class="cv-level">Avancé<\/span>/);
  assert.match(out, /<span>Français<\/span> <span class="cv-level">Langue maternelle<\/span>/);
  assert.match(out, /<a href="https:\/\/www\.example\.org\/" rel="noopener noreferrer">Mon site<\/a>/);
  assert.doesNotMatch(out.slice(out.indexOf("</style>")), /@|mailto:|tel:/);
  // Une ligne écrite seulement en anglais, vue en français : le texte de repli porte sa langue.
  const mixed = ctxFor({ locales: ["fr", "en"] });
  await act(mixed, "save", { s: "skills", title_fr: "", title_en: "Page design" });
  const out2 = await html(mixed);
  assert.match(out2, /<span lang="en">Page design<\/span>/);
  const en = ctxFor({ locale: "en" });
  await act(en, "seedExample");
  const outEn = await html(en);
  assert.match(outEn, /Since March 2019/);
  assert.match(outEn, /Print or save as PDF/);
  assert.match(outEn, /<h2 id="cv-h-experience">Experience<\/h2>/);
});

test("vue d'impression : A4, en-tête, pied et navigation du site cachés, fond blanc, texte sombre, couleurs gardées, liens écrits, pas de poste coupé", async () => {
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  await asSite(ctx);
  const out = await html(ctx);
  const print = out.slice(out.indexOf("@media print"), out.indexOf("</style>"));
  assert.match(print, /@page\{size:A4;margin:/);
  for (const region of ["header", "footer", "banner", "backdrop", "tray"]) assert.match(print, new RegExp(`\\[data-skin-region="${region}"\\]`), `${region} caché`);
  assert.match(print, /\.cv-bar\{display:none|,\.cv-bar\{display:none/, "le bouton n'est pas imprimé");
  assert.match(print, /background:#fff!important/);
  assert.match(print, /color:#111!important/);
  assert.match(print, /print-color-adjust:exact/);
  assert.match(out, /\.cv-item\{[^}]*break-inside:avoid/);
  assert.match(out, /\.cv-section>h2\{[^}]*break-after:avoid/);
  assert.match(print, /\.cv a\[href\^="http"\]::after\{content:" \(" attr\(href\) "\)"/, "les adresses sont écrites en toutes lettres");
  assert.match(out, /border-bottom:2px solid var\(--v-accent\)/, "la couleur d'accent du skin est gardée");
  assert.doesNotMatch(print, /font-family/, "les polices sont celles du skin");
});

test("vue d'impression et petits écrans, après le test sur six skins : mots longs coupés, titre lisible, marges blanches, cadres du skin neutralisés, colonne du skin supprimée, adresses sans la casse du lien", async () => {
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  const out = await html(ctx);
  const print = out.slice(out.indexOf("@media print"), out.indexOf("</style>"));
  assert.match(out, /\.cv,\.cv \*\{overflow-wrap:anywhere\}/, "M1 : un mot sans espace ne fait plus déborder la page à 390 px");
  assert.match(print, /(^|\n)h1\{color:#111!important;text-shadow:none!important\}/, "M2 : le titre de la page se lit sur le papier");
  assert.match(print, /html\{color-scheme:light!important\}/, "M3 : pas de marges noires");
  assert.match(print, /\.cv-section\{[^}]*border:0!important;border-radius:0!important;box-shadow:none!important[^}]*background:none!important;padding:0!important/, "M4 : le cadre posé par le skin autour d'une section est retiré, et le retrait de l'écran avec lui (A4 : les marges de la page seules)");
  assert.match(print, /\.cv a\[href\^="http"\]::after\{[^}]*text-transform:none;font-weight:400;letter-spacing:normal/, "M5 : l'adresse écrite n'hérite ni de la casse ni de la graisse du lien");
  assert.match(print, /\[data-skin-region="shell"\]\{display:block!important\}/, "M6 : plus de colonne vide à gauche");
  assert.match(print, /\.cv-tags\{break-inside:avoid\}/, "M7 : une liste de pastilles n'est pas coupée entre deux pages");
  // 0.2.1: the panel has its own padding (it was 0.1rem 0: the skins draw a panel around a section and the text touched its edge): 2 rem, 1 rem on a phone.
  assert.match(out, /\.cv-section\{[^}]*padding:2rem;[^}]*border:1px solid var\(--v-line\);border-radius:1rem\}/, "M8 : le texte n'est pas au ras du cadre d'une section");
  assert.match(out, /@media \(max-width:40rem\)\{\.cv-section\{padding:1rem;margin-bottom:1rem\}\}/, "M8 : 16 px sur un téléphone");
});

test("trop long : une erreur sous le champ avec le nombre (jamais une coupe silencieuse), la saisie est gardée", async () => {
  const ctx = ctxFor();
  const long = "x".repeat(121);
  const res = await act(ctx, "save", { s: "experience", title_fr: long });
  assert.match(res.errors.title_fr, /120 caractères au plus.*121/, "l'erreur dit la limite et le nombre");
  assert.equal(rows(ctx, "cv_experience").length, 0, "rien n'est enregistré");
  const text = await act(ctx, "save", { s: "experience", title_fr: "Poste", text_fr: "y".repeat(1501) });
  assert.match(text.errors.text_fr, /1500 caractères au plus/);
  const ok = await act(ctx, "save", { s: "experience", title_fr: "x".repeat(120), text_fr: "y".repeat(1500) });
  assert.equal(ok.errors, undefined, "la limite exacte est acceptée");
  assert.equal(rows(ctx, "cv_experience").length, 1);
  const longUrl = `https://www.example.org/${"a".repeat(300)}`;
  const bad = await act(ctx, "save", { s: "links", title_fr: "Mon site", url: longUrl });
  assert.match(bad.errors.url, /300 caractères au plus/, "une adresse trop longue est refusée, pas enregistrée coupée donc cassée");
  const exact = `https://www.example.org/${"a".repeat(300 - "https://www.example.org/".length)}`;
  const fine = await act(ctx, "save", { s: "links", title_fr: "Mon site", url: exact });
  assert.equal(fine.errors, undefined, "la limite exacte est acceptée");
  assert.equal(rows(ctx, "cv_links")[0].url, exact, "l'adresse est enregistrée entière");
  const accents = `https://www.example.org/${"é".repeat(150)}`;   // 150 typed characters, 300 once encoded (%C3%A9 = 6 each): too long as written
  const encoded = await act(ctx, "save", { s: "links", title_fr: "Autre site", url: accents });
  assert.match(encoded.errors.url, /300 caractères au plus.*Vous en avez écrit \d{3}/, "la longueur qui compte est celle de l'adresse écrite, encodée");
  assert.equal(rows(ctx, "cv_links").length, 1, "rien n'est enregistré coupé");
});

test("textes de la page : courts, sans réassurance, FR et EN à parité", () => {
  for (const k of ["pageTitle", "pdfButton"]) {
    assert.ok(messages("fr")[k] && messages("en")[k], k);
    for (const lang of ["fr", "en"]) { const t = messages(lang)[k]; assert.ok(t.length <= 60 && !/[:!]/.test(t) && t.split(/\s+/).length <= 20, `${lang} ${k}`); }
  }
  assert.equal(messages("fr").pdfButton, "Imprimer ou enregistrer en PDF");
});

// ── L'identité et les coordonnées ────────────────────────────────────────────────────────

import vm from "node:vm";
const AXIS_SCREEN = ".cv[data-cv-axis=center]{margin-inline:auto}.cv[data-cv-axis=center] .cv-bar{justify-content:center}\n";
const AXIS_PRINT = ".cv[data-cv-axis=center]{margin-inline:0}\n";
// 0.2.1 changes the stylesheet again (the panels get their padding): what must stay the page of 0.1.0 is the MARKUP, so the stylesheets are left out of the comparison.
const as010 = (h) => h.slice(h.indexOf("</style>"));
const golden = (lang) => JSON.parse(fs.readFileSync(new URL(`./fixtures/cv/page-0.1.0.${lang}.json`, import.meta.url), "utf8"));
/** Ce que lit le navigateur : les références de caractères (&#x63;) sont décodées, comme il le fait. */
const decoded = (h) => h.replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
/** The 0.1.0 example (before bullets and summary), written by hand: the reference of the byte-for-byte test is built from it, not from the current example. */
const legacyExample = async (ctx) => {
  const rowsOf = {
    experience: [{ fr: ["Développeuse web", "Création et entretien de sites accessibles."], en: ["Web developer", "Building and maintaining accessible websites."], org: "Atelier Exemple", period: "2019-03-01/" }, { fr: ["Stagiaire", "Première expérience en équipe."], en: ["Intern", "First experience in a team."], org: "Studio Lune", period: "2018-06-01/2018-12-31" }],
    education: [{ fr: ["Licence en informatique", ""], en: ["Bachelor in computer science", ""], org: "Université Exemple", period: "2015-09-01/2018-06-30" }],
    skills: [{ fr: ["Accessibilité", ""], en: ["Accessibility", ""], level: "advanced" }, { fr: ["Conception de pages", ""], en: ["Page design", ""], level: "intermediate" }],
    languages: [{ fr: ["Français", ""], en: ["French", ""], level: "native" }, { fr: ["Anglais", ""], en: ["English", ""], level: "fluent" }],
    links: [{ fr: ["Mon site", ""], en: ["My website", ""], url: "https://www.example.org" }],
  };
  for (const [id, list] of Object.entries(rowsOf)) {
    for (const r of list) {
      const [from, to = ""] = (r.period ?? "").split("/");
      await data.addRow(ctx, sections.sectionOf(id), { tr: { fr: { title: r.fr[0], text: r.fr[1] }, en: { title: r.en[0], text: r.en[1] } }, org: r.org ?? "", place: "", period: r.period ? { from, to } : null, level: r.level ?? "", url: r.url ?? "" });
    }
  }
};
const ME = { name: "Camille Exemple", title_fr: "Développeuse web", place: "Bruxelles", email: "camille@example.test", phone: "+44 7700 900123", profile: "https://www.example.org/camille-exemple" };
const withIdentity = async (extra = {}, opts = {}) => {
  const ctx = ctxFor(opts);
  await act(ctx, "seedExample");
  const r = await act(ctx, "saveIdentity", { s: "experience", ...ME, ...extra });
  assert.equal(r.errors, undefined, JSON.stringify(r.errors));
  return ctx;
};

test("rétrocompatibilité : un CV rempli sans identité s'affiche exactement comme en 0.1.0 (même code, même titre, même script)", async () => {
  for (const lang of ["fr", "en"]) {
    const ctx = ctxFor({ locale: lang });
    await legacyExample(ctx);
    const r = await page(ctx);
    const old = golden(lang);
    assert.equal(r.title, old.title);
    assert.deepEqual(r.scripts, old.scripts);
    assert.equal(as010(r.blocks[0].html), as010(old.html), `${lang} : le code de la page n'a pas bougé`);
  }
  // Des coordonnées écrites mais « Masquées » (le départ), sans nom ni métier ni lieu : toujours le même code.
  const ctx = ctxFor();
  await legacyExample(ctx);
  await act(ctx, "saveIdentity", { s: "experience", email: "camille@example.test", phone: "+44 7700 900123" });
  assert.equal(as010((await page(ctx)).blocks[0].html), as010(golden("fr").html));
});

test("identité : « Nom, métier » fait le titre de la page ; le nom seul, le métier seul ; la langue de la personne qui visite d'abord", async () => {
  const ctx = await withIdentity({ title_en: "Web developer" });
  assert.equal((await page(ctx)).title, "Camille Exemple, Développeuse web");
  const en = ctxFor({ locale: "en" });
  await act(en, "seedExample");
  await act(en, "saveIdentity", { s: "experience", name: "Camille Exemple", title_fr: "Développeuse web", title_en: "Web developer" });
  assert.equal((await page(en)).title, "Camille Exemple, Web developer");
  const nameOnly = ctxFor();
  await act(nameOnly, "seedExample");
  await act(nameOnly, "saveIdentity", { s: "experience", name: "Camille Exemple" });
  assert.equal((await page(nameOnly)).title, "Camille Exemple");
  const jobOnly = ctxFor();
  await act(jobOnly, "seedExample");
  await act(jobOnly, "saveIdentity", { s: "experience", title_fr: "Développeuse web" });
  assert.equal((await page(jobOnly)).title, "Développeuse web");
});

test("en-tête : le lieu est sur la page et dans le PDF ; une coordonnée « Sur la page et le PDF » est imprimée, « Sur la page seulement » porte la classe non imprimée, « Masqué » est absente", async () => {
  const ctx = await withIdentity({ emailState: "both", phoneState: "page", profileState: "hidden" });
  const out = await html(ctx);
  const items = [...out.matchAll(/<li class="cv-id-item([^"]*)">(.*?)<\/li>/g)].map((m) => ({ cls: m[1].trim(), text: decoded(m[2]) }));
  assert.deepEqual(items.map((i) => i.cls), ["", "", "cv-noprint"], "lieu et courriel imprimés, téléphone non imprimé, profil absent");
  assert.match(items[0].text, /^Bruxelles$/);
  assert.match(items[1].text, /^<a href="mailto:camille@example\.test">camille@example\.test<\/a>$/);
  assert.match(items[2].text, /^<a href="tel:\+447700900123">\+44 7700 900123<\/a>$/);
  assert.doesNotMatch(decoded(out), /camille-exemple/, "profil masqué : son adresse n'est pas dans le code");
  const css = out.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(css, /@media print\{\.cv-noprint\{display:none!important\}/, "la feuille d'impression cache la classe");
  assert.ok(out.indexOf('class="cv-id"') < out.indexOf("data-cv-print hidden") && out.indexOf("data-cv-print hidden") < out.indexOf("<section"), "l'en-tête suit le titre du cœur, puis le bouton, puis la première liste");
  assert.doesNotMatch(out, /<h1|<title/i, "le titre reste celui du cœur");
});

test("coordonnées : « Masqué » est le départ ; masquées, elles ne sont écrites nulle part dans le code de la page, ni en clair ni en références de caractères", async () => {
  const ctx = await withIdentity();   // aucun état donné
  const stored = rows(ctx, "cv_identity")[0];
  assert.deepEqual([stored.emailState, stored.phoneState, stored.profileState], ["hidden", "hidden", "hidden"]);
  const r = await page(ctx);
  const everything = JSON.stringify({ ...r, blocks: r.blocks.map((b) => ({ ...b, html: b.html.slice(b.html.indexOf("</style>")) })) });   // the stylesheet has its own « @media »
  for (const secret of ["camille@example.test", "example.test", "7700", "7700 900", "camille-exemple", "mailto", "tel:", "@"]) {
    assert.ok(!everything.includes(secret) && !decoded(everything).includes(secret), `« ${secret} » n'apparaît pas`);
  }
  assert.match(decoded(r.blocks[0].html), /<ul class="cv-id"><li class="cv-id-item">Bruxelles<\/li><\/ul>/, "seul le lieu est écrit");
  // Sans lieu non plus : pas d'en-tête du tout.
  const bare = await withIdentity({ place: "" });
  assert.doesNotMatch(await html(bare), /cv-id/);
  assert.equal((await page(bare)).title, "Camille Exemple, Développeuse web");
});

test("courriel : jamais écrit en clair dans le code (références de caractères), écrit une seule fois, lu comme un lien mailto par le navigateur", async () => {
  const ctx = await withIdentity({ emailState: "both" });
  const whole = await html(ctx);
  const out = whole.slice(whole.indexOf("</style>"));   // the stylesheet has its own « @media »
  assert.ok(!out.includes("camille@example.test") && !out.includes("@") && !out.includes("mailto:"), "ni l'adresse, ni « @ », ni « mailto: » en clair");
  assert.ok(!/example\.test/.test(out), "pas même le domaine");
  assert.equal(decoded(out).split("camille@example.test").length - 1, 2, "une fois dans l'adresse du lien, une fois dans son texte, nulle part ailleurs");
  assert.match(decoded(out), /<a href="mailto:camille@example\.test">camille@example\.test<\/a>/);
  assert.doesNotMatch(out, /data-[a-z-]*(mail|contact)|<script|application\/ld\+json/i, "aucune copie dans un attribut, un script ou des données structurées");
});

test("coordonnées : une valeur hostile ou mal formée est refusée sous son champ avec un exemple ; rien n'est enregistré par erreur", async () => {
  const ctx = ctxFor();
  const evil = `<img src=x onerror=alert(1)>"'<script>alert(2)</script>`;
  let r = await act(ctx, "saveIdentity", { s: "experience", name: "Camille", email: `x@y.test"><script>`, phone: "12", profile: "javascript:alert(3)" });
  assert.deepEqual(Object.keys(r.errors).sort(), ["email", "phone", "profile"]);
  assert.match(r.errors.phone, /6 à 15 chiffres/);
  assert.match(r.errors.email, /camille@example\.test/);
  assert.match(r.errors.phone, /\+44 7700 900123/);
  assert.match(r.errors.profile, /https:\/\/www\.exemple\.org/);
  r = await act(ctx, "saveIdentity", { s: "experience", name: "x".repeat(81), title_fr: "y".repeat(81), place: "z".repeat(121) });
  assert.deepEqual(Object.keys(r.errors).sort(), ["name", "place", "title_fr"]);
  assert.match(r.errors.name, /80 caractères au plus\. Vous en avez écrit 81/);
  assert.equal(rows(ctx, "cv_identity").length, 0);
  // Le nom, le métier et le lieu sont du texte : échappés partout (page, titre du document), jamais du code.
  const out = await withIdentity({ name: evil, title_fr: evil, place: evil, emailState: "both", phoneState: "both", profileState: "both" });
  const p = await page(out);
  assert.doesNotMatch(p.blocks[0].html.replace(/data-cv-print-title="[^"]*"/, ""), /<img|<script|<[^>]*\sonerror=/i);
  assert.match(p.blocks[0].html, /data-cv-print-title="[^"<>]*&lt;img src=x onerror=alert\(1\)&gt;[^"<>]*"/);
  assert.match(p.blocks[0].html, /<li class="cv-id-item">&lt;img src=x/);
  assert.equal(p.title, `${evil.slice(0, 80)}, ${evil.slice(0, 80)}`.replace(/\s+/g, " "), "le titre est du texte (le cœur l'échappe), borné à 80 caractères par partie");
  // Une fiche abîmée dans le stockage ne fait pas planter la page et ne laisse rien passer.
  const broken = ctxFor();
  await act(broken, "seedExample");
  await broken.api.store.add("cv_identity", { name: null, tr: { "<x>": { title: "t" }, fr: { title: "Métier" } }, email: "pas un courriel", emailState: "both", phone: "<b>", phoneState: "both", profile: "javascript:1", profileState: "both" });
  assert.equal((await page(broken)).title, "Métier");
  assert.doesNotMatch(await html(broken), /cv-id|pas un courriel|javascript/);
});

test("titre du document imprimé : la page le porte, le script le pose sur « beforeprint » et le remet sur « afterprint » (sans script en ligne)", async () => {
  const ctx = await withIdentity({ emailState: "both" });
  await asSite(ctx);
  const r = await page(ctx);
  assert.deepEqual(r.scripts, ["cv.js"]);
  assert.match(r.blocks[0].html, /<div class="cv" data-cv data-cv-print-title="Camille Exemple, Développeuse web">/);
  assert.doesNotMatch(r.blocks[0].html, /<script|\son[a-z]+=/i);
  // Le script, exécuté comme le navigateur le fait : un document minimal, deux événements.
  const run = (printTitle) => {
    const listeners = {};
    const attrs = { "data-cv-print-title": printTitle };
    const document = {
      title: "Camille Exemple, Développeuse web · Mon site",
      querySelector: (sel) => (sel === "[data-cv]" ? { getAttribute: (n) => attrs[n] ?? null } : null),
    };
    const window = { addEventListener: (name, fn) => { (listeners[name] ??= []).push(fn); } };
    vm.runInNewContext(fs.readFileSync(`${DIR}/scripts/cv.js`, "utf8"), { document, window });
    return { document, fire: (name) => (listeners[name] ?? []).forEach((f) => f()) };
  };
  const t = run("Camille Exemple, Développeuse web");
  t.fire("beforeprint");
  assert.equal(t.document.title, "Camille Exemple, Développeuse web", "pendant l'impression : sans le nom du site");
  t.fire("afterprint");
  assert.equal(t.document.title, "Camille Exemple, Développeuse web · Mon site", "remis après");
  t.fire("beforeprint"); t.fire("beforeprint"); t.fire("afterprint");
  assert.equal(t.document.title, "Camille Exemple, Développeuse web · Mon site", "deux beforeprint de suite ne perdent pas le titre d'origine");
  // Sans identité : rien n'est écouté, le titre ne bouge jamais (comme en 0.1.0).
  const none = run(null);
  none.fire("beforeprint");
  assert.equal(none.document.title, "Camille Exemple, Développeuse web · Mon site");
  const plain = ctxFor();
  await act(plain, "seedExample");
  assert.doesNotMatch(await html(plain), /data-cv-print-title/);
});

test("carte « Identité » : un seul bouton, le chemin court est de deux champs, le reste est replié ; une ligne de résumé une fois remplie", async () => {
  const ctx = ctxFor();
  let blocks = await panel(ctx, { s: "experience" });
  assert.equal(blocks.filter((b) => b.type === "markdown" && !/vide|empty/i.test(b.text)).length, 0, "rien à résumer : aucune phrase");
  let link = blocks.find((b) => b.type === "links" && b.items[0].href.includes("identity=1"));
  assert.equal(link.items[0].label, "Ajouter mon nom et mon métier");
  assert.equal(link.items[0].presentation, "dialog");
  const form = (await panel(ctx, { s: "experience", identity: "1" })).find((b) => b.type === "adminForm" && b.action === "saveIdentity");
  assert.equal(form.presentation, "dialog");
  assert.equal(form.submitLabel, "Enregistrer mon identité");
  assert.deepEqual(form.fields.filter((f) => f.kind !== "hidden" && !f.folded).map((f) => f.name), ["name", "title_fr", "summary_fr"], "nom, métier, résumé : 3 champs visibles (5 au plus)");
  assert.deepEqual(form.fields.filter((f) => f.folded).map((f) => f.name), ["title_en", "summary_en", "place", "email", "emailState", "phone", "phoneState", "profile", "profileState", "printStyle"]);
  const ps = form.fields.find((f) => f.name === "printStyle");
  assert.deepEqual(ps.options.map((o) => o.label), ["Sobre", "Skin du site"]);
  assert.equal(ps.value, "sober", "a new résumé starts plain");
  for (const f of form.fields.filter((x) => x.kind === "segmented" && x.name !== "printStyle")) {
    assert.deepEqual(f.options.map((o) => o.label), ["Sur la page et le PDF", "Sur la page seulement", "Masqué"]);
    assert.equal(f.value, "hidden", "« Masqué » au départ");
  }
  for (const f of form.fields.filter((x) => x.kind !== "hidden" && x.kind !== "segmented" && !x.name.endsWith("_en"))) assert.ok(f.example, `${f.name} a un exemple`);
  assert.equal(form.fields.some((f) => f.kind === "secret" || f.kind === "password"), false);
  // Une fois remplie : une ligne de résumé et un seul bouton « Modifier ».
  await act(ctx, "save", { s: "experience", title_fr: "Poste", org: "Atelier Exemple" });
  await act(ctx, "saveIdentity", { s: "experience", ...ME, emailState: "both", phoneState: "page" });
  blocks = await panel(ctx, { s: "experience" });
  const md = blocks.filter((b) => b.type === "markdown");
  assert.equal(md.length, 1);
  assert.equal(md[0].text, "Camille Exemple, Développeuse web · Bruxelles · Courriel \\(sur la page et le PDF\\) · Téléphone \\(sur la page seulement\\) · Profil en ligne \\(masqué\\)");
  link = blocks.filter((b) => b.type === "links" && b.items[0].href.includes("identity=1"));
  assert.equal(link.length, 1);
  assert.equal(link[0].items[0].label, "Modifier mon identité");
  assert.doesNotMatch(JSON.stringify(blocks.filter((b) => b.type === "markdown" || b.type === "links")), /example\.test|7700/, "le résumé ne répète pas les coordonnées");
  // Le formulaire rouvert montre ce qui est enregistré ; vider tous les champs revient à « aucune identité ».
  const reopened = (await panel(ctx, { s: "experience", identity: "1" })).find((b) => b.action === "saveIdentity");
  assert.equal(reopened.fields.find((f) => f.name === "email").value, "camille@example.test");
  assert.equal(reopened.fields.find((f) => f.name === "emailState").value, "both");
  assert.equal((await act(ctx, "saveIdentity", { s: "experience" })).ok, "Enregistré.");
  // Nothing of the identity is left; only the choice of the print style may stay on the sheet.
  assert.doesNotMatch(JSON.stringify(rows(ctx, "cv_identity")), /camille|example\.test|7700|Bruxelles/i);
  assert.equal(JSON.stringify(await page(ctx)).includes("camille@example.test"), false);
});

test("carte « Identité » : un résumé avec du Markdown hostile reste du texte", async () => {
  const ctx = ctxFor();
  await act(ctx, "saveIdentity", { s: "experience", name: "[clic](javascript:alert(1)) **gras** <b>", title_fr: "- liste" });
  const md = (await panel(ctx, { s: "experience" })).filter((b) => b.type === "markdown").at(-1).text;
  assert.doesNotMatch(md.replace(/\\./g, ""), /[\[\]()*<>]/, "chaque signe de Markdown est neutralisé par une barre oblique");
  assert.match(md, /\\\[clic\\\]\\\(javascript:alert\\\(1\\\)\\\)/);
});

test("assistant IA : l'identité et les coordonnées ne passent jamais par les outils (ni lues, ni écrites)", async () => {
  const ctx = mcpCtx();
  await act(ctx, "saveIdentity", { s: "experience", ...ME, emailState: "both", phoneState: "both", profileState: "both" });
  await act(ctx, "save", { s: "experience", title_fr: "Poste", org: "Atelier Exemple" });
  const read = JSON.stringify(await tool(ctx, "cv_read"));
  for (const secret of ["Camille", "Exemple", "Développeuse", "Bruxelles", "camille@", "example.test", "7700", "camille-exemple", "identity"]) {
    if (secret === "Exemple") continue;   // « Atelier Exemple » est une entreprise du CV, pas l'identité
    assert.ok(!read.includes(secret), `cv_read ne renvoie pas « ${secret} »`);
  }
  assert.deepEqual(manifest.mcp.map((t) => t.name), ["cv_read", "cv_row_add", "cv_row_update", "cv_row_move", "cv_row_remove"], "aucun outil d'identité");
  for (const t of manifest.mcp) assert.doesNotMatch(JSON.stringify(t.input), /"(name|email|phone|profile|headline)"/, `${t.name} n'a pas d'argument d'identité`);
  // Une écriture d'assistant ne touche pas à la fiche.
  const before = JSON.stringify(rows(ctx, "cv_identity"));
  await tool(ctx, "cv_row_add", { section: "skills", title: "Accessibilité" }, ALL);
  assert.equal(JSON.stringify(rows(ctx, "cv_identity")), before);
});

test("sauvegarde lisible : l'identité y est, coordonnées et états compris (c'est la sauvegarde de la personne)", async () => {
  const ctx = ctxFor();
  const empty = (await def.backup.readable(ctx)).find((f) => f.path === "identity.csv").content.split("\r\n");
  assert.equal(empty[1], "", "pas de fiche : seulement les titres de colonnes");
  await act(ctx, "saveIdentity", { s: "experience", ...ME, title_en: "Web developer", emailState: "both", phoneState: "page" });
  const csv = (await def.backup.readable(ctx)).find((f) => f.path === "identity.csv").content;
  assert.ok(csv.startsWith("﻿"));
  const [head, line] = csv.slice(1).split("\r\n");
  assert.equal(head, "name,title_fr,title_en,place,email,email_state,phone,phone_state,profile,profile_state,summary_fr,summary_en");
  assert.equal(line, `Camille Exemple,Développeuse web,Web developer,Bruxelles,camille@example.test,both,'+44 7700 900123,page,https://www.example.org/camille-exemple,hidden,,`);
});

test("textes de l'identité : FR et EN, courts, sans deux-points ni point d'exclamation, états dits comme demandé", () => {
  const keys = ["helpIdentity", "helpState", "identityTitle", "identityAdd", "identityEdit", "identitySave", "fieldName", "exampleName", "fieldHeadline", "exampleHeadline", "fieldEmail", "exampleEmail", "fieldPhone", "examplePhone", "fieldProfile", "profileLabel", "stateEmail", "statePhone", "stateProfile", "stateBoth", "statePage", "stateHidden", "errEmail", "errPhone"];
  for (const k of keys) {
    assert.ok(messages("fr")[k] && messages("en")[k], k);
    for (const lang of ["fr", "en"]) { const t = messages(lang)[k]; assert.ok((k.startsWith("err") || k.startsWith("help") || t.length <= 60) && !/!/.test(t) && t.split(/\s+/).length <= 20, `${lang} ${k}`); if (!k.startsWith("example")) assert.ok(!/:/.test(t), `${lang} ${k}: pas de deux-points`); }
  }
  assert.deepEqual(["stateBoth", "statePage", "stateHidden"].map((k) => messages("fr")[k]), ["Sur la page et le PDF", "Sur la page seulement", "Masqué"]);
  assert.deepEqual(["stateBoth", "statePage", "stateHidden"].map((k) => messages("en")[k]), ["On the page and the PDF", "On the page only", "Hidden"]);
});

// ── Le résumé (l'accroche sous l'en-tête) ────────────────────────────────────────────────

const SUMMARY_FR = "Développeuse web, je conçois des sites rapides et accessibles pour des associations.";

test("résumé : un champ de texte visible à côté du nom et du métier, avec exemple et aide ; une langue de plus est repliée", async () => {
  const ctx = ctxFor();
  const form = (await panel(ctx, { s: "experience", identity: "1" })).find((b) => b.action === "saveIdentity");
  const field = form.fields.find((f) => f.name === "summary_fr");
  assert.equal(field.kind, "textarea");
  assert.equal(field.label, "Résumé");
  assert.ok(!field.folded, "visible : c'est l'accroche");
  assert.ok(field.example && field.help, "un exemple concret et une aide");
  assert.equal(form.fields.find((f) => f.name === "summary_en").folded, true);
  assert.equal(form.fields.filter((f) => f.kind !== "hidden" && !f.folded).length <= 5, true, "R4");
});

test("résumé : écrit sous l'en-tête, sans titre de section, sur la page ET dans la vue d'impression", async () => {
  const ctx = await withIdentity({ summary_fr: SUMMARY_FR, summary_en: "Web developer.", emailState: "both" });
  const h = await html(ctx);
  assert.match(h, new RegExp(`<p class="cv-summary">${SUMMARY_FR.replace(/[.]/g, "\\.")}</p>`));
  assert.ok(h.indexOf('<ul class="cv-id">') < h.indexOf('<p class="cv-summary"') && h.indexOf('<p class="cv-summary"') < h.indexOf('<section class="cv-section"'), "après l'en-tête, avant la première liste");
  assert.match(h, /<h2 class="cv-sr">Résumé<\/h2><p class="cv-summary">/, "un titre « Résumé » réservé aux lecteurs d'écran et aux logiciels de tri, juste avant");
  assert.ok(h.indexOf('<h2 class="cv-sr">') < h.indexOf('<section class="cv-section"'), "hiérarchie continue : h1 du cœur, puis h2");
  const hidden = h.match(/<style>([\s\S]*?)<\/style>/)[1].match(/\.cv-sr\{([^}]*)\}/)[1];
  assert.match(hidden, /clip/);
  assert.doesNotMatch(hidden, /display:none|visibility:hidden/, "masqué à l'œil, pas au lecteur d'écran");
  assert.doesNotMatch(h.match(/<style>([\s\S]*?)<\/style>/)[1].slice(h.indexOf("@media print")), /cv-sr[^}]*(display|position:static)/, "l'impression ne le fait pas apparaître");
  const enSeed = ctxFor({ locale: "en" });
  await act(enSeed, "seedExample");
  assert.match(await html(enSeed), /<h2 class="cv-sr">Summary<\/h2>/);
  // La feuille d'impression ne masque pas le résumé : aucune règle d'impression ne le cache, et il garde son bloc entier.
  const sheet = h.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(sheet, /\.cv-summary\{[^}]*break-inside:avoid/);
  assert.doesNotMatch(sheet.slice(sheet.indexOf("@media print")), /cv-summary\{[^}]*display:none/);
  assert.doesNotMatch(h, /cv-noprint[^>]*>\s*<p class="cv-summary"/);
  // La langue de la personne qui visite d'abord, puis celle du site.
  const en = ctxFor({ locale: "en" });
  await act(en, "seedExample");
  await act(en, "saveIdentity", { s: "experience", summary_fr: SUMMARY_FR, summary_en: "Web developer." });
  assert.match(await html(en), /<p class="cv-summary">Web developer\.<\/p>/);
  const fallback = ctxFor({ locale: "en" });
  await act(fallback, "seedExample");
  await act(fallback, "saveIdentity", { s: "experience", summary_fr: SUMMARY_FR });
  assert.match(await html(fallback), /<p class="cv-summary" lang="fr">Développeuse/, "repli dans une autre langue : `lang` le dit");
  // Un résumé sans nom ni métier s'écrit quand même ; le titre ne change pas.
  const alone = ctxFor();
  await act(alone, "seedExample");
  await act(alone, "saveIdentity", { s: "experience", summary_fr: SUMMARY_FR });
  assert.match(await html(alone), /class="cv-summary"/);
  assert.equal((await page(alone)).title, "CV", "le titre reste celui du site");
});

test("résumé vide : rien n'est écrit, le CV s'affiche exactement comme en 0.1.0", async () => {
  const ctx = await withIdentity({ summary_fr: "   ", summary_en: "" });
  assert.doesNotMatch(await html(ctx), /cv-summary/);
  const plain = ctxFor();
  await legacyExample(plain);
  await act(plain, "saveIdentity", { s: "experience", summary_fr: "" });
  assert.equal(rows(plain, "cv_identity").length, 0, "rien à garder : la fiche est retirée");
  assert.equal(as010((await page(plain)).blocks[0].html), as010(golden("fr").html));
});

test("résumé : 400 caractères au plus, l'erreur est sous le champ avec le nombre, la saisie est gardée", async () => {
  const ctx = ctxFor();
  const ok = await act(ctx, "saveIdentity", { s: "experience", summary_fr: "y".repeat(400) });
  assert.equal(ok.errors, undefined, "la limite exacte est acceptée");
  const r = await act(ctx, "saveIdentity", { s: "experience", name: "Camille", summary_fr: "z".repeat(401), summary_en: "w".repeat(450) });
  assert.deepEqual(Object.keys(r.errors).sort(), ["summary_en", "summary_fr"]);
  assert.equal(r.errors.summary_fr, "Écrivez 400 caractères au plus. Vous en avez écrit 401.");
  assert.match(r.errors.summary_en, /Vous en avez écrit 450/);
  assert.equal(rows(ctx, "cv_identity")[0].summary.fr, "y".repeat(400), "rien n'est enregistré par erreur");
});

test("résumé : un texte hostile reste du texte ; un saut de ligne devient une espace", async () => {
  const ctx = await withIdentity({ summary_fr: `<img src=x onerror=alert(1)> "a" & <script>x</script>\n\n- puce` });
  const h = await html(ctx);
  assert.doesNotMatch(h, /<img|<script/i);
  assert.match(h, /<p class="cv-summary">&lt;img src=x onerror=alert\(1\)&gt; &quot;a&quot; &amp; &lt;script&gt;x&lt;\/script&gt; - puce<\/p>/);
  const broken = ctxFor();
  await act(broken, "seedExample");
  await broken.api.store.add("cv_identity", { summary: { fr: "<b>ok</b>", "<x>": "non", en: 12, de: "x".repeat(900) } });
  const h2 = await html(broken);
  assert.match(h2, /<p class="cv-summary">&lt;b&gt;ok&lt;\/b&gt;<\/p>/);
  assert.doesNotMatch(h2, /cv-summary">[^<]*(non|xxxx)/);
});

test("résumé : l'assistant IA le lit (courriels et numéros masqués), il n'a aucun moyen de l'écrire", async () => {
  const ctx = mcpCtx();
  assert.equal("summary" in (await tool(ctx, "cv_read")), false, "sans résumé : aucune clé");
  await act(ctx, "saveIdentity", { s: "experience", name: "Camille", summary_fr: `${SUMMARY_FR} Écrivez à camille@example.test ou au +44 7700 900123.` });
  const read = await tool(ctx, "cv_read");
  assert.match(read.summary.fr, /^Développeuse web, je conçois/);
  assert.doesNotMatch(JSON.stringify(read), /example\.test|7700|Camille/);
  assert.deepEqual(Object.keys(await tool(ctx, "cv_read", { section: "skills" })).sort(), ["languages", "sections", "summary"]);
  const summaryOf = () => JSON.stringify(rows(ctx, "cv_identity").map((r) => r.summary));
  const before = summaryOf();
  await tool(ctx, "cv_row_add", { section: "skills", title: "Accessibilité" }, ALL);
  assert.equal(summaryOf(), before, "une écriture d'assistant ne touche pas au résumé");
  assert.equal(manifest.mcp.some((t) => /summary/.test(JSON.stringify(t.input))), false, "aucun argument de résumé");
});

test("résumé : la ligne de la carte le mentionne, la sauvegarde lisible le garde par langue", async () => {
  const ctx = ctxFor();
  await act(ctx, "saveIdentity", { s: "experience", summary_fr: SUMMARY_FR });
  const blocks = await panel(ctx, { s: "experience" });
  assert.equal(blocks.filter((b) => b.type === "markdown").at(-1).text, "Résumé");
  const link = blocks.find((b) => b.type === "links" && b.items[0].href.includes("identity=1"));
  assert.equal(link.items[0].label, "Modifier mon identité");
  await act(ctx, "saveIdentity", { s: "experience", name: "Camille", summary_fr: SUMMARY_FR, summary_en: "Web, \"developer\"" });
  const csv = (await def.backup.readable(ctx)).find((f) => f.path === "identity.csv").content;
  const [head, line] = csv.slice(1).split("\r\n");
  assert.ok(head.endsWith(",summary_fr,summary_en"));
  assert.ok(line.endsWith(`,hidden,"${SUMMARY_FR}","Web, ""developer"""`), line);
  // Seul un résumé : la fiche existe, la sauvegarde la contient.
  const alone = ctxFor();
  await act(alone, "saveIdentity", { s: "experience", summary_fr: SUMMARY_FR });
  assert.equal(rows(alone, "cv_identity").length, 1);
  assert.match((await def.backup.readable(alone)).find((f) => f.path === "identity.csv").content, /Développeuse web, je conçois/);
});

test("textes du résumé : FR et EN, courts, sans deux-points dans les libellés ni point d'exclamation", () => {
  for (const k of ["fieldSummary", "exampleSummary", "helpSummary"]) {
    for (const lang of ["fr", "en"]) {
      const t = messages(lang)[k];
      assert.ok(t && !/!/.test(t) && t.split(/\s+/).length <= 20, `${lang} ${k}`);
      if (k === "fieldSummary") assert.ok(t.length <= 60 && !/:/.test(t), `${lang} ${k}`);
    }
  }
  assert.deepEqual([messages("fr").fieldSummary, messages("en").fieldSummary], ["Résumé", "Summary"]);
});

// ── Les réalisations en puces (une ligne qui commence par « - ») ─────────────────────────

/** A shown job with this text, then the markup of the page. */
const pageWith = async (text, opts = {}) => {
  const ctx = ctxFor(opts);
  const r = await act(ctx, "save", { s: "experience", title_fr: "Poste", org: "Atelier Exemple", text_fr: text });
  assert.equal(r.errors, undefined, JSON.stringify(r.errors));
  return { ctx, h: await html(ctx) };
};
const textBlock = (h) => h.match(/<div class="cv-text"[^>]*>([\s\S]*?)<\/div>/)[1];

test("puces : une ligne qui commence par « - » ou « • » devient un élément de liste", async () => {
  const { h } = await pageWith("- Refonte de 12 pages : temps de chargement divisé par deux en 3 mois.\n• Formation de 8 bénévoles en 2 ateliers.\n-   Suivi de 40 tickets par mois.");
  assert.equal(textBlock(h), '<ul class="cv-bullets"><li>Refonte de 12 pages : temps de chargement divisé par deux en 3 mois.</li><li>Formation de 8 bénévoles en 2 ateliers.</li><li>Suivi de 40 tickets par mois.</li></ul>');
});

test("puces : les autres lignes restent des paragraphes, avant, après et entre deux listes", async () => {
  const { h } = await pageWith("Responsable du site.\nEn lien avec l'équipe.\n\n- Premier résultat : 20 % en 2 mois.\n\n- Deuxième résultat : 5 projets en 1 an.\nEt pour finir, un mot.\n\nDernier paragraphe.\n- Une puce de plus.");
  assert.equal(textBlock(h),
    "<p>Responsable du site.<br>En lien avec l&#39;équipe.</p>"
    + '<ul class="cv-bullets"><li>Premier résultat : 20 % en 2 mois.</li><li>Deuxième résultat : 5 projets en 1 an.</li></ul>'
    + "<p>Et pour finir, un mot.</p><p>Dernier paragraphe.</p>"
    + '<ul class="cv-bullets"><li>Une puce de plus.</li></ul>');
});

test("puces : un texte sans « - » en début de ligne est rendu exactement comme avant (tirets au milieu, nombres négatifs, tiret collé)", async () => {
  const same = (text) => text.split(/\n{2,}/).map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")}</p>`).join("");
  for (const text of ["Création de sites - accessibles - rapides.", "Première ligne.\nSeconde ligne.\n\nTroisième.", "-5 % de coûts\n--- séparateur ---\n–  tiret demi-cadratin", "Une seule phrase.", "a & b < c"]) {
    const { h } = await pageWith(text);
    assert.equal(textBlock(h), same(text), text);
    assert.doesNotMatch(h, /cv-bullets/, "ni liste, ni feuille de style de puces");
  }
});

test("puces : le texte d'une puce est du texte, jamais du code (échappement)", async () => {
  const evil = `<img src=x onerror=alert(1)>`;
  const { h } = await pageWith(`- ${evil}\n- "a" & <script>x</script>\n• <b>gras</b>`);
  assert.doesNotMatch(h, /<img|<script|<b>/i);
  assert.match(textBlock(h), /<li>&lt;img src=x onerror=alert\(1\)&gt;<\/li><li>&quot;a&quot; &amp; &lt;script&gt;x&lt;\/script&gt;<\/li><li>&lt;b&gt;gras&lt;\/b&gt;<\/li>/);
  // Une ligne abîmée venue du stockage (sauvegarde ancienne) passe par la même fonction.
  const ctx = ctxFor();
  await ctx.api.store.add("cv_experience", { s: "experience", pos: 1, tr: { fr: { title: "Poste", text: `- ${evil}` } } });
  assert.doesNotMatch(await html(ctx), /<img/i);
});

test("puces : la feuille de style n'est ajoutée qu'avec des puces ; l'impression garde chaque puce entière", async () => {
  const { h } = await pageWith("- Une puce : 3 résultats en 2 mois.");
  const sheet = h.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(sheet, /\.cv-bullets li\{[^}]*break-inside:avoid/);
  assert.match(sheet, /\.cv-bullets\{[^}]*padding-inline-start:1\.3rem[^}]*list-style:disc/, "marge à gauche : le point n'est pas coupé");
  assert.ok(sheet.indexOf(".cv-bullets") > sheet.indexOf("@media print"), "ajoutée après la feuille de base");
  const plain = await pageWith("Sans puce.");
  assert.doesNotMatch(plain.h, /cv-bullets/);
  // La puce suit le texte de la ligne : lu dans l'ordre par un lecteur d'écran et par un logiciel de tri (une liste, pas un tableau).
  assert.match(h, /<li class="cv-item">[\s\S]*<div class="cv-text"><ul class="cv-bullets"><li>Une puce/);
});

test("puces : la langue de la personne qui visite d'abord, les puces dans chaque langue", async () => {
  const ctx = ctxFor({ locale: "en" });
  await act(ctx, "save", { s: "experience", title_fr: "Poste", title_en: "Job", text_fr: "- Refonte de 12 pages en 3 mois.", text_en: "- Rebuilt 12 pages in 3 months." });
  assert.match(await html(ctx), /<ul class="cv-bullets"><li>Rebuilt 12 pages in 3 months\.<\/li><\/ul>/);
});

test("puces : l'éditeur donne l'aide (bulle) et un exemple concret sous le champ de description, replié ; la limite reste 1500", async () => {
  const ctx = ctxFor();
  const form = (await panel(ctx, { s: "experience", new: "1" })).find((b) => b.action === "save");
  for (const name of ["text_fr", "text_en"]) {
    const f = form.fields.find((x) => x.name === name);
    assert.equal(f.folded, true);
    assert.equal(f.help, "Une réalisation par ligne, commencez par « - ». Verbe, ce que vous avez fait, un chiffre, la période.");
    assert.match(f.example, /^- Refondu 12 pages d'un site d'association : temps de chargement divisé par deux en 3 mois\.$/);
  }
  const long = await act(ctx, "save", { s: "experience", title_fr: "Poste", text_fr: `- ${"y".repeat(1500)}` });
  assert.match(long.errors.text_fr, /1500 caractères au plus.*Vous en avez écrit 1502/);
  // L'aide d'une formation est la même : les puces servent aussi à une formation.
  const edu = (await panel(ctx, { s: "education", new: "1" })).find((b) => b.action === "save");
  assert.ok(edu.fields.find((x) => x.name === "text_fr").help);
});

test("puces : l'assistant IA les écrit et les lit par les mêmes règles que l'éditeur ; la ligne reste masquée", async () => {
  const ctx = mcpCtx();
  const text = "- Refonte de 12 pages : chargement divisé par deux en 3 mois.\n- Formation de 8 bénévoles.";
  const { id, shown } = await tool(ctx, "cv_row_add", { section: "experience", title: "Poste", text }, ALL);
  assert.equal(shown, false);
  assert.equal(rows(ctx, "cv_experience")[0].tr.fr.text, text);
  assert.equal((await tool(ctx, "cv_read", { section: "experience" })).sections[0].rows[0].texts.fr.text, text);
  await assert.rejects(tool(ctx, "cv_row_update", { id, text: "- Écrivez à camille@example.test" }, ALL), /e-mail address or a phone number/);
  await assert.rejects(tool(ctx, "cv_row_update", { id, text: `- ${"y".repeat(1500)}` }, ALL), /bad text/, "le schéma de l'outil borne le texte à 1500 caractères, comme l'éditeur");
  assert.match(manifest.mcp.find((t) => t.name === "cv_row_add").input.properties.text.description, /starting with "- " is a bullet/);
});

test("textes des puces : FR et EN à parité, phrases courtes", () => {
  for (const k of ["exampleText", "helpText"]) for (const lang of ["fr", "en"]) {
    const t = messages(lang)[k];
    assert.ok(t && !/!/.test(t), `${lang} ${k}`);
    for (const sentence of t.split(/(?<=\.)\s+/)) assert.ok(sentence.split(/\s+/).length <= 20, `${lang} ${k}: ${sentence}`);
  }
});

// ── L'exemple « Camille Exemple » : puces et résumé ──────────────────────────────────────

test("exemple : le premier poste a des puces avec un verbe d'action, un chiffre et une période ; un résumé d'exemple est écrit", async () => {
  for (const lang of ["fr", "en"]) {
    const ctx = ctxFor({ locale: lang });
    const r = await act(ctx, "seedExample");
    assert.equal(r.ok, lang === "fr" ? "Exemple ajouté." : "Example added.");
    const h = await html(ctx);
    const bullets = [...textBlock(h).matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1]);
    assert.ok(bullets.length >= 2 && bullets.length <= 3, `${lang} : 2 ou 3 puces`);
    for (const b of bullets) assert.match(b, /\d/, `${lang} : un chiffre dans « ${b} »`);
    assert.ok(bullets.some((b) => /\b\d+ (mois|semaines|ateliers|months|weeks|workshops)\b/.test(b)), `${lang} : une période`);
    assert.match(bullets[0], lang === "fr" ? /^Refondu 12 pages d&#39;un site d&#39;association : temps de chargement divisé par deux en 3 mois\.$/ : /^Rebuilt 12 pages/);
    assert.deepEqual(bullets.map((b) => b.split(" ")[0]), lang === "fr" ? ["Refondu", "Corrigé", "Formé"] : ["Rebuilt", "Fixed", "Trained"], "chaque puce commence par un verbe conjugué");
    assert.doesNotMatch(h.match(/<p class="cv-summary">(.*?)<\/p>/)[1], /^(Développeuse|Web developer)/i, "le résumé ne répète pas le métier du titre");
    assert.match(h, /<p class="cv-summary">/);
    const summary = h.match(/<p class="cv-summary">(.*?)<\/p>/)[1];
    assert.ok(summary.length <= 400);
    assert.doesNotMatch(summary, /Camille|@|\d{6}/, "le résumé d'exemple ne porte ni nom ni coordonnée");
    assert.deepEqual(Object.keys(rows(ctx, "cv_identity")[0].summary), ["fr", "en"], "une langue du site, un résumé");
    assert.equal(rows(ctx, "cv_identity")[0].name, "", "ni nom ni métier : à la personne de les écrire");
  }
  // Le deuxième poste reste un paragraphe : le mélange est dans l'exemple.
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  assert.match(await html(ctx), /<p>Première expérience en équipe\.<\/p>/);
});

test("exemple : jamais par-dessus un CV non vide, résumé compris", async () => {
  // Une ligne écrite : refusé, le résumé n'est pas touché.
  const ctx = ctxFor();
  await act(ctx, "save", { s: "skills", title_fr: "Accessibilité" });
  await act(ctx, "saveIdentity", { s: "experience", name: "Camille", summary_fr: "Mon résumé." });
  assert.match((await act(ctx, "seedExample")).error, /n'est pas vide/);
  assert.equal(rows(ctx, "cv_identity")[0].summary.fr, "Mon résumé.");
  assert.equal(exp(ctx).length, 0);
  // Listes vides mais un résumé déjà écrit : l'exemple s'ajoute, le résumé de la personne reste.
  const mine = ctxFor();
  await act(mine, "saveIdentity", { s: "experience", name: "Camille", title_fr: "Métier", summary_fr: "Mon résumé.", email: "camille@example.test", emailState: "both" });
  await act(mine, "seedExample");
  const [id] = rows(mine, "cv_identity");
  assert.deepEqual(id.summary, { fr: "Mon résumé." });
  assert.equal(id.name, "Camille");
  assert.equal(id.email, "camille@example.test");
  assert.equal(exp(mine).length, 2);
  // Listes vides, nom écrit, pas de résumé : le résumé d'exemple s'ajoute sans toucher au nom ni aux coordonnées.
  const named = ctxFor();
  await act(named, "saveIdentity", { s: "experience", name: "Camille", phone: "+44 7700 900123", phoneState: "page" });
  await act(named, "seedExample");
  const [n] = rows(named, "cv_identity");
  assert.equal(n.name, "Camille");
  assert.equal(n.phone, "+44 7700 900123");
  assert.equal(n.phoneState, "page");
  assert.ok(n.summary.fr);
});

test("exemple : l'assistant lit le résumé et les puces de l'exemple sans coordonnées", async () => {
  const ctx = mcpCtx();
  await act(ctx, "seedExample");
  const read = await tool(ctx, "cv_read");
  assert.match(read.summary.fr, /^Je conçois des sites/);
  assert.match(read.sections[0].rows[0].texts.fr.text, /^- Refondu 12 pages/);
});

test("un seul axe : quand le skin centre le titre de la page, la colonne et le bouton se centrent aussi ; sinon rien ne change ; l'impression garde la pleine largeur", async () => {
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  const out = await html(ctx);
  const screen = out.slice(0, out.indexOf("@media print"));
  assert.match(screen, /\.cv\[data-cv-axis=center\]\{margin-inline:auto\}/);
  assert.match(screen, /\.cv\[data-cv-axis=center\] \.cv-bar\{justify-content:center\}/);
  assert.match(screen, /\.cv-bar\{display:flex;justify-content:flex-end;/, "sans titre centré, le bouton reste où il était");
  assert.match(out.slice(out.indexOf("@media print"), out.indexOf("</style>")), /\.cv\[data-cv-axis=center\]\{margin-inline:0\}/, "impression : pas de marge automatique");
  assert.doesNotMatch(out, /data-skin-part/, "aucune pièce de skin n'est utilisée ou réécrite");
  const js = fs.readFileSync(`${DIR}/scripts/cv.js`, "utf8");
  assert.match(js, /textAlign === "center"[^;]*setAttribute\("data-cv-axis", "center"\)/);
});

// ── PR 5 : impression « Sobre » et compétences par catégorie ──────────────────────────────────────

const plainText = (h) => h.replace(/<style>[^]*?<\/style>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

test("impression sobre : un CV neuf la prend au départ ; polices du système, noir et un seul accent, virgules écrites dans le texte du PDF", async () => {
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  const out = await html(ctx);
  assert.match(out, /<div class="cv" data-cv data-print="sober">/);
  const sober = out.slice(out.indexOf(".cv-pr{display:none}"), out.indexOf("</style>"));
  assert.match(sober, /font-family:ui-sans-serif,system-ui/, "polices du système, rien à télécharger");
  assert.match(sober, /--v-accent:#1f3a5f/, "un seul accent, fixe");
  assert.doesNotMatch(sober, /url\(|@import|https?:/, "rien d'extérieur");
  // Le texte extrait du PDF : les compétences séparées par des virgules, les niveaux entre parenthèses.
  assert.match(plainText(out), /Accessibilité \(Avancé\), Conception de pages \(Intermédiaire\)/);
  assert.match(plainText(out), /Français \(Langue maternelle\), Anglais \(Courant\)/);
  assert.doesNotMatch(plainText(out), /\(Avancé\),\s*$/);
  // Review of the skins (T-020): the page title, the headings and the decoration of the skin are neutralised, so the plain print does not depend on the skin.
  assert.match(sober, /html:has\(\.cv\[data-print=sober\]\) h1\{[^}]*font-family:ui-sans-serif[^}]*text-transform:none!important[^}]*text-align:left!important/);
  assert.match(sober, /\.cv\[data-print=sober\] :is\(h2,h3,\.cv-group-title\)\{font-family:inherit!important;font-style:normal!important;text-transform:none!important\}/);
  assert.match(sober, /\.cv\[data-print=sober\] h3\{font-size:11pt!important;font-weight:700!important\}/);
  assert.match(sober, /html:has\(\.cv\[data-print=sober\]\) body\{min-height:0!important;height:auto!important\}/, "the height of the window of a skin does not add a blank page");
  assert.match(sober, /html:has\(\.cv\[data-print=sober\]\) next-route-announcer\{display:none!important\}/, "the hidden announcer of the router, placed at the bottom of the window, does not add a blank page");
  assert.match(sober, /\.cv\[data-print=sober\] h2\{font-size:12pt!important;font-weight:700!important;color:#1f3a5f!important\}/, "the accent of the headings does not come from the skin");
  assert.match(sober, /:is\(h2,h3,\.cv-group-title\)\{line-height:1\.3!important;letter-spacing:normal!important\}/, "the line height of a skin does not change the page breaks");
  assert.match(sober, /\[data-skin-region="content"\]\)\{padding:0!important;margin:0!important/, "the page is not pushed to the right by the padding of a skin");
  assert.match(sober, /\[data-skin-root\],\[data-skin-region="shell"\][^{]*\)::before[^{]*::after\{content:none!important/);
  assert.doesNotMatch(sober, /data-skin-part/, "no skin part is named by the module");
  // À l'écran les virgules et parenthèses sont cachées (le skin garde ses étiquettes) : seul `.cv-pr` est masqué.
  assert.match(out, /\.cv-pr\{display:none\}/);
});

test("impression : « Skin du site » rend la page de la 0.1.0 ; le choix tient quand on ajoute des lignes ; un CV déjà rempli garde son aspect sans rien choisir", async () => {
  // 1. Le choix « Skin du site » : aucun attribut, aucune règle sobre, aucune virgule.
  const site = ctxFor();
  await act(site, "seedExample");
  await act(site, "saveIdentity", { s: "experience", printStyle: "site" });
  const out = await html(site);
  assert.doesNotMatch(out, /data-print=|class="cv-pr"|cv-sep|#1f3a5f/);
  // 2. Le choix tient : une ligne ajoutée ensuite ne le change pas, un formulaire sans le champ non plus.
  await act(site, "save", { s: "skills", title_fr: "Écoute" });
  await act(site, "saveIdentity", { s: "experience", name: "Camille Exemple" });
  assert.doesNotMatch(await html(site), /data-print/);
  // 3. Un CV déjà rempli avant (pas de choix enregistré) : il garde son aspect, même après une ligne de plus.
  const old = ctxFor();
  await legacyExample(old);
  assert.doesNotMatch(await html(old), /data-print/, "rien n'a changé sans choix");
  await act(old, "save", { s: "skills", title_fr: "Écoute" });
  assert.doesNotMatch(await html(old), /data-print/, "une ligne de plus ne le fait pas basculer");
  // 4. Un CV neuf dont la première ligne vient de l'éditeur (pas de l'exemple) : sobre, et le reste.
  const fresh = ctxFor();
  await act(fresh, "save", { s: "experience", title_fr: "Poste", org: "Atelier Exemple" });
  await act(fresh, "save", { s: "skills", title_fr: "Écoute" });
  assert.match(await html(fresh), /data-print="sober"/);
  // 5. Une ligne ajoutée par un assistant sur un CV neuf compte comme l'éditeur.
  const bot = mcpCtx();
  await tool(bot, "cv_row_add", { section: "skills", title: "Accessibilité" }, ALL);
  assert.equal(rows(bot, "cv_identity")[0].printStyle, "sober");
});

test("compétences par catégorie : un bloc par catégorie dans l'ordre de la liste, sans catégorie le code reste celui de la 0.1.0, 40 caractères au plus", async () => {
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  await act(ctx, "saveIdentity", { s: "experience", printStyle: "site" });
  const base = await html(ctx);
  assert.doesNotMatch(base, /cv-group/, "sans catégorie : aucun bloc");
  await act(ctx, "save", { s: "skills", title_fr: "HTML", text_fr: "Langages" });
  await act(ctx, "save", { s: "skills", title_fr: "Git", text_fr: "Outils" });
  await act(ctx, "save", { s: "skills", title_fr: "CSS", text_fr: "Langages" });
  const out = await html(ctx);
  const names = [...out.matchAll(/<h3 class="cv-group-title">([^<]+)<\/h3>/g)].map((m) => m[1]);
  assert.deepEqual(names, ["Langages", "Outils"], "dans l'ordre de première apparition");
  // The skills of the example (no category) are in a block with no title, the others by category.
  assert.match(out, /<div class="cv-group"><ul class="cv-list cv-tags"><li class="cv-tag"><span>Accessibilité<\/span>/);
  assert.match(out, /<h3 class="cv-group-title">Langages<\/h3><ul class="cv-list cv-tags"><li class="cv-tag"><span>HTML<\/span><\/li><li class="cv-tag"><span>CSS<\/span><\/li><\/ul>/);
  // Plain print: « Langages : HTML, CSS » on one line.
  await act(ctx, "saveIdentity", { s: "experience", printStyle: "sober" });
  const flat = plainText(await html(ctx));
  assert.match(flat, /Langages : HTML, CSS/, flat.slice(flat.indexOf("Compétences"), flat.indexOf("Compétences") + 200));
  assert.match(flat, /Outils : Git/);
  // Limits and the editor form.
  const tooLong = await act(ctx, "save", { s: "skills", title_fr: "Rust", text_fr: "x".repeat(41) });
  assert.match(tooLong.errors.text_fr, /40/);
  const form = (await panel(ctx, { s: "skills", new: "1" })).find((b) => b.type === "adminForm");
  const field = form.fields.find((f) => f.name === "text_fr");
  assert.equal(field.folded, true, "la catégorie est une option, pas un champ du chemin court");
  assert.match(field.label, /^Catégorie/);
  assert.ok(field.example);
  assert.deepEqual(form.fields.filter((f) => f.kind !== "hidden" && !f.folded).map((f) => f.name), ["title_fr"], "chemin court inchangé");
  // The editor of another list has no category.
  const exp = (await panel(ctx, { s: "experience", new: "1" })).find((b) => b.type === "adminForm");
  assert.equal(exp.fields.some((f) => /^Catégorie/.test(f.label)), false);
});

test("compétences par catégorie : une modification par un assistant garde la catégorie ; la sauvegarde lisible la contient", async () => {
  const ctx = mcpCtx();
  await act(ctx, "save", { s: "skills", title_fr: "HTML", text_fr: "Langages" });
  const id = rows(ctx, "cv_skills")[0].id;
  await tool(ctx, "cv_row_update", { id, level: "advanced" }, ALL);
  assert.equal(rows(ctx, "cv_skills")[0].tr.fr.text, "Langages");
  const files = await def.backup.readable(ctx);
  assert.match(files.find((f) => f.path === "skills.csv").content, /Langages/);
});

test("0.2.1 : le texte n'est jamais contre le bord d'un panneau : retrait de 2 rem (1 rem sur téléphone), fond et trait propres, ligne de 52 signes, pastilles distinctes du fond ; l'impression n'a ni retrait ni cadre", async () => {
  const ctx = ctxFor();
  await act(ctx, "seedExample");
  const out = await html(ctx);
  const screen = out.slice(out.indexOf("<style>"), out.indexOf("@media print"));
  assert.match(screen, /\.cv-section\{margin:0 0 1\.5rem;padding:2rem;background:var\(--v-surface\);border:1px solid var\(--v-line\);border-radius:1rem\}/);
  assert.match(screen, /\.cv-text\{margin:\.45rem 0 0;max-width:52ch\}/);
  assert.match(screen, /\.cv-tag\{[^}]*background:color-mix\(in srgb,var\(--v-fg\) 7%,transparent\)/, "a pill is told apart from the panel it sits on");
  const print = out.slice(out.indexOf("@media print"), out.indexOf("</style>"));
  assert.match(print, /\.cv-section\{[^}]*padding:0!important/, "A4: only the margins of the page");
  assert.match(print, /\.cv-text\{max-width:none\}/, "A4: the lines use the width of the page");
  assert.doesNotMatch(out, /data-skin-part/, "no skin part is named by the module");
  // With an identity and a summary and a centred title (data-cv-axis): the header line and the summary follow the axis, on screen only.
  await act(ctx, "saveIdentity", { s: "experience", ...ME, summary_fr: SUMMARY_FR });
  const withId = await html(ctx);
  assert.match(withId, /\.cv\[data-cv-axis=center\] \.cv-id\{justify-content:center\}/);
  assert.match(withId, /\.cv\[data-cv-axis=center\] \.cv-summary\{max-width:52ch;margin-inline:auto;text-align:center\}/);
  assert.match(withId, /@media print\{\.cv\[data-cv-axis=center\] \.cv-summary\{max-width:none;margin-inline:0;text-align:start\}\}/);
});
