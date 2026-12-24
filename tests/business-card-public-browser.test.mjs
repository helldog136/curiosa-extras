// The public card in a real Chromium: the picture, the two downloads, the PDF made in the VISITOR's browser (boxes, pixels, same bytes as the author's PDF), 390 px.
// Where Chromium and Playwright are missing (a bare machine), these tests are skipped, said loud; on the machines of the team they run.
// People, site and words are invented (Camille, Etoile Nord).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeTempDir } from "./helpers/tmp.mjs";
import { browser, closeBrowser } from "./helpers/dockBrowser.mjs";
import { world, act, openStudio, def, PEOPLE } from "./helpers/businessCardWorld.mjs";
import { startSite, decodePng, readPdf } from "./helpers/businessCardBrowser.mjs";
import { validatePng } from "../modules/business-card/lib/png.mjs";
import { getImages, listCards } from "../modules/business-card/lib/data.mjs";

after(closeBrowser);
const [CAMILLE] = PEOPLE;
const B = await browser();
const skip = B ? false : "Chromium or Playwright is missing on this machine (CI of the team has them): the public page is only checked in node";
const TMP = makeTempDir("business-card-public-browser-");
const dl = async (page, click) => { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), click()]); const file = path.join(TMP, d.suggestedFilename()); await d.saveAs(file); return { name: d.suggestedFilename(), bytes: fs.readFileSync(file) }; };

/** A card drawn and saved by its author in the studio, published; returns what the tests need, and the author's PDF (same card, downloaded in the studio). */
async function published({ lang = "en" } = {}) {
  const w = world({ locale: lang });
  const me = w.as(CAMILLE);
  await act(me, "create", { name: "Camille" });
  const card = (await listCards(w.base))[0].card;
  const link = await openStudio(me, card.slug);
  const site = await startSite(w);
  const author = await B.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, locale: lang });
  const studio = await author.newPage();
  await studio.goto(`${site.url}/card/studio${link.link.replace("/card/studio", "")}`);
  await studio.waitForSelector("#card-studio[data-ready]", { timeout: 15000 });
  await studio.fill('input[name="phrase"], #cs-phrase, .cs-input', "Des histoires pour les nuits calmes");
  const authorPdf = await dl(studio, () => studio.click("button.cs-btn-main"));
  await studio.click("button.cs-btn:not(.cs-btn-main)");
  await studio.waitForFunction(() => /^(Saved\.|Enregistré\.)$/.test(document.querySelector("#card-studio .cs-status")?.textContent ?? ""), null, { timeout: 30000 });
  await author.close();
  const done = await act(me, "publish", { id: card.slug });
  if (!done.ok) { await site.close(); assert.fail(JSON.stringify(done)); }
  return { w, me, card, site, authorPdf, close: () => site.close() };
}
async function visit(p, { viewport = { width: 1280, height: 900 }, lang = "en", query = "", slug = p.card.slug } = {}) {
  const context = await B.newContext({ viewport, acceptDownloads: true, locale: lang });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const response = await page.goto(`${p.site.url}/card/${slug}${query}`);
  return { context, page, errors, response };
}

