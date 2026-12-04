// La page d'administration du bot : arrêt d'urgence, « le bot écoute ? », résumé de toutes les commandes, partenaires, réseaux, journal. Modifier ou créer une commande ouvre une FENÊTRE
// au-dessus de la page (`presentation: "dialog"`, cœur 0.6.7) : la liste garde sa recherche, son filtre et sa place.
// Pensée pour une personne qui n'est pas technicienne : des phrases, pas de jargon, et chaque problème dit quoi faire.
const v = new URL(import.meta.url).search; // la version du module se propage aux fichiers voisins (sinon l'ancien code resterait en cache après une mise à jour)
const { catalog, loadConfig, proposeNetwork, saveCommand, saveSourced, removeCustom } = await import(`./commands.mjs${v}`);
const { settingsOf } = await import(`./settings.mjs${v}`);
const src = await import(`./sources.mjs${v}`);
const st = await import(`./state.mjs${v}`);
const { diagnose, ensureListening, ensureRedeemListening, ensureFeedListening, missingFor } = await import(`./listen.mjs${v}`);
const { shownFor, used } = await import(`./variables.mjs${v}`);
const { reopenLabel, parsePeriodValue, periodError } = await import(`./period.mjs${v}`);
const { saveError } = await import(`./errors.mjs${v}`);
const { preview } = await import(`./engine.mjs${v}`);
const K = await import(`./adminkit.mjs${v}`);
const CU = await import(`./commandsUi.mjs${v}`);
const FU = await import(`./formsUi.mjs${v}`);
const RA = await import(`./rewardsAdmin.mjs${v}`);
const TA = await import(`./timersAdmin.mjs${v}`);
const CO = await import(`./collab.mjs${v}`);
const COU = await import(`./collabUi.mjs${v}`);
const W = await import(`./words.mjs${v}`);
const FEED = await import(`./chatfeed.mjs${v}`);
const MD = await import(`./media.mjs${v}`);

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const cut = (v, n) => { const s = String(v ?? ""); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const SERVICE = "twitch.api";

/** La section que ce module ajoute à la fiche d'un partenaire (déclarée dans `entryPanels` de module.json) : son identifiant et son adresse dans la fiche. */
export const PANEL_ID = "chat-command";
const panelAnchor = (ctx) => `panel-${ctx.instance.key}-${PANEL_ID}`.replace(/[^a-zA-Z0-9_-]/g, "-");
/** Le lien « Modifier » d'un partenaire : sa fiche, ouverte sur la section de la commande (la fiche ajoute elle-même l'étiquette du contenu dans l'adresse). */
const partnerHref = (ctx) => `/admin/entries/{id}#${panelAnchor(ctx)}`;

/** Le bouton « Autoriser chez Twitch » : un lien (adresse construite par Chaîne Twitch) habillé aux couleurs de l'administration. */
const button = (label, href, title = "") => ({ type: "html", html: `<p><a data-twitch-connect href="${esc(href)}"${title ? ` title="${esc(title)}"` : ""} style="display:inline-block;padding:.65rem 1.25rem;border-radius:.75rem;background:var(--v-accent);color:var(--v-accent-fg);font-weight:600;text-decoration:none">${esc(label)}</a></p>` });

/* ───────────── Messages d'erreur d'enregistrement ───────────── */

export { saveError };

/* ───────────── Le décor commun ───────────── */

/** Tout ce que la page et les actions ont besoin de savoir, lu une fois. */
export async function context(ctx, { declare = true } = {}) {
  const s = settingsOf(ctx);
  const d = await diagnose(ctx, s, { declare });
  const sources = await src.gather(ctx, d.channel ?? null);
  const cfg = (await loadConfig(ctx)).data;
  const list = catalog(cfg, sources, ctx.t, { timeZone: s.timeZone });
  let lib = null;   // the library of the alerts overlay is only asked when something needs it (a media is being saved)
  const library = (o) => (o?.fresh ? (lib = MD.library(ctx)) : (lib ??= MD.library(ctx)));   // `fresh`: asked again after the overlay kept new files
  return { ctx, s, d, sources, cfg, list, words: W.wordCatalog(cfg), library, env: { src: sources, t: ctx.t, prefix: s.prefix, library } };
}

/* ───────────── Top of the page: ONE connection block (chat listening) and the emergency stop ───────────── */

/**
 * The address of the Twitch authorisation. `force` and the missing `scopes`: the connector offers the link even when it believes the connection is fine; without a link
 * the page of the connector is the way. { url, label } or null.
 */
async function connectTarget(ctx, d, slot, { first = false, scopes = [] } = {}) {
  if (!d.channel) return null;
  let r = null;
  try { r = (await ctx.api.services.callAll(SERVICE, "connectLink", { channel: d.channel, slot, force: true, scopes, returnTo: `/admin/instances/${ctx.instance.id}` })).find((x) => x.ok && x.value?.ok); } catch { r = null; }
  if (r?.value?.url) return { url: r.value.url, label: ctx.t(first ? (slot === "bot" ? "connect_bot_btn" : "connect_btn") : "connect_again_btn") };
  const page = (slot === "bot" ? d.bot : d.main)?.adminPath ?? d.main?.adminPath;
  return page ? { url: page, label: ctx.t("connect_fallback") } : null;
}
/** The button to Twitch, as a block (first connection: the plain verb; otherwise "Authorize again with Twitch"). The steps are in the tooltip. */
async function connectBlocks(ctx, d, slot, opts) {
  const target = await connectTarget(ctx, d, slot, opts);
  return target ? [button(target.label, target.url, ctx.t(slot === "bot" ? "connect_bot_tip" : "connect_tip"))] : [];
}

/** The code that says where the listening stands. */
const listenCode = (d, state) => (d.code !== "ready" ? d.code : (state.sub ?? {}).code ?? "unknown");
const NEEDS_SETUP = new Set(["need_connect", "creds_missing", "no_channel", "bot_need_connect"]);
const REPAIR = new Set(["revoked", "refused"]);

/**
 * The state of the chat in the three words of the core (R33): configured = one line (who answers, last message), degraded = the reason and the fix, not configured = the steps.
 * "Edit" leads to the settings; the account of the bot (when another account answers) is folded in: its summary, its disconnection in the menu "⋯", its setup while it is missing.
 */
async function chatConnection(ctx, info, state) {
  const t = ctx.t, { s, d } = info, code = listenCode(d, state), sub = state.sub ?? {};
  const fmt = (at) => new Date(at).toLocaleString(ctx.locale, { dateStyle: "short", timeStyle: "short", timeZone: s.timeZone });
  const base = { type: "connection", id: "chat", title: t("conn_title"), edit: { href: "?tab=settings" } };
  const botLogin = s.replyAs === "bot" && (d.bot?.status === "ok" || d.bot?.status === "more") ? d.bot.login ?? "" : "";
  const menu = botLogin ? [{ label: t("bot_disconnect"), action: "disconnectBot", confirm: t("bot_disconnect_confirm"), danger: true }] : [];
  const summary = [botLogin ? t("conn_via_bot", { login: botLogin }) : "", t(s.onlyWhenLive ? "top_live_only" : "top_always"), state.lastMessageAt ? t("top_last", { when: fmt(state.lastMessageAt) }) : ""].filter(Boolean).join(" · ");
  if (state.muted === true) {
    return { ...base, state: "degraded", summary, reason: t(state.mutedBy === "remote" ? "conn_muted_remote" : "conn_muted"), ...(state.mutedAt ? { since: new Date(state.mutedAt).toISOString() } : {}), primary: { label: t("mute_off_btn"), action: "unmute" }, menu };
  }
  if (code === "listening") return { ...base, state: "configured", summary, menu };
  const failure = sub.failure ? ` ${t(`listen_failure_${sub.failure}`)}` : "";
  const reason = `${t(`listen_${code}`, { detail: state.feedSub?.detail ?? "" })}${failure}`;
  if (NEEDS_SETUP.has(code)) {
    const setup = code === "need_connect" ? await connectBlocks(ctx, d, "main", { first: true, scopes: await missingFor(ctx, s, d, "main") })
      : code === "bot_need_connect" ? [{ type: "markdown", text: t("bot_help") }, ...(await connectBlocks(ctx, d, "bot", { first: true, scopes: await missingFor(ctx, s, d, "bot") }))]
      : code === "creds_missing" ? (d.main?.adminPath ? [{ type: "markdown", text: t("creds_steps", { href: d.main.adminPath }) }] : [])
      : [{ type: "markdown", text: t("no_channel_steps") }];
    return { ...base, state: "notConfigured", reason, setup, edit: undefined };
  }
  let primary = { label: t("conn_check"), action: "check" };
  if (REPAIR.has(code)) primary = { label: t("relisten_btn"), action: "relisten" };
  else if (["need_reconnect", "need_more", "bot_reconnect", "bot_more"].includes(code)) {
    const slot = code.startsWith("bot_") ? "bot" : "main";
    const target = await connectTarget(ctx, d, slot, { scopes: await missingFor(ctx, s, d, slot) });
    if (target) primary = { label: target.label, href: target.url };
  } else if (code === "channel_unknown") primary = { label: t("conn_choose_channel"), href: "?tab=settings" };
  return { ...base, state: "degraded", summary, reason, primary, menu };
}

/**
 * (1.26.0) The state of the chat shared with other modules, in the three words of the core (R33). Only drawn once the person turned the setting on (until then there is nothing to say):
 * configured = one line; degraded = the reason and the way out; not configured = the chat itself is not ready (its own card above says what to do).
 */
async function shareConnection(ctx, info, state) {
  const t = ctx.t, { s, d } = info;
  const base = { type: "connection", id: "share", title: t("share_title"), edit: { href: "?tab=settings" } };
  const r = await FEED.shareState(ctx, s, d, state);   // the same decision as the topic `chat.status` (chatfeed.mjs)
  if (r.state === "configured") return { ...base, state: "configured", summary: t("share_summary") };
  if (r.state === "degraded" && r.code === "silent") return { ...base, state: "degraded", summary: t("share_summary"), reason: t("share_silent"), primary: { label: t("conn_check"), action: "checkShare" } };
  if (r.state === "notConfigured") return { ...base, state: "notConfigured", reason: t("share_need_chat"), setup: [{ type: "markdown", text: t("share_need_chat_step") }], edit: undefined };
  const reason = t(`share_${r.code}`, { detail: state.feedSub?.detail ?? "" });
  let primary = { label: t("conn_check"), action: "checkShare" };
  if (r.code === "need_scope") {
    const target = await connectTarget(ctx, d, "main", { scopes: await missingFor(ctx, s, d, "main") });
    if (target) primary = { label: target.label, href: target.url };
  }
  return { ...base, state: "degraded", summary: t("share_summary"), reason, primary };
}

/**
 * (1.26.2) Finding the chat overlay: one line under the sharing card, only while the sharing is on and the module "chat-overlay" is not installed (the only moment it helps: the chat is
 * shared and nobody reads it). Installed, or sharing off, or the list unreadable: nothing is drawn (R33). The link opens the catalogue's "Add" page filtered on that module.
 */
async function overlayHint(ctx) {
  let list;
  try { list = await ctx.api?.instances?.list?.({ module: "chat-overlay" }); } catch { return []; }
  if (!Array.isArray(list) || list.some((i) => i?.module === "chat-overlay")) return [];
  return [{ type: "markdown", text: ctx.t("overlay_hint", { href: "/admin/extensions/add?q=chat-overlay" }) }];
}

/** The emergency stop: a small button, always visible without scrolling, apart from the state (R24). Muted, the state card resumes. */
const stopButton = (ctx, state) => (state.muted === true ? [] : [K.inlineActions(ctx, K.actionButton({ label: ctx.t("mute_short"), act: "mute", cls: "small ck-danger", fail: ctx.t("err_toggle"), title: ctx.t("mute_tip") }))]);

/** What stays under the card: the outcome of the last attempt at Twitch (refused, expired…), which says what to redo. */
function resultBlocks(ctx, { s, d }) {
  const t = ctx.t, out = [];
  const res = d.main?.result, botRes = d.bot?.result;
  if (res && res.code) out.push({ type: "banner", tone: "warning", text: t(`res_${res.code}`, { login: res.login ?? "" }) });
  if (botRes && botRes.code && s.replyAs === "bot") out.push({ type: "banner", tone: "warning", text: t(`res_${botRes.code}`, { login: botRes.login ?? "" }) });
  return out;
}

/* ───────────── L'état d'une commande, en mots ───────────── */

export function stateLabel(t, c, ctx = null) {
  if (c.state === "on") return t("state_on");
  if (c.state === "off") return t("state_off");
  if (c.state === "outside") return ctx ? reopenLabel(ctx, c.reopen) : t("state_outside");
  return t(`why_${c.why}`);
}
export const words = (prefix, c) => [c.name, ...c.aliases].map((w) => `${prefix}${w}`).join("  ");
export const roleOptions = FU.roleOptions;
/** Les attentes d'une commande (aussi utilisées par la fiche du partenaire). */
export const delayFields = (t, c, s = { cdGlobal: 20, cdUser: 60 }) => [
  { name: "cdGlobal", label: t("f_cd_global"), kind: "number", value: c?.cdGlobal ?? "", help: t("f_cd_help", { n: s.cdGlobal }) },
  { name: "cdUser", label: t("f_cd_user"), kind: "number", value: c?.cdUser ?? "", help: t("f_cd_help", { n: s.cdUser }) },
];
export const varsHelp = (t, kind) => t("f_text_help_vars", { vars: shownFor(kind).map((v) => `{${v}}`).join(" ") });

/* ───────────── Création et modification d'une commande (une fenêtre) ───────────── */

/** L'onglet où la fenêtre s'ouvre : « Timers » quand le lien vient de là (la liste des timers reste derrière), sinon « Commandes ». */
const tabOf = (query) => (query?.tab === "timers" ? "timers" : "use");

/**
 * Le bloc de la fenêtre « Modifier » (un seul formulaire), ou une phrase quand la commande n'existe pas ou a disparu. Ce que l'ancien écran posait AUTOUR du formulaire se range ailleurs :
 * le compteur et le texte d'origine sont deux interrupteurs sous « Plus d'options », « Supprimer » est dans le menu « ⋯ » de la ligne (avec ce qui sera perdu), et l'état (hors période,
 * masquée) est écrit dans la ligne. Le cœur n'a pas encore de texte d'introduction dans une fenêtre : l'information « réseau » devient l'aide du champ « Ce que le bot répond ».
 */
async function editBlocks(ctx, info, key, query) {
  const t = ctx.t, { s, sources, list } = info;
  const [kind, ...rest] = String(key).split(":");
  const id = rest.join(":");
  const tab = tabOf(query);
  if (kind === "word") {
    const w = info.words.find((x) => x.key === key);
    return w ? [CU.wordForm(ctx, info, { mode: "edit", view: w, key, tab })] : [{ type: "banner", tone: "warning", text: t("edit_unknown") }];
  }
  const c = list.find((x) => x.key === key);
  let proposal = null, item = null;
  if (!c && kind === "network") { item = sources.networks.items.find((n) => n.key === id); if (item) proposal = proposeNetwork(item, list, t); }
  if (!c && !proposal) return [{ type: "banner", tone: "warning", text: t("edit_unknown") }];
  if (c?.missing) return [{ type: "banner", tone: "warning", text: t("network_gone") }];
  const view = c ?? { kind, id, name: proposal.name, aliases: proposal.aliases, text: proposal.text, role: "everyone", cdGlobal: null, cdUser: null, enabled: false, vars: { reseau: item.name, lien: String(item.url).replace(/^https?:\/\//i, "") }, label: item?.name ?? id };
  // La commande d'un partenaire se règle dans sa fiche : la fenêtre le dit et son bouton y mène (R30).
  if (kind === "partner") return [CU.partnerStub(ctx, info, { view, key, tab })];
  const source = c?.source ?? item;
  const counter = kind === "custom" && used(view.text).includes("compteur") ? ((await st.readCounters(ctx))[view.key] ?? 0) : null;
  const vars = varsHelp(t, kind);
  const form = CU.commandForm(ctx, info, { mode: "edit", view, key, kind, unsaved: !c, repeatIntent: !!query?.repeat, tab, counter, canReset: kind === "builtin" || kind === "group", varsHelp: kind === "network" && source ? `${t("edit_network_help", { name: source.name })} ${vars}` : vars });
  return [form];
}

function newBlocks(ctx, info, query) {
  if (query?.new === "word") return [CU.wordForm(ctx, info, { mode: "new", view: query.example ? { ...W.examples(ctx.t)[0], role: "everyone" } : { words: [], text: "", role: "everyone" }, tab: tabOf(query) })];
  return [CU.commandForm(ctx, info, { mode: "new", kind: "custom", tab: tabOf(query), varsHelp: varsHelp(ctx.t, "custom"), view: { name: "", text: "", role: "everyone", aliases: [], vars: {} } })];
}

/* ───────────── La page ───────────── */

export async function panel(ctx, { query }) {
  const t = ctx.t;
  const info = await context(ctx);
  info.lib = await info.library();
  let state = await st.readState(ctx);
  // Tout est prêt mais l'écoute n'est pas (ou plus) vérifiée : on la vérifie à l'ouverture de la page (au plus une fois toutes les 2 minutes, et 5 secondes après un « en attente »), pour ne pas faire cliquer pour rien.
  const sub = state.sub ?? {};
  const age = Date.now() - (sub.at ?? 0);
  if (info.d.code === "ready" && (sub.code === "pending" ? age > 5_000 : sub.code !== "listening" ? age > 120_000 : !!sub.who && sub.who !== info.d.senderId)) {   // « en attente » : Twitch a eu le temps de vérifier, on regarde où on en est
    await ensureListening(ctx, info.s, { settle: true }).catch(() => {});
    state = await st.readState(ctx);
  }
  // (1.26.0) The chat feed for other modules: checked when the page opens (like the listening above), and only when the setting is on.
  if (info.s.chatShare && info.d.code === "ready") {
    const fsub = state.feedSub ?? {};
    if (!fsub.at || (fsub.code === "pending" ? Date.now() - fsub.at > 5_000 : fsub.code !== "listening" && Date.now() - fsub.at > 120_000)) { await ensureFeedListening(ctx, info.s, { settle: true }).catch(() => {}); state = await st.readState(ctx); }
  }
  const conn = await chatConnection(ctx, info, state), collab = await CO.current(ctx), working = conn.state !== "notConfigured";   // nothing to stop or to share before the chat is connected
  const blocks = [K.bootstrap(ctx), conn, ...(info.s.chatShare ? [await shareConnection(ctx, info, state), ...(await overlayHint(ctx))] : []), ...(working ? stopButton(ctx, state) : []), ...resultBlocks(ctx, info), ...(working || collab.on ? COU.blocks(ctx, info.s, collab, { open: query?.collab === "1" }) : [])];
  // La fenêtre « Modifier » ou « Nouvelle commande » : le formulaire n'est renvoyé que quand l'adresse le demande (`?edit=…`, `?new=1`) ; la liste est toujours là, dessous.
  const edit = typeof query?.edit === "string" ? query.edit : "";
  if (edit) blocks.push(...(await editBlocks(ctx, info, edit, query)));
  else if (query?.new) blocks.push(...newBlocks(ctx, info, query));
  blocks.push({ type: "heading", text: t("summary_title") }, CU.newLink(ctx, { example: !info.words.length }));
  blocks.push(CU.commandsTable(ctx, info));
  const add = CU.addChooser(ctx, info, { partnerHref: partnerHref(ctx) });
  if (add) blocks.push(add);
  const log = CU.logBlock(ctx, info.s, await st.readLog(ctx));
  if (log) blocks.push(log);
  blocks.push(...(await TA.blocks(ctx, info, query ?? {})));
  blocks.push(...(await RA.blocks(ctx, info, query ?? {})));
  return blocks;
}

/* ───────────── Actions ───────────── */

/** Une erreur d'enregistrement : sous le champ quand on sait lequel (la période), sinon en haut. */
const FIELD_OF = { period: "period", timer_minutes: "repeatEvery", timer_lines: "repeatLines", timer_many: "repeatOn", repeat_kind: "repeatOn", timer_only: "timerOnly" };
const WORD_FIELD = { words_empty: "words", words_many: "words", word_bad: "words", word_taken: "words", reply_or_media: "text", chance: "chance", role: "role", mode: "mode" };
/** The errors of a word go under their field (R22). */
const wordFailed = (ctx, r) => { const f = WORD_FIELD[r.code] ?? (r.code.startsWith("text_") ? "text" : r.code === "delay" ? r.field : r.code.startsWith("media_") ? r.field : null); return f ? { errors: { [f]: saveError(ctx, r) } } : { error: saveError(ctx, r) }; };
const failed = (ctx, r) => (FIELD_OF[r.code] ? { errors: { [FIELD_OF[r.code]]: saveError(ctx, r) } } : r.code?.startsWith("media_") && r.field === "mediaFiles" ? { errors: { mediaFiles: saveError(ctx, r) } } : { error: saveError(ctx, r) });
const can = (ctx) => typeof ctx.can === "function" && ctx.can("timers.manage") === true;
/**
 * Les champs « Répéter automatiquement » du formulaire (interrupteur, durée en secondes, minimum de lignes, quand) → { repeat } ou { bad }. Rien n'est envoyé quand le formulaire n'a pas ces champs
 * (la fiche d'un partenaire) ; une commande sans répétition et un interrupteur éteint : rien ne change. Éteint sur une commande qui se répète : elle est mise en pause (ses réglages restent).
 * Sans le droit « timers.manage », la répétition n'est pas modifiable depuis ce formulaire.
 */
function repeatOf(ctx, v, cur) {
  if (v.repeatEvery === undefined && v.repeatOn === undefined) return {};
  if (!can(ctx)) return {};
  const on = v.repeatOn === "on";
  if (!cur && !on) return {};
  const raw = v.repeatEvery === undefined || v.repeatEvery === "" ? undefined : Number(v.repeatEvery);
  if (raw !== undefined && (!Number.isInteger(raw / 60) || raw < 60)) return { bad: failed(ctx, { code: "timer_minutes" }) };
  return { repeat: { ...(raw !== undefined ? { minutes: raw / 60 } : {}), ...(v.repeatLines !== undefined ? { lines: v.repeatLines } : {}), ...(v.repeatWhen ? { when: v.repeatWhen } : {}), enabled: on } };
}
/** Le champ « période » du formulaire (celui du cœur : 11-01/11-30 ou 2026-11-01/2026-11-30 ; l'ancienne écriture 01/11 - 30/11 est encore lue) → { period } ou { bad } (la phrase d'erreur va sous le champ). Absent : rien ne change. */
function periodOf(ctx, v) {
  if (v.period === undefined) return {};
  const p = parsePeriodValue(v.period);
  return p.ok ? { period: p.value } : { bad: { errors: { period: periodError(ctx, p) } } };
}
/** Une commande « réservée au timer » sans répétition active ne répondrait jamais : l'erreur est sous l'interrupteur « Seulement pour le timer ». */
function timerOnlyCheck(ctx, fields, cur) {
  if (fields.timerOnly !== true) return null;
  const rep = fields.repeat ?? cur;
  return rep ? null : { errors: { timerOnly: ctx.t("err_timer_only") } };
}
/** The media fields of a form → { media } (null = cleared), or {} when the form has none or no alerts overlay answers (the saved choice then stays as it is). */
async function mediaOf(info, v) {
  if (v.mediaFiles !== undefined) {
    // the gallery: addresses of files. Those already in the library are found there; the new ones are kept and named by the overlay (service add, carried with the person).
    const lib = await info.library();
    if (!lib.available) return {};
    let raw = [];
    try { const p = JSON.parse(String(v.mediaFiles || "[]")); raw = Array.isArray(p) ? p : []; } catch { raw = []; }
    const srcs = raw.map((x) => String(typeof x === "string" ? x : x?.src ?? "")).filter(Boolean).slice(0, 60);
    const byUrl = new Map(lib.items.filter((m) => m.url).map((m) => [m.url, m.id]));
    const fresh = srcs.filter((u) => !byUrl.has(u));
    if (fresh.length) {
      const r = await info.ctx.api.services.call(MD.SERVICE, "add", { items: fresh.map((src) => ({ src })) }, { asCaller: true });
      if (r?.ok && r.value?.ok) for (const [src, id] of Object.entries(r.value.ids ?? {})) byUrl.set(src, id);
      await info.library({ fresh: true });
    }
    // an address that could not be kept stays as it is and is refused as "not in the library", under the gallery
    return { media: { visuals: srcs.map((u) => byUrl.get(u) ?? u), pick: v.mediaPick, sound: v.mediaSound ?? "", seconds: v.mediaSeconds ?? "" } };
  }
  if (v.mediaVisual === undefined && v.mediaSound === undefined) return {};
  if (!(await info.library()).available) return {};
  return { media: { visual: v.mediaVisual ?? "", sound: v.mediaSound ?? "", seconds: v.mediaSeconds ?? "" } };
}
/** (1.21.0) The texts placed in the window ("Place the text"): { files, compositions: { [src]: composition | null } }, only when the core marked the gallery (an older core sends no mark: nothing changes). */
function placedOf(v) {
  if (v.mediaFiles__compose !== "1") return null;
  let raw = [];
  try { const p = JSON.parse(String(v.mediaFiles || "[]")); raw = Array.isArray(p) ? p : []; } catch { raw = []; }
  const files = raw.map((x) => String(typeof x === "string" ? x : x?.src ?? "")).filter(Boolean).slice(0, MD.VISUALS_MAX);
  const compositions = Object.fromEntries(raw.filter((x) => x && typeof x === "object" && files.includes(String(x.src))).map((x) => [String(x.src), x.compose && typeof x.compose === "object" ? x.compose : null]));
  return { files, compositions };
}
/** Checks the placed texts before anything is saved (the error goes under the gallery), then saves them once the command or word has its key. */
async function placeCheck(ctx, placed, kind, v) {
  if (!placed) return null;
  const r = await MD.savePlace(ctx, { key: `${kind === "word" ? "word" : "custom"}:new`, kind, label: "", files: placed.files, phrase: String(v.text ?? ""), compositions: placed.compositions, check: true });
  return r.ok || r.code === "unavailable" ? null : { errors: { mediaFiles: ctx.t("media_compose_err") } };
}
async function placeSave(ctx, placed, kind, key, label, v) {
  if (!placed || !key) return;
  await MD.savePlace(ctx, { key, kind, label, files: placed.files, phrase: String(v.text ?? ""), compositions: placed.compositions });
}
const wordFields = async (info, v) => ({ words: v.words ?? "", text: v.text ?? "", role: v.role || "everyone", mode: v.mode === "contains" ? "contains" : "whole", cdGlobal: v.cdGlobal ?? "", cdUser: v.cdUser ?? "", chance: v.chance ?? "", collab: v.collab === "on", ...(await mediaOf(info, v)) });
const parseKey = (k) => { const [kind, ...r] = String(k ?? "").split(":"); return { kind, id: r.join(":") }; };
const fieldsFrom = (v) => ({ ...(v.enabled !== undefined ? { enabled: v.enabled === "on" } : {}), name: v.name, aliases: v.aliases ?? "", text: v.text, role: v.role || "everyone", cdGlobal: v.cdGlobal ?? "", cdUser: v.cdUser ?? "" });

/**
 * Les actions NE redirigent PAS (sauf « Ouvrir la fiche du partenaire ») : une redirection recharge la page et ramène tout en haut. Le cœur rafraîchit la page à la place, et le message
 * de réussite ou d'erreur s'affiche sous le bouton cliqué ; une réussite dans une fenêtre la ferme et marque la ligne enregistrée : la personne reste où elle est.
 */
export const actions = {
  /** One click from a command or word window: the installed alerts overlay gets its copy. The window stays open with what was typed. */
  async setUpAlerts(ctx) {
    const r = await MD.setUpOverlay(ctx);
    return r.ok ? { ok: ctx.t("media_setup_ok") } : { error: ctx.t(r.denied ? "media_setup_denied" : "media_setup_err") };
  },
  async mute(ctx) { await st.setMuted(ctx, true); return { ok: ctx.t("muted_done") }; },
  async unmute(ctx) { await st.setMuted(ctx, false); return { ok: ctx.t("unmuted_done") }; },
  /** Collaboration mode: one press switches it on or off with the saved choices (a repeated press changes nothing). */
  async collabOn(ctx) { await CO.setOn(ctx, true, "admin"); return { ok: ctx.t("co_on_done") }; },
  async collabOff(ctx) { await CO.setOn(ctx, false, "admin"); return { ok: ctx.t("co_off_done") }; },
  async collabSave(ctx, v) {
    const r = CO.check({ ...(v.collabTimers !== undefined ? { timers: v.collabTimers } : { mode: v.collabMode, ratio: v.collabRatio }), factor: v.collabFactor, hours: v.collabHours, quiet: v.collabQuiet === "on" ? "on" : "off" }, CO.choicesOf(await st.readState(ctx)));
    if (!r.ok) return { errors: COU.errors(ctx, r.errors) };
    await CO.saveChoices(ctx, r.value);
    return { ok: ctx.t("co_saved") };
  },
  async check(ctx) {
    const r = await ensureListening(ctx, settingsOf(ctx), { settle: true });
    await ensureRedeemListening(ctx, settingsOf(ctx), { settle: true }).catch(() => {});
    return r.code === "listening" ? { ok: ctx.t("check_ok") } : { ok: ctx.t("check_done") };
  },
  async checkShare(ctx) {
    const r = await ensureFeedListening(ctx, settingsOf(ctx), { settle: true });
    return { ok: ctx.t(r.code === "listening" ? "share_check_ok" : "check_done") };
  },
  async relisten(ctx) {
    const r = await ensureListening(ctx, settingsOf(ctx), { renew: true, settle: true });
    return { ok: ctx.t(r.code === "pending" || r.code === "listening" ? "relisten_ok" : "check_done") };
  },
  async save(ctx, v) {
    const info = await context(ctx, { declare: false });
    const key = v.key ?? v.id;   // la fenêtre envoie les deux (`id` sert à repérer la ligne enregistrée)
    const { kind, id } = parseKey(key);
    const per = periodOf(ctx, v);
    if (per.bad) return per.bad;
    const cur = info.list.find((x) => x.key === key);
    const rep = repeatOf(ctx, v, cur?.repeat ?? null);
    if (rep.bad) return rep.bad;
    const fields = { ...fieldsFrom(v), ...(await mediaOf(info, v)), ...(per.period !== undefined ? { period: per.period } : {}), ...(rep.repeat ? { repeat: rep.repeat } : {}), ...(kind === "custom" && v.repeatEvery !== undefined ? { timerOnly: v.timerOnly === "on" } : {}) };
    if (v.resetText === "on" && (kind === "builtin" || kind === "group") && cur?.defaultText !== undefined) fields.text = cur.defaultText;   // « Rétablir le texte d'origine »
    const bad = timerOnlyCheck(ctx, fields, cur?.repeat ?? null);
    if (bad) return bad;
    const placed = placedOf(v), badPlace = await placeCheck(ctx, placed, "command", v);
    if (badPlace) return badPlace;
    const r = kind === "partner" || kind === "network" ? await saveSourced(ctx, kind, id, fields, info.env) : await saveCommand(ctx, { kind, id }, fields, info.env);
    if (r.ok === false) return failed(ctx, r);
    await placeSave(ctx, placed, "command", key, `${info.s.prefix}${v.name ?? cur?.name ?? ""}`, v);
    if (v.counterReset === "on" && kind === "custom" && cur) await st.setCounter(ctx, cur.key, 0);   // « Remettre le compteur à zéro »
    return { ok: ctx.t("saved") };
  },
  async create(ctx, v) {
    const info = await context(ctx, { declare: false });
    const per = periodOf(ctx, v);
    if (per.bad) return per.bad;
    const rep = repeatOf(ctx, v, null);
    if (rep.bad) return rep.bad;
    const fields = { ...fieldsFrom(v), enabled: true, ...(await mediaOf(info, v)), ...(per.period !== undefined ? { period: per.period } : {}), ...(rep.repeat ? { repeat: rep.repeat } : {}), ...(v.repeatEvery !== undefined ? { timerOnly: v.timerOnly === "on" } : {}) };
    const bad = timerOnlyCheck(ctx, fields, null);
    if (bad) return bad;
    const placed = placedOf(v), badPlace = await placeCheck(ctx, placed, "command", v);
    if (badPlace) return badPlace;
    const r = await saveCommand(ctx, { kind: "custom" }, fields, info.env);
    if (r.ok === false) return failed(ctx, r);
    await placeSave(ctx, placed, "command", r.key, `${info.s.prefix}${v.name ?? ""}`, v);
    return { ok: ctx.t("created") };
  },
  /** L'interrupteur de la liste DIT l'état voulu (`enabled` : « 1 » ou « 0 ») : un double clic ne défait rien. Sans `enabled` (ancien appel), l'état est inversé. */
  async createWord(ctx, v) {
    const info = await context(ctx, { declare: false });
    const placed = placedOf(v), badPlace = await placeCheck(ctx, placed, "word", v);
    if (badPlace) return badPlace;
    const r = await W.saveWord(ctx, {}, { ...(await wordFields(info, v)), enabled: true }, info.env);
    if (r.ok === false) return wordFailed(ctx, r);
    await placeSave(ctx, placed, "word", r.key, String(v.words ?? "").split(/[,\n]/)[0].trim(), v);
    return { ok: ctx.t("word_created") };
  },
  async saveWord(ctx, v) {
    const info = await context(ctx, { declare: false });
    const placed = placedOf(v), badPlace = await placeCheck(ctx, placed, "word", v);
    if (badPlace) return badPlace;
    const r = await W.saveWord(ctx, { id: parseKey(v.id).id }, await wordFields(info, v), info.env);
    if (r.ok === false) return wordFailed(ctx, r);
    await placeSave(ctx, placed, "word", r.key ?? v.id, String(v.words ?? "").split(/[,\n]/)[0].trim(), v);
    return { ok: ctx.t("saved") };
  },
  async toggle(ctx, v) {
    const info = await context(ctx, { declare: false });
    const { kind, id } = parseKey(v.id);
    if (kind === "word") {
      const w = info.words.find((x) => x.key === v.id);
      if (!w) return { error: ctx.t("err_unknown") };
      const want = v.enabled === undefined ? !w.enabled : String(v.enabled) === "1";
      const r = await W.saveWord(ctx, { id }, { enabled: want }, info.env);
      return r.ok === false ? { error: saveError(ctx, r) } : { ok: ctx.t(want ? "word_on" : "word_off", { word: w.name }) };
    }
    const c = info.list.find((x) => x.key === v.id);
    if (!c) return { error: ctx.t("err_unknown") };
    const want = v.enabled === undefined ? !c.enabled : String(v.enabled) === "1";
    const r = kind === "partner" || kind === "network" ? await saveSourced(ctx, kind, id, { enabled: want }, info.env) : await saveCommand(ctx, { kind, id }, { enabled: want }, info.env);
    return r.ok === false ? { error: saveError(ctx, r) } : { ok: ctx.t(want ? "toggled_on" : "toggled_off", { command: `${info.s.prefix}${c.name}` }) };
  },
  /** « Supprimer » du menu de la ligne : seules les commandes à vous se suppriment (les autres se coupent avec l'interrupteur). La ligne envoie sa clé (`custom:…`). */
  async remove(ctx, v) {
    const raw = String(v.id ?? "");
    const { kind, id } = raw.includes(":") ? parseKey(raw) : { kind: "custom", id: raw };
    if (kind === "word") { const w = await W.removeWord(ctx, id); if (w.ok !== false) await MD.forgetPlace(ctx, `word:${id}`); return w.ok === false ? { error: ctx.t("err_unknown") } : { ok: ctx.t("word_deleted") }; }
    if (kind !== "custom") return { error: ctx.t("delete_own_only") };
    const r = await removeCustom(ctx, id);
    if (r.ok !== false) await MD.forgetPlace(ctx, `custom:${id}`);   // its placed texts go with it
    return r.ok === false ? { error: ctx.t("err_unknown") } : { ok: ctx.t("deleted") };
  },
  /** « Ouvrir la fiche du partenaire » : la commande d'un partenaire se règle dans sa fiche (R30). */
  async openPartner(ctx, v) {
    const { kind, id } = parseKey(v.id ?? v.key);
    if (kind !== "partner" || !id) return { error: ctx.t("err_unknown") };
    return { ok: ctx.t("act_open_partner"), redirect: partnerHref(ctx).replace("{id}", encodeURIComponent(id)) };
  },
  ...RA.actions,
  ...TA.actions,
  async clearLog(ctx) { await st.clearLog(ctx); return { ok: ctx.t("log_cleared") }; },
  async disconnectBot(ctx) {
    const info = await context(ctx, { declare: false });
    if (info.d.channel) await ctx.api.services.callAll(SERVICE, "disconnect", { channel: info.d.channel, slot: "bot" });
    return { ok: ctx.t("bot_disconnected") };
  },
};
