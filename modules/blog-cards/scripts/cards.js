// Carousel cards: draws each card of the page in a 1080 × 1350 canvas, with the look of the site.
// The server wrote the cards (one cut per ceiling of words) in data-bc. This script reads the look on the probes (the 12 skin parts of the module, styled by
// the skin of the site), waits for the fonts of the site, measures the real text, keeps the first ceiling whose text fits at 46 px or more, and draws.
// Read from the skin: colours, fonts, letter spacing, capitals, background colour, background images and linear gradients (several layers),
// size, position and repetition of a background, a simple border, a rounded corner, one simple shadow. Not read: outline, several shadows, inset shadows,
// radial gradients, filters, animations (a card is a still image). Nothing leaves the browser; nothing is stored.
// For the downloads (export.js), the page carries the state of the drawing (data-bc-state: drawing, ready, failed) and the colours of the texts drawn,
// with the solid colour behind each (data-bc-pairs; a text on a picture or a gradient is not listed).
(() => {
  "use strict";
  const root = document.querySelector(".bc[data-bc]");
  if (!root) return;
  let D;
  try { D = JSON.parse(root.getAttribute("data-bc")); } catch { return; }
  const W = 1080, H = 1350, SAFE = 90, FLOOR = 46, BODY = 52, T = D.t || {};
  const $ = (id) => document.getElementById(id);
  const strip = $("bc-strip"), warnBox = $("bc-warn"), box = $("bc-closing"), status = $("bc-status");
  const say = (key, vars) => String(T[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));

  /* ───────── reading the look of the site ───────── */
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  /** Splits a CSS list at its top-level commas: "url(a), linear-gradient(red, blue)" → 2 items. */
  function topList(s) {
    const out = []; let depth = 0, cur = "";
    for (const ch of String(s || "")) {
      if (ch === "(") depth++; else if (ch === ")") depth--;
      if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  const RE_COLOR = /^(rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8}|[a-z]+)/i;
  /** One simple shadow: "rgba(0, 0, 0, 0.35) 14px 14px 0px 0px". Several shadows or an inset one: none (not drawn). */
  function shadowOf(s) {
    if (!s || s === "none") return null;
    const list = topList(s);
    if (list.length !== 1 || /\binset\b/.test(list[0])) return null;
    const c = RE_COLOR.exec(list[0]);
    const n = list[0].replace(c ? c[0] : "", "").trim().split(/\s+/).map(num);
    return { color: c ? c[0] : "rgba(0,0,0,.5)", x: n[0] || 0, y: n[1] || 0, blur: n[2] || 0, spread: n[3] || 0 };
  }
  const visible = (color) => !!color && color !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(color);
  const probes = new Map([...root.querySelectorAll(".bc-probes [data-skin-part]")].map((el) => [el.getAttribute("data-skin-part"), el]));
  function read(part) {
    const el = probes.get(part);
    if (!el) return null;
    const s = getComputedStyle(el);
    return {
      color: s.color, bg: s.backgroundColor, images: topList(s.backgroundImage).filter((x) => x !== "none"),
      sizes: topList(s.backgroundSize), positions: topList(s.backgroundPosition), repeats: topList(s.backgroundRepeat),
      family: s.fontFamily || "sans-serif", weight: s.fontWeight || "400", style: s.fontStyle || "normal",
      transform: s.textTransform, spacing: s.letterSpacing === "normal" ? "0px" : s.letterSpacing,
      bw: num(s.borderTopWidth), bs: s.borderTopStyle, bc: s.borderTopColor, radius: num(s.borderTopLeftRadius), shadow: shadowOf(s.boxShadow),
      w: num(s.width), h: num(s.height), pad: num(s.paddingLeft),
    };
  }
  const hasLook = (st) => !!st && (visible(st.bg) || st.images.length > 0 || (st.bw > 0 && st.bs !== "none") || !!st.shadow);

  /* ───────── pictures (same site only: a picture from another site would block the canvas) ───────── */
  const pictures = new Map();
  function picture(src) {
    let url;
    try { url = new URL(src, location.href); } catch { return Promise.resolve(null); }
    if (url.origin !== location.origin) return Promise.resolve(null);
    if (!pictures.has(url.href)) {
      pictures.set(url.href, new Promise((done) => {
        const img = new Image();
        const timer = setTimeout(() => done(null), 8000);
        img.onload = () => { clearTimeout(timer); done(img); };
        img.onerror = () => { clearTimeout(timer); done(null); };
        img.src = url.href;
      }));
    }
    return pictures.get(url.href);
  }
  const urlOf = (layer) => { const m = /^url\(\s*(["']?)(.*?)\1\s*\)$/.exec(layer); return m ? m[2] : null; };

  /* ───────── drawing a box: background layers, gradient, border, shadow ───────── */
  function gradientOf(g, layer, x, y, w, h) {
    const m = /^linear-gradient\((.*)\)$/s.exec(layer);
    if (!m) return null;
    const parts = topList(m[1]);
    let angle = 180;
    const first = parts[0];
    if (/^-?[\d.]+(deg|turn|rad|grad)$/.test(first)) {
      const v = parseFloat(first);
      angle = first.endsWith("turn") ? v * 360 : first.endsWith("rad") ? (v * 180) / Math.PI : first.endsWith("grad") ? v * 0.9 : v;
      parts.shift();
    } else if (/^to\s/.test(first)) {
      const d = first.slice(3);
      angle = ({ top: 0, right: 90, bottom: 180, left: 270, "top right": 45, "right top": 45, "bottom right": 135, "right bottom": 135, "bottom left": 225, "left bottom": 225, "top left": 315, "left top": 315 })[d] ?? 180;
      parts.shift();
    }
    const stops = parts.map((p) => { const c = RE_COLOR.exec(p); return { color: c ? c[0] : "transparent", at: /%\s*$/.test(p.replace(c ? c[0] : "", "")) ? num(p.replace(c ? c[0] : "", "")) / 100 : null }; });
    if (stops.length < 2) return null;
    const rad = (angle * Math.PI) / 180, dx = Math.sin(rad), dy = -Math.cos(rad), len = Math.abs(w * dx) + Math.abs(h * dy), cx = x + w / 2, cy = y + h / 2;
    const grad = g.createLinearGradient(cx - (dx * len) / 2, cy - (dy * len) / 2, cx + (dx * len) / 2, cy + (dy * len) / 2);
    stops.forEach((s, i) => { const at = s.at ?? i / (stops.length - 1); try { grad.addColorStop(Math.min(1, Math.max(0, at)), s.color); } catch { /* a colour the canvas does not know */ } });
    return grad;
  }
  function sizeOf(spec, img, w, h) {
    const iw = img.naturalWidth || 300, ih = img.naturalHeight || 150;
    const s = String(spec || "auto").trim();
    if (s === "cover" || s === "contain") { const k = (s === "cover" ? Math.max : Math.min)(w / iw, h / ih); return [iw * k, ih * k]; }
    const [a = "auto", b = "auto"] = s.split(/\s+/);
    const one = (v, full) => (v === "auto" ? null : v.endsWith("%") ? (num(v) / 100) * full : num(v));
    let x = one(a, w), y = one(b, h);
    if (x === null && y === null) return [iw, ih];
    if (x === null) x = (y * iw) / ih;
    if (y === null) y = (x * ih) / iw;
    return [x, y];
  }
  function placeOf(spec, free) { const v = String(spec || "0% 0%").trim().split(/\s+/); const one = (p, f) => (p.endsWith("%") ? (num(p) / 100) * f : num(p)); return [one(v[0] || "0%", free[0]), one(v[1] || v[0] || "0%", free[1])]; }
  async function drawLayers(g, st, x, y, w, h) {
    if (visible(st.bg)) { g.fillStyle = st.bg; g.fillRect(x, y, w, h); }
    for (let i = st.images.length - 1; i >= 0; i--) { // the first layer of a CSS list is on top: draw it last
      const layer = st.images[i];
      const grad = gradientOf(g, layer, x, y, w, h);
      if (grad) { g.fillStyle = grad; g.fillRect(x, y, w, h); continue; }
      const src = urlOf(layer);
      const img = src ? await picture(src) : null;
      if (!img) continue;
      const [iw, ih] = sizeOf(st.sizes[i] ?? st.sizes[0], img, w, h);
      if (!(iw > 0 && ih > 0)) continue;
      const [px, py] = placeOf(st.positions[i] ?? st.positions[0], [w - iw, h - ih]);
      const rep = String(st.repeats[i] ?? st.repeats[0] ?? "repeat");
      const rx = /^(repeat|repeat-x|round|space)/.test(rep) && rep !== "repeat-y" && !/^no-repeat/.test(rep), ry = rep === "repeat" || rep === "repeat-y" || rep === "round" || rep === "space" || /\s(repeat|round|space)$/.test(rep);
      const x0 = rx ? x + (((px % iw) + iw) % iw) - iw : x + px, y0 = ry ? y + (((py % ih) + ih) % ih) - ih : y + py;
      for (let yy = y0; yy < y + h; yy += ih) { for (let xx = x0; xx < x + w; xx += iw) { g.drawImage(img, xx, yy, iw, ih); if (!rx) break; } if (!ry) break; }
    }
  }
  const outline = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };
  function drawBorder(g, st, x, y, w, h) {
    if (!(st.bw > 0) || st.bs === "none" || st.bs === "hidden" || !visible(st.bc)) return;
    g.save(); g.strokeStyle = st.bc;
    const line = (inset, width) => { g.lineWidth = width; outline(g, x + inset, y + inset, w - 2 * inset, h - 2 * inset, st.radius - inset); g.stroke(); };
    if (st.bs === "double") { const t = st.bw / 3; line(t / 2, t); line(st.bw - t / 2, t); }
    else { if (st.bs === "dashed") g.setLineDash([st.bw * 3, st.bw * 2]); if (st.bs === "dotted") { g.setLineDash([0.1, st.bw * 2]); g.lineCap = "round"; } line(st.bw / 2, st.bw); }
    g.restore();
  }
  /** A box with its shadow, its background layers, its rounded corners and its border. */
  async function drawBox(g, st, x, y, w, h) {
    if (st.shadow) {
      g.save(); const s = st.shadow;
      g.shadowColor = s.color; g.shadowOffsetX = s.x; g.shadowOffsetY = s.y; g.shadowBlur = s.blur;
      g.fillStyle = visible(st.bg) ? st.bg : "#000"; outline(g, x - s.spread, y - s.spread, w + 2 * s.spread, h + 2 * s.spread, st.radius + s.spread); g.fill();
      g.restore();
    }
    g.save(); outline(g, x, y, w, h, st.radius); g.clip(); await drawLayers(g, st, x, y, w, h); g.restore();
    drawBorder(g, st, x, y, w, h);
  }

  /* ───────── text ───────── */
  const caseOf = (st, s) => (st.transform === "uppercase" ? s.toUpperCase() : st.transform === "lowercase" ? s.toLowerCase() : st.transform === "capitalize" ? s.replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : s);
  const fontOf = (st, size, weight) => `${st.style === "italic" ? "italic " : ""}${weight || st.weight} ${size}px ${st.family}`;
  function setFont(g, st, size, weight) { g.font = fontOf(st, size, weight); g.letterSpacing = st.spacing || "0px"; }
  /** Lines of a text in a width; a word longer than the line is cut where it must (like overflow-wrap: anywhere). */
  function wrap(g, text, width) {
    const lines = []; let cur = "";
    // French punctuation stays with its word: never a line that starts with "?", ":" or "»", nor one that ends with "«".
    const glued = text.replace(/[ \t\n]+([:;!?»”])/g, "\u00a0$1").replace(/([«“])[ \t\n]+/g, "$1\u00a0");
    for (const word of glued.split(/[ \t\n]+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (g.measureText(next).width <= width) { cur = next; continue; }
      if (cur) lines.push(cur);
      if (g.measureText(word).width <= width) { cur = word; continue; }
      let piece = "";
      for (const ch of word) { if (g.measureText(piece + ch).width > width && piece) { lines.push(piece); piece = ch; } else piece += ch; }
      cur = piece;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  /* ───────── the cards ───────── */
  let L; // the look, read once
  const LEAD = 1.3;
  /** The text blocks of a content card at a body size: [{ st, size, weight, lines, gap, indent, bullet }]. */
  function textBlocks(g, card, size, width) {
    const out = [];
    const add = (st, text, sz, extra = {}) => { setFont(g, st, sz, extra.weight); out.push({ st, size: sz, lines: wrap(g, caseOf(st, text), width - (extra.indent || 0)), gap: sz * 0.6, ...extra }); };
    if (card.heading) { add(L.title, card.heading, Math.round(size * 1.3)); out.push({ rule: true, gap: size * 0.7 }); }
    if (card.kind === "list") for (const item of card.items) add(L.text, item, size, { indent: size * 1.1, bullet: true });
    else if (card.kind === "quote") { add(L.quote, D.lang === "fr" ? `« ${card.text} »` : `“${card.text}”`, size); if (card.author) add(L.number, `— ${card.author}`, Math.max(FLOOR, size - 6)); }
    else for (const p of card.paragraphs || []) add(L.text, p, size);
    if (card.ending) add(L.number, card.ending, Math.max(FLOOR, size - 6));
    return out;
  }
  const heightOf = (blocks) => blocks.reduce((sum, b, i) => sum + (b.rule ? ruleH() : b.lines.length * b.size * LEAD) + (i < blocks.length - 1 ? b.gap : 0), 0);
  const ruleH = () => (hasLook(L.rule) ? Math.max(2, Math.min(40, (L.rule.h || 0) + 2 * (L.rule.bs === "none" ? 0 : L.rule.bw))) : 0);
  const frame = () => (hasLook(L.page) ? { x: 48, y: 48, w: W - 96, h: H - 96, inner: 96 } : { x: 0, y: 0, w: W, h: H, inner: SAFE });
  const ornamentH = () => (L.ornament.images.length && L.ornament.h > 0 ? Math.min(240, L.ornament.h) : 0);
  /* The page number "n/x" (x: every card, the last one included) in a plate drawn with the box of blog-cards.card-number, anchored bottom right (right edge
     W − inner, bottom H − inner): 160 × 72 unless the skin sets its size, 240 × 160 at most; padding 14 px at most; text 40 px, down to 32 px, centred.
     The plate grows up to 240 px when the number needs it. Drawn last: nothing covers it. Its zone is cut out of the corners; the text and the ornament stay above its band. */
  const FOLIO = { w: 160, h: 72, maxW: 240, maxH: 160, pad: 14, size: 40, min: 32 };
  const folioH = () => Math.min(FOLIO.maxH, Math.max(FOLIO.size + 8, L.number.h || FOLIO.h));
  const foot = () => folioH() + 32;
  function folio(g, n, total) {
    const f = frame(), text = caseOf(L.number, `${n}/${total}`), pad = Math.min(FOLIO.pad, Math.max(0, L.number.pad));
    let size = FOLIO.size, tw;
    for (; ; size -= 2) { setFont(g, L.number, size); tw = g.measureText(text).width; if (tw + 2 * pad <= FOLIO.maxW || size <= FOLIO.min) break; }
    const w = Math.min(FOLIO.maxW, Math.max(Math.min(FOLIO.maxW, L.number.w || FOLIO.w), tw + 2 * pad)), h = folioH();
    return { x: W - f.inner - w, y: H - f.inner - h, w, h, size, text };
  }
  async function drawFolio(g, z) {
    await drawBox(g, L.number, z.x, z.y, z.w, z.h);
    onPlate = true; setFont(g, L.number, z.size); g.fillStyle = L.number.color; g.textAlign = "center"; g.textBaseline = "alphabetic";
    g.fillText(z.text, z.x + z.w / 2, z.y + z.h / 2 + z.size * 0.35);
  }
  /** The text area of a content card: under the site name, above the ornament and the band of the page number. */
  const area = () => { const f = frame(), o = ornamentH(); return { x: f.inner, y: f.inner + 48 + 56, w: W - 2 * f.inner, h: H - 2 * f.inner - 48 - 56 - foot() - (o ? o + 32 : 0) }; };
  /** The largest body size from 52 down to 46 that fits the card, or null. */
  function fit(g, card) {
    const a = area();
    for (let s = BODY; s >= FLOOR; s -= 2) { const b = textBlocks(g, card, s, a.w); if (heightOf(b) <= a.h) return { size: s, blocks: b }; }
    return null;
  }

  async function background(g, z) {
    await drawBox(g, { ...L.card, radius: 0, shadow: null }, 0, 0, W, H);
    const f = frame();
    if (f.inner !== SAFE) await drawBox(g, L.page, f.x, f.y, f.w, f.h);
    if (L.corner.images.length) {
      const s = Math.min(200, L.corner.w || 96), c = { ...L.corner, bg: "transparent", bw: 0, shadow: null, radius: 0, sizes: ["100% 100%"], positions: ["0% 0%"], repeats: ["no-repeat"] };
      g.save(); g.beginPath(); g.rect(0, 0, W, H); g.rect(z.x, z.y, z.w, z.h); g.clip("evenodd"); // the zone of the page number stays free
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.save(); g.translate(sx > 0 ? f.x : f.x + f.w, sy > 0 ? f.y : f.y + f.h); g.scale(sx, sy); await drawLayers(g, c, 0, 0, s, s); g.restore(); }
      g.restore();
    }
    const o = ornamentH();
    if (o) { const w = Math.min(W - 2 * f.inner, L.ornament.w || W - 2 * f.inner); await drawBox(g, { ...L.ornament, shadow: null }, (W - w) / 2, H - f.inner - foot() - o, w, o); }
  }
  function drawLine(g, st, size, text, x, y, align, weight) { used.add(st); setFont(g, st, size, weight); g.fillStyle = st.color; g.textAlign = align || "left"; g.textBaseline = "alphabetic"; g.fillText(text, x, y); }
  function header(g) {
    const f = frame();
    if (D.site.name) drawLine(g, L.number, 40, caseOf(L.number, D.site.name), f.inner, f.inner + 40);
  }

  async function coverCard(g, warnings) {
    const f = frame(), x = f.inner, w = W - 2 * f.inner;
    let y = f.inner;
    const logo = D.site.logo ? await picture(D.site.logo) : null;
    if (logo) { const h = Math.min(96, L.logo.h || 72), lw = Math.min(w, (logo.naturalWidth || h) * (h / (logo.naturalHeight || h))); g.drawImage(logo, x, y, lw, h); y += h + 40; }
    else if (D.site.name) { drawLine(g, L.number, 40, caseOf(L.number, D.site.name), x, y + 40); y += 40 + 48; }
    // The picture gives room to a long title: 560 px high, down to 400 px, before the title gets smaller (104 px down to 72 px) and then cut.
    const title = caseOf(L.title, D.title || "");
    const room = (h) => H - f.inner - foot() - (y + h + 56); // keep the band of the page number at the bottom
    let imgH = 560, size = 104, lines = [];
    search: for (const h of [560, 480, 400]) {
      imgH = h;
      for (size = 104; size >= 72; size -= 8) { setFont(g, L.title, size); lines = wrap(g, title, w); if (lines.length * size * 1.15 <= room(h)) break search; }
    }
    if (size < 72) {
      size = 72; setFont(g, L.title, size); lines = wrap(g, title, w);
      const max = Math.max(1, Math.floor(room(imgH) / (size * 1.15)));
      if (lines.length > max) { lines = lines.slice(0, max); let last = lines[max - 1]; while (last && g.measureText(`${last}…`).width > w) last = last.replace(/\s*\S+$/, ""); lines[max - 1] = `${last}…`; warnings.add("title-cut"); }
    }
    const img = D.cover ? await picture(D.cover) : null;
    if (img) {
      if ((img.naturalWidth || 0) < 1080) warnings.add("image-small");
      const cov = L.cover;
      if (cov.shadow) await drawBox(g, { ...cov, images: [], bg: "#000", bw: 0 }, x, y, w, imgH);
      g.save(); outline(g, x, y, w, imgH, cov.radius); g.clip();
      const k = Math.max(w / img.naturalWidth, imgH / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
      g.drawImage(img, x + (w - iw) / 2, y + (imgH - ih) / 2, iw, ih); g.restore();
      drawBorder(g, cov, x, y, w, imgH);
    } else {
      await drawBox(g, { ...L.cta, shadow: null }, x, y, w, imgH);
      const name = caseOf(L.cta, D.site.name || "");
      setFont(g, L.cta, 72); const names = wrap(g, name, w - 80).slice(0, 3);
      names.forEach((ln, i) => drawLine(g, L.cta, 72, ln, x + w / 2, y + imgH / 2 + (i - (names.length - 1) / 2) * 72 * LEAD + 26, "center"));
    }
    y += imgH + 56;
    lines.forEach((ln, i) => drawLine(g, L.title, size, ln, x, y + size + i * size * 1.15));
  }

  async function contentCard(g, card, laid) {
    header(g);
    const a = area();
    const { blocks } = laid;
    let y = a.y + Math.max(0, (a.h - heightOf(blocks)) / 2);
    g.save(); g.beginPath(); g.rect(0, a.y, W, a.h); g.clip(); // a text that does not fit (warned) never covers the ornament
    for (const b of blocks) {
      if (b.rule) { const rw = Math.min(a.w, L.rule.w || 120); await drawBox(g, { ...L.rule, shadow: null }, a.x, y, rw, ruleH()); y += ruleH() + b.gap; continue; }
      used.add(b.st); setFont(g, b.st, b.size, b.weight); g.fillStyle = b.st.color; g.textAlign = "left"; g.textBaseline = "alphabetic";
      b.lines.forEach((ln, i) => {
        const base = y + b.size + i * b.size * LEAD - b.size * 0.15;
        if (b.bullet && i === 0) { g.save(); g.fillStyle = L.rule.bg && visible(L.rule.bg) ? L.rule.bg : b.st.color; g.beginPath(); g.arc(a.x + b.size * 0.3, base - b.size * 0.32, b.size * 0.14, 0, Math.PI * 2); g.fill(); g.restore(); }
        g.fillText(ln, a.x + (b.indent || 0), base);
      });
      y += b.lines.length * b.size * LEAD + b.gap;
    }
    g.restore();
  }

  async function closingCard(g) {
    header(g);
    const f = frame(), w = W - 2 * f.inner, c = D.closing;
    const parts = [];
    const textPart = (text) => { if (!text) return; setFont(g, L.text, 64); parts.push({ kind: "text", lines: wrap(g, caseOf(L.text, text), w), size: 64 }); };
    textPart(c.before);
    if (c.address) {
      let size = 72; const addr = caseOf(L.cta, c.address);
      for (; size > 40; size -= 4) { setFont(g, L.cta, size); if (g.measureText(addr).width <= w - 96) break; }
      setFont(g, L.cta, size);
      const lines = wrap(g, addr, w - 96);
      const bw = Math.min(w, Math.max(...lines.map((l) => g.measureText(l).width)) + 96);
      parts.push({ kind: "cta", lines, size, bw, bh: lines.length * size * 1.2 + 64 });
    }
    textPart(c.after);
    const gap = 56, height = parts.reduce((s, p) => s + (p.kind === "cta" ? p.bh : p.lines.length * p.size * LEAD), 0) + gap * Math.max(0, parts.length - 1);
    let y = Math.max(f.inner + 120, (H - height) / 2);
    for (const p of parts) {
      if (p.kind === "cta") {
        const bx = (W - p.bw) / 2;
        await drawBox(g, L.cta, bx, y, p.bw, p.bh);
        p.lines.forEach((ln, i) => drawLine(g, L.cta, p.size, ln, W / 2, y + 32 + p.size * 0.95 + i * p.size * 1.2, "center"));
        y += p.bh + gap;
      } else {
        p.lines.forEach((ln, i) => drawLine(g, L.text, p.size, ln, W / 2, y + p.size + i * p.size * LEAD - p.size * 0.15, "center"));
        y += p.lines.length * p.size * LEAD + gap;
      }
    }
  }

  const textOf = (card) => card.kind === "cover" ? D.title : card.kind === "cta" ? [D.closing.before, D.closing.address, D.closing.after].filter(Boolean).join(" ")
    : [card.heading, card.text, ...(card.paragraphs || []), ...(card.items || []), card.author, card.ending].filter(Boolean).join(" ");

  /** Picks the first ceiling of words whose text fits every card, and lays it out. */
  function choose(g) {
    for (const v of D.variants) {
      const laid = v.cards.map((c) => fit(g, c));
      if (laid.every(Boolean)) return { cards: v.cards, laid, overflow: false };
    }
    const last = D.variants[D.variants.length - 1];
    return { cards: last.cards, laid: last.cards.map((c) => fit(g, c) || { size: FLOOR, blocks: textBlocks(g, c, FLOOR, area().w) }), overflow: true };
  }

  async function fontsReady() {
    const fonts = [L.title, L.text, L.number, L.cta, L.quote].map((st) => fontOf(st, 52));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    try { await Promise.race([Promise.all(fonts.map((f) => document.fonts.load(f, "Aa"))), wait(3000)]); } catch { /* the check below says it */ }
    try { return fonts.every((f) => document.fonts.check(f, "Aa")); } catch { return true; }
  }

  /* ───────── the colours of the texts, for the contrast check of the downloads ───────── */
  let used = new Set(), onPlate = false; // the looks of the texts drawn by the last drawing; the page number drawn on its plate
  const norm = (() => { const n = document.createElement("canvas").getContext("2d"); return (c) => { n.fillStyle = "#000"; n.fillStyle = c; const a = n.fillStyle; n.fillStyle = "#fff"; n.fillStyle = c; return a === n.fillStyle ? a : String(c); }; })();
  const solid = (st) => (st.images.length ? null : st.bg);
  /* A translucent colour is laid on the solid colour under it (the card under the sheet, the surface under the button) before the check; with nothing solid under it, the check lays it on white. */
  const chan = (c) => { const h = /^#([0-9a-f]{6})$/i.exec(c); if (h) return [0, 2, 4].map((i) => parseInt(h[1].substr(i, 2), 16)).concat(1); const m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(c); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
  const over = (top, base) => { const t = top && chan(norm(top)), b = base && chan(norm(base)); return t && b && t[3] < 1 && b[3] === 1 ? "rgb(" + [0, 1, 2].map((i) => Math.round(t[i] * t[3] + b[i] * (1 - t[3]))).join(",") + ")" : top; };
  function pairsOf() {
    const sheet = hasLook(L.page) ? L.page : null;
    const surface = sheet && (sheet.images.length || visible(sheet.bg)) ? over(solid(sheet), solid(L.card)) : solid(L.card);
    const cta = L.cta.images.length ? null : visible(L.cta.bg) ? over(L.cta.bg, surface) : surface;
    const plate = L.number.images.length ? null : visible(L.number.bg) ? over(L.number.bg, surface) : surface; // the plate of the page number
    const out = [];
    for (const st of used) {
      const part = Object.keys(L).find((k) => L[k] === st), bg = st === L.cta ? cta : surface;
      if (part && bg) out.push({ part, fg: norm(st.color), bg: norm(bg) });
    }
    if (onPlate && plate && !out.some((p) => p.part === "number" && p.bg === norm(plate))) out.push({ part: "number", fg: norm(L.number.color), bg: norm(plate) });
    return out;
  }

  let chosen = null, failed = false, drawing = Promise.resolve();
  async function render() {
    const warnings = new Set(D.warnings.filter((c) => T[c]));
    if (D.coverOther) warnings.add("image-other");
    const scratch = document.createElement("canvas").getContext("2d");
    if (!chosen) chosen = choose(scratch);
    if (chosen.overflow) warnings.add("overflow");
    if (!L.fontsOk) warnings.add("fonts");
    used = new Set(); onPlate = false;
    const list = [{ kind: "cover" }, ...chosen.cards, ...(box && box.checked ? [{ kind: "cta" }] : [])];
    const items = [];
    for (let i = 0; i < list.length; i++) {
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const g = canvas.getContext("2d", { colorSpace: "srgb" });
      const z = folio(g, i + 1, list.length);
      await background(g, z);
      const card = list[i];
      if (card.kind === "cover") await coverCard(g, warnings);
      else if (card.kind === "cta") await closingCard(g);
      else await contentCard(g, card, chosen.laid[i - 1]);
      await drawFolio(g, z);
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", say("alt", { n: i + 1, total: list.length, text: textOf(card) }));
      const li = document.createElement("li"); li.appendChild(canvas); items.push(li);
    }
    strip.replaceChildren(...items);
    root.setAttribute("data-bc-pairs", JSON.stringify(pairsOf()));
    warnBox.replaceChildren(...[...new Set([...warnings].map((c) => T[c]).filter(Boolean))].map((text) => { const li = document.createElement("li"); li.textContent = text; return li; }));
  }
  const fail = () => { failed = true; root.setAttribute("data-bc-state", "failed"); status.hidden = false; status.textContent = say("failed"); };
  let pending = 0; // drawings asked for and not finished: the cards are "ready" only when none is left
  const redraw = () => {
    pending++; root.setAttribute("data-bc-state", "drawing");
    drawing = drawing.then(render).then(() => { if (--pending === 0 && !failed) { status.hidden = true; status.textContent = ""; root.setAttribute("data-bc-state", "ready"); } }, () => { pending--; fail(); });
    return drawing;
  };

  (async () => {
    const parts = ["blog-cards.card", "blog-cards.page", "blog-cards.card-title", "blog-cards.card-text", "blog-cards.card-number", "blog-cards.card-rule",
      "blog-cards.card-ornament", "blog-cards.card-corner", "blog-cards.card-cover", "blog-cards.card-cta", "blog-cards.card-logo", "blog-cards.card-quote"];
    L = Object.fromEntries(parts.map((p) => [p.replace(/^blog-cards\.(card-)?/, ""), read(p)]));
    if (Object.values(L).some((v) => !v)) throw new Error("probes");
    L.fontsOk = await fontsReady();
    await redraw();
    root.setAttribute("data-bc-ready", chosen ? String(chosen.cards.length) : "0");
    if (box) box.addEventListener("change", redraw);
  })().catch(fail);
})();
