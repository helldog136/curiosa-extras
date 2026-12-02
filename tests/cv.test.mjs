// Curriculum vitae (0.1.0) : les cinq listes et leur éditeur : ajouter en deux champs, modifier, ordre sans glisser-déposer, supprimer, l'exemple, les langues, la sauvegarde lisible ;
// et le côté assistant IA : outils MCP, même validation que l'éditeur, lignes d'IA masquées jusqu'à ce que la personne les affiche, aucune coordonnée.
import test from "node:test";
import assert from "node:assert/strict";
import { def, ctxFor, mcpCtx, tool, ALL, rows, act, panel, manifest, messages, text, sections, example } from "./helpers/cvKit.mjs";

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
  const ctx = mcpCtx();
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
