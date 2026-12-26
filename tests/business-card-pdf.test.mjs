import { test } from "node:test";
import { makeTempDir } from "./helpers/tmp.mjs";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createRequire } from "node:module";
import { readFileSync, statSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { deflateSync, inflateSync, crc32 as zcrc32 } from "node:zlib";
import { validatePng, px as serverPx, pxPerMm as serverPxPerMm } from "../modules/business-card/lib/png.mjs";
import { chunk, physData, makePng, listChunks, assemble, ihdrData } from "./helpers/business-card-make-png.mjs";

const SCRIPT = new URL("../modules/business-card/scripts/pdf.js", import.meta.url);
const source = readFileSync(SCRIPT, "utf8");

// The same script, loaded as a browser would (classic script in a fresh context)
// and as a CommonJS module.
const sandbox = {};
vm.runInNewContext(source, sandbox);
const require = createRequire(import.meta.url);
const loaders = [
  ["vm.runInNewContext", sandbox.CardPdf],
  ["require", require("../modules/business-card/scripts/pdf.js")],
];

const deflate = (b) => deflateSync(b);
const deflateAsync = async (b) => deflateSync(b);

// Errors thrown inside the vm context are instances of that realm's classes: match by name.
const TypeError_ = { name: "TypeError" };
const RangeError_ = { name: "RangeError" };

// ------------------------------------------------------------------ a small PDF reader (test side)

const rgbFor = (w, h, seed = 0) => {
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 7 + (i >> 8) * 13 + seed) & 255;
  return rgb;
};

/** Re-read a PDF from its bytes: xref table, trailer, every object, the page tree. */
function readPdf(bytes) {
  const buf = Buffer.from(bytes);
  const s = buf.toString("latin1"); // one char per byte, so string index = byte offset
  assert.ok(s.startsWith("%PDF-1.4\n"), "header");
  assert.ok(s.endsWith("\n%%EOF\n"), "ends with %%EOF");
  assert.ok(buf[9] === 0x25 && buf[10] > 127, "binary marker comment");

  const sx = s.lastIndexOf("startxref\n");
  const xrefAt = Number(/^(\d+)\n%%EOF\n$/.exec(s.slice(sx + 10))[1]);
  assert.equal(s.slice(xrefAt, xrefAt + 5), "xref\n", "startxref points at xref");

  const head = /^0 (\d+)\n/.exec(s.slice(xrefAt + 5));
  const count = Number(head[1]);
  const tableAt = xrefAt + 5 + head[0].length;
  const entries = [];
  for (let i = 0; i < count; i++) {
    const line = s.slice(tableAt + i * 20, tableAt + i * 20 + 20);
    const m = /^(\d{10}) (\d{5}) ([nf]) \n$/.exec(line);
    assert.ok(m, `xref entry ${i} is exactly 20 bytes: ${JSON.stringify(line)}`);
    entries.push({ offset: Number(m[1]), gen: Number(m[2]), kind: m[3] });
  }
  assert.deepEqual(entries[0], { offset: 0, gen: 65535, kind: "f" });
  assert.equal(s.slice(tableAt + count * 20, tableAt + count * 20 + 8), "trailer\n", "trailer follows the table");

  const trailer = s.slice(tableAt + count * 20 + 8, sx);
  const tm = /^<< \/Size (\d+) \/Root (\d+) 0 R \/Info (\d+) 0 R >>\n$/.exec(trailer);
  assert.ok(tm, `trailer: ${JSON.stringify(trailer)}`);
  assert.equal(Number(tm[1]), count, "Size equals the number of xref entries");

  const objs = new Map();
  for (let id = 1; id < count; id++) {
    const { offset, kind } = entries[id];
    assert.equal(kind, "n");
    const header = `${id} 0 obj\n`;
    assert.equal(s.slice(offset, offset + header.length), header, `object ${id} sits at byte ${offset}`);
    const bodyAt = offset + header.length;
    const endobj = s.indexOf("endobj\n", bodyAt);
    const streamAt = s.indexOf("\nstream\n", bodyAt);
    if (streamAt !== -1 && streamAt < endobj) {
      const dict = s.slice(bodyAt, streamAt);
      const len = Number(/\/Length (\d+)/.exec(dict)[1]);
      const start = streamAt + 8;
      assert.equal(s.slice(start + len, start + len + 18), "\nendstream\nendobj\n", `object ${id} /Length is exact`);
      objs.set(id, { dict, stream: buf.subarray(start, start + len) });
    } else {
      assert.equal(s.slice(endobj - 1, endobj), "\n");
      objs.set(id, { dict: s.slice(bodyAt, endobj - 1) });
    }
  }
  // objects are written back to back, so each offset is the previous object's end
  const ids = [...objs.keys()];
  for (let i = 1; i < ids.length; i++) assert.ok(entries[ids[i]].offset > entries[ids[i - 1]].offset);

  const root = objs.get(Number(tm[2]));
  assert.match(root.dict, /^<< \/Type \/Catalog \/Pages (\d+) 0 R >>$/);
  const pagesId = Number(/\/Pages (\d+) 0 R/.exec(root.dict)[1]);
  const pagesDict = objs.get(pagesId).dict;
  const kids = [...pagesDict.matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]));
  assert.equal(Number(/\/Count (\d+)/.exec(pagesDict)[1]), kids.length);

  const box = (d, name) => {
    const m = new RegExp(`/${name} \\[([^\\]]+)\\]`).exec(d);
    return m[1].split(" ").map(Number);
  };
  const pages = kids.map((kid) => {
    const d = objs.get(kid).dict;
    assert.match(d, new RegExp(`/Type /Page /Parent ${pagesId} 0 R`));
    const contents = objs.get(Number(/\/Contents (\d+) 0 R/.exec(d)[1]));
    const image = objs.get(Number(/\/XObject << \/Im0 (\d+) 0 R >>/.exec(d)[1]));
    return {
      media: box(d, "MediaBox"),
      trim: box(d, "TrimBox"),
      bleed: box(d, "BleedBox"),
      content: contents.stream.toString("latin1"),
      imageDict: image.dict,
      image: image.stream,
    };
  });
  return { trailer: tm, info: objs.get(Number(tm[3])).dict, pages, count };
}