test("public page: the published picture, its alternative text, a PNG link named after the card; the PNG is the stored one, byte for byte", { skip }, async () => {
  const p = await published();
  try {
    const v = await visit(p);
    assert.equal(v.response.status(), 200);
    await v.page.waitForSelector("#card-public[data-ready]");
    const img = v.page.locator("img.cp-card");
    assert.equal(await img.getAttribute("alt"), "Business card of Camille: Des histoires pour les nuits calmes");
    assert.deepEqual(await img.evaluate((e) => [e.naturalWidth, e.naturalHeight]), [2150, 1441]);
    assert.equal(await v.page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
    const f = await dl(v.page, () => v.page.click('a.cp-btn-main'));
    assert.equal(f.name, `carte-${p.card.slug}.png`);
    const stored = Buffer.from((await getImages(p.w.base, p.card.slug)).row.published.front, "base64");
    assert.equal(f.bytes.equals(stored), true, "the file is the stored picture");
    assert.deepEqual([validatePng(new Uint8Array(f.bytes)).ok, validatePng(new Uint8Array(f.bytes)).hasPhys], [true, true]);
    assert.deepEqual(v.errors, []);
    await v.context.close();
  } finally { await p.close(); }
});

test("PDF made in the visitor's browser: one page, MediaBox 91 x 61 mm, TrimBox 85 x 55, BleedBox 91 x 61; the pixels are the pixels of the stored PNG", { skip }, async () => {
  const p = await published();
  try {
    const v = await visit(p, { lang: "en" });
    await v.page.waitForSelector("#card-public[data-ready]");
    const f = await dl(v.page, () => v.page.click("#cp-pdf"));
    assert.equal(f.name, `carte-${p.card.slug}.pdf`);
    const pdf = readPdf(f.bytes);
    assert.equal(pdf.head, "%PDF-1.4");
    const mm = (pt) => Math.round((pt * 25.4) / 72 * 10) / 10;
    const nums = (box) => box.slice(1, -1).trim().split(/\s+/).map(Number);
    assert.deepEqual(nums(pdf.media).slice(2).map(mm), [91, 61]);
    assert.deepEqual(nums(pdf.trim).map(mm), [3, 3, 88, 58]);
    assert.deepEqual(nums(pdf.bleed).slice(2).map(mm), [91, 61]);
    assert.equal(pdf.pages.length, 1);
    assert.deepEqual([pdf.pages[0].width, pdf.pages[0].height], [2150, 1441]);
    const stored = Buffer.from((await getImages(p.w.base, p.card.slug)).row.published.front, "base64");
    const png = decodePng(stored);
    assert.equal(png.rgb.length, pdf.pages[0].rgb.length);
    assert.ok(png.rgb.equals(pdf.pages[0].rgb), "the same pixels, byte for byte");
    assert.equal(await v.page.textContent("#cp-status"), `File ready: carte-${p.card.slug}.pdf`);
    assert.deepEqual(v.errors, []);
    // nothing but the picture was asked of the server for it (no key, no other route)
    assert.ok(p.site.requests.filter((r) => !/^\/(card|m\/business-card\/(file|page-script))\//.test(r.url) && r.url !== "/favicon.ico").every((r) => r.url.startsWith("/m/business-card/studio-data") || r.url.startsWith("/m/business-card/save") || r.url.startsWith("/m/business-card/image") || r.url.startsWith("/uploads/")), JSON.stringify(p.site.requests));
    await v.context.close();
  } finally { await p.close(); }
});

test("the PDF of the visitor is the PDF of the author for the same card, byte for byte", { skip }, async () => {
  const p = await published();
  try {
    const v = await visit(p);
    await v.page.waitForSelector("#card-public[data-ready]");
    const f = await dl(v.page, () => v.page.click("#cp-pdf"));
    assert.equal(f.bytes.length, p.authorPdf.bytes.length);
    assert.ok(f.bytes.equals(p.authorPdf.bytes), "the same bytes: one function makes the PDF for the author and for the visitor");
    await v.context.close();
  } finally { await p.close(); }
});

test("a card that is not public, or does not exist, is the same 404 page; so is a card that was unpublished (no key, no hint)", { skip }, async () => {
  const p = await published();
  try {
    const seen = [];
    for (const slug of ["nobody-k3x9q2", "Not A Slug", p.card.slug]) {
      if (slug === p.card.slug) await act(p.me, "unpublish", { id: p.card.slug });
      const v = await visit(p, { slug: encodeURIComponent(slug) });
      seen.push([v.response.status(), await v.page.content()]);
      await v.context.close();
    }
    assert.deepEqual(seen.map((s) => s[0]), [404, 404, 404]);
    assert.ok(seen.every((s) => s[1] === seen[0][1]), "the same page");
    const file = await (await B.newContext()).request.get(`${p.site.url}/m/business-card/file/${p.card.slug}`);
    assert.equal(file.status(), 404);
    assert.equal(await file.text(), "Not found.");
  } finally { await p.close(); }
});

for (const lang of ["en", "fr"]) {
  test(`phone width (390 px, ${lang}): the card fits, both buttons are at least 44 px high and nothing scrolls sideways`, { skip }, async () => {
    const p = await published({ lang });
    try {
      for (const theme of ["light", "dark"]) {
        const v = await visit(p, { viewport: { width: 390, height: 800 }, lang, query: `?theme=${theme}` });
        await v.page.waitForSelector("#card-public[data-ready]");
        assert.ok(await v.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll");
        for (const sel of ["a.cp-btn-main", "#cp-pdf"]) {
          const box = await v.page.locator(sel).boundingBox();
          assert.ok(box.height >= 44 && box.width >= 44, `${sel} ${JSON.stringify(box)}`);
        }
        const img = await v.page.locator("img.cp-card").boundingBox();
        assert.ok(img.width <= 390 && img.width > 300, JSON.stringify(img));
        await v.context.close();
      }
    } finally { await p.close(); }
  });
}
