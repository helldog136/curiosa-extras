// Carousel cards: the drawing of the cards (page.mjs + scripts/cards.js), checked against references kept in tests/golden/blog-cards/.
//  1. Everywhere: cards.js runs on a stand-in of the page with a recording 2D context. Every drawing call (shape, text, font, colour, position) is compared
//     with draw-log.json. Text widths come from a rule (characters × size × 0.55), not from a real font: this proves the layout and the drawing orders,
//     not the pixels.
//  2. Where Chromium and Playwright exist: the real page is drawn in Chromium, each card is shrunk to 108 × 135 and compared with card-<n>.png, with a small
//     tolerance (fonts differ from one machine to another). Where they are missing, this test is skipped, said loud.
// Rewrite the references after a wanted change of the drawing: BLOG_CARDS_WRITE_REFS=1, then look at the pictures before committing them.
// The article, the site and the people are invented (Camille, etoile_nord, Lune douce).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import { browser, closeBrowser } from "./helpers/dockBrowser.mjs";
import def from "../modules/blog-cards/index.mjs";

const DIR = new URL("../modules/blog-cards/", import.meta.url);
const REFS = new URL("./golden/blog-cards/", import.meta.url);
const WRITE = process.env.BLOG_CARDS_WRITE_REFS === "1";
const fr = JSON.parse(fs.readFileSync(new URL("locales/fr.json", DIR), "utf8"));
const CARDS = fs.readFileSync(new URL("scripts/cards.js", DIR), "utf8");

const BLOG = { id: "i1", key: "blog", module: "blog", basePath: "blog", name: "Blog" };
const ARTICLE = {
  id: "e-carnet", slug: "le-carnet", title: "Le carnet de Camille", summary: "", path: "/blog/le-carnet", cover: null, publishedAt: new Date(Date.now() - 86_400_000),
  body: "Le matin, Camille ouvre son carnet. Elle écrit trois lignes avant le café.\n\n## Le soir\n\netoile_nord relit les pages à voix basse.\n\n"
    + "- Une ligne pour le temps\n- Une ligne pour une idée\n- Une ligne pour demain\n\n> Écrire peu, mais chaque jour.\n> — etoile_nord",
};
async function pageHtml() {
  const ctx = fakeCtx({ key: "cartes", entries: [ARTICLE], instances: [BLOG], locale: "fr", messages: fr, siteUrl: "https://lune-douce.example/" });
  ctx.instance.basePath = "cartes";
  ctx.api.instances.list = async () => [BLOG];
  ctx.api.site = async () => ({ name: "Lune douce", logo: null });
  return (await def.page(ctx, { segments: ["le-carnet"] })).blocks[0].html;
}
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/* ───────── 1. the recording context ───────── */

const r2 = (n) => (typeof n === "number" ? Math.round(n * 100) / 100 : n);
/** A 2D context that draws nothing and writes down every call, with the colour and the font in force for the calls that paint. */
function recorder(log) {
  const state = { font: "10px sans-serif", fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, letterSpacing: "0px", textAlign: "start", textBaseline: "alphabetic", shadowColor: "", shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, lineCap: "butt" };
  const stack = [];
  const px = () => Number(/(\d+(?:\.\d+)?)px/.exec(state.font)?.[1] ?? 10);
  const PAINT = { fillText: ["fillStyle", "font", "letterSpacing", "textAlign"], fillRect: ["fillStyle"], fill: ["fillStyle", "shadowColor"], stroke: ["strokeStyle", "lineWidth"], drawImage: [] };
  return new Proxy({}, {
    get(_t, name) {
      if (name === "measureText") return (s) => ({ width: [...String(s)].length * px() * 0.55 });
      if (name === "save") return () => { stack.push({ ...state }); };
      if (name === "restore") return () => { Object.assign(state, stack.pop() ?? {}); };
      if (name === "createLinearGradient") return (...a) => ({ addColorStop: (...s) => log.push(["stop", ...s.map(r2)]), toString: () => `gradient(${a.map(r2).join(",")})` });
      if (name in state) return state[name];
      return (...args) => { log.push([String(name), ...args.map((a) => (typeof a === "object" && a ? String(a) : r2(a))), ...(PAINT[name] ?? []).map((k) => String(state[k]))]); };
    },
    set(_t, name, value) { state[name] = value; return true; },
  });
}

