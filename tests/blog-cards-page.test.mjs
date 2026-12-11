// Carousel cards: the page of the cards, the section of the editor, the closing card and the script of the page (read as a file: it runs in the browser).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import def from "../modules/blog-cards/index.mjs";
import { NOT_FOUND, findArticle, variants } from "../modules/blog-cards/page.mjs";
import { closingCard, closingDefault, siteAddress, CLOSING_MAX_CHARS } from "../modules/blog-cards/closing.mjs";
import { PART_IDS } from "../modules/blog-cards/probes.mjs";
import { LIMITS, countWords } from "../modules/blog-cards/split.mjs";

const DIR = new URL("../modules/blog-cards/", import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, DIR), "utf8"));
const fr = read("locales/fr.json"), en = read("locales/en.json");
const SCRIPT = fs.readFileSync(new URL("scripts/cards.js", DIR), "utf8");
const DAY = 86_400_000;

const BLOG = { id: "i1", key: "blog", module: "blog", basePath: "blog", name: "Blog" };
const entry = (slug, extra = {}) => ({
  id: `e-${slug}`, slug, title: `Le carnet de ${slug}`, summary: "Un carnet ouvert le matin.", path: `/blog/${slug}`, cover: "/uploads/carnet.webp",
  body: "Le matin, Camille ouvre son carnet. Elle écrit trois lignes.\n\n## Le soir\n\netoile_nord relit les pages.", publishedAt: new Date(Date.now() - DAY), ...extra,
});
function ctxFor({ entries = [entry("carnet")], blogs = [BLOG], settings = {}, locale = "fr" } = {}) {
  const ctx = fakeCtx({ key: "cartes", entries, instances: blogs, settings, locale, messages: locale === "fr" ? fr : en, siteUrl: "https://lune-douce.example/" });
  ctx.instance.basePath = "cartes";
  ctx.api.instances.list = async ({ module } = {}) => blogs.filter((b) => !module || b.module === module);
  ctx.api.site = async () => ({ name: "Lune douce", tagline: "", logo: null });
  return ctx;
}
const dataOf = (page) => JSON.parse(/data-bc="([^"]*)"/.exec(page.blocks[0].html)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));

test("the page of a published article: no index, one script, the probes, the cards for every ceiling, the closing sentence", async () => {
  const page = await def.page(ctxFor(), { segments: ["carnet"] });
  assert.equal(page.robots, "noindex");
  assert.deepEqual(page.scripts, ["cards.js", "export.js"]);
  assert.equal(page.title, "Cartes de carrousel");
  const html = page.blocks[0].html;
  for (const id of PART_IDS) assert.ok(html.includes(`data-skin-part="${id}"`), id);
  assert.match(html, /<input type="checkbox" id="bc-closing" checked> Ajouter la carte finale/);
  assert.ok(!/<script/i.test(html), "no script written in the page: the core serves cards.js");
  const data = dataOf(page);
  assert.deepEqual(data.variants.map((v) => v.w), [45, 40, 35, 30, 25, 20, 15]);
  assert.ok(data.variants.every((v) => v.cards.every((c) => c.kind !== "cover" && c.kind !== "cta")), "the page adds the opening and the closing card itself");
  assert.deepEqual(data.closing, { before: "Tu veux en savoir plus ? viens sur mon site à l'adresse", address: "lune-douce.example", after: "" });
  assert.equal(data.cover, "/uploads/carnet.webp");
  assert.equal(data.lang, "fr");
  assert.equal(data.empty, false);
  assert.equal(data.t.alt, "Carte {n} sur {total}. {text}");
});

test("every case without cards is the same 'not found'", async () => {
  const ctx = ctxFor({ entries: [entry("carnet"), entry("plus-tard", { publishedAt: new Date(Date.now() + DAY) }), entry("sans-date", { publishedAt: null })] });
  for (const segments of [[], ["inconnu"], ["plus-tard"], ["sans-date"], ["autre-blog", "carnet"], ["a", "b", "c"], ["../carnet"], ["<b>"]]) {
    assert.equal(await def.page(ctx, { segments }), NOT_FOUND, segments.join("/"));
  }
  // A blog without a public page shows nothing of its articles.
  assert.equal(await def.page(ctxFor({ blogs: [{ ...BLOG, basePath: null }] }), { segments: ["carnet"] }), NOT_FOUND);
  // Another module that happens to be listed is never read as a blog.
  assert.equal(await findArticle(ctxFor({ blogs: [{ ...BLOG, module: "pages" }] }), ["carnet"]), null);
});

