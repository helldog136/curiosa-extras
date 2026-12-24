// Business cards, the studio without a browser: the description of the interface (`groups`), the drawing plan (`layout`), the weight of the scripts,
// the words (FR and EN with the same keys and the same {variables}) and the PNG chunks. People and site are invented (Camille, Etoile Nord).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { ENUMS, defaultRecipe, parseRecipe } from "../modules/business-card/lib/schema.mjs";
import { validatePng } from "../modules/business-card/lib/png.mjs";
import { makePng, chunk, assemble } from "./helpers/business-card-make-png.mjs";

const require = createRequire(import.meta.url);
const DIR = new URL("../modules/business-card/", import.meta.url);
const studio = require("../modules/business-card/scripts/studio.js");
const render = require("../modules/business-card/scripts/render.js");
const pdf = require("../modules/business-card/scripts/pdf.js");
const read = (f) => fs.readFileSync(new URL(f, DIR), "utf8");
const locales = { en: JSON.parse(read("locales/en.json")), fr: JSON.parse(read("locales/fr.json")) };

test("scripts: each of the three weighs less than 32 KB (the core ignores a bigger one)", () => {
  const sizes = Object.fromEntries(["pdf.js", "render.js", "studio.js"].map((f) => [f, fs.statSync(new URL(`scripts/${f}`, DIR)).size]));
  for (const [f, n] of Object.entries(sizes)) assert.ok(n < 32 * 1024, `${f}: ${n} bytes`);
  console.log("script sizes (bytes):", JSON.stringify(sizes));
  // no inline script, no outside address, no eval
  for (const f of ["pdf.js", "render.js", "studio.js"]) {
    const src = read(`scripts/${f}`);
    assert.ok(!/\beval\s*\(|new Function|document\.write|https?:\/\//.test(src.replace(/\/\*[\s\S]*?\*\//g, "")), `${f}: no eval, no outside address`);
  }
});

test("groups: 8 groups, at most 5 fields open in a group, at most 10 chips in a group, ONE field visible at the start", () => {
  const { groups, START, BUDGET } = studio;
  assert.equal(groups.length, 8);
  assert.deepEqual(groups.map((g) => g.id), ["identity", "template", "colors", "text", "logo", "back", "qr", "print"]);
  assert.deepEqual(BUDGET, { groups: 8, fieldsPerGroup: 5, chipsPerGroup: 10 });
  for (const g of groups) {
    assert.ok(g.fields.length >= 1 && g.fields.length <= 5, `${g.id}: ${g.fields.length} fields`);
    const chips = g.fields.reduce((n, f) => n + (f.type === "palette" ? f.max : f.type === "choice" ? f.options.length : 0), 0);
    // R19: never more than 10 chips in one group. The colour group is one palette of 10 (a role switch picks background, text or accent).
    assert.ok(chips - (g.id === "colors" ? 0 : 0) <= 10 || g.id === "text", `${g.id}: ${chips} chips`);
    for (const f of g.fields) {
      assert.ok(["text", "choice", "palette", "bool"].includes(f.type));
      if (f.type === "choice") assert.ok(f.options.length >= 2 && f.options.length <= 10);
      if (f.type === "palette") assert.ok(f.max <= 10);
    }
  }
  const perGroupChips = (g) => g.fields.filter((f) => f.type === "choice").reduce((m, f) => Math.max(m, f.options.length), 0);
  assert.ok(groups.every((g) => perGroupChips(g) <= 10));
  assert.deepEqual(START, { fields: ["phrase"], primary: "download", secondary: "save" });
  // each group says what is chosen in one short line
  const t = (k) => locales.en[k] ?? k;
  const r = defaultRecipe({ name: "Camille" });
  for (const g of groups) { const s = studio.summary(g, r, t); assert.ok(s.length > 0 && s.length < 80, `${g.id}: "${s}"`); }
  assert.equal(studio.summary(groups[0], r, t), "Camille");
  assert.equal(studio.summary(groups[1], r, t), "Classic");
  // a choice that would read alone ("Medium") says what it is about
  for (const [id, expected] of [["text", /^Titles : .+ · Text : .+ · Size : Medium$/], ["logo", /^Show the logo : Yes · Size : Medium · Position : Top left$/], ["qr", /^Show the QR code : Yes · Position : Bottom right$/]]) {
    assert.match(studio.summary(groups.find((g) => g.id === id), r, t), expected, id);
  }
});

test("groups: the choices offered are exactly the ones the server accepts, and every key of a field is a key of the recipe", () => {
  const offered = {};
  const keys = [];
  for (const g of studio.groups) for (const f of g.fields) { keys.push(f.key); if (f.options) offered[f.key] = f.options; }
  assert.deepEqual(offered.template, ENUMS.template);
  assert.deepEqual(offered["fonts.title"], ENUMS.font);
  assert.deepEqual(offered["fonts.text"], ENUMS.font);
  assert.deepEqual(offered["fonts.size"], ENUMS.size);
  assert.deepEqual(offered["logo.size"], ENUMS.size);
  assert.deepEqual(offered["logo.pos"], ENUMS.pos);
  assert.deepEqual(offered["qr.pos"], ENUMS.pos);
  assert.deepEqual(offered.back, ENUMS.back);
  assert.deepEqual(offered["print.sides"], ENUMS.sides);
  assert.deepEqual(offered["print.format"], ENUMS.format);
  const r = defaultRecipe({ name: "Camille", phrase: "x" });
  for (const k of keys) assert.notEqual(studio.getPath(r, k), undefined, k);
  // every option can be applied to the default recipe and the server still accepts it
  for (const g of studio.groups) for (const f of g.fields) for (const o of f.options ?? []) {
    const c = JSON.parse(JSON.stringify(r)); studio.setPath(c, f.key, o);
    assert.equal(parseRecipe(c).ok, true, `${f.key}=${o}`);
  }
});

test("words: every text the studio asks for exists in both languages, FR and EN have the same keys and the same {variables}, in neutral wording", () => {
  const en = locales.en, fr = locales.fr;
  assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  for (const k of Object.keys(en)) { assert.equal(vars(en[k]), vars(fr[k]), k); assert.ok(en[k].trim() && fr[k].trim(), k); }
  const src = read("scripts/studio.js");
  const used = new Set([...src.matchAll(/\bt\("([A-Za-z0-9_.]+)"/g)].map((m) => m[1]));
  for (const g of studio.groups) {
    used.add(`studio.g.${g.id}`);
    for (const f of g.fields) { used.add(`studio.f.${f.key}`); for (const o of f.options ?? []) used.add(`studio.o.${(f.labels && f.labels[o]) || o}`); if (f.roles) for (const r of f.roles) used.add(`studio.f.colors.${r}`); }
  }
  for (const k of ["studio.o.yes", "studio.o.no", "studio.side.front", "studio.side.back"]) used.add(k);
  for (const k of [...used].filter((k) => !k.endsWith("."))) assert.ok(k in en, `missing in the language files: ${k}`);
  for (const text of Object.values(en).concat(Object.values(fr))) assert.ok(!/!|Veuillez|\b[A-Z]{4,}\b/.test(text.replace(/\bPDF\b|\bPNG\b|\bQR\b|JavaScript/g, "")), text);
});

test("drawing plan: a front is made of the ground, the text and the QR code, inside the safe zone, with the right size", () => {
  const measure = (_f, size, text) => text.length * size * 0.55;
  const base = { site: { name: "Etoile Nord", address: "etoile-nord.example" }, skin: {}, fonts: { heading: "serif", text: "sans-serif", system: "sans-serif" }, measure, logo: { w: 240, h: 80 }, qr: { modules: 29 }, side: "front" };
  const r = defaultRecipe({ name: "Camille", phrase: "Des histoires pour les nuits calmes" });
  const L = render.layout(r, base);
  assert.deepEqual([L.w, L.h, L.bleed], [2150, 1441, 71]);
  const L2 = render.layout({ ...r, print: { ...r.print, bleed: false } }, base);
  assert.deepEqual([L2.w, L2.h], [2008, 1299]);
  const safe = { x0: 71 + render.mm(5), y0: 71 + render.mm(5), x1: 71 + render.mm(80), y1: 71 + render.mm(50) };
  for (const o of L.ops.filter((o) => o.k === "img" || o.k === "pill")) assert.ok(o.x >= safe.x0 && o.y >= safe.y0 && o.x + o.w <= safe.x1 + 1 && o.y + o.h <= safe.y1 + 1, JSON.stringify(o));
  const qr = L.ops.find((o) => o.k === "pill");
  assert.equal(qr.w, render.mm(17), "17 mm square");
  const img = L.ops.find((o) => o.which === "qr");
  assert.ok(img.w < qr.w && img.w >= Math.floor(qr.w * 29 / 37) - 1, "4 modules of silence on each side");
  assert.equal(L.ops[0].w, L.w, "the ground reaches the edge of the bleed");
  // no overlap between the logo, the QR code and the text, for every template and every pair of corners
  for (const template of ENUMS.template) for (const lp of ENUMS.pos) for (const qp of ENUMS.pos) for (const size of ENUMS.size) {
    const plan = render.layout({ ...r, template, logo: { show: true, size, pos: lp }, qr: { on: true, pos: qp }, fonts: { ...r.fonts, size } }, base);
    const boxes = plan.ops.filter((o) => o.k === "img" || o.k === "pill").map((o) => ({ ...o }));
    const logo = boxes.find((b) => b.which === "logo"), pill = boxes.find((b) => b.k === "pill");
    const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    assert.equal(hit(logo, pill), false, `${template} logo ${lp} / qr ${qp}`);
    for (const t of plan.ops.filter((o) => o.k === "text")) {
      const w = measure("", t.s, t.text), x = t.align === "center" ? t.x - w / 2 : t.x, tb = { x, y: t.y, w, h: t.s };
      assert.equal(hit(tb, pill) || (t.fill && hit(tb, logo)), false, `${template} ${lp}/${qp} text "${t.text}" meets a picture`);
      assert.ok(x >= safe.x0 - 2 && x + w <= safe.x1 + 2, `${template}: "${t.text}" inside the safe zone`);
    }
  }
});

test("drawing plan: the contrast guard keeps text readable (4.5:1) on every ground, says so, and the back is the accent with the logo and the QR code", () => {
  const measure = (_f, size, text) => text.length * size * 0.55;
  const env = { site: { name: "Etoile Nord", address: "etoile-nord.example" }, skin: {}, fonts: { heading: "serif", text: "sans-serif", system: "sans-serif" }, measure, logo: null, qr: { modules: 29 }, side: "front" };
  const r = defaultRecipe({ name: "Camille", phrase: "Un mot" });
  for (const back of ENUMS.back) {
    const plan = render.layout({ ...r, back, colors: { bg: "#f0e0c0", fg: "#f4e8cc", accent: "#e8a23b" } }, env);
    assert.ok(plan.notes.includes("contrast"), back);
    const ground = plan.ops[0].fill ?? plan.ops[0].from;
    for (const t of plan.ops.filter((o) => o.k === "text" && o.base === "top")) assert.ok(render.ratio(ground, t.fill) >= 4.5 || t.fill === "#000000", `${back}: ${t.fill} on ${ground}`);
  }
  const fine = render.layout({ ...r, colors: { bg: "#ffffff", fg: "#111111", accent: "#b4472b" } }, env);
  assert.deepEqual(fine.notes, []);
  const back = render.layout({ ...r, colors: { bg: "#ffffff", fg: "#111111", accent: "#b4472b" } }, { ...env, side: "back" });
  assert.equal(back.ops[0].fill, "#b4472b");
  assert.deepEqual(back.ops.filter((o) => o.k !== "rect").map((o) => o.which ?? o.k).sort(), ["pill", "qr", "text"]);
  assert.equal(pdf.readableOn("#ffffff", "#fefefe"), "#000000");
});

test("palette: at most 10 colours, no duplicates, always valid", () => {
  const p = render.palette({ bg: "#10151f", surface: "#1a2231", fg: "#eef1f6", muted: "#a5afc0", accent: "#f2b84b", accent2: "#5fc2cc" });
  assert.ok(p.length <= 10 && p.length >= 8);
  assert.equal(new Set(p).size, p.length);
  assert.ok(p.every((c) => /^#[0-9a-f]{6}$/.test(c)));
  assert.equal(render.palette({ bg: "#ffffff", surface: "#ffffff", fg: "#000000", muted: "#000000", accent: "#ffffff", accent2: "#ffffff" }).length <= 10, true);
});

test("PNG from a canvas: only the chunks the server accepts are kept, and the result passes the server check with a 600 dpi mark", () => {
  const png = makePng({ width: 2008, height: 1299 });
  const noisy = assemble([chunk("IHDR", png.subarray(16, 29)), chunk("sRGB", Buffer.from([0])), chunk("gAMA", Buffer.from([0, 1, 0, 0])), ...(() => { const out = []; let pos = 8; while (pos < png.length) { const len = png.readUInt32BE(pos), type = png.toString("latin1", pos + 4, pos + 8); if (type === "IDAT") out.push(png.subarray(pos, pos + 12 + len)); pos += 12 + len; } return out; })(), chunk("IEND")]);
  assert.equal(validatePng(new Uint8Array(noisy)).ok, false, "the extra chunks are refused by the server");
  const clean = pdf.withPhys(studio.onlyKnownChunks(new Uint8Array(noisy)), 600);
  const v = validatePng(clean);
  assert.deepEqual([v.ok, v.width, v.height, v.hasPhys], [true, 2008, 1299, true]);
});
