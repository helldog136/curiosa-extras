// The display engine of the chat: ONE page for OBS (any size), the phone page and the preview of the administration.
// Ported from the validated design (T-040, maquette.html): container units for the text size, a ResizeObserver that hides the oldest messages until everything fits
// (no message cut in half, never a scroll bar), the newest anchored to the chosen edge, a transparent background in OBS.
// SECURITY: the chat is untrusted. The page writes it with textContent and createTextNode only (never innerHTML); an emote is a picture whose address this module builds
// from a checked identifier (EMOTE_URL); a name colour is used only if it is #RRGGBB; every length is bounded again in the browser.
const V = new URL(import.meta.url).search;
const { EMOTE_URL, EMOTE_ID_RE, LIMITS } = await import(`./feed.mjs${V}`);

/**
 * THE ARGUMENTS OF THE LINK (T-045): the look is never saved in Curiosa; OBS gives it in the address of each source (`/overlays/<key>?k=…&bg=dark&d=down`), the phone page
 * in its own address. A closed list: each argument has its own allowed values (or bounds), a value of 6 characters at most; anything else is the default, an unknown
 * argument is ignored and never written back. The values are letters, digits and dots only: never markup, an address or CSS. `k` (the secret) is not one of them.
 */
export const ARGS = {
  f: { def: "sys", values: ["sys", "round", "serif", "mono"] }, // font
  s: { def: "1", values: ["0.8", "1", "1.25", "1.6"] }, // text size (a factor)
  c: { def: "auto", values: ["auto", "light", "dark"], hex: true }, // text colour, or 6 hexadecimal digits without #
  bg: { def: "soft", values: ["none", "soft", "dark", "light"] }, // message background
  d: { def: "up", values: ["up", "down"] }, // up: newest at the bottom; down: newest at the top
  n: { def: "8", int: [1, 30] }, // messages shown at most
  t: { def: "60", values: ["10", "30", "60", "300", "0"] }, // display time in seconds (0: always)
  a: { def: "rise", values: ["rise", "fade", "pop", "off"] }, // arrival animation
  b: { def: "all", values: ["all", "emotes", "none"] }, // badges and emotes, emotes only, text only
  nc: { def: "1", values: ["1", "0"] }, // coloured name
  sh: { def: "soft", values: ["soft", "strong", "none"] }, // text shadow
};
export const ARG_ORDER = Object.keys(ARGS);
export const ARG_MAX = 6;
const HEX6 = /^[0-9a-f]{6}$/;

/**
 * Addresses of 1.0 (`?k=…&size=col|band|full|free`, already in OBS scenes): when they give no `n`, the number of messages of 1.0 for that size, so that an old scene
 * looks the same. Only read for this case; a generated link never carries `size`.
 */
export const OLD_SIZE_LINES = { col: 10, band: 3, full: 12, free: 8 };
/** The look of an OBS address: its arguments, and for an address of 1.0 without `n`, the number of messages of its old size. */
export function lookOfAddress(query) {
  const look = lookOf(readArgs(query).values);
  const get = (k) => (typeof query?.get === "function" ? query.get(k) : null);
  const size = get("size");
  if ((get("n") === null || get("n") === "") && typeof size === "string" && Object.hasOwn(OLD_SIZE_LINES, size)) look.lines = OLD_SIZE_LINES[size];
  return look;
}

/** The default value of every argument. */
export const defaultArgs = () => Object.fromEntries(ARG_ORDER.map((k) => [k, ARGS[k].def]));

/** One argument checked: its value, or null when it is not allowed (empty or absent is the default, not an error). */
export function checkArg(name, raw) {
  const a = Object.hasOwn(ARGS, name) ? ARGS[name] : null;
  if (!a || raw === null || raw === undefined) return a ? a.def : null;
  if (typeof raw !== "string") return null;
  if (raw === "") return a.def;
  if (raw.length > ARG_MAX) return null;
  const v = raw.toLowerCase();
  if (a.int) return /^\d{1,2}$/.test(v) && Number(v) >= a.int[0] && Number(v) <= a.int[1] ? String(Number(v)) : null;
  if (a.values.includes(v)) return v;
  if (a.hex && HEX6.test(v)) return v;
  return null;
}

