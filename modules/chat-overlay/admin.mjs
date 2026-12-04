// The administration page (no script: blocks of the core, and HTML that is only a GET form) and the public phone page.
// (T-045) The page is a LINK GENERATOR: the look of the chat is never saved in Curiosa, it is in the arguments of the address OBS uses (engine.mjs, ARGS). One scene,
// one link; a second look is a second link of the same source. Nothing about the size either: the page follows the size of each OBS source, live.
// « Update the preview » reloads this page with the chosen options in its address (a GET form): the link, the warnings and the preview are computed here, nothing is stored.
// Order (design T-045): where the chat comes from, the preview, the link to copy, the look of the link, the phone page.
import { randomBytes } from "node:crypto";
const V = new URL(import.meta.url).search;
const F = await import(`./feed.mjs${V}`);
const E = await import(`./engine.mjs${V}`);
const S = await import(`./state.mjs${V}`);

const BOT = "twitch-bot";

/* ───────────── The generator: what the address of this page asks (validated here; nothing of it is kept) ───────────── */

/** The sizes of the preview (a tool to check, never in the link). « free »: the person sets it, and can drag the corner of the frame. */
export const PREVIEWS = { col: [400, 900], band: [1920, 300], full: [1920, 1080] };
const PV_IDS = ["col", "band", "full", "free"];
export const PREVIEW_BOUNDS = { wMin: 240, wMax: 3840, hMin: 120, hMax: 2160 };
const FREE_DEFAULT = [360, 520];
const PF_IDS = ["check", "light", "dark"];
/** The room the preview has: a wide screen, and a phone (below 1024 px), as a CSS media query chooses. The scale is computed here, never by a script. */
const ROOM = { wide: [640, 560], narrow: [300, 420] };
/** The starting points: they only fill the generator (design T-045 §2). */
export const STARTS = {
  colLight: { bg: "light", pv: "col" },
  colDark: { bg: "dark", pv: "col" },
  bandDark: { f: "round", s: "1.25", bg: "dark", n: "3", t: "30", a: "fade", sh: "strong", pv: "band" },
  fullQuiet: { s: "0.8", bg: "none", d: "down", n: "10", t: "30", a: "fade", b: "emotes", sh: "strong", pv: "full" },
};
const LINK_MAX = 2000;
const str = (q, k) => (q && Object.hasOwn(q, k) && typeof q[k] === "string" ? q[k] : null);
const intIn = (v, min, max) => { const s = String(v ?? "").trim(); if (!/^\d{1,5}$/.test(s)) return null; const n = Number(s); return n >= min && n <= max ? n : null; };

/**
 * The arguments of a link edited by hand, when it differs from the generated one (`lien0`: the arguments of the generated link, never `k`). null: the options win.
 * Only the part after « ? » is read; `k` is dropped; the rest is checked by readArgs like any address.
 */
function handLink(q) {
  const text = str(q, "lien"), before = str(q, "lien0");
  if (text === null || before === null || text.length > LINK_MAX || before.length > LINK_MAX) return null;
  const t = text.trim(), i = t.indexOf("?");
  const params = new URLSearchParams(i < 0 ? "" : t.slice(i + 1).split("#")[0]);
  params.delete("k");
  return params.toString() === before ? null : params;
}

/** What the generator shows, from the address of this page: the look (and what was ignored), the preview, the state of the link. */
export function generatorOf(query = {}) {
  const q = query && typeof query === "object" ? query : {};
  let pv = PV_IDS.includes(str(q, "pv")) ? q.pv : "col";
  let values, errors = [], from = "options";
  const start = str(q, "depart");
  if (start !== null && Object.hasOwn(STARTS, start)) {
    values = E.defaultArgs();
    for (const k of E.ARG_ORDER) if (STARTS[start][k] !== undefined) values[k] = STARTS[start][k];
    pv = STARTS[start].pv; from = "start";
  } else {
    const link = handLink(q);
    if (link) { ({ values, errors } = E.readArgs(link)); from = "link"; } else {
      const form = Object.fromEntries(E.ARG_ORDER.flatMap((k) => (str(q, k) !== null ? [[k, q[k]]] : [])));
      if (str(q, "gen") === "1") form.nc = q.nc === "1" ? "1" : "0"; // a box left unticked is not sent: the form says it was there
      if (form.c === "hex") form.c = str(q, "chex") || "#"; // « Other »: the code typed (none typed is an error, not the default in silence)
      ({ values, errors } = E.readArgs(form));
    }
  }
  const pvErrors = [];
  let [pw, ph] = FREE_DEFAULT;
  if (pv === "free") {
    const w = str(q, "pw"), h = str(q, "ph");
    if (w !== null && w !== "") { const n = intIn(w, PREVIEW_BOUNDS.wMin, PREVIEW_BOUNDS.wMax); if (n === null) pvErrors.push("pw"); else pw = n; }
    if (h !== null && h !== "") { const n = intIn(h, PREVIEW_BOUNDS.hMin, PREVIEW_BOUNDS.hMax); if (n === null) pvErrors.push("ph"); else ph = n; }
  }
  const pf = PF_IDS.includes(str(q, "pf")) ? q.pf : "check";
  const tab = ["use", "settings"].includes(str(q, "tab")) ? q.tab : null; // the tab of the module page that shows this panel: kept by the form, nothing else
  return { values, errors, from, pv, pw, ph, pf, pvErrors, tab, show: str(q, "show") === "1", renew: str(q, "renew") === "1" };
}

