/* Business cards: the studio. Classic browser script, no import/export. Needs pdf.js and render.js (loaded before it).
 * The whole interface is built from ONE description of data, `groups`, exported for the tests (globalThis.CardStudio, module.exports under Node):
 * what is visible at the start (the sentence, the main button, Save), the 8 folded groups, at most 5 fields open in a group, at most 10 chips in a group.
 * The key of the studio comes in the address fragment (#t=...&c=...): it is read once, removed from the address bar, and kept in memory only. */
(function () {
  "use strict";

  var SIZE = ["s", "m", "l"], POS = ["tl", "tr", "bl", "br"], FONT = ["heading", "text", "system"];
  var BUDGET = { groups: 8, fieldsPerGroup: 5, chipsPerGroup: 10 };

  /** What the person sees at the start: one field (the sentence), the main button, and Save. Everything else is folded in the groups. */
  var START = { fields: ["phrase"], primary: "download", secondary: "save" };

  /** The 8 groups. A field: key (path in the recipe), type text | choice | palette | bool, options (the closed list the server accepts too). */
  var groups = [
    { id: "identity", fields: [{ key: "name", type: "text" }, { key: "role", type: "text" }, { key: "sub", type: "text" }] },
    { id: "template", fields: [{ key: "template", type: "choice", options: ["classic", "centered", "band", "poster"] }] },
    { id: "colors", fields: [{ key: "colors", type: "palette", roles: ["bg", "fg", "accent"], max: 10 }] },
    { id: "text", fields: [{ key: "fonts.title", short: true, type: "choice", options: FONT }, { key: "fonts.text", short: true, type: "choice", options: FONT }, { key: "fonts.size", short: true, type: "choice", options: SIZE }] },
    { id: "logo", fields: [{ key: "logo.show", type: "bool" }, { key: "logo.size", short: true, type: "choice", options: SIZE }, { key: "logo.pos", short: true, type: "choice", options: POS }] },
    { id: "back", fields: [{ key: "back", type: "choice", options: ["plain", "gradient", "band"], labels: { band: "bandBack" } }] },
    { id: "qr", fields: [{ key: "qr.on", type: "bool" }, { key: "qr.pos", short: true, type: "choice", options: POS }] },
    { id: "print", fields: [{ key: "print.sides", type: "choice", options: ["front", "both"] }, { key: "print.bleed", type: "bool" }, { key: "print.format", type: "choice", options: ["pdf", "png"] }] }
  ];

  function getPath(o, path) { return path.split(".").reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function setPath(o, path, v) { var p = path.split("."), last = p.pop(), t = p.reduce(function (a, k) { return a[k]; }, o); t[last] = v; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /** The one line of a folded group: what is chosen, in the words of the person; a choice that would read alone ("Medium") says what it is about ("Size : Medium"). `t` gives a text from its key. */
  function summary(group, recipe, t) {
    var yes = function (v) { return t("studio.o." + (v ? "yes" : "no")); };
    var label = function (f, v) { return t("studio.o." + ((f.labels && f.labels[v]) || v)); };
    return group.fields.map(function (f) {
      var v = getPath(recipe, f.key);
      if (f.type === "palette") return t("studio.summary.colors");
      if (f.type === "bool") return t("studio.f." + f.key) + " : " + yes(v);
      if (f.type === "choice") return (f.short ? t("studio.s." + f.key) + " : " : "") + label(f, v);
      return v ? String(v) : "";
    }).filter(Boolean).slice(0, 3).join(" · ");
  }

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

  var api = { groups: groups, START: START, BUDGET: BUDGET, summary: summary, getPath: getPath, setPath: setPath, onlyKnownChunks: onlyKnownChunks };
  globalThis.CardStudio = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined" || !document.getElementById("card-studio")) return;

  // ═════════════════ the studio in the browser ═════════════════
  var root = document.getElementById("card-studio");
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

  var state = { recipe: null, site: null, qr: null, logo: null, view: "front", busy: false, fontsReplaced: [], notes: {} };
  var els = {};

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
  function say(text, bad) { els.status.textContent = text || ""; els.status.className = "cs-status" + (bad ? " cs-bad" : ""); }

  // ───────── what the page looks like ─────────
  var colorProbe = document.createElement("canvas").getContext("2d");
  function color(v, fallback) { try { colorProbe.fillStyle = "#000000"; colorProbe.fillStyle = String(v).trim(); var c = colorProbe.fillStyle; return /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : fallback; } catch (e) { return fallback; } }
  function skin() {
    var cs = getComputedStyle(document.documentElement), v = function (n, d) { return color(cs.getPropertyValue(n) || (getComputedStyle(document.body).getPropertyValue(n)), d); };
    var bs = getComputedStyle(document.body), vb = function (n, d) { var x = cs.getPropertyValue(n) || bs.getPropertyValue(n); return x ? color(x, d) : d; };
    var accent = vb("--v-accent", "#e8a23b");
    return { bg: vb("--v-bg", "#ffffff"), surface: vb("--v-surface", "#f4f4f5"), fg: vb("--v-fg", "#111111"), muted: vb("--v-muted", "#666666"), accent: accent, accent2: vb("--v-accent2", accent) };
  }
  function fontStacks() {
    var cs = getComputedStyle(document.body), text = (cs.getPropertyValue("--v-font") || cs.fontFamily || "sans-serif").trim();
    var head = (cs.getPropertyValue("--sk-font-heading") || "").trim() || text;
    return { heading: head, text: text, system: "system-ui, sans-serif" };
  }
  function firstFamily(stack) { var m = /^\s*(?:"([^"]+)"|'([^']+)'|([^,]+))/.exec(stack); return m ? (m[1] || m[2] || m[3] || "").trim() : ""; }
  var GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|emoji|math)$/i;
  var meas = document.createElement("canvas").getContext("2d");
  function width(font, size, text) { meas.font = "400 " + size + "px " + font; return meas.measureText(text).width; }
  /** True when the first family of the stack is really there: loaded as a web font, or installed (a text in it is not as wide as the same text in two other fonts). */
  function haveFamily(stack) {
    var f = firstFamily(stack);
    if (!f || GENERIC.test(f)) return true;
    var sample = "mmmmmmmmmmlli WWW 0123", q = '"' + f.replace(/"/g, "") + '"';
    var probe = function (fallback) { return width(q + ", " + fallback, 72, sample) !== width(fallback, 72, sample); };
    return probe("monospace") || probe("serif");
  }
  async function ensureFonts(recipe) {
    var stacks = fontStacks(), used = [], replaced = [], out = { heading: stacks.heading, text: stacks.text, system: stacks.system };
    ["title", "text"].forEach(function (k) { var kind = recipe.fonts[k]; if (kind !== "system" && used.indexOf(kind) < 0) used.push(kind); });
    for (var i = 0; i < used.length; i++) {
      var stack = stacks[used[i]], fam = firstFamily(stack);
      try { if (document.fonts && fam && !GENERIC.test(fam)) await Promise.all([document.fonts.load('400 40px "' + fam + '"'), document.fonts.load('700 40px "' + fam + '"')]); } catch (e) { /* judged just below */ }
      if (!haveFamily(stack)) { replaced.push(fam); out[used[i]] = "system-ui, sans-serif"; }
    }
    state.fontsReplaced = replaced;
    return out;
  }
  function loadImage(src) {
    return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = src; });
  }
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
  async function drawSide(recipe, side, canvas) {
    var fonts = await ensureFonts(recipe), R = globalThis.CardRender, D = R.dims(recipe.print.bleed);
    canvas.width = D.w; canvas.height = D.h;
    var L = R.layout(recipe, {
      site: { name: state.site.name, address: state.site.address }, skin: skin(), fonts: fonts, side: side,
      measure: width, logo: state.logo ? { w: state.logo.naturalWidth, h: state.logo.naturalHeight } : null, qr: state.qr ? { modules: state.qr.modules } : null
    });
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
  async function rgbOfPng(png) {
    var bmp = await createImageBitmap(new Blob([png], { type: "image/png" }));
    var c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    var px = g.getImageData(0, 0, c.width, c.height).data, rgb = new Uint8Array(c.width * c.height * 3);
    for (var i = 0, j = 0; i < px.length; i += 4) { rgb[j++] = px[i]; rgb[j++] = px[i + 1]; rgb[j++] = px[i + 2]; }
    return { width: c.width, height: c.height, rgb: rgb };
  }
  async function deflate(bytes) {
    var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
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
      if (!window.CompressionStream && r.print.format === "pdf") throw new Error("nobrowser");
      for (var i = 0; i < sides.length; i++) pngs.push((await pngOf(r, sides[i])).png);
      var name;
      if (r.print.format === "png") {
        pngs.forEach(function (p, k) { download(p, fileName("png", k === 1), "image/png"); });
        name = fileName("png");
      } else {
        var pages = []; for (var k = 0; k < pngs.length; k++) pages.push(await rgbOfPng(pngs[k]));
        var pdf = await globalThis.CardPdf.build({ pages: pages, dpi: 600, trimMm: [85, 55], bleedMm: r.print.bleed ? 3 : 0, deflate: deflate });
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
      var json = JSON.stringify(r);
      var res2 = await api2("save", { method: "POST", headers: { "Content-Type": "application/json" }, body: json });
      var body2 = await res2.json().catch(function () { return null; });
      if (!res2.ok) { say(failText(body2), true); busy(false); return; }
      say(t("studio.saved"));
    } catch (e) { say(t("studio.m.network"), true); }
    busy(false);
  }

  // ───────── the preview and its notes ─────────
  var drawing = 0, timer = 0;
  async function redraw() {
    var turn = ++drawing, r = state.recipe;
    var side = r.print.sides === "both" && state.view === "back" ? "back" : "front";
    els.sides.hidden = r.print.sides !== "both";
    var L = await drawSide(r, side, els.canvas);
    if (turn !== drawing) return;
    state.notes = { contrast: L.notes.indexOf("contrast") >= 0, logo: !!r.logo.show && !state.logo, qr: !!r.qr.on && !state.qr };
    renderNotes();
    els.canvas.setAttribute("aria-label", t("studio.preview") + " (" + t("studio.side." + side) + ")");
  }
  function renderNotes() {
    while (els.notes.firstChild) els.notes.removeChild(els.notes.firstChild);
    var add = function (s) { els.notes.appendChild(el("li", { text: s })); };
    if (state.fontsReplaced.length) add(t("studio.m.fontReplaced", { fonts: state.fontsReplaced.join(", ") }));
    if (state.notes.contrast) add(t("studio.m.contrast"));
    if (state.notes.logo) add(t("studio.m.logoMissing"));
    if (state.notes.qr) add(t("studio.m.qrMissing"));
  }
  function changed() { clearTimeout(timer); timer = setTimeout(function () { redraw(); refreshSummaries(); }, 60); }

  // ───────── the interface, built from `groups` ─────────
  var uid = 0;
  function field(f, alone) {
    var id = "cs-f" + (++uid), key = f.key, wrapEl = el("div", { class: "cs-field" });
    if (f.type === "text") {
      var input = el("input", { class: "cs-input", id: id, type: "text", maxlength: "80", autocomplete: "off", value: getPath(state.recipe, key) || "" });
      input.addEventListener("input", function () { setPath(state.recipe, key, input.value); changed(); });
      wrapEl.appendChild(el("label", { for: id, text: t("studio.f." + key) }));
      wrapEl.appendChild(input);
      wrapEl.appendChild(el("span", { class: "cs-example", text: T["studio.f." + key + "Example"] ? t("studio.example", { value: t("studio.f." + key + "Example") }) : "" }));
    } else if (f.type === "bool") {
      var cb = el("input", { type: "checkbox", id: id }); cb.checked = !!getPath(state.recipe, key);
      cb.addEventListener("change", function () { setPath(state.recipe, key, cb.checked); changed(); });
      wrapEl.appendChild(el("label", { class: "cs-check", for: id }, [cb, el("span", { text: t("studio.f." + key) })]));
    } else if (f.type === "choice") {
      var set = el("fieldset", { class: "cs-seg" }, [el("legend", { class: alone ? "cs-vh" : "", text: t("studio.f." + key) })]);
      f.options.forEach(function (opt) {
        var radio = el("input", { type: "radio", name: id, value: opt }); radio.checked = getPath(state.recipe, key) === opt;
        radio.addEventListener("change", function () { if (radio.checked) { setPath(state.recipe, key, opt); changed(); } });
        set.appendChild(el("label", { class: "cs-chip" }, [radio, el("span", { text: t("studio.o." + ((f.labels && f.labels[opt]) || opt)) })]));
      });
      wrapEl.appendChild(set);
    } else if (f.type === "palette") {
      var role = f.roles[0], seg = el("fieldset", { class: "cs-seg" }, [el("legend", { class: "cs-vh", text: t("studio.f.colors") })]), sw = el("fieldset", { class: "cs-seg" }, [el("legend", { class: "cs-vh", text: t("studio.f.colors.bg") })]);
      var swatches = function () {
        while (sw.childNodes.length > 1) sw.removeChild(sw.lastChild);
        sw.firstChild.textContent = t("studio.f.colors." + role);
        globalThis.CardRender.palette(skin()).slice(0, f.max).forEach(function (hex) {
          var radio = el("input", { type: "radio", name: id + "-sw", value: hex, "aria-label": hex }); radio.checked = state.recipe.colors[role] === hex;
          radio.addEventListener("change", function () { state.recipe.colors[role] = hex; changed(); });
          sw.appendChild(el("label", { class: "cs-chip cs-sw" }, [radio, el("span", { style: "background:" + hex })]));
        });
      };
      f.roles.forEach(function (rl, idx) {
        var radio = el("input", { type: "radio", name: id + "-role", value: rl }); radio.checked = idx === 0;
        radio.addEventListener("change", function () { role = rl; swatches(); });
        seg.appendChild(el("label", { class: "cs-chip" }, [radio, el("span", { text: t("studio.f.colors." + rl) })]));
      });
      swatches(); wrapEl.appendChild(seg); wrapEl.appendChild(sw);
    }
    return wrapEl;
  }
  var sumEls = [];
  function refreshSummaries() { sumEls.forEach(function (s) { s.el.textContent = summary(s.group, state.recipe, t); }); }
  function buildGroups() {
    var box = el("div", { class: "cs-groups" });
    groups.forEach(function (g) {
      var sum = el("span", { class: "cs-sum" });
      sumEls.push({ el: sum, group: g });
      var body = el("div", { class: "cs-body" }, g.fields.map(function (f) { return field(f, g.fields.length === 1); }));
      var d = el("details", { "data-group": g.id }, [el("summary", {}, [el("span", { text: t("studio.g." + g.id) }), sum]), body]);
      d.addEventListener("toggle", function () { if (d.open) Array.prototype.forEach.call(box.querySelectorAll("details[open]"), function (o) { if (o !== d && window.matchMedia("(max-width: 55.99rem)").matches) o.open = false; }); });
      box.appendChild(d);
    });
    return box;
  }
  function build() {
    boot.remove();
    var phraseId = "cs-phrase";
    var phrase = el("input", { class: "cs-input", id: phraseId, type: "text", maxlength: "80", autocomplete: "off", value: state.recipe.phrase });
    phrase.addEventListener("input", function () { state.recipe.phrase = phrase.value; changed(); });
    els.download = el("button", { type: "button", class: "cs-btn cs-btn-main", text: t("studio.download") });
    els.save = el("button", { type: "button", class: "cs-btn", text: t("studio.save") });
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
    var ctl = el("div", { class: "cs-ctl" }, [
      el("p", { text: t("studio.lead") }),
      el("div", { class: "cs-field" }, [el("label", { for: phraseId, text: t("studio.phrase") }), phrase, el("span", { class: "cs-example", text: t("studio.example", { value: t("studio.phraseExample") }) })]),
      el("div", { class: "cs-actions" }, [els.download, els.save]), els.status
    ]);
    var view = el("div", { class: "cs-view" }, [els.canvas, els.sides, els.notes]);
    root.appendChild(el("div", { class: "cs-main" }, [ctl, view, buildGroups()]));
    refreshSummaries();
  }

  (async function start() {
    var res;
    try { res = await api2("studio-data", { method: "GET" }); } catch (e) { stop("studio.m.network"); return; }
    var body = await res.json().catch(function () { return null; });
    if (!res.ok || !body || !body.ok) { stop(res.status === 429 ? "studio.m.slow" : "studio.m.expired"); return; }
    state.recipe = body.recipe; state.site = Object.assign({}, body.site, { qrSvg: body.qrSvg });
    // A card still wearing the colours it was created with takes the colours of the site: a dark skin gives a dark card (the contrast guard keeps the text readable).
    var c0 = state.recipe.colors;
    if (c0.bg === "#ffffff" && c0.fg === "#111111" && c0.accent === "#e8a23b") { var sk = skin(); state.recipe.colors = { bg: sk.bg, fg: sk.fg, accent: sk.accent }; }
    if (!state.recipe.phrase) state.recipe.phrase = String(body.site.tagline || "").slice(0, 80);
    await loadAssets();
    build();
    redraw();
    root.setAttribute("data-ready", "1");
  })();
})();