/** The look of a site, as getComputedStyle would give it on the probes (the defaults written by page.mjs, on a dark site). */
const LOOK = {
  "blog-cards.card": { color: "rgb(244, 244, 245)", backgroundColor: "rgb(18, 18, 20)", width: "1080px", height: "1350px" },
  "blog-cards.card-title": { fontWeight: "700" },
  "blog-cards.card-rule": { width: "120px", height: "6px", backgroundColor: "rgb(232, 162, 59)" },
  "blog-cards.card-cta": { backgroundColor: "rgb(232, 162, 59)", color: "rgb(17, 17, 17)", borderTopLeftRadius: "16px", fontWeight: "700" },
  "blog-cards.card-logo": { height: "72px" },
  "blog-cards.card-quote": { fontStyle: "italic" },
  "blog-cards.card-number": { color: "rgb(244, 244, 245)", backgroundColor: "rgb(28, 28, 31)", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: "rgb(58, 58, 61)", borderTopLeftRadius: "36px", width: "160px", height: "72px", paddingLeft: "14px" },
};
const style = (part) => ({
  color: "rgb(244, 244, 245)", backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none", backgroundSize: "auto", backgroundPosition: "0% 0%", backgroundRepeat: "repeat",
  fontFamily: "sans-serif", fontWeight: "400", fontStyle: "normal", textTransform: "none", letterSpacing: "normal",
  borderTopWidth: "0px", borderTopStyle: "none", borderTopColor: "rgb(0, 0, 0)", borderTopLeftRadius: "0px", boxShadow: "none", width: "0px", height: "0px", paddingLeft: "0px", ...LOOK[part],
});

/** A picture of the site that loads at once, 200 × 200. */
class FakeImage {
  set src(v) { this.url = v; this.naturalWidth = 200; this.naturalHeight = 200; setTimeout(() => this.onload?.(), 0); }
  get src() { return this.url; }
  toString() { return `img(${this.url})`; }
}

/** cards.js on a stand-in of the page. Resolves when the cards are ready (or failed). */
async function drawInVm(html, looks = {}, { closing = true } = {}) {
  const attrs = { "data-bc": unesc(/data-bc="([^"]*)"/.exec(html)[1]) };
  const root = {
    getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = String(v); },
    querySelectorAll: () => [...html.matchAll(/data-skin-part="([^"]+)"/g)].map((m) => ({ part: m[1], getAttribute: () => m[1] })),
  };
  const el = (extra = {}) => ({ hidden: false, textContent: "", children: [], replaceChildren(...c) { this.children = c; }, appendChild(c) { this.children.push(c); }, setAttribute(k, v) { (this.attrs ??= {})[k] = v; }, addEventListener() {}, ...extra });
  const nodes = { "bc-strip": el(), "bc-warn": el(), "bc-closing": el({ checked: closing }), "bc-status": el({ textContent: "Préparation des cartes…" }) };
  const logs = [];
  const document = {
    querySelector: (s) => (s === ".bc[data-bc]" ? root : null),
    getElementById: (id) => nodes[id] ?? null,
    createElement: (tag) => (tag === "canvas" ? el({ getContext() { const log = []; logs.push(log); this.log = log; return recorder(log); } }) : el()),
    fonts: { load: async () => [], check: () => true },
  };
  const context = vm.createContext({ document, getComputedStyle: (p) => ({ ...style(p.part), ...looks[p.part] }), location: { href: "https://lune-douce.example/cartes/le-carnet", origin: "https://lune-douce.example" }, URL, Image: FakeImage, setTimeout, clearTimeout, console });
  vm.runInContext(CARDS, context);
  for (let i = 0; i < 200 && !["ready", "failed"].includes(attrs["data-bc-state"]); i++) await new Promise((r) => setTimeout(r, 5));
  const cards = nodes["bc-strip"].children.map((li) => li.children[0]);
  return { attrs, nodes, cards: cards.map((c) => ({ label: c.attrs["aria-label"], calls: c.log })) };
}