/** The address of this page for the same generator (options, preview, tab), plus `extra`. Only checked values: nothing the visitor typed is written back. */
function here(g, extra = "") {
  const parts = [E.argsQuery(g.values)];
  if (g.pv !== "col") parts.push(`pv=${g.pv}`);
  if (g.pv === "free") parts.push(`pw=${g.pw}`, `ph=${g.ph}`);
  if (g.pf !== "check") parts.push(`pf=${g.pf}`);
  if (g.tab) parts.push(`tab=${g.tab}`);
  if (extra) parts.push(extra);
  return `?${parts.filter(Boolean).join("&")}`;
}
/** The OBS link: the secret, then only the arguments that differ from the default (`?k=…` alone for the default look). */
export const obsLink = (base, secret, values) => { const a = E.argsQuery(values); return `${base}?k=${secret}${a ? `&${a}` : ""}`; };
const MASK = "••••••••";

/** Where the chat comes from: the Twitch bot. Its three states, in the person's words. */
async function source(ctx) {
  // T-044: the bot is looked for first. When the list itself cannot be read, nothing is claimed about the bot: the state comes from what the bot says (below).
  let bots = null;
  try { bots = (await ctx.api.instances.list({ module: BOT, locale: ctx.locale })) ?? []; } catch { bots = null; }
  const listed = Array.isArray(bots) ? bots : [];
  const bot = listed.find((i) => i?.module === BOT) ?? null;
  if (bots !== null && !bot) {
    return {
      type: "connection", id: "source", title: ctx.t("sourceTitle"), state: "notConfigured", reason: ctx.t("sourceNoBot"),
      primary: { label: ctx.t("sourceInstall"), href: `/admin/extensions/add/details?id=${BOT}` },
      setup: [{ type: "markdown", text: ctx.t("sourceSteps") }],
    };
  }
  const botName = bot?.name ?? ctx.t("botName");
  const summary = ctx.t("sourceSummary", { bot: botName });
  const open = bot?.adminPath ? { label: ctx.t("sourceOpen"), href: bot.adminPath } : null; // no bot found (list unreadable): no link to claim
  const conn = (state, more) => ({ type: "connection", id: "source", title: ctx.t("sourceTitle"), state, ...more });
  const snap = await F.snapshot(ctx);
  if (snap.failed) return conn("degraded", { summary, reason: ctx.t("sourceFailed"), ...(open ? { primary: open, edit: open } : {}) });
  // (twitch-bot 1.26.1) The bot says itself whether the sharing is off, configured or degraded, and why: that is the state shown here.
  const status = await sharingStatus(ctx);
  if (status) {
    if (status.state === "configured") return conn("configured", { summary, ...(open ? { edit: open } : {}) });
    if (status.state === "off") return conn("notConfigured", { reason: ctx.t("status_off"), ...(open ? { primary: open } : {}), setup: [{ type: "markdown", text: ctx.t("sourceShare") }] });
    const reason = ctx.t(`status_${status.reason || "unknown"}`);
    if (status.state === "degraded") return conn("degraded", { summary, reason, ...(open ? { primary: open, edit: open } : {}) });
    return conn("notConfigured", { reason, ...(open ? { primary: open } : {}) });
  }
  // An older bot (no `chat.status`): a message received is a fact; with none, the module cannot know the sharing, so it only asks for the update.
  if (snap.msgs.length > 0 || F.lastMessageAt(ctx.instance.key) > 0) return conn("configured", { summary, ...(open ? { edit: open } : {}) });
  return conn("notConfigured", { reason: ctx.t("sourceUpdate"), primary: { label: ctx.t("sourceUpdateButton"), href: "/admin/extensions/updates" }, setup: [{ type: "markdown", text: ctx.t("sourceShare") }] });
}

