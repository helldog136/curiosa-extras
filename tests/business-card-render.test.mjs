// Business cards, the engine (scripts/render.js, layout() is pure): the four layouts in the eight themes and in "My site", the rules of the printer (sizes, weights, contrasts,
// the zone of a text), the QR code (tile of 20 mm, whole pixels), the veil of "Page background" (two extremes, floor, ceiling, fall back, a trap skin), long sentences and names.
// Everything is computed in node with a measure of text; the real pixels are checked in Chromium (business-card-browser and business-card-weight). People and site are invented.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { defaultRecipe, ENUMS, parseRecipe } from "../modules/business-card/lib/schema.mjs";

const require = createRequire(import.meta.url);
const R = require("../modules/business-card/scripts/render.js");
const PT = R.DPI / 72, mm = R.mm;
const measure = (_f, size, text) => Array.from(text).length * size * 0.55;
const FONTS = { heading: "serif", text: "sans-serif", system: "sans-serif" };
const SKIN = { bg: "#ffffff", fg: "#111111", accent: "#b4472b", accent2: "#2a6f77" };
const envOf = (o = {}) => ({ site: { name: "Etoile Nord", address: "etoile-nord.example" }, skin: SKIN, fonts: FONTS, measure, logo: { w: 240, h: 80 }, qr: { modules: 29 }, side: "front", ...o });
const recipeOf = (o = {}) => ({ ...defaultRecipe({ name: "Camille Lune", phrase: "Des jeux, des histoires, de la bonne humeur." }), role: "Créatrice de contenu", ...o });
const themed = (theme, o = {}) => recipeOf({ colors: { bg: theme.bg, fg: theme.fg, accent: theme.accent }, ...o });
// two skins of the public skins, as the studio reads them (invented names in the texts, real colours kept only to find the figures of the study again)
const RETRO = { id: "retro", bg: "#0a0612", fg: "#f5f0ff", accent: "#ff5af2", accent2: "#26e8ff" };
const FEODAL = { id: "feodal", bg: "#d9d2c0", fg: "#1d1a2c", accent: "#203f94", accent2: "#9d1e1e" };
const TRAP = { id: "trap", bg: "#10121c", fg: "#f1f3fa", accent: "#303a6b", accent2: "#5a2f6b" }; // an accent that is dark on a dark background
const ALL = [...R.THEMES, RETRO, FEODAL];
const TEMPLATES = ENUMS.template;

const text = (plan) => plan.ops.filter((o) => o.k === "text");
const box = (o) => { const w = measure("", o.s, o.text) + (o.ls || 0) * Array.from(o.text).length, x = o.align === "center" ? o.x - w / 2 : o.x; return { x, y: o.y, w, h: o.s }; };
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** The colours under a point: the last picture-wide or band rectangle (or gradient: its two ends) drawn before the order `i`. */
function under(plan, i, x, y) {
  let colours = null;
  for (let k = 0; k < i; k++) {
    const o = plan.ops[k];
    if ((o.k === "rect" || o.k === "grad") && o.w > mm(20) && o.h > mm(20) && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h) colours = o.k === "rect" ? [o.fill] : [o.from, o.to];
  }
  return colours;
}

test("the eight themes: every pair reads (text 13:1 and more, accent 5.1:1 and more) and the list is the one of the study", () => {
  assert.deepEqual(R.THEMES.map((t) => t.id), ["ivory", "ink", "sage", "ocean", "plum", "white", "graphite", "rose"]);
  assert.deepEqual(R.THEMES.map((t) => [t.bg, t.fg, t.accent].join("/")), [
    "#f6f1e7/#1d1b18/#a8481f", "#14161f/#f2efe8/#e8a23b", "#e8efe4/#18271e/#2f6b4c", "#0e2a3c/#eaf3f7/#5fcde0", "#2a1636/#f6eef9/#f08fe0", "#ffffff/#111318/#2a52d6", "#23262b/#f4f4f2/#ff7a5c", "#fbe8ec/#2a1820/#a82253"]);
  for (const t of R.THEMES) {
    assert.ok(R.ratio(t.bg, t.fg) >= 13, `${t.id} text ${R.ratio(t.bg, t.fg)}`);
    assert.ok(R.ratio(t.bg, t.accent) >= 5.1, `${t.id} accent ${R.ratio(t.bg, t.accent)}`);
  }
});

