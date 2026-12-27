// Business cards 1.2.0 in a real Chromium: the background of the site drawn for real (a stack of layers of every kind, compared with what the page itself paints from the same layers),
// the words said under the switch when a picture cannot be used, the resolution of a picture, the weight of the PNG of every layout over every kind of background, the marks of the printer
// over the preview, the fonts of the library of the core, and the message under the sentence that is cut. Where Chromium and Playwright are missing these tests are skipped, said loud.
// People, site, pictures and words are invented (Camille, Etoile Nord, a synthetic photograph, tiles drawn for the tests).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { makeTempDir } from "./helpers/tmp.mjs";
import { browser, closeBrowser } from "./helpers/dockBrowser.mjs";
import { world, act, openStudio, PEOPLE } from "./helpers/businessCardWorld.mjs";
import { startSite, decodePng, libraryFonts } from "./helpers/businessCardBrowser.mjs";
import { syntheticPhoto, pngOf, GRID_SVG, STONE_SVG } from "./helpers/businessCardPhoto.mjs";
import { validatePng } from "../modules/business-card/lib/png.mjs";
import { getImages, listCards } from "../modules/business-card/lib/data.mjs";

after(closeBrowser);
const B = await browser();
const skip = B ? false : "Chromium or Playwright is missing on this machine (CI of the team has them): the background and the weight of a picture drawn by a real browser are only checked in node";
const TMP = makeTempDir("business-card-background-browser-");
const BG = createRequire(import.meta.url)("../modules/business-card/scripts/pdf.js").background;
const MAX = 1_300_000; // what a card of the study may weigh here (the server refuses 1.5 MB, validatePng is unchanged: written on purpose)
const PHOTO = syntheticPhoto(1920, 1080), PHOTO_CLEAN = syntheticPhoto(1920, 1080, { grain: 0 });
const MODELS = ["Classic", "Centred", "Band", "Poster"];
const FILES = {
  "/uploads/00000000-0000-4000-8000-0000000000a1.png": { type: "image/png", body: PHOTO },
  "/uploads/00000000-0000-4000-8000-0000000000c1.png": { type: "image/png", body: PHOTO_CLEAN },
  "/uploads/00000000-0000-4000-8000-0000000000b1.png": { type: "image/png", body: syntheticPhoto(800, 500, { grain: 2 }) },
  "/uploads/00000000-0000-4000-8000-0000000000d1.png": { type: "image/png", body: syntheticPhoto(1050, 700, { grain: 0 }) },
  "/skins/neon/1.0.0/images/grille.svg": { type: "image/svg+xml", body: GRID_SVG },
  "/skins/stone/1.0.0/images/pierre.svg": { type: "image/svg+xml", body: STONE_SVG },
  "/skins/stone/1.0.0/images/grain.png": { type: "image/png", body: pngOf(96, 96, (x, y) => [(x * 7 + y * 3) % 40 + 100, (x * 3 + y * 5) % 40 + 100, 120]) }
};
/** The invented skin of the first example of the study (neon: stripes, two glows, a grid tile) and a stone-like one (a tile and a gradient of its own height). */
const NEON = [
  { type: "image", src: "/skins/neon/1.0.0/images/grille.svg", fit: "tile" },
  { type: "radial", x: 0, y: 100, w: 48, h: 36, stops: [{ color: "#ff3df0", at: 0, a: 14 }, { color: "#ff3df0", at: 70, a: 0 }] },
  { type: "radial", x: 100, y: 0, w: 48, h: 32, stops: [{ color: "#26e8ff", at: 0, a: 16 }, { color: "#26e8ff", at: 70, a: 0 }] },
  { type: "stripes", angle: 0, pitch: 3, thickness: 1, color: "#ffffff", a: 3 }
];
const STONE = [
  { type: "image", src: "/skins/stone/1.0.0/images/pierre.svg", fit: "tile" },
  { type: "linear", angle: 180, height: 30, stops: [{ color: "accent2", at: 0, a: 14 }, { color: "accent2", at: 100, a: 0 }] }
];
const MOTIFS = [
  { type: "radial", x: 20, y: 80, w: 40, h: 30, stops: [{ color: "accent", at: 0, a: 30 }, { color: "accent", at: 70, a: 0 }] },
  { type: "svg", fit: "tile", tile: 40, opacity: 64, svg: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='20' height='40' fill='{line}'/><rect width='40' height='20' fill='{line}'/></svg>" },
  { type: "stripes", angle: 90, pitch: 88, thickness: 1, color: "#000000", a: 28 }
];

/** A studio on a site with the given look. background: { layers, skin } as ctx.theme.background; fonts: the families of the library (undefined: a core without it). */
async function studio({ theme = "neon", background, fonts, lang = "en", viewport = { width: 1280, height: 900 }, query = "", before } = {}) {
  const w = world({ locale: lang }), me = w.as(PEOPLE[0]);
  if (background) w.base.theme = { ...w.base.theme, background };
  if (fonts) w.base.api.fonts = { library: () => fonts };
  await act(me, "create", { name: "Camille" });
  const card = (await listCards(w.base))[0].card, link = await openStudio(me, card.slug), site = await startSite(w, { files: FILES });
  const context = await B.newContext({ viewport, acceptDownloads: true, locale: lang }), page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  if (before) await before(page);
  await page.goto(`${site.url}/card/studio?theme=${theme}${query}${link.link.replace("/card/studio", "")}`);
  await page.waitForSelector("#card-studio[data-ready], #cs-boot.cs-bad", { timeout: 30000 });
  return { w, me, card, site, page, errors, done: async () => { await context.close(); await site.close(); } };
}
const switchOn = (s) => s.page.locator('[data-for="site"] input').setChecked(true);
const bgNotes = (s) => s.page.$$eval('[data-for="site"] .cs-notes li', (l) => l.map((x) => x.textContent));
const notes = (s) => s.page.$$eval("#card-studio .cs-view .cs-notes li", (l) => l.map((x) => x.textContent));
const settle = async (s) => { await s.page.waitForTimeout(400); await s.page.waitForFunction(() => !document.querySelector("button.cs-btn-main").disabled); };
/** The pixels of the preview (RGB), cheaply: a base64 string crosses over, not millions of numbers. */
const pixels = async (s) => {
  const r = await s.page.evaluate(() => {
    const c = document.querySelector("canvas.cs-canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, rgb = new Uint8Array(c.width * c.height * 3);
    for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
    let bin = ""; for (let i = 0; i < rgb.length; i += 30000) bin += String.fromCharCode.apply(null, rgb.subarray(i, i + 30000));
    return { w: c.width, h: c.height, b64: btoa(bin) };
  });
  return { w: r.w, h: r.h, data: Buffer.from(r.b64, "base64") };
};
const px = (p, x, y) => [...p.data.subarray((y * p.w + x) * 3, (y * p.w + x) * 3 + 3)];
const near = (got, want, tol, what) => got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= tol, `${what}: ${got} is not ${want} (±${tol})`));
const download = async (s, click) => { const [d] = await Promise.all([s.page.waitForEvent("download", { timeout: 60000 }), click()]); const file = path.join(TMP, d.suggestedFilename()); await d.saveAs(file); return fs.readFileSync(file); };
const asPng = async (s) => { await s.page.evaluate(() => { document.querySelector("details.cs-more").open = true; }); await s.page.click('section[data-section="print"] label:has-text("PNG")'); };

