// Curriculum vitae: the public page. It shows only the rows the person chose to show (`shown`), in the order of `loadOrdered` (by date or by position, see the setting "Order of experience and education");
// a list with no shown row does not exist on the page. The identity (name, target job) makes the title of the page; the header under it holds the summary and one line of facts:
// figures computed from the rows (years of experience, number of positions), the place and the chosen contact details
// (each contact detail has three states: "page and PDF", "page only" = class `cv-noprint`, "hidden" = absent from the code of the page, the start).
//
// ONE markup, TWO stylesheets: the setting "Presentation" picks "Timeline" (default; a column of dates, a line and a dot per job) or "Cards" (a card per job, technologies in a band, the career overview bar).
// The two sheets share the base and the print rules (~90 %). The print view is the page itself and is the same for both: one linear column (no timeline, no bar, no cards),
// A4, white background, dark text, fonts and accent colour of the skin, links written out in full, "Technologies:" written before the list. It hides the header, the footer
// and the navigation of the site. The "Print or save as PDF" button calls the print dialog through scripts/cv.js (same origin, no inline script).
// The timeline and the bar are decoration (`aria-hidden`, CSS only): nothing is said only there.

// Each neighbouring file is imported WITH the version of the main file: otherwise a hot update would keep the old one (see docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { periodLabel, periodParts, durationLabel, monthsOf, encodeChars, phoneHref, techList } = await import(`./text.mjs${v}`);
const { SECTIONS, LEVEL_KEY, KIND_KEY } = await import(`./sections.mjs${v}`);
const { loadOrdered, loadIdentity, printStyleOf, identityEmpty, summaryEmpty } = await import(`./data.mjs${v}`);

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** The text of a row: the language of the visitor first, then the one of the site, then any. Also returns the chosen language (for `lang`). */
export function pick(ctx, row, field) {
  for (const l of [ctx.locale, ctx.defaultLocale, ...Object.keys(row.tr)]) {
    const value = row.tr[l]?.[field];
    if (value) return { value, lang: l };
  }
  return { value: "", lang: ctx.locale };
}
/** `lang` is written only when the text is not in the language of the page (fallback): screen readers then pronounce it correctly. */
const langAttr = (ctx, lang) => (lang && lang !== ctx.locale ? ` lang="${esc(lang)}"` : "");

// ── The settings of the page ─────────────────────────────────────────────────────────────

/** "timeline" (the default, also for any other value) or "cards". */
export const lookOf = (ctx) => (ctx.setting("look") === "cards" ? "cards" : "timeline");
/** "years" (years and duration, the default, also for any other value) or "dates" (short dates). */
export const periodFormatOf = (ctx) => (ctx.setting("periodFormat") === "dates" ? "dates" : "years");
/** The career overview bar: always with "Cards", and with "Timeline" when the person asks for it. */
export const overviewOf = (ctx) => lookOf(ctx) === "cards" || [true, "true", 1, "1"].includes(ctx.setting("overview"));
const nowOf = (ctx) => (ctx.now instanceof Date ? ctx.now : new Date());

/** The shown rows of each list; a row without a title has nothing to say and is not written. */
export async function shownSections(ctx) {
  const out = [];
  for (const section of SECTIONS) {
    const rows = (await loadOrdered(ctx, section)).filter((r) => r.shown && pick(ctx, r, "title").value);
    if (rows.length) out.push({ section, rows });
  }
  return out;
}

/** A bullet line: « - text » or « • text » (a dash needs a space after it, so « -5 % » stays a sentence). */
const BULLET = /^ {0,3}(?:-[ \t]+|•[ \t]*)(\S.*)$/;

/**
 * The text of a row. Without any bullet line: paragraphs split on blank lines, one line break inside.
 * With bullet lines, each run of them is a <ul class="cv-bullets">, every other run of lines stays a paragraph; a blank line between two bullets keeps one list.
 * Every text goes through `esc`: a bullet is text, never markup.
 */
export function textHtml(value) {
  const lines = value.split("\n");
  if (!lines.some((l) => BULLET.test(l))) return value.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const out = [];
  let para = [], list = null;
  const flushPara = () => { if (para.length) out.push(`<p>${para.map(esc).join("<br>")}</p>`); para = []; };
  const flushList = () => { if (list) out.push(`<ul class="cv-bullets">${list.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`); list = null; };
  for (const line of lines) {
    const m = BULLET.exec(line);
    if (m) { flushPara(); (list ??= []).push(m[1].trim()); }
    else if (!line.trim()) flushPara();   // a blank line ends a paragraph, not a list (the next bullet continues it)
    else { flushList(); para.push(line); }
  }
  flushPara(); flushList();
  return out.join("");
}