const STATES = ["off", "configured", "degraded", "not_configured"];
const REASONS = ["no_message", "waiting_twitch", "permission_missing", "refused", "twitch_down", "twitch_busy", "chat_not_connected", "unknown"];
/**
 * The record of `chat.status` (twitch-bot 1.26.1): `{ ts, sharing, state, reason }`, the newest one. Checked against the closed lists of the contract: a state or a reason
 * outside them never shows (an unknown reason reads « unknown »). null when the topic is absent (an older bot), unreadable or malformed.
 */
export async function sharingStatus(ctx) {
  let list;
  try { list = await ctx.api.topics.collect("chat.status", { limit: 5 }); } catch { return null; }
  const recs = (Array.isArray(list) ? list : []).filter((r) => r && typeof r === "object" && STATES.includes(r.state));
  if (!recs.length) return null;
  const t = (r) => { const ms = Date.parse(String(r.ts ?? "")); return Number.isFinite(ms) ? ms : 0; };
  const r = recs.sort((a, b) => t(b) - t(a))[0];
  const reason = r.state === "degraded" || r.state === "not_configured" ? (REASONS.includes(r.reason) ? r.reason : "unknown") : "";
  return { state: r.state, reason };
}

/* ───────────── The HTML of the generator (no script; a GET form; every value written here is a checked one) ───────────── */

/** The labels of the values of each argument (locale key per value). */
const VALUE_KEYS = {
  f: { sys: "f_sys", round: "f_round", serif: "f_serif", mono: "f_mono" },
  s: { "0.8": "s_small", 1: "s_normal", "1.25": "s_large", "1.6": "s_xl" },
  c: { auto: "c_auto", light: "c_light", dark: "c_dark", hex: "c_hex" },
  bg: { none: "bg_none", soft: "bg_soft", dark: "bg_dark", light: "bg_light" },
  d: { up: "d_up", down: "d_down" },
  t: { 10: "t_10", 30: "t_30", 60: "t_60", 300: "t_300", 0: "t_0" },
  a: { rise: "a_rise", fade: "a_fade", pop: "a_pop", off: "a_off" },
  b: { all: "b_all", emotes: "b_emotes", none: "b_none" },
  sh: { soft: "sh_soft", strong: "sh_strong", none: "sh_none" },
  pf: { check: "pf_check", light: "pf_light", dark: "pf_dark" },
  pv: { col: "pv_col", band: "pv_band", full: "pv_full", free: "pv_free" },
};
const ORDERED = { s: ["0.8", "1", "1.25", "1.6"], t: ["10", "30", "60", "300", "0"] };
const valuesOf = (name) => ORDERED[name] ?? Object.keys(VALUE_KEYS[name]);
/** The error under a field (R22): what to do, with an example. */
export function errorText(ctx, name) {
  if (name === "n") return ctx.t("err_n");
  if (name === "c") return ctx.t("err_c");
  if (name === "pw") return ctx.t("errWidth", { min: PREVIEW_BOUNDS.wMin, max: PREVIEW_BOUNDS.wMax });
  if (name === "ph") return ctx.t("errHeight", { min: PREVIEW_BOUNDS.hMin, max: PREVIEW_BOUNDS.hMax });
  const def = E.ARGS[name]?.def ?? "";
  return ctx.t("err_choice", { example: name === "nc" ? ctx.t("nc_yes") : ctx.t(VALUE_KEYS[name][def]) });
}

