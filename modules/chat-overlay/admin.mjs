// The administration page (no script: blocks of the core only) and the public phone page.
// Order (design T-040): where the chat comes from, the size of the OBS source with the address and the exact size to type in OBS, the preview at that size, the phone page.
// The look is set in the « Settings » tab (manifest: 7 simple settings, the rest under « Advanced settings »).
import { randomBytes } from "node:crypto";
const V = new URL(import.meta.url).search;
const F = await import(`./feed.mjs${V}`);
const E = await import(`./engine.mjs${V}`);
const S = await import(`./state.mjs${V}`);

const BOT = "twitch-bot";
const SIZES = ["col", "band", "full", "free"];

const sizeFrom = (query) => (SIZES.includes(String(query?.size ?? "")) ? String(query.size) : "col");
const intIn = (v, min, max) => { const s = String(v ?? "").trim(); if (!/^\d{1,5}$/.test(s)) return null; const n = Number(s); return n >= min && n <= max ? n : null; };
const B = E.FREE_BOUNDS;

/** The size shown: a ready size, or the free one read from the address (checked; a wrong value falls back to 1280 × 720). */
export function dimsOf(query) {
  const size = sizeFrom(query);
  if (size !== "free") return { size, w: E.PRESETS[size].w, h: E.PRESETS[size].h };
  return { size, w: intIn(query?.w, B.wMin, B.wMax) ?? E.PRESETS.free.w, h: intIn(query?.h, B.hMin, B.hMax) ?? E.PRESETS.free.h };
}
const here = (d, extra = "") => `?size=${d.size}${d.size === "free" ? `&w=${d.w}&h=${d.h}` : ""}${extra}`;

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

export async function panel(ctx, { query = {} } = {}) {
  const d = dimsOf(query);
  let secret = await S.currentSecret(ctx);
  if (!secret && !(await S.config(ctx, { fresh: true })).secretHash) secret = await S.newSecret(ctx); // first visit of an instance made before this module knew its hook
  const c = await S.config(ctx, { fresh: true });
  const blocks = [await source(ctx)];

  // 1. The size of the OBS source: one link per ready size, the chosen one marked.
  blocks.push({ type: "heading", text: ctx.t("sizeTitle") });
  blocks.push({
    type: "links",
    items: SIZES.map((s) => {
      const p = E.PRESETS[s];
      const label = s === "free" ? ctx.t("size_free") : ctx.t("sizeItem", { name: ctx.t(`size_${s}`), w: p.w, h: p.h });
      return { label: `${s === d.size ? "✓ " : ""}${label}`, href: s === "free" ? `?size=free&w=${d.size === "free" ? d.w : p.w}&h=${d.size === "free" ? d.h : p.h}` : `?size=${s}` };
    }),
  });
  if (d.size === "free") {
    blocks.push({
      type: "adminForm", action: "freeSize", submitLabel: ctx.t("freeSubmit"), submitStyle: "secondary",
      fields: [
        { name: "w", label: ctx.t("width"), kind: "number", value: String(d.w), min: B.wMin, max: B.wMax, step: 1, unit: "px", example: "1280", required: true },
        { name: "h", label: ctx.t("height"), kind: "number", value: String(d.h), min: B.hMin, max: B.hMax, step: 1, unit: "px", example: "720", required: true },
      ],
    });
  }

  // 2. In OBS: the address (hidden until asked: it must never be on screen), and the exact size to type.
  blocks.push({ type: "heading", text: ctx.t("obsTitle") });
  const base = `${ctx.api.siteUrl}/overlays/${ctx.instance.key}`;
  if (!secret) {
    blocks.push({ type: "banner", tone: "warning", text: ctx.t("addressLost") });
    blocks.push({ type: "adminForm", action: "newAddress", submitLabel: ctx.t("renewSubmit"), fields: [] });
  } else if (query.show === "1") {
    blocks.push({ type: "copy", label: ctx.t("addressLabel"), text: `${base}?k=${secret}&size=${d.size}` });
    blocks.push({ type: "links", items: [{ label: ctx.t("addressHide"), href: here(d) }] });
  } else {
    blocks.push({ type: "markdown", text: ctx.t("addressHidden", { start: `${base}?k=` }) });
    blocks.push({ type: "links", items: [{ label: ctx.t("addressShow"), href: here(d, "&show=1") }] });
  }
  blocks.push({ type: "copy", label: ctx.t("widthObs"), text: String(d.w) });
  blocks.push({ type: "copy", label: ctx.t("heightObs"), text: String(d.h) });

  // 3. The preview at the chosen size: the OBS page itself with sample messages, drawn at the right proportions (the text size follows the frame, like in OBS).
  if (secret) {
    const src = `/overlays/${encodeURIComponent(ctx.instance.key)}?size=${d.size}&demo=1&lang=${encodeURIComponent(ctx.locale)}`; // no secret: the sample mode reads nothing
    const maxH = 720; // a tall frame for a column (400 × 1080: about 0.6 of the real size on a large screen), at most 70 % of the window height
    blocks.push({ type: "heading", text: ctx.t("previewTitle") });
    blocks.push({
      type: "html",
      html: `<figure style="margin:0"><div style="padding:.6rem;border:1px solid var(--v-line,#d5d8e0);border-radius:.75rem;background:repeating-conic-gradient(#cfcfcf 0 25%,#f4f4f4 0 50%) 0 0/16px 16px;display:grid;place-items:center"><iframe title="${E.esc(ctx.t("previewFrame"))}" src="${E.esc(src)}" loading="lazy" referrerpolicy="no-referrer" style="display:block;border:0;background:transparent;width:min(100%,calc(min(${maxH}px,70vh) * ${d.w} / ${d.h}));aspect-ratio:${d.w}/${d.h};height:auto"></iframe></div><figcaption style="margin-top:.4rem;font-size:.9rem;color:var(--v-muted,#6a6057)">${E.esc(ctx.t("previewCaption", { w: d.w, h: d.h }))}</figcaption></figure>`,
    });
  }

  // 4. The public page for phones: off by default; its address only once it is on.
  blocks.push({ type: "heading", text: ctx.t("pubTitle") });
  blocks.push({
    type: "table", columns: [ctx.t("pubColumn"), ctx.t("pubShownColumn")], rowIds: ["public"],
    rows: [[ctx.t("pubRow"), { text: c.public ? ctx.t("pubOn") : ctx.t("pubOff"), switch: { on: c.public, action: "setPublic", label: ctx.t("pubRow"), onText: ctx.t("pubOn"), offText: ctx.t("pubOff") } }]],
  });
  if (c.public) blocks.push({ type: "copy", label: ctx.t("pubAddress"), text: `${ctx.api.siteUrl}/m/${ctx.instance.key}/chat` });

  // 5. A new secret address, in two steps (the OBS sources that use the current one stop).
  if (secret && query.renew === "1") {
    blocks.push({ type: "banner", tone: "warning", text: ctx.t("renewWarning") });
    blocks.push({ type: "adminForm", action: "newAddress", submitLabel: ctx.t("renewSubmit"), cancelHref: here(d), fields: [] });
  } else if (secret) {
    blocks.push({ type: "links", items: [{ label: ctx.t("renewLink"), href: here(d, "&renew=1") }] });
  }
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
  async freeSize(ctx, values) {
    const w = intIn(values?.w, B.wMin, B.wMax), h = intIn(values?.h, B.hMin, B.hMax);
    const errors = {};
    if (w === null) errors.w = ctx.t("errWidth", { min: B.wMin, max: B.wMax });
    if (h === null) errors.h = ctx.t("errHeight", { min: B.hMin, max: B.hMax });
    if (Object.keys(errors).length) return { errors: { ...errors } }; // each message under its field, with an example
    return { redirect: `?size=free&w=${w}&h=${h}` };
  },
};

