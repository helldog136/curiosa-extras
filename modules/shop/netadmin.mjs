// Shop (beta): the administration ACTIONS of the shop network (pairing). No screen yet: the actions exist so that the server side can be used and tested;
// the screens (invite, read the terms, approve, suspend) come in a later release. Every action needs the sensitive right `network.pair` (Administration only by
// default), checked by the core before `run` and again here. No tool for an AI assistant exists for any of them.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Pair = await import(`./pairing.mjs${v}`);

const can = (ctx) => typeof ctx.can === "function" && ctx.can("network.pair") === true;
const fail = (ctx, key) => ({ error: ctx.t(key) });
/** The reason codes of pairing.mjs → one sentence each (never the other shop's own words). */
const SAY = {
  single_server: "errNetSingleServer", not_offered: "errNetNotOffered", too_many: "errNetTooMany", link: "errNetLink", address: "errNetAddress", private: "errNetAddress", dns: "errNetAddress",
  peer: "errNetPeer", terms_changed: "errNetTermsChanged", mode: "errNetMode", control: "errNetControl", final: "errNetFinal", closed: "errNetClosed", no_name: "errNetNoName", unknown: "errNetUnknown",
};
const why = (ctx, r) => fail(ctx, SAY[r.reason] ?? "errNetPeer");

export const actions = {
  async netInvite(ctx) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.createInvite(ctx);
    return r.ok ? { ok: ctx.t("netInviteMade", { code: r.code, link: r.link }) } : why(ctx, r);
  },
  async netPreview(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.previewInvite(ctx, values.link, values.code || undefined);
    return r.ok ? { ok: ctx.t("netPreviewRead", { name: r.name, version: r.termsVersion }) } : { errors: { link: why(ctx, r).error } };
  },
  async netJoin(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.requestPairing(ctx, values.link, { codeText: values.code || undefined, termsVersion: values.termsVersion, settlementMode: values.settlementMode });
    return r.ok ? { ok: ctx.t("netJoinSent", { control: r.control }) } : why(ctx, r);
  },
  async netApprove(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.approvePairing(ctx, String(values.id ?? ""), { control: String(values.control ?? "") });
    return r.ok ? { ok: ctx.t("netApproved") } : r.reason === "control" ? { errors: { control: ctx.t("errNetControl") } } : fail(ctx, "errNetUnknown");
  },
  async netEnd(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.endPairing(ctx, String(values.id ?? ""));
    return r.ok ? { ok: ctx.t("netEnded") } : fail(ctx, "errNetUnknown");
  },
  async netSuspend(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const on = values.suspended !== "0";
    const r = await Pair.suspendPairing(ctx, String(values.id ?? ""), on);
    return r.ok ? { ok: ctx.t(on ? "netSuspended" : "netResumed") } : fail(ctx, "errNetUnknown");
  },
  async netReconfirm(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    const r = await Pair.reconfirmPairing(ctx, String(values.id ?? ""), { control: String(values.control ?? "") });
    if (r.ok) return { ok: ctx.t("netResumed") };
    return r.reason === "control" ? { errors: { control: ctx.t("errNetControl") } } : why(ctx, r);
  },
  async netRevokeKey(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightNetwork");
    if (values.confirm !== "on") return { errors: { confirm: ctx.t("errNetRevokeConfirm") } };
    const r = await Pair.revokeKey(ctx);
    return r.ok ? { ok: ctx.t("netRevoked", { count: r.count }) } : why(ctx, r);
  },
};
