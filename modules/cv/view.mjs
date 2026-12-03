// Curriculum vitae : la page publique. Elle n'affiche que les lignes que la personne a choisi d'afficher (`shown`) ;
// une liste sans ligne affichée n'existe pas sur la page. Aucune coordonnée (courriel, téléphone, adresse) : elles viendront avec les réglages de vie privée.
// La vue d'impression est la page elle-même : une feuille `@media print` (A4, fond blanc, texte sombre, polices et couleur d'accent du skin, liens écrits en toutes lettres)
// masque l'en-tête, le pied et la navigation du site. Le bouton « Imprimer ou enregistrer en PDF » appelle l'impression par scripts/cv.js (même origine, aucun script en ligne).

// Chaque fichier voisin est importé AVEC la version du fichier principal : sinon une mise à jour à chaud garderait l'ancien (voir docs/HOT-UPDATE.md).
const v = new URL(import.meta.url).search;
const { periodLabel } = await import(`./text.mjs${v}`);
const { SECTIONS, LEVEL_KEY } = await import(`./sections.mjs${v}`);
const { loadRows } = await import(`./data.mjs${v}`);

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/** Le texte d'une ligne : la langue de la personne qui visite d'abord, puis celle du site, puis n'importe laquelle. Renvoie aussi la langue choisie (pour `lang`). */
export function pick(ctx, row, field) {
  for (const l of [ctx.locale, ctx.defaultLocale, ...Object.keys(row.tr)]) {
    const value = row.tr[l]?.[field];
    if (value) return { value, lang: l };
  }
  return { value: "", lang: ctx.locale };
}
/** `lang` n'est écrit que si le texte n'est pas dans la langue de la page (repli) : les lecteurs d'écran le prononcent alors correctement. */
const langAttr = (ctx, lang) => (lang && lang !== ctx.locale ? ` lang="${esc(lang)}"` : "");

/** Les lignes affichées de chaque liste ; une ligne sans titre n'a rien à dire et n'est pas écrite. */
export async function shownSections(ctx) {
  const out = [];
  for (const section of SECTIONS) {
    const rows = (await loadRows(ctx, section)).filter((r) => r.shown && pick(ctx, r, "title").value);
    if (rows.length) out.push({ section, rows });
  }
  return out;
}

function paragraphs(ctx, row) {
  const { value, lang } = pick(ctx, row, "text");
  if (!value) return "";
  const body = value.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  return `<div class="cv-text"${langAttr(ctx, lang)}>${body}</div>`;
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

function tagHtml(ctx, section, row) {
  const title = pick(ctx, row, "title");
  const level = row.level ? ` <span class="cv-level">${esc(ctx.t(LEVEL_KEY[row.level]))}</span>` : "";
  return `<li class="cv-tag"><span${langAttr(ctx, title.lang)}>${esc(title.value)}</span>${level}</li>`;
}

function linkHtml(ctx, row) {
  const title = pick(ctx, row, "title");
  return `<li class="cv-tag"><a href="${esc(row.url)}" rel="noopener noreferrer"${langAttr(ctx, title.lang)}>${esc(title.value)}</a></li>`;
}

export function sectionHtml(ctx, { section, rows }) {
  const id = `cv-h-${section.id}`;
  let body;
  if (section.period) body = `<ul class="cv-list">${rows.map((r) => itemHtml(ctx, section, r)).join("")}</ul>`;
  else if (section.urlRequired) body = `<ul class="cv-list cv-tags">${rows.map((r) => linkHtml(ctx, r)).join("")}</ul>`;
  else body = `<ul class="cv-list cv-tags">${rows.map((r) => tagHtml(ctx, section, r)).join("")}</ul>`;
  return `<section class="cv-section" aria-labelledby="${id}"><h2 id="${id}">${esc(ctx.t(section.t.tab))}</h2>${body}</section>`;
}

export const CSS = `
.cv{max-width:48rem;color:var(--v-fg);line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cv-bar{display:flex;justify-content:flex-end;margin:0 0 1.5rem}
.cv-print{min-height:44px;padding:.5rem 1.25rem;border:2px solid var(--v-accent);border-radius:.5rem;background:var(--v-accent);color:var(--v-accent-fg);font:inherit;font-weight:600;cursor:pointer}
.cv-print[hidden]{display:none}
.cv-print:focus-visible,.cv a:focus-visible{outline:3px solid var(--v-fg);outline-offset:2px}
.cv,.cv *{overflow-wrap:anywhere}
.cv-section{margin:0 0 2rem;padding:.1rem 0}
.cv-section>h2{margin:0 0 .9rem;padding-bottom:.35rem;border-bottom:2px solid var(--v-accent);font-size:1.25rem;font-weight:700;line-height:1.3;break-after:avoid}
.cv-list{margin:0;padding:0;list-style:none}
.cv-item{margin:0 0 1.15rem;break-inside:avoid}
.cv-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:.15rem 1rem}
.cv-item h3{margin:0;font-size:1.05rem;font-weight:600;line-height:1.35}
.cv-period{color:var(--v-muted);font-size:.9rem}
.cv-meta{margin:.1rem 0 0;color:var(--v-muted)}
.cv-text{margin:.45rem 0 0}
.cv-text p{margin:0 0 .5rem}
.cv-tags{display:flex;flex-wrap:wrap;gap:.5rem}
.cv-tag{padding:.3rem .8rem;border:1px solid var(--v-line);border-radius:999px;background:var(--v-surface);break-inside:avoid}
.cv-level{margin-inline-start:.35rem;color:var(--v-muted);font-size:.9em}
.cv a{color:inherit;text-decoration:underline;text-decoration-color:var(--v-accent);text-decoration-thickness:2px;text-underline-offset:3px}
@media print{
@page{size:A4;margin:16mm}
html{color-scheme:light!important}
[data-skin-region="shell"]{display:block!important}
h1{color:#111!important;text-shadow:none!important}
html,body,[data-skin-root],[data-skin-region="shell"],[data-skin-region="main"],[data-skin-region="content"]{background:#fff!important;background-image:none!important;color:#111!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
[data-skin-region="header"],[data-skin-region="footer"],[data-skin-region="banner"],[data-skin-region="backdrop"],[data-skin-region="tray"],[data-testid="sound-control"],.cv-bar{display:none!important}
.cv{--v-fg:#111;--v-muted:#444;--v-line:#aaa;--v-surface:#fff;max-width:none;color:#111;font-size:11pt;line-height:1.4}
.cv-section{margin:0 0 1.2rem;border:0!important;box-shadow:none!important;background:none!important;padding:0}
.cv-tags{break-inside:avoid}
.cv-tag{background:#fff}
.cv a{text-decoration:underline}
.cv a[href^="http"]::after{content:" (" attr(href) ")";color:#444;font-size:.85em;text-transform:none;font-weight:400;letter-spacing:normal;overflow-wrap:anywhere}
}
`;

/** Le contenu de la page : le bloc `html` (feuille + CV) et ce qui sert au titre. `empty` : aucune ligne affichée. */
export async function renderPage(ctx) {
  const shown = await shownSections(ctx);
  if (!shown.length) return { empty: true, html: "" };   // nothing shown: the page does not exist for a visitor (404), no sentence without an action
  const bar = `<div class="cv-bar"><button type="button" class="cv-print" data-cv-print hidden>${esc(ctx.t("pdfButton"))}</button></div>`;
  return { empty: false, html: `<style>${CSS}</style><div class="cv" data-cv>${bar}${shown.map((s) => sectionHtml(ctx, s)).join("")}</div>` };
}
