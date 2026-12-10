// Carousel cards: the downloads. The pure choices (download.mjs), the copy of the pure files in the browser script (scripts/export.js), the script itself run on a
// small stand-in of a page (contrast check before any file, JPEG quality by steps under 8 MB, zip, share sheet of a phone), and the buttons of the page.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fakeCtx } from "./helpers/fakeCtx.mjs";
import def from "../modules/blog-cards/index.mjs";
import { fileNames } from "../modules/blog-cards/page.mjs";
import { cardFileNames, zipName } from "../modules/blog-cards/names.mjs";
import { contrastRatio, MIN_CONTRAST } from "../modules/blog-cards/contrast.mjs";
import { encodeWithin, lowContrast, unmeasured, downloadWarning, ratioText, shouldShare, JPEG_MAX_BYTES, JPEG_QUALITIES } from "../modules/blog-cards/download.mjs";
import { COPIED, SCRIPT, copyIn, asBrowserCode } from "./helpers/blogCardsBundle.mjs";

const DIR = new URL("../modules/blog-cards/", import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, DIR), "utf8"));
const fr = read("locales/fr.json"), en = read("locales/en.json");
const EXPORT = fs.readFileSync(SCRIPT, "utf8");
const CARDS = fs.readFileSync(new URL("scripts/cards.js", DIR), "utf8");
const MB = 1024 * 1024;

/* ───────── download.mjs ───────── */

test("JPEG: the first quality whose file is 8 MB at most, by steps, and never an empty file", async () => {
  assert.equal(JPEG_MAX_BYTES, 8 * MB);
  assert.deepEqual([...JPEG_QUALITIES], [0.92, 0.85, 0.78, 0.7, 0.6, 0.5]);
  const tried = [];
  const sizes = { 0.92: 9 * MB, 0.85: 8 * MB + 1, 0.78: 8 * MB };
  const r = await encodeWithin(async (q) => { tried.push(q); return { size: sizes[q] }; });
  assert.deepEqual(tried, [0.92, 0.85, 0.78]);
  assert.deepEqual(r, { blob: { size: 8 * MB }, quality: 0.78 });
  assert.equal((await encodeWithin(async () => ({ size: 1000 }))).quality, 0.92, "a light card keeps the best quality");
  assert.deepEqual(await encodeWithin(async () => ({ size: 9 * MB })), { blob: null, quality: 0.5, size: 9 * MB }, "too heavy even at the lowest quality: no file");
  await assert.rejects(encodeWithin(async () => null), /no file/);
  await assert.rejects(encodeWithin(async () => ({ size: 0 })), /no file/);
});

test("contrast: the pale texts, the worst first; a colour that cannot be read is not judged; the ratio is written rounded down", () => {
  const pairs = [
    { part: "text", fg: "#ffffff", bg: "#111111" },
    { part: "number", fg: "#777777", bg: "#888888" },
    { part: "title", fg: "#767676", bg: "#ffffff" }, // 4.54: just readable
    { part: "cta", fg: "#999999", bg: "#ffffff" },
    { part: "quote", fg: "color(display-p3 1 0 0)", bg: "#ffffff" },
  ];
  const low = lowContrast(pairs, contrastRatio, MIN_CONTRAST);
  assert.deepEqual(low.map((x) => x.part), ["number", "cta"]);
  assert.ok(low[0].ratio < low[1].ratio);
  assert.deepEqual(lowContrast([], contrastRatio, MIN_CONTRAST), []);
  assert.deepEqual(lowContrast(null, contrastRatio, MIN_CONTRAST), []);
  assert.equal(ratioText(4.46), 4.4);
  assert.equal(ratioText(2.849), 2.8);
});

test("the warning before a download: the palest text first, else a colour that cannot be measured, else none", () => {
  const ok = { part: "text", fg: "#ffffff", bg: "#111111" };
  const p3 = { part: "quote", fg: "color(display-p3 1 0 0)", bg: "#ffffff" };
  const pale = { part: "number", fg: "#999999", bg: "#ffffff" };
  assert.deepEqual(unmeasured([ok, p3, { part: "cta", fg: "#000", bg: "oklch(0.7 0.1 30)" }], contrastRatio), ["quote", "cta"]);
  assert.equal(downloadWarning([ok], contrastRatio, MIN_CONTRAST), null);
  assert.equal(downloadWarning([], contrastRatio, MIN_CONTRAST), null);
  assert.deepEqual(downloadWarning([ok, p3], contrastRatio, MIN_CONTRAST), { kind: "unmeasured", part: "quote" });
  const w = downloadWarning([ok, p3, pale], contrastRatio, MIN_CONTRAST);
  assert.equal(w.kind, "low", "a measured pale text comes before an unmeasured colour");
  assert.equal(w.part, "number");
  assert.equal(ratioText(w.ratio), 2.8);
});

