/* Business card files: the PDF, the PNG clean-up, then (below) the background of the site and the fonts of the library. Classic browser script: no import/export.
 * The first part sets globalThis.CardPdf (and module.exports when loaded by Node): build() writes a PDF 1.4 whose pages each hold one full-page RGB image.
 * Compression is injected, so the browser can use CompressionStream and the tests can use zlib. */
(function () {
  "use strict";

  var MM_PER_IN = 25.4, PT_PER_IN = 72;

  /** Millimetres to pixels, same rounding as the server. */
  function px(mm, dpi) { return Math.round((mm / MM_PER_IN) * dpi); }
  function pxPerMm(dpi) { return dpi / MM_PER_IN; }
  function pt(mm) { return (mm * PT_PER_IN) / MM_PER_IN; }
  function num(n) { return n.toFixed(3); }
  // Cross-realm check (a script run in a vm context sees foreign Uint8Arrays).
  function isBytes(v) { return Object.prototype.toString.call(v) === "[object Uint8Array]"; }

  /* ------------------------------------------------------------ PNG: pHYs */

  var crcTable = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b, start, end) { var c = 0xffffffff; for (var i = start; i < end; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function u32(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }
  function put32(b, o, v) { b[o] = (v >>> 24) & 255; b[o + 1] = (v >>> 16) & 255; b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255; }
  function tag(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }

  /**
   * Copy of a PNG with a pHYs chunk (pixels per metre, unit 1) right after IHDR.
   * An existing pHYs chunk is dropped. Other chunks are copied byte for byte.
   * Throws TypeError / RangeError on input that is not a PNG.
   */
  function withPhys(png, dpi) {
    if (!isBytes(png) || png.length < 33) throw new TypeError("PNG bytes expected");
    if (!(dpi > 0) || !isFinite(dpi)) throw new RangeError("dpi must be positive");
    var sig = [137, 80, 78, 71, 13, 10, 26, 10];
    for (var i = 0; i < 8; i++) if (png[i] !== sig[i]) throw new TypeError("not a PNG");
    var chunks = [], pos = 8;
    while (pos < png.length) {
      if (png.length - pos < 12) throw new RangeError("truncated PNG");
      var len = u32(png, pos);
      if (len > png.length - pos - 12) throw new RangeError("truncated PNG");
      chunks.push({ type: tag(png, pos + 4), start: pos, end: pos + 12 + len });
      pos += 12 + len;
    }
    if (!chunks.length || chunks[0].type !== "IHDR") throw new TypeError("IHDR must come first");
    var ppm = Math.round(dpi / 0.0254), phys = new Uint8Array(21); // length(4) type(4) data(9) crc(4)
    put32(phys, 0, 9);
    phys.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
    put32(phys, 8, ppm); put32(phys, 12, ppm);
    phys[16] = 1; // metre
    put32(phys, 17, crc32(phys, 4, 17));
    var kept = chunks.filter(function (c) { return c.type !== "pHYs"; }), size = 8 + phys.length;
    kept.forEach(function (c) { size += c.end - c.start; });
    var out = new Uint8Array(size), at = 8;
    out.set(png.subarray(0, 8), 0);
    kept.forEach(function (c, idx) {
      out.set(png.subarray(c.start, c.end), at);
      at += c.end - c.start;
      if (idx === 0) { out.set(phys, at); at += phys.length; }
    });
    return out;
  }
  /** The PNG a canvas gives, without the chunks the server refuses (it keeps IHDR, pHYs, IDAT and IEND only). */
  function onlyKnownChunks(png) {
    var keep = { IHDR: 1, pHYs: 1, IDAT: 1, IEND: 1 }, out = [png.subarray(0, 8)], pos = 8;
    while (pos + 12 <= png.length) {
      var len = u32(png, pos);
      if (keep[tag(png, pos + 4)]) out.push(png.subarray(pos, pos + 12 + len));
      pos += 12 + len;
    }
    var res = new Uint8Array(out.reduce(function (a, p) { return a + p.length; }, 0)), at = 0;
    out.forEach(function (p) { res.set(p, at); at += p.length; });
    return res;
  }

  /* -------------------------------------------------------------- contrast */

  function parseHex(hex) {
    var m = /^#([0-9a-fA-F]{6})$/.exec(typeof hex === "string" ? hex : "");
    if (!m) throw new TypeError("colour must be #RRGGBB");
    var v = parseInt(m[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function luminance(hex) {
    var c = parseHex(hex).map(function (x) { var s = x / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  /** WCAG 2.x contrast ratio, 1 to 21. */
  function contrastRatio(hexA, hexB) { var a = luminance(hexA), b = luminance(hexB); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
  /** preferredHex when it reads on bgHex (ratio >= 4.5), else the better of black and white. */
  function readableOn(bgHex, preferredHex) {
    luminance(bgHex); // throws on a bad background
    try { if (contrastRatio(bgHex, preferredHex) >= 4.5) return preferredHex; } catch (e) { /* unusable preference: fall through to black or white */ }
    return contrastRatio(bgHex, "#000000") >= contrastRatio(bgHex, "#FFFFFF") ? "#000000" : "#FFFFFF";
  }

  /* -------------------------------------------------------------------- PDF */

  function ascii(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
  function pad10(n) { var s = String(n); while (s.length < 10) s = "0" + s; return s; }

  /**
   * Build a PDF 1.4.
   * pages: [{ width, height, rgb }] with rgb = width*height*3 bytes (RGB, 8 bits, no alpha).
   * Each page is trim + 2 x bleed, and the image must match it at `dpi`.
   * deflate: (Uint8Array) => Uint8Array | Promise<Uint8Array> producing a zlib stream.
   */
  async function build(opts) {
    opts = opts || {};
    var pages = opts.pages, dpi = opts.dpi === undefined ? 600 : opts.dpi, trim = opts.trimMm || [85, 55], bleed = opts.bleedMm === undefined ? 3 : opts.bleedMm, deflate = opts.deflate;
    if (typeof deflate !== "function") throw new TypeError("deflate function required");
    if (!Array.isArray(pages) || pages.length === 0) throw new TypeError("pages required");
    if (!(dpi > 0) || !isFinite(dpi)) throw new RangeError("dpi must be positive");
    if (!Array.isArray(trim) || trim.length !== 2 || !(trim[0] > 0) || !(trim[1] > 0)) throw new RangeError("trimMm must be [width, height] in mm");
    if (!(bleed >= 0) || !isFinite(bleed)) throw new RangeError("bleedMm must be 0 or more");

    var wMm = trim[0] + 2 * bleed, hMm = trim[1] + 2 * bleed;
    var mediaBox = "[0.000 0.000 " + num(pt(wMm)) + " " + num(pt(hMm)) + "]";
    var trimBox = "[" + num(pt(bleed)) + " " + num(pt(bleed)) + " " + num(pt(bleed + trim[0])) + " " + num(pt(bleed + trim[1])) + "]";
    var content = "q " + num(pt(wMm)) + " 0 0 " + num(pt(hMm)) + " 0 0 cm /Im0 Do Q", expectW = px(wMm, dpi), expectH = px(hMm, dpi);

    // Compress every page first: nothing is written if one page is wrong.
    var images = [];
    for (var i = 0; i < pages.length; i++) {
      var p = pages[i] || {}, w = p.width, h = p.height;
      if (!(w > 0) || !(h > 0) || Math.floor(w) !== w || Math.floor(h) !== h) throw new RangeError("page " + i + ": width and height must be positive integers");
      if (w !== expectW || h !== expectH) throw new RangeError("page " + i + ": expected " + expectW + "x" + expectH + " px at " + dpi + " dpi");
      if (!isBytes(p.rgb) || p.rgb.length !== w * h * 3) throw new TypeError("page " + i + ": rgb must be a Uint8Array of width*height*3 bytes");
      var z = await deflate(p.rgb);
      if (!isBytes(z)) throw new TypeError("deflate must return a Uint8Array");
      images.push({ w: w, h: h, z: z });
    }

    // Objects: 1 Catalog, 2 Pages, 3 Info, then Page, Contents, Image for each page.
    var n = pages.length, kids = [], parts = [], offsets = [], length = 0;
    for (var k = 0; k < n; k++) kids.push(4 + 3 * k + " 0 R");
    function raw(bytes) { parts.push(bytes); length += bytes.length; }
    function text(s) { raw(ascii(s)); }
    function obj(id, body, stream) {
      offsets[id] = length;
      if (!stream) { text(id + " 0 obj\n" + body + "\nendobj\n"); return; }
      text(id + " 0 obj\n" + body.replace("%LEN%", String(stream.length)) + "\nstream\n");
      raw(stream);
      text("\nendstream\nendobj\n");
    }

    raw(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + n + " >>");
    obj(3, "<< /Title (Business card) /Producer (Curiosa) >>");
    for (var j = 0; j < n; j++) {
      var base = 4 + 3 * j;
      obj(base, "<< /Type /Page /Parent 2 0 R /MediaBox " + mediaBox + " /TrimBox " + trimBox + " /BleedBox " + mediaBox + " /Resources << /XObject << /Im0 " + (base + 2) + " 0 R >> >> /Contents " + (base + 1) + " 0 R >>");
      obj(base + 1, "<< /Length " + content.length + " >>", ascii(content));
      obj(base + 2, "<< /Type /XObject /Subtype /Image /Width " + images[j].w + " /Height " + images[j].h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length %LEN% >>", images[j].z);
    }

    var total = 4 + 3 * n; // object count including the free entry 0
    var xrefAt = length, xref = "xref\n0 " + total + "\n0000000000 65535 f \n";
    for (var id = 1; id < total; id++) xref += pad10(offsets[id]) + " 00000 n \n";
    text(xref + "trailer\n<< /Size " + total + " /Root 1 0 R /Info 3 0 R >>\nstartxref\n" + xrefAt + "\n%%EOF\n");

    var out = new Uint8Array(length), at = 0;
    for (var q = 0; q < parts.length; q++) { out.set(parts[q], at); at += parts[q].length; }
    return out;
  }

  /* -------------------------------------------- the PDF of a card, in a browser */
  // The ONE way a PDF is made from card PNGs: the studio (the author) and the public page (the visitor) both call it, so the same card gives the same bytes.

  /** The pixels of a PNG as { width, height, rgb } (alpha dropped). Browser only. */
  async function rgbOfPng(png) {
    var bmp = await createImageBitmap(new Blob([png], { type: "image/png" })), c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height;
    var g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    var data = g.getImageData(0, 0, c.width, c.height).data, rgb = new Uint8Array(c.width * c.height * 3);
    for (var i = 0, j = 0; i < data.length; i += 4) { rgb[j++] = data[i]; rgb[j++] = data[i + 1]; rgb[j++] = data[i + 2]; }
    return { width: c.width, height: c.height, rgb: rgb };
  }
  async function deflateInBrowser(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer()); }
  /** True when this browser can make the PDF. */
  function canMakePdf() { return typeof CompressionStream === "function" && typeof createImageBitmap === "function"; }
  /** A PDF from PNGs (Uint8Array each, 91 x 61 mm with bleed or 85 x 55 mm trimmed at 600 dpi): one page each. The bleed is read from the size of the first picture. */
  async function pdfFromPngs(pngs) {
    var pages = [];
    for (var i = 0; i < pngs.length; i++) pages.push(await rgbOfPng(pngs[i]));
    return build({ pages: pages, dpi: 600, trimMm: [85, 55], bleedMm: pages[0].width === px(91, 600) ? 3 : 0, deflate: deflateInBrowser });
  }

  var api = { build: build, pdfFromPngs: pdfFromPngs, canMakePdf: canMakePdf, withPhys: withPhys, onlyKnownChunks: onlyKnownChunks, contrastRatio: contrastRatio, readableOn: readableOn, px: px, pxPerMm: pxPerMm };
  globalThis.CardPdf = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();

/* ───────────── the background of the site, and the fonts of the library ─────────────
 * Sets globalThis.CardBackground and CardFonts (and module.exports.background / .fonts under Node). The site gives a stack of layers (ctx.theme.background: the page's, then the skin's),
 * bottom to top over the colour `bg`. They are drawn on a sheet of 2150 x 1441 px (the card with its bleed) as if it were a screen of 1280 px: 1 px of the page = 1.68 px, 1 rem = 16 px.
 * Gradients are computed here: a gradient of the canvas adds noise (dithering) and makes the PNG too heavy for the server. Pictures are drawn by the browser first (rasters).
 * Pure, except pictures(), rasters(), image() and fit(), which need a canvas. */
(function () {
  "use strict";
  var SW = 2150, SH = 1441, U = SW / 1280, REM = 16 * U, STEPS = 1024, GREY = "#808080";
  var TOKENS = { accent: 1, accent2: 1, bg: 1, fg: 1, muted: 1, surface: 1, line: 1 };
  var POS = { center: [0.5, 0.5], top: [0.5, 0], bottom: [0.5, 1], left: [0, 0.5], right: [1, 0.5], "top left": [0, 0], "top right": [1, 0], "bottom left": [0, 1], "bottom right": [1, 1] };

  function rgb(hex) { var v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
  function tone(c, skin) { return TOKENS[c] ? (skin && /^#[0-9a-f]{6}$/i.test(skin[c] || "") ? skin[c] : GREY) : /^#[0-9a-f]{6}$/i.test(c) ? c : GREY; }
  /** Turns the hue of a colour by `deg` degrees (same maths as the core). */
  function turn(c, deg) {
    if (!deg) return c;
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2, h = 0, s = 0;
    if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; }
    var H = (((h * 60 + deg) % 360) + 360) % 360, k = (1 - Math.abs(2 * l - 1)) * s, x = k * (1 - Math.abs(((H / 60) % 2) - 1)), m = l - k / 2;
    var q = H < 60 ? [k, x, 0] : H < 120 ? [x, k, 0] : H < 180 ? [0, k, x] : H < 240 ? [0, x, k] : H < 300 ? [x, 0, k] : [k, 0, x];
    return q.map(function (v) { return Math.round((v + m) * 255); });
  }
  /** A table of STEPS colours (r, g, b, opacity) for the stops of a gradient, position 0..1. The colours are mixed with their opacity taken in, as the browsers do: a fade to "transparent" keeps its hue. */
  function lut(stops, skin) {
    var list = [], last = 0;
    stops.forEach(function (s) {
      var c = s.c || turn(rgb(tone(s.color, skin)), s.hue || 0), a = (s.a == null ? 100 : s.a) / 100;
      last = Math.max(last, (s.at == null ? 0 : s.at) / 100); // a stop never goes back before the one that comes first
      list.push({ p: last, c: [c[0] * a, c[1] * a, c[2] * a], a: a });
    });
    var out = new Float32Array(STEPS * 4), k = 0, end = list.length - 1;
    for (var i = 0; i < STEPS; i++) {
      var t = i / (STEPS - 1);
      while (k < end - 1 && t >= list[k + 1].p) k++;
      var p = list[k], q = list[k + 1];
      if (t <= list[0].p) q = p; else if (t >= list[end].p) p = q = list[end];
      var f = q.p > p.p ? Math.min(1, Math.max(0, (t - p.p) / (q.p - p.p))) : 0, a = p.a + (q.a - p.a) * f;
      for (var j = 0; j < 3; j++) out[i * 4 + j] = a > 0 ? (p.c[j] + (q.c[j] - p.c[j]) * f) / a : 0;
      out[i * 4 + 3] = a;
    }
    return out;
  }
  /** 1 when the point p (px of the page, the middle of a pixel) lies inside the first `th` px of its period `per`, else 0: a hard edge sampled at the middle of the pixel, as the browser does for the page. */
  function band(p, per, th) { return p - Math.floor(p / per) * per < th ? 1 : 0; }
  /** The fade of a pattern towards one side: full at that edge, gone at `span` % (soft) or cut there (hard). */
  function fade(l) {
    var side = l.side, span = (l.span || 40) / 100, hard = l.edge === "hard";
    if (!side || side === "full") return null;
    return function (x, y) {
      var p = side === "left" ? x / SW : side === "right" ? 1 - x / SW : side === "top" ? y / SH : 1 - y / SH;
      return hard ? (p <= span ? 1 : 0) : Math.max(0, 1 - p / span);
    };
  }
  function dir(angle) { var a = (angle || 0) * Math.PI / 180; return [Math.sin(a), -Math.cos(a)]; }
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6d2b79f5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /** What a picture layer needs from the browser: the size (px of the sheet) of its picture, from the natural size `nat` of a picture or the viewBox of a drawing. */
  function need(l, nat) {
    if (l.type === "svg") return l.fit === "tile" ? { w: Math.max(1, Math.round(l.tile * U)), h: Math.max(1, Math.round(l.tile * U * nat.h / nat.w)) } : { w: SW, h: SH };
    if (l.fit === "tile") return { w: Math.max(1, Math.round(nat.w * U)), h: Math.max(1, Math.round(nat.h * U)) };
    var s = (l.fit === "contain" ? Math.min : Math.max)(SW / nat.w, SH / nat.h);
    return { w: Math.max(1, Math.round(nat.w * s)), h: Math.max(1, Math.round(nat.h * s)) };
  }
  function viewBox(markup) { var m = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(markup); return m && +m[1] > 0 && +m[2] > 0 ? { w: +m[1], h: +m[2] } : { w: 1, h: 1 }; }
  /** The drawing of a layer at the size it is drawn: colour tokens replaced, the size written on the root. */
  function markup(l, skin, size) { return l.svg.replace(/\{(accent2?|bg|fg|muted|surface|line)\}/g, function (_, t) { return tone(t, skin); }).replace(/<svg\b/, '<svg width="' + size.w + '" height="' + size.h + '"'); }

  /** The decision for a stack: draw it ("layers", with the notes to say) or fall back to the plain colour ("plain", with the reason). info[i] = { ok, w, h }: the picture of layer i.
   *  A picture of another site, a drawing that cannot be used, a picture that does not load, or one under 1000 x 650 px (it would print soft): the plain colour.
   *  From 1000 x 650 to 1075 x 721 px it is drawn and said ("bg-limit"). A repeated tile or a drawing is never judged by its size. */
  function judge(layers, info) {
    var notes = [], plain = function (note) { return { mode: "plain", note: note, notes: [] }; };
    for (var i = 0; i < layers.length; i++) {
      var l = layers[i], f = info && info[i];
      if (l.type === "svg" && l.bad) return plain("bg-external");
      if (l.type !== "image") continue;
      if (l.external || !l.src) return plain("bg-external");
      if (!f || !f.ok) return plain("bg-load");
      if (l.fit === "tile" || /\.svg(\?|$)/i.test(l.src)) continue;
      if (f.w < 1000 || f.h < 650) return plain("bg-small");
      if (f.w < 1075 || f.h < 721) notes.push("bg-limit");
    }
    return { mode: "layers", note: null, notes: notes };
  }

  /** A radial gradient: ellipse of radii w x h rem centred at px, py % of the sheet, stops in % of the radius. Only the box that holds a visible colour is looked at. */
  function radial(px, py, w, h, table) {
    var cx = px * SW / 100, cy = py * SH / 100, rx = w * REM, ry = h * REM, last = STEPS - 1;
    var ev = function (x, y, o) {
      var i = Math.round(Math.min(1, Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry)) * (STEPS - 1)) * 4;
      o[0] = table[i]; o[1] = table[i + 1]; o[2] = table[i + 2]; return table[i + 3];
    };
    if (table[last * 4 + 3] === 0) { // clear at the end: nothing is drawn beyond the radius of the last stop that is not clear
      while (last > 0 && table[last * 4 + 3] === 0) last--;
      var f = (last + 1) / (STEPS - 1);
      ev.box = [Math.floor(cx - rx * f), Math.floor(cy - ry * f), Math.ceil(cx + rx * f), Math.ceil(cy + ry * f)];
    }
    return ev;
  }
  /** The function of a layer: ev(x, y, out), x and y in pixels of the sheet, gives the opacity (0..1) and puts the colour in out[0..2]; op: the opacity of the layer; box: where it draws. */
  function compile(l, skin, raster) {
    var op = (l.opacity == null ? 100 : l.opacity) / 100, mask = fade(l), ev = null, box = null, c;
    switch (l.type) {
      case "linear": {
        var h = l.height ? l.height * REM : SH, y0 = l.from === "bottom" ? SH - h : 0, d = dir(l.angle), len = Math.abs(SW * d[0]) + Math.abs(h * d[1]) || 1, table = lut(l.stops, skin);
        ev = function (x, y, o) {
          if (y < y0 || y >= y0 + h) return 0;
          var i = Math.round(Math.min(1, Math.max(0, 0.5 + ((x + 0.5 - SW / 2) * d[0] + (y + 0.5 - y0 - h / 2) * d[1]) / len)) * (STEPS - 1)) * 4;
          o[0] = table[i]; o[1] = table[i + 1]; o[2] = table[i + 2]; return table[i + 3];
        };
        box = [0, Math.max(0, Math.floor(y0)), SW, Math.min(SH, Math.ceil(y0 + h))];
        break;
      }
      case "radial": ev = radial(l.x, l.y, l.w, l.h, lut(l.stops, skin)); box = ev.box; break;
      case "spots": { // the same places, sizes and strengths as the page (same random series); the colours of the spots turn round the base colour
        var tune = rng(l.seed || 7), base = rgb(tone(l.color || "accent", skin)), list = [];
        for (var n = 0; n < (l.count || 2); n++) {
          var sx = Math.round(tune() * 100), sy = Math.round(tune() * 100), size = (l.size || 60) * (1 + (tune() * 2 - 1) * ((l.variance == null ? 20 : l.variance) / 100));
          var col = turn(base, Math.round((tune() * 2 - 1) * (l.hue || 0))), alpha = (l.intensity || 14) * (0.65 + 0.35 * tune());
          list.push(radial(sx, sy, Math.round(size), Math.round(size * 0.7), lut([{ c: col, at: 0, a: alpha }, { c: col, at: 70, a: 0 }])));
        }
        ev = function (x, y, o) { // the first spot lies on top: the others are put under it, the last one first
          var r = 0, g = 0, b = 0, a = 0, t = [0, 0, 0];
          for (var k = list.length - 1; k >= 0; k--) {
            var s = list[k](x, y, t);
            if (s > 0) { var m = s + a * (1 - s); r = (t[0] * s + r * a * (1 - s)) / m; g = (t[1] * s + g * a * (1 - s)) / m; b = (t[2] * s + b * a * (1 - s)) / m; a = m; }
          }
          o[0] = r; o[1] = g; o[2] = b; return a;
        };
        break;
      }
      case "stripes": {
        var sd = dir(l.angle), total = Math.abs(SW * sd[0]) + Math.abs(SH * sd[1]), ca = (l.a == null ? 100 : l.a) / 100;
        c = rgb(tone(l.color || "fg", skin));
        ev = function (x, y, o) { o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; return ca * band(((x + 0.5 - SW / 2) * sd[0] + (y + 0.5 - SH / 2) * sd[1] + total / 2) / U, l.pitch, l.thickness); };
        break;
      }
      case "grid": {
        var gap = l.gap || 48; c = rgb(tone(l.color || "fg", skin));
        ev = function (x, y, o) { o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; return band((y + 0.5) / U, gap, 1) || band((x + 0.5) / U, gap, 1); };
        break;
      }
      case "dots": {
        var g = (l.gap || 28) * U, r = (l.size || 2) * U, rows = l.stagger ? 2 : 1, cells = l.stagger ? [[0.5, 0.25], [0, 0.75], [1, 0.75]] : [[0.5, 0.5]];
        c = rgb(tone(l.color || "#ffffff", skin));
        ev = function (x, y, o) { // a dot is a full disc of r px with a soft edge of half a px of the page, one in each cell of the grid (a cell never draws outside itself)
          var qx = x + 0.5 - Math.floor((x + 0.5) / g) * g, qy = y + 0.5 - Math.floor((y + 0.5) / (g * rows)) * g * rows, best = 1e9;
          for (var k = 0; k < cells.length; k++) best = Math.min(best, Math.hypot(qx - cells[k][0] * g, qy - cells[k][1] * g * rows));
          o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; return Math.min(1, Math.max(0, (r + 0.5 * U - best) / (0.5 * U)));
        };
        break;
      }
      case "svg": case "image": {
        if (!raster) return null;
        var at = l.type === "svg" ? POS.center : POS[l.position] || POS.center, tile = l.fit === "tile", vb = l.type === "svg" ? viewBox(l.svg) : null;
        // a tile repeats at its exact size on the page (a fraction of a pixel of the sheet), centred like the page; a picture that is not a tile is placed whole
        var pw = !tile ? raster.w : vb ? l.tile * U : Math.round(raster.w / U) * U, ph = !tile ? raster.h : vb ? pw * vb.h / vb.w : Math.round(raster.h / U) * U;
        var ox = tile ? (SW - pw) * at[0] : Math.round((SW - pw) * at[0]), oy = tile ? (SH - ph) * at[1] : Math.round((SH - ph) * at[1]);
        ev = function (x, y, o) {
          var fx = x + 0.5 - ox, fy = y + 0.5 - oy;
          if (tile) { fx -= Math.floor(fx / pw) * pw; fy -= Math.floor(fy / ph) * ph; } else if (fx < 0 || fy < 0 || fx >= pw || fy >= ph) return 0;
          var p = (Math.min(raster.h - 1, Math.floor(fy * raster.h / ph)) * raster.w + Math.min(raster.w - 1, Math.floor(fx * raster.w / pw))) * 4, data = raster.data;
          o[0] = data[p]; o[1] = data[p + 1]; o[2] = data[p + 2]; return data[p + 3] / 255;
        };
        if (!tile) box = [Math.max(0, ox), Math.max(0, oy), Math.min(SW, ox + pw), Math.min(SH, oy + ph)];
        break;
      }
      default: return null;
    }
    return { ev: mask ? function (x, y, o) { var a = ev(x, y, o); return a > 0 ? a * mask(x + 0.5, y + 0.5) : 0; } : ev, op: op, box: box };
  }

  /** The pixels of the card: spec = { w, h, off, base, layers, skin, veil: { color, alpha } | null }; rasters[i] = { w, h, data } for the pictures. off: where the card starts on the sheet
   *  (0 with the bleed, 71 px without). Returns Uint8ClampedArray RGBA, opaque. */
  function render(spec, rasters) {
    var w = spec.w, h = spec.h, off = spec.off || 0, out = new Uint8ClampedArray(w * h * 4), b = rgb(tone(spec.base, null)), o = [0, 0, 0];
    for (var i = 0; i < out.length; i += 4) { out[i] = b[0]; out[i + 1] = b[1]; out[i + 2] = b[2]; out[i + 3] = 255; }
    (spec.layers || []).forEach(function (l, n) {
      var k = compile(l, spec.skin, rasters && rasters[n]);
      if (!k) return;
      var x0 = 0, y0 = 0, x1 = w, y1 = h;
      if (k.box) { x0 = Math.max(0, k.box[0] - off); y0 = Math.max(0, k.box[1] - off); x1 = Math.min(w, k.box[2] - off); y1 = Math.min(h, k.box[3] - off); }
      for (var y = y0; y < y1; y++) for (var x = x0; x < x1; x++) {
        var a = k.ev(x + off, y + off, o) * k.op;
        if (a > 0) { var p = (y * w + x) * 4; out[p] += (o[0] - out[p]) * a; out[p + 1] += (o[1] - out[p + 1]) * a; out[p + 2] += (o[2] - out[p + 2]) * a; }
      }
    });
    if (spec.veil) {
      var v = rgb(spec.veil.color), s = spec.veil.alpha / 100;
      for (var q = 0; q < out.length; q += 4) { out[q] += (v[0] - out[q]) * s; out[q + 1] += (v[1] - out[q + 1]) * s; out[q + 2] += (v[2] - out[q + 2]) * s; }
    }
    return out;
  }
  /** The same pixels with every colour rounded to a multiple of `step`: a picture with few colours weighs far less as a PNG (a photograph under a veil is full of tiny differences). */
  function quantize(data, step) {
    if (step < 2) return data;
    var out = new Uint8ClampedArray(data.length);
    for (var i = 0; i < out.length; i++) out[i] = i % 4 === 3 ? 255 : Math.round(data[i] / step) * step;
    return out;
  }
  /** What identifies the pixels of a stack (the same text, the same pixels). */
  function key(spec) { return JSON.stringify([spec.w, spec.h, spec.off, spec.base, spec.layers, spec.skin, spec.veil]); }
  var memo = { key: "", base: null, steps: {} };
  /** The ImageData of a stack at its step, computed once: the preview is redrawn at every key typed, the background does not change. */
  function image(spec, rasters) {
    var k = key(spec) + JSON.stringify((rasters || []).map(function (r) { return r && [r.w, r.h]; })), step = spec.step || 0;
    if (memo.key !== k) memo = { key: k, base: render(spec, rasters), steps: {} };
    return memo.steps[step] || (memo.steps[step] = new ImageData(quantize(memo.base, step), spec.w, spec.h));
  }

  // ───────── in the browser: the pictures a stack needs, and its weight ─────────
  function load(src) { return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = src; }); }
  /** Loads the pictures of the image layers (this site only: a picture of another origin would make the canvas unreadable): info[i] = { ok, w, h }, imgs[i] the picture. */
  async function pictures(layers) {
    var info = [], imgs = [];
    for (var i = 0; i < layers.length; i++) {
      var l = layers[i];
      if (l.type !== "image" || l.external || !/^\/(?!\/)/.test(l.src || "")) continue;
      var im = await load(l.src);
      imgs[i] = im; info[i] = im && im.naturalWidth > 0 ? { ok: true, w: im.naturalWidth, h: im.naturalHeight } : { ok: false, w: 0, h: 0 };
    }
    return { info: info, imgs: imgs };
  }
  /** The pictures of the layers drawn by the browser at the size they are used at: rasters[i] = { w, h, data }. A drawing gets the colours of the site and its size written on it. */
  async function rasters(layers, skin, imgs) {
    var out = [];
    for (var i = 0; i < layers.length; i++) {
      var l = layers[i], img = imgs[i];
      if (l.type !== "svg" && l.type !== "image") continue;
      var size = need(l, l.type === "svg" ? viewBox(l.svg) : { w: img && img.naturalWidth || 1, h: img && img.naturalHeight || 1 });
      if (l.type === "svg") img = await load("data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup(l, skin, size)));
      if (!img) continue;
      var cv = document.createElement("canvas"), g = cv.getContext("2d", { willReadFrequently: true });
      cv.width = size.w; cv.height = size.h; g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, size.w, size.h);
      out[i] = { w: size.w, h: size.h, data: g.getImageData(0, 0, size.w, size.h).data };
    }
    return out;
  }
  var LADDER = [0, 4, 8, 12, 16, 24, 32, 48, 64];
  /** The first step of the ladder at which the background alone makes a PNG of `budget` bytes or less (0: it is light already); the last one when none does. */
  async function fit(spec, rs, budget) {
    var cv = document.createElement("canvas"), g = cv.getContext("2d");
    cv.width = spec.w; cv.height = spec.h;
    for (var i = 0; i < LADDER.length; i++) {
      g.putImageData(image(Object.assign({}, spec, { step: LADDER[i] }), rs), 0, 0);
      var blob = await new Promise(function (ok) { cv.toBlob(ok, "image/png"); });
      if (blob && blob.size <= budget) return LADDER[i];
    }
    return LADDER[LADDER.length - 1];
  }
  /** The step after `step` on the ladder, or 0 when there is none. */
  function more(step) { var i = LADDER.indexOf(step); return i >= 0 && i < LADDER.length - 1 ? LADDER[i + 1] : 0; }

  var api = { SW: SW, SH: SH, U: U, LADDER: LADDER, load: load, need: need, viewBox: viewBox, markup: markup, judge: judge, render: render, quantize: quantize, key: key, tone: tone, image: image, pictures: pictures, rasters: rasters, fit: fit, more: more };
  globalThis.CardBackground = api;

  /** A family of the library of the core, loaded with FontFace: the files the server named (never a font a person sent), once each. fonts: [{ family, files: [{ weight, subset, url }] }].
   *  only: just the regular latin file (a thumbnail). A file that fails is left to the caller's own test of the family. */
  var faces = {}, EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
  function family(fonts, name, only) {
    var fam = fonts.filter(function (f) { return f.family.toLowerCase() === String(name).toLowerCase(); })[0];
    return Promise.all((fam ? fam.files : []).filter(function (f) { return !only || (f.weight === 400 && f.subset === "latin"); }).map(function (f) {
      if (!faces[f.url]) { // added in the order the server gives (latin, then latin-ext which only holds its own range): the later face wins for the signs it holds
        var face = new FontFace(fam.family, "url(" + f.url + ")", f.subset === "latin" ? { weight: String(f.weight) } : { weight: String(f.weight), unicodeRange: EXT });
        document.fonts.add(face);
        faces[f.url] = face.load().catch(function () { /* said by the caller's test */ });
      }
      return faces[f.url];
    }));
  }
  globalThis.CardFonts = { family: family };
  if (typeof module !== "undefined" && module.exports) { module.exports.background = api; module.exports.fonts = globalThis.CardFonts; }
})();
