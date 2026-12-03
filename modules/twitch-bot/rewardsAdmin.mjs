// L'onglet « Récompenses » de la page du bot : les récompenses en points de chaîne créées par Curiosa, leur état, la création et la modification (de vraies opérations chez Twitch),
// l'état de la maison (Connecteur Home Assistant, facultatif) et le journal des 50 derniers échanges. Les mots sont ceux d'Emma : jamais « jeton », « webhook », « EventSub » ni « clé »
// (la clé technique d'une action n'est montrée qu'en mode avancé : réglage « Montrer les identifiants techniques des actions »).
const v = new URL(import.meta.url).search; // la version du module se propage aux fichiers voisins (sinon l'ancien code resterait en cache après une mise à jour)
const es = await import(`./eventsub.mjs${v}`);
const st = await import(`./state.mjs${v}`);
const R = await import(`./rewards.mjs${v}`);
const J = await import(`./redeem.mjs${v}`);
const A = await import(`./actions.mjs${v}`);
const { settingsOf } = await import(`./settings.mjs${v}`);
const K = await import(`./adminkit.mjs${v}`);
const { accounts, declareScopes, ensureRedeemListening, isPublicSite } = await import(`./listen.mjs${v}`);

const SERVICE = "twitch.api";
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const cut = (x, n) => { const s = String(x ?? ""); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
/** Tous les blocs de cet écran vont dans l'onglet « Récompenses » (cœur 0.2.5). */
const tab = (blocks) => blocks.map((b) => ({ ...b, tab: "rewards" }));
const TAB = "?tab=rewards";
const can = (ctx) => typeof ctx.can === "function" && ctx.can("rewards.manage") === true;

/** Une erreur de création / modification en phrases : { errors: { champ: texte } } ou { error: texte }. */
export function failure(ctx, r) {
  const t = ctx.t;
  switch (r.code) {
    case "na": return { error: t("rw_err_na") };
    case "duplicate": return { errors: { title: t("rw_err_dup") } };
    case "too_many": case "limit": return { error: t("rw_err_too_many", { max: R.MAX_REWARDS }) };
    case "rate": return { error: t("rw_err_rate") };
    case "gone": return { error: t("rw_err_gone") };
    case "unknown": return { error: t("err_unknown") };
    case "refused": return { error: t("rw_err_refused", { detail: cut(r.detail ?? "", 120) }) };
    case "denied": case "need_scope": case "need_connect": case "need_reconnect": return { error: t("rw_err_denied") };
    case "no_channel": case "creds_missing": return { error: t("rw_err_setup") };
    default: return { error: t("rw_err_twitch") };
  }
}

/** Les codes de `R.check` en phrases sous le champ, avec un exemple. */
export function fieldErrors(ctx, codes) {
  const t = ctx.t, out = {};
  for (const [field, code] of Object.entries(codes)) {
    if (field === "vars") continue;
    out[field] = t(`rw_e_${code}`, { max: code.startsWith("an_") ? A.MAX_LABEL : es.LIMITS.title, prompt: es.LIMITS.prompt, vars: codes.vars ?? "", limit: A.MAX_ACTIONS });
  }
  return out;
}

/* ───────────── Les blocs ───────────── */

const adv = (info) => info?.s?.showKeys === true;
/** Le nom d'une action pour la personne : jamais sa clé (sauf, entre parenthèses, en mode avancé). `snap` : le nom gardé dans le journal si l'action a disparu depuis. */
const actionName = (ctx, names, key, { snap, advanced = false } = {}) => {
  const t = ctx.t, name = names.get(key) ?? snap;
  return advanced ? `${name ?? t("rw_action_unknown")} (${key})` : (name ?? t("rw_action_unknown"));
};
/** Ce que la maison dit d'une action : 'unmapped' (pas encore de script relié), 'ok', ou null. */
const linkOf = (state, key) => (R.isHome(key) ? A.linkOf(state, key) : null);
/** La couleur de la pastille « ce qui se passe » : toujours accompagnée du mot écrit. */
const toneOf = (key) => (key === A.BOT_ACTION ? "info" : key === A.ALERT_ACTION ? "neutral" : key.startsWith("lumieres:") ? "accent" : key === A.VOICE_ACTION ? "ok" : "warn");

/** « Que se passe-t-il ? » pour une action déjà choisie : la valeur du choix (et la couleur, pour les lumières). */
export function whatOf(action) {
  if (action === A.BOT_ACTION) return { what: "chat" };
  if (action === A.ALERT_ACTION) return { what: "alert" };
  if (action === A.VOICE_ACTION) return { what: "voice" };
  const m = /^lumieres:([a-z]+)$/.exec(String(action));
  if (m && A.COLORS.includes(m[1])) return { what: "lights", color: m[1] };
  return { what: `named:${action}` };
}
function whatOptions(ctx, namedList, homeInstalled, current, sbOn = false) {
  const t = ctx.t, need = homeInstalled ? "" : ` (${t("rw_needs_home")})`, needSb = sbOn ? "" : ` (${t("rw_needs_sb")})`;
  const out = [
    { value: "chat", label: t("rw_w_chat") },
    { value: "lights", label: `${t("rw_w_lights")}${need}` },
    { value: "voice", label: `${t("rw_w_voice")}${need}` },
    { value: "custom", label: `${t("rw_w_custom")}${need}` },
    { value: "alert", label: t("rw_w_alert") },
    ...(sbOn ? [{ value: "streamerbot", label: t("rw_w_sb") }] : []),   // (1.25.0) a Streamer.bot action, run by its name: offered once the connector is installed
    ...namedList.map((a) => (a.target === A.SB_TARGET ? { value: `named:${a.key}`, label: `${t("rw_w_sb_mine", { name: a.label })}${needSb}` } : { value: `named:${a.key}`, label: `${t("rw_w_mine", { name: a.label })}${need}` })),
  ];
  if (current?.startsWith("named:") && !out.some((o) => o.value === current)) out.push({ value: current, label: t("rw_action_unknown") });   // une action qui n'est plus dans la liste : on la garde visible plutôt que d'en choisir une autre sans le dire
  return out;
}

/**
 * Le formulaire d'une récompense, dans une FENÊTRE au-dessus de la page (`presentation: "dialog"`, cœur 0.6.7). Visibles : Titre, Coût, Ce qui se passe (3). Sous « Plus d'options » :
 * la réponse du bot, la couleur, le nom d'une nouvelle action, le délai de recharge, le texte d'aide, le message du viewer. Tous les contrôles sont ceux du cœur 0.6.0.
 */
function rewardForm(ctx, info, namedList, homeInstalled, doc, sbOn = false) {
  const t = ctx.t, s = info.s;
  const v = doc ?? { title: "", cost: "", cooldown: 0, prompt: "", needsInput: false, action: homeInstalled ? A.lightKey("rouge") : A.BOT_ACTION, reply: "" };
  const w = whatOf(v.action);
  return {
    type: "adminForm", presentation: "dialog", action: doc ? "rewardSave" : "rewardCreate", title: doc ? t("rw_edit_title", { title: doc.title }) : t("rw_new_title"), submitLabel: t(doc ? "rw_save_btn" : "rw_new_btn"), cancelHref: TAB,
    fields: [
      ...(doc ? [{ name: "id", kind: "hidden", value: doc.id }] : []),
      { name: "title", label: t("rw_f_title"), value: v.title, required: true, help: t("rw_f_title_help"), example: t("rw_ex_title") },
      { name: "cost", label: t("rw_f_cost"), kind: "number", value: v.cost, required: true, min: 1, max: es.LIMITS.maxCost, step: 1, unit: t("rw_unit_points"), example: "500" },
      { name: "what", label: t("rw_f_what"), kind: "select", value: w.what, options: whatOptions(ctx, namedList, homeInstalled, w.what, sbOn), help: t("rw_f_what_help") },
      { name: "reply", label: t("rw_f_reply"), kind: "textarea", value: v.reply ?? "", placeholder: t("rw_reply_default"), help: t("rw_f_reply_help"), example: t("rw_ex_reply"), folded: true },
      { name: "color", label: t("rw_f_color"), kind: "select", value: w.color && w.color !== "rouge" ? w.color : "", options: A.COLORS.map((c) => ({ value: c === "rouge" ? "" : c, label: t(`rw_color_${c}`) })), help: t("rw_f_color_help"), folded: true },
      { name: "actionName", label: t("rw_f_an"), value: "", help: t("rw_f_an_help", { max: A.MAX_LABEL }), example: t("rw_ex_action"), folded: true },
      { name: "cooldown", label: t("rw_f_cooldown"), kind: "duration", value: v.cooldown ? String(v.cooldown) : "", min: 0, max: es.LIMITS.maxCooldown, help: t("rw_f_cooldown_help"), folded: true },
      { name: "prompt", label: t("rw_f_prompt"), value: v.prompt, help: t("rw_f_prompt_help", { max: es.LIMITS.prompt }), example: t("rw_ex_prompt"), folded: true },
      { name: "needsInput", label: t("rw_f_input"), kind: "switch", value: v.needsInput ? "on" : "", help: t("rw_f_input_help"), folded: true },
      ...(s.showKeys ? [{ name: "actionKey", label: t("rw_f_key"), value: "", help: t("rw_f_key_help"), example: "aspirateur:lancer", folded: true }] : []),
    ],
  };
}

/** The button to Twitch for the rewards: forced, with the permission of the rewards, and never absent (without a link: the connector's page). */
async function connectButton(ctx, channel, { first = false, adminPath = "" } = {}) {
  let r = null;
  try { r = (await ctx.api.services.callAll(SERVICE, "connectLink", { channel, slot: "main", force: true, scopes: ["channel:manage:redemptions"], returnTo: `/admin/instances/${ctx.instance.id}` })).find((x) => x.ok && x.value?.ok); } catch { r = null; }
  const url = r?.value?.url ?? (adminPath || null);
  const label = r?.value?.url ? ctx.t(first ? "rw_connect_btn" : "connect_again_btn") : ctx.t("connect_fallback");
  return url ? [{ type: "html", html: `<p><a data-twitch-connect href="${esc(url)}" title="${esc(ctx.t("rw_connect_tip"))}" style="display:inline-block;padding:.65rem 1.25rem;border-radius:.75rem;background:var(--v-accent);color:var(--v-accent-fg);font-weight:600;text-decoration:none">${esc(label)}</a></p>` }] : [];
}

/** (1.25.0) When rewards run Streamer.bot actions: a direct link to the Streamer.bot connector (R25), or the core's install suggestion when it is missing. */
async function sbBlocks(ctx, namedList, sbOn) {
  if (!namedList.some((a) => a.target === A.SB_TARGET)) return [];
  if (!sbOn) return [{ type: "suggestInstall", service: J.SB_SERVICE, reason: ctx.t("rw_sb_suggest_reason") }];
  const path = await J.adminPathOf(ctx, "streamerbot");
  return path ? [{ type: "links", items: [{ label: ctx.t("rw_sb_link"), href: path }] }] : [];
}

/** L'état de la maison en une ligne (R25) : ce que dit le Connecteur Home Assistant. */
const houseLine = (t, house) => {
  const s = house.status ?? {};
  return !s.paired ? t("rw_house_unpaired") : s.enabled === false ? t("rw_house_off") : s.live === false ? t("rw_house_notlive") : "";
};
const houseReady = (house) => !!house.installed && house.status?.paired === true && house.status?.enabled !== false && house.status?.live !== false;

/** Once everything is in place: the state of the home only when it is not ready, and the links (R25: the link says the state of the other side). Without the connector: the core's install suggestion alone. */
function houseBlocks(ctx, house) {
  const t = ctx.t;
  if (!house.installed) return [{ type: "suggestInstall", service: J.SERVICE, reason: t("rw_suggest_reason") }];
  const ready = houseReady(house);
  return [
    ...(ready || !houseLine(t, house) ? [] : [{ type: "banner", tone: "warning", text: houseLine(t, house) }]),
    ...(house.adminPath ? [{ type: "links", items: [{ label: t(ready ? "rw_house_ready_link" : "rw_house_link"), href: house.adminPath }, { label: t("rw_new_link"), href: `${TAB}&rewardNew=1`, presentation: "dialog" }] }] : []),
  ];
}

/** Les actions que Home Assistant a dit ne pas connaître, en une phrase avec leurs noms (5 au plus) : à relier dans Home Assistant. */
function unmappedBlocks(ctx, state, names, used) {
  const keys = A.unmappedKeys(state).filter((k) => R.isHome(k) && (used.has(k) || [...names.keys()].includes(k)));
  if (!keys.length) return [];
  const shown = keys.slice(0, 5).map((k) => names.get(k) ?? ctx.t("rw_action_unknown")), more = keys.length - shown.length;
  return [{ type: "banner", tone: "warning", text: ctx.t("rw_unmapped_banner", { list: `${shown.join(", ")}${more > 0 ? ` (+${more})` : ""}` }) }];
}

/** Le journal des 50 derniers échanges (son propre vidage reste là en attendant l'Historique commun). */
function journalBlocks(ctx, s, entries, names, advanced) {
  const t = ctx.t, time = (at) => new Date(at).toLocaleTimeString(ctx.locale, { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: s.timeZone });
  const out = [{ type: "heading", text: t("rw_log_title") }, { type: "markdown", text: t(entries.length ? "rw_log_help" : "rw_log_empty", { n: J.KEEP_RESOLVED }) }];
  if (!entries.length) return out;
  const tone = { done: "ok", refunded: "warn", failed: "danger" };
  // Le détail ne répète pas le résultat (R14) : il n'est écrit que s'il y a une raison.
  const label = (e) => { if (!e.reason || e.reason === "ok") return ""; const w = t(`rw_reason_${e.reason}`); return w.charAt(0).toUpperCase() + w.slice(1); };
  out.push({ type: "table", columns: [t("rw_log_who"), t("rw_log_reward"), t("rw_log_result"), t("rw_log_why")], searchable: true, searchPlaceholder: t("rw_search_log"), filters: [{ column: 2, allLabel: t("rw_filter_all") }], truncate: [1, 3],
    rows: entries.map((e) => [`${time(e.at)} · ${e.test ? `${t("rw_log_test_pill")} ` : ""}${e.user}`, `${cut(e.title, 40)} · ${actionName(ctx, names, e.action, { snap: e.an, advanced })}`, { text: t(`rw_log_${e.status}`), badge: tone[e.status] ?? "info" }, { text: label(e), title: label(e) }]) });
  if (can(ctx)) out.push(K.inlineActions(ctx, K.actionButton({ label: t("rw_log_clear"), act: "rewardLogClear", cls: "small", confirm: t("log_clear_confirm", { n: entries.length }), yes: t("rw_log_clear"), no: t("cancel_btn"), fail: t("err_toggle") })));
  return out;
}

/** Tous les blocs de l'onglet (déjà marqués pour l'onglet). `info` : le décor de admin.mjs ({ s, d }). */
export async function blocks(ctx, info, query = {}) {
  const t = ctx.t, s = info.s, state = await st.readState(ctx);
  const out = [K.bootstrap(ctx), { type: "markdown", text: t("rw_intro") }];   // no title: the tab already has its name (R33)
  const namedList = await A.named(ctx, s).catch(() => []), names = A.names(t, namedList), advanced = adv(info);
  if (state.rewardsOn !== true) {
    if (can(ctx)) out.push(K.inlineActions(ctx, K.actionButton({ label: t("rw_enable_btn"), act: "rewardsEnable", cls: "primary", fail: t("err_toggle") })));
    return tab(out);
  }
  const acc = await R.access(ctx, s);
  if (!acc.ok) {
    out.push({ type: "banner", tone: "warning", text: t(`rw_access_${acc.code}`) });
    if (["need_connect", "need_reconnect", "need_scope"].includes(acc.code)) {
      if (info.d.channel) out.push(...(await connectButton(ctx, info.d.channel, { first: acc.code === "need_connect", adminPath: info.d.main?.adminPath })));
    } else if (acc.code === "creds_missing" && acc.adminPath) out.push({ type: "markdown", text: t("creds_steps", { href: acc.adminPath }) });
    out.push(...journalBlocks(ctx, s, await J.journal(ctx), names, advanced));
    return tab(out);
  }
  // À l'ouverture : le retard éventuel est rattrapé (résultats de la maison, échanges trop longs), l'écoute des échanges vérifiée, la liste remise d'accord avec Twitch.
  await J.reconcile(ctx, { force: true }).catch(() => {});
  const sub = state.redeemSub ?? {};
  if (!sub.at || (sub.code !== "listening" && Date.now() - sub.at > 5000))   // tout est prêt mais l'écoute n'est pas (ou plus) vérifiée : une demande à Twitch, au plus toutes les 5 s
    await ensureRedeemListening(ctx, s, { settle: true }).catch(() => {});
  await R.sync(ctx, s).catch(() => {});
  const fresh = await st.readState(ctx);
  const rows = await R.list(ctx);
  const house = await houseInfo(ctx);
  const sbOn = await J.sbInstalled(ctx);

  if (fresh.rewardsNA) out.push({ type: "banner", tone: "warning", text: t("rw_na") });
  const rs = fresh.redeemSub?.code;
  if (!fresh.rewardsNA && rs && !["listening", "pending", "off"].includes(rs)) out.push({ type: "banner", tone: "warning", text: t(`rw_listen_${rs}`) });
  else if (rs === "pending") out.push({ type: "markdown", text: t("rw_listen_pending") });
  if (!isPublicSite(ctx.api.siteUrl) && rs === "site_private") out.push({ type: "markdown", text: t("rw_listen_site_private") });
  const bad = s.extraActions.filter((k) => !R.ACTION_RE.test(k));
  if (bad.length) out.push({ type: "banner", tone: "warning", text: t("rw_extra_bad", { list: bad.map((x) => cut(x, 30)).join(", ") }) });
  out.push(...houseBlocks(ctx, house));
  out.push(...(await sbBlocks(ctx, namedList, sbOn)));
  out.push(...unmappedBlocks(ctx, fresh, names, new Set(rows.map((r) => r.action))));

  const writable = can(ctx);
  out.push({ type: "heading", text: t("rw_list_title") });
  if (writable && rows.length < R.MAX_REWARDS) out.push({ type: "links", items: [{ label: t("rw_new_title"), href: `${TAB}&rewardNew=1`, presentation: "dialog" }] });
  else if (writable) out.push({ type: "markdown", text: t("rw_err_too_many", { max: R.MAX_REWARDS }) });
  if (!rows.length) out.push({ type: "markdown", text: t("rw_list_empty") });
  else {
    // UN tableau : titre, ce qui se passe (pastille colorée ET écrite), coût, état avec son interrupteur. « Modifier » ouvre une fenêtre ; la simulation et la suppression sont dans « ⋯ ».
    const unmapped = (r) => linkOf(fresh, r.action) === "unmapped";
    const tableRows = rows.map((r) => {
        const status = R.statusOf(r), what = actionName(ctx, names, r.action, { advanced });
        const stateCell = status === "gone" ? { text: t("rw_state_gone"), badge: "danger" }
          : status === "refused" ? { text: t("rw_state_refused", { why: t(`rw_refused_${r.refused?.code === "duplicate" ? "duplicate" : "other"}`) }), badge: "warn" }
          : { text: t(status === "paused" ? "rw_filter_paused" : "rw_filter_active"),
            ...(writable ? { switch: { on: status === "active", action: "rewardEnable", label: t("rw_sw_label", { title: r.title }),
              onText: unmapped(r) ? t("rw_note_unmapped") : "", offText: r.pause === "auto" ? t("rw_state_paused_auto") : t("rw_state_paused") } } : {}) };   // the usual state is not written next to the switch (R14)
        return [{ text: r.title, title: r.title }, { text: what, badge: toneOf(r.action) }, t("rw_points", { n: r.cost }), stateCell];
      });
    const mixed = (col) => new Set(tableRows.map((r) => (typeof r[col] === "string" ? r[col] : r[col].text))).size > 1;   // a filter with one single value says nothing (R33)
    const filters = [...(mixed(1) ? [{ column: 1, allLabel: t("rw_filter_all") }] : []), ...(mixed(3) ? [{ column: 3, allLabel: t("rw_filter_any") }] : [])];
    out.push({ type: "table", columns: [t("rw_col_reward"), t("rw_col_what"), t("rw_col_cost"), t("rw_col_state")], rowIds: rows.map((r) => r.id),
      searchable: true, searchPlaceholder: t("rw_search"), ...(filters.length ? { filters } : {}), truncate: [0], empty: t("rw_list_empty"),
      rows: tableRows,
      rowActions: writable ? [{ label: t("act_edit"), href: `${TAB}&rewardEdit={id}`, presentation: "dialog" }, { label: t("rw_sim_row_btn"), href: `${TAB}&rewardTest={id}#test`, inMenu: true }, { label: t("rw_delete_btn"), action: "rewardRemove", confirm: t("rw_delete_confirm"), danger: true }] : [] });
  }
  if (writable) {
    // Les fenêtres : seulement quand l'adresse les demande. La simulation reste dans la page : sa réponse (« Test réussi… ») doit rester lisible, ce qu'une fenêtre ne permet pas encore.
    const editing = typeof query.rewardEdit === "string" ? rows.find((r) => r.id === query.rewardEdit) : null;
    const testing = typeof query.rewardTest === "string" ? rows.find((r) => r.id === query.rewardTest) : null;
    if (editing) out.push(rewardForm(ctx, info, namedList, house.installed, editing, sbOn));
    else if (query.rewardNew && rows.length < R.MAX_REWARDS) out.push(rewardForm(ctx, info, namedList, house.installed, null, sbOn));
    if (testing) {
      out.push({ type: "html", html: '<div id="test" style="scroll-margin-top:5rem"></div>' }, { type: "heading", text: t("rw_sim_title") }, { type: "markdown", text: t("rw_sim_help") });
      out.push({ type: "adminForm", action: "rewardSimulate", submitLabel: t("rw_sim_row_btn"), title: testing.title, cancelHref: TAB, fields: [{ name: "id", kind: "hidden", value: testing.id }, ...(testing.needsInput ? [{ name: "text", label: t("rw_sim_f_text"), help: t("rw_sim_f_text_help"), example: t("rw_ex_sim") }] : [])] });
    }
  }
  out.push(...actionsBlocks(ctx, info, namedList, rows, fresh, query, advanced));
  out.push(...journalBlocks(ctx, s, await J.journal(ctx), names, advanced));
  return tab(out);
}

/** « Vos actions » : les actions nommées, combien de récompenses les utilisent, ce que la maison en sait ; renommer (la clé ne bouge pas) ou retirer celles qui ne servent plus. */
function actionsBlocks(ctx, info, namedList, rows, state, query, advanced) {
  const t = ctx.t;
  if (!namedList.length) return [];
  const used = (key) => rows.filter((r) => r.action === key);
  // La colonne « Maison » ne dit que ce qui sort de l'ordinaire (R14) : reliée, ou à relier ; « pas encore essayée » est le cas normal et reste vide.
  const house = (key) => { if (A.isStreamerbot(namedList, key)) return { text: "Streamer.bot", badge: "info" }; const l = A.linkOf(state, key); return l === "ok" ? { text: t("rw_link_ok"), badge: "ok" } : l === "unmapped" ? { text: t("rw_link_unmapped"), badge: "warn" } : ""; };
  const out = [{ type: "heading", text: t("rw_acts_title") }, { type: "markdown", text: t("rw_acts_help") }];
  out.push({ type: "table", columns: [t("rw_acts_col_name"), t("rw_acts_col_used"), t("rw_acts_col_house")], searchable: true, searchPlaceholder: t("rw_search_acts"), truncate: [0, 1],
    rows: namedList.map((a) => [advanced ? `${a.label} (${a.key})` : a.label, used(a.key).length ? cut(used(a.key).map((r) => r.title).join(", "), 60) : t("rw_acts_unused"), house(a.key)]), rowIds: namedList.map((a) => a.key),
    rowActions: can(ctx) ? [{ label: t("act_rename"), href: `${TAB}&actionEdit={id}`, presentation: "dialog" }, { label: t("act_remove"), action: "actionRemove", confirm: t("rw_acts_remove_confirm"), danger: true }] : [] });
  const cur = can(ctx) && typeof query.actionEdit === "string" ? namedList.find((a) => a.key === query.actionEdit) : null;
  // « Renommer » : une fenêtre ; `id` (la ligne enregistrée) et `ref` (ce que lit l'action) portent la même valeur.
  if (cur) out.push({ type: "adminForm", presentation: "dialog", action: "actionSave", title: t("rw_acts_edit_title", { name: cur.label }), submitLabel: t("rw_rename_btn"), cancelHref: TAB, fields: [
    { name: "id", kind: "hidden", label: "id", value: cur.key },
    { name: "ref", kind: "hidden", label: "ref", value: cur.key },
    { name: "name", label: t("rw_f_an_rename"), value: cur.label, required: true, help: t("rw_acts_name_help"), example: t("rw_ex_action") },
    ...(info.s.showKeys ? [{ name: "actionKey", label: t("rw_f_key"), value: cur.key, help: t("rw_acts_key_help") }] : []),
  ] });
  return out;
}

/** La maison : installée ? et son état (service facultatif). */
export async function houseInfo(ctx) {
  const installed = await J.bridgeInstalled(ctx);
  if (!installed) return { installed: false };
  const r = await J.bridge(ctx, "status", {});
  return { installed: true, status: r.ok && r.value && typeof r.value === "object" ? r.value : null, adminPath: await J.adminPathOf(ctx, "home-assistant") };
}

/* ───────────── Les actions ───────────── */

/** Le délai de recharge arrive en secondes (champ « durée » du cœur) ; `cooldownMin` (minutes) reste accepté pour les anciens appels. */
const form = (x) => ({ title: x.title, cost: x.cost, cooldownMin: x.cooldownMin, ...(x.cooldown !== undefined && String(x.cooldown).trim() !== "" ? { cooldown: x.cooldown } : {}), prompt: x.prompt, reply: x.reply, needsInput: x.needsInput === "on" || x.needsInput === true });
const NAME_ERRORS = { empty: "an_empty", long: "an_long", too_many: "an_too_many" };
/**
 * Lit le formulaire : « Que se passe-t-il ? » (+ couleur, ou nom de l'action) devient la clé de l'action. Une action « Autre chose chez moi » dont le nom existe déjà reprend la même action ;
 * sinon une nouvelle est PRÉVUE (écrite seulement quand la récompense est créée chez Twitch). Sans le champ « Que se passe-t-il ? » (assistant, ancienne façon), `action` est la clé elle-même.
 * Rend { fail: { errors } } ou { value, plan }.
 */
async function validate(ctx, s, x, exceptId) {
  const rewards = await R.list(ctx), others = rewards.filter((r) => r.id !== exceptId), namedList = await A.named(ctx, s);
  const raw = form(x), errors = {};
  const chat = String(x.what ?? "").trim() === "chat";
  if (chat && !String(raw.reply ?? "").trim()) raw.reply = ctx.t("rw_reply_default");   // une réponse sensée par défaut : rien d'obligatoire à écrire (R8)
  let plan = null;
  const what = String(x.what ?? "").trim();
  if (!what) raw.action = String(x.action ?? "").trim();
  else if (what === "chat") raw.action = A.BOT_ACTION;
  else if (what === "voice") raw.action = A.VOICE_ACTION;
  else if (what === "alert") raw.action = A.ALERT_ACTION;
  else if (what === "lights") { const c = String(x.color ?? "").trim() || "rouge"; if (A.COLORS.includes(c)) raw.action = A.lightKey(c); else errors.color = "color"; }
  else if (what === "custom") {
    const p = await A.plan(ctx, s, x.actionName, { wantedKey: s.showKeys ? x.actionKey : "", rewardKeys: rewards.map((r) => r.action) });
    if (!p.ok) errors[p.code === "key" || p.code === "key_taken" ? "actionKey" : "actionName"] = NAME_ERRORS[p.code] ?? p.code;
    else { plan = p; raw.action = p.action.key; }
  } else if (what === "streamerbot") {
    // (1.25.0) "Run a Streamer.bot action": the name of the action in Streamer.bot; same stable key form `perso:<name>`, with the target "streamerbot".
    const p = await A.plan(ctx, s, x.actionName, { wantedKey: s.showKeys ? x.actionKey : "", rewardKeys: rewards.map((r) => r.action), target: A.SB_TARGET });
    if (!p.ok) errors[p.code === "key" || p.code === "key_taken" ? "actionKey" : "actionName"] = NAME_ERRORS[p.code] ?? p.code;
    else { plan = p; raw.action = p.action.key; }
  } else if (what.startsWith("named:")) raw.action = what.slice("named:".length);
  else errors.what = "what";
  const c = R.check(raw, { s, others, prefix: s.prefix, named: [...namedList.map((a) => a.key), ...(plan ? [plan.action.key] : [])] });
  if (!c.ok) {
    const { action, ...rest } = c.errors;
    Object.assign(errors, rest);
    if (action && !errors.what && !errors.color && !errors.actionName && !errors.actionKey) errors[what ? "what" : "action"] = what ? "what" : "action";
  }
  if (Object.keys(errors).length) return { fail: { errors: fieldErrors(ctx, { ...errors, ...(c.ok ? {} : { vars: c.errors.vars }) }) } };
  const missing = await J.missingBridge(ctx, c.value.action, plan ? [...namedList, plan.action] : namedList);
  if (missing) return { fail: { errors: { [what ? "what" : "action"]: ctx.t(missing === "streamerbot" ? "rw_err_action_sb" : "rw_err_action_home") } } };
  return { value: c.value, plan };
}
/** Le message de réussite d'une création : si l'action est nouvelle et vient de la maison, on dit tout de suite quoi faire ensuite (la relier dans Home Assistant). */
const createdText = (ctx, value, plan) => (plan?.isNew && plan.action.target === A.SB_TARGET ? ctx.t("rw_created_sb", { title: value.title, action: plan.action.label })
  : plan?.isNew && R.isHome(value.action) ? ctx.t("rw_created_link", { title: value.title, action: plan.action.label }) : ctx.t("rw_created", { title: value.title }));
/** Le résultat d'une simulation en mots simples. */
export function simResult(ctx, r) {
  const t = ctx.t;
  if (!r.ok) {
    if (r.code === "refused") return { error: r.reason === "off" ? t("rw_sim_off") : t("rw_sim_refused", { why: t(`rw_reason_${r.reason}`) }) };
    if (r.code === "no_text") return { errors: { text: t("rw_sim_no_text") } };
    if (r.code === "not_installed") return { error: t("rw_err_action_home") };
    if (r.code === "sb_not_installed") return { error: t("rw_err_action_sb") };
    if (r.code === "too_fast") return { error: t("rw_sim_too_fast") };
    if (r.code === "too_many") return { error: t("rw_sim_too_many") };
    return { error: t("err_unknown") };
  }
  if (r.mode === "preview") return { ok: t("rw_sim_preview", { text: r.text }) };
  if (r.mode === "pending") return { ok: t("rw_sim_pending") };
  return r.status === "done" ? { ok: t("rw_sim_done") } : { error: t("rw_sim_failed", { why: t(`rw_reason_${r.reason}`) }) };
}
const run = (fn) => ({ right: "rewards.manage", run: fn });

export const actions = {
  rewardsEnable: run(async (ctx) => {
    const s = settingsOf(ctx);
    await st.updateState(ctx, (d) => { d.rewardsOn = true; });
    const info = await accounts(ctx, s);
    if (info.main?.channel) await declareScopes(ctx, s, info.main.channel).catch(() => {});
    await ensureRedeemListening(ctx, s, { settle: false }).catch(() => {});
    return { ok: ctx.t("rw_enabled") };
  }),
  rewardCreate: run(async (ctx, x) => {
    const s = settingsOf(ctx), c = await validate(ctx, s, x, null);
    if (c.fail) return c.fail;
    await A.commit(ctx, c.plan);
    const r = await R.create(ctx, s, c.value);
    if (!r.ok) { await A.discard(ctx, c.plan).catch(() => {}); return failure(ctx, r); }
    await ensureRedeemListening(ctx, s, { settle: false }).catch(() => {});
    return { ok: createdText(ctx, c.value, c.plan) };
  }),
  rewardSave: run(async (ctx, x) => {
    const s = settingsOf(ctx), c = await validate(ctx, s, x, x.id);
    if (c.fail) return c.fail;
    await A.commit(ctx, c.plan);
    const r = await R.update(ctx, s, x.id, c.value);
    if (!r.ok) { await A.discard(ctx, c.plan).catch(() => {}); return failure(ctx, r); }
    return { ok: c.plan?.isNew && R.isHome(c.value.action) ? createdText(ctx, c.value, c.plan) : ctx.t("rw_saved") };
  }),
  actionSave: run(async (ctx, x) => {
    const s = settingsOf(ctx), rewards = await R.list(ctx), key = String(x.ref ?? "");
    const r = await A.rename(ctx, s, key, x.name, { newKey: s.showKeys ? x.actionKey : "", rewardKeys: rewards.map((w) => w.action) });
    if (!r.ok) {
      if (r.code === "unknown") return { error: ctx.t("err_unknown") };
      const field = r.code === "key" || r.code === "key_taken" ? "actionKey" : "name";
      return { errors: { [field]: ctx.t(`rw_e_${NAME_ERRORS[r.code] ?? (r.code === "dup" ? "an_dup" : r.code)}`, { max: A.MAX_LABEL, limit: A.MAX_ACTIONS }) } };
    }
    if (r.to !== r.from) await R.retarget(ctx, r.from, r.to);   // la clé n'a changé que par la volonté de la personne (mode avancé) : les récompenses la suivent
    return { ok: ctx.t("rw_action_saved", { name: r.label }) };
  }),
  actionRemove: run(async (ctx, x) => {
    const s = settingsOf(ctx), key = String(x.id ?? "");
    const r = await A.remove(ctx, s, key, (await R.list(ctx)).map((w) => w.action));
    if (r.ok) return { ok: ctx.t("rw_action_removed") };
    return { error: ctx.t(r.code === "used" ? "rw_action_used" : r.code === "legacy" ? "rw_action_legacy" : "err_unknown") };
  }),
  /** L'interrupteur de la liste DIT l'état voulu (« 1 » en vente, « 0 » en pause) : un double clic ne défait rien. */
  rewardEnable: run(async (ctx, x) => {
    const s = settingsOf(ctx), doc = (await R.list(ctx)).find((r) => r.id === x.id);
    if (!doc) return { error: ctx.t("err_unknown") };
    const want = String(x.enabled) === "1";
    const r = await R.setPaused(ctx, s, x.id, !want);
    return r.ok ? { ok: ctx.t(want ? "rw_resumed" : "rw_paused", { title: doc.title }) } : failure(ctx, r);
  }),
  rewardRemove: run(async (ctx, x) => {
    const r = await R.remove(ctx, settingsOf(ctx), x.id);
    return r.ok ? { ok: ctx.t("rw_deleted") } : failure(ctx, r);
  }),
  rewardSimulate: run(async (ctx, x) => {
    const s = settingsOf(ctx), r = await J.simulate(ctx, s, x.id, { text: x.text ?? "" });
    return simResult(ctx, r);
  }),
  rewardLogClear: run(async (ctx) => { await J.clearJournal(ctx); return { ok: ctx.t("log_cleared") }; }),
};