// ------------------------------------------------------------------ build()

for (const [label, lib] of loaders) {
  test(`[${label}] one page with bleed: boxes, xref, trailer, image bytes`, async () => {
    const w = 179, h = 120; // 91 x 61 mm at 50 dpi
    const rgb = rgbFor(w, h);
    const pdf = await lib.build({ pages: [{ width: w, height: h, rgb }], dpi: 50, deflate });
    assert.equal(Object.prototype.toString.call(pdf), "[object Uint8Array]");
    const r = readPdf(pdf);

    assert.deepEqual(r.pages[0].media, [0, 0, 257.953, 172.913]);
    assert.deepEqual(r.pages[0].trim, [8.504, 8.504, 249.449, 164.409]);
    assert.deepEqual(r.pages[0].bleed, r.pages[0].media);
    assert.equal(r.pages[0].content, "q 257.953 0 0 172.913 0 0 cm /Im0 Do Q");
    for (const k of ["media", "trim", "bleed"]) assert.equal(r.pages[0][k].length, 4);

    const d = r.pages[0].imageDict;
    assert.match(d, /\/Type \/XObject \/Subtype \/Image/);
    assert.match(d, new RegExp(`/Width ${w} /Height ${h}`));
    assert.match(d, /\/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/FlateDecode/);
    assert.deepEqual(Buffer.from(inflateSync(r.pages[0].image)), Buffer.from(rgb)); // byte for byte

    assert.equal(r.count, 7); // free entry + catalog, pages, info, page, contents, image
    assert.equal(r.info, "<< /Title (Business card) /Producer (Curiosa) >>");
  });

  test(`[${label}] no bleed: the three boxes are equal`, async () => {
    const w = 167, h = 108; // 85 x 55 mm at 50 dpi
    const pdf = await lib.build({ pages: [{ width: w, height: h, rgb: rgbFor(w, h) }], dpi: 50, bleedMm: 0, deflate });
    const [p] = readPdf(pdf).pages;
    assert.deepEqual(p.media, [0, 0, 240.945, 155.906]);
    assert.deepEqual(p.trim, p.media);
    assert.deepEqual(p.bleed, p.media);
    assert.equal(p.content, "q 240.945 0 0 155.906 0 0 cm /Im0 Do Q");
  });

  test(`[${label}] two pages, async deflate, each image intact`, async () => {
    const w = 179, h = 120;
    const a = rgbFor(w, h, 1);
    const b = rgbFor(w, h, 99);
    const pdf = await lib.build({
      pages: [{ width: w, height: h, rgb: a }, { width: w, height: h, rgb: b }],
      dpi: 50,
      deflate: deflateAsync,
    });
    const r = readPdf(pdf);
    assert.equal(r.pages.length, 2);
    assert.equal(r.count, 10);
    assert.deepEqual(Buffer.from(inflateSync(r.pages[0].image)), Buffer.from(a));
    assert.deepEqual(Buffer.from(inflateSync(r.pages[1].image)), Buffer.from(b));
    assert.notDeepEqual(Buffer.from(r.pages[0].image), Buffer.from(r.pages[1].image));
  });

  test(`[${label}] full size 2150x1441 at 600 dpi (defaults)`, async () => {
    const w = 2150, h = 1441;
    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      rgb[o] = (x >> 3) & 255; rgb[o + 1] = (y >> 2) & 255; rgb[o + 2] = 90;
    }
    const pdf = await lib.build({ pages: [{ width: w, height: h, rgb }], deflate });
    const [p] = readPdf(pdf).pages;
    assert.deepEqual(p.media, [0, 0, 257.953, 172.913]);
    assert.ok(Buffer.from(inflateSync(p.image)).equals(Buffer.from(rgb)));
  });

  test(`[${label}] build refuses bad input and writes nothing`, async () => {
    const w = 179, h = 120;
    const ok = { width: w, height: h, rgb: rgbFor(w, h) };
    const base = { dpi: 50, deflate };
    await assert.rejects(lib.build({ ...base, pages: [] }), TypeError_);
    await assert.rejects(lib.build({ ...base }), TypeError_);
    await assert.rejects(lib.build({ pages: [ok], dpi: 50 }), TypeError_); // no deflate
    await assert.rejects(lib.build({ ...base, pages: [{ ...ok, rgb: new Uint8Array(10) }] }), TypeError_);
    await assert.rejects(lib.build({ ...base, pages: [{ ...ok, rgb: [1, 2, 3] }] }), TypeError_);
    await assert.rejects(lib.build({ ...base, pages: [{ ...ok, width: 178 }] }), RangeError_); // wrong size for 91x61 mm
    await assert.rejects(lib.build({ ...base, pages: [ok], bleedMm: -1 }), RangeError_);
    await assert.rejects(lib.build({ ...base, pages: [ok], dpi: 0 }), RangeError_);
    await assert.rejects(lib.build({ ...base, pages: [ok], trimMm: [85] }), RangeError_);
    await assert.rejects(lib.build({ ...base, pages: [ok], deflate: () => "text" }), TypeError_);
    await assert.rejects(lib.build({ ...base, pages: [null] }), RangeError_);
  });

  test(`[${label}] the PDF holds no user text, only fixed strings`, async () => {
    const w = 167, h = 108;
    const pdf = await lib.build({ pages: [{ width: w, height: h, rgb: rgbFor(w, h) }], dpi: 50, bleedMm: 0, deflate });
    const text = Buffer.from(pdf).toString("latin1").replace(/stream\n[\s\S]*?\nendstream/g, "stream\n...\nendstream");
    assert.deepEqual([...text.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]), ["Business card", "Curiosa"]);
  });

  // -------------------------------------------------------------- withPhys

  test(`[${label}] withPhys inserts pHYs right after IHDR, CRCs valid, accepted by png.mjs`, () => {
    const png = makePng({ gradient: true, idats: 3 });
    const out = lib.withPhys(new Uint8Array(png), 600);
    const chunks = listChunks(Buffer.from(out));
    assert.deepEqual(chunks.map((c) => c.type), ["IHDR", "pHYs", "IDAT", "IDAT", "IDAT", "IEND"]);
    assert.ok(chunks.every((c) => c.crcOk), "all CRCs are valid");
    const phys = chunks[1].data;
    assert.equal(phys.length, 9);
    assert.equal(phys.readUInt32BE(0), 23622); // 600 / 0.0254 = 23622.05
    assert.equal(phys.readUInt32BE(4), 23622);
    assert.equal(phys[8], 1);
    assert.deepEqual(validatePng(out), { ok: true, width: 2008, height: 1299, bleed: false, hasPhys: true });
    // the input is untouched
    assert.equal(listChunks(png).some((c) => c.type === "pHYs"), false);
  });

  test(`[${label}] withPhys replaces an existing pHYs and keeps IDAT bytes`, () => {
    const png = makePng({ width: 2150, height: 1441, channels: 4, idats: 2, phys: 2835 }); // 72 dpi
    const out = Buffer.from(lib.withPhys(png, 300));
    const before = listChunks(png);
    const after = listChunks(out);
    assert.equal(after.filter((c) => c.type === "pHYs").length, 1);
    assert.equal(after[1].type, "pHYs");
    assert.equal(after[1].data.readUInt32BE(0), 11811); // 300 / 0.0254 = 11811.02
    assert.ok(after.every((c) => c.crcOk));
    const idat = (cs) => Buffer.concat(cs.filter((c) => c.type === "IDAT").map((c) => c.data));
    assert.ok(idat(after).equals(idat(before)), "IDAT payload identical");
    assert.equal(after.filter((c) => c.type === "IDAT").length, 2, "IDAT chunk boundaries kept");
    assert.ok(after[0].data.equals(before[0].data), "IHDR identical");
    assert.equal(out.length, png.length);
    assert.equal(validatePng(out).bleed, true);
  });

  test(`[${label}] withPhys moves a misplaced pHYs to the right place`, () => {
    const z = deflateSync(Buffer.alloc(2008 * 1299 * 3 + 1299, 0), { level: 1 });
    const bad = assemble([chunk("IHDR", ihdrData(2008, 1299)), chunk("IDAT", z), chunk("pHYs", physData(1, 1)), chunk("IEND")]);
    assert.equal(validatePng(bad).reason, "order");
    const out = lib.withPhys(bad, 600);
    assert.deepEqual(listChunks(Buffer.from(out)).map((c) => c.type), ["IHDR", "pHYs", "IDAT", "IEND"]);
    assert.equal(validatePng(out).ok, true);
  });

  test(`[${label}] withPhys rounds dpi to pixels per metre and refuses non-PNG`, () => {
    const png = makePng({ width: 2008, height: 1299 });
    const ppm = (dpi) => listChunks(Buffer.from(lib.withPhys(png, dpi)))[1].data.readUInt32BE(0);
    assert.equal(ppm(72), 2835);
    assert.equal(ppm(300), 11811);
    assert.equal(ppm(600), 23622);
    assert.throws(() => lib.withPhys(new Uint8Array(40), 600), TypeError_);
    assert.throws(() => lib.withPhys("png", 600), TypeError_);
    assert.throws(() => lib.withPhys(png, 0), RangeError_);
    assert.throws(() => lib.withPhys(png.subarray(0, png.length - 5), 600), RangeError_);
  });

  // -------------------------------------------------------------- contrast + units

  test(`[${label}] contrastRatio reference values`, () => {
    const near = (a, b, eps = 0.005) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
    assert.equal(lib.contrastRatio("#000000", "#FFFFFF"), 21);
    assert.equal(lib.contrastRatio("#ffffff", "#ffffff"), 1);
    near(lib.contrastRatio("#777777", "#FFFFFF"), 4.478);
    near(lib.contrastRatio("#767676", "#FFFFFF"), 4.542);
    assert.ok(lib.contrastRatio("#777777", "#FFFFFF") < 4.5, "#777 on white fails AA");
    assert.ok(lib.contrastRatio("#767676", "#FFFFFF") >= 4.5, "#767676 on white passes AA");
    assert.equal(lib.contrastRatio("#123456", "#FEDCBA"), lib.contrastRatio("#FEDCBA", "#123456"));
    near(lib.contrastRatio("#0000FF", "#FFFFFF"), 8.592);
    for (const bad of ["#fff", "fff", "red", "", "#12345G", "#1234567", null, undefined, 123]) {
      assert.throws(() => lib.contrastRatio(bad, "#FFFFFF"), TypeError_, String(bad));
    }
  });

  test(`[${label}] readableOn keeps a readable preference, else black or white`, () => {
    assert.equal(lib.readableOn("#FFFFFF", "#767676"), "#767676");
    assert.equal(lib.readableOn("#FFFFFF", "#777777"), "#000000");
    assert.equal(lib.readableOn("#000000", "#333333"), "#FFFFFF");
    assert.equal(lib.readableOn("#003366", "#FFCC00"), "#FFCC00");
    assert.equal(lib.readableOn("#777777", "#888888"), "#000000"); // black 4.69 beats white 4.48
    assert.equal(lib.readableOn("#FFFFFF", "nonsense"), "#000000");
    assert.throws(() => lib.readableOn("nonsense", "#000000"), TypeError_);
    for (const bg of ["#112233", "#ABCDEF", "#808080", "#FF00FF", "#00FF00"]) {
      const c = lib.readableOn(bg, "#7F7F80");
      assert.ok(lib.contrastRatio(bg, c) >= 4.5, `${bg} -> ${c}`);
    }
  });

  test(`[${label}] px and pxPerMm match png.mjs`, () => {
    for (const mm of [0, 3, 55, 61, 85, 91, 12.3456]) {
      for (const dpi of [72, 150, 300, 600]) assert.equal(lib.px(mm, dpi), serverPx(mm, dpi), `${mm}mm@${dpi}`);
    }
    assert.equal(lib.px(91, 600), 2150);
    assert.equal(lib.px(61, 600), 1441);
    for (const dpi of [72, 300, 600]) assert.equal(lib.pxPerMm(dpi), serverPxPerMm(dpi));
  });
}

