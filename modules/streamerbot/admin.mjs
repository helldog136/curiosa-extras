// The admin page: the state of the link (one `connection` card), the big "Cut everything" button, the allowed actions, the test, the signals received, the log.
// Written for a person who is not technical: the person's words, no jargon (R9), and each problem says what to do.
const v = new URL(import.meta.url).search; // the module version is passed on to neighbour files (otherwise an update would keep the old code in cache)
const B = await import(`./bridge.mjs${v}`);
const S = await import(`./store.mjs${v}`);
const { liveNow, GRACE_MS } = await import(`./live.mjs${v}`);
const { csharp, signalCsharp, baseOf } = await import(`./script.mjs${v}`);
const { settingsOf } = await import(`./settings.mjs${v}`);
const { allowList } = await import(`./allow.mjs${v}`);

export const BOT_TAB = "?tab=rewards";
export const DOCS_URL = "https://docs.streamer.bot/api/sub-actions/core/network/fetch-url";

const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;

/** A precision kept out of the page (R32): a "?" reachable with the keyboard, read by screen readers (aria-label) and shown on hover (title). */
const TIP_CSS = `<style>.sb-tip{display:inline-flex;align-items:center;justify-content:center;width:1.25rem;height:1.25rem;margin-left:.35rem;border-radius:999px;border:1px solid currentColor;font-size:.75rem;font-weight:700;opacity:.75;cursor:help;vertical-align:middle}.sb-tip:focus-visible{outline:2px solid currentColor;outline-offset:2px;opacity:1}</style>`;
/** In a connection card, the core renders a `copy` block as a plain paragraph (core 0.53.0): a long secret address has no break and would widen the page on a phone (R27).
 * This rule, scoped to the cards that carry the marker, lets it wrap anywhere. */
