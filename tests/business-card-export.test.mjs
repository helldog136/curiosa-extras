// Business cards, the files made by a real Chromium for the new layouts and themes: a PDF and a PNG (the one a save keeps) for each layout in three themes and in "My site"
// with the page background; the pixels of the PNG are the pixels of the PDF, the ground goes to the edge of the sheet (bleed), the weight stays under 1.5 MB with a real save,
// and nothing scrolls sideways at 390 px. Skipped, said loud, where Chromium and Playwright are missing. People and site are invented (Camille, Etoile Nord).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeTempDir } from "./helpers/tmp.mjs";
import { browser, closeBrowser } from "./helpers/dockBrowser.mjs";
import { world, act, openStudio, PEOPLE } from "./helpers/businessCardWorld.mjs";
import { startSite, decodePng, readPdf } from "./helpers/businessCardBrowser.mjs";
import { validatePng } from "../modules/business-card/lib/png.mjs";
import { getImages, listCards } from "../modules/business-card/lib/data.mjs";

after(closeBrowser);
const B = await browser();
const skip = B ? false : "Chromium or Playwright is missing on this machine: the files made by a real browser cannot be checked";
const TMP = makeTempDir("business-card-export-");
const MAX = 1_500_000;
const THEMES = { "Ink": ["#14161f", "#e8a23b"], "Sage": ["#e8efe4", "#2f6b4c"], "Powder rose": ["#fbe8ec", "#a82253"], "My site": null };
const hex = (rgb) => "#" + [...rgb].map((c) => c.toString(16).padStart(2, "0")).join("");

async function studio(viewport = { width: 1280, height: 900 }) {
  const w = world({ locale: "en" }), me = w.as(PEOPLE[0]);
  await act(me, "create", { name: "Camille" });
  const card = (await listCards(w.base))[0].card, link = await openStudio(me, card.slug), site = await startSite(w);
  const context = await B.newContext({ viewport, acceptDownloads: true, locale: "en" }), page = await context.newPage();
  await page.goto(`${site.url}/card/studio?theme=neon&lib=1${link.link.replace("/card/studio", "")}`);
  await page.waitForSelector("#card-studio[data-ready]", { timeout: 15000 });
  return { w, card, page, done: async () => { await context.close(); await site.close(); } };
}
const dl = async (page, click) => { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), click()]); const file = path.join(TMP, d.suggestedFilename()); await d.saveAs(file); return fs.readFileSync(file); };

for (const model of ["Classic", "Band", "Poster"]) {
  test(`${model}: PDF and PNG for three themes and for My site with its page background; same pixels, the ground reaches the edge of the sheet, under 1.5 MB, saved for real`, { skip, timeout: 240000 }, async (t) => {
    const s = await studio();
    try {
      await s.page.click(`.cs-pick-template [role="radio"][aria-label="${model}"]`);
      for (const [theme, colours] of Object.entries(THEMES)) {
        await s.page.click(`[role="radio"][aria-label="${theme}"]`);
        if (!colours) await s.page.locator('[data-for="site"] input').setChecked(true);
        await s.page.waitForTimeout(150);
        const pdf = readPdf(await dl(s.page, () => s.page.click("button.cs-btn-main")));
        assert.equal(pdf.pages.length, 1);
        await s.page.click("button.cs-btn-quiet");
        await s.page.waitForFunction(() => document.querySelector("#card-studio .cs-status")?.textContent === "Saved.", null, { timeout: 30000 });
        const kept = Buffer.from((await getImages(s.w.base, s.card.slug)).row.draft.front, "base64");
        const v = validatePng(new Uint8Array(kept));
        assert.deepEqual([v.ok, v.width, v.height, v.bleed], [true, 2150, 1441, true], `${theme}: ${JSON.stringify(v)}`);
        assert.ok(kept.length <= MAX, `${theme}: ${kept.length} bytes`);
        t.diagnostic(`${model}, ${theme}: ${(kept.length / 1e6).toFixed(2)} MB`);
        const png = decodePng(kept);
        assert.ok(png.rgb.equals(pdf.pages[0].rgb), `${theme}: the pixels of the PNG are the pixels of the PDF`);
        // the ground goes to the very edge of the 91 x 61 mm sheet: the four corners are drawn (not empty), and next to the trim line the ground is the same on both sides of it
        const at = (x, y) => [...png.rgb.subarray((y * png.width + x) * 3, (y * png.width + x) * 3 + 3)];
        for (const [x, y] of [[0, 0], [png.width - 1, 0], [0, png.height - 1], [png.width - 1, png.height - 1]]) assert.notDeepEqual(at(x, y), [0, 0, 0], `${theme}: corner ${x},${y} is drawn`);
        const near = (a, b) => a.every((c, i) => Math.abs(c - b[i]) <= 6);
        assert.ok(near(at(10, 700), at(130, 700)), `${theme}: the ground crosses the trim line (${at(10, 700)} / ${at(130, 700)})`);
        assert.ok(near(at(1075, 10), at(1075, 130)), `${theme}: the ground crosses the trim line at the top`);
        if (colours && model !== "Band") assert.equal(hex(at(0, 0)), colours[0], `${theme}: the corner is the colour of the theme`);
        if (colours && model === "Band") assert.equal(hex(at(0, png.height - 1)), colours[1], `${theme}: the band reaches the foot of the sheet`);
      }
    } finally { await s.done(); }
  });
}