test("4 layouts x 8 themes (and 2 skins for My site): every text reads (4.5:1 on its own zone), sizes and weights follow the zone, nothing leaves the safe zone, the QR tile is 20 mm", () => {
  for (const template of TEMPLATES) for (const theme of ALL) for (const size of ENUMS.size) {
    const plan = R.layout(themed(theme, { template, fonts: { title: "heading", text: "text", size, pair: "site" } }), envOf());
    const where = `${template} ${theme.id ?? theme.bg} ${size}`;
    assert.deepEqual(plan.notes, [], where);
    for (const o of text(plan)) {
      const zone = under(plan, plan.ops.indexOf(o), o.x, o.y);
      assert.ok(zone, `${where}: a ground under "${o.text}"`);
      const worst = Math.min(...zone.map((z) => R.ratio(z, o.fill)));
      assert.ok(worst >= 4.5, `${where}: "${o.text}" ${o.fill} on ${zone} = ${worst.toFixed(2)}`);
      const lightOnDark = zone.some((z) => R.lum(z) < R.DARK && R.lum(o.fill) > R.lum(z));
      assert.ok(o.s >= Math.round(7 * PT), `${where}: "${o.text}" is ${(o.s / PT).toFixed(2)} pt`);
      if (lightOnDark) { assert.ok(o.s >= Math.round(8 * PT), `${where}: light text on a dark zone: 8 pt ("${o.text}" ${(o.s / PT).toFixed(2)})`); assert.ok(o.weight >= 500, `${where}: weight ${o.weight}`); }
      const b = box(o), safe = { x0: plan.bleed + mm(5), y0: plan.bleed + mm(5), x1: plan.bleed + mm(80), y1: plan.bleed + mm(50) };
      assert.ok(b.x >= safe.x0 - 1 && b.x + b.w <= safe.x1 + 1 && b.y >= safe.y0 - 1 && b.y + b.h <= safe.y1 + 1, `${where}: "${o.text}" in the safe zone`);
    }
    const tile = plan.ops.find((o) => o.k === "pill");
    assert.deepEqual([tile.w, tile.h], [mm(20), mm(20)], where);
    assert.ok(tile.x >= plan.bleed + mm(5) && tile.x + tile.w <= plan.bleed + mm(80) + 1 && tile.y >= plan.bleed + mm(5) && tile.y + tile.h <= plan.bleed + mm(50) + 1, `${where}: tile in the safe zone`);
    assert.equal(plan.ops[0].w, plan.w, `${where}: the ground reaches the bleed`);
  }
});

test("a text that is light on an accent that is dark (the band of a layout) is read by luminance: 8 pt and weight 500, whatever the theme; Cormorant is 9 pt at least", () => {
  const dark = { bg: "#f4f1ea", fg: "#1a1a1a", accent: "#17301f" }; // a light theme with a dark accent: the band is a dark zone, the card is not
  const plan = R.layout(recipeOf({ template: "band", colors: dark }), envOf());
  const address = text(plan).find((o) => o.text === "etoile-nord.example"), name = text(plan).find((o) => o.text === "Camille Lune");
  assert.ok(R.lum(dark.accent) < R.DARK && R.lum(dark.bg) > R.DARK);
  assert.ok(address.s >= Math.round(8 * PT) && address.weight >= 500, "in the band: 8 pt");
  assert.ok(R.ratio(address.fill, dark.accent) >= 4.5);
  const body = text(plan).find((o) => o.text.startsWith("Des jeux"));
  assert.ok(body.s < Math.round(8 * PT) + 1 && body.s >= Math.round(7 * PT), "on the light zone of the same card: 7 pt stays");
  const cormorant = R.layout(recipeOf({ template: "classic" }), envOf({ fonts: { heading: '"Cormorant Garamond", serif', text: '"Cormorant Garamond", serif', system: "sans-serif" } }));
  for (const o of text(cormorant).filter((o) => /cormorant/i.test(o.font))) assert.ok(o.s >= Math.round(9 * PT), `${o.text}: ${(o.s / PT).toFixed(1)} pt`);
  assert.equal(name.s, Math.round(15 * PT), "the name is 15 pt");
});

