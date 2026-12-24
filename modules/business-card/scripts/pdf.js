/* Business card PDF helpers. Classic browser script: no import/export.
 * Sets globalThis.CardPdf (and module.exports when loaded by Node).
 * build() writes a PDF 1.4 whose pages each hold one full-page RGB image.
 * Compression is injected, so the browser can use CompressionStream
 * and the tests can use zlib. */
(function () {
  "use strict";

  var MM_PER_IN = 25.4;
  var PT_PER_IN = 72;

  /** Millimetres to pixels, same rounding as the server. */
  function px(mm, dpi) {
    return Math.round((mm / MM_PER_IN) * dpi);
  }
  function pxPerMm(dpi) {
    return dpi / MM_PER_IN;
  }
  function pt(mm) {
    return (mm * PT_PER_IN) / MM_PER_IN;
  }
  function num(n) {
    return n.toFixed(3);
  }

  // Cross-realm check (a script run in a vm context sees foreign Uint8Arrays).
  function isBytes(v) {
    return Object.prototype.toString.call(v) === "[object Uint8Array]";
  }

  /* ------------------------------------------------------------ PNG: pHYs */

  var crcTable = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(b, start, end) {
    var c = 0xffffffff;
    for (var i = start; i < end; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function u32(b, o) {
    return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  }
  function put32(b, o, v) {
    b[o] = (v >>> 24) & 255;
    b[o + 1] = (v >>> 16) & 255;
    b[o + 2] = (v >>> 8) & 255;
    b[o + 3] = v & 255;
  }
  function tag(b, o) {
    return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  }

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
    var chunks = [];
    var pos = 8;
    while (pos < png.length) {
      if (png.length - pos < 12) throw new RangeError("truncated PNG");
      var len = u32(png, pos);
      if (len > png.length - pos - 12) throw new RangeError("truncated PNG");
      chunks.push({ type: tag(png, pos + 4), start: pos, end: pos + 12 + len });
      pos += 12 + len;
    }
    if (!chunks.length || chunks[0].type !== "IHDR") throw new TypeError("IHDR must come first");

    var ppm = Math.round(dpi / 0.0254);
    var phys = new Uint8Array(21); // length(4) type(4) data(9) crc(4)
    put32(phys, 0, 9);
    phys.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
    put32(phys, 8, ppm);
    put32(phys, 12, ppm);
    phys[16] = 1; // metre
    put32(phys, 17, crc32(phys, 4, 17));

    var kept = chunks.filter(function (c) {
      return c.type !== "pHYs";
    });
    var size = 8 + phys.length;
    kept.forEach(function (c) {
      size += c.end - c.start;
    });
    var out = new Uint8Array(size);
    out.set(png.subarray(0, 8), 0);
    var at = 8;
    kept.forEach(function (c, idx) {
      out.set(png.subarray(c.start, c.end), at);
      at += c.end - c.start;
      if (idx === 0) {
        out.set(phys, at);
        at += phys.length;
      }
    });
    return out;
  }

  /* -------------------------------------------------------------- contrast */

  function parseHex(hex) {
    var m = /^#([0-9a-fA-F]{6})$/.exec(typeof hex === "string" ? hex : "");
    if (!m) throw new TypeError("colour must be #RRGGBB");
    var v = parseInt(m[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function luminance(hex) {
    var c = parseHex(hex).map(function (x) {
      var s = x / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  /** WCAG 2.x contrast ratio, 1 to 21. */
  function contrastRatio(hexA, hexB) {
    var a = luminance(hexA);
    var b = luminance(hexB);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  /** preferredHex when it reads on bgHex (ratio >= 4.5), else the better of black and white. */
  function readableOn(bgHex, preferredHex) {
    luminance(bgHex); // throws on a bad background
    try {
      if (contrastRatio(bgHex, preferredHex) >= 4.5) return preferredHex;
    } catch (e) {
      /* unusable preference: fall through to black or white */
    }
    return contrastRatio(bgHex, "#000000") >= contrastRatio(bgHex, "#FFFFFF") ? "#000000" : "#FFFFFF";
  }

  /* -------------------------------------------------------------------- PDF */

  function ascii(s) {
    var b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
    return b;
  }
  function pad10(n) {
    var s = String(n);
    while (s.length < 10) s = "0" + s;
    return s;
  }

  /**
   * Build a PDF 1.4.
   * pages: [{ width, height, rgb }] with rgb = width*height*3 bytes (RGB, 8 bits, no alpha).
   * Each page is trim + 2 x bleed, and the image must match it at `dpi`.
   * deflate: (Uint8Array) => Uint8Array | Promise<Uint8Array> producing a zlib stream.
   */
  async function build(opts) {
    opts = opts || {};
    var pages = opts.pages;
    var dpi = opts.dpi === undefined ? 600 : opts.dpi;
    var trim = opts.trimMm || [85, 55];
    var bleed = opts.bleedMm === undefined ? 3 : opts.bleedMm;
    var deflate = opts.deflate;
    if (typeof deflate !== "function") throw new TypeError("deflate function required");
    if (!Array.isArray(pages) || pages.length === 0) throw new TypeError("pages required");
    if (!(dpi > 0) || !isFinite(dpi)) throw new RangeError("dpi must be positive");
    if (!Array.isArray(trim) || trim.length !== 2 || !(trim[0] > 0) || !(trim[1] > 0)) {
      throw new RangeError("trimMm must be [width, height] in mm");
    }
    if (!(bleed >= 0) || !isFinite(bleed)) throw new RangeError("bleedMm must be 0 or more");

    var wMm = trim[0] + 2 * bleed;
    var hMm = trim[1] + 2 * bleed;
    var mediaBox = "[0.000 0.000 " + num(pt(wMm)) + " " + num(pt(hMm)) + "]";
    var trimBox =
      "[" + num(pt(bleed)) + " " + num(pt(bleed)) + " " + num(pt(bleed + trim[0])) + " " + num(pt(bleed + trim[1])) + "]";
    var content = "q " + num(pt(wMm)) + " 0 0 " + num(pt(hMm)) + " 0 0 cm /Im0 Do Q";
    var expectW = px(wMm, dpi);
    var expectH = px(hMm, dpi);

    // Compress every page first: nothing is written if one page is wrong.
    var images = [];
    for (var i = 0; i < pages.length; i++) {
      var p = pages[i] || {};
      var w = p.width;
      var h = p.height;
      if (!(w > 0) || !(h > 0) || Math.floor(w) !== w || Math.floor(h) !== h) {
        throw new RangeError("page " + i + ": width and height must be positive integers");
      }
      if (w !== expectW || h !== expectH) {
        throw new RangeError("page " + i + ": expected " + expectW + "x" + expectH + " px at " + dpi + " dpi");
      }
      if (!isBytes(p.rgb) || p.rgb.length !== w * h * 3) {
        throw new TypeError("page " + i + ": rgb must be a Uint8Array of width*height*3 bytes");
      }
      var z = await deflate(p.rgb);
      if (!isBytes(z)) throw new TypeError("deflate must return a Uint8Array");
      images.push({ w: w, h: h, z: z });
    }

    // Objects: 1 Catalog, 2 Pages, 3 Info, then Page, Contents, Image for each page.
    var n = pages.length;
    var kids = [];
    for (var k = 0; k < n; k++) kids.push(4 + 3 * k + " 0 R");
    var parts = [];
    var offsets = [];
    var length = 0;
    function raw(bytes) {
      parts.push(bytes);
      length += bytes.length;
    }
    function text(s) {
      raw(ascii(s));
    }
    function obj(id, body, stream) {
      offsets[id] = length;
      if (!stream) {
        text(id + " 0 obj\n" + body + "\nendobj\n");
        return;
      }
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
      obj(
        base,
        "<< /Type /Page /Parent 2 0 R /MediaBox " + mediaBox + " /TrimBox " + trimBox + " /BleedBox " + mediaBox +
          " /Resources << /XObject << /Im0 " + (base + 2) + " 0 R >> >> /Contents " + (base + 1) + " 0 R >>"
      );
      obj(base + 1, "<< /Length " + content.length + " >>", ascii(content));
      obj(
        base + 2,
        "<< /Type /XObject /Subtype /Image /Width " + images[j].w + " /Height " + images[j].h +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length %LEN% >>",
        images[j].z
      );
    }

    var total = 4 + 3 * n; // object count including the free entry 0
    var xrefAt = length;
    var xref = "xref\n0 " + total + "\n0000000000 65535 f \n";
    for (var id = 1; id < total; id++) xref += pad10(offsets[id]) + " 00000 n \n";
    text(xref + "trailer\n<< /Size " + total + " /Root 1 0 R /Info 3 0 R >>\nstartxref\n" + xrefAt + "\n%%EOF\n");

    var out = new Uint8Array(length);
    var at = 0;
    for (var q = 0; q < parts.length; q++) {
      out.set(parts[q], at);
      at += parts[q].length;
    }
    return out;
  }

  /* -------------------------------------------- the PDF of a card, in a browser */
  // The ONE way a PDF is made from card PNGs: the studio (the author) and the public page (the visitor) both call it, so the same card gives the same bytes.

  /** The pixels of a PNG as { width, height, rgb } (alpha dropped). Browser only. */
  async function rgbOfPng(png) {
    var bmp = await createImageBitmap(new Blob([png], { type: "image/png" }));
    var c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    var g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    var px = g.getImageData(0, 0, c.width, c.height).data;
    var rgb = new Uint8Array(c.width * c.height * 3);
    for (var i = 0, j = 0; i < px.length; i += 4) {
      rgb[j++] = px[i];
      rgb[j++] = px[i + 1];
      rgb[j++] = px[i + 2];
    }
    return { width: c.width, height: c.height, rgb: rgb };
  }
  async function deflateInBrowser(bytes) {
    var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  /** True when this browser can make the PDF. */
  function canMakePdf() {
    return typeof CompressionStream === "function" && typeof createImageBitmap === "function";
  }
  /** A PDF from PNGs (Uint8Array each, 91 x 61 mm with bleed or 85 x 55 mm trimmed at 600 dpi): one page each. The bleed is read from the size of the first picture. */
  async function pdfFromPngs(pngs) {
    var pages = [];
    for (var i = 0; i < pngs.length; i++) pages.push(await rgbOfPng(pngs[i]));
    var bleed = pages[0].width === px(91, 600) ? 3 : 0;
    return build({ pages: pages, dpi: 600, trimMm: [85, 55], bleedMm: bleed, deflate: deflateInBrowser });
  }

  var api = {
    build: build,
    pdfFromPngs: pdfFromPngs,
    canMakePdf: canMakePdf,
    withPhys: withPhys,
    contrastRatio: contrastRatio,
    readableOn: readableOn,
    px: px,
    pxPerMm: pxPerMm,
  };
  globalThis.CardPdf = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
