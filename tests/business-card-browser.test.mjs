// Business cards in a real Chromium: the studio is served by a small site (businessCardBrowser.mjs) on top of the real routes of the module.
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
const skip = B ? false : "Chromium or Playwright is missing on this machine (CI of the team has them): the drawing, the files and the layout are only checked in node";
const TMP = makeTempDir("business-card-browser-");

async function studio({ lang = "en", query = "", viewport = { width: 1280, height: 900 }, save = true } = {}) {
  const w = world({ locale: lang });
  const me = w.as(CAMILLE);
  await act(me, "create", { name: "Camille" });
  const card = (await listCards(w.base))[0].card;
  const link = await openStudio(me, card.slug);
  const site = await startSite(w);
  const context = await B.newContext({ viewport, acceptDownloads: true, locale: lang });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const open = async (hash = link.link.replace("/card/studio", "")) => { await page.goto(`${site.url}/card/studio${query}${hash}`); };
  await open();
  await page.waitForSelector("#card-studio[data-ready], #cs-boot.cs-bad", { timeout: 15000 });
  const done = async () => { await context.close(); await site.close(); };
  return { w, me, card, link, site, page, errors, open, done };
}
const openMore = async (page) => { if (!(await page.$eval("details.cs-more", (d) => d.open))) await page.click("details.cs-more > summary"); };
const radios = (page, group) => page.$$eval(`[role="radiogroup"].cs-pick-${group} [role="radio"]`, (l) => l.map((b) => [b.getAttribute("aria-label"), b.getAttribute("aria-checked"), b.tabIndex]));
const dl = async (page, click) => { const [d] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), click()]); const file = path.join(TMP, d.suggestedFilename()); await d.saveAs(file); return { name: d.suggestedFilename(), bytes: fs.readFileSync(file) }; };
const pngPhys = (buf) => { let pos = 8; while (pos < buf.length) { const len = buf.readUInt32BE(pos), type = buf.toString("latin1", pos + 4, pos + 8); if (type === "pHYs") return { x: buf.readUInt32BE(pos + 8), y: buf.readUInt32BE(pos + 12), unit: buf[pos + 16] }; pos += 12 + len; } return null; };

