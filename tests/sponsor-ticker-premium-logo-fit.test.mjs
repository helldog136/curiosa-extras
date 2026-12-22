// Sponsor ticker 1.9.1: the logo of a premium partner is always shown WHOLE on the plate, whatever its shape. Invented names only (etoile_nord, lune_douce); no network:
// the logos are SVG images made in memory and served from the test's own local server, the page runs in Chromium (skipped, with the reason, where the repository's convention finds none).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { browser, closeBrowser } from "./helpers/dockBrowser.mjs";

const DIR = new URL("../modules/sponsor-ticker", import.meta.url).pathname;
const manifest = JSON.parse(fs.readFileSync(`${DIR}/module.json`, "utf8")), en = JSON.parse(fs.readFileSync(`${DIR}/locales/en.json`, "utf8"));
const tk = (await import("../modules/sponsor-ticker/index.mjs")).default;
const PM = await import("../modules/sponsor-ticker/premium.mjs");

/** An SVG of `w` x `h` px with a frame drawn on its very edge: any cut edge would be a cut line. */
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}<rect x="1" y="1" width="${w - 2}" height="${h - 2}" fill="none" stroke="#fff" stroke-width="2"/></svg>`;
const SHAPES = [
  ["square 1:1", svg(200, 200, `<rect width="200" height="200" fill="#d94"/>`)],
  ["wide 4:1", svg(400, 100, `<rect width="400" height="100" fill="#4ad"/>`)],
  ["tall 1:3", svg(100, 300, `<rect width="100" height="300" fill="#a4d"/>`)],
  ["very tall 1:10", svg(40, 400, `<rect width="40" height="400" fill="#4d8"/>`)],
  ["tiny 8x8", svg(8, 8, `<rect width="8" height="8" fill="#fd4"/>`)],
  ["green text on two lines", svg(150, 100, `<g fill="#3c6" font-family="sans-serif" font-weight="700" font-size="40"><text x="75" y="42" text-anchor="middle">lune</text><text x="75" y="88" text-anchor="middle">douce</text></g>`)],
  ["transparent", svg(120, 120, `<circle cx="60" cy="60" r="52" fill="none" stroke="#fff" stroke-width="6"/>`)],
];

/* ───────────── the rules, read from the page itself (no browser needed: this part runs in the CI too) ───────────── */

const css = (() => {
  const html = PM.premiumPage({ dataUrl: "/x", tokens: "", motion: "", plate: "dark", d: PM.durations() });
  return html.match(/<style>([\s\S]*?)<\/style>/)[1];
})();
const rule = (sel) => { const m = css.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.]/g, "\\.")}\\{([^}]*)\\}`, "m")); assert.ok(m, `the rule ${sel} exists`); return m[1]; };
const units = (v) => Number(v.match(/calc\((\d+(?:\.\d+)?)\*var\(--pm-u\)\)/)?.[1]);

test("rules: the logo is bounded by the room the panel leaves it, never by a fixed height alone", () => {
  const el = manifest.overlayElements.find((e) => e.id === "premium"), frameH = el.size.height;
  const panel = rule(".pm-panel"), padTop = units(panel.match(/padding:(calc\([^)]*\)\))/)[1]), border = Number(panel.match(/border:(\d+)px/)[1]);
  const room = frameH - 2 * padTop - 2 * border;   // what is left for the logo, in canvas units (the border is one real pixel on each side)
  const logo = rule(".pm-logo"), page = rule(".pm-page"), cap = units(logo.match(/calc\(\d+\*var\(--pm-u\)\)/)[0]);
  const bounded = /max-height:min\(100%,/.test(logo) && /(^|;)height:100%/.test(page) && /max-height:100%/.test(page);   // a percentage needs a parent of a definite height
  assert.ok(bounded || cap <= room, `the logo is ${cap} units high at most but only ${room} are left in a ${frameH}-unit frame, and nothing bounds it by the room`);
  assert.match(logo, /object-fit:contain/);
  assert.doesNotMatch(logo, /object-fit:(cover|fill)/);
  assert.match(logo, /max-width:100%/);
  assert.doesNotMatch(rule(".pm-logo") + rule(".pm-page"), /overflow:hidden/, "the logo and its page never hide what overflows");
  assert.match(rule(".pm-panel"), /overflow:hidden/, "the panel keeps clipping (the rounded corners): that is why the logo must fit inside it");
});

/* ───────────── the real page, in a real browser ───────────── */

const b = await browser();
const NO_BROWSER = b ? false : "no Playwright/Chromium here (set CURIOSA_CHROMIUM or PLAYWRIGHT_BROWSERS_PATH)";
const BROWSER = { skip: NO_BROWSER, timeout: 90_000 };
after(closeBrowser);