const CSS = (id, sc) => `<style>
.${id}{--chg-line:var(--v-line,#d5d8e0);--chg-muted:var(--v-muted,#6a6057);--chg-accent:var(--v-accent,#6c5ce7)}
.${id} .chg-h{display:flex;align-items:center;gap:.25rem;margin:1.5rem 0 .5rem;font-size:1.25rem;font-weight:600}
.${id} .chg-lead{margin:0 0 .5rem;color:var(--chg-muted)}
.${id} .chg-tip{position:static;display:inline-block;font-size:.9rem;font-weight:400}
.${id} .chg-h,.${id} .chg-lab{position:relative}
.${id} .chg-tip>summary{list-style:none;display:inline-grid;place-items:center;min-width:44px;min-height:44px;cursor:help;color:var(--chg-muted)}
.${id} .chg-tip>summary::-webkit-details-marker{display:none}
.${id} .chg-tip>summary::before{content:"?";display:grid;place-items:center;width:24px;height:24px;border-radius:50%;border:1px solid currentColor;font-size:.75rem}
.${id} .chg-tip>p{position:absolute;z-index:5;left:0;top:100%;width:min(20rem,100%);overflow-wrap:anywhere;margin:0;padding:.6rem .75rem;border:1px solid var(--chg-line);border-radius:.5rem;background:var(--v-surface,#fff);color:var(--v-fg,#222);box-shadow:0 4px 16px rgba(0,0,0,.15)}
.${id} fieldset{border:0;margin:0 0 1rem;padding:0;min-width:0}
.${id} legend,.${id} .chg-lab{font-weight:600;font-size:.9rem;padding:0;margin-bottom:.4rem;display:block}
.${id} .chg-seg{display:flex;flex-wrap:wrap;gap:.5rem}
.${id} .chg-seg label{position:relative}
.${id} .chg-seg input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.${id} .chg-seg span{display:inline-flex;align-items:center;min-height:44px;padding:.4rem .9rem;border:1px solid var(--chg-muted);border-radius:999px;cursor:pointer}
.${id} .chg-seg input:checked+span{border-color:var(--chg-accent);box-shadow:0 0 0 2px var(--chg-accent);font-weight:600}
.${id} .chg-seg input:checked+span::before{content:"✓ "}
.${id} .chg-seg input:focus-visible+span{outline:3px solid var(--chg-accent);outline-offset:2px}
.${id} select,.${id} input[type=text],.${id} input[type=number],.${id} textarea{min-height:44px;padding:.4rem .7rem;border:1px solid var(--chg-muted);border-radius:.5rem;background:var(--v-surface,#fff);color:inherit;font:inherit;max-width:100%}
.${id} input[type=number]{width:8rem}
.${id} textarea{width:100%;min-height:6rem;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.${id} [aria-invalid=true]{border-color:var(--v-danger,#a4161a);box-shadow:0 0 0 1px var(--v-danger,#a4161a)}
.${id} .chg-err{color:var(--v-danger,#a4161a);font-size:.88rem;margin:.35rem 0 0}
.${id} .chg-err::before,.${id} .chg-warn::before{content:"⚠ "}
.${id} .chg-warn{background:var(--v-warning,#fdf0d8);color:var(--v-warning-fg,#6b4300);border-radius:.5rem;padding:.4rem .7rem;font-size:.88rem;margin:.5rem 0 0}
.${id} .chg-note{color:var(--chg-muted);font-size:.85rem;margin:.35rem 0 0}
.${id} .chg-row{display:flex;gap:.75rem;flex-wrap:wrap;align-items:flex-end;margin-top:.6rem}
.${id} .chg-opts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,21rem),1fr));gap:0 2rem}
.${id} .chg-opts>*{min-width:0}
.${id} details.chg-more{border-top:1px solid var(--chg-line);padding-top:.5rem;margin-top:.5rem}
.${id} details.chg-more>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;gap:.5rem;font-weight:600;list-style:none}
.${id} details.chg-more>summary::-webkit-details-marker{display:none}
.${id} details.chg-more>summary::before{content:"";flex:none;width:.5em;height:.5em;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg);transition:transform .15s}
.${id} details.chg-more[open]>summary::before{transform:rotate(45deg)}
.${id} details.chg-more>summary:focus-visible,.${id} .chg-tip>summary:focus-visible{outline:3px solid var(--chg-accent);outline-offset:2px}
.${id},.${id} *{min-width:0;box-sizing:border-box}
.${id} .chg-addr,.${id} textarea{overflow-wrap:anywhere;word-break:break-all}
*:has(>.${id})~[data-card] p,*:has(>.${id})~[data-card] pre{overflow-wrap:anywhere;word-break:break-all;min-width:0;max-width:100%}
.${id} .chg-box{display:inline-flex;align-items:center;gap:.75rem;min-height:44px;min-width:44px;padding:0 .5rem 0 0;cursor:pointer}
.${id} .chg-box input{width:1.4rem;height:1.4rem;accent-color:var(--chg-accent);margin:0}
.${id} .chg-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:.5rem 1rem;border-radius:.5rem;border:1px solid var(--chg-muted);background:var(--v-surface,#fff);color:inherit;font:inherit;font-weight:600;cursor:pointer;text-decoration:none}
.${id} .chg-btn.pri{background:var(--chg-accent);border-color:var(--chg-accent);color:var(--v-accent-fg,#fff)}
.${id} .chg-btn:focus-visible{outline:3px solid var(--chg-accent);outline-offset:2px}
.${id} .chg-acts{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin-top:.75rem}
.${id} .chg-addr{margin:0;padding:.6rem .75rem;border:1px solid var(--chg-line);border-radius:.5rem;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere;word-break:break-all}
.${id} .chg-wrap{border:1px solid var(--chg-line);border-radius:.5rem;padding:.5rem;overflow:hidden}
.${id} .chg-pv{position:relative;margin:0 auto;overflow:hidden;border-radius:.4rem;max-width:100%}
.${id} .chg-pv iframe{display:block;border:0;background:transparent;transform-origin:0 0}
.${id} .chg-pv.free{resize:both;min-width:120px;min-height:80px;max-height:80vh}
.${id} .chg-pv.free iframe{width:100%;height:100%}
.${id} .pf-check{background:repeating-conic-gradient(#cfcfcf 0 25%,#f4f4f4 0 50%) 0 0/16px 16px}
.${id} .pf-light{background:#f4f1ea}.${id} .pf-dark{background:#14161c}
.${id} .chg-cap{font-size:.85rem;color:var(--chg-muted);margin:.5rem 0 0}
${sc ? `.${id} .chg-pv.fixed{width:${sc.wide.bw}px;height:${sc.wide.bh}px}.${id} .chg-pv.fixed iframe{transform:scale(${sc.wide.k})}.${id} .chg-cap .narrow{display:none}
@media (max-width:1023px){.${id} .chg-pv.fixed{width:${sc.narrow.bw}px;height:${sc.narrow.bh}px}.${id} .chg-pv.fixed iframe{transform:scale(${sc.narrow.k})}.${id} .chg-cap .wide{display:none}.${id} .chg-cap .narrow{display:inline}}` : ""}
@media (max-width:1023px){.${id} .chg-acts.stick{position:sticky;bottom:0;padding:.5rem 0;background:var(--v-surface,#fff)}}
</style>`;