test("studio: the key leaves the address, the preview is drawn, three texts, thumbnails, ONE main button and a quiet Save are visible at the start, \"More options\" is folded", { skip }, async () => {
  const s = await studio();
  try {
    assert.equal(await s.page.evaluate(() => location.hash), "", "the key is not in the address any more");
    assert.ok(!(await s.page.evaluate(() => location.href)).match(/[0-9a-f]{32}/));
    assert.equal(await s.page.$$eval(".cs-notes li", (l) => l.length), 0, "the logo and the QR code of the site are drawn");
    assert.ok(!s.site.requests.some((r) => /[0-9a-f]{32}/.test(r.url) && !r.url.startsWith("/m/business-card/page-script/")), "the key never goes in a URL sent to the server: " + JSON.stringify(s.site.requests.filter((r) => /[0-9a-f]{32}/.test(r.url))));
    const canvas = await s.page.evaluate(() => { const c = document.querySelector("canvas.cs-canvas"); return { w: c.width, h: c.height }; });
    assert.deepEqual(canvas, { w: 2150, h: 1441 });
    const colours = await s.page.evaluate(() => { const c = document.querySelector("canvas.cs-canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, set = new Set(); for (let i = 0; i < d.length; i += 4 * 997) set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); return [...set].length; });
    assert.ok(colours > 4, `${colours} colours sampled`);
    // the start: three text fields, the thumbnails (4 layouts, 9 themes, 4 pairings), Download (the only full button), Save, and the summary of "More options"
    const visible = await s.page.evaluate(() => [...document.querySelectorAll("#card-studio input, #card-studio button, #card-studio select, #card-studio textarea, #card-studio summary")].filter((e) => e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true })).map((e) => e.tagName === "BUTTON" && e.getAttribute("role") === "radio" ? "radio" : e.tagName === "SUMMARY" ? "summary" : `${e.tagName}:${e.type === "text" ? "text" : e.type === "checkbox" ? "switch" : e.textContent}`));
    const counts = visible.reduce((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
    assert.deepEqual(counts, { radio: 17, "INPUT:text": 3, "INPUT:switch": 1, summary: 1, "BUTTON:Download the card": 1, "BUTTON:Save": 1 }, JSON.stringify(visible));
    assert.equal(await s.page.$$eval("#card-studio .cs-btn-main", (l) => l.length), 1, "ONE main button");
    assert.equal(await s.page.inputValue(await s.page.getAttribute('label:text-is("Sentence on the card")', "for").then((f) => `#${f}`)), "Des histoires pour les nuits calmes");
    assert.equal(await s.page.$eval("details.cs-more", (d) => d.open), false);
    assert.equal(await s.page.$eval("details.cs-more > summary", (d) => d.textContent), "More optionsColours, logo, QR code, printing, preview", "\"More options\" says what it holds");
    assert.deepEqual(await radios(s.page, "theme"), [["My site", "true", 0], ...["Ivory", "Ink", "Sage", "Ocean", "Plum", "Pure white", "Graphite", "Powder rose"].map((n) => [n, "false", -1])]);
    assert.deepEqual(s.errors, []);
  } finally { await s.done(); }
});

test("studio: More options opens with at most 5 fields and 10 chips per section; a layout, a theme and a pairing are chosen by thumbnail, said by aria-checked and drawn in the preview", { skip }, async () => {
  const s = await studio();
  try {
    await openMore(s.page);
    for (const id of ["text", "colors", "logo", "qr", "back", "print"]) {
      const m = await s.page.$eval(`section[data-section="${id}"]`, (d) => ({ fields: d.querySelectorAll(":scope > .cs-field").length, chips: d.querySelectorAll(".cs-sw").length, wide: document.documentElement.scrollWidth > innerWidth }));
      assert.ok(m.fields >= 1 && m.fields <= 5, `${id}: ${m.fields} fields`);
      assert.ok(m.chips <= 10, `${id}: ${m.chips} chips`);
      assert.equal(m.wide, false, `${id}: no sideways scroll`);
    }
    assert.equal(await s.page.$$eval('section[data-section="colors"] .cs-sw', (e) => e.length), 10);
    const before = await s.page.evaluate(() => { const c = document.querySelector("canvas.cs-canvas"); return c.toDataURL().length; });
    await s.page.click('.cs-pick-template [role="radio"][aria-label="Poster"]');
    await s.page.waitForFunction((n) => document.querySelector("canvas.cs-canvas").toDataURL().length !== n, before);
    assert.deepEqual((await radios(s.page, "template")).map((r) => r.slice(0, 2)), [["Classic", "false"], ["Centred", "false"], ["Band", "false"], ["Poster", "true"]]);
    await s.page.click('[role="radio"][aria-label="Ink"]');
    assert.deepEqual((await radios(s.page, "theme"))[2].slice(0, 2), ["Ink", "true"]);
    assert.equal(await s.page.locator('[data-for="site"]').isHidden(), true, "the page background belongs to My site");
    await s.page.click('[role="radio"][aria-label="Editorial"]');
    assert.deepEqual((await radios(s.page, "pair")).map((r) => r[1]), ["false", "true", "false", "false"]);
  } finally { await s.done(); }
});

test("thumbnails: role=radio with a name, one tab stop, the arrows, Home and End choose and move, a ring AND a tick mark the chosen one (not the colour only), 44 px targets", { skip }, async () => {
  const s = await studio({ lang: "fr" });
  try {
    assert.deepEqual((await radios(s.page, "theme")).map((r) => r[0]), ["Mon site", "Ivoire", "Encre", "Sauge", "Océan", "Prune", "Blanc net", "Graphite", "Rose poudré"]);
    assert.deepEqual((await radios(s.page, "template")).map((r) => r[0]), ["Classique", "Centré", "Bandeau", "Affiche"]);
    assert.equal(await s.page.$$eval('[role="radiogroup"]', (l) => l.filter((g) => g.getAttribute("aria-labelledby") && document.getElementById(g.getAttribute("aria-labelledby")).textContent).length), 3, "each group is named by its title");
    const tabStops = () => s.page.$$eval('[role="radiogroup"].cs-pick-theme [role="radio"]', (l) => l.filter((b) => b.tabIndex === 0).length);
    assert.equal(await tabStops(), 1);
    await s.page.focus('.cs-pick-theme [aria-label="Mon site"]');
    await s.page.keyboard.press("ArrowRight");
    assert.deepEqual((await radios(s.page, "theme"))[1].slice(0, 2), ["Ivoire", "true"]);
    assert.equal(await s.page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Ivoire", "the focus follows");
    await s.page.keyboard.press("ArrowDown"); await s.page.keyboard.press("End");
    assert.equal(await s.page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Rose poudré");
    await s.page.keyboard.press("ArrowRight");
    assert.equal(await s.page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Mon site", "it wraps round");
    await s.page.keyboard.press("ArrowLeft");
    assert.deepEqual((await radios(s.page, "theme")).filter((r) => r[1] === "true").map((r) => r[0]), ["Rose poudré"]);
    await s.page.keyboard.press("Home");
    assert.equal(await tabStops(), 1);
    // 44 px, a ring (outline) and a tick on the chosen one
    const sizes = await s.page.$$eval('[role="radio"]', (l) => l.filter((b) => b.getBoundingClientRect().width < 43.5 || b.getBoundingClientRect().height < 43.5).map((b) => b.getAttribute("aria-label")));
    assert.deepEqual(sizes, []);
    const mark = await s.page.$eval('[role="radio"][aria-checked="true"]', (b) => ({ outline: getComputedStyle(b).outlineStyle, width: getComputedStyle(b).outlineWidth, tick: getComputedStyle(b, "::after").content }));
    assert.deepEqual(mark, { outline: "solid", width: "3px", tick: '"✓"' });
  } finally { await s.done(); }
});

test("Save: a quiet button of 44 px at least, next to the one main button; the main button is named Download the card and is the only filled one", { skip }, async () => {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 800 }]) {
    const s = await studio({ viewport });
    try {
      const m = await s.page.$eval("button.cs-btn-quiet", (b) => { const r = b.getBoundingClientRect(), c = getComputedStyle(b); return { h: r.height, w: r.width, bg: c.backgroundColor, text: b.textContent, deco: c.textDecorationLine }; });
      assert.ok(m.h >= 44 && m.w >= 44, JSON.stringify(m));
      assert.deepEqual([m.text, m.bg], ["Save", "rgba(0, 0, 0, 0)"]);
      assert.equal(await s.page.$eval("button.cs-btn-main", (b) => b.textContent), "Download the card");
      assert.equal(await s.page.$$eval("#card-studio button.cs-btn", (l) => l.filter((b) => getComputedStyle(b).backgroundColor !== "rgba(0, 0, 0, 0)").length), 1);
    } finally { await s.done(); }
  }
});

test("download PNG: 2150 x 1441 with a 600 dpi resolution chunk, accepted by the server's own check, named after the site address", { skip }, async () => {
  const s = await studio({ lang: "fr" });
  try {
    await openMore(s.page);
    await s.page.click('section[data-section="print"] label:has-text("PNG")');
    const f = await dl(s.page, () => s.page.click("button.cs-btn-main"));
    assert.equal(f.name, "carte-de-visite-etoile-nord-example.png");
    const v = validatePng(new Uint8Array(f.bytes));
    assert.deepEqual([v.ok, v.width, v.height, v.bleed, v.hasPhys], [true, 2150, 1441, true, true], JSON.stringify(v));
    assert.deepEqual(pngPhys(f.bytes), { x: 23622, y: 23622, unit: 1 });
    assert.equal(await s.page.textContent("#card-studio .cs-status"), "Fichier prêt : carte-de-visite-etoile-nord-example.png");
    // without the bleed: 85 x 55 mm
    await s.page.click('section[data-section="print"] label:has-text("Avec fond perdu")');
    const g = await dl(s.page, () => s.page.click("button.cs-btn-main"));
    const v2 = validatePng(new Uint8Array(g.bytes));
    assert.deepEqual([v2.ok, v2.width, v2.height, v2.bleed], [true, 2008, 1299, false]);
  } finally { await s.done(); }
});

test("download PDF (the default): one page, MediaBox 91 x 61 mm, TrimBox 85 x 55, BleedBox 91 x 61; English file name", { skip }, async () => {
  const s = await studio();
  try {
    const f = await dl(s.page, () => s.page.click("button.cs-btn-main"));
    assert.equal(f.name, "business-card-etoile-nord-example.pdf");
    const pdf = readPdf(f.bytes);
    assert.equal(pdf.head, "%PDF-1.4");
    const mm = (pt) => Math.round((pt * 25.4) / 72 * 10) / 10;
    const nums = (box) => box.slice(1, -1).trim().split(/\s+/).map(Number);
    assert.deepEqual(nums(pdf.media).slice(2).map(mm), [91, 61]);
    assert.deepEqual(nums(pdf.trim).map(mm), [3, 3, 88, 58]);
    assert.deepEqual(nums(pdf.bleed).slice(2).map(mm), [91, 61]);
    assert.equal(pdf.pages.length, 1);
    assert.deepEqual([pdf.pages[0].width, pdf.pages[0].height], [2150, 1441]);
  } finally { await s.done(); }
});

test("the pixels of the PNG sent to the server are the pixels of the image inside the PDF made from the same card", { skip }, async () => {
  const s = await studio();
  try {
    const pdf = readPdf((await dl(s.page, () => s.page.click("button.cs-btn-main"))).bytes);
    await s.page.click("button.cs-btn-quiet");
    await s.page.waitForFunction(() => document.querySelector("#card-studio .cs-status")?.textContent === "Saved.", null, { timeout: 30000 });
    const kept = Buffer.from((await getImages(s.w.base, s.card.slug)).row.draft.front, "base64");
    const v = validatePng(new Uint8Array(kept));
    assert.deepEqual([v.ok, v.width, v.height, v.hasPhys], [true, 2150, 1441, true]);
    const png = decodePng(kept);
    assert.equal(png.rgb.length, pdf.pages[0].rgb.length);
    assert.ok(png.rgb.equals(pdf.pages[0].rgb), "the same pixels, byte for byte");
    const saved = (await listCards(s.w.base))[0].card;
    assert.equal(saved.phrase, "Des histoires pour les nuits calmes");
    assert.equal(saved.published, false);
  } finally { await s.done(); }
});

test("front and back: both pages in the PDF, a back picture is kept next to the front; the back is the accent colour with the logo and the QR code", { skip }, async () => {
  const s = await studio();
  try {
    await openMore(s.page);
    await s.page.click('section[data-section="print"] label:has-text("Front and back")');
    const pdf = readPdf((await dl(s.page, () => s.page.click("button.cs-btn-main"))).bytes);
    assert.equal(pdf.pages.length, 2);
    const back = pdf.pages[1].rgb, accent = [0xb4, 0x47, 0x2b];
    assert.deepEqual([...back.subarray(0, 3)], accent, "the corner of the back is the accent");
    await s.page.click("button.cs-btn-quiet");
    await s.page.waitForFunction(() => document.querySelector("#card-studio .cs-status")?.textContent === "Saved.", null, { timeout: 30000 });
    const row = (await getImages(s.w.base, s.card.slug)).row;
    assert.deepEqual(Object.keys(row.draft).sort(), ["back", "front"]);
    assert.ok(decodePng(Buffer.from(row.draft.back, "base64")).rgb.equals(back));
    // the back is not one flat colour: a white square (the QR code) is in it
    let white = 0; for (let i = 0; i < back.length; i += 3 * 61) if (back[i] === 255 && back[i + 1] === 255 && back[i + 2] === 255) white++;
    assert.ok(white > 100, `${white} white samples on the back`);
  } finally { await s.done(); }
});

test("fonts: a font of the skin that does not load is announced, never replaced in silence; a font that is there is not", { skip }, async () => {
  const ok = await studio();
  try { assert.equal(await ok.page.$$eval(".cs-notes li", (l) => l.length), 0); } finally { await ok.done(); }
  const s = await studio({ query: "?heading=%22Skin%20Font%20Gone%22%2C%20serif" });
  try {
    const notes = await s.page.$$eval(".cs-notes li", (l) => l.map((x) => x.textContent));
    assert.deepEqual(notes, ["Font replaced: Skin Font Gone."]);
    const f = await dl(s.page, () => s.page.click("button.cs-btn-main"));
    assert.ok(f.bytes.length > 1000);
  } finally { await s.done(); }
});

test("contrast: a text colour that does not read on its background is corrected and said", { skip }, async () => {
  const s = await studio();
  try {
    await openMore(s.page);
    // text colour = the background colour of the skin
    await s.page.click('section[data-section="colors"] label:has-text("Text")');
    await s.page.click('section[data-section="colors"] .cs-sw:nth-of-type(1)');
    await s.page.waitForSelector(".cs-notes li");
    assert.deepEqual(await s.page.$$eval(".cs-notes li", (l) => l.map((x) => x.textContent)), ["The text colour was corrected to stay readable."]);
  } finally { await s.done(); }
});

test("a missing, wrong or expired key shows one short sentence and no card; nothing is drawn", { skip }, async () => {
  const s = await studio();
  try {
    await s.open("");
    await s.page.waitForSelector("#cs-boot.cs-bad");
    assert.match(await s.page.textContent("#cs-boot"), /Open the studio from the administration/);
    await s.open(`#t=${"0".repeat(32)}&c=${s.card.slug}`);
    await s.page.waitForSelector("#cs-boot.cs-bad");
    assert.match(await s.page.textContent("#cs-boot"), /expired/);
    assert.equal(await s.page.$$eval("canvas", (c) => c.length), 0);
    assert.equal(await s.page.$$eval("#card-studio input", (c) => c.length), 0);
  } finally { await s.done(); }
});

test("a save refused by the server is said under the buttons in plain words (quota full)", { skip }, async () => {
  const s = await studio();
  try {
    const { adjust } = await import("../modules/business-card/lib/data.mjs");
    await adjust(s.w.base, { bytes: 299_999_000 });
    await s.page.click("button.cs-btn-quiet");
    await s.page.waitForSelector(".cs-status.cs-bad", { timeout: 30000 });
    assert.equal(await s.page.textContent(".cs-status"), "The space for the site's cards is full. Delete a card in the administration.");
  } finally { await s.done(); }
});

for (const lang of ["en", "fr"]) {
  test(`phone width (390 px, ${lang}): no sideways scroll at the start, with every group open, and while a message shows`, { skip }, async () => {
    const s = await studio({ lang, viewport: { width: 390, height: 800 } });
    try {
      const wide = () => s.page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: innerWidth, studio: document.getElementById("card-studio").scrollWidth }));
      let m = await wide(); assert.ok(m.doc <= m.win, JSON.stringify(m));
      await openMore(s.page);
      m = await wide(); assert.ok(m.doc <= m.win, "all open " + JSON.stringify(m));
      const small = await s.page.$$eval("#card-studio button, #card-studio summary, #card-studio .cs-chip span, #card-studio .cs-input, #card-studio .cs-check", (l) => l.filter((e) => e.offsetParent && (e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5)).map((e) => e.tagName + ":" + e.textContent.slice(0, 20)));
      assert.deepEqual(small, [], "targets of 44 px at least");
    } finally { await s.done(); }
  });
}

