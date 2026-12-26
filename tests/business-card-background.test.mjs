// Business cards, the background of the site (version 1.2.0), without a browser: what the server tells the studio (lib/background.mjs and the route studio-data), the engine that draws the layers
// (the second part of scripts/pdf.js: every type of layer, pixel by pixel), and what layout() decides (veil, fall back to the plain colour, the notes to say, the bleed).
// The real browser (pictures, weight of the PNG, the preview marks, the fonts of the library) is in business-card-background-browser.test.mjs. People and site are invented (Camille, Etoile Nord).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { cleanLayer, readBackground, readFonts, MAX_LAYERS, PAIR_FAMILIES } from "../modules/business-card/lib/background.mjs";
import { defaultRecipe } from "../modules/business-card/lib/schema.mjs";
import { world, act, openStudio, PEOPLE } from "./helpers/businessCardWorld.mjs";
import { listCards } from "../modules/business-card/lib/data.mjs";

const require = createRequire(import.meta.url);
const R = require("../modules/business-card/scripts/render.js");
const BG = require("../modules/business-card/scripts/pdf.js").background;
const SW = 2150, SH = 1441, U = SW / 1280, REM = 16 * U; // written here on purpose: the sheet, and the screen it stands for
const SKIN = { bg: "#0a0612", fg: "#f5f0ff", accent: "#ff5af2", accent2: "#26e8ff", surface: "#150c22", muted: "#b9a8d6", line: "#3a2a5a" };

/** The colour of ONE pixel of the sheet (x, y), drawn by the engine through a small window. */
function probe(layers, x, y, { base = "#000000", rasters, veil = null, skin = SKIN } = {}) {
  const off = Math.min(x, y), w = x - off + 1, h = y - off + 1, out = BG.render({ w, h, off, base, layers, skin, veil }, rasters);
  return [...out.subarray(((y - off) * w + (x - off)) * 4, ((y - off) * w + (x - off)) * 4 + 3)];
}
const near = (got, want, tol, what) => got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= tol, `${what}: ${got} is not ${want} (±${tol})`));
const l = (type, o = {}) => cleanLayer({ type, ...o });
const solid = (w, h, c) => ({ w, h, data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : c[i % 4])) });

// ───────────────────────────── what the server lets through ─────────────────────────────

test("server: every layer type is read with its defaults and bounds; an unknown type and a bad gradient are left out; at most 12 layers", () => {
  const stops = [{ color: "accent", at: 0, a: 50 }, { color: "#00ff00", at: 100, a: 0 }];
  assert.deepEqual(l("linear", { stops, angle: 400, height: 500, from: "bottom" }), { type: "linear", opacity: 100, angle: 360, height: 200, from: "bottom", stops: [{ color: "accent", at: 0, a: 50, hue: 0 }, { color: "#00ff00", at: 100, a: 0, hue: 0 }] });
  assert.equal(l("linear", { stops }).height, undefined, "no height: the whole page");
  assert.deepEqual(l("grid", {}), { type: "grid", opacity: 10, side: "full", span: 40, edge: "soft", color: "fg", gap: 48 }, "a grid is faint by default, like the page");
  assert.equal(l("stripes", { pitch: 4, thickness: 40 }).thickness, 4, "a line is never thicker than its pitch");
  assert.equal(l("dots", { stagger: "yes" }).stagger, false);
  assert.deepEqual(Object.keys(l("spots", {})).sort(), ["color", "count", "hue", "intensity", "opacity", "seed", "size", "type", "variance"]);
  assert.equal(l("radial", { stops: [stops[0]] }), null, "a gradient needs two stops");
  assert.equal(l("waves", {}), null, "a type this version does not know is left out");
  assert.equal(cleanLayer("linear"), null);
  assert.equal(cleanLayer(null), null);
  assert.equal(l("radial", { stops, x: 999, w: 1 }).x, 120);
  assert.equal(l("radial", { stops, x: 999, w: 1 }).w, 10);
  assert.equal(l("linear", { stops: [{ color: "javascript:alert(1)", at: 0 }, { color: "bg", at: 100 }] }).stops[0].color, "fg", "a colour is a token or #rrggbb, nothing else");
  const wide = Array.from({ length: 20 }, () => ({ type: "grid" }));
  assert.equal(readBackground({ theme: { background: { layers: wide.slice(0, 8), skin: wide.slice(8) } } }).layers.length, MAX_LAYERS);
});

