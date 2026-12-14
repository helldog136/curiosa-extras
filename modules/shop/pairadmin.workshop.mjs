// Shop (beta): the WORKSHOP side of pairadmin.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). pairadmin.mjs imports this file, re-exports it, and gives it its shared names (wire).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const Sup = await import(`./supplier.mjs${v}`);
const Settle = await import(`./settlement.mjs${v}`);
let hostOf, mdText, stashGet, when;   // from pairadmin.mjs (wire)
export function wire(shared) { ({ hostOf, mdText, stashGet, when } = shared); }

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

export { freshInvite, needsMode, settleCards };