const tip = (ctx, name, text) => `<details class="chg-tip"><summary aria-label="${E.esc(ctx.t("helpFor", { name }))}" title="${E.esc(text)}"></summary><p>${E.esc(text)}</p></details>`;
const heading = (ctx, text, help) => `<h2 class="chg-h">${E.esc(text)}${help ? tip(ctx, text, help) : ""}</h2>`;
const errLine = (ctx, form, name, errs) => (errs.includes(name) ? `<p class="chg-err" id="${form}-e-${name}">${E.esc(errorText(ctx, name))}</p>` : "");
const invalid = (form, name, errs) => (errs.includes(name) ? ` aria-invalid="true" aria-describedby="${form}-e-${name}"` : "");
/** Radio pills (2 to 4 choices, R19): the checked one also has « ✓ », the colour is never the only sign. */
function pills(ctx, form, name, current, errs, vals = valuesOf(name)) {
  const items = vals.map((v) => `<label><input type="radio" form="${form}" name="${name}" value="${E.esc(v)}"${v === current ? " checked" : ""}><span>${E.esc(ctx.t(VALUE_KEYS[name][v]))}</span></label>`).join("");
  return `<div class="chg-seg">${items}</div>`;
}
const field = (ctx, form, name, body, errs, extra = "") => `<fieldset><legend>${E.esc(ctx.t(`arg_${name}`))}</legend>${body}${extra}${errLine(ctx, form, name, errs)}</fieldset>`;

/** The scale of the preview for a room (design T-045 §2: K = min(1, width of the room / width, height of the room / height)). */
function scaleOf([w, h], [rw, rh]) { const k = Math.min(1, rw / w, rh / h); return { k: Math.round(k * 1000) / 1000, bw: Math.round(w * k), bh: Math.round(h * k), pct: Math.round(k * 100) }; }

