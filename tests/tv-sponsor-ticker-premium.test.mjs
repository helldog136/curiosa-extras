// TV type scale (core 0.11.0) for the "Premium partners" element: every page of the cycle (logo or name, tagline, command) keeps its text at 24 px of canvas or more, never overflows, is never clipped,
// at ov-tv 1 (320x88) and 2 (640x176), with the longest allowed texts (a 45-character tagline, a 31-character command, an 80-character name). Invented names only.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { tvSuite } from "./helpers/tvLegibility.mjs";

const DIR = new URL("../modules/sponsor-ticker", import.meta.url).pathname;
const en = JSON.parse(fs.readFileSync(`${DIR}/locales/en.json`, "utf8"));
const tk = (await import("../modules/sponsor-ticker/index.mjs")).default;

const LONG = { id: "p1", title: "Etoile Nord Outdoor and Camping Supplies for Long Clear Nights Under Open Skies", tier: "premium", hook: "Light tents for long clear nights, outdoors.", command: "!etoile_nord_camping_gear_night", share: 100 };
const ctx = (p) => fakeCtx({ key: "ticker", name: "Sponsors", locale: "en", messages: en, topics: { "sponsor.card": [], "core.entry": [], "partnership.partner": [p], "sponsor.command": [] } });
const render = (p) => async (q) => {
  const c = ctx(p);
  const html = await (await tk.routes.premium(new Request(`https://x.test/m/ticker/premium?${q}`), c)).text();
  return { html, url: `https://x.test/m/ticker/premium?${q}`, handler: async (u) => (new URL(u).pathname.endsWith("/premium/data") ? tk.routes["premium/data"](new Request(u), c) : null) };
};
const waitFor = (sel) => (page) => page.waitForSelector(sel, { timeout: 12_000 }).then(() => page.waitForTimeout(400));
const frames = [{ name: "long texts", w: 320, h: 88, extra: { "opt-rhythm": "fast" } }, { name: "slide", w: 320, h: 88, extra: { "opt-rhythm": "fast", "opt-arrival": "slide", "ov-text": "dark" } }];

for (const [page, sel] of [["name (no logo)", ".pm-name"], ["tagline", ".pm-hook"], ["command", ".pm-cmd"]]) {
  tvSuite({ test, before, after, label: `sponsor-ticker premium ${page}`, render: render(LONG), afterLoad: waitFor(sel), frames, settle: 300 });
}

test("TV scale sponsor-ticker premium: without a premium partner the page paints nothing", async () => {
  const c = ctx({ id: "x", title: "Marque Grise" });
  const html = await (await tk.routes.premium(new Request("https://x.test/m/ticker/premium?ov-w=320&ov-h=88&ov-fit=scale&ov-tv=1"), c)).text();
  assert.match(html, /id="pm-stage" hidden/);
  assert.deepEqual((await (await tk.routes["premium/data"](new Request("https://x.test/m/ticker/premium/data"), c)).json()).items, []);
});
