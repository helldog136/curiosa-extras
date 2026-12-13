// Shop (beta): the administration ACTIONS of the shop network (pairing). The screens are in pairadmin.mjs (the tab "Paired shops").
// Every action needs the sensitive right `network.pair` (Administration only by default), checked by the core before `run` and again here. No tool for an AI assistant
// exists for any of them. What a person must see once (an invite's code, the link pasted to join) stays in this process's memory for a few minutes (pairadmin.mjs),
// never in the store: the address of the page only carries a random id.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Pair = await import(`./pairing.mjs${v}`);
const PA = await import(`./pairadmin.mjs${v}`);
const Cat = await import(`./netcatalog.mjs${v}`);

const can = (ctx) => typeof ctx.can === "function" && ctx.can("network.pair") === true;
const fail = (ctx, key) => ({ error: ctx.t(key) });
/** The reason codes of pairing.mjs → one sentence each (never the other shop's own words). */
const SAY = {
  single_server: "errNetSingleServer", not_offered: "errNetNotOffered", too_many: "errNetTooMany", link: "errNetLink", address: "errNetAddress", private: "errNetAddress", dns: "errNetAddress",
  peer: "errNetPeer", terms_changed: "errNetTermsChanged", mode: "errNetMode", control: "errNetControl", final: "errNetFinal", closed: "errNetClosed", no_name: "errNetNoName", unknown: "errNetUnknown",
};
const why = (ctx, r) => fail(ctx, SAY[r.reason] ?? "errNetPeer");
/**
 * A wrong control number, said ONCE. The form has this one field with its button right below it: the sentence is the answer next to the button. A field error would be
 * written twice (under the field, and the core's "A field needs fixing" next to the button).
 */
const wrongNumber = (ctx) => fail(ctx, "errNetControl");
/** The six digits as typed: spaces and dashes are ignored ("042 517" is 042517). */
const digits = (x) => String(x ?? "").replace(/[\s-]/g, "");
const id = (values) => String(values.id ?? "");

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
  /** Step 1 of joining: read the workshop's terms behind the link. The link waits in memory; the next page shows the terms and the one button "Ask to pair". */
  async netPreview(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.previewInvite(ctx, values.link, values.code || undefined);
    if (!r.ok) return { errors: { link: why(ctx, r).error } };
    const token = PA.newToken();
    PA.stashPut(ctx, "join", token, { link: String(values.link ?? ""), code: values.code || undefined, preview: { name: r.name, termsVersion: r.termsVersion, terms: r.terms, modes: r.modes } });
    return { ok: ctx.t("netPreviewRead", { name: r.name, version: r.termsVersion }), redirect: `${PA.HERE}&join=${token}` };
  },
  /**
   * Step 2 of joining: ask, for the terms version that was shown. ONLY from the page's form: the `token` it carries is the random id of the terms this person read
   * (kept in this process's memory, 15 minutes). A direct call with a link and no such token asks nothing (the same guard as the page's other steps).
   * The control number then shows in the tab (never in the answer: one place), to be given to the workshop.
   */
  async netJoin(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const token = String(values.token ?? "");
    const j = PA.stashGet(ctx, "join", token);
    if (!j) return fail(ctx, "errNetJoinExpired");
    const r = await Pair.requestPairing(ctx, j.link, { codeText: j.code, termsVersion: j.preview.termsVersion, settlementMode: values.settlementMode });
    if (!r.ok) return r.reason === "mode" ? { errors: { settlementMode: ctx.t("errNetMode") } } : why(ctx, r);
    PA.stashDrop(ctx, "join", token);
    return { ok: ctx.t("netJoinSent"), redirect: PA.HERE };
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
  /** End a pairing, or refuse a request (the same step: ended here). The answer says what is TRUE: told, or ended on this side only. */
  async netEnd(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const before = await Pair.getPairing(ctx, id(values));
    const r = await Pair.endPairing(ctx, id(values));
    if (!r.ok) return fail(ctx, "errNetUnknown");
    const refused = before?.state === "pending";
    return { ok: ctx.t(refused ? (r.told ? "netRefused" : "netRefusedHere") : r.told ? "netEnded" : "netEndedHere") };
  },
  /** The switch of a line (`enabled` "1" = running, "0" = suspended), or `suspended` "1"/"0". It SAYS the state wanted: a second click changes nothing more. */
  async netSuspend(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const on = "enabled" in values ? values.enabled === "0" : values.suspended !== "0";
    const r = await Pair.suspendPairing(ctx, id(values), on);
    if (!r.ok) return fail(ctx, "errNetUnknown");
    if (!r.told) return { ok: ctx.t(on ? "netSuspendedHere" : "netResumedHere") };
    return { ok: ctx.t(on ? "netSuspended" : r.state === "paired" ? "netResumed" : "netResumedOwn") };
  },
  /** Confirm again: the workshop types the number the other shop reads to it; the shop that asked shows its number and resumes with one button. */
  async netReconfirm(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const p = await Pair.getPairing(ctx, id(values));
    const typed = p && p.role !== "supplier" ? String(p.control ?? "") : digits(values.control);
    if (!/^\d{6}$/.test(typed)) return p ? wrongNumber(ctx) : fail(ctx, "errNetUnknown");
    const r = await Pair.reconfirmPairing(ctx, id(values), { control: typed });
    if (r.ok) return { ok: ctx.t(r.state === "paired" ? "netResumed" : "netResumedOwn") };
    return r.reason === "control" ? wrongNumber(ctx) : why(ctx, r);
  },
  /** New terms of a workshop: read them (the page that follows shows them, then ONE button that accepts that version). */
  async netReadTerms(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.readPeerTerms(ctx, id(values));
    if (!r.ok) return why(ctx, r);
    const token = PA.newToken();
    PA.stashPut(ctx, "terms", token, { pairing: id(values), preview: { name: r.name, termsVersion: r.termsVersion, terms: r.terms, modes: r.modes } });
    return { ok: ctx.t("netPreviewRead", { name: r.name, version: r.termsVersion }), redirect: `${PA.HERE}&terms=${token}` };
  },
  /** Accept THE version that was shown (only from the page's form: its token); the quotes of that workshop are then asked again. */
  async netAcceptTerms(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const token = String(values.token ?? "");
    const j = PA.stashGet(ctx, "terms", token);
    if (!j) return fail(ctx, "errNetJoinExpired");
    const r = await Pair.acceptTerms(ctx, j.pairing, j.preview.termsVersion);
    if (!r.ok) return why(ctx, r);
    PA.stashDrop(ctx, "terms", token);
    await Cat.refreshPairing(ctx, j.pairing);
    return { ok: ctx.t("netTermsAccepted"), redirect: PA.HERE };
  },
  async netRevokeKey(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    if (values.confirm !== "on") return { errors: { confirm: ctx.t("errNetRevokeConfirm") } };
    const r = await Pair.revokeKey(ctx);
    return r.ok ? { ok: ctx.t("netRevoked", { count: r.count }) } : why(ctx, r);
  },
};