test("server: a picture is only ever an upload or a file of a skin of this site; an https picture (no src, external) or anything else is marked external, never passed", () => {
  const ok = (src) => l("image", { src });
  assert.equal(ok("/uploads/photo.webp").src, "/uploads/photo.webp");
  assert.equal(ok("/uploads/0a1b2c3d-0000-4000-8000-000000000001.png?c=k3x9q2&s=1").src, "/uploads/0a1b2c3d-0000-4000-8000-000000000001.png?c=k3x9q2&s=1", "a picture the core has framed keeps its framing");
  assert.equal(ok("/uploads/photo.png?x=1").external, true, "no other query");
  assert.equal(ok("/skins/feodal/1.2.0/images/pierre.svg").src, "/skins/feodal/1.2.0/images/pierre.svg");
  for (const bad of ["https://cdn.example/x.png", "//cdn.example/x.png", "data:image/png;base64,AAAA", "/uploads/../secret.png", "/fonts/x.woff2", "javascript:alert(1)", "uploads/x.png", "", 12]) {
    const layer = ok(bad);
    assert.deepEqual([layer.external, layer.src], [true, undefined], String(bad));
  }
  assert.equal(cleanLayer({ type: "image", external: true, src: "/uploads/x.png" }).external, true, "what the core marks external stays external, even with a src");
  assert.deepEqual(Object.keys(l("image", { src: "/uploads/a.png", fit: "weird", position: "left top" })).sort(), ["fit", "opacity", "position", "src", "type"]);
  assert.equal(l("image", { src: "/uploads/a.png", fit: "weird" }).fit, "cover");
});

test("server: a drawing is passed as it is when it is a plain drawing; one that could reach outside itself is marked bad (the card then falls back to the plain colour)", () => {
  const good = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><defs><linearGradient id='g'><stop offset='0' stop-color='{accent}'/></linearGradient></defs><rect width='40' height='40' fill='url(#g)'/><use href='#g'/></svg>";
  assert.equal(l("svg", { svg: good, fit: "tile", tile: 40 }).svg, good);
  for (const bad of ["<svg><script>alert(1)</script></svg>", "<svg onload='x()'></svg>", "<svg><image href='https://cdn.example/x.png'/></svg>", "<svg><rect fill='url(https://cdn.example/x)'/></svg>", "<svg><foreignObject/></svg>", "<svg><a href='https://x.example'/></svg>", "<style>@import url(x)</style>", "", "x".repeat(30_000)]) {
    const layer = l("svg", { svg: bad });
    assert.deepEqual([layer.bad, layer.svg], [true, ""], bad.slice(0, 40));
  }
});

test("server: studio-data gives the background and the fonts when the core has them, and nothing at all on a core that does not", async () => {
  const PEOPLE0 = PEOPLE[0];
  const rowsOf = async (w) => (await listCards(w.base))[0].card;
  const ask = async (w) => {
    const me = w.as(PEOPLE0);
    await act(me, "create", { name: "Camille" });
    const link = await openStudio(me, (await rowsOf(w)).slug);
    return (await w.call("studio-data", { method: "GET", token: link.token, query: `?c=${link.cardId}` })).json();
  };
  const old = await ask(world()); // the fake core of the tests has neither
  assert.equal(old.ok, true);
  assert.deepEqual(["background" in old, "fonts" in old], [false, false]);
  const w = world();
  w.base.theme = { ...w.base.theme, background: { layers: [{ type: "grid" }, { type: "waves" }], skin: [{ type: "image", external: true, fit: "cover" }, { type: "dots" }] } };
  w.base.api.fonts = { library: () => [
    { id: "inter", family: "Inter", weights: [400, 700], sha256: "no", files: [{ weight: 400, subset: "latin", url: "/fonts/inter-400-latin.0123456789.woff2", file: "/etc/passwd" }, { weight: 700, subset: "latin-ext", url: "/fonts/inter-700-latin-ext.0123456789.woff2" }, { weight: 500, subset: "latin", url: "/fonts/inter-500-latin.0123456789.woff2" }] },
    { id: "u-mine", family: "My own font", weights: [400], files: [{ weight: 400, subset: "latin", url: "/fonts/u-abc-400-latin.0123456789.woff2" }] },
    { id: "oswald", family: "oswald", weights: [400], files: [{ weight: 400, subset: "latin", url: "/fonts/u-abc.0123456789.woff2" }, { weight: 400, subset: "latin", url: "https://cdn.example/oswald.woff2" }] },
    { id: "dm-sans", family: "DM Sans", weights: [400], files: [{ weight: 400, subset: "latin-ext", url: "/fonts/dm-sans-400-latin-ext.0123456789.woff2" }, { weight: 400, subset: "latin", url: "/fonts/dm-sans-400-latin.0123456789.woff2" }] },
    { id: "anton", family: "Anton", weights: [400], files: [{ weight: 400, subset: "latin", url: "/fonts/anton-400-latin.0123456789.woff2" }] }
  ] };
  const body = await ask(w);
  assert.deepEqual(body.background.layers.map((x) => [x.type, x.external === true]), [["grid", false], ["image", true], ["dots", false]], "the page's layers, then the skin's; the unknown one is gone");
  assert.deepEqual(body.fonts, [
    { family: "Inter", files: [{ weight: 400, subset: "latin", url: "/fonts/inter-400-latin.0123456789.woff2" }, { weight: 700, subset: "latin-ext", url: "/fonts/inter-700-latin-ext.0123456789.woff2" }] },
    { family: "DM Sans", files: [{ weight: 400, subset: "latin", url: "/fonts/dm-sans-400-latin.0123456789.woff2" }, { weight: 400, subset: "latin-ext", url: "/fonts/dm-sans-400-latin-ext.0123456789.woff2" }] }
  ], "only the families of the three pairings, only regular and bold, latin before latin-ext, public library addresses only (no upload, no other site, no path, no hash)");
  assert.deepEqual(PAIR_FAMILIES, ["Cormorant Garamond", "Inter", "DM Sans", "Oswald", "Work Sans"]);
  assert.ok(!JSON.stringify(body).includes("passwd") && !JSON.stringify(body).includes("sha256"));
  // an empty site: layers [] (the card keeps the colours of version 1.1); a library that throws: no fonts (system fonts)
  assert.deepEqual(readBackground({ theme: { background: { layers: [], skin: [] } } }), { layers: [] });
  assert.equal(readBackground({ theme: {} }), undefined);
  assert.equal(readFonts({ api: { fonts: { library() { throw new Error("no"); } } } }), undefined);
  assert.equal(readFonts({ api: {} }), undefined);
});