/** The preview and the start of the GET form (the other fields join it with `form=`). */
function previewHtml(ctx, g, form, src) {
  const fixed = g.pv !== "free";
  const size = fixed ? PREVIEWS[g.pv] : [g.pw, g.ph];
  const sc = fixed ? { wide: scaleOf(size, ROOM.wide), narrow: scaleOf(size, ROOM.narrow) } : null;
  const cap = (pct) => ctx.t("previewCaption", { w: size[0], h: size[1], scale: pct });
  const caption = fixed ? `<span class="wide">${E.esc(cap(sc.wide.pct))}</span><span class="narrow">${E.esc(cap(sc.narrow.pct))}</span>` : E.esc(cap(100));
  const frame = fixed
    ? `<div class="chg-pv fixed pf-${g.pf}"><iframe title="${E.esc(ctx.t("previewFrame"))}" src="${E.esc(src)}" width="${size[0]}" height="${size[1]}" style="width:${size[0]}px;height:${size[1]}px" loading="lazy" referrerpolicy="no-referrer"></iframe></div>`
    : `<div class="chg-pv free pf-${g.pf}" style="width:${g.pw}px;height:${g.ph}px"><iframe title="${E.esc(ctx.t("previewFrame"))}" src="${E.esc(src)}" loading="lazy" referrerpolicy="no-referrer"></iframe></div>`;
  const pvErr = g.pvErrors;
  const free = g.pv === "free"
    ? `<div class="chg-row"><div><label class="chg-lab" for="${form}-pw">${E.esc(ctx.t("width"))}</label><input type="number" form="${form}" id="${form}-pw" name="pw" min="${PREVIEW_BOUNDS.wMin}" max="${PREVIEW_BOUNDS.wMax}" step="1" inputmode="numeric" value="${g.pw}"${invalid(form, "pw", pvErr)}></div><div><label class="chg-lab" for="${form}-ph">${E.esc(ctx.t("height"))}</label><input type="number" form="${form}" id="${form}-ph" name="ph" min="${PREVIEW_BOUNDS.hMin}" max="${PREVIEW_BOUNDS.hMax}" step="1" inputmode="numeric" value="${g.ph}"${invalid(form, "ph", pvErr)}></div></div>${errLine(ctx, form, "pw", pvErr)}${errLine(ctx, form, "ph", pvErr)}<p class="chg-note">${E.esc(ctx.t("pxUnit"))}</p>`
    : "";
  const hidden = `<input type="hidden" name="gen" value="1">${g.tab ? `<input type="hidden" name="tab" value="${E.esc(g.tab)}">` : ""}${g.show ? '<input type="hidden" name="show" value="1">' : ""}`;
  return CSS(form, sc) + `<div id="${form}" class="${form}"><p class="chg-lead">${E.esc(ctx.t("lead"))}</p>${heading(ctx, ctx.t("previewTitle"), ctx.t("previewHelp"))}`
    + `<form id="${form}-f" method="get" action="">${hidden}</form>`
    + `<fieldset><legend>${E.esc(ctx.t("previewSize"))}</legend>${pills(ctx, `${form}-f`, "pv", g.pv, [])}${free}</fieldset>`
    + `<fieldset><legend>${E.esc(ctx.t("previewBg"))}</legend>${pills(ctx, `${form}-f`, "pf", g.pf, [])}</fieldset>`
    + `<figure style="margin:0"><div class="chg-wrap">${frame}</div><figcaption class="chg-cap">${caption}</figcaption></figure>`
    + `<div class="chg-acts"><button type="submit" form="${form}-f" class="chg-btn pri min-h-11">${E.esc(ctx.t("update"))}</button></div></div>`;
}

/** The options of the link (7 visible, 4 under « Advanced settings », design T-045 §1). */
function optionsHtml(ctx, g, form) {
  const f = `${form}-f`, v = g.values, errs = g.errors;
  const isHex = !E.ARGS.c.values.includes(v.c);
  const warn = E.lookWarnings(v).map((w) => `<p class="chg-warn" role="status">${E.esc(ctx.t(w === "bgNone" ? "warnNoBg" : "warnClose"))}</p>`).join("");
  const starts = Object.keys(STARTS).map((k) => `<button type="submit" form="${f}" name="depart" value="${k}" class="chg-btn min-h-11">${E.esc(ctx.t(`start_${k}`))}</button>`).join("");
  const color = pills(ctx, f, "c", isHex ? "hex" : v.c, [], ["auto", "light", "dark", "hex"])
    + `<div class="chg-row"><div><label class="chg-lab" for="${form}-chex">${E.esc(ctx.t("colorCode"))}</label><input type="text" form="${f}" id="${form}-chex" name="chex" maxlength="6" autocomplete="off" spellcheck="false" value="${isHex ? E.esc(v.c) : ""}"${invalid(form, "c", errs)}><p class="chg-note">${E.esc(ctx.t("colorExample"))}</p></div></div>`;
  const lines = `<input type="number" form="${f}" id="${form}-n" name="n" min="1" max="30" step="1" inputmode="numeric" aria-label="${E.esc(ctx.t("arg_n"))}" value="${E.esc(v.n)}"${invalid(form, "n", errs)}><p class="chg-note">${E.esc(ctx.t("nRange"))}</p>`;
  const time = `<select form="${f}" name="t" aria-label="${E.esc(ctx.t("arg_t"))}">${valuesOf("t").map((x) => `<option value="${x}"${x === v.t ? " selected" : ""}>${E.esc(ctx.t(VALUE_KEYS.t[x]))}</option>`).join("")}</select>`;
  const adv = ["a", "b", "nc", "sh"];
  const open = adv.some((k) => v[k] !== E.ARGS[k].def || errs.includes(k));
  const nick = `<label class="chg-box min-h-11" for="${form}-nc"><input type="checkbox" form="${f}" id="${form}-nc" name="nc" value="1"${v.nc === "1" ? " checked" : ""}${invalid(form, "nc", errs)}><span>${E.esc(ctx.t("arg_nc"))}</span></label>${errLine(ctx, form, "nc", errs)}`; // the whole line is the 44 px target
  return `<div id="${form}-o" class="${form}">${heading(ctx, ctx.t("lookTitle"), ctx.t("lookHelp"))}`
    + `<div class="chg-acts" role="group" aria-label="${E.esc(ctx.t("starts"))}" style="margin:0 0 1rem">${starts}</div>`
    + `<div class="chg-opts">${field(ctx, form, "f", pills(ctx, f, "f", v.f, errs), errs)}${field(ctx, form, "s", pills(ctx, f, "s", v.s, errs), errs)}${field(ctx, form, "c", color, errs)}`
    + `${field(ctx, form, "bg", pills(ctx, f, "bg", v.bg, errs), errs, warn)}${field(ctx, form, "d", pills(ctx, f, "d", v.d, errs), errs)}${field(ctx, form, "n", lines, errs)}${field(ctx, form, "t", time, errs)}</div>`
    + `<details class="chg-more"${open ? " open" : ""}><summary class="min-h-11">${E.esc(ctx.t("advanced"))}</summary><div class="chg-opts">`
    + `${field(ctx, form, "a", pills(ctx, f, "a", v.a, errs), errs)}${field(ctx, form, "b", pills(ctx, f, "b", v.b, errs), errs)}<div>${nick}</div>${field(ctx, form, "sh", pills(ctx, f, "sh", v.sh, errs), errs)}</div></details>`
    + `<div class="chg-acts stick"><button type="submit" form="${f}" class="chg-btn pri min-h-11">${E.esc(ctx.t("update"))}</button></div></div>`;
}

