/* Business cards: the studio. Classic browser script, no import/export. Needs pdf.js and render.js (loaded before it).
 * One screen: the preview (large, sticky), three pickers with thumbnails (layout, theme, fonts), three text fields, ONE main button (Download the card), Save as a quiet button,
 * and everything else folded under "More options". The interface is built from ONE description of data (START, MORE), exported for the tests
 * (globalThis.CardStudio, module.exports under Node). The key of the studio comes in the address fragment (#t=...&c=...): it is read once, removed from the address bar,
 * and kept in memory only. */
(function () {
  "use strict";

  var SIZE = ["s", "m", "l"], POS = ["auto", "tl", "tr", "bl", "br"], FONT = ["heading", "text", "system"];
  var BUDGET = { textFields: 3, fieldsPerSection: 5, chipsPerGroup: 10 };

  /** What the person sees at the start: three texts, three pickers (thumbnails), the main button and Save. Everything else is folded under "More options". */
  var START = {
    fields: ["name", "role", "phrase"],
    pickers: [{ key: "template", options: ["classic", "centered", "band", "poster"] }, { key: "theme", options: ["site", "ivory", "ink", "sage", "ocean", "plum", "white", "graphite", "rose"] }, { key: "fonts.pair", options: ["site", "editorial", "clean", "poster"] }],
    primary: "download", secondary: "save", more: "more"
  };

  /** The folded sections of "More options". A field: key (path in the recipe), type text | choice | palette | bool, options (the closed list the server accepts too). */
  var MORE = [
    { id: "text", fields: [{ key: "sub", type: "text" }, { key: "fonts.size", type: "choice", options: SIZE }, { key: "fonts.title", type: "choice", options: FONT }, { key: "fonts.text", type: "choice", options: FONT }] },
    { id: "colors", fields: [{ key: "colors", type: "palette", roles: ["bg", "fg", "accent"], max: 10 }] },
    { id: "logo", fields: [{ key: "logo.show", type: "bool" }, { key: "logo.size", type: "choice", options: SIZE }, { key: "logo.pos", type: "choice", options: POS }] },
    { id: "qr", fields: [{ key: "qr.on", type: "bool" }, { key: "qr.pos", type: "choice", options: POS }] },
    { id: "back", fields: [{ key: "back", type: "choice", options: ["plain", "gradient", "band"] }] },
    { id: "print", fields: [{ key: "print.sides", type: "choice", options: ["front", "both"] }, { key: "print.bleed", type: "bool" }, { key: "print.format", type: "choice", options: ["pdf", "png"] }] }
  ];

  function getPath(o, path) { return path.split(".").reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function setPath(o, path, v) { var p = path.split("."), last = p.pop(), t = p.reduce(function (a, k) { return a[k]; }, o); t[last] = v; }

  // ───────── the PNG a canvas gives: only the chunks the server accepts ─────────
  var KEEP = { IHDR: 1, pHYs: 1, IDAT: 1, IEND: 1 };
  function onlyKnownChunks(png) {
    var out = [png.subarray(0, 8)], pos = 8;
    while (pos + 12 <= png.length) {
      var len = ((png[pos] << 24) | (png[pos + 1] << 16) | (png[pos + 2] << 8) | png[pos + 3]) >>> 0;
      var type = String.fromCharCode(png[pos + 4], png[pos + 5], png[pos + 6], png[pos + 7]);
      if (KEEP[type]) out.push(png.subarray(pos, pos + 12 + len));
      pos += 12 + len;
    }
    var n = out.reduce(function (a, p) { return a + p.length; }, 0), res = new Uint8Array(n), at = 0;
    out.forEach(function (p) { res.set(p, at); at += p.length; });
    return res;
  }

  /** The recipe of a card kept by version 1.0 knows nothing of themes: it is the "site" theme while it still wears the colours it was made with, else the theme it matches, else free colours. */
  function themeOf(recipe, themes) {
    if (recipe.theme) return recipe.theme;
    var c = recipe.colors;
    if (c.bg === "#ffffff" && c.fg === "#111111" && c.accent === "#e8a23b") return "site";
    var hit = themes.filter(function (t) { return t.bg === c.bg && t.fg === c.fg && t.accent === c.accent; })[0];
    return hit ? hit.id : "custom";
  }

  var api = { START: START, MORE: MORE, BUDGET: BUDGET, getPath: getPath, setPath: setPath, onlyKnownChunks: onlyKnownChunks, themeOf: themeOf };
  globalThis.CardStudio = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined" || !document.getElementById("card-studio")) return;

  // ═════════════════ the studio in the browser ═════════════════
  var R = globalThis.CardRender, root = document.getElementById("card-studio");
  var T = {}; try { T = JSON.parse(root.getAttribute("data-t") || "{}"); } catch (e) { T = {}; }
  var LANG = root.getAttribute("data-lang") || "en", ROUTES = root.getAttribute("data-routes") || "";
  function t(key, vars) { var s = T[key] != null ? T[key] : key; Object.keys(vars || {}).forEach(function (k) { s = s.split("{" + k + "}").join(vars[k]); }); return s; }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === "text") n.textContent = attrs[k]; else if (attrs[k] === true) n.setAttribute(k, ""); else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  var boot = document.getElementById("cs-boot");
  function stop(key) { boot.textContent = t(key); boot.className = "cs-status cs-bad"; }

  // The key: read once from the fragment, then taken off the address bar. It lives in this variable only.
  var frag = new URLSearchParams((location.hash || "").replace(/^#/, ""));
  var KEY = frag.get("t") || "", CARD = frag.get("c") || "";
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* the key stays in memory anyway */ }
  if (!/^[0-9a-f]{32}$/.test(KEY) || !CARD) { stop("studio.m.noKey"); return; }

  var state = { recipe: null, site: null, qr: null, logo: null, view: "front", busy: false, fontsReplaced: [], notes: {}, fresh: false };
  var els = {}, syncs = [];

  function api2(path, init) {
    init = init || {};
    init.headers = Object.assign({ "X-Card-Token": KEY }, init.headers || {});
    init.cache = "no-store"; init.credentials = "omit"; init.referrerPolicy = "no-referrer";
    return fetch(ROUTES + "/" + path + (path.indexOf("?") < 0 ? "?" : "&") + "c=" + encodeURIComponent(CARD), init);
  }
  var FAIL = { "recipe-size": "studio.m.imageSize", "image-size": "studio.m.imageSize", "image-invalid": "studio.m.imageInvalid", "image-dimensions": "studio.m.imageInvalid", quota: "studio.m.quota", busy: "studio.m.busy", "key-tired": "studio.m.tired", "slow-down": "studio.m.slow", denied: "studio.m.expired" };
  function failText(body) {
    if (body && body.error === "recipe") return t("studio.m.recipe", { field: body.field || "" });
    return t(FAIL[body && body.error] || "studio.m.network");
  }
  function say(text, bad) { els.status.textContent = text || ""; els.status.className = "cs-status" + (bad ? " cs-bad" : ""); if (bad) els.status.scrollIntoView({ block: "nearest" }); } // an error comes into view, above the bar (scroll-margin)

  // ───────── what the page looks like ─────────
  var colorProbe = document.createElement("canvas").getContext("2d");
  function color(v, fallback) { try { colorProbe.fillStyle = "#000000"; colorProbe.fillStyle = String(v).trim(); var c = colorProbe.fillStyle; return /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : fallback; } catch (e) { return fallback; } }
  function skin() {
    var cs = getComputedStyle(document.documentElement), bs = getComputedStyle(document.body), vb = function (n, d) { var x = cs.getPropertyValue(n) || bs.getPropertyValue(n); return x ? color(x, d) : d; };
    var accent = vb("--v-accent", "#e8a23b");
    return { bg: vb("--v-bg", "#ffffff"), surface: vb("--v-surface", "#f4f4f5"), fg: vb("--v-fg", "#111111"), muted: vb("--v-muted", "#666666"), accent: accent, accent2: vb("--v-accent2", accent) };
  }
  function siteStacks() {
    var cs = getComputedStyle(document.body), text = (cs.getPropertyValue("--v-font") || cs.fontFamily || "sans-serif").trim();
    return { heading: (cs.getPropertyValue("--sk-font-heading") || "").trim() || text, text: text };
  }
  function stacksFor(recipe) { var p = recipe.fonts.pair, s = p && p !== "site" && R.PAIRS[p] ? R.PAIRS[p] : siteStacks(); return { heading: s.heading, text: s.text, system: "system-ui, sans-serif" }; }
  function firstFamily(stack) { var m = /^\s*(?:"([^"]+)"|'([^']+)'|([^,]+))/.exec(stack); return m ? (m[1] || m[2] || m[3] || "").trim() : ""; }
  var GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|emoji|math)$/i;
  var meas = document.createElement("canvas").getContext("2d");
  function width(font, size, text, weight) { meas.font = (weight || 400) + " " + size + "px " + font; return meas.measureText(text).width; }
  /** True when the first family of the stack is really there: loaded as a web font, or installed (a text in it is not as wide as the same text in two other fonts). */
  function haveFamily(stack) {
    var f = firstFamily(stack);
    if (!f || GENERIC.test(f)) return true;
    var sample = "mmmmmmmmmmlli WWW 0123", q = '"' + f.replace(/"/g, "") + '"';
    var probe = function (fallback) { return width(q + ", " + fallback, 72, sample) !== width(fallback, 72, sample); };
    return probe("monospace") || probe("serif");
  }
  /** The stacks to draw with; a family that is not there (not loaded by the site, not installed) is replaced by the system font, and said. */
  async function ensureFonts(recipe) {
    var stacks = stacksFor(recipe), used = [], replaced = [], out = { heading: stacks.heading, text: stacks.text, system: stacks.system };
    ["title", "text"].forEach(function (k) { var kind = recipe.fonts[k]; if (kind !== "system" && used.indexOf(kind) < 0) used.push(kind); });
    for (var i = 0; i < used.length; i++) {
      var stack = stacks[used[i]], fam = firstFamily(stack);
      try { if (document.fonts && fam && !GENERIC.test(fam)) await Promise.all([document.fonts.load('400 40px "' + fam + '"'), document.fonts.load('700 40px "' + fam + '"')]); } catch (e) { /* judged just below */ }
      if (!haveFamily(stack)) { replaced.push(fam); out[used[i]] = "system-ui, sans-serif"; }
    }
    state.fontsReplaced = replaced;
    return out;
  }
  function loadImage(src) { return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = src; }); }
  async function loadAssets() {
    var s = state.site;
    state.logo = s.logo ? await loadImage(s.logo) : null;
    state.qr = null;
    if (s.qrSvg) {
      var m = /viewBox="0 0 (\d+) \d+"/.exec(s.qrSvg);
      var im = await loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(s.qrSvg));
      if (im && m) state.qr = { img: im, modules: Number(m[1]) };
    }
  }

  // ───────── drawing, PNG, PDF ─────────
  function envFor(side, fonts, extra) {
    return Object.assign({ site: { name: state.site.name, address: state.site.address }, skin: skin(), fonts: fonts, side: side, measure: width,
      logo: state.logo ? { w: state.logo.naturalWidth, h: state.logo.naturalHeight } : null, qr: state.qr ? { modules: state.qr.modules } : null }, extra || {});
  }
  async function drawSide(recipe, side, canvas) {
    var fonts = await ensureFonts(recipe), D = R.dims(recipe.print.bleed);
    canvas.width = D.w; canvas.height = D.h;
    var L = R.layout(recipe, envFor(side, fonts));
    R.paint(canvas.getContext("2d"), L, { logo: state.logo, qr: state.qr && state.qr.img });
    return L;
  }
  function blobOf(canvas) { return new Promise(function (ok, no) { canvas.toBlob(function (b) { b ? ok(b) : no(new Error("png")); }, "image/png"); }); }
  async function pngOf(recipe, side) {
    var canvas = document.createElement("canvas");
    await drawSide(recipe, side, canvas);
    var bytes = new Uint8Array(await (await blobOf(canvas)).arrayBuffer());
    return { png: globalThis.CardPdf.withPhys(onlyKnownChunks(bytes), 600), canvas: canvas };
  }
  function fileName(ext, back) {
    var addr = String(state.site.address || "card").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "card";
    var fr = /^fr/i.test(LANG);
    return (fr ? "carte-de-visite-" : "business-card-") + addr + (back ? (fr ? "-verso" : "-back") : "") + "." + ext;
  }
  function download(bytes, name, type) {
    var url = URL.createObjectURL(new Blob([bytes], { type: type })), a = el("a", { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  // ───────── actions ─────────
  function busy(on, which) { state.busy = on; [els.download, els.save].forEach(function (b) { b.disabled = on; b.removeAttribute("aria-busy"); }); if (on && which) which.setAttribute("aria-busy", "true"); }
  async function onDownload() {
    if (state.busy) return;
    busy(true, els.download); say(t("studio.working"));
    try {
      var r = state.recipe, sides = r.print.sides === "both" ? ["front", "back"] : ["front"], pngs = [];
      if (!globalThis.CardPdf.canMakePdf() && r.print.format === "pdf") throw new Error("nobrowser");
      for (var i = 0; i < sides.length; i++) pngs.push((await pngOf(r, sides[i])).png);
      var name;
      if (r.print.format === "png") {
        pngs.forEach(function (p, k) { download(p, fileName("png", k === 1), "image/png"); });
        name = fileName("png");
      } else {
        var pdf = await globalThis.CardPdf.pdfFromPngs(pngs);
        name = fileName("pdf"); download(pdf, name, "application/pdf");
      }
      say(t("studio.downloaded", { name: name }));
    } catch (e) { say(t(e && e.message === "nobrowser" ? "studio.m.noBrowser" : "studio.m.makeFailed"), true); }
    busy(false);
  }
  async function onSave() {
    if (state.busy) return;
    busy(true, els.save); say(t("studio.saving"));
    try {
      var r = state.recipe, sides = r.print.sides === "both" ? ["front", "back"] : ["front"];
      for (var i = 0; i < sides.length; i++) {
        var made = await pngOf(r, sides[i]);
        var res = await api2("image?side=" + sides[i], { method: "POST", headers: { "Content-Type": "image/png" }, body: made.png });
        var body = await res.json().catch(function () { return null; });
        if (!res.ok) { say(failText(body), true); busy(false); return; }
      }
      var res2 = await api2("save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r) });
      var body2 = await res2.json().catch(function () { return null; });
      if (!res2.ok) { say(failText(body2), true); busy(false); return; }
      say(t("studio.saved"));
    } catch (e) { say(t("studio.m.network"), true); }
    busy(false);
  }

  // ───────── the preview, its notes and the thumbnails ─────────
  var drawing = 0, timer = 0, thumbs = [];
  async function redraw() {
    var turn = ++drawing, r = state.recipe;
    var side = r.print.sides === "both" && state.view === "back" ? "back" : "front";
    els.sides.hidden = r.print.sides !== "both";
    var L = await drawSide(r, side, els.canvas);
    if (turn !== drawing) return;
    state.notes = { contrast: L.notes.indexOf("contrast") >= 0, veil: L.notes.indexOf("busy") >= 0, small: L.notes.indexOf("qr-small") >= 0, cut: L.notes.indexOf("cut") >= 0, logo: !!r.logo.show && !state.logo, qr: !!r.qr.on && !state.qr };
    renderNotes();
    els.canvas.setAttribute("aria-label", t("studio.preview") + " (" + t("studio.side." + side) + ")");
    var fonts = await ensureFonts(r);
    thumbs.forEach(function (th) { // the thumbnails show the card with the current theme and fonts, drawn by the same engine
      var v = JSON.parse(JSON.stringify(r)); th.patch(v);
      var D = R.dims(false), k = th.canvas.width / D.w; v.print.bleed = false;
      var g = th.canvas.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, th.canvas.width, th.canvas.height); g.setTransform(k, 0, 0, k, 0, 0);
      R.paint(g, R.layout(v, envFor("front", fonts, { thumb: true })), { logo: state.logo, qr: state.qr && state.qr.img });
    });
    syncs.forEach(function (f) { f(); });
  }
  function renderNotes() {
    while (els.notes.firstChild) els.notes.removeChild(els.notes.firstChild);
    var add = function (s) { els.notes.appendChild(el("li", { text: s })); };
    if (state.fontsReplaced.length) add(t("studio.m.fontReplaced", { fonts: state.fontsReplaced.join(", ") }));
    if (state.notes.contrast) add(t("studio.m.contrast"));
    if (state.notes.veil) add(t("studio.m.veil"));
    if (state.notes.small) add(t("studio.m.qrSmall"));
    if (state.notes.cut) add(t("studio.m.cut"));
    if (state.notes.logo) add(t("studio.m.logoMissing"));
    if (state.notes.qr) add(t("studio.m.qrMissing"));
  }
  function changed() { clearTimeout(timer); timer = setTimeout(redraw, 60); }

  // ───────── the interface ─────────
  var uid = 0;
  function themeColors(id) { var s = skin(); return id === "site" ? { bg: s.bg, fg: s.fg, accent: s.accent } : (R.THEMES.filter(function (x) { return x.id === id; })[0] || null); }
  function setTheme(id) {
    var c = themeColors(id), r = state.recipe;
    r.theme = id;
    if (c) r.colors = { bg: c.bg, fg: c.fg, accent: c.accent };
    if (id !== "site" && r.back === "site") r.back = "plain"; // the look of the site goes with the "site" theme only
  }
  function pickValue(key) { return getPath(state.recipe, key); }
  function pickSet(key, v) { if (key === "theme") setTheme(v); else setPath(state.recipe, key, v); }

  /** A group of thumbnails: role="radiogroup", each one role="radio" with its name, one tab stop, arrows move and choose (Home, End), 44 px at least. */
  function picker(def) {
    var gid = "cs-g" + (++uid), key = def.key, name = key === "fonts.pair" ? "pair" : key;
    var group = el("div", { class: "cs-pick cs-pick-" + name, role: "radiogroup", "aria-labelledby": gid }), btns = [];
    var label = function (o) { return t("studio.p." + name + "." + o); };
    def.options.forEach(function (o, i) {
      var b = el("button", { type: "button", role: "radio", class: "cs-th cs-th-" + name + (key === "template" || (key === "theme" && o === "site") ? " cs-card" : ""), "aria-label": label(o), "aria-checked": "false", tabindex: "-1", "data-value": o });
      if (key === "template" || (key === "theme" && o === "site")) {
        var cv = el("canvas", { width: 312, height: 202, "aria-hidden": "true" }); b.appendChild(cv);
        b.appendChild(el("span", { class: "cs-cap", text: label(o) }));
        thumbs.push({ canvas: cv, patch: function (v) { if (key === "template") v.template = o; else setThemeOn(v, o); } });
      } else if (key === "theme") {
        var c = themeColors(o); b.appendChild(el("span", { class: "cs-dot", style: "background:linear-gradient(135deg," + c.bg + " 50%," + c.accent + " 50%)" })); b.title = label(o);
      } else {
        var st = o === "site" ? siteStacks() : R.PAIRS[o];
        b.appendChild(el("span", { class: "cs-aa", style: "font-family:" + st.heading, text: "Aa" })); b.appendChild(el("span", { class: "cs-cap", text: label(o) }));
      }
      b.addEventListener("click", function () { choose(i, false); });
      b.addEventListener("keydown", function (e) {
        var n = def.options.length, to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault(); choose((to + n) % n, true);
      });
      btns.push(b); group.appendChild(b);
    });
    function choose(i, focus) { pickValue(key) !== def.options[i] && (pickSet(key, def.options[i]), changed()); syncs.forEach(function (f) { f(); }); if (focus) btns[i].focus(); }
    function sync() {
      var cur = pickValue(key), any = def.options.indexOf(cur) >= 0;
      btns.forEach(function (b, i) { var on = def.options[i] === cur; b.setAttribute("aria-checked", on ? "true" : "false"); b.tabIndex = on || (!any && i === 0) ? 0 : -1; b.classList.toggle("cs-on", on); });
    }
    syncs.push(sync); sync();
    return el("div", { class: "cs-group" }, [el("div", { class: "cs-legend", id: gid, text: t("studio.g." + name) }), group]);
  }
  function setThemeOn(v, id) { var c = themeColors(id); v.theme = id; if (c) v.colors = { bg: c.bg, fg: c.fg, accent: c.accent }; }

  function field(f, alone) {
    var id = "cs-f" + (++uid), key = f.key, wrapEl = el("div", { class: "cs-field" });
    if (f.type === "text") {
      var input = el("input", { class: "cs-input", id: id, type: "text", maxlength: "80", autocomplete: "off", value: getPath(state.recipe, key) || "" });
      input.addEventListener("input", function () { setPath(state.recipe, key, input.value); changed(); });
      wrapEl.appendChild(el("label", { for: id, text: t("studio.f." + key) }));
      wrapEl.appendChild(input);
      wrapEl.appendChild(el("span", { class: "cs-example", text: t("studio.example", { value: t("studio.f." + key + "Example") }) }));
    } else if (f.type === "bool") {
      var cb = el("input", { type: "checkbox", id: id });
      cb.addEventListener("change", function () { setPath(state.recipe, key, cb.checked); changed(); });
      syncs.push(function () { cb.checked = !!getPath(state.recipe, key); }); cb.checked = !!getPath(state.recipe, key);
      wrapEl.appendChild(el("label", { class: "cs-check", for: id }, [cb, el("span", { text: t("studio.f." + key) })]));
    } else if (f.type === "choice") {
      var set = el("fieldset", { class: "cs-seg" }, [el("legend", { class: alone ? "cs-vh" : "", text: t("studio.f." + key) })]), radios = []; // alone: the title of the section says it already
      f.options.forEach(function (opt) {
        var radio = el("input", { type: "radio", name: id, value: opt });
        radio.addEventListener("change", function () { if (radio.checked) { setPath(state.recipe, key, opt); changed(); } });
        radios.push(radio); set.appendChild(el("label", { class: "cs-chip" }, [radio, el("span", { text: t("studio.o." + opt) })]));
      });
      syncs.push(function () { radios.forEach(function (x) { x.checked = getPath(state.recipe, key) === x.value; }); });
      wrapEl.appendChild(set);
    } else if (f.type === "palette") {
      var role = f.roles[0], seg = el("fieldset", { class: "cs-seg" }, [el("legend", { class: "cs-vh", text: t("studio.f.colors") })]), sw = el("fieldset", { class: "cs-seg" }, [el("legend", { class: "cs-vh", text: t("studio.f.colors.bg") })]), swatches = [];
      var fill = function () {
        sw.firstChild.textContent = t("studio.f.colors." + role); swatches.forEach(function (x) { x.checked = state.recipe.colors[role] === x.value; });
      };
      R.palette(skin()).slice(0, f.max).forEach(function (hex) {
        var radio = el("input", { type: "radio", name: id + "-sw", value: hex, "aria-label": t("studio.c.swatch", { hex: hex }) });
        radio.addEventListener("change", function () { state.recipe.colors[role] = hex; state.recipe.theme = "custom"; changed(); });
        swatches.push(radio); sw.appendChild(el("label", { class: "cs-chip cs-sw" }, [radio, el("span", { style: "background:" + hex })]));
      });
      f.roles.forEach(function (rl, idx) {
        var radio = el("input", { type: "radio", name: id + "-role", value: rl }); radio.checked = idx === 0;
        radio.addEventListener("change", function () { role = rl; fill(); });
        seg.appendChild(el("label", { class: "cs-chip" }, [radio, el("span", { text: t("studio.f.colors." + rl) })]));
      });
      syncs.push(fill); fill(); wrapEl.appendChild(seg); wrapEl.appendChild(sw);
    }
    return wrapEl;
  }
  function siteBackdrop() { // "Background of the page": on a site with a second colour; the site theme only
    var id = "cs-f" + (++uid), cb = el("input", { type: "checkbox", id: id, role: "switch" });
    cb.addEventListener("change", function () { state.recipe.back = cb.checked ? "site" : "plain"; changed(); });
    var box = el("div", { class: "cs-field", "data-for": "site" }, [el("label", { class: "cs-check", for: id, title: t("studio.f.back.siteHelp") }, [cb, el("span", { text: t("studio.f.back.site") })])]);
    syncs.push(function () { box.hidden = state.recipe.theme !== "site"; cb.checked = state.recipe.back === "site"; });
    return box;
  }
  function build() {
    boot.remove();
    els.download = el("button", { type: "button", class: "cs-btn cs-btn-main", text: t("studio.download") });
    els.save = el("button", { type: "button", class: "cs-btn cs-btn-quiet", text: t("studio.save") });
    els.download.addEventListener("click", onDownload); els.save.addEventListener("click", onSave);
    els.status = el("p", { class: "cs-status", role: "status", "aria-live": "polite" });
    els.notes = el("ul", { class: "cs-notes" });
    els.canvas = el("canvas", { class: "cs-canvas", role: "img" });
    els.sides = el("div", { class: "cs-sides", hidden: true });
    ["front", "back"].forEach(function (s, i) {
      var radio = el("input", { type: "radio", name: "cs-side", value: s }); radio.checked = i === 0;
      radio.addEventListener("change", function () { state.view = s; redraw(); });
      els.sides.appendChild(el("label", { class: "cs-chip" }, [radio, el("span", { text: t("studio.side." + s) })]));
    });
    var more = el("details", { class: "cs-more", "data-group": "more" }, [el("summary", {}, [el("span", { text: t("studio.more") }), el("span", { class: "cs-sum", text: t("studio.moreSum") })])]);
    var body = el("div", { class: "cs-moreBody" });
    MORE.forEach(function (g) { body.appendChild(el("section", { class: "cs-sec", "data-section": g.id }, [el("h3", { text: t("studio.g." + g.id) })].concat(g.fields.map(function (f) { return field(f, g.fields.length === 1 && f.type === "choice"); })))); });
    more.appendChild(body);
    var panel = el("div", { class: "cs-panel" }, [
      el("p", { class: "cs-lead", text: t("studio.lead") }),
      picker(START.pickers[0]), picker(START.pickers[1]), siteBackdrop(), picker(START.pickers[2]),
      el("div", { class: "cs-texts" }, START.fields.map(function (k) { return field({ key: k, type: "text" }); })),
      more, els.status,
      el("div", { class: "cs-bar" }, [el("div", { class: "cs-actions" }, [els.download, els.save])])
    ]);
    root.appendChild(el("div", { class: "cs-main" }, [el("div", { class: "cs-view" }, [els.canvas, els.sides, els.notes]), panel]));
    // a keyboard that takes the screen (a phone): the preview shrinks to leave room
    var kb = function (on) { root.classList.toggle("cs-kb", on); };
    panel.addEventListener("focusin", function (e) { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type === "text") kb(true); });
    panel.addEventListener("focusout", function () { setTimeout(function () { if (!/^(INPUT|TEXTAREA)$/.test(document.activeElement && document.activeElement.tagName)) kb(false); }, 120); });
    // a phone: the preview is as wide as the screen at the start, and shrinks only once it sticks to the top (hysteresis: no flicker)
    var main = root.querySelector(".cs-main"), stuck = false;
    window.addEventListener("scroll", function () {
      var top = main.getBoundingClientRect().top + window.scrollY; // where the preview sticks from (the top of its container)
      if (!stuck && window.scrollY > top + 30) stuck = true; else if (stuck && window.scrollY < 10) stuck = false;
      root.classList.toggle("cs-stuck", stuck);
    }, { passive: true });
    if (window.visualViewport) window.visualViewport.addEventListener("resize", function () { if (window.visualViewport.height > window.innerHeight * 0.8) kb(false); });
    syncs.forEach(function (f) { f(); });
  }

  (async function start() {
    var res;
    try { res = await api2("studio-data", { method: "GET" }); } catch (e) { stop("studio.m.network"); return; }
    var body = await res.json().catch(function () { return null; });
    if (!res.ok || !body || !body.ok) { stop(res.status === 429 ? "studio.m.slow" : "studio.m.expired"); return; }
    state.recipe = R.normalize(body.recipe); state.site = Object.assign({}, body.site, { qrSvg: body.qrSvg });
    var r = state.recipe;
    r.theme = themeOf(r, R.THEMES);
    if (r.theme === "site") setTheme("site"); // the card follows the colours of the site, today's
    var sk = skin();
    if (body.fresh && r.theme === "site" && sk.accent2 !== sk.accent && R.veil(sk.bg, [sk.fg, sk.accent])) r.back = "site"; // a new card on a site with two colours starts with its look
    if (r.back === "site" && r.theme !== "site") r.back = "plain";
    if (!r.phrase) r.phrase = String(body.site.tagline || "").slice(0, 80);
    await loadAssets();
    build();
    await redraw();
    root.setAttribute("data-ready", "1");
  })();
})();