test("the background of the site is drawn: the glows of a skin tint the corners under the veil (the colour computed from the layers), the same card on a site with no background is the plain veiled colour", { skip }, async () => {
  const s = await studio({ background: { layers: [], skin: NEON } });
  try {
    await switchOn(s); await settle(s);
    assert.deepEqual(await notes(s), []); assert.deepEqual(await bgNotes(s), []);
    const p = await pixels(s);
    assert.deepEqual([p.w, p.h], [2150, 1441]);
    // neon site: bg #0a0612, veil 83 %. Top right: 16 % of cyan over bg, then the veil: (11, 12, 24). Bottom left: 14 % of magenta: (12, 6, 20). Away from every glow and from the lines: bg itself.
    near(px(p, 2145, 4), [11, 12, 24], 2, "top right");
    near(px(p, 3, 1437), [16, 7, 23], 2, "bottom left");
    near(px(p, 1075, 20), [10, 6, 18], 2, "top middle");
    const plain = await studio({ background: { layers: [], skin: [] } });
    try {
      await switchOn(plain); await settle(plain);
      const q = await pixels(plain);
      // the two colours of the site, accent #ff5af2 then accent2 #26e8ff, mixed into the veil (17 %): as in version 1.1
      near(px(q, 3, 3), [52, 20, 56], 3, "a site with no layer: the gradient of version 1.1, its first colour in the top left corner");
      near(px(q, 2146, 1437), [15, 44, 58], 3, "and its second colour in the bottom right corner");
    } finally { await plain.done(); }
    assert.deepEqual(s.errors, []);
  } finally { await s.done(); }
});