function paragraphs(ctx, row) {
  const { value, lang } = pick(ctx, row, "text");
  if (!value) return "";
  return `<div class="cv-text"${langAttr(ctx, lang)}>${textHtml(value)}</div>`;
}

// ── A period: « 2018 – 2021 » and « 2 years 6 months », or short dates ──────────────────

/** `<time datetime>` for one end of a period; the title gives the month in full. */
const timeTag = (ctx, iso, label) => `<time datetime="${esc(iso)}" title="${esc(periodLabel({ from: iso, to: iso }, ctx.locale, "").split(" – ")[0])}">${esc(label)}</time>`;

/**
 * The period of a row. `duration`: write « 2 years 6 months » under the years (jobs, "years" format only). `badge`: the "Ongoing" word for a job with no end date.
 * Empty without a period. The text is real text (print and screen readers); the year and the duration are two lines on the screen.
 */
function whenHtml(ctx, row, { duration, badge }) {
  const p = row.period;
  if (!p) return "";
  const mode = periodFormatOf(ctx);
  const parts = periodParts(p, ctx.locale, mode);
  const since = ctx.t("since");
  let y;
  if (!p.to) y = `${esc(since)} ${timeTag(ctx, p.from, parts.from)}`;
  else if (parts.same) y = timeTag(ctx, p.from, parts.from);
  else y = `${timeTag(ctx, p.from, parts.from)} – ${timeTag(ctx, p.to, parts.to)}`;
  const now = badge && !p.to ? `<span class="cv-now">${esc(ctx.t("ongoing"))}</span>` : "";
  const d = duration && mode === "years" ? `<span class="d">${esc(durationLabel(p, ctx.locale, nowOf(ctx)))}</span>` : "";
  return `<p class="cv-when">${now}<span class="y">${y}</span>${d}</p>`;
}

/** The technologies of a job as chips; in print the label « Technologies: » is written before the list (running text with commas). */
function techsHtml(ctx, row) {
  const items = techList(row.tech);
  if (!items.length) return "";
  const label = ctx.t("techLabel");
  const colon = String(ctx.locale).startsWith("fr") ? "\u00a0: " : ": ";
  return `<div class="cv-foot"><span class="cv-techlabel">${esc(label)}${colon}</span><ul class="cv-techs" aria-label="${esc(label)}">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`;
}

function titleHtml(ctx, section, row) {
  const title = pick(ctx, row, "title");
  const name = `<span${langAttr(ctx, title.lang)}>${esc(title.value)}</span>`;
  return `<h3>${row.url && section.id === "experience" ? `<a href="${esc(row.url)}" rel="noopener noreferrer">${name}</a>` : name}</h3>`;
}
/**
 * The line under a title: company and place, then, ONLY for a job that is not professional, a small pill with the kind in text ("During studies").
 * Nothing is written for a professional job (the usual case is not a label). In print the pill is the same words in parentheses (`.cv-kp`), so that the PDF says it too.
 */
function metaHtml(ctx, row) {
  const meta = [row.org, row.place].filter(Boolean).map(esc).join(" · ");
  const kind = row.kind ? `<span class="cv-kind"><span class="cv-kp">(</span>${esc(ctx.t(KIND_KEY[row.kind]))}<span class="cv-kp">)</span></span>` : "";
  return meta || kind ? `<p class="cv-meta">${meta}${meta && kind ? " " : ""}${kind}</p>` : "";
}

function jobHtml(ctx, section, row) {
  const ongoing = row.period && !row.period.to;
  return `<li class="cv-job${ongoing ? " now" : ""}"><div class="cv-main"><div class="cv-head">${titleHtml(ctx, section, row)}${metaHtml(ctx, row)}${whenHtml(ctx, row, { duration: true, badge: true })}</div>${paragraphs(ctx, row)}</div>${techsHtml(ctx, row)}</li>`;
}

function studyHtml(ctx, section, row) {
  return `<li class="cv-study">${titleHtml(ctx, section, row)}${metaHtml(ctx, row)}${whenHtml(ctx, row, { duration: false, badge: false })}${paragraphs(ctx, row)}</li>`;
}

/** Plain print only: real characters that the screen hides (`.cv-pr`) and the plain print shows, so that the text of the PDF reads « Accessibility (advanced), Page design » and not one run of words. */
const pr = (text) => `<span class="cv-pr">${text}</span>`;

function tagHtml(ctx, section, row, plain) {
  const title = pick(ctx, row, "title");
  const label = row.level ? ctx.t(LEVEL_KEY[row.level]) : "";
  const level = label ? (plain ? ` <span class="cv-level">${pr("(")}${esc(label)}${pr(")")}</span>` : ` <span class="cv-level">${esc(label)}</span>`) : "";
  return `<li class="cv-tag"><span${langAttr(ctx, title.lang)}>${esc(title.value)}</span>${level}</li>`;
}