// ------------------------------------------------------------------ the script itself

test("loading the script in a bare context defines CardPdf (and the background engine and the font loader of the same file) and leaves no module", () => {
  const ctx = {};
  vm.runInNewContext(source, ctx);
  assert.deepEqual(Object.keys(ctx), ["CardPdf", "CardBackground", "CardFonts"]);
  assert.deepEqual(Object.keys(ctx.CardPdf).sort(), ["build", "canMakePdf", "contrastRatio", "onlyKnownChunks", "pdfFromPngs", "px", "pxPerMm", "readableOn", "withPhys"]);
});

test("script is classic: no import/export, parses as a script, under the size budget", () => {
  const size = statSync(SCRIPT).size;
  assert.ok(!/^\s*(import|export)\s/m.test(source), "no import/export statements");
  assert.ok(!/\bimport\s*\(/.test(source), "no dynamic import");
  assert.doesNotThrow(() => new vm.Script(source));
  // the PDF library itself stays under 12 KB; the file also holds the engine of the background of the site (a page may load 3 scripts of 32 KB at most), below it
  const pdfPart = Buffer.byteLength(source.slice(0, source.indexOf("/* ───────────── the background of the site")));
  assert.ok(pdfPart > 1000 && pdfPart < 12 * 1024, `the PDF part of pdf.js is ${pdfPart} bytes, budget is 12288`);
  assert.ok(size < 32 * 1024, `pdf.js is ${size} bytes: the core ignores a script over 32 KB`);
});

// ------------------------------------------------------------------ external readers

const have = (cmd, args = ["-v"]) => {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  return !r.error;
};
const havePypdf = () => spawnSync("python3", ["-I", "-c", "import pypdf"], { encoding: "utf8" }).status === 0;

test("external readers open the PDF (pdfinfo, qpdf, pypdf when present)", async (t) => {
  const lib = loaders[0][1];
  const w = 179, h = 120;
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < rgb.length; i += 3) { rgb[i] = 200; rgb[i + 1] = 40; rgb[i + 2] = 40; } // red
  const pdf = await lib.build({
    pages: [{ width: w, height: h, rgb }, { width: w, height: h, rgb: rgbFor(w, h) }],
    dpi: 50,
    deflate,
  });
  const dir = makeTempDir("card-pdf-");
  const file = join(dir, "card.pdf");
  writeFileSync(file, pdf);
  const used = [];
  try {
    if (have("pdfinfo")) {
      const r = spawnSync("pdfinfo", ["-box", file], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr.trim(), "", "pdfinfo reports no warning or error");
      assert.match(r.stdout, /^Pages:\s+2$/m);
      assert.match(r.stdout, /^Title:\s+Business card$/m);
      assert.match(r.stdout, /^Producer:\s+Curiosa$/m);
      const nums = (name) => new RegExp(`^${name}:\\s+(.*)$`, "m").exec(r.stdout)[1].split(/\s+/).map(Number);
      const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.01);
      assert.ok(close(nums("MediaBox"), [0, 0, 257.953, 172.913]), r.stdout);
      assert.ok(close(nums("TrimBox"), [8.504, 8.504, 249.449, 164.409]), r.stdout);
      assert.ok(close(nums("BleedBox"), [0, 0, 257.953, 172.913]), r.stdout);
      used.push("pdfinfo");
      if (have("pdftoppm", ["-v"])) {
        // render page 1 at 72 dpi and look at the middle pixel: the image fills the page
        const p = spawnSync("pdftoppm", ["-r", "72", "-f", "1", "-l", "1", "-singlefile", file, join(dir, "page")]);
        assert.equal(p.status, 0, String(p.stderr));
        const ppm = readFileSync(join(dir, "page.ppm"));
        const m = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(ppm.toString("latin1", 0, 32));
        const [pw, ph] = [Number(m[1]), Number(m[2])];
        const data = ppm.subarray(m[0].length);
        const pix = (x, y) => [...data.subarray((y * pw + x) * 3, (y * pw + x) * 3 + 3)];
        for (const [x, y] of [[1, 1], [pw >> 1, ph >> 1], [pw - 2, ph - 2]]) {
          const [r, g, b] = pix(x, y);
          assert.ok(Math.abs(r - 200) <= 3 && Math.abs(g - 40) <= 3 && Math.abs(b - 40) <= 3, `pixel ${x},${y} = ${pix(x, y)}`);
        }
        assert.ok(pw >= 257 && pw <= 259 && ph >= 172 && ph <= 174, `rendered ${pw}x${ph}`);
        used.push("pdftoppm");
      }
    }
    if (have("qpdf", ["--version"])) {
      const r = spawnSync("qpdf", ["--check", file], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      used.push("qpdf");
    }
    if (havePypdf()) {
      const code = [
        "import sys, pypdf",
        "r = pypdf.PdfReader(sys.argv[1], strict=True)",
        "assert len(r.pages) == 2",
        "p = r.pages[0]",
        "print(*[round(float(v), 3) for v in p.mediabox], *[round(float(v), 3) for v in p.trimbox], *[round(float(v), 3) for v in p.bleedbox])",
        "print(r.metadata.title, r.metadata.producer)",
      ].join("\n");
      const r = spawnSync("python3", ["-I", "-c", code, file], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const [boxes, meta] = r.stdout.trim().split("\n");
      assert.equal(boxes, "0.0 0.0 257.953 172.913 8.504 8.504 249.449 164.409 0.0 0.0 257.953 172.913");
      assert.equal(meta, "Business card Curiosa");
      used.push("pypdf");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (used.length === 0) t.diagnostic("not verified by an external reader");
  else t.diagnostic(`verified by: ${used.join(", ")}`);
  // nothing found on the machine is reported, not failed
  assert.ok(true);
});