test("defence in depth: even if the reading of the site returned drafts or planned articles, only the published one has cards", async () => {
  // A stand-in for a core that would regress: entries.list returns everything, whatever its state.
  const mixed = [
    entry("publie"),
    entry("brouillon", { publishedAt: null }),
    entry("sans-date", { publishedAt: undefined }),
    entry("date-illisible", { publishedAt: "pas une date" }),
    entry("programme", { publishedAt: new Date(Date.now() + DAY) }),
    entry("programme-texte", { publishedAt: new Date(Date.now() + DAY).toISOString() }),
  ];
  const ctx = ctxFor({ entries: mixed });
  assert.equal((await findArticle(ctx, ["publie"]))?.entry.slug, "publie");
  assert.notEqual((await def.page(ctx, { segments: ["publie"] })).notFound, true);
  for (const slug of ["brouillon", "sans-date", "date-illisible", "programme", "programme-texte"]) {
    assert.equal(await findArticle(ctx, [slug]), null, slug);
    assert.equal(await def.page(ctx, { segments: [slug] }), NOT_FOUND, slug);
  }
  // An article taken back to draft keeps its first date in the core: the reading of the site carries no state, so only the core's filter
  // (proved by tests/blog-cards-publication.test.mjs) keeps it out. This test cannot tell it from a published one, and does not claim to.
});

test("the address of an article in one of several blogs, and the language of the article", async () => {
  const blogs = [BLOG, { ...BLOG, id: "i2", key: "notes", basePath: "notes" }];
  const ctx = ctxFor({ blogs, entries: [entry("carnet", { path: "/en/notes/carnet" })] });
  ctx.locales = ["fr", "en"];
  const page = await def.page(ctx, { segments: ["notes", "carnet"] });
  assert.equal(dataOf(page).lang, "en");
  assert.equal(dataOf(page).closing.before, "Want to know more? Come to my site at");
});

test("the closing sentence: the setting replaces it, the marker of the address in either language, a sentence without the address", async () => {
  const own = dataOf(await def.page(ctxFor({ settings: { closingText: "Tout l'article sur [ADDRESS], à bientôt" } }), { segments: ["carnet"] }));
  assert.deepEqual(own.closing, { before: "Tout l'article sur", address: "lune-douce.example", after: ", à bientôt" });
  assert.deepEqual(closingCard({ text: "Lisez la suite sur le site", lang: "fr", siteUrl: "https://x.example" }), { before: "Lisez la suite sur le site", address: "", after: "" });
  assert.deepEqual(closingCard({ text: "  ", lang: "en", siteUrl: "http://x.example/blog/" }), { before: "Want to know more? Come to my site at", address: "x.example/blog", after: "" });
  assert.deepEqual(closingCard({ text: "Une\nligne\u0007 [adresse] puis [adresse]", siteUrl: "https://x.example" }), { before: "Une ligne", address: "x.example", after: "puis" });
  assert.equal(closingCard({ text: "é".repeat(500) }).before.length, CLOSING_MAX_CHARS);
  assert.equal(closingDefault("fr-BE"), "Tu veux en savoir plus ? viens sur mon site à l'adresse [adresse]");
  assert.equal(closingDefault("de"), closingDefault("en"));
  for (const [url, out] of [["https://example.test/", "example.test"], ["https://www.example.test", "www.example.test"], ["http://example.test:8080/x/?a=1#b", "example.test:8080/x"], ["", ""]]) assert.equal(siteAddress(url), out);
});