test("the text colour is corrected when it does not read, and an accent that does not read is never used for text", () => {
  const plan = R.layout(recipeOf({ colors: { bg: "#f0e0c0", fg: "#f4e8cc", accent: "#e8a23b" } }), envOf());
  assert.ok(plan.notes.includes("contrast"));
  for (const o of text(plan)) assert.ok(R.ratio("#f0e0c0", o.fill) >= 4.5 || o.fill === "#000000", `${o.text} ${o.fill}`);
  // the accent of this card (4.5:1 is out of reach on white) is not a text colour: the address and the headline fall back to the ink
  const weak = R.layout(recipeOf({ template: "poster", colors: { bg: "#ffffff", fg: "#111111", accent: "#e8a23b" } }), envOf());
  for (const o of text(weak)) assert.ok(R.ratio("#ffffff", o.fill) >= 4.5, `${o.text}: ${o.fill}`);
  assert.ok(!text(weak).some((o) => o.fill === "#e8a23b"), "no second colour in text");
});

test("QR code: a tile of 20 mm, the code 15 mm at least up to 33 modules, a module of a whole number of pixels, the background never touches a module", () => {
  for (let n = 21; n <= 33; n += 4) {
    const g = R.qrGeom(n);
    assert.equal(g.tile, mm(20), "tile 20 mm");
    assert.equal(g.code, n * g.m, `${n} modules: a whole number of pixels`);
    assert.ok(Number.isInteger(g.m) && Number.isInteger(g.off));
    assert.ok(g.code >= mm(15), `${n} modules: code ${(g.code / (R.DPI / 25.4)).toFixed(2)} mm`);
    assert.ok(g.quiet >= 3, `${n} modules: ${g.quiet.toFixed(2)} modules of silence`);
    assert.equal(g.small, false);
  }
  for (const template of TEMPLATES) for (const n of [25, 29, 33]) for (const qp of ENUMS.pos) {
    const plan = R.layout(recipeOf({ template, qr: { on: true, pos: qp } }), envOf({ qr: { modules: n } }));
    const tile = plan.ops.find((o) => o.k === "pill"), code = plan.ops.find((o) => o.which === "qr");
    assert.ok(code.x >= tile.x && code.x + code.w <= tile.x + tile.w && code.y >= tile.y && code.y + code.h <= tile.y + tile.h, "the code is inside its tile");
    assert.ok(Math.min(code.x - tile.x, tile.x + tile.w - code.x - code.w) >= code.w / n * 3, "the silence around the code is the tile's, never the ground's");
    assert.equal(code.w % n, 0, "whole pixels per module");
    assert.ok(plan.ops.indexOf(tile) > 0 && plan.ops.indexOf(code) > plan.ops.indexOf(tile), "the tile is drawn first, then the code");
  }
  // the modules are dark on a light tile, on every theme
  for (const t of ALL) {
    const plan = R.layout(themed(t), envOf()), tile = plan.ops.find((o) => o.k === "pill"), code = plan.ops.find((o) => o.which === "qr");
    assert.ok(R.ratio(tile.fill, code.tint) >= 4.5, `${t.id ?? t.bg}: modules ${code.tint} on tile ${tile.fill}`);
    assert.ok(R.lum(tile.fill) > R.lum(code.tint), "light tile, dark modules");
  }
});

