// Captures of the business card for the review of 1.2.0 (the background of the site, the pictures, the messages, the preview marks). Run by hand, never by the suite:
//   CURIOSA_DIR=/path/to/Curiosa node scripts/test.mjs tests/helpers/businessCardBackgroundShots.mjs        (writes to $CARD_SHOTS, default /tmp/card-shots)
// The pictures of the skins come from $CARD_SKINS_DIR (a folder of skins; default /tmp/claude-0/skins-ro/skins) when it has them, else small tiles drawn for the test. The photograph is synthetic.
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { browser, closeBrowser } from "./dockBrowser.mjs";
import { world, act, openStudio, PEOPLE } from "./businessCardWorld.mjs";
import { startSite, libraryFonts } from "./businessCardBrowser.mjs";
import { syntheticPhoto, GRID_SVG, STONE_SVG } from "./businessCardPhoto.mjs";
import { listCards } from "../../modules/business-card/lib/data.mjs";

const OUT = process.env.CARD_SHOTS || "/tmp/card-shots";
const SKINS = process.env.CARD_SKINS_DIR || "/tmp/claude-0/skins-ro/skins";
const skinFile = (rel, fallback) => { const f = path.join(SKINS, rel); return fs.existsSync(f) ? fs.readFileSync(f) : fallback; };
const UP = (n) => `/uploads/00000000-0000-4000-8000-0000000000${n}.png`;
const FILES = {
  [UP("a1")]: { type: "image/png", body: syntheticPhoto(1920, 1080, { grain: 3 }) },
  [UP("b1")]: { type: "image/png", body: syntheticPhoto(800, 500, { grain: 2 }) },
  [UP("d1")]: { type: "image/png", body: syntheticPhoto(1050, 700, { grain: 2 }) },
  "/skins/retro-neon/1.0.0/images/grille.svg": { type: "image/svg+xml", body: skinFile("retro-neon/images/grille.svg", GRID_SVG) },
  "/skins/feodal/1.0.0/images/pierre.svg": { type: "image/svg+xml", body: skinFile("feodal/images/pierre.svg", STONE_SVG) }
};
// the layers of the two skins, as the study of the team describes them (stripes, two glows and a tile; a gradient of its own height over a tile)
const RETRO = [
  { type: "image", src: "/skins/retro-neon/1.0.0/images/grille.svg", fit: "tile" },
  { type: "radial", x: 0, y: 100, w: 48, h: 36, stops: [{ color: "#ff3df0", at: 0, a: 14 }, { color: "#ff3df0", at: 70, a: 0 }] },
  { type: "radial", x: 100, y: 0, w: 48, h: 32, stops: [{ color: "#26e8ff", at: 0, a: 16 }, { color: "#26e8ff", at: 70, a: 0 }] },
  { type: "stripes", angle: 0, pitch: 3, thickness: 1, color: "#ffffff", a: 3 }
];
const FEODAL = [
  { type: "image", src: "/skins/feodal/1.0.0/images/pierre.svg", fit: "tile" },
  { type: "linear", angle: 180, height: 30, stops: [{ color: "accent2", at: 0, a: 14 }, { color: "accent2", at: 100, a: 0 }] }
];
const SETS = {
  retro: { layers: [], skin: RETRO }, feodal: { layers: [], skin: FEODAL },
  "photo-fine": { layers: [{ type: "image", src: UP("a1"), fit: "cover" }], skin: [] },
  "photo-small": { layers: [{ type: "image", src: UP("b1"), fit: "cover" }], skin: [] },
  "photo-limit": { layers: [{ type: "image", src: UP("d1"), fit: "cover" }], skin: [] }
};
const MODELS = [["classic", "Classique"], ["centered", "Centré"], ["band", "Bandeau"], ["poster", "Affiche"]];
const FACES = { neon: "&skinfonts=retro&heading=%22Press%20Start%202P%22%2C%20monospace&text=%22JetBrains%20Mono%22%2C%20monospace", feodal: "&skinfonts=feodal&heading=%22Feodal%20Titre%22%2C%20serif&text=%22Feodal%20Texte%22%2C%20serif" };