test("a picture of the card is never cut on its way out: the PNG of a card over the background is accepted by the server's own check, the PDF is made from the same pixels, Save keeps it", { skip, timeout: 120000 }, async () => {
  const s = await studio({ background: { layers: [], skin: STONE } });
  try {
    await switchOn(s); await settle(s); await asPng(s);
    const bytes = await download(s, () => s.page.click("button.cs-btn-main"));
    const v = validatePng(new Uint8Array(bytes));
    assert.deepEqual([v.ok, v.width, v.height, v.bleed, v.hasPhys], [true, 2150, 1441, true, true], JSON.stringify(v));
    // the file and the preview are the same picture
    const file = decodePng(bytes), shown = await pixels(s);
    assert.ok(shown.data.equals(file.rgb), "the PNG is the pixels of the preview");
    await s.page.click("button.cs-btn-quiet");
    await s.page.waitForFunction(() => document.querySelector("#card-studio .cs-status")?.textContent === "Saved.", null, { timeout: 30000 });
    assert.equal((await listCards(s.w.base))[0].card.back, "site");
    assert.equal(validatePng(new Uint8Array(Buffer.from((await getImages(s.w.base, s.card.slug)).row.draft.front, "base64"))).ok, true);
    // without the bleed the same card is the middle of the sheet: the pattern does not move
    await s.page.locator('section[data-section="print"] input[type=checkbox]').setChecked(false);
    await settle(s);
    const trimmed = decodePng(await download(s, () => s.page.click("button.cs-btn-main")));
    assert.deepEqual([trimmed.width, trimmed.height], [2008, 1299]);
    let sum = 0, n = 0; for (let y = 200; y < 1100; y += 7) for (let x = 200; x < 1800; x += 7) for (let k = 0; k < 3; k++) { sum += Math.abs(trimmed.rgb[(y * 2008 + x) * 3 + k] - file.rgb[((y + 71) * 2150 + x + 71) * 3 + k]); n++; }
    assert.ok(sum / n < 1.5, `the trimmed card is the same picture as the one with the bleed, ${(sum / n).toFixed(2)} levels apart`);
  } finally { await s.done(); }
});

// ───────────── the engine against the page itself ─────────────