/**
 * The arguments read from an address (URLSearchParams, or a plain object of strings): `{ values, errors }`. `values` has every argument (the default when absent or not
 * allowed); `errors` lists the arguments whose value was not allowed (in the order of ARG_ORDER). Nothing else of the address is read.
 */
export function readArgs(query) {
  const get = typeof query?.get === "function" ? (k) => query.get(k) : (k) => (query && typeof query === "object" && Object.hasOwn(query, k) ? query[k] : null);
  const values = {}, errors = [];
  for (const k of ARG_ORDER) {
    const v = checkArg(k, get(k));
    if (v === null) { values[k] = ARGS[k].def; errors.push(k); } else values[k] = v;
  }
  return { values, errors };
}

/** The arguments of a link: only those that differ from the default, always in the same order (`""` for the default look). Values are already checked. */
export function argsQuery(values) {
  return ARG_ORDER.filter((k) => checkArg(k, values?.[k]) !== null && checkArg(k, values[k]) !== ARGS[k].def).map((k) => `${k}=${checkArg(k, values[k])}`).join("&");
}

/** The look a page receives, from checked arguments. */
export function lookOf(values = defaultArgs()) {
  const v = (k) => checkArg(k, values?.[k]) ?? ARGS[k].def;
  const c = v("c");
  return {
    font: v("f"), size: Number(v("s")), color: HEX6.test(c) ? `#${c}` : c, bg: v("bg"), dir: v("d"), lines: Number(v("n")), dur: Number(v("t")),
    anim: v("a"), badges: v("b"), nick: v("nc") === "1", shadow: v("sh"),
  };
}

/* Colours, the same as the page (below): the text colour of « Light » and « Dark », and each background as a layer over the scene. */
const TEXT = { light: [255, 255, 255], dark: [17, 17, 17] };
const LAYER = { soft: [[0, 0, 0], 0.55], dark: [[0, 0, 0], 0.8], light: [[255, 255, 255], 0.85] };
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/**
 * What the generator warns about (design T-045 §2): « bgNone » when there is no background (legibility then depends on the game), « close » when a chosen text colour is
 * less than 3:1 from its background over a black or a white scene. Nothing for « Auto » (it follows the background).
 */
export function lookWarnings(values) {
  const bg = checkArg("bg", values?.bg) ?? "soft", c = checkArg("c", values?.c) ?? "auto";
  if (bg === "none") return ["bgNone"];
  if (c === "auto") return [];
  const text = HEX6.test(c) ? [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)) : TEXT[c];
  const [rgb, alpha] = LAYER[bg];
  const over = (scene) => scene.map((x, i) => Math.round(rgb[i] * alpha + x * (1 - alpha)));
  return Math.min(ratio(text, over([0, 0, 0])), ratio(text, over([255, 255, 255]))) < 3 ? ["close"] : [];
}

/** The words the page needs (screen readers and the phone page), already in the right language. */
export function wordsOf(ctx) {
  const w = {};
  for (const k of ["badge_b", "badge_m", "badge_v", "badge_s", "letter_b", "letter_m", "letter_v", "letter_s", "pub_freeze", "pub_frozen", "pub_running"]) w[k] = ctx.t(k);
  return w;
}

/** JSON inside a <script type="application/json">: nothing in it can close the tag or start markup. */
export const safeJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** Escapes a text for HTML (only for texts of the module and of the site, never the chat: the chat is only written by the page script, as text). */
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ───────────── CSS ───────────── */

