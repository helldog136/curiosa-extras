// Curriculum vitae : les données (stockage de l'instance). Cinq collections, une par liste (voir sections.mjs) :
//   cv_experience / cv_education / cv_skills / cv_languages / cv_links
//   { s, pos, tr: { fr: { title, text }, en: { … } }, org?, place?, period?: "AAAA-MM-JJ/AAAA-MM-JJ" ou "AAAA-MM-JJ/" (en cours), level?, url?, shown?: false }
// `shown: false` = la ligne est masquée du CV (une ligne ajoutée ou modifiée par une IA l'est tant que la personne ne l'a pas affichée). Absent = affichée : les lignes de l'éditeur n'écrivent rien.
// Et une sixième collection, `cv_identity` : UNE fiche { name, tr: { fr: { title } }, summary: { fr: "…" }, place, email, emailState, phone, phoneState, profile, profileState } (voir `shapeIdentity`).
// Chaque ligne lue est remise en forme : une sauvegarde ancienne ou abîmée ne fait jamais planter une page.

// Chaque fichier voisin est importé AVEC la version du fichier principal : sinon une mise à jour à chaud garderait l'ancien (voir docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { LIMITS, clean, isLocale, safeUrl, parsePeriod, periodText, emailOf, phoneOf, stateOf } = await import(`./text.mjs${v}`);
const { SECTIONS } = await import(`./sections.mjs${v}`);

/** Une ligne remise en forme. */
export function shape(section, r) {
  const tr = {};
  for (const [l, t] of Object.entries(r.data?.tr ?? {}).slice(0, 12)) {
    if (!isLocale(l)) continue;
    const title = clean(t?.title, section.title.max);
    const text = clean(t?.text, LIMITS.text, true);
    if (title || text) tr[l] = { title, text };
  }
  const level = typeof r.data?.level === "string" && (section.level ?? []).includes(r.data.level) ? r.data.level : "";
  return {
    id: r.id,
    createdAt: new Date(r.createdAt).getTime() || 0,
    pos: Number(r.data?.pos) || 0,
    tr,
    org: clean(r.data?.org, LIMITS.org),
    place: clean(r.data?.place, LIMITS.place),
    period: parsePeriod(r.data?.period),
    level,
    url: safeUrl(r.data?.url),
    shown: r.data?.shown !== false,
  };
}

export async function loadRows(ctx, section) {
  const rows = await ctx.api.store.list(section.collection, { limit: LIMITS.rows + 20 });
  return rows.map((r) => shape(section, r)).sort((a, b) => a.pos - b.pos || a.createdAt - b.createdAt);
}

/** Ce qui part dans le stockage : jamais une valeur non nettoyée. */
export function toData(section, row) {
  // `s` : la liste d'origine (un identifiant seul ne dit pas dans quelle collection la ligne vit : les boutons de ligne n'envoient que l'identifiant).
  const data = { s: section.id, pos: row.pos, tr: row.tr };
  if (section.org && row.org) data.org = row.org;
  if (section.place && row.place) data.place = row.place;
  if (section.period && row.period) data.period = periodText(row.period);
  if (section.level && row.level) data.level = row.level;
  if (section.url && row.url) data.url = row.url;
  if (row.shown === false) data.shown = false;
  return data;
}

export async function addRow(ctx, section, row) {
  const rows = await loadRows(ctx, section);
  if (rows.length >= LIMITS.rows) return null;
  const pos = (rows.at(-1)?.pos ?? 0) + 1;
  return ctx.api.store.add(section.collection, toData(section, { ...row, pos }));
}

/** Modifier une ligne garde sa place et son état affiché / masqué, sauf si l'appelant dit `shown` (une IA masque la ligne qu'elle modifie). */
export async function updateRow(ctx, section, id, row) {
  const rows = await loadRows(ctx, section);
  const current = rows.find((r) => r.id === id);
  if (!current) return false;
  return ctx.api.store.update(id, toData(section, { ...row, pos: current.pos, shown: row.shown ?? current.shown }));
}

/** Affiche (true) ou masque (false) une ligne : l'état voulu est dit, jamais inversé. */
export async function setShown(ctx, section, id, shown) {
  const rows = await loadRows(ctx, section);
  const current = rows.find((r) => r.id === id);
  if (!current) return false;
  return ctx.api.store.update(id, toData(section, { ...current, shown }));
}