function linkHtml(ctx, row) {
  const title = pick(ctx, row, "title");
  return `<li class="cv-tag"><a href="${esc(row.url)}" rel="noopener noreferrer"${langAttr(ctx, title.lang)}>${esc(title.value)}</a></li>`;
}

/** The items of a list of tags; in plain print every item but the last ends with its comma. */
const tagItems = (items, plain) => items.map((li, i) => (plain && i < items.length - 1 ? li.replace(/<\/li>$/, `${pr(", ")}</li>`) : li)).join("");

/** The skills by category, in the order of the list. The category is written by the person, one word or two, per language (the language of the visitor first); a skill without one goes under « Other », last. */
function groupsOf(ctx, rows) {
  const groups = [];
  let other = null;
  for (const row of rows) {
    const name = pick(ctx, row, "text");
    if (!name.value) { (other ??= { name: ctx.t("catOther"), lang: ctx.locale, rows: [] }).rows.push(row); continue; }
    let g = groups.find((x) => x.name === name.value);
    if (!g) groups.push(g = { name: name.value, lang: name.lang, rows: [] });
    g.rows.push(row);
  }
  return other ? [...groups, other] : groups;
}

export function sectionHtml(ctx, { section, rows }, plain = false, extra = "") {
  const id = `cv-h-${section.id}`;
  const label = esc(ctx.t(section.t.tab));
  let body;
  if (section.id === "experience") body = `${extra}<ol class="cv-list cv-jobs">${rows.map((r) => jobHtml(ctx, section, r)).join("")}</ol>`;
  else if (section.period) body = `<ul class="cv-list cv-edu">${rows.map((r) => studyHtml(ctx, section, r)).join("")}</ul>`;
  else if (section.urlRequired) body = `<ul class="cv-list cv-tags" aria-label="${label}">${tagItems(rows.map((r) => linkHtml(ctx, r)), plain)}</ul>`;
  else if (section.group && rows.some((r) => pick(ctx, r, "text").value)) {
    // Categories written: one block per category. Without any category the skills are one list.
    const colon = plain ? pr(String(ctx.locale).startsWith("fr") ? "\u00a0: " : ": ") : "";
    body = `<div class="cv-skills">${groupsOf(ctx, rows).map((g) => `<div class="cv-group"><h3 class="cv-group-title"${langAttr(ctx, g.lang)}>${esc(g.name)}${colon}</h3><ul class="cv-list cv-tags" aria-label="${esc(g.name)}">${tagItems(g.rows.map((r) => tagHtml(ctx, section, r, plain)), plain)}</ul></div>`).join("")}</div>`;
  } else body = `<ul class="cv-list cv-tags" aria-label="${label}">${tagItems(rows.map((r) => tagHtml(ctx, section, r, plain)), plain)}</ul>`;
  return `<section class="cv-section cv-section-${section.id}" aria-labelledby="${id}"><h2 id="${id}">${label}</h2>${body}</section>`;
}

// ── The career overview: a bar of segments proportional to the duration of each job (decoration, aria-hidden) ──────

/** Returns { html, css }: the widths are written in the sheet (no inline style). Nothing with fewer than two dated jobs. */
export function overviewOfJobs(ctx, rows) {
  const now = nowOf(ctx);
  const dated = rows.filter((r) => r.period).map((r) => ({ from: r.period.from, ongoing: !r.period.to, months: monthsOf(r.period, now) })).sort((a, b) => a.from.localeCompare(b.from));
  if (dated.length < 2) return { html: "", css: "" };
  const lastEnd = rows.filter((r) => r.period?.to).map((r) => r.period.to).sort().at(-1) ?? "";
  const css = dated.map((j, n) => `.cv-strip i:nth-child(${n + 1}){flex:${j.months}}`).join("");
  const cells = dated.map((j) => `<i${j.ongoing ? ' class="now"' : ""}></i>`).join("");
  return { html: `<div class="cv-strip" aria-hidden="true">${cells}</div><div class="cv-axis" aria-hidden="true"><span>${esc(dated[0].from.slice(0, 4))}</span><span>${esc(dated.some((j) => j.ongoing) ? ctx.t("axisToday") : lastEnd.slice(0, 4))}</span></div>`, css };
}

// ── The header ─────────────────────────────────────────────────────────────────────────

/** The title of the page and of the printed document: "Name, job" (the language of the visitor first); only the name, or only the job, when the other is missing; empty without identity. */
export function identityTitle(ctx, identity) {
  return [identity.name, pick(ctx, { tr: identity.tr }, "title").value].filter(Boolean).join(", ");
}