test("QR code: an address too long for a module of 0.41 mm says so (and a short one does not)", () => {
  const warn = (n) => R.layout(recipeOf(), envOf({ qr: { modules: n } })).notes.includes("qr-small");
  assert.deepEqual([25, 29, 33, 37].map(warn), [false, false, false, false]);
  assert.deepEqual([41, 45, 57].map(warn), [true, true, true], "41 modules and more: a module under 0.41 mm");
  assert.ok(R.qrGeom(41).m * 25.4 / R.DPI < 0.41 && R.qrGeom(37).m * 25.4 / R.DPI >= 0.41);
  // with the real encoder of the core: an address of 120 characters makes 41 modules, one of 60 makes 33
  const QRCode = createRequire(`${process.env.CURIOSA_DIR ?? process.cwd()}/package.json`)("qrcode");
  const modules = (n) => QRCode.create(`https://${"a".repeat(n - 8)}`, { errorCorrectionLevel: "L" }).modules.size;
  assert.equal(warn(modules(60)), false);
  assert.equal(warn(modules(120)), true);
});

test("the veil of the page background: the two extremes for every ink, 55 to 92 %, the figures of the study, and a trap skin falls back to the plain colour", () => {
  const figures = (s) => { const v = R.veil(s.bg, [s.fg, s.accent]); return v && [v.alpha, ...v.ratios.map((p) => +Math.min(...p).toFixed(2))]; }; // the worst pixel of each ink
  assert.deepEqual(figures(RETRO), [83, 11.53, 4.91]);
  assert.deepEqual(figures(FEODAL), [88, 8.68, 4.88]);
  // both extremes, for each ink, on every skin that has a veil
  for (const s of [RETRO, FEODAL, ...R.THEMES]) {
    const v = R.veil(s.bg, [s.fg, s.accent]);
    if (!v) continue;
    assert.ok(v.alpha >= 55 && v.alpha <= 92, `${s.id}: ${v.alpha}`);
    for (const ink of [s.fg, s.accent]) for (const extreme of ["#ffffff", "#000000"]) assert.ok(R.ratio(ink, R.mix(extreme, s.bg, v.alpha / 100)) >= 4.8, `${s.id}: ${ink} on ${extreme} under ${v.alpha} %`);
  }
  // a lower opacity would not do (it is the lowest), and the floor is 55
  const low = R.veil(RETRO.bg, [RETRO.fg, RETRO.accent]).alpha - 1;
  assert.ok([RETRO.fg, RETRO.accent].some((ink) => ["#ffffff", "#000000"].some((e) => R.ratio(ink, R.mix(e, RETRO.bg, low / 100)) < 4.8)));
  assert.equal(R.veil("#ffffff", ["#ffffff"]), null, "an ink that is the colour of the veil cannot read");
  // the trap: a dark accent on a dark background, a veil of middle opacity cannot save it (the accent would need 4.8:1 on a pure white pixel too)
  assert.equal(R.veil(TRAP.bg, [TRAP.fg, TRAP.accent]), null);
  const trap = R.layout(themed(TRAP, { back: "site" }), envOf());
  assert.ok(trap.notes.includes("busy"), "said");
  assert.deepEqual([trap.ops[0].k, trap.ops[0].fill], ["rect", TRAP.bg], "the plain colour of the site");
  // a veil that works: a gradient from the site's two colours under it, and every text still reads on both ends
  const ok = R.layout(themed(RETRO, { back: "site", template: "band" }), envOf({ skin: { ...SKIN, accent2: RETRO.accent2 } }));
  assert.equal(ok.ops[0].k, "grad");
  assert.deepEqual(ok.notes, []);
  assert.ok(R.ratio(ok.ops[0].from, RETRO.fg) >= 4.8 && R.ratio(ok.ops[0].to, RETRO.fg) >= 4.8);
  // one colour only: a flat veiled colour
  const flat = R.layout(themed(RETRO, { back: "site" }), envOf({ skin: { ...SKIN, accent2: RETRO.accent } }));
  assert.equal(flat.ops[0].k, "rect");
});