export async function removeRow(ctx, id) { await ctx.api.store.remove(id); }

/** Un cran vers le haut (−1) ou vers le bas (+1) : les positions sont renumérotées 1, 2, 3… puis les deux voisines échangent leur place. */
export async function moveRow(ctx, section, id, step) {
  const rows = await loadRows(ctx, section);
  const i = rows.findIndex((r) => r.id === id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= rows.length) return false;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  for (const [n, r] of rows.entries()) if (r.pos !== n + 1) await ctx.api.store.update(r.id, toData(section, { ...r, pos: n + 1 }));
  return true;
}

export async function countAll(ctx) {
  let n = 0;
  for (const s of SECTIONS) n += await ctx.api.store.count(s.collection);
  return n;
}

// ── L'identité : une seule fiche, remise en forme à chaque lecture ───────────────────────

export const IDENTITY = "cv_identity";

/** La fiche d'identité remise en forme (jamais une valeur non nettoyée) ; une coordonnée est « masquée » tant qu'on ne lui a pas donné un autre état. */
export function shapeIdentity(d) {
  const tr = {};
  for (const [l, t] of Object.entries(d?.tr ?? {}).slice(0, 12)) {
    if (!isLocale(l)) continue;
    const title = clean(t?.title, LIMITS.headline);
    if (title) tr[l] = { title };
  }
  // The summary (the hook under the header): one short text per language of the site, kept apart from `tr` (a summary alone is not an identity).
  const summary = {};
  for (const [l, s] of Object.entries(d?.summary ?? {}).slice(0, 12)) {
    if (!isLocale(l)) continue;
    const text = clean(s, LIMITS.summary);
    if (text) summary[l] = text;
  }
  return {
    name: clean(d?.name, LIMITS.name),
    tr,
    summary,
    place: clean(d?.place, LIMITS.place),
    email: emailOf(d?.email), emailState: stateOf(d?.emailState),
    phone: phoneOf(d?.phone), phoneState: stateOf(d?.phoneState),
    profile: safeUrl(d?.profile), profileState: stateOf(d?.profileState),
    // How the print view looks: "sober" (fixed, plain), "site" (the skin of the site, as in 0.1.0) or "" (never chosen).
    printStyle: d?.printStyle === "sober" || d?.printStyle === "site" ? d.printStyle : "",
  };
}
export const identityEmpty = (i) => !i.name && !Object.keys(i.tr).length && !i.place && !i.email && !i.phone && !i.profile;
export const summaryEmpty = (i) => !Object.keys(i.summary ?? {}).length;

export async function loadIdentity(ctx) {
  const [rec] = await ctx.api.store.list(IDENTITY, { limit: 1 });
  return shapeIdentity(rec?.data);
}

/** Écrit la fiche ; une fiche vide est retirée (on revient à « aucune identité »). */
export async function saveIdentity(ctx, identity) {
  const data = shapeIdentity(identity);
  const [rec] = await ctx.api.store.list(IDENTITY, { limit: 1 });
  if (identityEmpty(data) && summaryEmpty(data) && !data.printStyle) { if (rec) await ctx.api.store.remove(rec.id); return; }
  if (rec) await ctx.api.store.update(rec.id, data);
  else await ctx.api.store.add(IDENTITY, data);
}

/**
 * The print style in force. A choice the person made always wins. Never chosen: a résumé that already has rows keeps the look of 0.1.0 ("site"), an empty one starts "sober"
 * (the first row written by the editor or an assistant records that start, see `ensurePrintStyle`).
 */
export async function printStyleOf(ctx, identity) {
  if (identity.printStyle) return identity.printStyle;
  return (await countAll(ctx)) > 0 ? "site" : "sober";
}

/** Called before the first row of a new résumé is written: records "sober" as the person's start, so that adding rows never flips the look. A résumé that already has rows is left alone. */
export async function ensurePrintStyle(ctx) {
  const identity = await loadIdentity(ctx);
  if (identity.printStyle || (await countAll(ctx)) > 0) return;
  await saveIdentity(ctx, { ...identity, printStyle: "sober" });
}
