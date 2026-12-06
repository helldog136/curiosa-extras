// Curriculum vitae: the public page. It shows only the rows the person chose to show (`shown`), in the order of `loadOrdered` (by date or by position, see the setting "Order of experience and education");
// a list with no shown row does not exist on the page. The identity (name, target job) makes the title of the page; a header line gives the place and the chosen contact details:
// each contact detail has three states ("page and PDF", "page only" = class `cv-noprint`, "hidden" = absent from the code of the page, the start).
// The print view is the page itself: an `@media print` sheet (A4, white background, dark text, fonts and accent colour of the skin, links written out in full)
// hides the header, the footer and the navigation of the site. The "Print or save as PDF" button calls the print dialog through scripts/cv.js (same origin, no inline script).

// Each neighbouring file is imported WITH the version of the main file: otherwise a hot update would keep the old one (see docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { periodLabel, encodeChars, phoneHref } = await import(`./text.mjs${v}`);
const { SECTIONS, LEVEL_KEY } = await import(`./sections.mjs${v}`);
const { loadOrdered, loadIdentity, printStyleOf } = await import(`./data.mjs${v}`);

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
 * The text of a row. Without any bullet line it is the 0.1.0 markup, byte for byte (paragraphs split on blank lines, one line break inside).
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

function itemHtml(ctx, section, row) {
  const title = pick(ctx, row, "title");
  const name = `<span${langAttr(ctx, title.lang)}>${esc(title.value)}</span>`;
  const heading = row.url && section.id === "experience" ? `<a href="${esc(row.url)}" rel="noopener noreferrer">${name}</a>` : name;
  const period = periodLabel(row.period, ctx.locale, ctx.t("since"));
  const meta = [row.org, row.place].filter(Boolean).map(esc).join(" · ");
  return `<li class="cv-item"><div class="cv-head"><h3>${heading}</h3>${period ? `<span class="cv-period">${esc(period)}</span>` : ""}</div>`
    + `${meta ? `<p class="cv-meta">${meta}</p>` : ""}${paragraphs(ctx, row)}</li>`;
}

/** Plain print only: real characters that the screen hides (`.cv-pr`, `.cv-sep`) and the plain print shows, so that the text of the PDF reads « Accessibility (advanced), Page design » and not one run of words. */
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

/** The skills of a category, in the order of the list: the category is written by the person, one word or two, per language (the language of the visitor first). */
function groupsOf(ctx, rows) {
  const groups = [];
  for (const row of rows) {
    const name = pick(ctx, row, "text");
    let g = groups.find((x) => x.name === name.value);
    if (!g) groups.push(g = { name: name.value, lang: name.lang, rows: [] });
    g.rows.push(row);
  }
  return groups;
}

export function sectionHtml(ctx, { section, rows }, plain = false) {
  const id = `cv-h-${section.id}`;
  let body;
  if (section.period) body = `<ul class="cv-list">${rows.map((r) => itemHtml(ctx, section, r)).join("")}</ul>`;
  else if (section.urlRequired) body = `<ul class="cv-list cv-tags">${tagItems(rows.map((r) => linkHtml(ctx, r)), plain)}</ul>`;
  else if (section.group && rows.some((r) => pick(ctx, r, "text").value)) {
    // Categories written: one block per category (a skill without one goes in a block with no title). Without any category the markup below is the one of 0.1.0.
    body = groupsOf(ctx, rows).map((g) => `<div class="cv-group">${g.name ? `<h3 class="cv-group-title"${langAttr(ctx, g.lang)}>${esc(g.name)}${plain ? pr(String(ctx.locale).startsWith("fr") ? " : " : ": ") : ""}</h3>` : ""}<ul class="cv-list cv-tags">${tagItems(g.rows.map((r) => tagHtml(ctx, section, r, plain)), plain)}</ul></div>`).join("");
  }
  else body = `<ul class="cv-list cv-tags">${tagItems(rows.map((r) => tagHtml(ctx, section, r, plain)), plain)}</ul>`;
  return `<section class="cv-section" aria-labelledby="${id}"><h2 id="${id}">${esc(ctx.t(section.t.tab))}</h2>${body}</section>`;
}