/** Renders the real premium page (320x88, the natural size of the element) with one premium partner whose logo is `image`; `panelPadding` simulates a skin that gives the panel more room around the content. */
async function measure(image, { panelPadding = null, arrival = "fade" } = {}) {
  const ctx = fakeCtx({ key: "ticker", name: "Sponsors", locale: "en", messages: en, settings: {}, topics: { "sponsor.card": [], "sponsor.command": [], "partnership.partner": [{ id: "p1", title: "Etoile Nord", tier: "premium", logo: "/uploads/etoile_nord.svg", share: 100 }] } });
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    if (u.pathname === "/uploads/etoile_nord.svg") { res.writeHead(200, { "content-type": "image/svg+xml" }); res.end(image); return; }
    const h = tk.routes[u.pathname.replace(/^\/m\/ticker\//, "")];
    if (!h) { res.writeHead(404); res.end("no"); return; }
    const r = await h(new Request(`https://x.test${u.pathname}${u.search}`), ctx);
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let context = null;
  try {
    context = await b.newContext({ viewport: { width: 320, height: 88 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto(`http://127.0.0.1:${server.address().port}/m/ticker/premium?lang=en&ov-w=320&ov-h=88&ov-fit=scale&ov-tv=1&ov-text=light&ov-surface=soft&opt-arrival=${arrival}`, { timeout: 15_000 });
    await page.waitForSelector(".pm-page.pm-in img.pm-logo");
    await page.waitForFunction(() => document.querySelector("img.pm-logo").complete && document.querySelector("img.pm-logo").naturalWidth > 0);
    if (panelPadding) await page.evaluate((p) => { document.getElementById("pm-panel").style.padding = p; }, panelPadding);
    await new Promise((r) => setTimeout(r, 150));   // the 1 ms fade of reduced motion is over
    return await page.evaluate(() => {
      const rect = (e) => { const x = e.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom, w: x.width, h: x.height }; };
      const img = document.querySelector("img.pm-logo"), panel = document.getElementById("pm-panel"), cs = getComputedStyle(panel), p = rect(panel), px = (v) => parseFloat(v);
      const content = { l: p.l + px(cs.borderLeftWidth) + px(cs.paddingLeft), r: p.r - px(cs.borderRightWidth) - px(cs.paddingRight), t: p.t + px(cs.borderTopWidth) + px(cs.paddingTop), b: p.b - px(cs.borderBottomWidth) - px(cs.paddingBottom) };
      const i = rect(img), at = (x, y) => document.elementFromPoint(x, y) === img;
      return { img: i, plate: rect(document.getElementById("pm-plate")), content, nat: [img.naturalWidth, img.naturalHeight], objectFit: getComputedStyle(img).objectFit, overflow: getComputedStyle(img).overflow,
        corners: [at(i.l + 0.6, i.t + 0.6), at(i.r - 0.6, i.t + 0.6), at(i.l + 0.6, i.b - 0.6), at(i.r - 0.6, i.b - 0.6)] };
    });
  } finally { await context?.close().catch(() => {}); server.close(); }
}
const EPS = 0.51;   // sub-pixel rounding of a scaled image
function assertWhole(name, m) {
  const { img, plate, content, nat } = m;
  assert.ok(img.w > 0 && img.h > 0, `${name}: the logo has a size`);
  assert.ok(img.l >= content.l - EPS && img.r <= content.r + EPS && img.t >= content.t - EPS && img.b <= content.b + EPS, `${name}: the logo (${JSON.stringify(img)}) stays inside the room of the panel (${JSON.stringify(content)})`);
  assert.ok(img.l >= plate.l + 8 - EPS && img.r <= plate.r - 12 + EPS && img.t >= plate.t + 8 - EPS && img.b <= plate.b - 8 + EPS || m.padded, `${name}: at least the padding of the plate is kept around the logo`);
  assert.equal(m.objectFit, "contain");
  assert.ok(["visible", "clip"].includes(m.overflow), `${name}: the image has no scrolling or hiding box of its own (${m.overflow})`);   // a replaced element clips to its own box by default: that is fine, its box IS the whole image
  assert.ok(Math.abs(img.w / img.h - nat[0] / nat[1]) / (nat[0] / nat[1]) < 0.02, `${name}: shown whole, not stretched: ${img.w.toFixed(1)}x${img.h.toFixed(1)} for ${nat.join("x")}`);
  assert.ok(img.w <= nat[0] + EPS && img.h <= nat[1] + EPS, `${name}: a small logo is never enlarged`);
  assert.deepEqual(m.corners, [true, true, true, true], `${name}: the four corners of the image are visible (nothing clips it)`);
}

test("browser: Chromium is available for the logo tests", { skip: NO_BROWSER, timeout: 30_000 }, () => { assert.equal(b.newContext.name, "newContext"); });

for (const [name, image] of SHAPES) {
  test(`browser: the ${name} logo is shown whole inside the plate, with the padding kept`, BROWSER, async () => { assertWhole(name, await measure(image)); });
}
for (const [name, image] of SHAPES.filter(([n]) => /tall 1:3|green text|wide|square/.test(n))) {
  test(`browser: the ${name} logo still fits whole when a skin gives the panel more room around the content`, BROWSER, async () => { assertWhole(name, { ...(await measure(image, { panelPadding: "20px 28px" })), padded: true }); });
}
test("browser: the tall logos also fit with the slide arrival (the page is at rest once shown)", BROWSER, async () => {
  assertWhole("tall 1:3 (slide)", await measure(SHAPES[2][1], { arrival: "slide" }));
});