/** The chat itself (OBS, phone, preview): the validated target CSS. */
export const CHAT_CSS = `
.ch{container-type:size;position:relative;width:100%;height:100%;overflow:hidden;font-family:var(--ch-font);color:var(--ch-fg);background:transparent}
.ch-list{position:absolute;left:0;right:0;margin:0;padding:.3em;list-style:none;display:flex;flex-direction:column;gap:.35em;
  font-size:max(10px,calc(var(--ch-size) * min(100cqh / (var(--ch-lines) * 2.3), 100cqw / 14)));line-height:1.3}
.ch[data-dir=up] .ch-list{bottom:0}
.ch[data-dir=down] .ch-list{top:0}
.ch-msg{width:fit-content;max-width:100%;box-sizing:border-box;padding:.25em .6em;border-radius:.6em;background:var(--ch-bg);border:var(--ch-border,0);text-shadow:var(--ch-sh);overflow-wrap:anywhere;word-break:break-word;min-width:0}
.ch-msg[hidden]{display:none}
.ch-body{display:block}
.ch-body.clamp{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}
.ch-name{font-weight:700;margin-right:.05em}
.ch-sep{margin-right:.3em}
.ch-badge{display:inline-flex;align-items:center;justify-content:center;width:1.15em;height:1.15em;margin-right:.3em;border-radius:.28em;font-size:.72em;font-weight:800;line-height:1;vertical-align:.12em;color:#fff;text-shadow:none}
.ch-badge[data-b=m]{background:#117a3d}.ch-badge[data-b=v]{background:#b0127a}.ch-badge[data-b=s]{background:#6a3fd1}.ch-badge[data-b=b]{background:#b3261e}
.ch-emote{height:1.5em;width:auto;max-width:6em;vertical-align:-.4em;margin:0 .08em}
.ch-msg.solo .ch-emote{height:2.6em;vertical-align:-.7em}
.ch-msg.out{opacity:0}
@keyframes ch-rise{from{opacity:0;transform:translateY(.7em)}}
@keyframes ch-fade{from{opacity:0}}
@keyframes ch-pop{from{opacity:0;transform:scale(.85)}}
@media (prefers-reduced-motion:no-preference){
 .ch-msg{transition:opacity .12s linear}
 .ch[data-anim=rise] .ch-msg.is-new{animation:ch-rise .16s ease-out}
 .ch[data-anim=fade] .ch-msg.is-new{animation:ch-fade .35s ease-out}
 .ch[data-anim=pop] .ch-msg.is-new{animation:ch-pop .3s ease-out}
}`;

/** The OBS page: nothing but the messages, on a transparent background. */
export const OVERLAY_CSS = `html,body{background:transparent!important;margin:0!important;padding:0!important;overflow:hidden!important;height:100%}
#ch-root{position:fixed;inset:0;overflow:hidden}${CHAT_CSS}`;

/**
 * The phone page: a bar with the name and « Freeze », the chat below. Light or dark, following the phone (prefers-color-scheme), with the colours of the T-040 design
 * (text on page at least 14:1 in both themes). The OBS page does not use these.
 */
