// Shop (beta): the PAIRING screens, the tab "Paired shops" of the module's page. The rules and the network are in pairing.mjs; the actions in netadmin.mjs.
// What the tab shows, top to bottom (only for the people with the right `network.pair`: for the others nothing is drawn and the tab disappears):
//  - one sentence (R1);
//  - the invite just made (its link, which carries the code, with one copy button), for 15 minutes at most, then never again;
//  - the terms of a workshop being joined, read BEFORE the button "Ask to pair";
//  - what waits for this person, compact: a request to approve (name and address in the form's title, the number GIVEN BY THE OTHER SHOP typed to approve; "Refuse" apart),
//    a pairing to confirm again after a restore, the control number to give to the workshop;
//  - "Invite a shop" (a workshop) and "Join a workshop";
//  - ONE table of the pairings (shop, role pill, state pill, the quiet on/off switch that suspends; "End the pairing" in the menu), then the open invites.
// Order on the page: the sentence, the groups up to the one with the main button, the TABLE, then the other groups (compact, below the list). With no pairing
// at all, the actions come first and the empty list (which says what to do) last.
// ONE main button on the page: the contextual one (ask to pair, then the first thing waiting, then "Invite a shop"); every other form button is secondary.
// The control number shows ONLY on the shop that asked (the client): the workshop never shows it and types the number the other shop reads to it. A workshop that showed
// its own number and asked to copy it would defeat the comparison (a man in the middle would only need the person to copy what is on the screen).
// Never on a screen: a key, a nonce, a stored code, the path of the other shop's routes, a customer detail. The other shop's name goes through the core's escaping
// (heading, form title, table cell) or is escaped here for Markdown; its terms are shown only as words of this shop, from the known values.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Pair = await import(`./pairing.mjs${v}`);
const Net = await import(`./net.mjs${v}`);
const Sup = await import(`./supplier.mjs${v}`);
const Settle = await import(`./settlement.mjs${v}`);

export const TAB = "pairings", RIGHT = "network.pair";
export const HERE = `?tab=${TAB}`;
const can = (ctx) => typeof ctx.can === "function" && ctx.can(RIGHT) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
const TOKEN = /^[a-z2-7]{16}$/;

// ── What one person just made, kept in memory only (never in the store, a backup or the journal) ──────────────────
/** An invite's code and link (shown once, right after "Invite a shop"), the link a person pasted to join (between reading the terms and asking). 15 minutes. */
export const STASH_TTL_MS = 15 * L.MIN;
const STASH = (globalThis[Symbol.for("curiosa.shop.pairStash")] ??= new Map());
const stashKey = (ctx, kind, id) => `${ctx.instance.key}|${kind}|${id}`;
function sweep(now) { for (const [k, x] of STASH) if (x.until <= now) STASH.delete(k); while (STASH.size > 200) STASH.delete(STASH.keys().next().value); }
export function stashPut(ctx, kind, id, data, now = Date.now()) { sweep(now); STASH.set(stashKey(ctx, kind, id), { data, until: now + STASH_TTL_MS }); }
export function stashGet(ctx, kind, id, now = Date.now()) { sweep(now); return TOKEN.test(String(id)) ? STASH.get(stashKey(ctx, kind, id))?.data ?? null : null; }
export const stashDrop = (ctx, kind, id) => STASH.delete(stashKey(ctx, kind, id));
export const newToken = () => Pair.newPairingId();

