// Captures of the studio for the review (1280 and 390 px, light and dark; start, a group open, an error). Run by hand, never by the suite:
//   CURIOSA_DIR=/path/to/Curiosa node scripts/test.mjs tests/helpers/businessCardShots.mjs        (writes to $CARD_SHOTS, default /tmp/card-shots)
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { browser, closeBrowser } from "./dockBrowser.mjs";
import { world, act, openStudio, PEOPLE } from "./businessCardWorld.mjs";
import { startSite } from "./businessCardBrowser.mjs";
import { listCards, adjust } from "../../modules/business-card/lib/data.mjs";

const OUT = process.env.CARD_SHOTS || "/tmp/card-shots";
test("captures", async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const B = await browser();
  if (!B) return;
  for (const lang of ["fr"]) for (const theme of ["light", "dark"]) for (const [wName, viewport] of [["1280", { width: 1280, height: 900 }], ["390", { width: 390, height: 800 }]]) {
    const w = world({ locale: lang });
    const me = w.as(PEOPLE[0]);
    await act(me, "create", { name: "Camille" });
    const card = (await listCards(w.base))[0].card;
    const link = await openStudio(me, card.slug);
    const site = await startSite(w);
    const ctx = await B.newContext({ viewport, locale: lang });
    const page = await ctx.newPage();
    await page.goto(`${site.url}/card/studio?theme=${theme}${link.link.replace("/card/studio", "")}`);
    await page.waitForSelector("#card-studio[data-ready]");
    await page.waitForTimeout(300);
    const base = path.join(OUT, `${theme}-${wName}`);
    await page.screenshot({ path: `${base}-1-start.png`, fullPage: true });
    await page.click('details[data-group="colors"] > summary');
    await page.click('details[data-group="template"] > summary');
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${base}-2-groups.png`, fullPage: true });
    if (wName === "1280") await (await page.$("canvas.cs-canvas")).screenshot({ path: `${base}-card.png` });
    await adjust(w.base, { bytes: 299_999_000 });
    await page.click("button.cs-btn:not(.cs-btn-main)");
    await page.waitForSelector(".cs-status.cs-bad");
    await page.screenshot({ path: `${base}-3-error.png`, fullPage: true });
    await ctx.close(); await site.close();
  }
  await closeBrowser();
});