export const PUBLIC_THEMES = {
  light: { bg: "#faf7f2", fg: "#2b2622", surface: "#ffffff", line: "#ebe4d9", muted: "#6a6057", accent: "#6c5ce7", warnBg: "#fdf0d8", warnFg: "#6b4300" },
  dark: { bg: "#15141a", fg: "#ecebf2", surface: "#1e1d26", line: "#2d2b38", muted: "#a3a1b3", accent: "#9b8cff", warnBg: "#3a2b0d", warnFg: "#f7d48a" },
};
const themeVars = (t) => `--bg:${t.bg};--fg:${t.fg};--surface:${t.surface};--line:${t.line};--muted:${t.muted};--accent:${t.accent};--warn-bg:${t.warnBg};--warn-fg:${t.warnFg}`;
export function publicCss() {
  return `:root{color-scheme:light dark;${themeVars(PUBLIC_THEMES.light)}}
@media (prefers-color-scheme:dark){:root{${themeVars(PUBLIC_THEMES.dark)}}}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{background:var(--bg);color:var(--fg);font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;height:100dvh;overflow:hidden;display:flex;flex-direction:column;padding-bottom:env(safe-area-inset-bottom)}
.pub-bar{display:flex;align-items:center;gap:.75rem;min-height:56px;padding:.5rem max(1rem,env(safe-area-inset-right)) .5rem max(1rem,env(safe-area-inset-left));border-bottom:1px solid var(--line);background:var(--surface)}
.pub-bar h1{font-size:1rem;margin:0;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pub-btn{min-height:44px;min-width:44px;padding:.5rem 1rem;border-radius:.5rem;border:1px solid var(--muted);background:var(--surface);color:var(--fg);font:inherit;font-weight:600;cursor:pointer}
.pub-btn[aria-pressed=true]{background:var(--fg);color:var(--surface)}
.pub-btn:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.pub-slow{margin:0;padding:.5rem 1rem;background:var(--warn-bg);color:var(--warn-fg);font-size:.9rem}
.pub-slow[hidden],.pub-empty[hidden]{display:none}
.pub-main{flex:1;min-height:0;position:relative;padding:0 max(0px,env(safe-area-inset-right)) 0 max(0px,env(safe-area-inset-left))}
#ch-root{position:absolute;inset:0}
.pub-empty{position:absolute;inset:0;display:grid;place-items:center;margin:0;color:var(--muted);padding:1rem;text-align:center}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}${CHAT_CSS}`;
}

/* ───────────── The page script (runs in the browser) ───────────── */