test("390 px: nothing scrolls sideways for any layout and theme, the preview is 358 px wide at the start, shrinks once it sticks to the top, and shrinks more when a text field takes the keyboard", { skip, timeout: 120000 }, async () => {
  const s = await studio({ width: 390, height: 800 });
  try {
    const size = () => s.page.$eval("canvas.cs-canvas", (c) => { const r = c.getBoundingClientRect(); return { top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; });
    const start = await size();
    assert.ok(start.w >= 355 && start.w <= 360, `at the start the preview is as wide as the screen: ${start.w} px`);
    const wide = () => s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    for (const model of ["Classic", "Centred", "Band", "Poster"]) for (const theme of ["My site", "Ink", "Pure white", "Powder rose"]) {
      await s.page.click(`.cs-pick-template [role="radio"][aria-label="${model}"]`); await s.page.click(`[role="radio"][aria-label="${theme}"]`);
      assert.equal(await wide(), true, `${model} ${theme}`);
    }
    await s.page.evaluate(() => window.scrollTo(0, 0)); await s.page.waitForTimeout(300);
    await s.page.evaluate(() => window.scrollTo(0, 700));
    await s.page.waitForTimeout(400);
    const stuck = await size();
    assert.ok(stuck.top >= 0 && stuck.top <= 60, `the preview is stuck at the top: ${stuck.top}`);
    assert.ok(stuck.w <= 280 && stuck.w >= 240 && stuck.h <= 185, `once stuck it shrinks (${stuck.w} x ${stuck.h} px)`);
    // the keyboard: a text field takes the focus, the preview is smaller still
    await s.page.evaluate(() => window.scrollTo(0, 0));
    await s.page.waitForTimeout(300);
    assert.ok((await size()).w >= 355, "back to the top: the whole width again");
    await s.page.focus('input[type="text"]');
    assert.equal(await s.page.$eval("#card-studio", (e) => e.classList.contains("cs-kb")), true);
    await s.page.waitForTimeout(350);
    assert.ok((await size()).w < start.w * 0.5, `with the keyboard: ${(await size()).w} px`);
    await s.page.evaluate(() => document.activeElement.blur());
    await s.page.waitForFunction(() => !document.getElementById("card-studio").classList.contains("cs-kb"));
  } finally { await s.done(); }
});

test("the three pairings: the families the page has are used; the ones it lacks are replaced by the system font and said, never silently", { skip, timeout: 60000 }, async () => {
  const s = await studio();
  try {
    await s.page.click('.cs-pick-pair [role="radio"][aria-label="Editorial"]');
    await s.page.waitForTimeout(400);
    // the page of this test does not load the library: the note names exactly the families that are neither loaded nor installed (the same probe as the studio's)
    const missing = await s.page.evaluate(() => {
      const g = document.createElement("canvas").getContext("2d"), w = (f) => { g.font = `72px ${f}`; return g.measureText("mmmmmmmmmmlli WWW 0123").width; };
      return ["Cormorant Garamond", "Inter"].filter((f) => w(`"${f}", monospace`) === w("monospace") && w(`"${f}", serif`) === w("serif"));
    });
    assert.deepEqual(await s.page.$$eval(".cs-notes li", (l) => l.map((x) => x.textContent)), missing.length ? [`Font replaced: ${missing.join(", ")}.`] : [], "said, never silent");
  } finally { await s.done(); }
  const lib = await (async () => {
    const w = world({ locale: "en" }), me = w.as(PEOPLE[0]);
    await act(me, "create", { name: "Camille" });
    const card = (await listCards(w.base))[0].card, link = await openStudio(me, card.slug), site = await startSite(w);
    const context = await B.newContext({ viewport: { width: 1280, height: 900 }, locale: "en" }), page = await context.newPage();
    await page.goto(`${site.url}/card/studio?theme=light&lib=1${link.link.replace("/card/studio", "")}`);
    await page.waitForSelector("#card-studio[data-ready]");
    return { page, done: async () => { await context.close(); await site.close(); } };
  })();
  try {
    const want = { Editorial: ["Cormorant Garamond", "Inter"], Clean: ["DM Sans"], Poster: ["Oswald", "Work Sans"] };
    for (const [pair, families] of Object.entries(want)) {
      await lib.page.click(`.cs-pick-pair [role="radio"][aria-label="${pair}"]`);
      await lib.page.waitForFunction((fs) => fs.every((f) => [...document.fonts].some((x) => x.family === f && x.weight === "700" && x.status === "loaded")), families, { timeout: 10000 }).catch(async () => assert.fail(`${pair}: ${(await lib.page.evaluate(() => [...document.fonts].map((f) => `${f.family}:${f.weight}:${f.status}`))).join(" ")}`));
      await lib.page.waitForTimeout(200);
      assert.deepEqual(await lib.page.$$eval(".cs-notes li", (l) => l.map((x) => x.textContent)), [], `${pair}: its families are loaded by the site`);
    }
  } finally { await lib.done(); }
});