test("an article without text: the empty state says what to do, with no address of the administration", async () => {
  const page = await def.page(ctxFor({ entries: [entry("vide", { summary: "", body: "![photo](/uploads/a.webp)\n\n```\ncode\n```" })] }), { segments: ["vide"] });
  const html = page.blocks[0].html;
  assert.match(html, /<div class="bc-empty" role="status"><p>Aucun texte à découper : ajoutez du texte à l&#39;article\.<\/p><\/div>/);
  assert.ok(!/\/admin|e-vide/.test(html), "the public page shows no path of the administration and no number of the article");
  assert.equal(dataOf(page).empty, true);
});

test("what comes from the article is escaped, and a picture from another site is left out", async () => {
  const page = await def.page(ctxFor({ entries: [entry("piege", { title: `"><img src=x onerror=alert(1)>`, cover: "https://autre.example/a.jpg" })] }), { segments: ["piege"] });
  const html = page.blocks[0].html;
  assert.ok(!html.includes("<img"), "no tag from the article");
  const data = dataOf(page);
  assert.equal(data.cover, null);
  assert.equal(data.coverOther, true);
  for (const cover of ["//autre.example/a.jpg", "javascript:alert(1)", "/uploads/a b.jpg"]) assert.equal(dataOf(await def.page(ctxFor({ entries: [entry("c", { cover })] }), { segments: ["c"] })).cover, null, cover);
});

test("the ceilings of words go from 45 down to 15, and a lower ceiling never gives a longer card", () => {
  const body = Array.from({ length: 12 }, (_, i) => `Phrase ${i + 1} du carnet de Camille, avec quelques mots de plus pour remplir la carte.`).join(" ");
  const all = variants({ title: "Carnet", summary: "", body, lang: "fr" });
  for (const v of all) for (const c of v.cards.filter((x) => x.paragraphs)) assert.ok(countWords(c.paragraphs.join(" ")) <= v.w, `${v.w}`);
  assert.ok(all.at(-1).w === LIMITS.minWords);
});

test("the section of the editor: one button to the cards of a published article, nothing otherwise", async () => {
  const ctx = ctxFor();
  const target = { id: "e1", title: "Carnet", slug: "carnet", path: "/blog/carnet", instance: "blog", published: true };
  assert.deepEqual(await def.entryPanels.cards.render(ctx, target), [{ type: "links", touch: true, items: [{ label: "Préparer les cartes", href: "/cartes/carnet" }] }]);
  assert.deepEqual(await def.entryPanels.cards.render(ctx, { ...target, published: false }), []);
  assert.deepEqual(await def.entryPanels.cards.render(ctx, { ...target, slug: "x/../y" }), []);
  const two = ctxFor({ blogs: [BLOG, { ...BLOG, key: "notes", basePath: "notes" }] });
  assert.equal((await def.entryPanels.cards.render(two, target))[0].items[0].href, "/cartes/blog/carnet");
  const french = ctxFor();
  Object.assign(french, { defaultLocale: "en", locales: ["en", "fr"] });
  assert.equal((await def.entryPanels.cards.render(french, { ...target, path: "/fr/blog/carnet" }))[0].items[0].href, "/fr/cartes/carnet", "the page opens in the language of the article");
  const noPage = ctxFor();
  noPage.instance.basePath = null;
  assert.deepEqual(await def.entryPanels.cards.render(noPage, target), []);
});

test("the script of the page: a small file of the module, no network, no storage, no code from text", () => {
  assert.ok(Buffer.byteLength(SCRIPT) <= 32 * 1024, "the core serves 32 KB at most");
  for (const bad of [/\beval\s*\(/, /new Function/, /\bfetch\s*\(/, /XMLHttpRequest/, /localStorage|sessionStorage|indexedDB/, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, /https?:\/\//, /\bimport\s*\(/]) {
    assert.ok(!bad.test(SCRIPT.replace(/^\s*\/\/.*$/gm, "")), `${bad}`);
  }
  for (const key of ["card.alt", "page.failed", "warn.title", "warn.long", "warn.cut", "warn.imageOther", "warn.imageSmall", "warn.fonts", "warn.overflow"]) assert.ok(fr[key] && en[key], key);
  for (const id of PART_IDS) assert.ok(SCRIPT.includes(`"${id}"`), `${id} is read by the script`);
});