/* ───────────── The public page for phones ───────────── */

export async function publicPage(ctx) {
  const nonce = randomBytes(16).toString("base64");
  const site = await Promise.resolve().then(() => ctx.api.site?.(ctx.locale)).catch(() => null);
  const name = String(site?.name ?? "").slice(0, 80);
  const title = name ? ctx.t("pubPageTitle", { site: name }) : ctx.t("pubPageTitleAlone");
  const cfg = E.configOf(ctx, {
    size: "free", feed: `/m/${ctx.instance.key}/feed?pub=1&lang=${encodeURIComponent(ctx.locale)}`,
    site: { light: E.PUBLIC_THEMES.light, dark: E.PUBLIC_THEMES.dark },
  });
  cfg.look.lines = 8; cfg.look.dir = "up"; cfg.look.scale = "M"; // the design: 8 lines, newest at the bottom, normal size, whatever the OBS settings
  const body = `<!doctype html><html lang="${E.esc(ctx.locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${E.esc(title)}</title><style nonce="${nonce}">${E.publicCss()}</style></head><body>`
    + `<header class="pub-bar"><h1>${E.esc(title)}</h1><button type="button" class="pub-btn" id="ch-freeze" aria-pressed="false">${E.esc(ctx.t("pub_freeze"))}</button></header>`
    + `<p class="pub-slow" id="ch-slow" role="status" hidden>${E.esc(ctx.t("pubSlow"))}</p>`
    + `<main class="pub-main"><div id="ch-root"></div><p class="pub-empty" id="ch-empty">${E.esc(ctx.t("pubEmpty"))}</p></main><div class="sr" id="ch-said" role="status"></div>`
    + `<script type="application/json" id="ch-cfg">${E.safeJson(cfg)}</script><script nonce="${nonce}">${E.PAGE_SCRIPT}</script></body></html>`;
  return { body, nonce };
}