/** The summary: a short text in the header (the hook, not a list). The language of the visitor first, then the site's, then any; empty when nothing is written. */
function summaryText(ctx, identity) {
  return pick(ctx, { tr: Object.fromEntries(Object.entries(identity.summary ?? {}).map(([l, s]) => [l, { summary: s }])) }, "summary");
}

/** The jobs that count in the figures: the professional ones (no `kind`). A job during studies or a volunteer one stays on the résumé but is not experience. */
export const countedJobs = (jobs) => jobs.filter((r) => !r.kind);

/**
 * The months covered by the UNION of some periods: overlapping or touching periods are counted once, a gap between two periods is not counted at all.
 * An ongoing period runs to today (`now`); the others to their own end date.
 */
export function unionMonths(periods, now) {
  const OPEN = "9999-12-31", day = (iso) => Date.parse(`${iso}T00:00:00Z`);
  const merged = [];
  for (const p of periods.map((x) => ({ from: x.from, to: x.to || OPEN })).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))) {
    const last = merged.at(-1);
    if (last && day(p.from) <= day(last.to) + 86400000) { if (p.to > last.to) last.to = p.to; } else merged.push({ ...p });
  }
  return merged.reduce((n, m) => n + monthsOf({ from: m.from, to: m.to === OPEN ? "" : m.to }, now), 0);
}

/**
 * The figures computed from the shown jobs, never typed. Only the professional jobs count: whole years over the UNION of their periods (jobs that overlap are counted once, the gaps between
 * them are not counted, a job during studies between two professional ones is a gap; an ongoing counted job runs to today, otherwise the figure would grow every day), and their number
 * (written only from two). `mixed`: at least one shown job is not professional, so the header says "professional experience" and "professional positions".
 */
export function factsOf(ctx, jobs) {
  const counted = countedJobs(jobs);
  const years = Math.floor(unionMonths(counted.filter((r) => r.period).map((r) => r.period), nowOf(ctx)) / 12);
  return { years, positions: counted.length >= 2 ? counted.length : 0, mixed: counted.length < jobs.length };
}

/**
 * The header: the summary, then one line of facts (computed figures, the place, each contact detail whose state is not "hidden"). The email and the phone are written as character references
 * (the browser reads them as text, a program that looks for « …@… » in the code of the page does not find them) and are written nowhere else.
 * Empty when the person wrote no identity at all: a résumé without identity has no header.
 */
export function headerHtml(ctx, identity, jobs) {
  if (identityEmpty(identity) && summaryEmpty(identity)) return "";
  const item = (state, inner) => `<li class="cv-id-item${state === "page" ? " cv-noprint" : ""}">${inner}</li>`;
  const facts = factsOf(ctx, jobs);
  const count = (n, one, many) => `<strong>${n}</strong> ${esc(ctx.t(new Intl.PluralRules(ctx.locale).select(n) === "one" ? one : many))}`;
  const items = [];
  if (facts.years >= 1) items.push(item("both", facts.mixed ? count(facts.years, "factProYearsOne", "factProYears") : count(facts.years, "factYearsOne", "factYears")));
  if (facts.positions) items.push(item("both", facts.mixed ? count(facts.positions, "factProPositionsOne", "factProPositions") : count(facts.positions, "factPositionsOne", "factPositions")));
  if (identity.place) items.push(item("both", esc(identity.place)));
  if (identity.email && identity.emailState !== "hidden") items.push(item(identity.emailState, `<a href="${encodeChars(`mailto:${identity.email}`)}">${encodeChars(identity.email)}</a>`));
  if (identity.phone && identity.phoneState !== "hidden") items.push(item(identity.phoneState, `<a href="${encodeChars(phoneHref(identity.phone))}">${encodeChars(identity.phone)}</a>`));
  if (identity.profile && identity.profileState !== "hidden") items.push(item(identity.profileState, `<a href="${esc(identity.profile)}" rel="noopener noreferrer">${esc(ctx.t("profileLabel"))}</a>`));
  const { value, lang } = summaryText(ctx, identity);
  // A visually hidden « Summary » heading (read by screen readers and résumé parsers, never drawn: not display:none): a continuous h1 > h2 outline.
  const summary = value ? `<h2 class="cv-sr">${esc(ctx.t("fieldSummary"))}</h2><p class="cv-summary"${langAttr(ctx, lang)}>${esc(value)}</p>` : "";
  const line = items.length ? `<ul class="cv-facts">${items.join("")}</ul>` : "";
  return summary || line ? `<header class="cv-idcard">${summary}${line}</header>` : "";
}

// ── The stylesheets ────────────────────────────────────────────────────────────────────