test("share sheet only on a touch screen whose browser can share these files", () => {
  const files = [{ name: "a.jpg" }];
  const nav = { share() {}, canShare: ({ files: f }) => f === files };
  assert.equal(shouldShare(nav, files, true), true);
  assert.equal(shouldShare(nav, files, false), false, "a computer gets a download");
  assert.equal(shouldShare({ share() {} }, files, true), false, "no canShare: a download");
  assert.equal(shouldShare({ canShare: () => true }, files, true), false, "no share: a download");
  assert.equal(shouldShare({ share() {}, canShare: () => { throw new Error("x"); } }, files, true), false);
  assert.equal(shouldShare({ share() {}, canShare: () => false }, files, true), false);
  assert.equal(shouldShare(undefined, files, true), false);
});

/* ───────── scripts/export.js ───────── */

test("the browser script carries the very text of zip.mjs, contrast.mjs and download.mjs", () => {
  for (const name of COPIED) {
    const copy = copyIn(EXPORT, name);
    assert.ok(copy !== null, `${name}: marks present`);
    assert.equal(copy, asBrowserCode(fs.readFileSync(new URL(name, DIR), "utf8")), `${name}: copy out of date, run node tests/helpers/blogCardsBundle.mjs --write`);
  }
  assert.ok(!/^export /m.test(EXPORT));
});