const WRAP = `<style>section:has(.sb-wrap) p,section:has(.sb-wrap) pre{overflow-wrap:anywhere;word-break:break-word}</style><span class="sb-wrap" hidden></span>`;
const tip = (text) => `<span class="sb-tip" tabindex="0" role="img" title="${esc(text)}" aria-label="${esc(text)}">?</span>`;
/** **bold** in a short sentence of ours (no other markup): escaped first. */
const bold = (text) => esc(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");

export function ago(ctx, ms, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  let rtf;
  try { rtf = new Intl.RelativeTimeFormat(typeof ctx.locale === "string" && ctx.locale ? ctx.locale : "en", { numeric: "auto" }); } catch { rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" }); }   // the person's language, whatever it is
  if (s < 45) return rtf.format(-s, "second");
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  return rtf.format(-Math.round(s / 86400), "day");
}

/* ───────────── What the page knows ───────────── */

export async function overview(ctx, now = Date.now()) {
  const live = await liveNow(ctx, now);
  const core0 = await S.peek(ctx, "core");
  const allowed = await allowList(ctx, core0, now);
  return S.transact(ctx, async (db) => {
    const core = await db.core();
    const open = await B.openNow(db, live, { note: false });
    const seen = B.lastSeenOf(ctx, core);
    return {
      now, enabled: core.enabled !== false, stoppedAt: core.stoppedAt, stoppedBy: core.stoppedBy,
      paired: core.paired ? { at: core.paired.at } : null,
      pending: core.pending && core.pending.expiresAt > now ? { code: core.pending.code, expiresAt: core.pending.expiresAt } : null,
      lastSeenAt: seen || null, online: !!seen && now - seen <= B.OFFLINE_MS,
      live, open, graceOnly: open && !live.live,
      queued: (await db.queue()).items.length, lines: (await db.log()).lines.slice(),
      allowed, unmapped: core.unmapped.slice(0, S.LIMITS.unmapped),
      eventOn: !!core.eventHash, eventAt: core.eventAt || 0, signals: core.signals.slice(),
    };
  }, { now });
}

/* ───────────── Log sentences ───────────── */

// Every key written in full (the conformance kit reads the keys as strings in the code).
const REFUSED = { off: "res_refused_off", offline: "res_refused_offline", not_live: "res_refused_not_live", busy: "res_refused_busy", unknown_key: "res_refused_unknown_key", not_paired: "res_refused_not_paired" };
const TEST_REFUSED = { off: "test_off", offline: "test_offline", busy: "test_busy", unknown_key: "test_unknown_key", not_paired: "test_not_paired" };   // a test is never refused for not being live
const SYSTEM = { pair_code: "ev_pair_code", paired: "ev_paired", repaired: "ev_repaired", unpaired: "ev_unpaired", pair_locked: "ev_pair_locked", stop: "ev_stop", start: "ev_start", event_on: "ev_event_on", event_new: "ev_event_new", event_off: "ev_event_off" };
function resultText(ctx, l) {
  const t = ctx.t;
  switch (l.status) {
    case "queued": return t("res_queued");
    case "delivered": return t("res_delivered");
    case "done": return t("res_done");
    case "failed": return t("res_failed");
    case "expired": return t("res_expired");
    case "ignored": return t(l.code === "unmapped" ? "res_unmapped" : "res_failed");
    case "refused": return t(Object.hasOwn(REFUSED, l.code) ? REFUSED[l.code] : "res_refused_off");
    default: return "";
  }
}
const systemText = (ctx, l) => ctx.t(Object.hasOwn(SYSTEM, l.event) ? SYSTEM[l.event] : "ev_other");

export function refusalText(ctx, r) {
  if (r.reason === "rate") return ctx.t("test_rate", { seconds: r.retryAfter ?? 3 });
  return ctx.t(Object.hasOwn(TEST_REFUSED, r.reason) ? TEST_REFUSED[r.reason] : "test_off");
}

/* ───────────── Blocks ───────────── */

/** The code to paste into Streamer.bot, while a pairing code waits. */
function codeBlocks(ctx, o) {
  const t = ctx.t;
  if (!o.pending) return [];
  return [{ type: "copy", text: csharp({ base: baseOf(ctx), code: o.pending.code }), label: t("wiz_code_label", { minutes: Math.max(1, Math.ceil((o.pending.expiresAt - o.now) / 60_000)) }) }];
}

/** The three steps, shown only while Streamer.bot is not paired (inside the `connection` card: the core hides them once it is). */
function wizardBlocks(ctx, o) {
  const t = ctx.t;
  return [
    { type: "html", html: `${TIP_CSS}${WRAP}<p>${bold(t("wiz_1"))}${tip(t("wiz_1_tip"))}</p>` },
    { type: "markdown", text: t("wiz_2") },
    ...codeBlocks(ctx, o),
    { type: "adminForm", action: "pair", submitLabel: t(o.pending ? "wiz_again" : "wiz_make"), fields: [] },
    { type: "markdown", text: t("wiz_3", { seconds: settingsOf(ctx).pollSeconds }) },
  ];
}

/** The state of the link, in the three words of the core (R33). */
function connectionBlock(ctx, o, manage) {
  const t = ctx.t;
  // `summary: ""` while not configured: the core never shows it then, and the kit's R33c check (core 0.53.0) reads a missing summary as the text "undefined",
  // so two cards not configured in a row would look like the same line twice.
  const base = { type: "connection", id: "sb", title: t("conn_title"), summary: "" };
  // The core kit (R33a) asks for a reason when not configured: it says WHAT is missing, never "not paired" again (the chip says that).
  if (!o.paired) return { ...base, state: "notConfigured", reason: t("conn_missing"), setup: manage ? wizardBlocks(ctx, o) : [] };
  const summary = o.lastSeenAt ? t("conn_summary", { when: ago(ctx, o.lastSeenAt, o.now) }) : t("conn_summary_paired", { when: ago(ctx, o.paired.at, o.now) });
  const edit = manage ? { edit: { href: "?edit=sb", label: t("edit_btn") } } : {};
  if (!o.enabled) return { ...base, state: "degraded", summary, reason: t("conn_cut"), ...(o.stoppedAt ? { since: new Date(o.stoppedAt).toISOString() } : {}), ...(manage ? { primary: { label: t("big_start"), action: "start" } } : {}), ...edit };
  if (!o.online) return { ...base, state: "degraded", summary, reason: t(o.lastSeenAt ? "conn_lost" : "conn_never"), ...(manage ? { primary: { label: t("wiz_again"), action: "pair" } } : {}), ...edit };
  return { ...base, state: "configured", summary, ...edit, ...(manage && o.lines.length ? { menu: [clearMenu(ctx, o)] } : {}) };
}
const clearMenu = (ctx, o) => ({ label: ctx.t("jr_clear"), action: "clearLog", confirm: ctx.t("jr_clear_confirm", { n: o.lines.length }), danger: true });

function editDialog(ctx) {
  const t = ctx.t;
  return { type: "adminForm", action: "pair", presentation: "dialog", cancelHref: "?", title: t("edit_title"), submitLabel: t("edit_submit"), fields: [],
    secondaryAction: { label: t("unpair_btn"), action: "unpair", confirm: t("unpair_confirm") } };
}

const BIG_CSS = `<style>
form:has(input[name="sb_big"]){padding:1rem}
form:has(input[name="sb_big"]) button{width:100%;min-height:4.5rem;font-size:1.5rem;font-weight:800;border-radius:1rem}
form:has(input[name="sb_big"]) button{background:#b91c1c!important;color:#fff!important;border-color:#7f1d1d!important}
form:has(input[name="sb_big"]) button:focus-visible{outline:3px solid currentColor;outline-offset:3px}
</style>`;

/** The emergency stop, once there is something to cut. Resuming is the fix of the state card. */
function bigButton(ctx, o) {
  if (!o.paired || !o.enabled) return [];
  if (!can(ctx, "sb.stop")) return [{ type: "markdown", text: ctx.t("big_no_right") }];
  return [{ type: "html", html: BIG_CSS }, { type: "adminForm", action: "stop", submitLabel: ctx.t("big_stop"), fields: [{ name: "sb_big", kind: "hidden", value: "stop" }] }];
}

function liveBlocks(ctx, o) {
  const t = ctx.t, l = o.live;
  if (l.source === "none") return [{ type: "markdown", text: t("live_none") }, { type: "suggestInstall", service: "twitch.live", reason: t("live_reason") }, { type: "suggestInstall", service: "youtube.live", reason: t("live_reason_youtube") }];
  if (l.source === "unknown") return [{ type: "markdown", text: t("live_unknown") }];
  if (l.live) return [];   // all is well: nothing to say (R33)
  if (o.graceOnly) return [{ type: "markdown", text: t("live_grace", { minutes: Math.round(GRACE_MS / 60_000) }) }];
  return [{ type: "markdown", text: t("live_no") }];
}

/** The allowed actions: one table (R30), the origin as a written and coloured chip, live search (R15). */
function allowBlocks(ctx, o, botPath) {
  const t = ctx.t;
  const manage = can(ctx, "sb.manage");
  // Only the exception is written (R14): a name that comes from the Twitch bot, with a link to where it is set (R30). A name added here says nothing.
  const origin = (a) => a.from === "bot" ? { text: t("from_bot"), badge: "info", ...(botPath ? { href: `${botPath}${BOT_TAB}`, title: t("from_bot_tip") } : {}) } : "";
  const mixed = new Set(o.allowed.map((a) => a.from)).size > 1, fromBot = o.allowed.some((a) => a.from === "bot");   // no origin column when every name was added here
  return [
    { type: "heading", text: t("allow_title") },
    { type: "table", columns: [t("allow_col_name"), ...(fromBot ? [t("allow_col_from")] : [])], searchable: true, ...(mixed ? { filters: [{ column: 1 }] } : {}), truncate: [0], empty: t("allow_empty"),
      rowIds: o.allowed.map((a) => a.name), rows: o.allowed.map((a) => [a.name, ...(fromBot ? [origin(a)] : [])]),
      ...(manage ? { rowActions: [{ label: t("allow_remove"), action: "allowRemove", danger: true, confirm: t("allow_remove_confirm") }] } : {}) },
    ...(manage ? [{ type: "adminForm", action: "allowAdd", submitLabel: t("allow_add_btn"), fields: [{ name: "name", label: t("allow_f_name"), required: true, help: t("allow_f_help"), example: t("allow_f_example") }] }] : []),
  ];
}

/** "Not found in Streamer.bot": names the site sent and Streamer.bot could not run (20 at most, latest first). */
function unmappedBlocks(ctx, o) {
  const t = ctx.t;
  if (!o.unmapped.length) return [];
  return [{ type: "markdown", text: t("unm_line", { names: o.unmapped.slice(0, 5).map((u) => u.name).join(", ") }) }];
}

function testBlocks(ctx, o) {
  const t = ctx.t;
  if (!can(ctx, "sb.test") || !o.paired || !o.allowed.length) return [];
  return [
    { type: "heading", text: t("test_title") },
    { type: "adminForm", action: "test", submitLabel: t("test_btn"), fields: [
      { name: "name", kind: "select", label: t("test_f_name"), value: o.allowed[0].name, options: o.allowed.map((a) => ({ value: a.name, label: a.name })) },
    ] },
  ];
}

/** Signals from Streamer.bot (scene, game, events): one more connection card. Not configured until the first signal arrives (R33.6: exact). */
function eventBlock(ctx, o, manage) {
  const t = ctx.t;
  const base = { type: "connection", id: "events", title: t("ev_title"), summary: "" };   // see connectionBlock
  const since = o.signals.filter((s) => s.at >= o.eventAt);
  if (!o.eventOn) return { ...base, state: "notConfigured", reason: t("ev_missing"), setup: manage ? [{ type: "adminForm", action: "eventOn", submitLabel: t("ev_make"), fields: [] }] : [] };
  if (!since.length) return { ...base, state: "notConfigured", reason: t("ev_waiting"), setup: manage ? o.eventSetup ?? [] : [] };
  const scene = since.find((s) => s.kind === "scene"), game = since.find((s) => s.kind === "game"), last = since[0];
  const parts = [scene && t("ev_sum_scene", { value: scene.value }), game && t("ev_sum_game", { value: game.value })].filter(Boolean);
  if (!parts.length) parts.push(t("ev_sum_event", { name: last.name }));
  return { ...base, state: "configured", summary: `${parts.join(" · ")} · ${ago(ctx, last.at, o.now)}`, ...(manage ? { edit: { href: "?edit=events", label: t("edit_btn") } } : {}) };
}
async function eventSetup(ctx) {
  const t = ctx.t;
  const core = await S.peek(ctx, "core");
  const address = await B.eventAddress(ctx, core);
  if (!address) return [{ type: "markdown", text: t("ev_lost") }, { type: "adminForm", action: "eventOn", submitLabel: t("ev_make"), fields: [] }];
  // Scene and game: a C# POST (JSON), never a variable put into an address (a scene "Jeu & Chat" would be cut). A named event: Fetch URL with a fixed name.
  return [
    { type: "html", html: WRAP },
    { type: "markdown", text: t("ev_step_1") },
    { type: "copy", text: signalCsharp({ address }), label: t("ev_code_label") },
    { type: "markdown", text: t("ev_step_2") },
    { type: "copy", text: `${address}?kind=event&name=raid`, label: t("ev_copy_label") },
  ];
}
function eventDialog(ctx) {
  const t = ctx.t;
  return { type: "adminForm", action: "eventOn", presentation: "dialog", cancelHref: "?", title: t("ev_edit_title"), submitLabel: t("ev_new"), fields: [],
    secondaryAction: { label: t("ev_off_btn"), action: "eventOff", confirm: t("ev_off_confirm") } };
}

function journalHtml(ctx, o) {
  const t = ctx.t;
  const rows = o.lines.slice(0, 50).map((l) => {
    const when = esc(ago(ctx, l.at, o.now));
    if (l.kind === "system") return `<li class="sj-row sj-sys"><span class="sj-when">${when}</span><span class="sj-what">${esc(systemText(ctx, l))}</span></li>`;
    const tone = l.status === "done" ? "ok" : ["refused", "failed", "expired", "ignored"].includes(l.status) ? "bad" : "mid";
    return `<li class="sj-row sj-${tone}"><span class="sj-when">${when}</span><span class="sj-what"><b>${esc(l.name)}</b>${l.test ? ` <b class="sj-pill">${esc(t("jr_test"))}</b>` : ""}${l.viewer ? ` <span class="sj-who">${esc(l.viewer)}</span>` : ""}</span><span class="sj-res">${esc(resultText(ctx, l))}</span></li>`;
  });
  const css = `<style>
.sj{list-style:none;margin:0;padding:0;border:1px solid rgba(128,128,128,.35);border-radius:.75rem;overflow:hidden}
.sj-row{display:grid;grid-template-columns:9.5rem 1fr;gap:.15rem .75rem;padding:.65rem .8rem;border-top:1px solid rgba(128,128,128,.25);font-size:.92rem;align-items:baseline}
.sj-row:first-child{border-top:0}
.sj-when{opacity:.75;white-space:nowrap}
.sj-res{grid-column:2;font-weight:600}
.sj-ok .sj-res{color:#15803d}.sj-bad .sj-res{color:#b91c1c}
@media (prefers-color-scheme:dark){.sj-ok .sj-res{color:#4ade80}.sj-bad .sj-res{color:#f87171}}
:root[data-theme="dark"] .sj-ok .sj-res{color:#4ade80}:root[data-theme="dark"] .sj-bad .sj-res{color:#f87171}
:root[data-theme="light"] .sj-ok .sj-res{color:#15803d}:root[data-theme="light"] .sj-bad .sj-res{color:#b91c1c}
.sj-sys .sj-what{opacity:.85;font-style:italic;grid-column:2}
.sj-pill{display:inline-block;padding:0 .5rem;border-radius:999px;background:rgba(128,128,128,.25);font-size:.8em}
.sj-who{opacity:.8}.sj-what{overflow-wrap:anywhere}
@media (max-width:520px){.sj-row{grid-template-columns:1fr}.sj-res{grid-column:1}.sj-sys .sj-what{grid-column:1}}
</style>`;
  return `${css}<ul class="sj" aria-label="${esc(t("jr_title"))}">${rows.join("")}</ul>`;
}

function journalBlocks(ctx, o) {
  const t = ctx.t;
  if (!o.lines.length) return [];
  // How long the lines are kept is a precision (tip); "Clear the log" is in the menu of the Streamer.bot card.
  return [{ type: "html", html: `${TIP_CSS}<h2 class="mt-6 text-xl font-semibold">${esc(t("jr_title"))}${tip(t("jr_keep"))}</h2>${journalHtml(ctx, o)}` }];
}

export async function panel(ctx, { query } = {}) {
  const o = await overview(ctx);
  const manage = can(ctx, "sb.manage");
  const botPath = await pathOf(ctx, "twitch-bot");
  if (o.eventOn && !o.signals.some((s) => s.at >= o.eventAt)) o.eventSetup = await eventSetup(ctx);
  return [
    connectionBlock(ctx, o, manage),
    ...(o.paired && manage && query?.edit === "sb" ? [editDialog(ctx)] : []),
    ...(o.paired && manage ? codeBlocks(ctx, o) : []),
    ...bigButton(ctx, o),
    ...(o.paired ? liveBlocks(ctx, o) : []),
    ...unmappedBlocks(ctx, o),
    ...(o.paired ? allowBlocks(ctx, o, botPath) : []),
    ...testBlocks(ctx, o),
    eventBlock(ctx, o, manage),
    ...(manage && query?.edit === "events" && o.eventOn ? [eventDialog(ctx)] : []),
    ...journalBlocks(ctx, o),
  ];
}

/** The admin page of the first installed `module` ("/admin/…"), or null. Bounded to 2 s. */
export async function pathOf(ctx, module) {
  let t;
  try {
    const list = await Promise.race([Promise.resolve().then(() => ctx.api.instances.list({ module })).catch(() => []), new Promise((r) => { t = setTimeout(() => r([]), 2000); t.unref?.(); })]);
    const path = Array.isArray(list) ? list.find((i) => !i?.module || i.module === module)?.adminPath : null;
    return typeof path === "string" && path.startsWith("/admin/") ? path : null;
  } catch { return null; } finally { clearTimeout(t); }
}

export const badge = async (ctx) => (await S.peek(ctx, "core")).enabled === false ? 1 : 0;

/* ───────────── Actions ───────────── */

const ALLOW_ERRORS = { empty: "allow_e_empty", long: "allow_e_long", dup: "allow_e_dup", too_many: "allow_e_many" };

export const actions = {
  stop: { right: "sb.stop", run: async (ctx) => { await B.stop(ctx, { by: "admin" }); return {}; } },   // the page shows the new state: no sentence repeats it
  start: { right: "sb.manage", run: async (ctx) => { await B.start(ctx, { by: "admin" }); return {}; } },   // the page shows the new state: no sentence repeats it
  pair: { right: "sb.manage", run: async (ctx) => { await B.createPairing(ctx); return { ok: ctx.t("done_pair") }; } },
  unpair: { right: "sb.manage", run: async (ctx) => { await B.unpair(ctx); return {}; } },   // the page shows the new state: no sentence repeats it
  eventOn: { right: "sb.manage", run: async (ctx) => { const r = await B.createEventAddress(ctx); return r.ok ? { ok: ctx.t("done_event_on") } : { error: ctx.t("err_event") }; } },
  eventOff: { right: "sb.manage", run: async (ctx) => { await B.removeEventAddress(ctx); return {}; } },   // the page shows the new state: no sentence repeats it
  allowAdd: {
    right: "sb.manage",
    run: async (ctx, values) => {
      const r = await B.allowAdd(ctx, values.name);
      return r.ok ? {} : { errors: { name: ctx.t(ALLOW_ERRORS[r.code] ?? "allow_e_empty", { max: 60, limit: S.LIMITS.allowed }) } };
    },
  },
  allowRemove: {
    right: "sb.manage",
    run: async (ctx, values) => {
      const r = await B.allowRemove(ctx, String(values.id ?? ""));
      return r.ok ? {} : { error: ctx.t("allow_e_from_bot") };
    },
  },
  clearLog: { right: "sb.manage", run: async (ctx) => { await S.transact(ctx, async (db) => { (await db.log()).lines = []; }); return {}; } },   // the page shows the new state: no sentence repeats it
  test: {
    right: "sb.test",
    run: async (ctx, values) => {
      const r = await B.testSend(ctx, { name: String(values.name ?? "") });
      if (r.ok) return { ok: ctx.t("done_test") };
      if (r.reason === "unknown_key") return { errors: { name: ctx.t("test_unknown_key") } };
      return { error: refusalText(ctx, r) };
    },
  },
};