// ───────────────────────────── the engine, layer by layer ─────────────────────────────

test("engine: linear gradients (the whole page, a height from the top, a height from the bottom, an angle), with the opacity of the layer", () => {
  const ramp = [{ color: "#000000", at: 0 }, { color: "#ffffff", at: 100 }];
  const down = l("linear", { angle: 180, stops: ramp });
  near(probe([down], 5, 0), [0, 0, 0], 1, "top");
  near(probe([down], 5, SH - 1), [255, 255, 255], 1, "bottom");
  near(probe([down], 5, 720), [127, 127, 127], 2, "middle");
  near(probe([l("linear", { angle: 90, stops: ramp })], 0, 700), [0, 0, 0], 1, "to the right: left edge");
  near(probe([l("linear", { angle: 90, stops: ramp })], SW - 1, 700), [255, 255, 255], 1, "to the right: right edge");
  // 10 rem from the top: the ramp fills only that height, under it the colour below shows
  const band = 10 * REM;
  const top = l("linear", { angle: 180, height: 10, stops: ramp });
  near(probe([top], 5, Math.floor(band) + 2, { base: "#808080" }), [128, 128, 128], 0, "under the band, the colour below");
  near(probe([top], 5, Math.floor(band / 2)), [127, 127, 127], 3, "half-way in the band");
  const bottom = l("linear", { angle: 180, height: 10, from: "bottom", stops: ramp });
  near(probe([bottom], 5, SH - 1), [255, 255, 255], 2, "the band of the bottom ends at the bottom edge");
  near(probe([bottom], 5, SH - Math.floor(band) - 3, { base: "#808080" }), [128, 128, 128], 0, "above the band of the bottom: the colour below");
  near(probe([l("linear", { angle: 180, stops: ramp, opacity: 50 })], 5, SH - 1, { base: "#000000" }), [128, 128, 128], 1, "half of the layer over black");
  // stops with an opacity fade towards the colour below (a fade to nothing keeps its hue: red stays red, it does not go grey)
  const fade = l("linear", { angle: 180, stops: [{ color: "#ff0000", at: 0, a: 100 }, { color: "#ff0000", at: 100, a: 0 }] });
  near(probe([fade], 5, 0), [255, 0, 0], 1, "red at the top");
  const mid = probe([fade], 5, 720);
  assert.ok(mid[0] > 120 && mid[0] < 135 && mid[1] === 0 && mid[2] === 0, `half red over black: ${mid}`);
});

test("engine: radial gradients (centre, radius in rem, nothing outside the last visible stop)", () => {
  const spot = l("radial", { x: 50, y: 50, w: 10, h: 10, stops: [{ color: "#ff0000", at: 0, a: 100 }, { color: "#ff0000", at: 100, a: 0 }] });
  const cx = Math.round(SW / 2), cy = Math.round(SH / 2);
  near(probe([spot], cx, cy), [255, 0, 0], 2, "centre");
  const half = probe([spot], cx + Math.round(5 * REM), cy);
  assert.ok(half[0] > 120 && half[0] < 136, `half the radius: ${half}`);
  near(probe([spot], cx + Math.round(10 * REM) + 3, cy), [0, 0, 0], 0, "beyond the radius: untouched");
  near(probe([spot], 3, 3), [0, 0, 0], 0, "far away: untouched");
  // an ellipse: 20 rem wide, 5 rem high
  const wide = l("radial", { x: 50, y: 50, w: 20, h: 10, stops: [{ color: "#ffffff", at: 0, a: 100 }, { color: "#ffffff", at: 100, a: 0 }] });
  assert.ok(probe([wide], cx + Math.round(8 * REM), cy)[0] > probe([wide], cx, cy + Math.round(8 * REM))[0], "wider than high");
  // a last stop that is a colour covers the whole sheet
  near(probe([l("radial", { x: 0, y: 0, w: 10, h: 10, stops: [{ color: "#ff0000", at: 0, a: 100 }, { color: "#0000ff", at: 50, a: 100 }] })], SW - 1, SH - 1), [0, 0, 255], 0, "past the last stop");
});