export async function panel(ctx, { query = {} } = {}) {
  const g = generatorOf(query);
  let secret = await S.currentSecret(ctx);
  if (!secret && !(await S.config(ctx, { fresh: true })).secretHash) secret = await S.newSecret(ctx); // first visit of an instance made before this module knew its hook
  const c = await S.config(ctx, { fresh: true });
  const blocks = [await source(ctx)];
  const form = `chg-${String(ctx.instance.key).toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40)}`;
  const args = E.argsQuery(g.values);

  // 1. The preview: the OBS page itself, with sample messages (no secret: the sample mode reads nothing), at the size of the preview only.
  const src = `/overlays/${encodeURIComponent(ctx.instance.key)}?demo=1&lang=${encodeURIComponent(ctx.locale)}${args ? `&${args}` : ""}`;
  blocks.push({ type: "html", html: previewHtml(ctx, g, form, src) });

  // 2. The link to copy into OBS: hidden (`k=••••••••`) until asked: it must never be on screen. The secret is only in the « copy » block, and only once shown.
  const base = `${ctx.api.siteUrl}/overlays/${ctx.instance.key}`;
  const masked = obsLink(base, MASK, g.values);
  const linkHead = `<div id="${form}-l" class="${form}">${heading(ctx, ctx.t("linkTitle"), ctx.t("linkHelp"))}`;
  if (!secret) {
    blocks.push({ type: "html", html: `${linkHead}</div>` });
    blocks.push({ type: "banner", tone: "warning", text: ctx.t("addressLost") });
    blocks.push({ type: "adminForm", action: "newAddress", submitLabel: ctx.t("renewSubmit"), fields: [] });
  } else {
    if (g.show) {
      blocks.push({ type: "html", html: `${linkHead}</div>` });
      blocks.push({ type: "copy", label: ctx.t("addressLabel"), text: obsLink(base, secret, g.values) });
    } else {
      blocks.push({ type: "html", html: `${linkHead}<p class="chg-addr">${E.esc(masked)}</p><p class="chg-note">${E.esc(ctx.t("addressHidden"))}</p></div>` });
    }
    const toggle = g.show ? `<a class="chg-btn min-h-11" href="${E.esc(here(g))}">${E.esc(ctx.t("addressHide"))}</a>` : `<a class="chg-btn min-h-11" href="${E.esc(here(g, "show=1"))}">${E.esc(ctx.t("addressShow"))}</a>`;
    const renew = g.renew ? "" : `<a class="chg-btn min-h-11" href="${E.esc(here(g, `${g.show ? "show=1&" : ""}renew=1`))}">${E.esc(ctx.t("renewLink"))}</a>`;
    // Edited by hand: the text shows the link with the secret masked; `lien0` keeps the arguments of the generated link (never `k`). Different text = the link wins.
    const hand = `<details class="chg-more"><summary class="min-h-11">${E.esc(ctx.t("linkEdit"))}</summary><label class="chg-lab" for="${form}-lien">${E.esc(ctx.t("linkEditLabel"))}${tip(ctx, ctx.t("linkEditLabel"), ctx.t("linkEditHelp"))}</label><textarea form="${form}-f" id="${form}-lien" name="lien" spellcheck="false" autocomplete="off">${E.esc(masked)}</textarea><input type="hidden" form="${form}-f" name="lien0" value="${E.esc(args)}"><div class="chg-acts"><button type="submit" form="${form}-f" class="chg-btn pri min-h-11">${E.esc(ctx.t("update"))}</button></div></details>`;
    blocks.push({ type: "html", html: `<div id="${form}-a" class="${form}"><div class="chg-acts">${toggle}${renew}</div>${hand}</div>` });
    // A new secret address, in two steps (the OBS sources that use the current one stop).
    if (g.renew) {
      blocks.push({ type: "banner", tone: "warning", text: ctx.t("renewWarning") });
      blocks.push({ type: "adminForm", action: "newAddress", submitLabel: ctx.t("renewSubmit"), cancelHref: here(g, g.show ? "show=1" : ""), fields: [] });
    }
  }

  // 3. The look of the link: what was ignored first (one line), then the options.
  const ignored = g.errors.length + g.pvErrors.length;
  if (ignored) blocks.push({ type: "banner", tone: "warning", text: `⚠ ${ignored === 1 ? ctx.t("ignoredOne") : ctx.t("ignoredMany", { count: ignored })}` }); // a sign, not the colour alone
  blocks.push({ type: "html", html: optionsHtml(ctx, g, form) });

  // 4. The public page for phones: off by default; its address (with the same arguments, never the secret) only once it is on.
  blocks.push({ type: "heading", text: ctx.t("pubTitle") });
  blocks.push({
    type: "table", columns: [ctx.t("pubColumn"), ctx.t("pubShownColumn")], rowIds: ["public"],
    rows: [[ctx.t("pubRow"), { text: c.public ? ctx.t("pubOn") : ctx.t("pubOff"), switch: { on: c.public, action: "setPublic", label: ctx.t("pubRow"), onText: ctx.t("pubOn"), offText: ctx.t("pubOff") } }]],
  });
  // Colour, background and shadow follow the phone's theme on that page: they are not written in its address.
  const pubArgs = E.argsQuery({ ...g.values, c: E.ARGS.c.def, bg: E.ARGS.bg.def, sh: E.ARGS.sh.def });
  if (c.public) blocks.push({ type: "copy", label: ctx.t("pubAddress"), text: `${ctx.api.siteUrl}/m/${ctx.instance.key}/chat${pubArgs ? `?${pubArgs}` : ""}` });
  return blocks;
}