// ── Words ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** Text from another shop, written into Markdown: every ASCII sign that Markdown reads is escaped, so a name stays a name. */
export const mdText = (s) => String(s ?? "").replace(/[!-/:-@[-`{-~]/g, "\\$&");
/** The host of the other shop's address (what a person recognises), never the path of its routes. */
export const hostOf = (url) => { try { return new URL(url).host; } catch { return ""; } };
const zoneOf = (ctx) => { try { new Intl.DateTimeFormat("en", { timeZone: ctx.timezone }); return String(ctx.timezone); } catch { return "UTC"; } };
const when = (ctx, ms) => new Intl.DateTimeFormat(ctx.locale, { timeZone: zoneOf(ctx), dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
const FINAL = new Set(["revoke", "keylost"]), RECHECK = new Set(["restore", "auto"]);

/** The state of a pairing in the person's words: the key of its pill and its tone. Null for a request still being exchanged (a few seconds; not a row). */
export function stateOf(p) {
  if (p.state === "pending") return p.role === "supplier" ? { key: "toApprove", tone: "warn" } : { key: "waiting", tone: "warn" };
  if (p.state === "paired") return Pair.termsToReview(p) ? { key: "terms", tone: "warn" } : { key: "paired", tone: "ok" };
  if (p.state === "ended") return { key: "ended", tone: "neutral" };
  if (p.state !== "suspended") return null;
  if (FINAL.has(p.suspendedBy)) return { key: "stopped", tone: "danger" };
  if (RECHECK.has(p.suspendedBy)) return { key: "reconfirm", tone: "warn" };
  return p.suspendedBy === "peer" ? { key: "suspendedPeer", tone: "warn" } : { key: "suspended", tone: "neutral" };
}
/** The pairings a person must act on: requests to approve (workshop), pairings to confirm again (both sides), new workshop terms to read (shop). Tab and dashboard task. */
export const needsCheck = (p) => (p.state === "pending" && p.role === "supplier" && Boolean(p.control)) || (p.state === "suspended" && RECHECK.has(p.suspendedBy))
  || (p.state === "paired" && Pair.termsToReview(p));
export async function taskCount(ctx) {
  try { return (await Pair.listPairings(ctx)).filter(needsCheck).length; } catch { return 0; }
}

// ── The tab ────────────────────────────────────────────────────────────────────────────────────────────────────
export async function pairingBlocks(ctx, query, now = Date.now()) {
  if (!can(ctx)) return [];
  const q = query && typeof query === "object" ? query : {};
  const tab = (b) => ({ ...b, tab: TAB });
  const oneServer = Net.requireSingleServer(ctx).ok;
  const [pairings, invites, terms] = await Promise.all([Pair.listPairings(ctx), Pair.listInvites(ctx), Pair.workshopTerms(ctx)]);
  const workshop = Boolean(terms);
  const settle = await settleStates(ctx, pairings);
  const blocks = [];
  if (oneServer && one(q.join) === "1") blocks.push(joinDialog(ctx));
  blocks.push(tab({ type: "markdown", text: ctx.t("pairIntro") }));
  const cards = settleCards(ctx, pairings, settle);
  for (const card of cards) blocks.push(tab(card));
  // a card that asks for an action holds the ONE main button of the tab (R3): every other form of the tab is then drawn as a secondary button
  const cardMain = cards.some((c) => c.primary);
  if (!oneServer) blocks.push(tab({ type: "banner", tone: "warning", text: ctx.t("pairNeedsOneServer"), href: "?tab=settings" }), tab(table(ctx, pairings, workshop, settle)));
  else {
    // Groups of blocks (a heading and what it introduces stay together). ONE main button over all of them (onePrimary), then the page reads: the sentence, the groups
    // up to the one that holds the main button, the TABLE of the pairings, and the other groups after it (compact, below the list).
    const groups = [freshInvite(ctx, one(q.invite), invites, now), joinTerms(ctx, one(q.join)), newTerms(ctx, one(q.terms)), ...todo(ctx, pairings)].filter((g) => g.length);
    if (workshop) groups.push([{ type: "adminForm", touch: true, action: "netInvite", submitLabel: ctx.t("pairInvite"), fields: [] }]);
    groups.push([{ type: "links", touch: true, items: [{ label: ctx.t("pairJoin"), href: `${HERE}&join=1`, presentation: "dialog" }] }]);
    const flat = cardMain ? groups.flat().map((b) => (b.type === "adminForm" && b.presentation !== "dialog" ? { ...b, submitStyle: "secondary" } : b)) : onePrimary(groups.flat());
    let k = 0;
    const styled = groups.map((g) => g.map(() => flat[k++]));
    const main = styled.findIndex((g) => g.some(isMain));
    // No pairing yet: the actions, then the empty list that says what to do (as before). With rows: the list comes up, right under the main action.
    const list = table(ctx, pairings, workshop, settle);
    const upTo = !list.rows.length ? styled.length : main < 0 ? 0 : main + 1;
    blocks.push(...styled.slice(0, upTo).flat().map(tab), tab(list), ...styled.slice(upTo).flat().map(tab));
  }
  const open = invites.filter((i) => !i.usedAt && Number(i.expiresAt) > now).sort((a, b) => a.createdAt - b.createdAt);
  if (open.length) {
    blocks.push(tab({ type: "heading", text: ctx.t("pairInvitesTitle") }));
    blocks.push(tab({
      type: "table", touch: true, columns: [ctx.t("pairColCreated"), ctx.t("pairColUntil")], rowIds: open.map((i) => i.id), pageSize: 50,
      rows: open.map((i) => [when(ctx, i.createdAt), when(ctx, i.expiresAt)]),
      rowActions: [{ label: ctx.t("pairCancelInvite"), action: "netCancelInvite", danger: true, confirm: ctx.t("pairCancelInviteConfirm") }],
    }));
  }
  return blocks;
}

const isMain = (b) => b.type === "adminForm" && b.presentation !== "dialog" && b.submitStyle !== "secondary";
/** ONE main button (R3): the first form in the flow keeps it (the contextual action comes first); every other in-page form is drawn as a secondary button. */
export function onePrimary(blocks) {
  let first = true;
  return blocks.map((b) => {
    if (b.type !== "adminForm" || b.presentation === "dialog") return b;
    if (first && b.submitStyle !== "secondary") { first = false; return b; }
    return { ...b, submitStyle: "secondary" };
  });
}

/** The invite just made: its link (which carries the code) once, with one copy button, while it is open and for 15 minutes at most (the store keeps only a sealed hash). */
function freshInvite(ctx, id, invites, now) {
  const made = stashGet(ctx, "invite", id, now);
  const row = made ? invites.find((i) => i.id === id) : null;
  if (!made || !row || row.usedAt || Number(row.expiresAt) <= now) return [];
  return [
    { type: "heading", text: ctx.t("pairInviteTitle") },
    { type: "copy", touch: true, label: ctx.t("pairInviteLink"), text: made.link },
    { type: "markdown", text: ctx.t("pairInviteFacts", { until: mdText(when(ctx, row.expiresAt)) }) },
  ];
}

/** Step 1 of joining, in a window: the link (the code folded, for a link sent without it). */
function joinDialog(ctx) {
  return {
    type: "adminForm", touch: true, presentation: "dialog", action: "netPreview", cancelHref: HERE, tab: TAB, title: ctx.t("pairJoin"), submitLabel: ctx.t("pairReadTerms"),
    fields: [
      { name: "link", label: ctx.t("pairFLink"), kind: "url", required: true, value: "", example: ctx.t("exPairLink") },
      { name: "code", label: ctx.t("pairFCode"), value: "", example: "FNR-7Q4K", folded: true },
    ],
  };
}

/** One line of the terms per known answer, in this shop's words; an unknown value is not shown (nothing the other shop wrote is reflected). */
export function termsRows(ctx, preview) {
  const t = preview.terms ?? {}, rows = [];
  const add = (label, key) => { if (key) rows.push([ctx.t(label), ctx.t(key)]); };
  const known = (list, x) => (list.includes(x) ? x : null);
  if (Number.isSafeInteger(t.delayDays) && t.delayDays >= Sup.DELAY.min && t.delayDays <= Sup.DELAY.max) rows.push([ctx.t("pairTerm_delayDays"), ctx.t("pairTermDays", { n: t.delayDays })]);
  const r = known(Sup.RETURNS, t.returns); add("pairTerm_returns", r && `returns_${r}`);
  const c = known(Sup.RETURN_COST_BY, t.returnCostBy); add("pairTerm_returnCostBy", c && `pairTermWho_${c}`);
  const p = known(Sup.REPRINT_POLICIES, t.reprintPolicy); add("pairTerm_reprintPolicy", p && `reprint_${p}`);
  const a = known(Sup.ARTWORK_RESPONSIBILITY, t.artworkResponsibility); add("pairTerm_artwork", a && (a === "client" ? "pairTermWho_client" : `artwork_${a}`));
  const vat = known(Sup.VAT_STATUSES, t.vatStatus); add("pairTerm_vat", vat && `workshopVat_${vat}`);
  const modes = (preview.modes ?? []).filter((m) => Sup.SETTLEMENT_MODES.includes(m));
  if (modes.length) rows.push([ctx.t("pairTerm_settle"), modes.map((m) => ctx.t(`settle_${m}`)).join(", ")]);
  rows.push([ctx.t("pairTerm_version"), String(preview.termsVersion)]);
  return rows;
}

/** Step 2 of joining, in the page: the workshop's terms, then ONE button "Ask to pair" (the way of settling is asked only when the workshop offers more than one). */
function joinTerms(ctx, token) {
  const j = stashGet(ctx, "join", token);
  if (!j) return [];
  const modes = j.preview.modes.filter((m) => Sup.SETTLEMENT_MODES.includes(m));
  return [
    { type: "heading", text: ctx.t("pairTermsTitle", { name: j.preview.name }) },
    { type: "table", columns: [ctx.t("pairColTerm"), ctx.t("pairColAnswer")], rows: termsRows(ctx, j.preview) },
    {
      type: "adminForm", touch: true, action: "netJoin", cancelHref: HERE, submitLabel: ctx.t("pairAsk"),
      fields: [
        { name: "token", kind: "hidden", label: "token", value: token },
        ...(modes.length > 1 ? [{ name: "settlementMode", label: ctx.t("pairFSettle"), kind: "segmented", required: true, value: "", options: modes.map((m) => ({ value: m, label: ctx.t(`settle_${m}`) })) }] : []),
      ],
    },
  ];
}

/** New terms of a workshop, read by a person (`?terms=<token>`): the terms in this shop's words, then ONE button that accepts THAT version. */
function newTerms(ctx, token) {
  const j = stashGet(ctx, "terms", token);
  if (!j) return [];
  return [
    { type: "heading", text: ctx.t("pairTermsTitle", { name: j.preview.name }) },
    { type: "table", columns: [ctx.t("pairColTerm"), ctx.t("pairColAnswer")], rows: termsRows(ctx, j.preview) },
    { type: "adminForm", touch: true, action: "netAcceptTerms", cancelHref: HERE, submitLabel: ctx.t("pairAcceptTerms"), fields: [{ name: "token", kind: "hidden", label: "token", value: token }] },
  ];
}

/**
 * What waits for this person, compact (one group per pairing, its title says who): approve, confirm again, or give the number. → a list of groups of blocks.
 * The WORKSHOP (role "supplier") never sees the control number: it types the number the other shop reads to it. Only the shop that asked shows it.
 */
function todo(ctx, pairings) {
  const out = [];
  const hidden = (p) => ({ name: "id", kind: "hidden", label: "id", value: p.id });
  const typed = { name: "control", label: ctx.t("pairFControl"), required: true, value: "", example: "042517", help: ctx.t("pairControlHelp") };
  const give = (p) => ({ type: "markdown", text: ctx.t("pairWaitFacts", { control: p.control }) });
  for (const p of pairings) {
    if (!/^\d{6}$/.test(String(p.control ?? ""))) continue;
    const name = L.clean(p.peerName || hostOf(p.peerUrl), L.LIMITS.name), host = hostOf(p.peerUrl);   // the other shop's name: cleaned again where it is shown
    const workshop = p.role === "supplier";
    const g = [];
    out.push(g);
    if (p.state === "pending" && workshop) {
      g.push({ type: "adminForm", touch: true, action: "netApprove", title: ctx.t("pairRequestTitle", { name, host }), submitLabel: ctx.t("pairApprove"), fields: [hidden(p), typed] });
      g.push({ type: "adminForm", touch: true, action: "netEnd", submitLabel: ctx.t("pairRefuse"), submitStyle: "secondary", fields: [hidden(p)] });
    } else if (p.state === "pending") {
      g.push({ type: "heading", text: ctx.t("pairWaitTitle", { name }) }, give(p));
    } else if (p.state === "paired" && Pair.termsToReview(p)) {
      g.push({ type: "adminForm", touch: true, action: "netReadTerms", title: ctx.t("pairTermsChangedTitle", { name }), submitLabel: ctx.t("pairReadTerms"), fields: [hidden(p)] });
    } else if (p.state === "suspended" && RECHECK.has(p.suspendedBy)) {
      const why = { type: "markdown", text: ctx.t(`pairReconfirm_${p.suspendedBy}`) };
      if (workshop) g.push(why, { type: "adminForm", touch: true, action: "netReconfirm", title: ctx.t("pairReconfirmTitle", { name }), submitLabel: ctx.t("pairResume"), fields: [hidden(p), typed] });
      else g.push({ type: "heading", text: ctx.t("pairReconfirmTitle", { name }) }, why, give(p), { type: "adminForm", touch: true, action: "netReconfirm", submitLabel: ctx.t("pairResume"), fields: [hidden(p)] });
    }
  }
  return out;
}

// ── The way of settling (settlement.mjs) ───────────────────────────────────────────────────────────────────────
/** The pairings where this shop is the workshop and that are paired: the ones whose way of settling must be ready here. */
const needsMode = (p) => p.role === "supplier" && p.state === "paired" && typeof p.settlementMode === "string" && Sup.SETTLEMENT_MODES.includes(p.settlementMode);
/** The state of each way of settling the paired shops chose: mode → { state: "ready" | "notReady" | "missing", provider }. Asked only when a pairing needs one. */
export async function settleStates(ctx, pairings) {
  const wanted = [...new Set(pairings.filter(needsMode).map((p) => p.settlementMode))];
  if (!wanted.length) return new Map();
  const list = await Settle.modes(ctx);
  return new Map(await Promise.all(wanted.map(async (m) => [m, await Settle.modeState(ctx, m, list)])));
}
/**
 * One card per way of settling that is NOT ready (nothing when all is ready: R33): which shops wait, why, and the one way to fix it. Missing → « Not configured » and
 * the core's offer to install a module that offers it; installed but not ready → « Degraded » and a link to that module's page. Orders of those shops wait meanwhile.
 */
function settleCards(ctx, pairings, settle) {
  const out = [];
  for (const [mode, s] of settle) {
    if (s.state === "ready") continue;
    const names = pairings.filter((p) => needsMode(p) && p.settlementMode === mode).map((p) => L.clean(p.peerName || hostOf(p.peerUrl), L.LIMITS.name)).join(", ");
    const card = { type: "connection", id: `settle-${mode}`, title: ctx.t("settleCardTitle", { mode: ctx.t(`settle_${mode}`) }), summary: names };
    if (s.state === "missing") out.push({ ...card, state: "notConfigured", reason: ctx.t(`settleReasonMissing_${mode}`), setup: [{ type: "suggestInstall", service: Settle.SERVICE, reason: ctx.t(`settleSuggest_${mode}`) }] });
    else out.push({ ...card, state: "degraded", reason: ctx.t(s.provider?.blocked === "live" ? "settleReasonLive" : "settleReasonNotReady"), primary: { label: ctx.t("settleOpenModule"), href: `/admin/instances/${s.provider.id}` }, edit: { href: `/admin/instances/${s.provider.id}` } });   // one destination: the core shows ONE button (R3)
  }
  return out;
}

/** ONE table of the pairings. The other shop's role is a pill (coloured AND written); the state is a pill; the switch suspends or resumes (no state word: R37). */
function table(ctx, pairings, workshop, settle = new Map()) {
  const shown = pairings.filter((p) => stateOf(p)).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const rows = shown.map((p) => {
    // the card above says « Degraded », why and how to fix it: the row keeps its own state and only says, in its tooltip, that its orders wait (R33: said once)
    const blocked = needsMode(p) && settle.get(p.settlementMode) && settle.get(p.settlementMode).state !== "ready";
    const s = stateOf(p), name = L.clean(p.peerName || hostOf(p.peerUrl), L.LIMITS.name);
    const role = p.role === "supplier" ? { text: ctx.t("pairRole_shop"), badge: "info" } : { text: ctx.t("pairRole_workshop"), badge: "accent" };
    const tip = s.key === "stopped" ? ctx.t(p.role === "supplier" ? "pairStoppedTip_workshop" : "pairStoppedTip_shop") : blocked ? ctx.t("settleRowTip") : "";
    const state = { text: ctx.t(`pairState_${s.key}`), badge: s.tone, ...(tip ? { title: tip } : {}) };
    const switchable = p.state === "paired" || (p.state === "suspended" && !FINAL.has(p.suspendedBy));
    const sw = switchable
      ? { text: "", switch: { on: !p.holds?.self, action: "netSuspend", label: ctx.t("pairSwitchLabel", { name }), onText: ctx.t("pairSwitchOn"), offText: ctx.t("pairSwitchOff") } }
      : "";
    return [{ text: name, title: hostOf(p.peerUrl) }, role, state, sw];
  });
  // The role column exists only while both roles are in the list: the same pill on every line says nothing (R14).
  const mixed = new Set(shown.map((p) => p.role)).size > 1;
  return {
    type: "table", touch: true, columns: [ctx.t("pairColShop"), ...(mixed ? [ctx.t("pairColRole")] : []), ctx.t("pairColState"), ctx.t("pairColActive")], searchable: true, filters: [{ column: mixed ? 2 : 1 }], truncate: [0], pageSize: 50,
    empty: ctx.t(workshop ? "pairEmpty_workshop" : "pairEmpty_shop"), rowIds: shown.map((p) => p.id), rows: mixed ? rows : rows.map(([a, , c, d]) => [a, c, d]),
    rowActions: [{ label: ctx.t("pairEnd"), action: "netEnd", danger: true, inMenu: true, confirm: ctx.t("pairEndConfirm") }],
  };
}
