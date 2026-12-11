// The page of the cards (/cartes/<address of the article>) and the section in the editor of an article.
// The server finds the PUBLISHED article, cuts it into cards (split.mjs) for every ceiling of words, and writes the result in the page; the script of the page
// (scripts/cards.js) reads the look of the site on the probes, measures the real text and draws each card in a canvas; scripts/export.js makes the files
// (JPEG for Instagram, PNG), checks the contrast first (a warning and a second click, never a block) and hands them over (share sheet of a phone, else a download). Nothing is stored, nothing is sent.
//
// Publication rule: an article that is not published (a draft, an article taken down, a scheduled one) gives NO card, through the editor or by typing the address.
// The page reads articles only through `ctx.api.entries.list`, which returns published articles only, and checks the publication date once more. Every case
// that does not show cards gives the same answer, `NOT_FOUND`: the page of the site that does not exist, with nothing that tells a draft from an unknown address.

const v = new URL(import.meta.url).search; // the version of this file: a hot update reloads the neighbours too
const { splitArticle, LIMITS } = await import(`./split.mjs${v}`);
const { PROBES_HTML } = await import(`./probes.mjs${v}`);
const { closingCard } = await import(`./closing.mjs${v}`);
const { cardFileNames, zipName } = await import(`./names.mjs${v}`);

/** The one answer for "no cards here": no address, an unknown address, a draft, an article taken down, a blog without a public page. */
export const NOT_FOUND = Object.freeze({ notFound: true });