for (const [lang, names] of [["en", { site: "My site", themes: ["Ivory", "Ink", "Sage", "Ocean", "Plum", "Pure white", "Graphite", "Powder rose"], swatch: /^Colour #[0-9a-f]{6}$/ }], ["fr", { site: "Mon site", themes: ["Ivoire", "Encre", "Sauge", "Océan", "Prune", "Blanc net", "Graphite", "Rose poudré"], swatch: /^Couleur #[0-9a-f]{6}$/ }]]) {
  test(`accessible names (${lang}): by role and name, every theme thumbnail, "${names.site}", every colour swatch and every other control has one`, { skip }, async () => {
    const s = await studio({ lang });
    try {
      await openMore(s.page);
      for (const n of [names.site, ...names.themes]) assert.equal(await s.page.getByRole("radio", { name: n, exact: true }).count(), 1, n);
      assert.equal(await s.page.getByRole("radio", { name: names.swatch }).count(), 10, "the ten colour swatches");
      // nothing without a name: every radio, text field, button and switch of the studio
      const total = (sel) => s.page.locator(`#card-studio ${sel}:visible`).count();
      const named = (role) => s.page.locator("#card-studio").getByRole(role, { name: /\S/ }).count();
      assert.equal(await named("radio"), (await total('[role="radio"]')) + (await total('input[type="radio"]')));
      assert.equal(await named("textbox"), await total('input[type="text"]'));
      assert.equal(await named("button"), await total("button:not([role])"));
      assert.equal(await named("checkbox") + await named("switch"), await total('input[type="checkbox"]'));
      assert.equal(await s.page.locator('#card-studio').getByRole("switch", { name: lang === "en" ? "Use the site background" : "Utiliser le fond du site" }).count(), 1);
    } finally { await s.done(); }
  });
}

for (const viewport of [{ width: 390, height: 800 }, { width: 1280, height: 700 }]) {
  test(`the fixed bar hides neither an error message nor the last field (${viewport.width} px, More options open)`, { skip }, async () => {
    const s = await studio({ viewport });
    try {
      const { adjust } = await import("../modules/business-card/lib/data.mjs");
      await openMore(s.page);
      await s.page.evaluate(() => window.scrollTo(0, 0));
      const rects = () => s.page.evaluate(() => { const r = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; }; return { status: r(".cs-status"), bar: r(".cs-bar"), height: innerHeight }; });
      await adjust(s.w.base, { bytes: 299_999_000 });
      await s.page.click("button.cs-btn-quiet");
      await s.page.waitForSelector(".cs-status.cs-bad");
      await s.page.waitForTimeout(500);
      const m = await rects();
      assert.ok(m.status.top >= 0 && m.status.bottom <= m.bar.top + 1 && m.bar.bottom <= m.height + 1, `the message is whole and above the bar: ${JSON.stringify(m)}`);
      // the last field, reached with the keyboard, is not under the bar either
      await s.page.locator('section[data-section="print"] input[value="png"]').focus();
      await s.page.waitForTimeout(300);
      const last = await s.page.evaluate(() => ({ field: document.querySelector('section[data-section="print"] input[value="png"]').closest("label").getBoundingClientRect().bottom, bar: document.querySelector(".cs-bar").getBoundingClientRect().top }));
      assert.ok(last.field <= last.bar + 1, JSON.stringify(last));
    } finally { await s.done(); }
  });
}