test("the drawing of every card matches the reference drawing (layout, texts, fonts, colours)", async () => {
  const { attrs, nodes, cards } = await drawInVm(await pageHtml());
  assert.equal(attrs["data-bc-state"], "ready");
  assert.equal(cards.length, 6, "the opening card, a text, a heading, a list, a quote, the closing card");
  const got = { pairs: JSON.parse(attrs["data-bc-pairs"]), warnings: nodes["bc-warn"].children.map((li) => li.textContent), cards };
  const file = new URL("draw-log.json", REFS);
  if (WRITE) { fs.mkdirSync(REFS, { recursive: true }); fs.writeFileSync(file, `${JSON.stringify(got, null, 0).replace(/\],\[/g, "],\n[")}\n`); }
  assert.deepEqual(got, JSON.parse(fs.readFileSync(file, "utf8")), "the drawing changed: if it is wanted, rewrite the references (BLOG_CARDS_WRITE_REFS=1) and look at them");
});

/* ───────── the page number "n/x", bottom right of every card ───────── */

const PLATE = { x: 830, y: 1188, w: 160, h: 72 }; // right edge 1080 − 90, bottom 1350 − 90, 160 × 72
const numbers = (cards) => cards.map((c) => c.calls.filter((k) => k[0] === "fillText" && /^\d+\/\d+$/.test(k[1])));

test("every card carries its page number n/x bottom right, x counts every card (the last one included), drawn last", async () => {
  for (const closing of [true, false]) {
    const { cards } = await drawInVm(await pageHtml(), {}, { closing });
    const total = closing ? 6 : 5;
    assert.equal(cards.length, total);
    numbers(cards).forEach((list, i) => {
      assert.equal(list.length, 1, `card ${i + 1}: one page number`);
      const [, text, x, y, color, font, , align] = list[0];
      assert.equal(text, `${i + 1}/${total}`);
      assert.deepEqual([x, y, align], [PLATE.x + PLATE.w / 2, PLATE.y + PLATE.h / 2 + 14, "center"], "centred in its plate");
      assert.match(font, / 40px /, "40 px");
      assert.equal(color, "rgb(244, 244, 245)");
      assert.deepEqual(cards[i].calls.at(-1), list[0], "drawn last: nothing covers it");
      assert.ok(cards[i].calls.some((k) => k[0] === "roundRect" && k[1] === PLATE.x && k[2] === PLATE.y && k[3] === PLATE.w && k[4] === PLATE.h), "on its plate");
    });
    assert.equal(numbers(cards).at(-1)[0][1], `${total}/${total}`, "the last card says x/x");
  }
});

test("no more 'Swipe' line: no key card.swipe, no arrow drawn", async () => {
  for (const lang of ["fr", "en"]) {
    const m = JSON.parse(fs.readFileSync(new URL(`locales/${lang}.json`, DIR), "utf8"));
    assert.ok(!("card.swipe" in m), lang);
    assert.ok(!Object.values(m).some((v) => /glisser|swipe/i.test(v)), lang);
  }
  assert.ok(!/swipe/i.test(CARDS));
  const { cards } = await drawInVm(await pageHtml());
  assert.ok(!cards.some((c) => c.calls.some((k) => k[0] === "fillText" && /→|glisser|swipe/i.test(k[1]))));
});

test("'12/12' fits the default plate: its width at 40 px plus 2 × 14 px of padding stays within 160 px; a wider number widens the plate up to 240 px", async () => {
  assert.ok("12/12".length * 40 * 0.55 + 2 * 14 <= 160, "measured with the rule of the recording context");
  // A skin that asks for a narrow plate and a large padding: the plate grows to hold the number, and the padding is capped at 14 px.
  const { cards } = await drawInVm(await pageHtml(), { "blog-cards.card-number": { ...LOOK["blog-cards.card-number"], width: "40px", paddingLeft: "60px" } });
  const w = 3 * 40 * 0.55 + 2 * 14; // "1/6"
  assert.ok(cards[0].calls.some((k) => k[0] === "roundRect" && k[1] === 990 - w && k[3] === w), "the plate holds the number, 14 px of padding at most");
  const wide = await drawInVm(await pageHtml(), { "blog-cards.card-number": { ...LOOK["blog-cards.card-number"], width: "900px", height: "400px" } });
  assert.ok(wide.cards[0].calls.some((k) => k[0] === "roundRect" && k[1] === 990 - 240 && k[2] === 1260 - 160 && k[3] === 240 && k[4] === 160), "240 × 160 at most");
});