test("engine: dots, a grid and stripes at the scale of the page (1 px of the page = 1.68 px of the sheet), with their fade towards a side", () => {
  const white = { color: "#ffffff", opacity: 100 };
  const dots = l("dots", { ...white, size: 2, gap: 28 }), c = Math.round(14 * U);
  near(probe([dots], c, c), [255, 255, 255], 0, "the middle of a dot");
  near(probe([dots], 0, 0), [0, 0, 0], 0, "between dots");
  near(probe([dots], c + Math.round(28 * U), c), [255, 255, 255], 0, "the next dot, 28 px of the page further");
  near(probe([dots], c + Math.round(2 * U) + 2, c), [0, 0, 0], 0, "outside the radius of the dot");
  const stag = l("dots", { ...white, size: 2, gap: 28, stagger: true });
  near(probe([stag], c, c), [255, 255, 255], 0, "stagger: first row");
  near(probe([stag], c, Math.round(42 * U)), [0, 0, 0], 0, "stagger: the second row is half a step aside");
  near(probe([stag], 1, Math.round(42 * U)), [255, 255, 255], 0, "stagger: its dots sit on the edge of the cell");
  const fadeBottom = l("dots", { ...white, size: 2, gap: 28, side: "bottom", span: 50 });
  near(probe([fadeBottom], c, c), [0, 0, 0], 0, "faded away from the top");
  const lowDot = probe([fadeBottom], c, Math.round((14 + 28 * 29) * U));
  assert.ok(lowDot[0] > 215 && lowDot[0] < 250, `almost full near the bottom edge: ${lowDot}`);
  const hard = l("dots", { ...white, size: 2, gap: 28, side: "bottom", span: 50, edge: "hard" });
  near(probe([hard], c, Math.round((14 + 28 * 29) * U)), [255, 255, 255], 0, "a hard edge is full up to the span");
  near(probe([hard], c, Math.round((14 + 28 * 14) * U)), [0, 0, 0], 0, "and cut after it");
  const grid = l("grid", { color: "#ffffff", gap: 48, opacity: 100 });
  near(probe([grid], 0, 300), [255, 255, 255], 0, "a vertical line at the left edge, 1 px of the page wide: 2 px of the sheet (the browser draws a hard edge at the middle of the pixel)");
  near(probe([grid], 1, 300), [255, 255, 255], 0, "its second pixel");
  near(probe([grid], 2, 300), [0, 0, 0], 0, "off the line");
  near(probe([grid], 40, Math.round(48 * U) + 0), [255, 255, 255], 0, "a horizontal line 48 px of the page down");
  near(probe([grid], 40, 40), [0, 0, 0], 0, "inside a cell");
  // stripes: pitch 10, thickness 2, vertical lines, from the left edge (angle 90)
  const vertical = l("stripes", { angle: 90, pitch: 10, thickness: 2, color: "#ffffff", a: 100 });
  near(probe([vertical], 0, 500), [255, 255, 255], 0, "stripe: first line");
  near(probe([vertical], 5, 500), [0, 0, 0], 0, "stripe: between lines");
  near(probe([vertical], Math.round(10 * U) + 1, 500), [255, 255, 255], 0, "stripe: the next line, one pitch further");
  near(probe([l("stripes", { angle: 90, pitch: 10, thickness: 2, color: "#ffffff", a: 25 })], 0, 500), [64, 64, 64], 1, "stripe: a = 25 % of the colour");
  // angle 0: horizontal lines counted from the BOTTOM edge, like the page
  near(probe([l("stripes", { angle: 0, pitch: 10, thickness: 2, color: "#ffffff", a: 100 })], 500, SH - 1), [255, 255, 255], 0, "stripe: lines count from the bottom edge at 0 degrees");
  near(probe([l("stripes", { angle: 180, pitch: 10, thickness: 2, color: "#ffffff", a: 100 })], 500, 0), [255, 255, 255], 0, "and from the top edge at 180 degrees");
});

test("engine: spots (same places as the page: same seed, same series), the base colour of an accent token", () => {
  const spots = l("spots", { count: 1, size: 40, variance: 0, intensity: 50, seed: 7 });
  // the first two numbers of the series of seed 7 (mulberry32, the generator of the core) give the place of the first spot
  let a = 7; const first = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const x = Math.round(first() * 100), y = Math.round(first() * 100), cx = Math.min(SW - 1, Math.round(x * SW / 100)), cy = Math.min(SH - 1, Math.round(y * SH / 100));
  const centre = probe([spots], cx, cy), far = probe([spots], (cx + SW / 2) % SW | 0, (cy + SH / 2) % SH | 0);
  assert.ok(centre.some((v) => v > 20), `the spot is at ${x} %, ${y} %: ${centre}`);
  assert.ok(centre[0] > centre[1] && centre[2] > centre[1], `the accent (a pink) tints it: ${centre}`);
  near(far, [0, 0, 0], 0, "far from the spot");
  assert.deepEqual(probe([spots], cx, cy), probe([l("spots", { count: 1, size: 40, variance: 0, intensity: 50, seed: 7 })], cx, cy), "the same seed, the same spot");
  assert.notDeepEqual(probe([l("spots", { count: 1, size: 40, variance: 0, intensity: 50, seed: 8 })], cx, cy), centre, "another seed, another place");
});