/** Shared by both presentations: the page, the header, the text, the chips, the career overview bar. Colours are tokens of the skin. */
const BASE = `
.cv{max-width:56rem;color:var(--v-fg);line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cv-bar{display:flex;justify-content:flex-end;margin:0 0 1.5rem}
.cv[data-cv-axis=center]{margin-inline:auto}.cv[data-cv-axis=center] .cv-bar{justify-content:center}
.cv-print{min-height:44px;padding:.5rem 1.25rem;border:2px solid var(--v-accent);border-radius:.5rem;background:var(--v-accent);color:var(--v-accent-fg);font:inherit;font-weight:600;cursor:pointer}
.cv-print[hidden]{display:none}
.cv-print:focus-visible,.cv a:focus-visible{outline:3px solid var(--v-fg);outline-offset:2px}
.cv,.cv *{overflow-wrap:anywhere}
.cv a{color:inherit;text-decoration:underline;text-decoration-color:var(--v-accent);text-decoration-thickness:2px;text-underline-offset:3px}
.cv-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0}
.cv-idcard{margin:0 0 2.2rem}
.cv-summary{max-width:60ch;margin:0;font-size:1.05rem;line-height:1.6;break-inside:avoid}
.cv[data-cv-axis=center] .cv-summary{margin-inline:auto;text-align:center}
.cv-facts{display:flex;flex-wrap:wrap;gap:.4rem 1.4rem;margin:0;padding:0;list-style:none;color:var(--v-muted);font-size:.95rem}
.cv-summary+.cv-facts{margin-top:1rem}
.cv[data-cv-axis=center] .cv-facts{justify-content:center}
.cv-facts strong{color:var(--v-fg)}
.cv-section{margin:0 0 2.4rem}
.cv-section>h2{margin:0 0 1.2rem;font-size:1.3rem;font-weight:800;line-height:1.3;break-after:avoid}
.cv-list{margin:0;padding:0;list-style:none}
.cv-job h3,.cv-study h3{margin:0;font-weight:700;line-height:1.3}
.cv-meta{margin:.1rem 0 0;color:var(--v-muted)}
.cv-job .cv-meta{color:var(--v-fg);font-weight:600}
.cv-when{margin:0}
.cv-when .y{display:block;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.3}
.cv-when .d{display:block;color:var(--v-muted);font-size:.85rem}
.cv-kind{display:inline-block;padding:0 .55rem;border:1px solid var(--v-line);border-radius:999px;background:var(--v-surface);color:var(--v-muted);font-size:.78rem;font-weight:600;line-height:1.5;white-space:nowrap}
.cv-kp{display:none}
.cv-now{display:inline-block;margin-bottom:.2rem;padding:0 .5rem;border-radius:999px;background:var(--v-accent);color:var(--v-accent-fg);font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
.cv-text{max-width:64ch;margin:.55rem 0 0}
.cv-text p{margin:0 0 .5rem}
.cv-bullets{max-width:64ch;margin:.55rem 0 0;padding:0 0 0 1.15rem;list-style:disc}
.cv-bullets li{margin:0 0 .3rem;padding-left:.2rem;break-inside:avoid}
.cv-bullets li::marker{color:var(--v-accent)}
.cv-text+.cv-bullets{margin-top:.2rem}
.cv-techlabel{display:none}
.cv-techs{display:flex;flex-wrap:wrap;gap:.35rem;margin:.8rem 0 0;padding:0;list-style:none}
.cv-techs li{padding:.1rem .65rem;border:1px solid var(--v-line);border-radius:999px;background:var(--v-surface);font-size:.8rem;line-height:1.5}
.cv-tags{display:flex;flex-wrap:wrap;gap:.5rem}
.cv-tag{padding:.3rem .8rem;border:1px solid var(--v-line);border-radius:999px;background:var(--v-surface);break-inside:avoid}
.cv-level{margin-inline-start:.35rem;color:var(--v-muted);font-size:.9em}
.cv-group{margin:0 0 .9rem;break-inside:avoid}
.cv-group-title{margin:0 0 .4rem;font-size:.85rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--v-muted)}
.cv-strip{display:flex;gap:3px;height:.7rem;margin:0 0 .35rem}
.cv-strip i{display:block;border-radius:999px;background:color-mix(in srgb,var(--v-accent) 45%,var(--v-surface))}
.cv-strip i.now{background:var(--v-accent)}
.cv-axis{display:flex;justify-content:space-between;margin:0 0 1.3rem;color:var(--v-muted);font-size:.8rem}
`;