export const CSS = `
.cv{max-width:48rem;color:var(--v-fg);line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cv-bar{display:flex;justify-content:flex-end;margin:0 0 1.5rem}
.cv[data-cv-axis=center]{margin-inline:auto}.cv[data-cv-axis=center] .cv-bar{justify-content:center}
.cv-print{min-height:44px;padding:.5rem 1.25rem;border:2px solid var(--v-accent);border-radius:.5rem;background:var(--v-accent);color:var(--v-accent-fg);font:inherit;font-weight:600;cursor:pointer}
.cv-print[hidden]{display:none}
.cv-print:focus-visible,.cv a:focus-visible{outline:3px solid var(--v-fg);outline-offset:2px}
.cv,.cv *{overflow-wrap:anywhere}
.cv-section{margin:0 0 1.5rem;padding:2rem;background:var(--v-surface);border:1px solid var(--v-line);border-radius:1rem}
@media (max-width:40rem){.cv-section{padding:1rem;margin-bottom:1rem}}
.cv-section>h2{margin:0 0 .9rem;padding-bottom:.35rem;border-bottom:2px solid var(--v-accent);font-size:1.25rem;font-weight:700;line-height:1.3;break-after:avoid}
.cv-list{margin:0;padding:0;list-style:none}
.cv-item{margin:0 0 1.15rem;break-inside:avoid}
.cv-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:.15rem 1rem}
.cv-item h3{margin:0;font-size:1.05rem;font-weight:600;line-height:1.35}
.cv-period{color:var(--v-muted);font-size:.9rem}
.cv-meta{margin:.1rem 0 0;color:var(--v-muted)}
.cv-text{margin:.45rem 0 0;max-width:52ch}
.cv-text p{margin:0 0 .5rem}
.cv-tags{display:flex;flex-wrap:wrap;gap:.5rem}
.cv-tag{padding:.3rem .8rem;border:1px solid var(--v-line);border-radius:999px;background:color-mix(in srgb,var(--v-fg) 7%,transparent);break-inside:avoid}
.cv-level{margin-inline-start:.35rem;color:var(--v-muted);font-size:.9em}
.cv a{color:inherit;text-decoration:underline;text-decoration-color:var(--v-accent);text-decoration-thickness:2px;text-underline-offset:3px}
@media print{
@page{size:A4;margin:16mm}
html{color-scheme:light!important}
[data-skin-region="shell"]{display:block!important}
h1{color:#111!important;text-shadow:none!important}
html,body,[data-skin-root],[data-skin-region="shell"],[data-skin-region="main"],[data-skin-region="content"]{background:#fff!important;background-image:none!important;color:#111!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
[data-skin-region="header"],[data-skin-region="footer"],[data-skin-region="banner"],[data-skin-region="backdrop"],[data-skin-region="tray"],[data-testid="sound-control"],.cv-bar{display:none!important}
.cv[data-cv-axis=center]{margin-inline:0}
.cv-text{max-width:none}
.cv{--v-fg:#111;--v-muted:#444;--v-line:#aaa;--v-surface:#fff;max-width:none;color:#111;font-size:11pt;line-height:1.4}
.cv-section{margin:0 0 1.2rem;border:0!important;border-radius:0!important;box-shadow:none!important;background:none!important;padding:0!important}
.cv-tags{break-inside:avoid}
.cv-tag{background:#fff!important}
.cv a{text-decoration:underline}
.cv a[href^="http"]::after{content:" (" attr(href) ")";color:#444;font-size:.85em;text-transform:none;font-weight:400;letter-spacing:normal;overflow-wrap:anywhere}
}
`;

// ── L'en-tête d'identité ──────────────────────────────────────────────────────────────

/** The title of the page and of the printed document: "Name, job" (the language of the visitor first); only the name, or only the job, when the other is missing; empty without identity. */
export function identityTitle(ctx, identity) {
  return [identity.name, pick(ctx, { tr: identity.tr }, "title").value].filter(Boolean).join(", ");
}

/**
 * La ligne sous le titre : le lieu, puis chaque coordonnée dont l'état n'est pas « masquée ». Le courriel et le téléphone sont écrits en références de caractères
 * (le navigateur les lit comme du texte, un programme qui cherche « …@… » dans le code de la page ne les trouve pas) et ne sont répétés nulle part ailleurs.
 * Vide (rien n'est écrit) quand il n'y a rien à dire : un CV sans identité garde exactement son ancien code.
 */
export function identityHtml(ctx, identity) {
  const item = (state, inner) => `<li class="cv-id-item${state === "page" ? " cv-noprint" : ""}">${inner}</li>`;
  const items = [];
  if (identity.place) items.push(item("both", esc(identity.place)));
  if (identity.email && identity.emailState !== "hidden") items.push(item(identity.emailState, `<a href="${encodeChars(`mailto:${identity.email}`)}">${encodeChars(identity.email)}</a>`));
  if (identity.phone && identity.phoneState !== "hidden") items.push(item(identity.phoneState, `<a href="${encodeChars(phoneHref(identity.phone))}">${encodeChars(identity.phone)}</a>`));
  if (identity.profile && identity.profileState !== "hidden") items.push(item(identity.profileState, `<a href="${esc(identity.profile)}" rel="noopener noreferrer">${esc(ctx.t("profileLabel"))}</a>`));
  return items.length ? `<ul class="cv-id">${items.join("")}</ul>` : "";
}

