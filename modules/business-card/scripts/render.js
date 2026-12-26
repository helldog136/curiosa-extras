/* Business cards: the drawing. Classic browser script, no import/export. Sets globalThis.CardRender (and module.exports under Node).
 * layout() is pure: it turns a recipe and what the page knows (colours, fonts, text measures, logo and QR sizes) into a list of drawing orders in pixels;
 * paint() runs those orders on a 2D canvas context. Nothing here reads the page: studio.js gathers the page's look and hands it over.
 * 600 dpi: 2150 x 1441 px with a 3 mm bleed (91 x 61 mm), 2008 x 1299 px without (85 x 55 mm). Safe zone: 5 mm inside the trimmed card (the margin used is 6 mm).
 * Rules of the printer (tests/business-card-render.test.mjs): text 7 pt at least, 8 pt and weight 500 for a light text on a dark ZONE (luminance < 0.18), 9 pt for Cormorant; text and
 * accent that carries text 4.5:1; QR tile of 20 mm, code 15 mm at least up to 33 modules, a module is a whole number of pixels, the background never touches a module.
 * "My site": the background of the site (see pdf.js) is drawn under a veil that keeps the text and the accent readable on the worst pixel under it. */
(function () {
  "use strict";

  var DPI = 600, MM = DPI / 25.4, PT = DPI / 72;
  function mm(n) { return Math.round(n * MM); }
  var LOGO_MM = { s: 8, m: 11, l: 14 };
  var SCALE = { s: 0.88, m: 1, l: 1.14 };
  var TILE = 20, QUIET = 4, CODE_MIN = 15, MIN_MODULE_MM = 0.41; // QR: tile of 20 mm, code of 15 mm, a module of 0.41 mm is the smallest a phone reads
  var M = 6, GAP = 1, GAP_QR = 1.5, GAP_LOGO = 2, W = 85, H = 55, BAND_MM = 26; // GAP_QR, GAP_LOGO: the room (mm) between a text and the QR tile, and the logo, beside it
  var LINES = 3; // lines of the sentence at most, on every layout (a longer one is cut with "…" and said)
  var DARK = 0.18, VEIL_MIN = 4.8, VEIL_FROM = 55, VEIL_TO = 92; // 4.8 = 4.5 plus a margin
  var CORNERS = ["tl", "tr", "bl", "br"];
  /** The engine of the background of the site (second part of pdf.js); absent where it is not loaded: the card then keeps the look of version 1.1. */
  function backdrop() { return globalThis.CardBackground || (typeof require === "function" ? require("./pdf.js").background : null); }

  /** The 8 ready-made themes (background, text, one accent; every pair is checked by the tests) and the 3 font pairings (families of the library of the core). */
  var THEMES = [
    { id: "ivory", bg: "#f6f1e7", fg: "#1d1b18", accent: "#a8481f" }, { id: "ink", bg: "#14161f", fg: "#f2efe8", accent: "#e8a23b" },
    { id: "sage", bg: "#e8efe4", fg: "#18271e", accent: "#2f6b4c" }, { id: "ocean", bg: "#0e2a3c", fg: "#eaf3f7", accent: "#5fcde0" },
    { id: "plum", bg: "#2a1636", fg: "#f6eef9", accent: "#f08fe0" }, { id: "white", bg: "#ffffff", fg: "#111318", accent: "#2a52d6" },
    { id: "graphite", bg: "#23262b", fg: "#f4f4f2", accent: "#ff7a5c" }, { id: "rose", bg: "#fbe8ec", fg: "#2a1820", accent: "#a82253" }
  ];
  var PAIRS = {
    editorial: { heading: '"Cormorant Garamond", serif', text: "Inter, sans-serif" },
    clean: { heading: '"DM Sans", sans-serif', text: '"DM Sans", sans-serif' },
    poster: { heading: "Oswald, sans-serif", text: '"Work Sans", sans-serif' }
  };
  /** Where each layout puts the logo and the QR code when the card says "auto" ("tc": on the axis), and what it does with them. */
  var TPL = {
    classic: { logo: "tl", qr: "br", gap: 5 }, centered: { logo: "tc", qr: "br", gap: 2.5 },
    band: { logo: "tr", qr: "br", beside: true }, poster: { logo: "tr", qr: "br", beside: true }
  };

  /** Pixel size of the card: with or without the 3 mm bleed. */
  function dims(bleed) {
    var b = bleed ? mm(3) : 0;
    return { w: mm(85) + 2 * b, h: mm(55) + 2 * b, bleed: b, bleedMm: bleed ? 3 : 0 };
  }

  // ───────── colours ─────────
  function rgb(hex) { var v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
  function toHex(c) { return "#" + c.map(function (x) { return ("0" + Math.max(0, Math.min(255, Math.round(x))).toString(16)).slice(-2); }).join(""); }
  function mix(a, b, t) { var x = rgb(a), y = rgb(b); return toHex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * t; })); }
  function lum(hex) { return rgb(hex).map(function (x) { var s = x / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }).reduce(function (a, c, i) { return a + c * [0.2126, 0.7152, 0.0722][i]; }, 0); }
  function ratio(a, b) { var p = lum(a), q = lum(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); }
  /** The preferred colour when it reads (4.5:1) on EVERY background given, else black or white, whichever reads best on the worst of them. */
  function readable(backgrounds, preferred) {
    if (backgrounds.every(function (b) { return ratio(b, preferred) >= 4.5; })) return preferred;
    function worst(c) { return Math.min.apply(null, backgrounds.map(function (b) { return ratio(b, c); })); }
    return worst("#000000") >= worst("#ffffff") ? "#000000" : "#ffffff";
  }
  /** The veil of "the look of the site": the lowest opacity (55 to 92 %) for which every ink reads (4.8:1) on the WORST pixel under it, a pure white one AND a pure black one.
   *  null when none does: the card then falls back to the plain colour. Returns { alpha (percent), worst: smallest ratio met per ink [white, black] }. */
  function veil(veilHex, inks) {
    for (var a = VEIL_FROM; a <= VEIL_TO; a++) {
      var eff = ["#ffffff", "#000000"].map(function (w) { return mix(w, veilHex, a / 100); });
      var rs = inks.map(function (k) { return eff.map(function (e) { return ratio(k, e); }); });
      if (rs.every(function (p) { return p[0] >= VEIL_MIN && p[1] >= VEIL_MIN; })) return { alpha: a, ratios: rs };
    }
    return null;
  }

  /** At most 10 colours for the palette: the colours of the skin and a lighter and a darker accent, then white and black. */
  function palette(skin) {
    var list = [skin.bg, skin.surface, skin.fg, skin.muted, skin.accent, skin.accent2, mix(skin.accent, "#ffffff", 0.4), mix(skin.accent, "#000000", 0.4), "#ffffff", "#000000"];
    var seen = {};
    return list.filter(function (c) { c = String(c).toLowerCase(); if (!/^#[0-9a-f]{6}$/.test(c) || seen[c]) return false; seen[c] = 1; return true; }).slice(0, 10).map(function (c) { return c.toLowerCase(); });
  }

  /** The theme of a card of version 1.0 (it knows none): "site" while it wears the colours it was made with, else the ready-made theme it matches, else "custom". */
  function themeOf(recipe) {
    if (recipe.theme) return recipe.theme;
    var c = recipe.colors, hit = THEMES.filter(function (t) { return t.bg === c.bg && t.fg === c.fg && t.accent === c.accent; })[0];
    return c.bg === "#ffffff" && c.fg === "#111111" && c.accent === "#e8a23b" ? "site" : hit ? hit.id : "custom";
  }
  /** A recipe kept by version 1.0 lacks the keys of 1.1: the same blanks are filled everywhere (here and in the studio). */
  function normalize(r) {
    var o = JSON.parse(JSON.stringify(r));
    o.theme = o.theme || "custom"; o.fonts.pair = o.fonts.pair || "site"; o.logo.pos = o.logo.pos || "auto"; o.qr.pos = o.qr.pos || "auto";
    return o;
  }

  // ───────── QR code ─────────
  /** The module (in pixels) is a whole number: the code is exactly modules x pixels and sits in the middle of a tile of 20 mm. 4 modules of silence when the code is 15 mm
   *  or more that way, else 3 (25 and 29 modules). small: a module under 0.41 mm (41 modules: an address of about 107 characters or more with the lightest error correction): said to the person. */
  function qrGeom(n, tile) {
    tile = tile || mm(TILE);
    var m = Math.floor(tile / (n + 2 * QUIET));
    if (n * m < mm(CODE_MIN)) m = Math.floor(tile / (n + 6));
    m = Math.max(1, m);
    return { m: m, code: n * m, tile: tile, off: Math.floor((tile - n * m) / 2), quiet: (tile - n * m) / 2 / m, small: m * 25.4 / DPI < MIN_MODULE_MM };
  }
  /** Colours of the tile and of its modules: always a light tile under dark modules, whatever the card. */
  function qrColors(bg, ink) {
    if (lum(bg) < DARK) return { tile: ink, dark: readable([ink], bg) };
    return { tile: "#ffffff", dark: readable(["#ffffff"], ink) };
  }

  // ───────── layout ─────────
  function intersects(a, b) { return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1; }
  /** The rectangle (in mm from the trimmed corner) of an object of w x h at "tl", "tr", "bl", "br" or "tc" (on the axis). yIn: distance to the bottom edge. */
  function spot(pos, w, h, yIn) {
    var x = pos.charAt(1) === "c" ? (W - w) / 2 : pos.charAt(1) === "l" ? M : W - M - w, y = pos.charAt(0) === "t" ? M : H - (yIn || M) - h;
    return { x0: x, y0: y, x1: x + w, y1: y + h };
  }

  function wrapFlow(text, fn, maxLines) { // fn(lineIndex, text) -> true when this line fits: cuts words into lines; returns { lines, cut }
    var words = String(text).split(/\s+/).filter(Boolean), lines = [], cur = "";
    for (var k = 0; k < words.length; k++) {
      var next = cur ? cur + " " + words[k] : words[k];
      if (!cur || fn(lines.length, next)) cur = next;
      else { lines.push(cur); cur = words[k]; }
    }
    if (cur) lines.push(cur);
    var cut = lines.length > maxLines;
    if (cut) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/[\s.,;:!?]+$/, "") + "…"; }
    return { lines: lines, cut: cut };
  }

  /** recipe: the recipe of the card. env: { site: { name, address }, skin: { accent2 }, fonts: { heading, text, system } (CSS font-family values already checked),
   * measure(font, sizePx, text, weight) -> px, logo: { w, h } | null, qr: { modules } | null, side: "front" | "back", thumb: true (a flat ground) }.
   * Returns { w, h, bleed, ops, notes: [codes], fits }. ops: rect, grad, pill, text, img (which: "logo" | "qr", tint for the QR code).
   * notes: contrast (the text colour was corrected), qr-small (the QR code is too fine to scan), busy (the look of the site is too busy for a veil: plain colour). */
  function layout(recipe, env) {
    var r = normalize(recipe), D = dims(r.print.bleed), B = D.bleed, ops = [], notes = [];
    var side = env.side === "back" ? "back" : "front", c = r.colors, T = TPL[r.template] || TPL.classic;
    var fam = function (k) { return r.fonts[k] === "heading" ? env.fonts.heading : r.fonts[k] === "text" ? env.fonts.text : env.fonts.system; };
    var titleFont = fam("title"), textFont = fam("text"), scale = SCALE[r.fonts.size] || 1;
    var address = env.site.address || "";
    var tx = function (px) { return B + px; }; // from the trimmed corner to the picture
    var meas = function (font, size, text, weight, ls) { return env.measure(font, size, text, weight || 400) + (ls ? ls * size * Array.from(text).length : 0); };

    function qrOps(x, y, bg, ink) {
      var g = qrGeom(env.qr.modules), k = qrColors(bg, ink);
      ops.push({ k: "pill", x: tx(x), y: tx(y), w: g.tile, h: g.tile, fill: k.tile, r: mm(1) });
      ops.push({ k: "img", which: "qr", x: tx(x) + g.off, y: tx(y) + g.off, w: g.code, h: g.code, tint: k.dark });
      if (g.small) notes.push("qr-small");
    }
    var logoH = side === "back" ? mm(16) : mm(LOGO_MM[r.logo.size] || 8);
    function logoSize(font, color) { // { w, h, image, font } in pixels, or null
      if (side === "front" && !r.logo.show) return null;
      if (env.logo && env.logo.w > 0 && env.logo.h > 0) return { w: Math.min(Math.round(logoH * env.logo.w / env.logo.h), mm(34)), h: logoH, image: true };
      if (!env.site.name) return null;
      var f = Math.round(logoH * 0.62);
      return { w: Math.min(meas(font, f, env.site.name, 700), mm(60)), h: logoH, image: false, font: f };
    }
    function logoOp(box, x, y, font, fill) {
      if (box.image) ops.push({ k: "img", which: "logo", x: tx(x), y: tx(y), w: box.w, h: box.h });
      else ops.push({ k: "text", x: tx(x), y: tx(y) + Math.round(box.h / 2), s: box.font, font: font, weight: 700, fill: fill, align: "left", base: "middle", text: env.site.name });
    }

    // ── the back: the accent, the logo in the middle, the QR code in a corner
    if (side === "back") {
      ops.push({ k: "rect", x: 0, y: 0, w: D.w, h: D.h, fill: c.accent });
      var lb = logoSize(titleFont);
      if (lb) logoOp(lb, Math.round((mm(W) - lb.w) / 2), Math.round((mm(H) - lb.h) / 2), titleFont, readable([c.accent], c.fg));
      if (env.qr) { var q0 = spot("br", TILE, TILE); qrOps(mm(q0.x0), mm(q0.y0), c.accent, c.fg); }
      return { w: D.w, h: D.h, bleed: B, ops: ops, notes: notes, fits: true };
    }

    // ── the ground and the colour of the text
    var zones, ground = [], flat = function (fill) { return { k: "rect", x: 0, y: 0, w: D.w, h: D.h, fill: fill }; };
    if (r.back === "site") {
      var vl = env.thumb ? null : veil(c.bg, [c.fg, c.accent]), BG = backdrop(), bg = !env.thumb && BG && env.bg && env.bg.layers && env.bg.layers.length ? env.bg : null, jd = bg && BG.judge(bg.layers, bg.info);
      if (jd && jd.mode === "plain") { notes.push(jd.note); zones = [c.bg]; ground.push(flat(c.bg)); } // a picture that cannot be drawn: the plain colour, said
      else if (jd && vl) {
        // the background of the site under the veil; the worst pixel under the veil is a white one or a black one (both are checked by veil())
        zones = ["#ffffff", "#000000"].map(function (e) { return mix(e, c.bg, vl.alpha / 100); });
        var tokens = {}; ["bg", "fg", "accent", "accent2", "surface", "muted", "line"].forEach(function (k) { tokens[k] = env.skin && env.skin[k] || (k === "accent2" ? c.accent : c[k] || "#808080"); });
        ground.push({ k: "site", x: 0, y: 0, w: D.w, h: D.h, off: mm(3) - B, base: c.bg, layers: bg.layers, skin: tokens, veil: { color: c.bg, alpha: vl.alpha }, step: env.bgStep || 0, zones: zones });
        jd.notes.forEach(function (n) { notes.push(n); });
      } else if (vl && !jd) {
        var a = vl.alpha / 100, from = mix(c.accent, c.bg, a), to = mix(env.skin && env.skin.accent2 || c.accent, c.bg, a);
        zones = [from, to]; ground.push(from === to ? flat(from) : { k: "grad", x: 0, y: 0, w: D.w, h: D.h, from: from, to: to });
      } else { if (!env.thumb) notes.push("busy"); zones = [c.bg]; ground.push(flat(c.bg)); }
    } else if (r.back === "gradient") {
      zones = [c.bg, mix(c.bg, c.accent, 0.32)]; ground.push(env.thumb ? { k: "rect", x: 0, y: 0, w: D.w, h: D.h, fill: c.bg } : { k: "grad", x: 0, y: 0, w: D.w, h: D.h, from: zones[0], to: zones[1] });
    } else { zones = [c.bg]; ground.push({ k: "rect", x: 0, y: 0, w: D.w, h: D.h, fill: c.bg }); }
    if (r.back === "band" && r.template !== "band") ground.push({ k: "rect", x: 0, y: 0, w: D.w, h: B + mm(4.5), fill: c.accent }); // the stripe of a card of version 1.0
    ground.forEach(function (o) { ops.push(o); });
    var ink = readable(zones, c.fg);
    if (ink !== c.fg) notes.push("contrast");
    var aText = zones.every(function (z) { return ratio(z, c.accent) >= 4.5; }) ? c.accent : ink; // an accent that does not read is not used for text
    var zoneL = Math.min.apply(null, zones.map(lum));
    var low = function (color) { return lum(color) > zoneL && zoneL < DARK; };  // a light text on a dark zone
    var band = r.template === "band", bandTop = mm(H - BAND_MM), bandInk = null, bandDark = false;
    if (band) {
      ops.push({ k: "rect", x: 0, y: tx(bandTop), w: D.w, h: D.h - tx(bandTop), fill: c.accent });
      bandInk = readable([c.accent], ratio("#ffffff", c.accent) >= ratio(c.bg, c.accent) ? "#ffffff" : c.bg);
      bandDark = lum(bandInk) > lum(c.accent) && lum(c.accent) < DARK;
    }

    // ── the logo and the QR code: rectangles in mm from the trimmed corner
    var wantQr = !!(r.qr.on && env.qr), lbox = logoSize(titleFont), qrR = null, lgR = null;
    var qrPos = r.qr.pos === "auto" ? T.qr : r.qr.pos;
    if (wantQr) qrR = spot(qrPos, TILE, TILE, band && qrPos.charAt(0) === "b" ? 5 : M);
    if (lbox) {
      var lw = lbox.w / MM, lh = lbox.h / MM, lp = r.logo.pos === "auto" ? T.logo : r.logo.pos;
      var order = [lp].concat(CORNERS.filter(function (p) { return p !== lp; }).sort(function (p, q) { return (q.charAt(0) === lp.charAt(0)) - (p.charAt(0) === lp.charAt(0)); }));
      for (var i = 0; i < order.length; i++) { lgR = spot(order[i], lw, lh); if (!qrR || !intersects(lgR, { x0: qrR.x0 - GAP, y0: qrR.y0 - GAP, x1: qrR.x1 + GAP, y1: qrR.y1 + GAP })) break; }
      lp = order[i] || lp;
    }
    if (qrR) qrOps(mm(qrR.x0), mm(qrR.y0), c.bg, ink);
    if (lgR) logoOp(lbox, mm(lgR.x0), mm(lgR.y0), titleFont, band && mm(lgR.y1) > bandTop ? bandInk : aText);
    var cutArea = function (o, g) { return { x0: mm(o.x0 - g), y0: mm(o.y0 - g), x1: mm(o.x1 + g), y1: mm(o.y1 + g) }; };
    var obs = [], obsAddr = [], logoTop = lgR && lgR.y0 < H / 2, capY = 1e9; // obs: what the lines of the text go round; obsAddr: the same for the address line
    if (qrR) { obs.push(cutArea(qrR, GAP_QR)); obsAddr.push(cutArea(qrR, GAP_QR)); }
    var logoArea = lgR && cutArea(lgR, GAP_LOGO), wideLogo = lgR && lgR.x1 - lgR.x0 > 20;
    if (lgR) {
      obsAddr.push(logoArea);
      if (logoTop) { if (T.beside) obs.push(logoArea); } else if (!band) capY = logoArea.y0; // a logo at the foot: the text stops above it, the address goes beside it
    }

    // ── the text. Sizes in pt, whole pixels; a light text on a dark zone is 8 pt and weight 500 at least; Cormorant is 9 pt at least.
    var floorPt = function (font, dark) { return Math.max(7, dark ? 8 : 0, /cormorant/i.test(font) ? 9 : 0); };
    var sz = function (base, font, dark, fit, min) { return Math.round(Math.max(base * scale * (fit || 1), floorPt(font, dark), min || 0) * PT); };
    var wt = function (w, dark) { return dark ? Math.max(w, 500) : w; };
    var axisX = mm(W / 2), full = { l: mm(M), r: mm(W - M) };
    var centered = r.template === "centered";
    var topY = mm(M);
    if (lgR && logoTop && !T.beside) topY = Math.max(topY, mm(lgR.y1 + (T.gap || 3)));
    var bottomY = mm(H - M), aY = bottomY - Math.round(sz(7, textFont, low(ink)) * 1.22);
    var limit = Math.min(band ? bandTop - mm(GAP) : address ? aY - mm(GAP) : bottomY, capY - mm(GAP));
    var around = obs;
    function span(y, h, col, align) { // the room of a line [y, y + h]: the column cut by what is beside it; a centred line is cut the same on both sides of the axis
      var l = col.l, rr = col.r;
      around.forEach(function (o) { if (o.y1 > y && o.y0 < y + h) { if (o.x0 + o.x1 > l + rr) rr = Math.min(rr, o.x0); else l = Math.max(l, o.x1); } });
      if (align === "center") { var half = Math.min(axisX - l, rr - axisX); l = axisX - half; rr = axisX + half; }
      return { l: l, r: rr, w: rr - l };
    }
    function clear(y, h, col, align) { // moves the line under what blocks it when the room beside is too narrow
      var s = span(y, h, col, align);
      for (var n = 0; s.w < mm(20) && n < 3; n++) {
        var blocking = around.filter(function (o) { return o.y1 > y && o.y0 < y + h; }).map(function (o) { return o.y1; });
        if (!blocking.length) break;
        y = Math.min.apply(null, blocking); s = span(y, h, col, align);
      }
      return { y: y, s: s };
    }

    var items = [], over = false;
    function blocks(fit, lines, withSub, roleBelow) {
      var out = [], tcol = textFont;
      var nm = r.name, role = r.role, sub = withSub ? r.sub : "", phrase = r.phrase, titleDark = low(ink);
      var pad = function (v) { return Math.round(mm(v) * Math.min(1, fit + 0.2)); };
      if (r.template === "poster") {
        var soft = mix(ink, zones[0], 0.25);
        if (!zones.every(function (z) { return ratio(z, soft) >= 4.5; })) soft = ink; // a softer ink only where it still reads on every zone
        out.push({ id: "name", runs: [{ text: nm, weight: 700, color: ink }, { text: role && !roleBelow ? " · " + role : "", weight: wt(400, titleDark), color: soft }], caps: true, ls: 0.06, size: sz(7, textFont, titleDark), font: textFont, gap: pad(sub ? 1 : 3) });
        if (sub) out.push({ id: "sub", text: sub, size: sz(7, textFont, titleDark), font: textFont, weight: wt(400, titleDark), color: ink, gap: pad(3), lines: 1 });
        if (phrase) out.push({ id: "phrase", text: phrase, size: sz(19, titleFont, false, fit, 10), font: titleFont, weight: 700, color: aText, lh: 1.1, lines: Math.min(LINES, lines + 1), gap: roleBelow ? pad(2) : 0, shrink: true, min: wideLogo && logoTop ? Math.max(mm(15), logoArea.y1) : mm(15) });
        if (roleBelow && role) out.push({ id: "role", text: role, size: sz(7, textFont, titleDark), font: textFont, weight: wt(400, titleDark), color: soft, caps: true, ls: 0.06, lh: 1.25, lines: 1, gap: 0 });
        return out;
      }
      var accentRole = centered, ruleC = centered ? mix(zones[0], ink, 0.35) : aText;
      if (nm) out.push({ id: "name", text: nm, size: sz(15, titleFont, false, fit, 10), font: titleFont, weight: 700, color: ink, lh: 1.08, lines: 1, gap: pad(r.template === "classic" ? 2.4 : 1.6), shrink: true });
      if (r.template === "classic") out.push({ rule: true, w: mm(8), h: Math.max(5, Math.round(0.45 * MM / 4)), color: aText, gap: pad(2.4) });
      if (role) out.push({ id: "role", text: role, size: sz(7, tcol, titleDark), font: tcol, weight: 700, color: accentRole ? aText : ink, caps: true, ls: centered ? 0.14 : 0.06, lh: 1.25, lines: 1, gap: pad(centered ? 3 : 2) });
      if (sub) out.push({ id: "sub", text: sub, size: sz(7, tcol, titleDark), font: tcol, weight: wt(400, titleDark), color: ink, lh: 1.3, lines: 1, gap: pad(2) });
      if (centered) out.push({ rule: true, w: mm(10), h: Math.max(4, Math.round(0.3 * MM / 4)), color: ruleC, gap: pad(3), center: true });
      if (phrase) out.push({ id: "phrase", text: phrase, size: sz(7.5, tcol, titleDark), font: tcol, weight: wt(400, titleDark), color: ink, lh: 1.35, lines: lines, grow: true, gap: 0, maxW: mm(centered ? 31 : band ? 60 : 44) });
      return out;
    }
    function flow(list, col, align, last) {
      var y = topY, out = [], cutText = false, anyCut = false, lostRole = false, cuts = {};
      list.forEach(function (b) {
        if (b.rule) { var rw = b.w, rx = b.center ? axisX - Math.round(rw / 2) : col.l; out.push({ rect: true, x: rx, y: y, w: rw, h: b.h, color: b.color }); y += b.h + b.gap; return; }
        var lh = Math.round(b.size * (b.lh || 1.22)), start = y;
        if (b.min) y = Math.max(y, b.min);
        if (b.runs) {
          var text = (b.runs[0].text + b.runs[1].text), up = b.caps ? function (s) { return s.toLocaleUpperCase(); } : function (s) { return s; };
          var cl = clear(y, lh, col, "left"); y = cl.y;
          var w1 = meas(b.font, b.size, up(b.runs[0].text), 700, b.ls), w2 = b.runs[1].weight;
          var first = up(b.runs[0].text), second = up(b.runs[1].text);
          while (first.length > 1 && w1 + meas(b.font, b.size, second, w2, b.ls) > cl.s.w) { if (second) { second = ""; lostRole = true; } else { first = first.slice(0, -2) + "…"; anyCut = true; cuts.name = true; } w1 = meas(b.font, b.size, first, 700, b.ls); }
          out.push({ x: cl.s.l, y: y, text: first, size: b.size, font: b.font, weight: 700, color: b.runs[0].color, ls: b.ls });
          if (second) out.push({ x: cl.s.l + w1, y: y, text: second, size: b.size, font: b.font, weight: w2, color: b.runs[1].color, ls: b.ls });
          y += lh + b.gap; if (!text) y = start; return;
        }
        var txt = b.caps ? b.text.toLocaleUpperCase() : b.text, size = b.size, res;
        for (;;) {
          var yy = y, k = 0;
          res = wrapFlow(txt, function (idx, cand) { var s = clear(yy + idx * lh, lh, col, align).s; return meas(b.font, size, cand, b.weight, b.ls) <= Math.min(s.w, b.maxW || 1e9); }, b.lines || 1);
          var ok = !res.cut && res.lines.every(function (ln, idx) { return meas(b.font, size, ln, b.weight, b.ls) <= Math.min(clear(yy + idx * lh, lh, col, align).s.w, b.maxW || 1e9) + 1; });
          if (ok || !b.shrink || size <= Math.round(Math.max(floorPt(b.font, false), 10) * PT)) break;
          size = Math.round(size * 0.94); lh = Math.round(size * (b.lh || 1.22)); k++;
        }
        cutText = cutText || (res.cut && !!b.grow); anyCut = anyCut || res.cut; if (res.cut) cuts[b.id] = true;
        res.lines.forEach(function (ln, idx) {
          var cl = clear(y, lh, col, align); y = cl.y;
          while (ln.length > 1 && meas(b.font, size, ln, b.weight, b.ls) > Math.min(cl.s.w, b.maxW || 1e9)) { ln = ln.replace(/…$/, "").slice(0, -1).replace(/\s+$/, "") + "…"; anyCut = true; cuts[b.id] = true; }
          out.push({ x: align === "center" ? axisX : cl.s.l, y: y, text: ln, size: size, font: b.font, weight: b.weight, color: b.color, ls: b.ls, align: align === "center" ? "center" : "left" });
          y += lh;
        });
        y += b.gap;
      });
      return { items: out, cut: anyCut, cuts: cuts, lostRole: lostRole, bad: y - (list.length ? list[list.length - 1].gap || 0 : 0) > limit || (cutText && !last) };
    }
    var align = centered ? "center" : "left", plan = null, col = { l: full.l, r: full.r }, addrCut = false;
    if (!centered) obs.forEach(function (o) { if (o.x0 + o.x1 < 2 * axisX && o.y1 > topY && o.y0 < limit) col.l = Math.max(col.l, o.x1); }); // something on the left of the text: the whole text starts after it
    var tries = [[LINES - 1, 1], [LINES, 1], [1, 1]]; // lines of the sentence, with the subtitle; shrink the name before giving up a line; last: one line, no subtitle, cut with "…"
    function search(roleBelow) {
      var p = null;
      outer: for (var fit = 1; fit >= 0.6; fit -= 0.1) for (var t = 0; t < tries.length; t++) {
        p = flow(blocks(fit, tries[t][0], tries[t][1], roleBelow), col, align);
        if (!p.bad) break outer;
      }
      for (var q = LINES; p.bad && q >= 1; q--) p = flow(blocks(0.6, q, 0, roleBelow), col, align, true); // nothing fits whole: the sentence is cut with "…", on as many lines as there is room for
      return p;
    }
    plan = search(false);
    if (plan.lostRole && r.role) { var again = search(true); if (!again.bad || plan.bad) plan = again; } // no room for the role beside the name (a wide logo): it goes under the sentence, never lost
    over = plan.bad;
    plan.items.forEach(function (it) {
      if (it.rect) ops.push({ k: "rect", x: tx(it.x), y: tx(it.y), w: it.w, h: it.h, fill: it.color });
      else ops.push({ k: "text", x: tx(it.x) + (it.align === "center" && it.ls ? Math.round(it.ls * it.size / 2) : 0), y: tx(it.y), s: it.size, font: it.font, weight: it.weight, fill: it.color, align: it.align || "left", base: "top", ls: it.ls ? +(it.ls * it.size).toFixed(2) : 0, text: it.text });
    });

    // ── the address: the foot of the card, on the left (in the band of the "band" layout, light on the accent)
    if (address) {
      var adColor = band ? bandInk : r.template === "classic" ? aText : ink, adDark = band ? bandDark : low(adColor), size = sz(7, textFont, adDark), lh2 = Math.round(size * 1.22);
      around = obsAddr;
      var y2 = bottomY - lh2, s2 = span(y2, lh2, full, "left"), txt2 = address;
      while (size > Math.round(floorPt(textFont, adDark) * PT) && meas(textFont, size, txt2, 700) > s2.w) size -= 1;
      while (txt2.length > 2 && meas(textFont, size, txt2, 700) > s2.w) { txt2 = txt2.slice(0, -2) + "…"; addrCut = true; }
      ops.push({ k: "text", x: tx(s2.l), y: tx(bottomY - Math.round(size * 1.22)), s: size, font: textFont, weight: 700, fill: adColor, align: "left", base: "top", ls: 0, text: txt2 });
    }
    // "cut-phrase": the sentence was shortened (said under its field); "cut": another text was (name, role, subtitle, address)
    if (plan.cuts.phrase) notes.push("cut-phrase");
    if (addrCut || plan.cuts.name || plan.cuts.role || plan.cuts.sub) notes.push("cut");
    return { w: D.w, h: D.h, bleed: B, ops: ops, notes: notes, fits: !over };
  }

  // ───────── painting ─────────
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  /** The gradient from the top left corner to the bottom right one, pixel by pixel. A gradient of the canvas adds noise (dithering) to every pixel: the eye does not see it,
   *  but the PNG of the card then weighs 2 to 3 MB and the server refuses it. Same colours without the noise: less than 0.5 MB. Pixels are written as they are: under everything else. */
  function gradient(g, o) {
    var img = g.createImageData(o.w, o.h), d = img.data, a = rgb(o.from), b = rgb(o.to), len = o.w * o.w + o.h * o.h, i = 0;
    for (var y = 0; y < o.h; y++) for (var x = 0; x < o.w; x++, i += 4) {
      var t = ((x + 0.5) * o.w + (y + 0.5) * o.h) / len;
      d[i] = a[0] + (b[0] - a[0]) * t; d[i + 1] = a[1] + (b[1] - a[1]) * t; d[i + 2] = a[2] + (b[2] - a[2]) * t; d[i + 3] = 255; // a clamped array rounds by itself
    }
    g.putImageData(img, o.x, o.y);
  }
  /** The QR code of the site is black on nothing: it is redrawn in the colour of the tile's modules (a coat of colour kept only where the picture is). */
  function tinted(im, o) {
    var cv = document.createElement("canvas"); cv.width = o.w; cv.height = o.h;
    var k = cv.getContext("2d"); k.imageSmoothingEnabled = false; k.drawImage(im, 0, 0, o.w, o.h);
    k.globalCompositeOperation = "source-in"; k.fillStyle = o.tint; k.fillRect(0, 0, o.w, o.h);
    return cv;
  }
  /** Runs the orders on a 2D context. images: { logo, qr, rasters } (drawable pictures, and the pictures the background of the site needs). */
  function paint(g, L, images) {
    g.save();
    L.ops.forEach(function (o) {
      if (o.k === "rect") { g.fillStyle = o.fill; g.fillRect(o.x, o.y, o.w, o.h); }
      else if (o.k === "grad") gradient(g, o);
      else if (o.k === "site") g.putImageData(backdrop().image(o, images && images.rasters), o.x, o.y); // computed once for a stack, kept by background.js
      else if (o.k === "pill") { g.fillStyle = o.fill; roundRect(g, o.x, o.y, o.w, o.h, o.r); g.fill(); }
      else if (o.k === "img") { var im = images && images[o.which]; if (im) { g.imageSmoothingEnabled = o.which !== "qr"; g.imageSmoothingQuality = "high"; g.drawImage(o.tint ? tinted(im, o) : im, o.x, o.y, o.w, o.h); } }
      else if (o.k === "text") { g.font = o.weight + " " + o.s + "px " + o.font; g.fillStyle = o.fill; g.textAlign = o.align; g.textBaseline = o.base; if ("letterSpacing" in g) g.letterSpacing = (o.ls || 0) + "px"; g.fillText(o.text, o.x, o.y); }
    });
    if ("letterSpacing" in g) g.letterSpacing = "0px";
    g.restore();
  }
  /** The marks of the printer over the PREVIEW (never in the file): the bleed (3 mm outside the cut, tinted), the cut and the safe zone (5 mm inside, dashed). g: a 2D context the size of the card. */
  function guides(g, D, show) {
    var b = D.bleed, cut = { x: b, y: b, w: mm(85), h: mm(55) }, safe = { x: b + mm(5), y: b + mm(5), w: mm(75), h: mm(45) }, line = function (r, color, dash) {
      g.setLineDash(dash || []); g.lineWidth = 7; g.strokeStyle = "#ffffff"; g.strokeRect(r.x, r.y, r.w, r.h); g.lineWidth = 3; g.strokeStyle = color; g.strokeRect(r.x, r.y, r.w, r.h);
    };
    g.save(); g.clearRect(0, 0, D.w, D.h);
    if (show.bleed && b) { g.fillStyle = "rgba(214,0,110,0.3)"; g.beginPath(); g.rect(0, 0, D.w, D.h); g.rect(cut.x, cut.y, cut.w, cut.h); g.fill("evenodd"); }
    if (show.bleed || show.safe) line(b ? cut : { x: 2, y: 2, w: D.w - 4, h: D.h - 4 }, "#d6006e");
    if (show.safe) line(safe, "#0a6cff", [24, 14]);
    g.restore();
  }

  var api = { DPI: DPI, mm: mm, dims: dims, layout: layout, paint: paint, palette: palette, readable: readable, guides: guides, ratio: ratio, lum: lum, mix: mix, veil: veil, qrGeom: qrGeom, qrColors: qrColors, normalize: normalize, themeOf: themeOf,
    THEMES: THEMES, PAIRS: PAIRS, TPL: TPL, QR_MM: TILE, QUIET: QUIET, CORNERS: CORNERS, DARK: DARK };
  globalThis.CardRender = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