/** "Timeline": a column of dates on the left, a vertical line and one dot per job (the ongoing one filled, with a halo). */
const LOOK_TIMELINE = `
.cv-jobs{position:relative}
.cv-job{position:relative;display:grid;grid-template-columns:11.5rem minmax(0,1fr);column-gap:2rem;padding:0 0 1.9rem}
.cv-main,.cv-head,.cv-foot{display:contents}
.cv-job :is(h3,.cv-meta,.cv-text,.cv-bullets,.cv-techs){grid-column:2}
.cv-job::after{content:"";position:absolute;top:.6rem;bottom:-.6rem;left:calc(11.5rem + 1rem - 1px);width:2px;background:var(--v-line)}
.cv-job:last-child::after{display:none}
.cv-job::before{content:"";position:absolute;top:.5rem;left:calc(11.5rem + 1rem - 6px);width:12px;height:12px;border-radius:50%;background:var(--v-surface);border:3px solid var(--v-accent);box-sizing:border-box;z-index:1}
.cv-job.now::before{background:var(--v-accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--v-accent) 25%,transparent)}
.cv-job h3{font-size:1.25rem}
.cv-job .cv-when{grid-column:1;grid-row:1 / span 8;text-align:right;padding-top:.1rem}
.cv-job .cv-when .y{font-size:1.15rem}
.cv-job:nth-child(n+4){padding-bottom:1.2rem}.cv-job:nth-child(n+4) h3{font-size:1.05rem}.cv-job:nth-child(n+4) .cv-text{font-size:.93rem}
.cv-edu{display:grid;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));gap:1.2rem 2rem}
.cv-study{padding-left:1rem;border-left:3px solid var(--v-accent)}
.cv-study h3{font-size:1.05rem}
.cv-study .cv-when .y{font-size:.95rem;font-weight:600;color:var(--v-muted)}
.cv-skills{display:grid;grid-template-columns:11.5rem minmax(0,1fr);column-gap:2rem}
.cv-skills .cv-group{display:contents}
.cv-skills .cv-group-title{text-align:right;padding-top:.35rem;margin:0 0 .9rem}
.cv-skills .cv-tags{margin:0 0 .9rem}
@media (max-width:40rem){
.cv-job{display:block;padding-left:1.7rem}
.cv-main,.cv-head,.cv-foot{display:block}
.cv-job .cv-when{text-align:left;display:flex;flex-wrap:wrap;gap:.1rem .7rem;align-items:baseline;margin:.1rem 0 0}
.cv-job .cv-when .y,.cv-job .cv-when .d{display:inline}
.cv-job::after{left:.4rem}.cv-job::before{left:calc(.4rem - 5px)}
.cv-skills{display:block}.cv-skills .cv-group-title{text-align:left}
}
`;

/** "Cards": the identity in a tinted card, a card per job (the ongoing one on the full width), technologies in a band at the foot, education and skills in cards. */
const LOOK_CARDS = `
.cv-idcard{padding:1.6rem 1.8rem;border:1px solid var(--v-line);border-radius:1.1rem;background:linear-gradient(135deg,color-mix(in srgb,var(--v-accent) 14%,var(--v-surface)),var(--v-surface) 70%)}
.cv-jobs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.1rem}
.cv-job{display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--v-line);border-left:5px solid color-mix(in srgb,var(--v-accent) 55%,var(--v-line));border-radius:.9rem;background:var(--v-surface)}
.cv-job.now{grid-column:1 / -1;border-color:var(--v-accent);border-left-width:6px}
.cv-main{flex:1;padding:1.1rem 1.3rem}
.cv-head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.2rem 1rem;align-items:start}
.cv-job h3{font-size:1.15rem}
.cv-job.now h3{font-size:1.4rem}
.cv-head .cv-meta{grid-column:1}
.cv-job .cv-when{grid-column:2;grid-row:1 / span 2;text-align:right;font-size:.82rem;line-height:1.35}
.cv-job .cv-when .y{color:var(--v-fg);font-size:.95rem}
.cv-foot{padding:.65rem 1.3rem;border-top:1px solid var(--v-line);background:color-mix(in srgb,var(--v-accent) 7%,var(--v-surface))}
.cv-foot .cv-techs{margin:0}.cv-foot .cv-techs li{background:var(--v-surface)}
.cv-job:nth-child(n+4) .cv-main{padding:.9rem 1.1rem}.cv-job:nth-child(n+4) h3{font-size:1.02rem}.cv-job:nth-child(n+4) .cv-text,.cv-job:nth-child(n+4) .cv-bullets{font-size:.92rem}
.cv-edu{display:grid;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr));gap:1rem}
.cv-study{padding:.9rem 1.1rem;border:1px solid var(--v-line);border-radius:.9rem;background:var(--v-surface)}
.cv-study h3{font-size:1.02rem}.cv-study .cv-meta,.cv-study .cv-when .y{font-size:.92rem}.cv-study .cv-when .y{color:var(--v-muted);font-weight:600}
.cv-skills{display:grid;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));gap:1rem}
.cv-skills .cv-group{margin:0;padding:.9rem 1.1rem;border:1px solid var(--v-line);border-radius:.9rem;background:var(--v-surface)}
@media (max-width:40rem){
.cv-jobs{grid-template-columns:1fr}
.cv-idcard{padding:1.2rem}
.cv-head{display:block}
.cv-job .cv-when{text-align:left;margin-top:.35rem}
.cv-job .cv-when .y,.cv-job .cv-when .d,.cv-job .cv-when .cv-now{display:inline-block;margin:0 .5rem 0 0}
.cv-main{padding:1rem}
}
`;