test("the corners and the ornament of a skin leave the page number free: the plate is cut out of the corners, the ornament stays above its band", async () => {
  const pic = { backgroundImage: 'url("/skin/coin.png")', width: "200px", height: "200px" };
  const { cards } = await drawInVm(await pageHtml(), { "blog-cards.card-corner": pic, "blog-cards.card-ornament": { ...pic, width: "600px", height: "240px", backgroundSize: "contain", backgroundRepeat: "no-repeat" } });
  const calls = cards[1].calls;
  const clip = calls.findIndex((k) => k[0] === "clip" && k[1] === "evenodd");
  assert.ok(clip > 0, "the corners are drawn in a clip");
  assert.deepEqual(calls.slice(clip - 2, clip).map((k) => k.slice(0, 5)), [["rect", 0, 0, 1080, 1350], ["rect", PLATE.x, PLATE.y, PLATE.w, PLATE.h]], "with the plate cut out");
  assert.equal(calls.slice(clip).filter((k) => k[0] === "drawImage" && /coin/.test(k[1])).length >= 4, true, "four corners");
  const orn = calls.find((k) => k[0] === "roundRect" && k[3] === 600 && k[4] === 240);
  assert.ok(orn && orn[2] + 240 <= PLATE.y - 32, `the ornament ends above the band of the number (${orn?.[2]})`);
});

test("the page number is measured for contrast on its plate, like every text on a solid colour; on a picture it is not listed", async () => {
  const pairs = JSON.parse((await drawInVm(await pageHtml())).attrs["data-bc-pairs"]);
  assert.ok(pairs.some((p) => p.part === "number" && p.fg === "rgb(244, 244, 245)" && p.bg === "rgb(28, 28, 31)"), JSON.stringify(pairs));
  const half = JSON.parse((await drawInVm(await pageHtml(), { "blog-cards.card-number": { ...LOOK["blog-cards.card-number"], backgroundColor: "rgba(255, 255, 255, 0.5)" } })).attrs["data-bc-pairs"]);
  assert.ok(half.some((p) => p.part === "number" && p.bg === "rgb(137,137,138)"), "a translucent plate is laid on the card colour");
  const pic = JSON.parse((await drawInVm(await pageHtml(), { "blog-cards.card-number": { ...LOOK["blog-cards.card-number"], backgroundImage: 'url("/skin/plaque.png")' } })).attrs["data-bc-pairs"]);
  assert.ok(!pic.some((p) => p.part === "number" && p.bg === "rgb(28, 28, 31)"), "no solid colour behind it: not listed");
});

test("a translucent sheet is laid on the card colour before the contrast check", async () => {
  const bgs = async (looks) => JSON.parse((await drawInVm(await pageHtml(), looks)).attrs["data-bc-pairs"]).map((p) => p.bg);
  const sheet = { backgroundColor: "rgba(255, 255, 255, 0.5)" };
  assert.ok((await bgs({ "blog-cards.page": sheet })).includes("rgb(137,137,138)"), "half-white on rgb(18, 18, 20)");
  assert.ok((await bgs({ "blog-cards.page": { backgroundColor: "rgb(255, 255, 255)" } })).includes("rgb(255, 255, 255)"), "an opaque sheet is passed as it is");
});

test("once the cards are drawn, the page keeps one status only: the preparation message is gone", async () => {
  const html = await pageHtml();
  const { nodes } = await drawInVm(html);
  assert.equal(nodes["bc-status"].hidden, true);
  assert.equal(nodes["bc-status"].textContent, "", "an empty status, even where a skin shows hidden elements");
  assert.match(html, /\.bc \[hidden\]\{display:none!important\}/, "a hidden status stays hidden whatever the skin says of paragraphs");
});