test("engine: pictures and drawings (a raster the browser made): cover, contain with a position, a tile centred like the page, opacity", () => {
  const red = [255, 0, 0];
  const cover = l("image", { src: "/uploads/a.png", fit: "cover" });
  near(probe([cover], 1000, 700, { rasters: [solid(SW, SH, red)] }), red, 0, "cover");
  near(probe([l("image", { src: "/uploads/a.png", fit: "cover", opacity: 50 })], 1000, 700, { rasters: [solid(SW, SH, red)] }), [128, 0, 0], 1, "opacity 50 %");
  // contain: a smaller picture placed by its position; the rest of the sheet shows the colour below
  const small = [solid(100, 80, red)];
  for (const [position, inside, outside] of [["top left", [50, 40], [150, 150]], ["center", [Math.round(SW / 2), Math.round(SH / 2)], [10, 10]], ["bottom right", [SW - 50, SH - 40], [10, 10]], ["top", [Math.round(SW / 2), 40], [10, 10]]]) {
    const layer = l("image", { src: "/uploads/a.png", fit: "contain", position });
    near(probe([layer], ...inside, { rasters: small, base: "#0000ff" }), red, 0, `${position}: inside`);
    near(probe([layer], ...outside, { rasters: small, base: "#0000ff" }), [0, 0, 255], 0, `${position}: outside`);
  }
  // a tile of a drawing of 40 px of the page: 67 px of the sheet in the raster, a period of 67.19 px (a fraction: the page does the same, the pattern must not drift), centred like `background-position: center`
  const tile = solid(67, 67, [0, 0, 255]); tile.data.set([255, 0, 0, 255], 0);
  const pw = 40 * U, ox = (SW - pw) / 2, oy = (SH - pw) / 2, t = l("svg", { svg: "<svg viewBox='0 0 40 40'/>", fit: "tile", tile: 40 });
  const first = (k, j) => [Math.ceil(ox + k * pw - 0.5), Math.ceil(oy + j * pw - 0.5)]; // the first pixel of the tile k, j
  for (const [k, j] of [[0, 0], [10, 0], [-12, 3], [14, -4]]) {
    const [x, y] = first(k, j);
    near(probe([t], x, y, { rasters: [tile] }), red, 0, `the first pixel of the tile ${k}, ${j}`);
    near(probe([t], x + 1, y, { rasters: [tile] }), [0, 0, 255], 0, `the next one is the second of the raster`);
  }
  // a layer whose raster is missing is skipped, never a crash
  near(probe([cover], 10, 10, { rasters: [] }), [0, 0, 0], 0, "no raster: nothing drawn");
});

test("engine: the stack is drawn bottom to top, the veil goes over everything, the bleed shifts the picture, quantizing keeps the opacity and rounds to the step", () => {
  const a = l("linear", { stops: [{ color: "#ff0000", at: 0 }, { color: "#ff0000", at: 100 }] }), b = l("linear", { stops: [{ color: "#0000ff", at: 0, a: 50 }, { color: "#0000ff", at: 100, a: 50 }] });
  near(probe([a, b], 10, 10), [128, 0, 128], 1, "the last layer is on top (50 % blue over red)");
  near(probe([b, a], 10, 10), [255, 0, 0], 0, "an opaque layer on top hides what is below");
  near(probe([a], 10, 10, { base: "#ffffff", veil: { color: "#000000", alpha: 50 } }), [128, 0, 0], 1, "the veil is over the layers");
  near(probe([], 10, 10, { base: "#ffffff", veil: { color: "#000000", alpha: 50 } }), [128, 128, 128], 1, "and over the colour of the page");
  // without the bleed the card starts 71 px (3 mm) inside the sheet: its corner is the pixel 71, 71 of the card with its bleed
  const ramp = l("linear", { angle: 135, stops: [{ color: "#000000", at: 0 }, { color: "#ffffff", at: 100 }] });
  const withBleed = BG.render({ w: 200, h: 200, off: 0, base: "#000000", layers: [ramp], skin: SKIN, veil: null }), trimmed = BG.render({ w: 100, h: 100, off: 71, base: "#000000", layers: [ramp], skin: SKIN, veil: null });
  assert.deepEqual([...trimmed.subarray(0, 3)], [...withBleed.subarray((71 * 200 + 71) * 4, (71 * 200 + 71) * 4 + 3)]);
  const q = BG.quantize(Uint8ClampedArray.from([3, 100, 255, 255, 9, 0, 130, 255]), 8);
  assert.deepEqual([...q], [0, 104, 255, 255, 8, 0, 128, 255]);
  const same = Uint8ClampedArray.from([1, 2, 3, 255]);
  assert.equal(BG.quantize(same, 1), same, "step 1 or 0: the same pixels");
});