/** An address of an article or of a blog: lower-case letters (any alphabet), digits and dashes, as the core writes them. */
const SEGMENT = /^[\p{Ll}\p{Lo}\p{N}][\p{Ll}\p{Lo}\p{N}-]{0,199}$/u;
const BLOG = "blog";
const LIST_MAX = 200; // the core returns the 200 most recent published articles at most

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** A path of the site itself ("/uploads/…"), never another site: a picture from another site would block the drawing. */
const ownPath = (src) => (typeof src === "string" && /^\/(?!\/)[^\s"'<>\\]*$/.test(src) ? src : null);
const hasPage = (blog) => typeof blog?.basePath === "string";
const publishedNow = (e) => {
  const at = e?.publishedAt instanceof Date ? e.publishedAt : typeof e?.publishedAt === "string" ? new Date(e.publishedAt) : null;
  return !!at && Number.isFinite(at.getTime()) && at.getTime() <= Date.now();
};

/** The published article at this address, or null. `segments`: [address] or [blog, address] (when the site has several blogs). */
export async function findArticle(ctx, segments) {
  const segs = Array.isArray(segments) ? segments.map((s) => String(s)) : [];
  if (segs.length < 1 || segs.length > 2 || !segs.every((s) => SEGMENT.test(s))) return null;
  const slug = segs[segs.length - 1], key = segs.length === 2 ? segs[0] : null;
  const blogs = (await ctx.api.instances.list({ module: BLOG })).filter((b) => b.module === BLOG && hasPage(b) && (!key || b.key === key));
  for (const blog of blogs) {
    const entries = await ctx.api.entries.list({ instance: blog.key, locale: ctx.locale, limit: LIST_MAX });
    const entry = entries.find((e) => e?.slug === slug);
    if (entry && publishedNow(entry)) return { entry, blog };
  }
  return null;
}

/** The language of the article: the prefix of its path for a language other than the default one, else the default language. */
function articleLang(ctx, entry) {
  const first = String(entry.path ?? "").split("/")[1] ?? "";
  return (ctx.locales ?? []).includes(first) ? first : ctx.locale ?? ctx.defaultLocale ?? "en";
}

/** Every ceiling of words, from 45 down to 15 by 5: the script takes the first one whose text fits the cards at 46 px or more. */
export function variants(article) {
  const out = [];
  for (let w = LIMITS.maxWords; w >= LIMITS.minWords; w -= LIMITS.wordStep) out.push({ w, ...splitArticle({ ...article, cta: false, maxWords: w }) });
  return out;
}

const T_KEYS = {
  alt: "card.alt", failed: "page.failed",
  "title-truncated": "warn.title", "title-cut": "warn.title", "content-truncated": "warn.long", "heading-truncated": "warn.cut", "item-truncated": "warn.cut",
  "image-other": "warn.imageOther", "image-small": "warn.imageSmall", fonts: "warn.fonts", overflow: "warn.overflow",
  exportWorking: "export.working", exportDone: "export.done", exportShared: "export.shared", exportContrast: "export.contrast", exportHeavy: "export.heavy", exportFailed: "export.failed",
  exportUnmeasured: "export.unmeasured", exportAnywayJpeg: "export.anywayJpeg", exportAnywayPng: "export.anywayPng",
  "part-title": "part.title", "part-text": "part.text", "part-number": "part.number", "part-cta": "part.cta", "part-quote": "part.quote",
};

/** The names of the files, from the address of the article (names.mjs): `count` cards at most, in JPEG and in PNG, and the two zip files. */
export function fileNames(address, count) {
  return { jpeg: cardFileNames(address, count, "jpeg"), png: cardFileNames(address, count, "png"), zip: { jpeg: zipName(address, "jpeg"), png: zipName(address, "png") } };
}

/** What the script of the page needs, as plain data. */
export async function pageData(ctx, { entry }) {
  const lang = articleLang(ctx, entry);
  const site = await ctx.api.site(ctx.locale);
  const article = { title: entry.title ?? "", summary: entry.summary ?? "", body: entry.body ?? "", cover: ownPath(entry.cover), lang };
  const all = variants(article);
  const t = Object.fromEntries(Object.entries(T_KEYS).map(([k, key]) => [k, ctx.t(key)]));
  const most = Math.max(0, ...all.map((x) => x.cards.filter((c) => c.kind !== "cover").length)) + 2; // the opening card, the content, the closing card
  return {
    v: 1, lang, title: article.title,
    site: { name: site?.name ?? "", logo: ownPath(site?.logo) },
    cover: article.cover, coverOther: !!entry.cover && !article.cover,
    closing: closingCard({ text: ctx.setting("closingText"), lang, siteUrl: ctx.api.siteUrl }),
    variants: all.map(({ w, cards }) => ({ w, cards: cards.filter((c) => c.kind !== "cover") })),
    files: fileNames(entry.slug, most),
    warnings: [...new Set(all[0].warnings.map((x) => x.code))],
    empty: all[0].warnings.some((x) => x.code === "no-text"),
    t,
  };
}

const STYLE = `<style>
.bc{display:grid;gap:1rem}.bc>*{min-width:0}.bc p{margin:0}.bc [hidden]{display:none!important}
.bc-check{display:inline-flex;align-items:center;gap:.6rem;min-height:44px;cursor:pointer;justify-self:start}
.bc-check input{width:1.25rem;height:1.25rem;margin:0;accent-color:var(--v-accent)}
.bc-warn{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}.bc-warn:empty{display:none}
.bc-warn li{border-left:4px solid var(--v-warning,var(--v-accent));padding:.5rem .75rem;background:var(--v-surface)}
.bc-empty{display:flex;flex-wrap:wrap;align-items:center;gap:.75rem 1rem;padding:1rem;border:1px solid var(--v-line);border-radius:var(--sk-radius-card,.75rem)}
.bc-export{display:grid;gap:.5rem;justify-items:start}.bc-export[hidden]{display:none}
.bc-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem}
.bc-btn{min-height:44px;padding:.5rem 1.1rem;border-radius:var(--sk-radius-button,.6rem);border:1px solid var(--v-line,currentColor);background:transparent;color:inherit;font:inherit;cursor:pointer}
.bc-btn-main{background:var(--v-accent,#e8a23b);color:var(--v-accent-fg,#111);border-color:var(--v-accent,#e8a23b);font-weight:700}
.bc-btn:disabled{opacity:.6;cursor:default}.bc-btn[aria-busy="true"]{cursor:progress}
.bc-btn:focus-visible{outline:3px solid var(--v-accent);outline-offset:2px}
.bc-export-status{min-height:1.5em}.bc-export-status.bc-bad{border-left:4px solid var(--v-danger,var(--v-warning,var(--v-accent)));padding-left:.75rem}
.bc-strip{display:flex;gap:1rem;overflow-x:auto;margin:0;padding:.25rem .25rem 1rem;list-style:none;scroll-snap-type:x proximity}
.bc-strip li{flex:0 0 auto;scroll-snap-align:start}
.bc-strip canvas{display:block;width:min(270px,68vw);height:auto;border-radius:.4rem;box-shadow:0 1px 4px rgba(0,0,0,.35)}
.bc-strip:focus-visible{outline:3px solid var(--v-accent);outline-offset:2px}
.bc-probes{position:fixed;left:-30000px;top:0;width:1080px;height:1350px;overflow:hidden;visibility:hidden;pointer-events:none}
:where(.bc-probes) [data-skin-part]{display:block}
:where(.bc-probes) [data-skin-part="blog-cards.card"]{width:1080px;height:1350px;background-color:var(--v-bg,#121214);color:var(--v-fg,#f4f4f5);font-family:var(--v-font,sans-serif)}
:where(.bc-probes) [data-skin-part="blog-cards.card-title"]{font-family:var(--sk-font-heading,var(--v-font,sans-serif));font-weight:700}
:where(.bc-probes) [data-skin-part="blog-cards.card-number"]{box-sizing:border-box;width:160px;height:72px;padding:0 14px;background-color:var(--v-surface,#1c1c1f);border:1px solid var(--v-line,#3a3a3d);border-radius:36px;color:var(--v-fg,#f4f4f5)}
:where(.bc-probes) [data-skin-part="blog-cards.card-rule"]{width:120px;height:6px;background-color:var(--v-accent,#e8a23b)}
:where(.bc-probes) [data-skin-part="blog-cards.card-cover"]{border-radius:var(--sk-radius-media,0)}
:where(.bc-probes) [data-skin-part="blog-cards.card-cta"]{background-color:var(--v-accent,#e8a23b);color:var(--v-accent-fg,#111);border-radius:var(--sk-radius-button,1rem);font-family:var(--sk-font-heading,var(--v-font,sans-serif));font-weight:700}
:where(.bc-probes) [data-skin-part="blog-cards.card-logo"]{height:72px}
:where(.bc-probes) [data-skin-part="blog-cards.card-quote"]{font-family:var(--sk-font-heading,var(--v-font,sans-serif));font-style:italic}
</style>`;

/** The page of the cards. Every case without cards returns NOT_FOUND. */
export async function cardsPage(ctx, { segments } = {}) {
  const found = await findArticle(ctx, segments);
  if (!found) return NOT_FOUND;
  const data = await pageData(ctx, found);
  const empty = data.empty
    ? `<div class="bc-empty" role="status"><p>${esc(ctx.t("page.empty"))}</p></div>`
    : "";
  const html = `${STYLE}<div class="bc" data-bc="${esc(JSON.stringify(data))}">`
    + `<p>${esc(ctx.t("page.lead", { title: data.title }))}</p>${empty}`
    + `<label class="bc-check"><input type="checkbox" id="bc-closing" checked> ${esc(ctx.t("page.closing"))}</label>`
    + (data.empty ? "" : `<div class="bc-export" id="bc-export" hidden><div class="bc-actions">`
      + `<button type="button" class="bc-btn bc-btn-main" data-format="jpeg" disabled>${esc(ctx.t("page.jpeg"))}</button>`
      + `<button type="button" class="bc-btn" data-format="png" disabled>${esc(ctx.t("page.png"))}</button></div>`
      + `<p class="bc-export-status" id="bc-export-status" aria-live="polite"></p></div>`)
    + `<ul class="bc-warn" id="bc-warn"></ul>`
    + `<p id="bc-status" role="status">${esc(ctx.t("page.working"))}</p>`
    + `<noscript><p>${esc(ctx.t("page.noScript"))}</p></noscript>`
    + `<ol class="bc-strip" id="bc-strip" tabindex="0" aria-label="${esc(ctx.t("page.preview"))}"></ol>`
    + `<div class="bc-probes" aria-hidden="true">${PROBES_HTML}</div></div>`;
  return { title: ctx.t("page.title"), blocks: [{ type: "html", html }], scripts: ["cards.js", "export.js"], robots: "noindex" };
}

/** The section in the editor of a blog article: one button to the page of its cards, for a published article only. */
export async function cardsPanel(ctx, entry) {
  if (!entry?.published || !SEGMENT.test(String(entry.slug ?? "")) || !SEGMENT.test(String(entry.instance ?? ""))) return [];
  const base = ctx.instance?.basePath;
  if (typeof base !== "string") return [];
  const blogs = (await ctx.api.instances.list({ module: BLOG })).filter((b) => b.module === BLOG && hasPage(b));
  if (!blogs.some((b) => b.key === entry.instance)) return [];
  const segs = blogs.length > 1 ? [entry.instance, entry.slug] : [entry.slug];
  // The address of the article says its language ("/fr/blog/…" when French is not the default one): the page of the cards opens in that language too.
  const lang = String(entry.path ?? "").split("/")[1] ?? "";
  const prefix = lang !== ctx.defaultLocale && (ctx.locales ?? []).includes(lang) ? [lang] : [];
  const href = `/${[...prefix, base, ...segs].filter(Boolean).join("/")}`;
  return [{ type: "links", touch: true, items: [{ label: ctx.t("panel.open"), href }] }];
}