/* ───────── 2. the real drawing, in Chromium ───────── */

const SMALL = { w: 108, h: 135 };
const SITE_CSS = `:root{--v-bg:#121214;--v-fg:#f4f4f5;--v-muted:#a1a1a3;--v-accent:#e8a23b;--v-accent-fg:#111;--v-font:sans-serif}
body{margin:0;background:var(--v-bg);color:var(--v-fg);font-family:var(--v-font)} p,[role="status"]{display:block}`; // a skin that shows every paragraph

after(closeBrowser);

test("in Chromium: each card, shrunk to 108 × 135, matches its reference picture; one status after the export", async (t) => {
  const b = await browser();
  if (!b) { t.skip("Chromium or Playwright missing here: the pixels of the cards are not compared (the drawing log above still is)"); return; }
  const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    await page.setContent(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${SITE_CSS}</style></head><body>${await pageHtml()}</body></html>`);
    await page.addScriptTag({ content: CARDS });
    await page.waitForFunction(() => ["ready", "failed"].includes(document.querySelector(".bc").getAttribute("data-bc-state")), null, { timeout: 15000 });
    assert.equal(await page.evaluate(() => document.querySelector(".bc").getAttribute("data-bc-state")), "ready");
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("bc-status")).display), "none", "the preparation message is not left on screen");
    // The page number in the real font of the plate: "12/12" and "99/99" at 40 px, plus 2 × 14 px of padding, fit the default plate of 160 px.
    const widths = await page.evaluate(() => {
      const s = getComputedStyle(document.querySelector('[data-skin-part="blog-cards.card-number"]')), g = document.createElement("canvas").getContext("2d");
      g.font = `${s.fontStyle} ${s.fontWeight} 40px ${s.fontFamily}`;
      return Object.fromEntries(["12/12", "99/99", "999/999"].map((x) => [x, Math.ceil(g.measureText(x).width)]));
    });
    t.diagnostic(`page number at 40 px: ${JSON.stringify(widths)}`);
    for (const x of ["12/12", "99/99"]) assert.ok(widths[x] + 2 * 14 <= 160, `${x}: ${widths[x]} px + 28 px`);
    const shots = await page.evaluate(({ w, h }) => [...document.querySelectorAll("#bc-strip canvas")].map((c) => {
      const s = document.createElement("canvas"); s.width = w; s.height = h;
      const g = s.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, w, h);
      return { url: s.toDataURL("image/png"), size: [c.width, c.height] };
    }), SMALL);
    assert.equal(shots.length, 6);
    for (const s of shots) assert.deepEqual(s.size, [1080, 1350]);
    if (WRITE) {
      fs.mkdirSync(REFS, { recursive: true });
      shots.forEach((s, i) => fs.writeFileSync(new URL(`card-${i + 1}.png`, REFS), Buffer.from(s.url.split(",")[1], "base64")));
    }
    for (let i = 0; i < shots.length; i++) {
      const ref = `data:image/png;base64,${fs.readFileSync(new URL(`card-${i + 1}.png`, REFS)).toString("base64")}`;
      const diff = await page.evaluate(async ({ a, b, w, h }) => {
        const pixels = async (url) => { const img = new Image(); img.src = url; await img.decode(); const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.drawImage(img, 0, 0); return g.getImageData(0, 0, w, h).data; };
        const [p, q] = [await pixels(a), await pixels(b)];
        let sum = 0, far = 0;
        for (let k = 0; k < p.length; k += 4) { const d = (Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2])) / 3; sum += d; if (d > 64) far++; }
        return { mean: sum / (w * h), far: far / (w * h) };
      }, { a: shots[i].url, b: ref, ...SMALL });
      // A font a little different moves the grey of the text a little; a moved block, another colour or a missing text moves much more.
      assert.ok(diff.mean <= 4 && diff.far <= 0.02, `card ${i + 1} differs from its reference (mean ${diff.mean.toFixed(2)}, far ${(diff.far * 100).toFixed(1)} %)`);
    }
  } finally { await page.close(); }
});