/**
 * The print view, the SAME for both presentations (appended after either): the site around the page is hidden, the page is white, and everything is ONE linear column:
 * no timeline, no bar, no cards, no grid; the period is a line of text, the technologies are « Technologies: A, B, C ». Reading order = identity, jobs (title, company, period, text, bullets, technologies), education, skills, languages.
 */
const PRINT = `
@media print{
@page{size:A4;margin:16mm}
html{color-scheme:light!important}
[data-skin-region="shell"]{display:block!important}
h1{color:#111!important;text-shadow:none!important}
html,body,[data-skin-root],[data-skin-region="shell"],[data-skin-region="main"],[data-skin-region="content"]{background:#fff!important;background-image:none!important;color:#111!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
[data-skin-region="header"],[data-skin-region="footer"],[data-skin-region="banner"],[data-skin-region="backdrop"],[data-skin-region="tray"],[data-testid="sound-control"],.cv-bar,.cv-strip,.cv-axis{display:none!important}
.cv[data-cv-axis=center]{margin-inline:0}
.cv[data-cv-axis=center] .cv-facts{justify-content:flex-start}
.cv[data-cv-axis=center] .cv-summary{margin-inline:0;text-align:start}
.cv-noprint{display:none!important}
.cv{--v-fg:#111;--v-muted:#444;--v-line:#aaa;--v-surface:#fff;max-width:none;color:#111;font-size:11pt;line-height:1.4}
.cv-text,.cv-bullets,.cv-summary{max-width:none}
.cv-idcard{padding:0!important;border:0!important;background:none!important}
.cv-section{margin:0 0 1.2rem}
.cv-jobs,.cv-edu,.cv-skills{display:block!important}
.cv-job::before,.cv-job::after{display:none!important}
.cv-job,.cv-study,.cv-skills .cv-group{display:block!important;margin:0!important;padding:0 0 .8rem!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:none!important;break-inside:avoid}
.cv-main,.cv-head,.cv-foot{display:block!important;padding:0!important;border:0!important;background:none!important}
.cv-job h3{font-size:12pt!important}
.cv-when{display:block!important;text-align:left!important;margin:0!important;font-size:.9rem!important}
.cv-when>*{display:inline!important;margin:0 .5rem 0 0!important;padding:0!important;font-size:inherit!important;color:#444!important}
.cv-kind{display:inline!important;padding:0!important;border:0!important;border-radius:0!important;background:none!important;color:#444!important;font-size:inherit!important;font-weight:400!important;white-space:normal!important}
.cv-kp{display:inline}
.cv-when .cv-now{background:none!important;font-weight:700;letter-spacing:normal;text-transform:none;color:#111!important}
.cv-skills .cv-group-title{text-align:left!important;margin:0 0 .3rem!important}
.cv-techlabel{display:inline;font-size:.9rem;font-weight:600}
.cv-techs{display:inline!important;margin:0!important;padding:0!important;font-size:.9rem}
.cv-techs li{display:inline!important;padding:0!important;border:0!important;border-radius:0!important;background:none!important;font-size:inherit!important}
.cv-techs li:not(:last-child)::after{content:", "}
.cv-tags{break-inside:avoid}
.cv-tag{background:#fff!important}
.cv a{text-decoration:underline}
.cv a[href^="http"]::after{content:" (" attr(href) ")";color:#444;font-size:.85em;text-transform:none;font-weight:400;letter-spacing:normal;overflow-wrap:anywhere}
}
`;

/**
 * The plain print (added only when the person kept « Plain », the start of a new résumé): fixed system fonts, black and ONE accent, a fixed hierarchy
 * (section > job > detail), the tags as running text with their commas, and the page title and the decoration of the skin neutralised (`html:has(...)`), so that the print does not depend on the skin. The screen keeps the skin: only `.cv-pr` is hidden there.
 */
