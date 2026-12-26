/* Business cards: the drawing. Classic browser script, no import/export. Sets globalThis.CardRender (and module.exports under Node).
 * layout() is pure: it turns a recipe and what the page knows (colours, fonts, text measures, logo and QR sizes) into a list of drawing orders in pixels;
 * paint() runs those orders on a 2D canvas context. Nothing here reads the page: studio.js gathers the page's look and hands it over.
 * 600 dpi: 2150 x 1441 px with a 3 mm bleed (91 x 61 mm), 2008 x 1299 px without (85 x 55 mm). Safe zone: 5 mm inside the trimmed card. */
(function () {
  "use strict";

  var DPI = 600;
  var MM = DPI / 25.4;
  function mm(n) { return Math.round(n * MM); }
  var NAME_MM = { s: 6.2, m: 7.2, l: 8.4 }; // the size of the name; the other lines follow
  var LOGO_MM = { s: 8, m: 11, l: 14 };
  var QR_MM = 17;                            // the white square, quiet zone included
  var QUIET = 4;                             // modules of white around the QR code
  var SCALE = { s: 0.88, m: 1, l: 1.14 };
  var BAND_MM = 12;                          // height of the band of the "band" layout
  var CORNERS = ["tl", "tr", "bl", "br"];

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

  /** At most 10 colours for the palette: the colours of the skin and a lighter and a darker accent, then white and black. */
  function palette(skin) {
    var list = [skin.bg, skin.surface, skin.fg, skin.muted, skin.accent, skin.accent2, mix(skin.accent, "#ffffff", 0.4), mix(skin.accent, "#000000", 0.4), "#ffffff", "#000000"];
    var seen = {};
    return list.filter(function (c) { c = String(c).toLowerCase(); if (!/^#[0-9a-f]{6}$/.test(c) || seen[c]) return false; seen[c] = 1; return true; }).slice(0, 10).map(function (c) { return c.toLowerCase(); });
  }

  // ───────── layout ─────────
  function corner(pos, w, h, box) {
    return { x: pos.charAt(1) === "l" ? box.x0 : box.x1 - w, y: pos.charAt(0) === "t" ? box.y0 : box.y1 - h };
  }
  /** Where the logo goes when it wants the corner of the QR code: the same row, the other side first. */
  function freeCorner(want, taken) {
    if (want !== taken) return want;
    var row = want.charAt(0), side = want.charAt(1);
    var order = [row + (side === "l" ? "r" : "l"), (row === "t" ? "b" : "t") + side, (row === "t" ? "b" : "t") + (side === "l" ? "r" : "l")];
    return order[0];
  }

  function wrap(text, font, size, maxW, maxLines, measure) {
    var words = String(text).split(/\s+/).filter(Boolean), lines = [], cur = "";
    words.forEach(function (w) {
      var next = cur ? cur + " " + w : w;
      if (!cur || measure(font, size, next) <= maxW) cur = next; else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length > 1 && measure(font, size, last + "…") > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last.replace(/\s+$/, "") + "…";
    }
    return lines;
  }

  /**
   * recipe: the recipe of the card. env: { site: { name, address }, skin: { bg, surface, fg, muted, accent, accent2 }, fonts: { heading, text } (CSS font-family values already checked),
   * measure(font, sizePx, text) -> px, logo: { w, h } | null (natural size of the logo picture), qr: { modules } | null, side: "front" | "back" }.
   * Returns { w, h, bleed, ops, notes: [codes] }. ops: rect, grad, text, img (which: "logo" | "qr"), pill.
   */
  function layout(recipe, env) {
    var plan = build(recipe, env, false);
    // The logo and the QR code in two different rows leave little room for the text: then the logo joins the row of the QR code (the other side of it).
    return plan.fits || !plan.rows ? plan : build(recipe, env, true);
  }
  function build(recipe, env, compact) {
    var D = dims(recipe.print.bleed), ops = [], notes = [];
    var side = env.side === "back" ? "back" : "front";
    var c = recipe.colors, accent = c.accent, bg = c.bg;
    var trimX = D.bleed, trimY = D.bleed, trimR = D.bleed + mm(85), trimB = D.bleed + mm(55);
    var box = { x0: trimX + mm(5), y0: trimY + mm(5), x1: trimR - mm(5), y1: trimB - mm(5) };
    var fam = function (k) { return recipe.fonts[k] === "heading" ? env.fonts.heading : recipe.fonts[k] === "text" ? env.fonts.text : env.fonts.system; };
    var titleFont = fam("title"), textFont = fam("text");
    var scale = SCALE[recipe.fonts.size];
    var address = env.site.address || "";

    // ground
    if (side === "back") {
      ops.push({ k: "rect", x: 0, y: 0, w: D.w, h: D.h, fill: accent });
    } else {
      if (recipe.back === "gradient") ops.push({ k: "grad", x: 0, y: 0, w: D.w, h: D.h, from: bg, to: mix(bg, accent, 0.32) });
      else ops.push({ k: "rect", x: 0, y: 0, w: D.w, h: D.h, fill: bg });
      if (recipe.back === "band") ops.push({ k: "rect", x: 0, y: 0, w: D.w, h: trimY + mm(7), fill: accent });
    }
    var grounds = side === "back" ? [accent] : recipe.back === "gradient" ? [bg, mix(bg, accent, 0.32)] : [bg];
    if (side === "front" && recipe.back === "band") grounds = [bg]; // the text never sits on the stripe
    var ink = readable(grounds, c.fg);
    if (ink !== c.fg && side === "front") notes.push("contrast");

    // the logo and the QR code
    var wantQr = recipe.qr.on && env.qr;
    var logoOn = side === "back" ? true : recipe.logo.show;
    var logoH = side === "back" ? mm(16) : mm(LOGO_MM[recipe.logo.size]);
    var logoBox = null;
    if (logoOn) {
      if (env.logo && env.logo.w > 0 && env.logo.h > 0) logoBox = { w: Math.min(Math.round(logoH * env.logo.w / env.logo.h), mm(34)), h: logoH, image: true };
      else { var f = Math.round(logoH * 0.62); logoBox = { w: Math.min(env.measure(titleFont, f, env.site.name || ""), mm(60)), h: logoH, image: false, font: f }; if (env.site.name === undefined || env.site.name === "") logoBox = null; }
    }
    var bandTop = trimY + mm(55 - BAND_MM);
    var yBottom = recipe.template === "band" && side === "front" ? bandTop - mm(1.5) : box.y1;
    var qrPos = recipe.qr.pos, logoPos = recipe.logo.pos;
    if (side === "back") { logoPos = "tl"; qrPos = "br"; }
    else if (compact && wantQr && logoBox) logoPos = qrPos.charAt(0) + (qrPos.charAt(1) === "l" ? "r" : "l");
    var objects = [];
    if (wantQr) objects.push({ id: "qr", pos: qrPos, w: mm(QR_MM), h: mm(QR_MM) });
    if (logoBox) objects.push({ id: "logo", pos: wantQr ? freeCorner(logoPos, qrPos) : logoPos, w: logoBox.w, h: logoBox.h });
    objects.forEach(function (o) {
      var p = corner(o.pos, o.w, o.h, { x0: box.x0, y0: box.y0, x1: box.x1, y1: yBottom });
      if (side === "back" && o.id === "logo") { p.x = Math.round((D.w - o.w) / 2); p.y = Math.round(D.h / 2 - o.h / 2); }
      o.x = p.x; o.y = p.y;
      if (o.id === "qr") {
        ops.push({ k: "pill", x: o.x, y: o.y, w: o.w, h: o.h, fill: "#ffffff", r: mm(1.6) });
        var n = env.qr.modules, inner = Math.floor(o.w * n / (n + 2 * QUIET)), off = Math.floor((o.w - inner) / 2);
        ops.push({ k: "img", which: "qr", x: o.x + off, y: o.y + off, w: inner, h: inner });
      } else if (logoBox.image) ops.push({ k: "img", which: "logo", x: o.x, y: o.y, w: o.w, h: o.h });
      else ops.push({ k: "text", x: o.x, y: o.y + Math.round(o.h / 2), s: logoBox.font, font: titleFont, weight: 700, fill: readable(grounds.length && side === "front" ? grounds : [accent], side === "back" ? c.fg : ink), align: "left", base: "middle", text: env.site.name });
    });
    if (side === "back") return { w: D.w, h: D.h, bleed: D.bleed, ops: ops, notes: notes, fits: true };
    var top = box.y0, bottom = yBottom;
    var topRow = objects.filter(function (o) { return o.pos.charAt(0) === "t"; }), botRow = objects.filter(function (o) { return o.pos.charAt(0) === "b"; });
    if (topRow.length) top += Math.max.apply(null, topRow.map(function (o) { return o.h; })) + mm(2);
    if (botRow.length) bottom -= Math.max.apply(null, botRow.map(function (o) { return o.h; })) + mm(2);
    if (recipe.template === "band") ops.push({ k: "rect", x: 0, y: bandTop, w: D.w, h: D.h - bandTop, fill: accent });
    var bandInk = readable([accent], c.fg);

    // the text, from the largest size down until it fits
    var width = box.x1 - box.x0, available = bottom - top;
    var centered = recipe.template === "centered" || recipe.template === "poster";
    var ax = centered ? Math.round((box.x0 + box.x1) / 2) : box.x0, align = centered ? "center" : "left";
    var plan;
    for (var fit = 1; fit >= 0.5; fit -= 0.05) {
      plan = flow(fit);
      if (plan.height <= available || fit <= 0.52) break;
    }
    function flow(fit) {
      var s = scale * fit, name = Math.round(mm(NAME_MM[recipe.fonts.size] || 7.2) * fit), items = [], y = 0;
      var add = function (text, font, size, weight, lines, gap, color) {
        if (!text) return;
        wrap(text, font, size, width, lines, env.measure).forEach(function (line) { items.push({ y: y, text: line, font: font, size: size, weight: weight, color: color }); y += Math.round(size * 1.22); });
        y += gap;
      };
      if (recipe.template === "poster") {
        add(recipe.name, textFont, Math.round(mm(3.8) * s), 700, 1, 0, ink);
        add(recipe.role, textFont, Math.round(mm(3.3) * s), 400, 1, Math.round(mm(2) * s), ink);
        var big = Math.round(mm(7.4) * s);
        var lines = wrap(recipe.phrase, titleFont, big, width, 3, env.measure);
        var h = lines.length * Math.round(big * 1.18);
        var topH = y;
        var bot = address ? Math.round(mm(4.2) * s * 1.22) : 0;
        var mid = topH + Math.max(0, Math.round((available - topH - bot - h) / 2));
        lines.forEach(function (line, i) { items.push({ y: mid + i * Math.round(big * 1.18), text: line, font: titleFont, size: big, weight: 700, color: ink }); });
        if (address) items.push({ y: available - bot, text: address, font: titleFont, size: Math.round(mm(4.2) * s), weight: 700, color: ink });
        return { items: items, height: Math.max(topH + h + bot, 0) };
      }
      add(recipe.name, titleFont, Math.round(name * s), 700, 1, Math.round(mm(0.8) * s), ink);
      add(recipe.role, textFont, Math.round(mm(3.9) * s * fit), 400, 1, Math.round(mm(0.4) * s), ink);
      add(recipe.sub, textFont, Math.round(mm(3.3) * s * fit), 400, 1, Math.round(mm(2.2) * s), ink);
      add(recipe.phrase, textFont, Math.round(mm(3.9) * s * fit), 400, 2, 0, ink);
      var used = y, aSize = Math.round(mm(4.8) * s * fit), aH = address ? Math.round(aSize * 1.22) : 0;
      if (address && recipe.template !== "band") items.push({ y: Math.max(used + Math.round(mm(1.5) * s), available - aH), text: address, font: titleFont, size: aSize, weight: 700, color: ink });
      return { items: items, height: used + (address && recipe.template !== "band" ? aH + Math.round(mm(1.5) * s) : 0) };
    }
    plan.items.forEach(function (it) {
      ops.push({ k: "text", x: ax, y: top + it.y, s: it.size, font: it.font, weight: it.weight, fill: it.color, align: align, base: "top", text: it.text });
    });
    if (recipe.template === "band" && address) {
      var bs = Math.round(mm(4.8) * scale), bh = D.h - bandTop - D.bleed;
      ops.push({ k: "text", x: ax, y: bandTop + Math.round((bh - bs) / 2), s: bs, font: titleFont, weight: 700, fill: bandInk, align: align, base: "top", text: address });
    }
    return { w: D.w, h: D.h, bleed: D.bleed, ops: ops, notes: notes, fits: plan.height <= available, rows: !!(topRow.length && botRow.length) };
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
  /** Runs the orders on a 2D context. images: { logo, qr } (drawable pictures). */
  function paint(g, L, images) {
    g.save();
    L.ops.forEach(function (o) {
      if (o.k === "rect") { g.fillStyle = o.fill; g.fillRect(o.x, o.y, o.w, o.h); }
      else if (o.k === "grad") gradient(g, o);
      else if (o.k === "pill") { g.fillStyle = o.fill; roundRect(g, o.x, o.y, o.w, o.h, o.r); g.fill(); }
      else if (o.k === "img") { var im = images && images[o.which]; if (im) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(im, o.x, o.y, o.w, o.h); } }
      else if (o.k === "text") { g.font = o.weight + " " + o.s + "px " + o.font; g.fillStyle = o.fill; g.textAlign = o.align; g.textBaseline = o.base; g.fillText(o.text, o.x, o.y); }
    });
    g.restore();
  }

  var api = { DPI: DPI, mm: mm, dims: dims, layout: layout, paint: paint, palette: palette, readable: readable, ratio: ratio, mix: mix, QR_MM: QR_MM, QUIET: QUIET, CORNERS: CORNERS };
  globalThis.CardRender = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