test("the veil: random colours, the claim holds on the worst pixel (white and black) for text and accent", () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const hex = (lo, hi) => "#" + [0, 0, 0].map(() => Math.floor(lo + rnd() * (hi - lo)).toString(16).padStart(2, "0")).join("");
  let withVeil = 0;
  for (let i = 0; i < 400; i++) {
    const dark = i % 2 === 0, bg = dark ? hex(0, 90) : hex(190, 256), fg = dark ? hex(200, 256) : hex(0, 60), accent = dark ? hex(150, 256) : hex(0, 110), v = R.veil(bg, [fg, accent]);
    if (!v) continue;
    withVeil++;
    for (const ink of [fg, accent]) for (const e of ["#ffffff", "#000000"]) assert.ok(R.ratio(ink, R.mix(e, bg, v.alpha / 100)) >= 4.8, `${bg} ${fg} ${accent}`);
  }
  assert.ok(withVeil > 20, `${withVeil} of 400 random sets have a veil`);
});

test("no overlap: logo, QR code and text, for every layout, every pair of corners, every size, with a role, a subtitle and a long sentence", () => {
  const sentences = ["Des histoires pour les nuits calmes", "Reliure sur mesure, faite à la main, pour des carnets qui durent toute la vie"];
  for (const template of TEMPLATES) for (const lp of ENUMS.pos) for (const qp of ENUMS.pos) for (const size of ENUMS.size) for (const phrase of sentences) {
    const r = recipeOf({ template, phrase, sub: size === "l" ? "Atelier du port" : "", logo: { show: true, size, pos: lp }, qr: { on: true, pos: qp }, fonts: { title: "heading", text: "text", size, pair: "site" } });
    const plan = R.layout(r, envOf()), where = `${template} logo ${lp} qr ${qp} ${size}`;
    const pics = plan.ops.filter((o) => o.k === "img" || o.k === "pill").map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h, k: o.k, which: o.which }));
    const logo = pics.find((b) => b.which === "logo"), pill = pics.find((b) => b.k === "pill");
    assert.equal(hit(logo, pill), false, `${where}: logo meets the QR code`);
    const safe = { x0: plan.bleed + mm(5), y0: plan.bleed + mm(5), x1: plan.bleed + mm(80), y1: plan.bleed + mm(50) };
    for (const b of [logo, pill]) assert.ok(b.x >= safe.x0 && b.y >= safe.y0 && b.x + b.w <= safe.x1 + 1 && b.y + b.h <= safe.y1 + 1, `${where}: pictures in the safe zone ${JSON.stringify(b)}`);
    for (const t of text(plan)) {
      const b = box(t);
      assert.equal(hit(b, pill), false, `${where}: "${t.text}" meets the QR code`);
      assert.ok(b.x >= safe.x0 - 2 && b.x + b.w <= safe.x1 + 2, `${where}: "${t.text}" inside the safe zone`);
    }
  }
});