test("engine: what a layer asks of the browser (sizes of the pictures) and the markup of a drawing", () => {
  assert.deepEqual(BG.need({ type: "svg", fit: "tile", tile: 40 }, { w: 40, h: 20 }), { w: Math.round(40 * U), h: Math.round(20 * U) }, "a tile: its size on the page, at the scale of the sheet");
  assert.deepEqual(BG.need({ type: "svg", fit: "cover" }, { w: 10, h: 10 }), { w: SW, h: SH }, "a drawing that fills the sheet");
  assert.deepEqual(BG.need({ type: "image", fit: "tile" }, { w: 192, h: 128 }), { w: Math.round(192 * U), h: Math.round(128 * U) }, "an image tile: its natural size on the page");
  assert.deepEqual(BG.need({ type: "image", fit: "cover" }, { w: 1920, h: 1080 }), { w: Math.round(1920 * SH / 1080), h: SH }, "cover: the smaller side reaches the edge, the other is cut");
  assert.deepEqual(BG.need({ type: "image", fit: "contain" }, { w: 1920, h: 1080 }), { w: SW, h: Math.round(1080 * SW / 1920) }, "contain: the whole picture");
  assert.deepEqual(BG.viewBox("<svg viewBox='0 0 192 128'/>".replace(/'/g, '"')), { w: 192, h: 128 });
  assert.deepEqual(BG.viewBox("<svg/>"), { w: 1, h: 1 });
  const m = BG.markup({ svg: '<svg xmlns="x" viewBox="0 0 4 4"><rect fill="{accent}" stroke="{line}"/></svg>' }, SKIN, { w: 67, h: 67 });
  assert.equal(m, '<svg width="67" height="67" xmlns="x" viewBox="0 0 4 4"><rect fill="#ff5af2" stroke="#3a2a5a"/></svg>', "the colours of the site, the size on the root");
});

// ───────────────────────────── what layout() decides ─────────────────────────────

const RETRO = { id: "retro", bg: "#0a0612", fg: "#f5f0ff", accent: "#ff5af2", accent2: "#26e8ff" };
const FEODAL = { id: "feodal", bg: "#d9d2c0", fg: "#1d1a2c", accent: "#203f94", accent2: "#9d1e1e" };
const TRAP = { id: "trap", bg: "#10121c", fg: "#f1f3fa", accent: "#303a6b", accent2: "#5a2f6b" };
const FONTS = { heading: "serif", text: "sans-serif", system: "sans-serif" };
const measure = (_f, size, text) => Array.from(text).length * size * 0.55;
const env = (skin, o = {}) => ({ site: { name: "Etoile Nord", address: "etoile-nord.example" }, skin, fonts: FONTS, measure, logo: { w: 240, h: 80 }, qr: { modules: 29 }, side: "front", ...o });
const recipe = (skin, o = {}) => ({ ...defaultRecipe({ name: "Camille Lune", phrase: "Des jeux, des histoires, de la bonne humeur." }), role: "Créatrice de contenu", theme: "site", back: "site", colors: { bg: skin.bg, fg: skin.fg, accent: skin.accent }, ...o });
const STACK = [l("radial", { x: 0, y: 100, w: 48, h: 36, stops: [{ color: "#ff3df0", at: 0, a: 14 }, { color: "#ff3df0", at: 70, a: 0 }] }), l("stripes", { angle: 0, pitch: 3, thickness: 1, color: "#ffffff", a: 3 }), l("image", { src: "/skins/retro/1.0.0/images/grille.svg", fit: "tile" })];
const tileInfo = [undefined, undefined, { ok: true, w: 64, h: 64 }];
/** The colours that can be under a point of a text: the extremes under the veil of the background of the site, or the band drawn over it (what lies under a text is the last wide order before it). */
function under(plan, i, x, y) {
  let zones = null;
  for (let k = 0; k < i; k++) {
    const o = plan.ops[k];
    if (o.k === "site") zones = o.zones;
    else if (o.k === "rect" && o.w > R.mm(20) && o.h > R.mm(20) && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h) zones = [o.fill];
  }
  return zones;
}
const sitePlan = (skin, o = {}, layers = STACK, info = tileInfo, e = {}) => R.layout(recipe(skin, o), env(skin, { bg: { layers, info }, ...e }));

test("layout: a site with no background, an old core (nothing given) and an empty list all give the card of version 1.1, the same operations", () => {
  const base = R.layout(recipe(RETRO), env(RETRO));
  for (const bg of [undefined, null, { layers: [], info: [] }]) assert.deepEqual(R.layout(recipe(RETRO), env(RETRO, { bg })).ops, base.ops, JSON.stringify(bg));
  assert.deepEqual(base.notes, []);
  assert.equal(base.ops[0].k, "grad", "the gradient of the two colours of the site, as before");
});

test("layout: the background of the site is one order under everything, from edge to edge, with the veil of the study, and every text still reads on the worst pixel under it", () => {
  for (const skin of [RETRO, FEODAL]) for (const template of ["classic", "centered", "band", "poster"]) {
    const plan = sitePlan(skin, { template });
    const ground = plan.ops[0];
    assert.equal(ground.k, "site", `${skin.id} ${template}`);
    assert.deepEqual([ground.x, ground.y, ground.w, ground.h, ground.off], [0, 0, plan.w, plan.h, 0], "the sheet, bleed included");
    assert.deepEqual(plan.notes, []);
    assert.equal(ground.veil.alpha, skin === RETRO ? 83 : 88, "the figures of the study");
    assert.deepEqual(ground.zones, ["#ffffff", "#000000"].map((e) => R.mix(e, skin.bg, ground.veil.alpha / 100)), "the worst pixels: a white one and a black one under the veil");
    assert.equal(ground.base, skin.bg);
    assert.equal(ground.layers.length, 3);
    for (const o of plan.ops.filter((x) => x.k === "text" && x.base === "top")) {
      const zones = under(plan, plan.ops.indexOf(o), o.x, o.y), worst = Math.min(...zones.map((z) => R.ratio(z, o.fill)));
      assert.ok(worst >= 4.5, `${skin.id} ${template} "${o.text}" ${o.fill} on ${zones}: ${worst.toFixed(2)}`);
    }
    const tile = plan.ops.find((o) => o.k === "pill"), code = plan.ops.find((o) => o.which === "qr");
    assert.ok(plan.ops.indexOf(tile) > 0 && plan.ops.indexOf(code) > plan.ops.indexOf(tile), "the QR tile is drawn over the background, the code over its tile: the background never touches a module");
    assert.equal(tile.fill === "#ffffff" || R.lum(tile.fill) > 0.5, true, "a light tile");
  }
});

test("layout: without the bleed the card starts 3 mm inside the sheet (the pattern does not move), a thumbnail never draws the background, nor does the back", () => {
  assert.equal(sitePlan(RETRO, { print: { sides: "front", bleed: false, format: "pdf" } }).ops[0].off, R.mm(3));
  assert.equal(sitePlan(RETRO).ops[0].off, 0);
  const thumb = sitePlan(RETRO, {}, STACK, tileInfo, { thumb: true });
  assert.deepEqual([thumb.ops[0].k, thumb.ops[0].fill, thumb.notes], ["rect", RETRO.bg, []]);
  assert.notEqual(sitePlan(RETRO, {}, STACK, tileInfo, { side: "back" }).ops[0].k, "site");
});

test("layout: a picture the card cannot draw falls back to the plain colour and says why (one note, never the veil note): another site, a drawing that is not usable, a picture that does not load, a picture under 1000 x 650 px", () => {
  const photo = (extra = {}) => l("image", { src: "/uploads/photo.png", fit: "cover", ...extra });
  const cases = [
    ["bg-external", [l("image", { src: "https://cdn.example/x.png" })], []],
    ["bg-external", [l("svg", { svg: "<svg><script/></svg>" })], []],
    ["bg-load", [photo()], [{ ok: false, w: 0, h: 0 }]],
    ["bg-load", [photo()], []],
    ["bg-small", [photo()], [{ ok: true, w: 999, h: 700 }]],
    ["bg-small", [photo()], [{ ok: true, w: 1920, h: 649 }]],
    ["bg-small", [photo({ fit: "contain" })], [{ ok: true, w: 700, h: 1100 }]]
  ];
  for (const [note, layers, info] of cases) {
    const plan = sitePlan(RETRO, {}, [STACK[0], ...layers], [undefined, ...info]);
    assert.deepEqual(plan.notes, [note], note);
    assert.deepEqual([plan.ops[0].k, plan.ops[0].fill], ["rect", RETRO.bg], "the plain colour of the site");
    for (const o of plan.ops.filter((x) => x.k === "text" && x.base === "top")) assert.ok(R.ratio(RETRO.bg, o.fill) >= 4.5, o.text);
  }
});

test("layout: a picture between 1000 x 650 and 1075 x 721 px is drawn and said (borderline for printing); above it, nothing is said; a tile and a drawing are never judged by their size", () => {
  const photo = l("image", { src: "/uploads/photo.png", fit: "cover" });
  for (const [w, h, said] of [[1000, 650, true], [1074, 900, true], [1400, 720, true], [1075, 721, false], [1920, 1080, false]]) {
    const plan = sitePlan(RETRO, {}, [photo], [{ ok: true, w, h }]);
    assert.equal(plan.ops[0].k, "site", `${w} x ${h} is drawn`);
    assert.deepEqual(plan.notes, said ? ["bg-limit"] : [], `${w} x ${h}`);
  }
  const tile = l("image", { src: "/skins/retro/1.0.0/images/grain.png", fit: "tile" }), drawn = l("image", { src: "/skins/retro/1.0.0/images/p.svg", fit: "cover" });
  assert.deepEqual(sitePlan(RETRO, {}, [tile], [{ ok: true, w: 192, h: 192 }]).notes, []);
  assert.deepEqual(sitePlan(RETRO, {}, [drawn], [{ ok: true, w: 24, h: 24 }]).notes, []);
  assert.deepEqual(sitePlan(RETRO, {}, [l("svg", { svg: "<svg viewBox='0 0 4 4'/>", fit: "tile" })], []).notes, []);
});

test("layout: the veil goes over a picture too, and a skin for which no veil can work (a trap: a dark accent on a dark ground) falls back to the plain colour and says so, picture or not", () => {
  const photo = l("image", { src: "/uploads/photo.png", fit: "cover" });
  const plan = sitePlan(FEODAL, {}, [photo], [{ ok: true, w: 1920, h: 1080 }]);
  assert.deepEqual([plan.ops[0].k, plan.ops[0].veil.alpha, plan.notes], ["site", 88, []]);
  const trap = sitePlan(TRAP, {}, [photo], [{ ok: true, w: 1920, h: 1080 }]);
  assert.deepEqual([trap.ops[0].k, trap.ops[0].fill, trap.notes], ["rect", TRAP.bg, ["busy"]]);
});

test("layout: the palette step for the weight travels with the order (the studio works it out), and the tokens of the site are what the layers are painted with", () => {
  const plan = sitePlan(RETRO, {}, STACK, tileInfo, { bgStep: 16 });
  assert.equal(plan.ops[0].step, 16);
  assert.equal(sitePlan(RETRO).ops[0].step, 0);
  assert.deepEqual(plan.ops[0].skin, { bg: RETRO.bg, fg: RETRO.fg, accent: RETRO.accent, accent2: RETRO.accent2, surface: "#808080", muted: "#808080", line: "#808080" }, "what the page did not tell is a neutral grey");
  assert.equal(R.layout(recipe(RETRO), env({ ...RETRO, line: "#3a2a5a", surface: "#150c22", muted: "#b9a8d6" }, { bg: { layers: STACK, info: tileInfo } })).ops[0].skin.line, "#3a2a5a");
});

// ───────────────────────────── what is said about a cut text ─────────────────────────────

test("a sentence that is cut says so under its own field (cut-phrase); another text that is cut (the name, the role, the address) says the general message; both can be said", () => {
  const sentence = "Reliure sur mesure, faite à la main, pour des carnets qui durent toute une vie ok".slice(0, 80);
  for (const template of ["classic", "centered", "band", "poster"]) {
    const e = env(RETRO);
    const cut = R.layout(recipe(RETRO, { template, back: "plain", role: "Créatrice", phrase: sentence }), { ...e, measure: (_f, s, t) => Array.from(t).length * s * 0.95 });
    assert.ok(cut.notes.includes("cut-phrase"), `${template}: ${cut.notes}`);
    assert.ok(!cut.notes.includes("cut"), `${template}: the name and the address fit, only the sentence is cut`);
  }
  const noCut = R.layout(recipe(RETRO, { back: "plain", phrase: "Un mot" }), env(RETRO));
  assert.deepEqual(noCut.notes, []);
  // a long name (the layout shrinks it, then cuts it) and a long address
  const name = R.layout(recipe(RETRO, { back: "plain", name: "Marie-Camille de la Lune-Étoile Nord et de la Forêt Claire du Nord" }), { ...env(RETRO), measure: (_f, s, t) => Array.from(t).length * s * 0.9 });
  assert.ok(name.notes.includes("cut") && !name.notes.includes("cut-phrase"), name.notes.join());
  const address = R.layout(recipe(RETRO, { back: "plain" }), env(RETRO, { site: { name: "Etoile Nord", address: "etoile-nord-avec-une-adresse-vraiment-trop-longue-pour-la-carte.example" } }));
  assert.ok(address.notes.includes("cut") && !address.notes.includes("cut-phrase"), address.notes.join());
  // the cut keeps one sign: no "vie.…" when the sentence ends a word with a full stop
  const dotted = R.layout(recipe(RETRO, { template: "poster", back: "plain", phrase: "Une phrase. Une autre phrase. Une troisième phrase. Une quatrième. Une cinquième. Fin." }), { ...env(RETRO), measure: (_f, s, t) => Array.from(t).length * s * 0.8 });
  for (const o of dotted.ops.filter((x) => x.k === "text" && x.text.endsWith("…"))) assert.ok(!/[.,;:!?]…$/.test(o.text), o.text);
});

test("the sentence takes 3 lines at most on every layout, whatever the width of the letters and the logo (the limit is written here on purpose: a longer one must fail this test)", () => {
  const sentence = "Reliure sur mesure, faite à la main, pour des carnets qui durent toute une vie ok".slice(0, 80);
  const seen = new Set();
  for (const template of ["classic", "centered", "band", "poster"]) for (const factor of [0.3, 0.55, 0.7, 0.85, 1.0, 1.2, 1.6]) for (const logo of [null, { w: 240, h: 80 }, { w: 340, h: 80 }]) for (const sub of ["", "Atelier du port"]) {
    const plan = R.layout(recipe(RETRO, { template, back: "plain", phrase: sentence, sub }), { ...env(RETRO, { logo }), measure: (_f, s, t) => Array.from(t).length * s * factor });
    // the sentence: the font of the titles in the poster (weight 700), the font of the text in the others (weight 400, or 500 on a dark zone); the name, the role and the address are bold
    const lines = plan.ops.filter((o) => o.k === "text" && o.base === "top" && (template === "poster" ? o.font === FONTS.heading && o.weight === 700 : o.font === FONTS.text && o.weight < 700 && o.text !== sub));
    assert.ok(lines.length >= 1 && lines.length <= 3, `${template} x${factor} ${logo ? logo.w : "no logo"}: ${lines.length} lines`);
    seen.add(lines.length);
  }
  assert.ok(seen.has(3), "the limit is reached by some of the cases (a test that never reaches it would not notice it moving)");
});