export const actions = {
  async setPublic(ctx, values) {
    const on = String(values?.enabled ?? "") === "1";
    await S.setPublic(ctx, on);
    return { ok: on ? ctx.t("pubDoneOn") : ctx.t("pubDoneOff") };
  },
  async newAddress(ctx) {
    const s = await S.newSecret(ctx);
    if (!s) return { error: ctx.t("renewFailed") };
    return { ok: ctx.t("renewDone"), redirect: "?show=1" };
  },
};

/* ───────────── The public page for phones ───────────── */

export async function publicPage(ctx, query = new URLSearchParams()) {
  const nonce = randomBytes(16).toString("base64");
  const site = await Promise.resolve().then(() => ctx.api.site?.(ctx.locale)).catch(() => null);
  const name = String(site?.name ?? "").slice(0, 80);
  const title = name ? ctx.t("pubPageTitle", { site: name }) : ctx.t("pubPageTitleAlone");
  // The same arguments as the OBS link; the colours, the background and the shadow follow the phone's theme (light or dark), so that the page stays readable.
  const cfg = E.configOf(ctx, {
    look: E.lookOf(E.readArgs(query).values), feed: `/m/${ctx.instance.key}/feed?pub=1&lang=${encodeURIComponent(ctx.locale)}`,
    site: { light: E.PUBLIC_THEMES.light, dark: E.PUBLIC_THEMES.dark },
  });
  const body = `<!doctype html><html lang="${E.esc(ctx.locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${E.esc(title)}</title><style nonce="${nonce}">${E.publicCss()}</style></head><body>`
    + `<header class="pub-bar"><h1>${E.esc(title)}</h1><button type="button" class="pub-btn" id="ch-freeze" aria-pressed="false">${E.esc(ctx.t("pub_freeze"))}</button></header>`
    + `<p class="pub-slow" id="ch-slow" role="status" hidden>${E.esc(ctx.t("pubSlow"))}</p>`
    + `<main class="pub-main"><div id="ch-root"></div><p class="pub-empty" id="ch-empty">${E.esc(ctx.t("pubEmpty"))}</p></main><div class="sr" id="ch-said" role="status"></div>`
    + `<script type="application/json" id="ch-cfg">${E.safeJson(cfg)}</script><script nonce="${nonce}">${E.PAGE_SCRIPT}</script></body></html>`;
  return { body, nonce };
}