test("long texts: an 80-character sentence and a long name are folded or cut cleanly, on the four layouts (the poster folds the sentence; the centred layout keeps it 31 mm wide)", () => {
  const phrase = "Reliure sur mesure, faite à la main, pour des carnets qui durent toute une vie";
  assert.equal(Array.from(phrase).length, 78);
  const long = (p) => p + " et encore un peu plus de texte pour arriver à quatre-vingts".slice(0, 80 - Array.from(p).length);
  const names = ["Marie-Camille de la Lune-Étoile Nord", "Camille Lune"];
  for (const template of TEMPLATES) for (const name of names) for (const p of [phrase, long(phrase)]) {
    const plan = R.layout(recipeOf({ template, name, phrase: p, role: "Illustratrice et autrice de bandes dessinées" }), envOf());
    const where = `${template} ${name.length} ${p.length}`;
    assert.ok(Array.from(p).length <= 80);
    const safe = { x0: plan.bleed + mm(5), x1: plan.bleed + mm(80) }, pill = plan.ops.find((o) => o.k === "pill");
    for (const t of text(plan)) {
      const b = box(t);
      assert.ok(b.x >= safe.x0 - 2 && b.x + b.w <= safe.x1 + 2, `${where}: "${t.text}" in the safe zone`);
      assert.equal(hit(b, pill), false, `${where}: "${t.text}" meets the QR code`);
      assert.ok(t.s >= Math.round(7 * PT), `${where}: ${t.text} ${(t.s / PT).toFixed(1)} pt`);
    }
    assert.ok(text(plan).length >= 2, where);
    if (template === "centered") for (const t of text(plan).filter((o) => p.includes(o.text.replace(/…$/, "")))) assert.ok(box(t).w <= mm(31) + 1, `${where}: the sentence of the centred layout is 31 mm wide at most (${(box(t).w / (R.DPI / 25.4)).toFixed(1)} mm)`);
  }
  // the poster folds a sentence of 80 characters on 2 to 4 lines, never one very long line
  const poster = R.layout(recipeOf({ template: "poster", phrase: long(phrase) }), envOf());
  const head = text(poster).filter((o) => o.fill !== "#111111" && o.s > Math.round(10 * PT));
  assert.ok(head.length >= 2 && head.length <= 4, `${head.length} lines`);
});

test("compatibility: a recipe of version 1.0 (no theme, no pairing, corners chosen) is accepted and drawn; every recipe of 1.1 is accepted by the server", () => {
  const old = { v: 1, name: "Camille", role: "", sub: "", phrase: "Des histoires", template: "band", colors: { bg: "#ffffff", fg: "#111111", accent: "#e8a23b" }, fonts: { title: "heading", text: "text", size: "m" }, logo: { show: true, size: "m", pos: "tl" }, back: "band", qr: { on: true, pos: "br" }, print: { sides: "front", bleed: true, format: "pdf" } };
  const parsed = parseRecipe(old);
  assert.equal(parsed.ok, true, JSON.stringify(parsed));
  assert.deepEqual(Object.keys(parsed.value).sort(), Object.keys(old).sort(), "nothing is added to what was written");
  for (const template of TEMPLATES) for (const back of ["plain", "gradient", "band"]) {
    const plan = R.layout({ ...old, template, back }, envOf());
    assert.equal(plan.w, 2150); assert.ok(text(plan).length >= 2);
  }
  assert.equal(parseRecipe(defaultRecipe({ name: "Camille" })).ok, true);
  for (const [path, list] of [["theme", ENUMS.theme], ["back", ENUMS.back]]) for (const v of list) assert.equal(parseRecipe({ ...recipeOf(), [path]: v }).ok, true, `${path}=${v}`);
  for (const pair of ENUMS.pair) assert.equal(parseRecipe(recipeOf({ fonts: { title: "heading", text: "text", size: "m", pair } })).ok, true, pair);
  assert.equal(parseRecipe(recipeOf({ theme: "red" })).ok, false);
  assert.equal(parseRecipe(recipeOf({ fonts: { title: "heading", text: "text", size: "m", pair: "mine" } })).ok, false);
  assert.equal(parseRecipe(recipeOf({ fonts: { title: "heading", text: "text", size: "m", extra: 1 } })).ok, false);
});

test("the back: the accent, the logo and a QR code on its tile, with the same rules", () => {
  const plan = R.layout(recipeOf({ colors: { bg: "#ffffff", fg: "#111111", accent: "#b4472b" } }), envOf({ side: "back" }));
  assert.equal(plan.ops[0].fill, "#b4472b");
  const tile = plan.ops.find((o) => o.k === "pill"), code = plan.ops.find((o) => o.which === "qr");
  assert.deepEqual([tile.w, code.w % 29], [mm(20), 0]);
  assert.ok(R.ratio(tile.fill, code.tint) >= 4.5);
});
