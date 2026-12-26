// The weight of the PNG a REAL Chromium makes from the studio: the server refuses more than 1.5 MB (validatePng, reason "size").
// Every picture here comes from the canvas and the encoder of the browser, through the buttons of the studio. A gradient made in node would prove nothing:
// the canvas adds noise (dithering) to its own gradients, and that noise is what once made the "Gradient" background too heavy to be saved.
// Where Chromium and Playwright are missing, these tests are skipped, said loud. People, site and words are invented (Camille, Etoile Nord).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeTempDir } from "./helpers/tmp.mjs";
import { browser, closeBrowser } from "./helpers/dockBrowser.mjs";
import { world, act, openStudio, PEOPLE } from "./helpers/businessCardWorld.mjs";
import { startSite, decodePng } from "./helpers/businessCardBrowser.mjs";
import { validatePng } from "../modules/business-card/lib/png.mjs";
import { ENUMS } from "../modules/business-card/lib/schema.mjs";
import { getImages, listCards } from "../modules/business-card/lib/data.mjs";

after(closeBrowser);
const B = await browser();
const skip = B ? false : "Chromium or Playwright is missing on this machine: the weight of a picture drawn by a real browser cannot be measured";
const TMP = makeTempDir("business-card-weight-");
const MAX = 1_500_000; // written here on purpose: raising the limit of the server must not make this test pass
const THEMES = ["light", "dark", "vivid", "mono", "neon", "trap"]; // "neon": a veil that works, under two colours; "trap": no veil can work (the plain colour is drawn and said)
const MODELS = ["Classic", "Centred", "Band", "Poster"];

async function studio(theme) {
  const w = world({ locale: "en" }), me = w.as(PEOPLE[0]);
  await act(me, "create", { name: "Camille" });
  const card = (await listCards(w.base))[0].card, link = await openStudio(me, card.slug), site = await startSite(w);
  const context = await B.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, locale: "en" });
  const page = await context.newPage();
  await page.goto(`${site.url}/card/studio?theme=${theme}${link.link.replace("/card/studio", "")}`);
  await page.waitForSelector("#card-studio[data-ready]", { timeout: 15000 });
  await page.evaluate(() => { document.querySelector("details.cs-more").open = true; });
  await page.click('section[data-section="print"] label:has-text("PNG")');
  return { w, card, page, done: async () => { await context.close(); await site.close(); } };
}

for (const theme of THEMES) {
  test(`weight, ${theme} site: every layout x every background (plain, gradient, band, the look of the site), with and without the bleed, makes a PNG of 1.5 MB at most that the server accepts; the card is saved for real`, { skip, timeout: 300000 }, async (t) => {
    const s = await studio(theme), bad = [], seen = [];
    try {
      const offered = await s.page.$$eval('section[data-section="back"] input[type=radio]', (l) => l.map((x) => x.value));
      assert.deepEqual(offered, ENUMS.back.filter((b) => b !== "site"), "every background the studio offers is measured");
      const backs = [...offered, "site"];
      for (const bleed of [true, false]) {
        await s.page.locator('section[data-section="print"] input[type=checkbox]').setChecked(bleed);
        for (const model of MODELS) {
          await s.page.click(`.cs-pick-template [role="radio"][aria-label="${model}"]`);
          for (const back of backs) {
            if (back === "site") { const sw = s.page.locator('[data-for="site"] input'); await sw.setChecked(true); }
            else await s.page.locator(`section[data-section="back"] input[value="${back}"]`).check({ force: true });
            const [d] = await Promise.all([s.page.waitForEvent("download", { timeout: 30000 }), s.page.click("button.cs-btn-main")]);
            const file = path.join(process.env.CARD_WEIGHT_DIR || TMP, `${theme}-${model}-${back}-${bleed ? "bleed" : "trim"}.png`);
            await d.saveAs(file);
            await s.page.waitForFunction(() => !document.querySelector("button.cs-btn-main").disabled);
            const bytes = fs.readFileSync(file), v = validatePng(new Uint8Array(bytes)), name = `${model}, ${back}, ${bleed ? "with" : "without"} bleed: ${(bytes.length / 1e6).toFixed(2)} MB`;
            seen.push(bytes.length);
            t.diagnostic(`${theme}, ${name}`);
            if (bytes.length > MAX || !v.ok) { bad.push(`${name} (${v.reason ?? "accepted"})`); continue; }
            assert.deepEqual([v.width, v.height, v.bleed, v.hasPhys], bleed ? [2150, 1441, true, true] : [2008, 1299, false, true], name);
            if (back === "gradient" || (back === "site" && theme === "neon")) {
              // still a gradient over the whole picture: the two far corners differ, and one step along the top edge is never visible (no dither, nothing but a smooth ramp)
              const p = decodePng(bytes), at = (x, y) => [...p.rgb.subarray((y * p.width + x) * 3, (y * p.width + x) * 3 + 3)];
              const far = at(0, 0).map((c, i) => Math.abs(c - at(p.width - 1, p.height - 1)[i]));
              assert.ok(Math.max(...far) > (back === "site" ? 8 : 20), `${name}: the corners differ: ${far}`);
              if (model !== "Band") for (let x = 1; x < p.width; x++) { const a = at(x - 1, 0), b = at(x, 0); assert.ok(a.every((c, i) => Math.abs(c - b[i]) <= 1), `${name}: step at ${x}: ${a} -> ${b}`); }
            }
          }
        }
      }
      assert.deepEqual(bad, [], "too heavy or refused");
      t.diagnostic(`${theme}: ${seen.length} pictures, heaviest ${(Math.max(...seen) / 1e6).toFixed(2)} MB`);
      // and the whole way: Save, the server keeps the picture, for the look of the site and for the gradient
      for (const back of ["gradient", "site"]) {
        await s.page.locator('section[data-section="print"] input[type=checkbox]').setChecked(true);
        if (back === "site") await s.page.locator('[data-for="site"] input').setChecked(true); else await s.page.locator('section[data-section="back"] input[value="gradient"]').check({ force: true });
        await s.page.click("button.cs-btn-quiet");
        await s.page.waitForFunction(() => /cs-bad/.test(document.querySelector("#card-studio .cs-status").className) || document.querySelector("#card-studio .cs-status").textContent === "Saved.", null, { timeout: 30000 });
        assert.equal(await s.page.textContent("#card-studio .cs-status"), "Saved.");
        assert.equal((await listCards(s.w.base))[0].card.back, back);
        assert.equal(validatePng(new Uint8Array(Buffer.from((await getImages(s.w.base, s.card.slug)).row.draft.front, "base64"))).ok, true);
      }
    } finally { await s.done(); }
  });
}