/** The summary: a short text under the header, with no section title (it is the hook, not a list). The language of the visitor first, then the site's, then any; empty when nothing is written. */
export function summaryHtml(ctx, identity) {
  const { value, lang } = pick(ctx, { tr: Object.fromEntries(Object.entries(identity.summary ?? {}).map(([l, s]) => [l, { summary: s }])) }, "summary");
  // A visually hidden « Summary » heading (read by screen readers and résumé parsers, never drawn: not display:none): the plain section names, a continuous h1 > h2 outline.
  return value ? `<h2 class="cv-sr">${esc(ctx.t("fieldSummary"))}</h2><p class="cv-summary"${langAttr(ctx, lang)}>${esc(value)}</p>` : "";
}

/** Added to the sheet only when the header exists (otherwise the code of the page stays the one of version 0.1.0). */
const ID_CSS = `
.cv-id{display:flex;flex-wrap:wrap;gap:.25rem 1.5rem;margin:0 0 1rem;padding:0;list-style:none;color:var(--v-muted)}
.cv[data-cv-axis=center] .cv-id{justify-content:center}
@media print{.cv-noprint{display:none!important}.cv[data-cv-axis=center] .cv-id{justify-content:flex-start}}
`;

/** Added only when a summary is written (so a résumé without one keeps the 0.1.0 markup byte for byte). */
const SUMMARY_CSS = `
.cv-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0}
.cv-summary{margin:0 0 1.75rem;font-size:1.05rem;line-height:1.6;break-inside:avoid}
.cv[data-cv-axis=center] .cv-summary{max-width:52ch;margin-inline:auto;text-align:center}
@media print{.cv[data-cv-axis=center] .cv-summary{max-width:none;margin-inline:0;text-align:start}}
`;

/** Added only when a row has bullets (a résumé without any keeps the 0.1.0 markup byte for byte). One bullet is never split across two pages. */
const BULLETS_CSS = `
.cv-bullets{margin:.1rem 0 .5rem;padding-inline-start:1.3rem;list-style:disc}
.cv-bullets li{margin:0 0 .3rem;padding-inline-start:.2rem;break-inside:avoid}
@media print{.cv-bullets{margin-inline-start:.2rem}}
`;

/** Added only when a category is written. */
const GROUPS_CSS = `
.cv-group{margin:0 0 .9rem;break-inside:avoid}
.cv-group-title{margin:0 0 .4rem;font-size:1rem;font-weight:600;color:var(--v-muted)}
`;

/**
 * The plain print (added only when the person kept « Plain », the start of a new résumé): fixed system fonts, black and ONE accent, a fixed hierarchy
 * (section > job > detail), the tags as running text with their commas, and the page title and the decoration of the skin neutralised (`html:has(...)`), so that the print does not depend on the skin. The screen keeps the skin: only `.cv-pr` and `.cv-sep` are hidden there.
 */
const SOBER_CSS = `
.cv-pr{display:none}
@media print{
.cv[data-print=sober]{--v-accent:#1f3a5f;--v-fg:#111;--v-muted:#444;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;font-size:10.5pt;line-height:1.4;color:#111}
.cv[data-print=sober] h2{margin:0 0 .5rem;padding-bottom:.2rem;border-bottom:1px solid #111;color:#1f3a5f;font-size:12pt;font-weight:700;letter-spacing:.03em}
.cv[data-print=sober] h3{font-size:11pt;font-weight:700}
.cv[data-print=sober] .cv-period,.cv[data-print=sober] .cv-meta{font-size:10pt;color:#444}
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

/** The content of the page: the `html` block (sheet + résumé), the title (identity) and `empty`: no row shown. */
export async function renderPage(ctx) {
  const shown = await shownSections(ctx);
  if (!shown.length) return { empty: true, html: "", title: "" };   // nothing shown: the page does not exist for a visitor (404), no sentence without an action
  const identity = await loadIdentity(ctx);
  const title = identityTitle(ctx, identity);
  const header = identityHtml(ctx, identity);
  const summary = summaryHtml(ctx, identity);
  const plain = (await printStyleOf(ctx, identity)) === "sober";
  const body = shown.map((s) => sectionHtml(ctx, s, plain)).join("");
  const bar = `<div class="cv-bar"><button type="button" class="cv-print" data-cv-print hidden>${esc(ctx.t("pdfButton"))}</button></div>`;
  // The print title: the script of the page gives it to the document while printing (the browser proposes it as the name of the file).
  const printTitle = title ? ` data-cv-print-title="${esc(title)}"` : "";
  return { empty: false, title, html: `<style>${CSS}${header ? ID_CSS : ""}${summary ? SUMMARY_CSS : ""}${body.includes('class="cv-bullets"') ? BULLETS_CSS : ""}${body.includes('class="cv-group"') ? GROUPS_CSS : ""}${plain ? SOBER_CSS : ""}</style><div class="cv" data-cv${plain ? ' data-print="sober"' : ""}${printTitle}>${header}${bar}${summary}${body}</div>` };
}