test("the engine draws what the page draws: the same layers painted by the core's own CSS on a screen of 1280 px (scaled for the sheet) and by the engine are the same picture", { skip, timeout: 240000 }, async (t) => {
  let core;
  try { core = await import("@/core/background"); } catch { return t.skip("the core of this machine has no background.ts to compare with"); }
  if (!core.parseBackground([{ type: "stripes", stops: [] }]).ok && !/pitch|stops|couche/.test(JSON.stringify(core.parseBackground([{ type: "stripes", angle: 0, pitch: 3 }])))) return t.skip("this core does not know the stripes");
  const THEME = { bg: "#0a0612", fg: "#f5f0ff", accent: "#ff5af2", accent2: "#26e8ff", surface: "#150c22", muted: "#b9a8d6", line: "#3a2a5a" };
  const SETS = {
    radial: [[{ type: "radial", x: 0, y: 100, w: 48, h: 36, stops: [{ color: "#ff3df0", at: 0, a: 40 }, { color: "#ff3df0", at: 70, a: 0 }] }, { type: "radial", x: 100, y: 0, w: 48, h: 32, stops: [{ color: "accent2", at: 0, a: 50 }, { color: "accent2", at: 70, a: 0 }] }], 0.5],
    linear: [[{ type: "linear", angle: 180, height: 30, stops: [{ color: "accent2", at: 0, a: 60 }, { color: "accent2", at: 100, a: 0 }] }, { type: "linear", angle: 135, stops: [{ color: "accent", at: 0, a: 30 }, { color: "bg", at: 100, a: 60 }] }, { type: "linear", angle: 0, height: 20, from: "bottom", stops: [{ color: "#ffffff", at: 0, a: 50 }, { color: "#ffffff", at: 100, a: 0 }] }], 0.8],
    stripes: [[{ type: "stripes", angle: 90, pitch: 88, thickness: 1, color: "#000000", a: 60 }], 0.1],
    "fine lines": [[{ type: "stripes", angle: 0, pitch: 3, thickness: 1, color: "#ffffff", a: 30 }, { type: "stripes", angle: 45, pitch: 12, thickness: 3, color: "accent", a: 50 }], "tone"],
    grid: [[{ type: "grid", color: "fg", gap: 48, opacity: 40 }], "tone"],
    dots: [[{ type: "dots", color: "#ffffff", size: 2, gap: 28, opacity: 80 }, { type: "dots", color: "accent", size: 3, gap: 40, stagger: true, opacity: 80, side: "bottom", span: 60 }], "tone"],
    spots: [[{ type: "spots", count: 4, size: 60, variance: 30, hue: 0, intensity: 40, seed: 7 }], 1.2],
    "drawing tile": [[{ type: "svg", fit: "tile", tile: 40, opacity: 64, svg: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40' preserveAspectRatio='xMidYMid meet'><rect width='20' height='40' fill='{line}'/><rect width='40' height='20' fill='{accent}'/></svg>" }], 2.5],
    "drawing, whole": [[{ type: "svg", fit: "cover", svg: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 90' preserveAspectRatio='xMidYMid slice'><circle cx='80' cy='45' r='30' fill='{accent}' fill-opacity='.6'/></svg>" }], 2.5],
    "picture tile": [[{ type: "image", src: "/skins/stone/1.0.0/images/pierre.svg", fit: "tile" }], 2.5],
    "photo, cover": [[{ type: "image", src: "/uploads/00000000-0000-4000-8000-0000000000c1.png", fit: "cover", position: "center" }], 3],
    "photo, contain at the top": [[{ type: "image", src: "/uploads/00000000-0000-4000-8000-0000000000c1.png", fit: "contain", position: "top" }], 3]
  };
  const w = world(), site = await startSite(w, { files: FILES }), context = await B.newContext({ viewport: { width: 1280, height: 858 }, deviceScaleFactor: 2150 / 1280 });
  const report = [];
  try {
    for (const [name, [raw, tol]] of Object.entries(SETS)) {
      // the core takes `skin:images/…` for a skin's picture (served by the skin) and /uploads/… for a person's own: here the same file is served at the address the site would use
      const stack = raw.map((x) => (x.type === "image" ? { ...x, src: x.src.replace(/^\/skins\/stone\/1.0.0\//, "skin:") } : x));
      const p = core.parseBackground(stack, { images: stack.some((x) => String(x.src ?? "").startsWith("skin:")) ? "skin" : "site" });
      assert.equal(p.ok, true, `${name}: ${p.error}`);
      // the page: the core's own CSS, with the pictures at the addresses the site would serve them at
      const css = core.backgroundCss(p.layers, THEME).replace(/skin:/g, "/skins/stone/1.0.0/");
      const page = await context.newPage();
      await page.route("**/blank", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><title>x</title><style>html,body{margin:0;background:${THEME.bg}}${css}</style><div class="cbg">${p.layers.map(() => "<i></i>").join("")}</div>` }));
      await page.goto(`${site.url}/blank`); await page.waitForTimeout(250);
      const shot = decodePng(await page.screenshot({ type: "png" }));
      // the engine, in the page of a studio so that it draws the pictures with the browser
      const mine = await page.evaluate(async ({ stack, skin, base, lib }) => {
        const s = document.createElement("script"); s.textContent = lib; document.head.appendChild(s);
        const BGE = globalThis.CardBackground, layers = stack.map((x) => (x.src ? { ...x, src: x.src.replace(/^skin:/, "/skins/stone/1.0.0/") } : x));
        const look = await BGE.pictures(layers), rs = await BGE.rasters(layers, skin, look.imgs);
        const out = BGE.render({ w: 2150, h: 1441, off: 0, base, layers, skin, veil: null }, rs);
        let bin = ""; for (let i = 0; i < out.length; i += 4) bin += String.fromCharCode(out[i], out[i + 1], out[i + 2]);
        return btoa(bin);
      }, { stack: p.layers, skin: THEME, base: THEME.bg, lib: fs.readFileSync(new URL("../modules/business-card/scripts/pdf.js", import.meta.url), "utf8") });
      await page.close();
      const rgb = Buffer.from(mine, "base64"), n = shot.width * shot.height;
      assert.equal(rgb.length, n * 3);
      let sum = 0, tone = 0, toneMine = 0;
      for (let i = 0; i < n * 3; i++) { sum += Math.abs(shot.rgb[i] - rgb[i]); if (i % 3 === 0) { tone += shot.rgb[i]; toneMine += rgb[i]; } }
      const meanErr = sum / (n * 3), toneErr = Math.abs(tone - toneMine) / n;
      report.push(`${name}: mean error ${meanErr.toFixed(2)} levels, mean red ${(tone / n).toFixed(1)} against ${(toneMine / n).toFixed(1)}`);
      if (tol === "tone") assert.ok(toneErr < 0.9, `${name}: the tone of fine lines and dots is the page's (${toneErr.toFixed(2)} levels apart)`);
      else assert.ok(meanErr < tol, `${name}: ${meanErr.toFixed(2)} levels apart on average (at most ${tol})`);
    }
  } finally { t.diagnostic(report.join("\n")); await context.close(); await site.close(); }
});

test("the studio itself only fetches pictures of this site: a layer that names another address (told by a server gone wrong) is never requested, the plain colour is used and said", { skip }, async () => {
  const asked = [];
  const s = await studio({ before: async (page) => {
    page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1")) asked.push(r.url()); });
    await page.route("**/studio-data*", async (route) => {
      const response = await route.fetch(), body = await response.json();
      body.background = { layers: [{ type: "image", opacity: 100, src: "https://other.example/photo.png", fit: "cover", position: "center" }, { type: "image", opacity: 100, src: "//other.example/photo2.png", fit: "cover", position: "center" }] };
      await route.fulfill({ response, json: body });
    });
  } });
  try {
    await switchOn(s); await settle(s);
    assert.deepEqual(asked, [], "nothing asked of another site");
    assert.deepEqual(await bgNotes(s), ["A picture of the site background did not load: the plain colour is used."]);
    near(px(await pixels(s), 1075, 20), [10, 6, 18], 0, "the plain colour");
  } finally { await s.done(); }
});

// ───────────── what is said when a picture cannot be used ─────────────

test("a picture that cannot be used gives the plain colour and one sentence under the switch (in both languages): another site, a picture that does not load, a picture under 1000 x 650 px; a picture a little over is drawn and said", { skip, timeout: 120000 }, async () => {
  const cases = [
    ["external", [{ type: "image", external: true, fit: "cover" }], "The site background uses a picture from another site: the plain colour is used.", "Le fond du site utilise une image d'un autre site : la couleur unie est utilisée.", true],
    ["404", [{ type: "image", src: "/uploads/00000000-0000-4000-8000-0000000000e1.png", fit: "cover" }], "A picture of the site background did not load: the plain colour is used.", "Une image du fond du site ne s'est pas chargée : la couleur unie est utilisée.", true],
    ["small", [{ type: "image", src: "/uploads/00000000-0000-4000-8000-0000000000b1.png", fit: "cover" }], "The background picture is too small to print well (1000 × 650 px at least): the plain colour is used.", "L'image de fond est trop petite pour bien s'imprimer (1000 × 650 px au moins) : la couleur unie est utilisée.", true],
    ["limit", [{ type: "image", src: "/uploads/00000000-0000-4000-8000-0000000000d1.png", fit: "cover" }], "Borderline resolution for printing: the background picture may look soft.", "Résolution limite pour l'impression : l'image de fond peut paraître floue.", false],
    ["fine", [{ type: "image", src: "/uploads/00000000-0000-4000-8000-0000000000c1.png", fit: "cover" }], null, null, false]
  ];
  for (const lang of ["en", "fr"]) for (const [name, layers, en, fr, plain] of cases) {
    const s = await studio({ background: { layers, skin: [] }, lang });
    try {
      await switchOn(s); await settle(s);
      const said = await bgNotes(s);
      assert.deepEqual(said, en ? [lang === "en" ? en : fr] : [], `${lang} ${name}`);
      assert.deepEqual(await notes(s), [], `${name}: nothing said above the preview about it (one message, one place)`);
      const p = await pixels(s);
      // the plain colour of the site (neon: #0a0612) at the middle of the top edge, or the veiled picture
      if (plain) near(px(p, 1075, 20), [10, 6, 18], 0, `${name}: the plain colour`);
      else assert.ok(px(p, 1075, 20).some((v, i) => Math.abs(v - [10, 6, 18][i]) > 0), `${name}: the picture shows through the veil`);
      assert.deepEqual(s.errors, [], name);
      if (lang === "en") { const f = await download(s, () => s.page.click("button.cs-btn-main")); assert.equal(f.subarray(0, 4).toString("latin1"), "%PDF", `${name}: a file is made, never a broken export`); }
    } finally { await s.done(); }
  }
});

// ───────────── the weight of the PNG ─────────────

const SITES = [
  ["flat colour (one colour on the site: a flat veil)", { theme: "neonflat", background: { layers: [], skin: [] } }],
  ["gradient (two colours, no layer)", { theme: "neon", background: { layers: [], skin: [] } }],
  ["patterns (glows, a tile of a drawing, lines)", { theme: "neon", background: { layers: MOTIFS, skin: [] } }],
  ["skin of a neon site (a grid tile, two glows, fine lines)", { theme: "neon", background: { layers: [], skin: NEON } }],
  ["photograph 1920 x 1080 in cover (a little grain)", { theme: "neon", background: { layers: [{ type: "image", src: "/uploads/00000000-0000-4000-8000-0000000000c1.png", fit: "cover" }], skin: [] } }],
  ["photograph 1920 x 1080 in cover (a grainy one)", { theme: "neon", background: { layers: [{ type: "image", src: "/uploads/00000000-0000-4000-8000-0000000000a1.png", fit: "cover" }], skin: [] } }]
];
test("weight: four layouts over every kind of background of the site, under the veil, with the bleed: a PNG of 1.3 MB at most that the server accepts; a heavy picture is simplified and said; the card is saved for real", { skip, timeout: 600000 }, async (t) => {
  const rows = [];
  for (const [name, o] of SITES) {
    const s = await studio(o);
    try {
      await switchOn(s); await settle(s); await asPng(s);
      const sizes = [];
      for (const model of MODELS) {
        await s.page.click(`.cs-pick-template [role="radio"][aria-label="${model}"]`);
        await settle(s);
        const bytes = await download(s, () => s.page.click("button.cs-btn-main")), v = validatePng(new Uint8Array(bytes));
        sizes.push(bytes.length);
        assert.deepEqual([v.ok, v.width, v.height, v.bleed, v.hasPhys], [true, 2150, 1441, true, true], `${name} ${model}: ${JSON.stringify(v)}`);
        assert.ok(bytes.length <= MAX, `${name} ${model}: ${(bytes.length / 1e6).toFixed(2)} MB`);
        await settle(s);
      }
      const said = await bgNotes(s), heavy = /grainy/.test(name);
      assert.deepEqual(said, heavy ? ["Background simplified to stay within the size limit."] : [], name);
      rows.push(`| ${name} | ${sizes.map((n) => (n / 1e6).toFixed(2)).join(" | ")} | ${heavy ? "simplified" : ""} |`);
      await s.page.click("button.cs-btn-quiet");
      await s.page.waitForFunction(() => /cs-bad/.test(document.querySelector("#card-studio .cs-status").className) || document.querySelector("#card-studio .cs-status").textContent === "Saved.", null, { timeout: 60000 });
      assert.equal(await s.page.textContent("#card-studio .cs-status"), "Saved.", name);
      assert.equal(validatePng(new Uint8Array(Buffer.from((await getImages(s.w.base, s.card.slug)).row.draft.front, "base64"))).ok, true, name);
    } finally { await s.done(); }
  }
  const table = ["| background | Classic MB | Centred MB | Band MB | Poster MB | said |", "|---|---|---|---|---|---|", ...rows].join("\n");
  t.diagnostic("\n" + table);
  if (process.env.CARD_WEIGHT_TABLE) fs.writeFileSync(process.env.CARD_WEIGHT_TABLE, table + "\n");
});

// ───────────── the marks of the printer over the preview ─────────────

for (const [lang, names] of [["en", ["Show the safe zone", "Show the bleed", "Preview"]], ["fr", ["Afficher la zone de sécurité", "Afficher le fond perdu", "Aperçu"]]]) {
  test(`preview marks (${lang}): two switches in "More options", named, 44 px, they draw the cut, the safe zone and the bleed OVER the preview and never in the file`, { skip, timeout: 120000 }, async () => {
    const s = await studio({ lang, background: { layers: [], skin: NEON } });
    try {
      await s.page.evaluate(() => { document.querySelector("details.cs-more").open = true; });
      const section = s.page.locator('section[data-section="view"]');
      assert.equal(await section.locator("h3").textContent(), names[2]);
      for (const n of names.slice(0, 2)) {
        const sw = s.page.getByRole("switch", { name: n, exact: true });
        assert.equal(await sw.count(), 1, n);
        const box = await s.page.locator("label.cs-check", { hasText: n }).boundingBox();
        assert.ok(box.height >= 43.5 && box.width >= 43.5, `${n}: ${JSON.stringify(box)}`);
        assert.equal(await sw.isChecked(), false, "off at the start: a preview shows the card, the marks are asked for");
      }
      const guides = () => s.page.evaluate(() => { const c = document.querySelector("canvas.cs-guides"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return { w: c.width, h: c.height, drawn: n }; });
      assert.equal((await guides()).drawn, 0, "nothing over the preview at the start");
      const before = await pixels(s);
      const fileBefore = decodePng(await (async () => { await asPng(s); return download(s, () => s.page.click("button.cs-btn-main")); })());
      await s.page.getByRole("switch", { name: names[0], exact: true }).check();
      const safe = await guides();
      assert.deepEqual([safe.w, safe.h], [2150, 1441]);
      assert.ok(safe.drawn > 5000 && safe.drawn < 400000, `the cut and the safe zone: ${safe.drawn} pixels`);
      await s.page.getByRole("switch", { name: names[1], exact: true }).check();
      const both = await guides();
      assert.ok(both.drawn > safe.drawn + 100000, `the tinted bleed adds a ring: ${both.drawn} against ${safe.drawn}`);
      // the safe zone is 5 mm (118 px) inside the cut, the cut is 3 mm (71 px) inside the sheet: a pixel of each line
      const at = (x, y) => s.page.evaluate(([x, y]) => [...document.querySelector("canvas.cs-guides").getContext("2d").getImageData(x, y, 1, 1).data], [x, y]);
      assert.ok((await at(1075, 71))[3] > 0 && (await at(1075, 70))[3] > 0, "the cut, 3 mm from the edge of the sheet");
      assert.ok((await at(1075, 71 + 118))[3] > 0, "the safe zone, 5 mm inside the cut");
      assert.ok((await at(1075, 30))[3] > 0 && (await at(1075, 700))[3] === 0, "the tinted bleed outside the cut, nothing inside");
      // the card under it and the file are unchanged
      const after = await pixels(s);
      assert.ok(before.data.equals(after.data), "the card itself is not drawn over");
      const fileAfter = decodePng(await download(s, () => s.page.click("button.cs-btn-main")));
      assert.ok(fileAfter.rgb.equals(fileBefore.rgb), "the file is the same with the marks on");
      // without the bleed there is nothing to show outside the cut: that switch goes away, the safe zone stays
      await s.page.locator('section[data-section="print"] input[type=checkbox]').setChecked(false);
      await settle(s);
      assert.equal(await s.page.getByRole("switch", { name: names[1], exact: true }).isVisible(), false);
      const trimmed = await guides();
      assert.deepEqual([trimmed.w, trimmed.h], [2008, 1299]);
      assert.ok((await at(1004, 118))[3] > 0, "the safe zone, 5 mm from the edge of the trimmed card");
    } finally { await s.done(); }
  });
}

// ───────────── the fonts of the library of the core ─────────────

const PAIRS = ["Cormorant Garamond", "Inter", "DM Sans", "Oswald", "Work Sans"];
test("fonts: a core that gives its library loads the families of a pairing with FontFace, the card is drawn with them and \"Font replaced\" does not show", { skip, timeout: 120000 }, async () => {
  const s = await studio({ fonts: libraryFonts(PAIRS), theme: "light", query: "&heading=system-ui&text=system-ui" });
  try {
    const asked = () => s.site.requests.filter((r) => r.url.startsWith("/fonts/")).map((r) => r.url.replace(/\.[0-9a-f]{10}\.woff2$/, ""));
    assert.deepEqual(asked().sort(), ["/fonts/cormorant-garamond-400-latin", "/fonts/dm-sans-400-latin", "/fonts/oswald-400-latin"], "at the start only the thumbnails of the pairings: the regular latin file of each title font (the fonts of this site are not in the library)");
    for (const [label, family] of [["Editorial", "Cormorant Garamond"], ["Clean", "DM Sans"], ["Poster", "Oswald"]]) {
      await s.page.click(`.cs-pick-pair [role="radio"][aria-label="${label}"]`);
      await settle(s);
      assert.deepEqual(await notes(s), [], `${label}: nothing replaced`);
      assert.equal(await s.page.evaluate((f) => document.fonts.check(`700 40px "${f}"`) && [...document.fonts].some((x) => x.family.replace(/"/g, "") === f && x.status === "loaded"), family), true, `${family} is loaded from the library`);
    }
    // every address asked is one the library gave; never a font a person uploaded
    assert.ok(asked().length >= 8 && asked().every((u) => /^\/fonts\/[a-z-]+-(400|700)-latin(-ext)?$/.test(u) && !u.startsWith("/fonts/u-")), asked().join());
    assert.deepEqual(s.errors, []);
    // the picture of the card really uses the font: the same text in the system font would be as wide as ... another width
    const used = await s.page.evaluate(() => { const c = document.createElement("canvas").getContext("2d"); c.font = '700 80px "Oswald", monospace'; const a = c.measureText("Camille").width; c.font = "700 80px monospace"; return [a, c.measureText("Camille").width]; });
    assert.notEqual(used[0], used[1]);
  } finally { await s.done(); }
});

test("fonts: no library (an older core), a family the library does not hold, or a file that does not load: \"Font replaced\" names exactly the families that stay unavailable, never one that loaded", { skip, timeout: 120000 }, async () => {
  const pick = async (s, label) => { await s.page.click(`.cs-pick-pair [role="radio"][aria-label="${label}"]`); await settle(s); return notes(s); };
  const none = await studio({ theme: "light" }); // the fake core of the tests has no ctx.api.fonts
  const replaced = (list) => list.flatMap((x) => x.replace(/^Font replaced: /, "").replace(/\.$/, "").split(", ")); // a family that is installed on the machine of the test is not replaced either
  try {
    const first = replaced(await pick(none, "Editorial"));
    assert.ok(first.includes("Cormorant Garamond") && first.every((f) => PAIRS.includes(f)), first.join());
  } finally { await none.done(); }
  const partial = await studio({ fonts: libraryFonts(["Inter", "DM Sans", "Oswald"]), theme: "light" }); // no Work Sans, no Cormorant Garamond
  try {
    assert.deepEqual(await pick(partial, "Editorial"), ["Font replaced: Cormorant Garamond."], "Inter is there, Cormorant Garamond is not listed");
    assert.deepEqual(await pick(partial, "Poster"), ["Font replaced: Work Sans."], "Oswald is there");
    assert.deepEqual(await pick(partial, "Clean"), []);
  } finally { await partial.done(); }
  const broken = libraryFonts(PAIRS).map((f) => (f.family === "Oswald" ? { ...f, files: f.files.map((x) => ({ ...x, url: x.url.replace(/oswald-(400|700)/, "oswald-900") })) } : f)); // the addresses of Oswald lead nowhere (404)
  const lost = await studio({ fonts: broken, theme: "light" });
  try { assert.deepEqual(await pick(lost, "Poster"), ["Font replaced: Oswald."], "a font that fails to load is replaced and said; Work Sans loaded and is not named"); assert.deepEqual(await pick(lost, "Editorial"), []); } finally { await lost.done(); }
  // the fonts the site loads itself keep working: "Site fonts" asks nothing of the library
  const site = await studio({ fonts: libraryFonts(PAIRS), theme: "light", query: "&lib=1&heading=%22Cormorant%20Garamond%22%2C%20serif&text=Inter%2C%20sans-serif" });
  try { assert.deepEqual(await notes(site), []); } finally { await site.done(); }
});

// ───────────── the sentence that is cut ─────────────

for (const lang of ["en", "fr"]) {
  test(`cut sentence (${lang}): said right under the field (one sentence, linked to it), gone when the sentence fits again; the general message stays for the other texts`, { skip }, async () => {
    const s = await studio({ lang, theme: "light" });
    try {
      const id = await s.page.getAttribute(`label:text-is("${lang === "en" ? "Sentence on the card" : "Phrase sur la carte"}")`, "for");
      const field = s.page.locator(`#${id}`), note = s.page.locator(`#${id}-cut`);
      assert.equal(await note.textContent(), "", "empty while the sentence fits");
      assert.equal(await note.getAttribute("role"), "status");
      assert.ok((await field.getAttribute("aria-describedby")).includes(`${id}-cut`));
      await field.fill(Array.from({ length: 8 }, () => "m".repeat(9)).join(" ")); // wide words: 4 lines are wanted, 3 are kept
      await s.page.waitForFunction((i) => document.getElementById(i).textContent !== "", `${id}-cut`);
      assert.equal(await note.textContent(), lang === "en" ? "Sentence shortened on the card (3 lines at most)." : "Phrase raccourcie sur la carte (3 lignes au plus).");
      assert.deepEqual(await notes(s), [], "no second message above the preview for the same thing");
      const place = await s.page.evaluate((i) => { const a = document.getElementById(i).getBoundingClientRect(), b = document.getElementById(`${i}-cut`).getBoundingClientRect(); return b.top >= a.bottom - 1 && b.top - a.bottom < 60; }, id);
      assert.equal(place, true, "right under the field");
      await field.fill("Des histoires");
      await s.page.waitForFunction((i) => document.getElementById(i).textContent === "", `${id}-cut`);
      // the name too long to fit: the general message, above the preview
      const name = s.page.locator('label:text-is("' + (lang === "en" ? "Name" : "Nom") + '")');
      await s.page.fill(`#${await name.getAttribute("for")}`, "W".repeat(80));
      await s.page.waitForFunction(() => document.querySelectorAll("#card-studio .cs-view .cs-notes li").length > 0);
      assert.deepEqual(await notes(s), [lang === "en" ? "A text is too long for the card: it was cut." : "Un texte est trop long pour la carte : il est coupé."]);
    } finally { await s.done(); }
  });
}

test("a card saved by 1.1.0 (the look of the site, no picture) opens and is drawn with the background of the site on a core that gives it, and as before on one that does not", { skip, timeout: 120000 }, async () => {
  for (const background of [undefined, { layers: [], skin: NEON }]) {
    const s = await studio({ background });
    try {
      assert.deepEqual(s.errors, []);
      assert.ok(await s.page.$("canvas.cs-canvas"), "the studio is open");
      await switchOn(s); await settle(s);
      assert.equal(await s.page.isVisible('[data-for="site"] input'), true);
      assert.deepEqual(await notes(s), []);
    } finally { await s.done(); }
  }
});
