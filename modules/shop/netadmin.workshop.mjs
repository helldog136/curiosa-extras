// Shop (beta): the WORKSHOP side of netadmin.mjs (the shop that makes for other shops), moved here unchanged (T-088 lot T1). netadmin.mjs imports this file, re-exports it, and gives it its shared names (wire).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Pair = await import(`./pairing.mjs${v}`);
const PA = await import(`./pairadmin.mjs${v}`);
let can, digits, fail, id, why, wrongNumber;   // from netadmin.mjs (wire)
export function wire(shared) { ({ can, digits, fail, id, why, wrongNumber } = shared); }

export const actions = {
  /** A new invite: its code and link are kept in memory for the page that follows (`?tab=pairings&invite=<id>`), the store keeps a sealed hash only. */
  async netInvite(ctx) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.createInvite(ctx);
    if (!r.ok) return why(ctx, r);
    PA.stashPut(ctx, "invite", r.id, { code: r.code, link: r.link });
    return { ok: ctx.t("netInviteReady"), redirect: `${PA.HERE}&invite=${r.id}` };
  },
  async netCancelInvite(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.cancelInvite(ctx, id(values));
    if (r.ok) PA.stashDrop(ctx, "invite", id(values));
    return r.ok ? { ok: ctx.t("netInviteCancelled") } : fail(ctx, "errNetInviteGone");
  },
  /**
   * Approve THIS request: the workshop never shows the control number; the person types the number the OTHER shop reads to them (compared with the one computed
   * here); a different number is said once, next to the button right under the field.
   */
  async netApprove(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const typed = digits(values.control);
    if (!/^\d{6}$/.test(typed)) return wrongNumber(ctx);
    const r = await Pair.approvePairing(ctx, id(values), { control: typed });
    if (!r.ok) return r.reason === "control" ? wrongNumber(ctx) : why(ctx, r);
    return { ok: ctx.t(r.told ? "netApproved" : "netApprovedLater") };
  },
};