test("the browser scripts: small files of the module, no network, no storage, no code from text, sRGB canvases", () => {
  for (const [name, text] of [["export.js", EXPORT], ["cards.js", CARDS]]) {
    assert.ok(Buffer.byteLength(text) <= 32 * 1024, `${name}: the core serves 32 KB at most`);
    for (const bad of [/\beval\s*\(/, /new Function/, /\bfetch\s*\(/, /XMLHttpRequest/, /localStorage|sessionStorage|indexedDB|document\.cookie/, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, /https?:\/\//, /\bimport\s*\(/, /FontFace|@font-face/]) {
      assert.ok(!bad.test(text.replace(/^\s*\/\/.*$/gm, "")), `${name}: ${bad}`);
    }
  }
  assert.match(CARDS, /getContext\("2d", \{ colorSpace: "srgb" \}\)/);
  assert.match(EXPORT, /getContext\("2d", \{ alpha: false, colorSpace: "srgb" \}\)/);
  assert.match(CARDS, /setAttribute\("data-bc-state", "ready"\)/);
  assert.match(CARDS, /setAttribute\("data-bc-pairs", JSON\.stringify\(pairsOf\(\)\)\)/);
});

const DATA = {
  lang: "fr", empty: false,
  files: fileNames("le-carnet", 5),
  t: { exportWorking: "WORKING", exportDone: "DONE {name}", exportShared: "SHARED {count}", exportContrast: "LOW {part} {ratio} {min}", exportHeavy: "HEAVY", exportFailed: "FAILED",
    exportUnmeasured: "ODD {part}", exportAnywayJpeg: "ANYWAY JPEG", exportAnywayPng: "ANYWAY PNG", "part-number": "NUMBER", "part-text": "TEXT", "part-quote": "QUOTE" },
};

/** A stand-in of the page, just what export.js touches. `jpegSize(q)` and `pngSize` give the weight of each file. */
function page({ cards = 3, pairs = [{ part: "text", fg: "#ffffff", bg: "#111111" }], jpegSize = () => 2000, pngSize = 3000, coarse = false, nav = {}, data = DATA } = {}) {
  const attrs = { "data-bc": JSON.stringify(data), "data-bc-state": "ready", "data-bc-pairs": JSON.stringify(pairs) };
  const root = { getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = String(v); } };
  const button = (format) => {
    const a = { "data-format": format }; const b = { textContent: format.toUpperCase(), disabled: true, listeners: [], getAttribute: (k) => a[k] ?? null, setAttribute: (k, v) => { a[k] = v; }, removeAttribute: (k) => { delete a[k]; }, addEventListener: (e, f) => b.listeners.push(f) };
    return b;
  };
  const jpeg = button("jpeg"), png = button("png");
  const box = { hidden: true, querySelectorAll: () => [jpeg, png] };
  const status = { textContent: "", bad: false, classList: { toggle(c, on) { if (c === "bc-bad") status.bad = on; } } };
  const observers = [];
  const encoded = [], saved = [];
  const canvas = () => ({
    width: 1080, height: 1350,
    getContext: (kind, opts) => { canvas.opts = opts; return { fillRect() {}, drawImage() {}, set fillStyle(v) {} }; },
    toBlob: (done, type, q) => { encoded.push([type, q]); const size = type === "image/png" ? pngSize : jpegSize(q); done(new Blob([new Uint8Array(size)], { type })); },
  });
  const strip = Array.from({ length: cards }, canvas);
  const document = {
    documentElement: { lang: "fr" },
    querySelector: (s) => (s === ".bc[data-bc]" ? root : null),
    querySelectorAll: (s) => (s === "#bc-strip canvas" ? strip : []),
    getElementById: (id) => ({ "bc-export": box, "bc-export-status": status })[id] ?? null,
    createElement: (tag) => (tag === "canvas" ? canvas() : { click() { saved.push({ name: this.download, href: this.href }); }, remove() {} }),
    body: { appendChild() {} },
  };
  const blobs = new Map();
  const URL_ = { createObjectURL: (b) => { const u = `blob:${blobs.size}`; blobs.set(u, b); return u; }, revokeObjectURL() {} };
  const context = vm.createContext({
    document, navigator: nav, matchMedia: () => ({ matches: coarse }), URL: URL_, Blob, File, Intl, TextEncoder, DataView, Uint8Array, Uint32Array,
    MutationObserver: class { constructor(f) { observers.push(f); } observe() {} }, setTimeout: () => 0, console,
  });
  vm.runInContext(EXPORT, context);
  const click = (b) => Promise.all(b.listeners.map((f) => f()));
  /** A new drawing of the cards (the closing card ticked or unticked): the state goes through "drawing" and back to "ready". */
  const redraw = () => { for (const st of ["drawing", "ready"]) { attrs["data-bc-state"] = st; for (const f of observers) f(); } };
  return { root, attrs, jpeg, png, box, status, encoded, saved, blobs, click, redraw };
}

test("the buttons show and work only when the cards are drawn", async () => {
  const p = page();
  assert.equal(p.box.hidden, false);
  assert.equal(p.jpeg.disabled, false);
  const drawing = page();
  drawing.attrs["data-bc-state"] = "drawing";
  await drawing.click(drawing.jpeg);
  assert.deepEqual(drawing.encoded, [], "no file while the cards are drawn again");
});

test("a pale text: the first click warns under the buttons (part, measured contrast, what to change) and makes no file; the second downloads anyway", async () => {
  const p = page({ pairs: [{ part: "text", fg: "#ffffff", bg: "#111111" }, { part: "number", fg: "#999999", bg: "#ffffff" }] });
  await p.click(p.jpeg);
  assert.equal(p.status.textContent, "LOW NUMBER 2,8 4,5");
  assert.equal(p.status.bad, true);
  assert.deepEqual(p.encoded, [], "no card encoded before the confirmation");
  assert.deepEqual(p.saved, [], "nothing downloaded before the confirmation");
  assert.equal(p.jpeg.textContent, "ANYWAY JPEG", "the same button asks for the confirmation");
  assert.equal(p.png.textContent, "PNG", "only the button clicked changes: still one main button");
  assert.equal(p.jpeg.disabled, false, "never blocked");
  await p.click(p.jpeg);
  assert.deepEqual(p.saved.map((s) => s.name), [zipName("le-carnet", "jpeg")], "the second click downloads the JPEG files");
  assert.equal(p.status.textContent, "DONE le-carnet-instagram-jpeg.zip");
  assert.equal(p.jpeg.textContent, "JPEG", "the label comes back after the download");
  await p.click(p.jpeg);
  assert.equal(p.saved.length, 1, "every new download asks again");
  assert.equal(p.status.textContent, "LOW NUMBER 2,8 4,5");
});

test("PNG too: warned first, then downloaded; a click on the other button moves the confirmation; a new drawing forgets it", async () => {
  const pairs = [{ part: "number", fg: "#999999", bg: "#ffffff" }];
  const p = page({ cards: 1, pairs });
  await p.click(p.jpeg);
  await p.click(p.png);
  assert.deepEqual([p.jpeg.textContent, p.png.textContent], ["JPEG", "ANYWAY PNG"], "the confirmation follows the button clicked last");
  assert.deepEqual(p.saved, [], "the first click on PNG warns, it does not download");
  await p.click(p.png);
  assert.deepEqual(p.saved.map((s) => s.name), ["le-carnet-01.png"]);
  const q = page({ pairs });
  await q.click(q.png);
  q.redraw();
  assert.equal(q.png.textContent, "PNG", "new cards, new check");
  assert.equal(q.status.textContent, "");
  await q.click(q.png);
  assert.deepEqual(q.saved, [], "after a new drawing the first click warns again");
});

test("a colour outside sRGB is never passed in silence: a message, then a download on confirmation", async () => {
  const p = page({ cards: 1, pairs: [{ part: "text", fg: "#ffffff", bg: "#111111" }, { part: "quote", fg: "color(display-p3 0.2 0.2 0.2)", bg: "#111111" }] });
  await p.click(p.jpeg);
  assert.equal(p.status.textContent, "ODD QUOTE");
  assert.deepEqual(p.encoded, []);
  await p.click(p.jpeg);
  assert.deepEqual(p.saved.map((s) => s.name), ["le-carnet-01.jpg"]);
});

test("readable texts: one click downloads, no warning", async () => {
  const p = page({ cards: 1 });
  await p.click(p.png);
  assert.deepEqual(p.saved.map((s) => s.name), ["le-carnet-01.png"]);
  assert.equal(p.png.textContent, "PNG");
});

test("JPEG: several cards = one zip named by names.mjs, each card at the first quality under 8 MB, on a computer", async () => {
  const p = page({ jpegSize: (q) => (q > 0.8 ? 8 * MB + 10 : 5000) });
  await p.click(p.jpeg);
  assert.equal(p.status.textContent, "DONE le-carnet-instagram-jpeg.zip");
  assert.deepEqual(p.saved.map((s) => s.name), [zipName("le-carnet", "jpeg")]);
  assert.deepEqual(p.encoded.filter(([t]) => t === "image/jpeg").map(([, q]) => q), [0.92, 0.85, 0.78, 0.92, 0.85, 0.78, 0.92, 0.85, 0.78]);
  const zip = new Uint8Array(await p.blobs.get(p.saved[0].href).arrayBuffer());
  const names = [];
  for (let i = 0; i + 4 < zip.length; i++) if (zip[i] === 0x50 && zip[i + 1] === 0x4b && zip[i + 2] === 1 && zip[i + 3] === 2) { const v = new DataView(zip.buffer, i); names.push(new TextDecoder().decode(zip.subarray(i + 46, i + 46 + v.getUint16(28, true)))); }
  assert.deepEqual(names, cardFileNames("le-carnet", 3, "jpeg"));
  assert.equal(p.jpeg.disabled, false, "the button comes back after the download");
});

test("a card over 8 MB even at the lowest quality: no file, a message", async () => {
  const p = page({ jpegSize: () => 8 * MB + 1 });
  await p.click(p.jpeg);
  assert.equal(p.status.textContent, "HEAVY");
  assert.deepEqual(p.saved, []);
});

test("PNG: one card = one file with its own name", async () => {
  const p = page({ cards: 1 });
  await p.click(p.png);
  assert.deepEqual(p.encoded, [["image/png", undefined]]);
  assert.deepEqual(p.saved.map((s) => s.name), ["le-carnet-01.png"]);
  assert.equal(p.status.textContent, "DONE le-carnet-01.png");
});

test("on a phone that can share files: the share sheet with the image files; closed = nothing else; refused = an ordinary download", async () => {
  const shared = [];
  const nav = { canShare: () => true, share: async (d) => { shared.push(JSON.parse(JSON.stringify(d.files.map((f) => [f.name, f.type])))); } };
  const p = page({ coarse: true, nav });
  await p.click(p.jpeg);
  assert.deepEqual(shared, [cardFileNames("le-carnet", 3, "jpeg").map((n) => [n, "image/jpeg"])]);
  assert.deepEqual(p.saved, []);
  assert.equal(p.status.textContent, "SHARED 3");
  const closed = page({ coarse: true, nav: { canShare: () => true, share: async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); } } });
  await closed.click(closed.jpeg);
  assert.deepEqual([closed.saved, closed.status.textContent], [[], ""]);
  const refused = page({ coarse: true, nav: { canShare: () => true, share: async () => { throw Object.assign(new Error("x"), { name: "NotAllowedError" }); } } });
  await refused.click(refused.jpeg);
  assert.deepEqual(refused.saved.map((s) => s.name), ["le-carnet-instagram-jpeg.zip"]);
  const computer = page({ coarse: false, nav });
  await computer.click(computer.jpeg);
  assert.equal(computer.saved.length, 1, "a computer downloads the zip");
});