async function open(B, { set, theme, viewport, lang = "fr", extra = "" }) {
  const w = world({ locale: lang }), me = w.as(PEOPLE[0]);
  w.base.theme = { ...w.base.theme, background: SETS[set] };
  w.base.api.fonts = { library: () => libraryFonts(["Cormorant Garamond", "Inter", "DM Sans", "Oswald", "Work Sans"]) };
  await act(me, "create", { name: "Camille" });
  const card = (await listCards(w.base))[0].card, link = await openStudio(me, card.slug), site = await startSite(w, { files: FILES });
  const ctx = await B.newContext({ viewport, locale: lang }), page = await ctx.newPage();
  await page.goto(`${site.url}/card/studio?theme=${theme}${extra}${link.link.replace("/card/studio", "")}`);
  await page.waitForSelector("#card-studio[data-ready]");
  await page.getByLabel(/^Rôle/).fill("Illustration");
  const sw = page.locator('[data-for="site"] input'); if (!(await sw.isChecked())) await sw.setChecked(true);
  await page.waitForTimeout(1200);
  return { w, page, done: async () => { await ctx.close(); await site.close(); } };
}

test("captures: the four layouts over the background of a neon skin, a stone skin and a person's picture, on a light and a dark site", { timeout: 900000 }, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const B = await browser();
  if (!B) return;
  // the cards: the engine's own picture (the canvas of the preview, 2150 x 1441 px with its bleed)
  // "feodal" is the light site of the study (a veil of 88 % works), "neon" its dark one (83 %); the plain light and dark sites of the other tests have no veil that reads
  for (const [set, theme, extra] of [["retro", "neon", FACES.neon], ["retro", "feodal", ""], ["feodal", "feodal", FACES.feodal], ["feodal", "neon", ""], ["photo-fine", "feodal", ""], ["photo-fine", "neon", ""], ["photo-small", "neon", ""], ["photo-limit", "feodal", ""]]) {
    const s = await open(B, { set, theme, viewport: { width: 1280, height: 900 }, extra });
    for (const [id, label] of MODELS) {
      await s.page.click(`.cs-pick-template [role="radio"][aria-label="${label}"]`);
      await s.page.waitForTimeout(900);
      await (await s.page.$("canvas.cs-canvas")).screenshot({ path: path.join(OUT, `card-${set}-${theme}-${id}.png`) });
    }
    await s.done();
  }
  // the screen: 1280 and 390 px, light and dark, with the messages under the switch, the marks of the preview and the cut sentence
  for (const [wName, viewport] of [["1280", { width: 1280, height: 900 }], ["390", { width: 390, height: 800 }]]) for (const theme of ["feodal", "neon"]) {
    for (const set of ["retro", "photo-small", "photo-limit", "photo-fine"]) {
      const s = await open(B, { set, theme, viewport });
      await s.page.locator('[data-for="site"]').scrollIntoViewIfNeeded();
      await s.page.waitForTimeout(300);
      await s.page.screenshot({ path: path.join(OUT, `screen-${wName}-${theme}-${set}.png`) });
      if (set === "retro") {
        await s.page.evaluate(() => window.scrollTo(0, 0));
        await s.page.click('summary:has-text("Plus d\'options")');
        await s.page.getByRole("switch", { name: "Afficher la zone de sécurité" }).check();
        await s.page.getByRole("switch", { name: "Afficher le fond perdu" }).check();
        await s.page.waitForTimeout(400);
        await s.page.locator('section[data-section="view"]').scrollIntoViewIfNeeded();
        await s.page.screenshot({ path: path.join(OUT, `screen-${wName}-${theme}-marks.png`) });
        await s.page.evaluate(() => window.scrollTo(0, 0)); await s.page.waitForTimeout(300);
        await s.page.screenshot({ path: path.join(OUT, `screen-${wName}-${theme}-marks-top.png`) });
        await (await s.page.$("canvas.cs-canvas")).screenshot({ path: path.join(OUT, `card-marks-${wName}-${theme}.png`) });
        await s.page.getByRole("switch", { name: "Afficher la zone de sécurité" }).uncheck();
        await s.page.getByRole("switch", { name: "Afficher le fond perdu" }).uncheck();
        await s.page.click('summary:has-text("Plus d\'options")');
      }
      if (set === "photo-fine") { // a sentence that does not fit on 3 lines: the message under its field
        await s.page.getByLabel(/Phrase sur la carte/).fill(Array.from({ length: 8 }, () => "mmmmmmmmm").join(" "));
        await s.page.waitForTimeout(1200);
        await s.page.locator('[data-for="site"]').scrollIntoViewIfNeeded();
        await s.page.getByLabel(/Phrase sur la carte/).scrollIntoViewIfNeeded();
        await s.page.screenshot({ path: path.join(OUT, `screen-${wName}-${theme}-cut.png`) });
      }
      await s.done();
    }
  }
  await closeBrowser();
});
