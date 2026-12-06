// Curriculum vitae: the data (storage of the instance). Five collections, one per list (see sections.mjs):
//   cv_experience / cv_education / cv_skills / cv_languages / cv_links
//   { s, pos, tr: { fr: { title, text }, en: { … } }, org?, place?, kind? ("study" | "volunteer": experience only, absent = professional), tech? ("Java, Spring Boot": experience only, shown as chips), period?: "YYYY-MM-DD/YYYY-MM-DD" or "YYYY-MM-DD/" (ongoing), level?, url?, shown?: false }
// `shown: false` = the row is hidden from the résumé (a row added or changed by an assistant is, until the person shows it). Absent = shown: the editor rows write nothing.
// And a sixth collection, `cv_identity`: ONE sheet { name, tr: { fr: { title } }, summary: { fr: "…" }, place, email, emailState, phone, phoneState, profile, profileState } (see `shapeIdentity`).
// Every row read is reshaped: an old or damaged backup never breaks a page.

// Each neighbouring file is imported WITH the version of the main file: otherwise a hot update would keep the old one (see docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { LIMITS, clean, isLocale, safeUrl, parsePeriod, periodText, emailOf, phoneOf, stateOf, techList, kindOf } = await import(`./text.mjs${v}`);
const { SECTIONS } = await import(`./sections.mjs${v}`);

/** A reshaped row. */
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
    tech: techList(r.data?.tech).join(", "),
    kind: section.kind ? kindOf(r.data?.kind) : "",
    period: parsePeriod(r.data?.period),
    level,
    url: safeUrl(r.data?.url),
    shown: r.data?.shown !== false,
  };
}

const byPos = (a, b) => a.pos - b.pos || a.createdAt - b.createdAt;

/**
 * The automatic order of a list with periods, newest first: ongoing rows ("YYYY-MM-DD/") first, then end date descending, start date descending,
 * `pos`, creation time; rows without a period come after, in `pos` order. Pure: ISO dates compare as text.
 */
export function compareByDate(a, b) {
  if (!a.period || !b.period) return a.period ? -1 : b.period ? 1 : byPos(a, b);
  const ongoing = (r) => !r.period.to;
  if (ongoing(a) !== ongoing(b)) return ongoing(a) ? -1 : 1;
  const desc = (x, y) => (x < y ? 1 : x > y ? -1 : 0);
  return desc(a.period.to, b.period.to) || desc(a.period.from, b.period.from) || byPos(a, b);
}

/** The order the person chose: "date" (the default, also for any other value) or "manual" (`pos`, set with Move up / Move down). */
export const orderModeOf = (ctx) => (ctx.setting("order") === "manual" ? "manual" : "date");

/** Does the list follow the dates? Only lists with periods (experience, education), and only in "date" mode. Skills, languages and links always keep `pos`. */
export const byDate = (ctx, section) => !!section.period && orderModeOf(ctx) === "date";

/** The one sort shared by the editor, the public page, the PDF and the assistant tools. */
export const orderRows = (rows, section, mode) => [...rows].sort(section.period && mode === "date" ? compareByDate : byPos);

/** The rows in `pos` order, whatever the setting: what writes (add, move, renumber) must work on. */
export async function loadRows(ctx, section) {
  const rows = await ctx.api.store.list(section.collection, { limit: LIMITS.rows + 20 });
  return rows.map((r) => shape(section, r)).sort(byPos);
}

/** The rows in the order they are shown: by date or by `pos` according to the setting "Order of experience and education". Nothing stored changes. */
export async function loadOrdered(ctx, section) {
  return orderRows(await loadRows(ctx, section), section, orderModeOf(ctx));
}

/** What goes to storage: never an uncleaned value. */
export function toData(section, row) {
  // `s`: the list of origin (an id alone does not say which collection the row lives in: the row buttons send only the id).
  const data = { s: section.id, pos: row.pos, tr: row.tr };
  if (section.org && row.org) data.org = row.org;
  if (section.place && row.place) data.place = row.place;
  if (section.tech && row.tech) data.tech = row.tech;
  if (section.kind && kindOf(row.kind)) data.kind = kindOf(row.kind);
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

/** Editing a row keeps its place and its shown / hidden state, unless the caller says `shown` (an assistant hides the row it edits). */
export async function updateRow(ctx, section, id, row) {
  const rows = await loadRows(ctx, section);
  const current = rows.find((r) => r.id === id);
  if (!current) return false;
  return ctx.api.store.update(id, toData(section, { ...row, pos: current.pos, shown: row.shown ?? current.shown }));
}

/** Shows (true) or hides (false) a row: the wanted state is given, never toggled. */
export async function setShown(ctx, section, id, shown) {
  const rows = await loadRows(ctx, section);
  const current = rows.find((r) => r.id === id);
  if (!current) return false;
  return ctx.api.store.update(id, toData(section, { ...current, shown }));
}

export async function removeRow(ctx, id) { await ctx.api.store.remove(id); }

/** One step up (−1) or down (+1): positions are renumbered 1, 2, 3… then the two neighbours swap. */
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

// ── The identity: one sheet, reshaped at every read ──────────────────────────────────────

export const IDENTITY = "cv_identity";

/** The identity sheet, reshaped (never an uncleaned value); a contact detail is "hidden" until it is given another state. */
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

/** Writes the sheet; an empty sheet is removed (back to "no identity"). */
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