/* eslint-disable no-var */
function client(C) {
  "use strict";
  var doc = document, root = doc.getElementById("ch-root");
  if (!root || !C || typeof C !== "object") return;
  var FONTS = { sys: 'ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif', round: 'ui-rounded,"Nunito","Trebuchet MS",system-ui,sans-serif', serif: 'ui-serif,Georgia,"Times New Roman",serif', mono: 'ui-monospace,"SF Mono",Menlo,Consolas,monospace' };
  var BGS = { none: { css: "transparent", rgb: [0, 0, 0], a: 0 }, soft: { css: "rgba(0,0,0,.55)", rgb: [0, 0, 0], a: 0.55 }, dark: { css: "rgba(0,0,0,.8)", rgb: [0, 0, 0], a: 0.8 }, light: { css: "rgba(255,255,255,.85)", rgb: [217, 217, 217], a: 0.85 } };
  var SWATCH = { light: "#ffffff", dark: "#111111" };
  var HEX = /^#[0-9a-fA-F]{6}$/, ID = /^[A-Za-z0-9_-]{1,100}$/, EMOTE = new RegExp(C.emoteRe), LIM = C.limits;
  var L = C.look, W = C.words || {};
  var SIZE = typeof L.size === "number" && L.size >= 0.5 && L.size <= 2 ? L.size : 1; // checked again: the server is trusted for nothing that reaches the page
  var reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: true };

  /* Colours: a name is made readable on the chosen background by changing its lightness only (design T-040, « legible »). */
  function rgb(h) { h = h.slice(1); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  function lum(c) { var f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function toHsl(c) { var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, M = Math.max(r, g, b), m = Math.min(r, g, b), h = 0, s = 0, l = (M + m) / 2; if (M !== m) { var d = M - m; s = l > 0.5 ? d / (2 - M - m) : d / (M + m); h = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
  function fromHsl(x) { var h = x[0], s = x[1], l = x[2]; if (!s) { var v = Math.round(l * 255); return [v, v, v]; } var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; var f = function (t) { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(function (v) { return Math.round(v * 255); }); }
  function hexOf(c) { return "#" + c.map(function (v) { return v.toString(16).padStart(2, "0"); }).join(""); }
  function constraints() {
    if (C.site) return [[rgb(site().surface), 4.5]];
    if (L.bg === "none") return [[[0, 0, 0], 4.5]];
    if (L.bg === "light") return [[[217, 217, 217], 4.5], [[255, 255, 255], 3]];
    var ow = Math.round(255 * (1 - BGS[L.bg].a)); return [[[0, 0, 0], 4.5], [[ow, ow, ow], 3]];
  }
  // Phone page: the colours of the light or dark theme, as the phone asks (and again when it changes).
  var darkMq = C.site && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function site() { return (darkMq && darkMq.matches ? C.site.dark : C.site.light) || C.site.light; }
  var CONS = constraints(), legibleCache = Object.create(null);
  function legible(hex) {
    if (legibleCache[hex]) return legibleCache[hex];
    var c = rgb(hex), ok = function (x) { return CONS.every(function (k) { return ratio(x, k[0]) >= k[1]; }); };
    if (!ok(c)) { var dark = lum(CONS[0][0]) < 0.35, hsl = toHsl(c); for (var i = 0; i < 60; i++) { hsl[2] = Math.min(1, Math.max(0, hsl[2] + (dark ? 0.02 : -0.02))); c = fromHsl(hsl); if (ok(c)) break; } }
    return (legibleCache[hex] = hexOf(c));
  }

  /* The frame. */
  var el = doc.createElement("div"); el.className = "ch";
  var ul = doc.createElement("ul"); ul.className = "ch-list"; ul.setAttribute("role", "log"); ul.setAttribute("aria-live", C.site ? "polite" : "off");
  el.appendChild(ul); root.appendChild(el);
  el.setAttribute("data-dir", L.dir); el.setAttribute("data-anim", L.anim);
  var st = el.style;
  st.setProperty("--ch-font", FONTS[L.font] || FONTS.sys);
  st.setProperty("--ch-size", String(SIZE));
  st.setProperty("--ch-lines", String(L.lines));
  if (C.site) {
    st.setProperty("--ch-fg", "var(--fg)"); st.setProperty("--ch-bg", "var(--surface)"); st.setProperty("--ch-border", "1px solid var(--line)"); st.setProperty("--ch-sh", "none");
  } else {
    st.setProperty("--ch-fg", HEX.test(L.color) ? L.color : SWATCH[L.color] || (L.bg === "light" ? "#111111" : "#ffffff")); // « auto »: dark on a light background
    st.setProperty("--ch-bg", (BGS[L.bg] || BGS.soft).css);
    st.setProperty("--ch-sh", L.shadow === "none" ? "none" : L.shadow === "strong" ? "0 0 .1em #000,0 .05em .14em #000,0 0 .35em rgba(0,0,0,.8)" : "0 .05em .16em rgba(0,0,0,.85),0 0 .02em rgba(0,0,0,.9)");
  }
  var cq = !!(window.CSS && CSS.supports && CSS.supports("width", "1cqw")); // older browsers (an old OBS): the same formula, computed here

  var map = function () { return Object.create(null); }; // no prototype: an id such as « constructor » is an id like any other
  var msgs = [], fresh = map(), known = map(), knownCount = 0, removed = map(), removedCount = 0, lastClear = 0, frozen = false, leaving = map();
  var emptyEl = doc.getElementById("ch-empty");

  /* Every message checked again here: the server is trusted for nothing that reaches the page. */
  function valid(m) {
    if (!m || typeof m !== "object" || typeof m.i !== "string" || !ID.test(m.i) || typeof m.t !== "number" || !isFinite(m.t) || typeof m.n !== "string" || !Array.isArray(m.f)) return null;
    var name = m.n.slice(0, LIM.display); if (!name) return null;
    var f = [], total = 0;
    for (var k = 0; k < m.f.length && f.length < LIM.frags && total < LIM.text; k++) {
      var p = m.f[k]; if (!Array.isArray(p)) continue;
      if (p[0] === "e" && typeof p[1] === "string" && EMOTE.test(p[1]) && typeof p[2] === "string" && p[2]) { var nm = p[2].slice(0, LIM.emoteName); f.push(["e", p[1], nm]); total += nm.length; }
      else if (p[0] === "t" && typeof p[1] === "string") { var v = p[1].slice(0, LIM.text - total); if (v) { f.push(["t", v]); total += v.length; } }
    }
    if (!f.length) return null;
    var b = Array.isArray(m.b) ? m.b.filter(function (x) { return x === "b" || x === "m" || x === "v" || x === "s"; }).slice(0, 4) : [];
    return { i: m.i, t: m.t, n: name, c: typeof m.c === "string" && HEX.test(m.c) ? m.c : "", b: b, f: f };
  }
  function remember(id) { if (!known[id]) { known[id] = 1; knownCount++; } if (knownCount > 600) { known = map(); knownCount = 0; msgs.forEach(function (m) { known[m.i] = 1; knownCount++; }); } }

  function add(m) {
    m = valid(m); if (!m || known[m.i] || removed[m.i] || m.t <= lastClear) return false;
    remember(m.i); msgs.push(m); fresh[m.i] = 1;
    msgs.sort(function (a, b) { return a.t - b.t; });
    if (msgs.length > LIM.messages) msgs = msgs.slice(-LIM.messages);
    return true;
  }
  function drop(ids) {
    var any = false;
    ids = ids.filter(function (id) { return typeof id === "string" && ID.test(id); });
    if (removedCount > 2000) { removed = map(); removedCount = 0; }
    ids.forEach(function (id) { if (!removed[id]) { removed[id] = 1; removedCount++; } if (msgs.some(function (m) { return m.i === id; })) any = true; });
    if (!any) return;
    var gone = function () { msgs = msgs.filter(function (m) { return !removed[m.i]; }); render(); };
    if (reduced.matches || frozen) { gone(); return; }
    ids.forEach(function (id) { var li = ul.querySelector('li[data-id="' + id + '"]'); if (li) li.classList.add("out"); leaving[id] = 1; });
    setTimeout(function () { leaving = map(); gone(); }, 120); // a short fade, nothing that moves
  }
  function clearAll(t) {
    if (!(t > lastClear)) return;
    lastClear = t;
    var ids = msgs.filter(function (m) { return m.t <= t; }).map(function (m) { return m.i; });
    drop(ids);
  }

  function visible(now) {
    var list = msgs.filter(function (m) { return !L.dur || now - m.t <= L.dur * 1000; });
    return list.slice(-L.lines);
  }
  function line(m) {
    var li = doc.createElement("li"); li.className = "ch-msg" + (fresh[m.i] ? " is-new" : "") + (leaving[m.i] ? " out" : ""); li.setAttribute("data-id", m.i);
    var body = doc.createElement("span"); body.className = "ch-body";
    if (L.badges === "all") m.b.forEach(function (b) { var s = doc.createElement("span"); s.className = "ch-badge"; s.setAttribute("data-b", b); s.setAttribute("role", "img"); s.setAttribute("aria-label", W["badge_" + b] || b); s.textContent = W["letter_" + b] || b.toUpperCase(); body.appendChild(s); });
    var nm = doc.createElement("b"); nm.className = "ch-name"; nm.textContent = m.n;
    if (L.nick && m.c) nm.style.color = legible(m.c);
    var sep = doc.createElement("span"); sep.className = "ch-sep"; sep.textContent = ":";
    var tx = doc.createElement("span"), onlyEmotes = true;
    m.f.forEach(function (p) {
      if (p[0] === "e" && L.badges !== "none") {
        var im = doc.createElement("img"); im.className = "ch-emote"; im.alt = p[2]; im.decoding = "async"; im.referrerPolicy = "no-referrer";
        im.onerror = function () { if (im.parentNode) im.parentNode.replaceChild(doc.createTextNode(p[2]), im); };
        im.src = C.emote.replace("{id}", encodeURIComponent(p[1])); tx.appendChild(im);
      } else { onlyEmotes = onlyEmotes && p[0] === "e"; tx.appendChild(doc.createTextNode(p[0] === "e" ? p[2] : p[1])); }
    });
    if (onlyEmotes && L.badges !== "none" && m.f.length <= 3) li.classList.add("solo");
    body.appendChild(nm); body.appendChild(sep); body.appendChild(tx); li.appendChild(body);
    return li;
  }
  /* No message cut in half: the oldest are hidden until everything fits; one message alone that is too tall is cut to whole lines with « … ». */
  function fit() {
    var lis = Array.prototype.slice.call(ul.children), H = el.clientHeight, guard = 200;
    var shown = function () { return lis.filter(function (x) { return !x.hidden; }); };
    while (ul.offsetHeight > H && shown().length > 1 && guard--) { var s = shown(); (L.dir === "down" ? s[s.length - 1] : s[0]).hidden = true; }
    var vis = shown();
    if (vis.length === 1 && ul.offsetHeight > H) {
      var b = vis[0].querySelector(".ch-body"), lh = parseFloat(getComputedStyle(b).lineHeight) || 20, pad = ul.offsetHeight - b.offsetHeight;
      b.classList.add("clamp"); b.style.webkitLineClamp = String(Math.max(1, Math.floor((H - pad) / lh)));
    }
  }
  var lastShown = "", nodes = map(); // id → its line, kept while it is shown
  function render() {
    if (frozen) return;
    if (!cq) { var Wd = el.clientWidth, Hd = el.clientHeight; ul.style.fontSize = Math.max(10, SIZE * Math.min(Hd / (L.lines * 2.3), Wd / 14)) + "px"; }
    var list = visible(Date.now());
    var ordered = L.dir === "down" ? list.slice().reverse() : list;
    // Only the lines that come or go are touched: the log (role=log on the phone page) never reads the whole chat again at each message.
    var want = map();
    ordered.forEach(function (m) { want[m.i] = 1; });
    Array.prototype.slice.call(ul.children).forEach(function (li) {
      var id = li.getAttribute("data-id");
      if (!want[id]) { ul.removeChild(li); delete nodes[id]; return; }
      li.hidden = false; li.classList.remove("is-new");
      var body = li.firstChild; if (body && body.classList.contains("clamp")) { body.classList.remove("clamp"); body.style.webkitLineClamp = ""; }
    });
    var ref = ul.firstChild;
    ordered.forEach(function (m) { var li = nodes[m.i] || (nodes[m.i] = line(m)); if (li === ref) ref = ref.nextSibling; else ul.insertBefore(li, ref); });
    fresh = map();
    fit();
    lastShown = list.map(function (m) { return m.i; }).join(",");
    if (emptyEl) emptyEl.hidden = list.length > 0;
  }
  if (darkMq && darkMq.addEventListener) darkMq.addEventListener("change", function () { CONS = constraints(); legibleCache = Object.create(null); ul.textContent = ""; nodes = map(); render(); });
  if (window.ResizeObserver) new ResizeObserver(function () { render(); }).observe(el); else window.addEventListener("resize", render);
  // Messages older than the display time leave (a check every second, in this page only; it stops with the page).
  if (L.dur) (function tick() { if (!frozen && visible(Date.now()).map(function (m) { return m.i; }).join(",") !== lastShown) render(); setTimeout(tick, 1000); })();

  /* « Freeze » (phone page): nothing moves until it is pressed again; the messages keep arriving in memory. */
  var fz = doc.getElementById("ch-freeze"), said = doc.getElementById("ch-said");
  if (fz) fz.addEventListener("click", function () {
    frozen = !frozen; fz.setAttribute("aria-pressed", frozen ? "true" : "false"); // a fixed label: the pressed state says frozen or not
    if (said) { said.textContent = ""; setTimeout(function () { said.textContent = frozen ? W.pub_frozen : W.pub_running; }, 30); }
    if (!frozen) render();
  });

  /* Sample messages (administration preview, test of an overlay page): never a real message, nothing is asked to the server. */
  if (Array.isArray(C.demo)) {
    var now0 = Date.now(), n = 0;
    C.demo.forEach(function (m, k) { add({ i: "d" + k, t: now0 - (C.demo.length - k) * 1000, n: m.n, c: m.c, b: m.b, f: m.f }); });
    fresh = map(); render();
    if (C.demoLoop) (function next() {
      setTimeout(function () {
        var m = C.demo[n % C.demo.length]; n++;
        add({ i: "d" + (C.demo.length + n), t: Date.now(), n: m.n, c: m.c, b: m.b, f: m.f });
        render();
        if (n % 5 === 0 && msgs.length > 3) drop([msgs[msgs.length - 3].i]); // a removal now and then: the preview shows how a message leaves
        next();
      }, 3000);
    })();
    return;
  }
  render();

  /* Reading the chat: a small request every ~1.5 s; slower after errors; « Slow connection » after three failures in a row (phone page). */
  if (typeof C.feed !== "string" || !C.feed) return;
  var since = 0, fails = 0, slowEl = doc.getElementById("ch-slow");
  function slow(on) { if (slowEl) slowEl.hidden = !on; }
  function apply(d) {
    if (!d || typeof d !== "object" || typeof d.now !== "number") throw new Error("shape");
    if (typeof d.clear === "number" && d.clear > 0) clearAll(d.clear);
    if (Array.isArray(d.rm) && d.rm.length) drop(d.rm.slice(0, 500));
    var changed = false;
    if (Array.isArray(d.msgs)) d.msgs.slice(0, LIM.messages).forEach(function (m) { if (add(m)) changed = true; });
    if (changed) render();
    since = d.now;
  }
  function poll() {
    var url = C.feed + (C.feed.indexOf("?") < 0 ? "?" : "&") + "since=" + encodeURIComponent(String(since));
    fetch(url, { cache: "no-store", credentials: "same-origin", headers: { accept: "application/json" }, signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (d) { apply(d); fails = 0; slow(false); setTimeout(poll, C.every); })
      .catch(function () { fails++; if (fails >= 3) slow(true); setTimeout(poll, Math.min(30000, C.every * Math.pow(2, Math.min(fails, 5)))); });
  }
  poll();
}

/** The script of the page: the engine, then its start with the configuration written in the page. */
export const PAGE_SCRIPT = `(${client.toString()})((function(){try{return JSON.parse(document.getElementById("ch-cfg").textContent)}catch(e){return null}})());`;

/** The configuration a page receives (no secret of the chat, no person key: only the look, the words and where to read). `look`: from lookOf (the arguments of the address). */
export function configOf(ctx, { look = lookOf(), feed = null, demo = null, demoLoop = false, site = null }) {
  return {
    look, words: wordsOf(ctx), feed, demo, demoLoop, site, every: 1500,
    emote: EMOTE_URL, emoteRe: EMOTE_ID_RE.source, limits: { display: LIMITS.display, frags: LIMITS.frags, text: LIMITS.text, emoteName: LIMITS.emoteName, messages: LIMITS.messages },
  };
}

/** Sample messages for the preview (invented names; texts in the language of the page). */
export function demoMessages(ctx) {
  const people = [["Camille", "#ff4500", ["m"]], ["etoile_nord", "#1e90ff", ["s"]], ["lune_douce", "#9acd32", ["v"]], ["pixel_renard", "#2e8b57", []], ["nuage_vif", "#8a2be2", ["s", "v"]], ["Basile", "#ff69b4", ["s"]]];
  const out = [];
  for (let k = 1; k <= 6; k++) {
    const [n, c, b] = people[k - 1];
    const f = [["t", ctx.t(`sample_${k}`)]];
    if (k === 4) f.push(["e", "25", "Kappa"]); // a long-standing global Twitch emote (if the picture does not load, its name is written)
    out.push({ n, c, b, f });
  }
  return out;
}