/* ───────── the page ───────── */

const BLOG = { id: "i1", key: "blog", module: "blog", basePath: "blog", name: "Blog" };
const entry = (slug, extra = {}) => ({ id: `e-${slug}`, slug, title: "Le carnet", summary: "", path: `/blog/${slug}`, cover: null, body: "Le matin, Camille ouvre son carnet.", publishedAt: new Date(Date.now() - 86_400_000), ...extra });
function ctxFor(entries, locale = "fr") {
  const ctx = fakeCtx({ key: "cartes", entries, instances: [BLOG], locale, messages: locale === "fr" ? fr : en, siteUrl: "https://lune-douce.example/" });
  ctx.instance.basePath = "cartes";
  ctx.api.instances.list = async () => [BLOG];
  ctx.api.site = async () => ({ name: "Lune douce", logo: null });
  return ctx;
}
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

test("the page: the JPEG button first and main, the PNG one secondary, a polite live region under them, the names of the files", async () => {
  const page = await def.page(ctxFor([entry("le-carnet")]), { segments: ["le-carnet"] });
  assert.deepEqual(page.scripts, ["cards.js", "export.js"], "export.js after cards.js");
  const html = page.blocks[0].html;
  assert.match(html, /<div class="bc-export" id="bc-export" hidden><div class="bc-actions"><button type="button" class="bc-btn bc-btn-main" data-format="jpeg" disabled>Télécharger en JPEG \(Instagram\)<\/button><button type="button" class="bc-btn" data-format="png" disabled>Télécharger en PNG<\/button><\/div><p class="bc-export-status" id="bc-export-status" aria-live="polite"><\/p><\/div>/);
  assert.equal((html.match(/bc-btn-main/g) ?? []).length - 1, 1, "one main button (one more mention in the style)");
  const data = JSON.parse(unesc(/data-bc="([^"]*)"/.exec(html)[1]));
  const most = Math.max(...data.variants.map((v) => v.cards.length)) + 2;
  assert.deepEqual(data.files, { jpeg: cardFileNames("le-carnet", most, "jpeg"), png: cardFileNames("le-carnet", most, "png"), zip: { jpeg: "le-carnet-instagram-jpeg.zip", png: "le-carnet-instagram-png.zip" } });
  for (const k of ["exportWorking", "exportDone", "exportShared", "exportContrast", "exportHeavy", "exportFailed", "exportUnmeasured", "exportAnywayJpeg", "exportAnywayPng"]) assert.ok(data.t[k] && !data.t[k].startsWith("export."), k);
  for (const part of ["title", "text", "number", "cta", "quote"]) assert.ok(data.t[`part-${part}`] && !data.t[`part-${part}`].startsWith("part."), part);
  assert.equal(data.t.exportAnywayJpeg, "Télécharger quand même en JPEG");
  assert.match(data.t.exportContrast, /^« \{part\} » peu lisible : contraste \{ratio\}, \{min\} au moins\. Changez sa couleur/);
  const english = (await def.page(ctxFor([entry("le-carnet")], "en"), { segments: ["le-carnet"] })).blocks[0].html;
  assert.match(english, />Download as JPEG \(Instagram\)<\/button><button type="button" class="bc-btn" data-format="png" disabled>Download as PNG</);
});

test("an article without text has no download button", async () => {
  const page = await def.page(ctxFor([entry("vide", { body: "" })]), { segments: ["vide"] });
  assert.ok(!page.blocks[0].html.includes("bc-export\""));
  assert.ok(!page.blocks[0].html.includes("data-format"));
});

test("a file name never carries more than the cleaned address of the article", () => {
  const f = fileNames("Été-à-Lune_douce!!", 2);
  assert.deepEqual(f.jpeg, ["ete-a-lune-douce-01.jpg", "ete-a-lune-douce-02.jpg"]);
  assert.equal(f.zip.png, "ete-a-lune-douce-instagram-png.zip");
});
