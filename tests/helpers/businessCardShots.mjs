// Captures of the studio for the review (1280 and 390 px, light and dark): the start, the short path (a theme chosen), "More options" open, an error; then the four layouts
// in several themes drawn by the real engine. Run by hand, never by the suite:
//   CURIOSA_DIR=/path/to/Curiosa node scripts/test.mjs tests/helpers/businessCardShots.mjs        (writes to $CARD_SHOTS, default /tmp/card-shots)
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { browser, closeBrowser } from "./dockBrowser.mjs";
import { world, act, openStudio, PEOPLE } from "./businessCardWorld.mjs";
import { startSite } from "./businessCardBrowser.mjs";
import { listCards, adjust } from "../../modules/business-card/lib/data.mjs";

const OUT = process.env.CARD_SHOTS || "/tmp/card-shots";
const open = async (B, { lang, theme, viewport }) => {
  const w = world({ locale: lang }), me = w.as(PEOPLE[0]);
  await act(me, "create", { name: "Camille" });
  const card = (await listCards(w.base))[0].card, link = await openStudio(me, card.slug), site = await startSite(w);
  const ctx = await B.newContext({ viewport, locale: lang }), page = await ctx.newPage();
  await page.goto(`${site.url}/card/studio?theme=${theme}&lib=1${link.link.replace("/card/studio", "")}`);
  await page.waitForSelector("#card-studio[data-ready]");
  await page.waitForTimeout(300);
  return { w, page, done: async () => { await ctx.close(); await site.close(); } };
};

test("captures", { timeout: 300000 }, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const B = await browser();
  if (!B) return;
  for (const lang of ["fr"]) for (const theme of ["light", "dark"]) for (const [wName, viewport] of [["1280", { width: 1280, height: 900 }], ["390", { width: 390, height: 800 }]]) {
    const s = await open(B, { lang, theme, viewport }), page = s.page, base = path.join(OUT, `${theme}-${wName}`);
    const shot = (name, o = {}) => page.screenshot({ path: `${base}-${name}.png`, ...o });
    await shot("1-start");
    await page.click('.cs-pick-theme [aria-label="Encre"]');
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollBy(0, 450)); // the settings scroll under the sticky preview
    await page.waitForTimeout(200);
    await shot("2-short-path");
    await page.click("summary:has-text(\"Plus d'options\")");
    await page.evaluate(() => document.querySelector("details.cs-more").scrollIntoView());
    await page.waitForTimeout(200);
    await shot("3-more");
    if (wName === "390") { await page.evaluate(() => window.scrollBy(0, 700)); await page.waitForTimeout(200); await shot("3b-more-lower"); }
    await shot("3c-more-full", { fullPage: true });
    await page.click("summary:has-text(\"Plus d'options\")");
    await adjust(s.w.base, { bytes: 299_999_000 });
    await page.click("button.cs-btn-quiet");
    await page.waitForSelector(".cs-status.cs-bad");
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot("4-error");
    await s.done();
  }
  // the four layouts in nine themes, as the engine draws them (the card only)
  const s = await open(B, { lang: "fr", theme: "light", viewport: { width: 1280, height: 900 } });
  for (const [tid, label] of [["classic", "Classique"], ["centered", "Centré"], ["band", "Bandeau"], ["poster", "Affiche"]]) {
    await s.page.click(`.cs-pick-template [role="radio"][aria-label="${label}"]`);
    for (const [name, th] of [["site", "Mon site"], ["ivory", "Ivoire"], ["ink", "Encre"], ["sage", "Sauge"], ["ocean", "Océan"], ["plum", "Prune"], ["white", "Blanc net"], ["graphite", "Graphite"], ["rose", "Rose poudré"]]) {
      await s.page.click(`.cs-pick-theme [role="radio"][aria-label="${th}"]`);
      await s.page.waitForTimeout(250);
      await (await s.page.$("canvas.cs-canvas")).screenshot({ path: path.join(OUT, `card-${tid}-${name}.png`) });
    }
  }
  await s.done();
  // "My site" with the page background, on a site where a veil works (neon), a bright one (vivid) and the trap (no veil can work: the plain colour, said)
  for (const site of ["neon", "vivid", "trap"]) {
    const t = await open(B, { lang: "fr", theme: site, viewport: { width: 1280, height: 900 } });
    for (const [tid, label] of [["classic", "Classique"], ["centered", "Centré"], ["band", "Bandeau"], ["poster", "Affiche"]]) {
      await t.page.click(`.cs-pick-template [role="radio"][aria-label="${label}"]`);
      await t.page.locator('[data-for="site"] input').setChecked(true);
      await t.page.waitForTimeout(250);
      await (await t.page.$("canvas.cs-canvas")).screenshot({ path: path.join(OUT, `site-${site}-${tid}.png`) });
    }
    await t.page.screenshot({ path: path.join(OUT, `site-${site}-screen.png`) });
    await t.done();
  }
  await closeBrowser();
});
