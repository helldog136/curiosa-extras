// Shop (beta): the administration ACTIONS of the shop network (pairing). The screens are in pairadmin.mjs (the tab "Paired shops").
// Every action needs the sensitive right `network.pair` (Administration only by default), checked by the core before `run` and again here. No tool for an AI assistant
// exists for any of them. What a person must see once (an invite's code, the link pasted to join) stays in this process's memory for a few minutes (pairadmin.mjs),
// never in the store: the address of the page only carries a random id.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Pair = await import(`./pairing.mjs${v}`);
const PA = await import(`./pairadmin.mjs${v}`);

const can = (ctx) => typeof ctx.can === "function" && ctx.can("network.pair") === true;
const fail = (ctx, key) => ({ error: ctx.t(key) });
/** The reason codes of pairing.mjs → one sentence each (never the other shop's own words). */
const SAY = {
  single_server: "errNetSingleServer", not_offered: "errNetNotOffered", too_many: "errNetTooMany", link: "errNetLink", address: "errNetAddress", private: "errNetAddress", dns: "errNetAddress",
  peer: "errNetPeer", terms_changed: "errNetTermsChanged", mode: "errNetMode", control: "errNetControl", final: "errNetFinal", closed: "errNetClosed", no_name: "errNetNoName", unknown: "errNetUnknown",
};
const why = (ctx, r) => fail(ctx, SAY[r.reason] ?? "errNetPeer");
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
  /** Step 2 of joining: ask, for the terms version that was shown. The control number then shows in the tab, to be given to the workshop. */
  async netJoin(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const token = String(values.token ?? "");
    const j = token ? PA.stashGet(ctx, "join", token) : null;
    if (token && !j) return fail(ctx, "errNetJoinExpired");
    const link = j ? j.link : values.link, codeText = j ? j.code : values.code || undefined, termsVersion = j ? j.preview.termsVersion : values.termsVersion;
    const r = await Pair.requestPairing(ctx, link, { codeText, termsVersion, settlementMode: values.settlementMode });
    if (!r.ok) return r.reason === "mode" ? { errors: { settlementMode: ctx.t("errNetMode") } } : why(ctx, r);
    if (j) PA.stashDrop(ctx, "join", token);
    return { ok: ctx.t("netJoinSent", { control: r.control }), ...(j ? { redirect: PA.HERE } : {}) };
  },
  /** Approve THIS request: the person types the control number shown (compared with the other shop); a different number is an error under the field. */
  async netApprove(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const typed = digits(values.control);
    if (!/^\d{6}$/.test(typed)) return { errors: { control: ctx.t("errNetControl") } };
    const r = await Pair.approvePairing(ctx, id(values), { control: typed });
    return r.ok ? { ok: ctx.t("netApproved") } : r.reason === "control" ? { errors: { control: ctx.t("errNetControl") } } : why(ctx, r);
  },
  /** End a pairing, or refuse a request (the same step: ended here, the other shop is told). */
  async netEnd(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const before = await Pair.getPairing(ctx, id(values));
    const r = await Pair.endPairing(ctx, id(values));
    return r.ok ? { ok: ctx.t(before?.state === "pending" ? "netRefused" : "netEnded") } : fail(ctx, "errNetUnknown");
  },
  /** The switch of a line (`enabled` "1" = running, "0" = suspended), or `suspended` "1"/"0". It SAYS the state wanted: a second click changes nothing more. */
  async netSuspend(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const on = "enabled" in values ? values.enabled === "0" : values.suspended !== "0";
    const r = await Pair.suspendPairing(ctx, id(values), on);
    return r.ok ? { ok: ctx.t(on ? "netSuspended" : r.state === "paired" ? "netResumed" : "netResumedOwn") } : fail(ctx, "errNetUnknown");
  },
  async netReconfirm(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const typed = digits(values.control);
    if (!/^\d{6}$/.test(typed)) return { errors: { control: ctx.t("errNetControl") } };
    const r = await Pair.reconfirmPairing(ctx, id(values), { control: typed });
    if (r.ok) return { ok: ctx.t(r.state === "paired" ? "netResumed" : "netResumedOwn") };
    return r.reason === "control" ? { errors: { control: ctx.t("errNetControl") } } : why(ctx, r);
  },
  async netRevokeKey(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    if (values.confirm !== "on") return { errors: { confirm: ctx.t("errNetRevokeConfirm") } };
    const r = await Pair.revokeKey(ctx);
    return r.ok ? { ok: ctx.t("netRevoked", { count: r.count }) } : why(ctx, r);
  },
};