const SOBER_CSS = `
.cv-pr{display:none}
@media print{
.cv[data-print=sober]{--v-accent:#1f3a5f;--v-fg:#111;--v-muted:#444;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;font-size:10.5pt;line-height:1.4;color:#111}
.cv[data-print=sober] h2{margin:0 0 .5rem;padding-bottom:.2rem;border-bottom:1px solid #111;color:#1f3a5f;font-size:12pt;font-weight:700;letter-spacing:.03em}
.cv[data-print=sober] h3{font-size:11pt;font-weight:700}
.cv[data-print=sober] .cv-when,.cv[data-print=sober] .cv-meta{font-size:10pt;color:#444;font-weight:400}
.cv[data-print=sober] .cv-tags{display:block;margin:0}
.cv[data-print=sober] .cv-tag{display:inline;margin:0;padding:0;border:0;border-radius:0;background:none}
.cv[data-print=sober] .cv-level{margin:0;color:#444;font-size:inherit}
.cv[data-print=sober] .cv-pr{display:inline}
.cv[data-print=sober] .cv-group{margin:0 0 .25rem}
.cv[data-print=sober] .cv-group-title{display:inline;margin:0;color:#111;font-size:inherit;font-weight:700}
.cv[data-print=sober] .cv-group .cv-tags{display:inline}
.cv[data-print=sober] :is(h2,h3,.cv-group-title){font-family:inherit!important;font-style:normal!important;text-transform:none!important}
.cv[data-print=sober] h2{font-size:12pt!important;font-weight:700!important;color:#1f3a5f!important}
.cv[data-print=sober] h3{font-size:11pt!important;font-weight:700!important}
.cv[data-print=sober] :is(h2,h3,.cv-group-title){line-height:1.3!important;letter-spacing:normal!important}
.cv[data-print=sober] h2{letter-spacing:.03em!important}
html:has(.cv[data-print=sober]) h1{display:block!important;margin:0 0 .6rem!important;padding:0!important;border:0!important;border-radius:0!important;background:none!important;box-shadow:none!important;text-shadow:none!important;transform:none!important;color:#111!important;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif!important;font-size:18pt!important;font-weight:700!important;line-height:1.25!important;letter-spacing:normal!important;text-transform:none!important;text-align:left!important;-webkit-text-stroke:0!important;font-style:normal!important}
html:has(.cv[data-print=sober]) :is(h1,[data-skin-root],[data-skin-region="shell"],[data-skin-region="main"],[data-skin-region="content"])::before,html:has(.cv[data-print=sober]) :is(h1,[data-skin-root],[data-skin-region="shell"],[data-skin-region="main"],[data-skin-region="content"])::after{content:none!important;display:none!important}
html:has(.cv[data-print=sober]) :is([data-skin-root],[data-skin-region="shell"],[data-skin-region="main"],[data-skin-region="content"]){border:0!important;border-radius:0!important;box-shadow:none!important;outline:0!important;filter:none!important}
html:has(.cv[data-print=sober]),html:has(.cv[data-print=sober]) body{min-height:0!important;height:auto!important}
html:has(.cv[data-print=sober]) next-route-announcer{display:none!important}
html:has(.cv[data-print=sober]) :is([data-skin-root],[data-skin-region="shell"],[data-skin-region="main"],[data-skin-region="content"]){padding:0!important;margin:0!important;max-width:none!important;gap:0!important;column-gap:0!important;min-width:0!important}
}
`;

/** The sheet of a presentation: the shared base, the look, the print rules (identical for both). `extra`: generated rules (the widths of the overview bar). */
export const sheetOf = (look, extra = "") => `${BASE}${look === "cards" ? LOOK_CARDS : LOOK_TIMELINE}${extra}${PRINT}`;
export { BASE, LOOK_TIMELINE, LOOK_CARDS, PRINT };

/** The content of the page: the `html` block (sheet + résumé), the title (identity) and `empty`: no row shown. */
export async function renderPage(ctx) {
  const shown = await shownSections(ctx);
  if (!shown.length) return { empty: true, html: "", title: "" };   // nothing shown: the page does not exist for a visitor (404), no sentence without an action
  const identity = await loadIdentity(ctx);
  const title = identityTitle(ctx, identity);
  const jobs = shown.find((s) => s.section.id === "experience")?.rows ?? [];
  const header = headerHtml(ctx, identity, jobs);
  const plain = (await printStyleOf(ctx, identity)) === "sober";
  const look = lookOf(ctx);
  const overview = overviewOf(ctx) ? overviewOfJobs(ctx, countedJobs(jobs)) : { html: "", css: "" };
  const body = shown.map((s) => sectionHtml(ctx, s, plain, s.section.id === "experience" ? overview.html : "")).join("");
  const bar = `<div class="cv-bar"><button type="button" class="cv-print" data-cv-print hidden>${esc(ctx.t("pdfButton"))}</button></div>`;
  // The print title: the script of the page gives it to the document while printing (the browser proposes it as the name of the file).
  const printTitle = title ? ` data-cv-print-title="${esc(title)}"` : "";
  return { empty: false, title, html: `<style>${sheetOf(look, overview.css)}${plain ? SOBER_CSS : ""}</style><div class="cv" data-cv data-cv-look="${look}"${plain ? ' data-print="sober"' : ""}${printTitle}>${bar}${header}${body}</div>` };
}
