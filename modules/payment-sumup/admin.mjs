// SumUp payments (beta): the setup page. ONE card says where the payment stands (Configured, Degraded or Not configured) with ONE "Edit" button that opens the form
// in a window; no code is ever shown. Only people with the right to change the payment settings see it (the Administration role by default); everyone else sees who can help.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const S = await import(`./service.mjs${v}`);
const { KEY_NAME, MERCHANT_NAME, accessCodeOk, merchantCodeOk } = await import(`./lib.mjs${v}`);

const RIGHT = "payment.edit";
const can = (ctx) => typeof ctx.can === "function" && ctx.can(RIGHT) === true;
const EDIT = "?edit=codes";

/** The state of the payment in the person's words: where it stands, why when it is not fine, and the one thing to do. */
function connectionBlock(ctx, d, hasKey, hasMerchant) {
  const base = { type: "connection", id: "payment", title: ctx.t("title") }, edit = { href: EDIT };
  if (!hasKey || !hasMerchant) return { ...base, state: "notConfigured", reason: ctx.t(hasKey ? "problem_no_merchant" : "problem_no_key"), primary: { label: ctx.t("addCodes"), href: EDIT }, setup: [{ type: "links", items: [{ label: ctx.t("openSumUp"), href: "https://me.sumup.com" }] }] };
  const net = [{ host: "api.sumup.com", label: "SumUp" }];
  // Bancontact has not been tried against SumUp yet (UNVERIFIED in the code): said plainly, in the line of what is configured.
  const summary = ctx.t(d.mode === "live" ? "summaryLive" : "summaryTrial");
  if (!d.ready) return { ...base, edit, state: "degraded", summary, reason: ctx.t(`problem_${d.problems[0]}`), primary: { label: ctx.t(d.problems[0] === "not_live" ? "chooseMode" : "replaceCodes"), href: EDIT }, net };
  // The codes work. Without a public secure address SumUp cannot tell the site about a payment: the shop asks for it itself, a little later.
  if (!d.publicSite) return { ...base, edit, state: "degraded", summary, reason: ctx.t("sitePrivate"), primary: { label: ctx.t("siteSettings"), href: "/admin/settings" }, net };
  return { ...base, edit, state: "configured", summary, net };
}

export async function adminPanel(ctx, { query } = {}) {
  if (!can(ctx)) return [{ type: "markdown", text: ctx.t("reserved") }];
  const q = query && typeof query === "object" ? query : {};
  const d = await S.describe(ctx);
  const hasKey = await ctx.api.secrets.has(KEY_NAME), hasMerchant = await ctx.api.secrets.has(MERCHANT_NAME);
  const blocks = [{ type: "markdown", text: ctx.t("pageIntro") }];
  // The codes are kept sealed (ctx.api.secrets), never as a setting: a set code shows as dots, never as an empty field.
  if (q.edit === "codes") {
    const live = await S.liveOn(ctx);
    blocks.push({ type: "adminForm", presentation: "dialog", action: "saveCodes", cancelHref: "?", title: ctx.t("editTitle"), submitLabel: ctx.t("saveCodes"), fields: [
      { name: KEY_NAME, label: ctx.t("keyLabel"), kind: "secret", help: ctx.t("keyHelp"), example: ctx.t("keyExample"), ...(hasKey ? { valueHint: "kept" } : { required: true }) },
      { name: MERCHANT_NAME, label: ctx.t("merchantLabel"), kind: "secret", help: ctx.t("merchantHelp"), example: ctx.t("merchantExample"), ...(hasMerchant ? { valueHint: "kept" } : { required: true }) },
      { name: "mode", label: ctx.t("modeLabel"), help: ctx.t("modeHelp"), kind: "segmented", value: live ? "live" : "trial", options: [{ value: "trial", label: ctx.t("modeTrial") }, { value: "live", label: ctx.t("modeLive") }] },
      // The confirmation is asked only while real payments are off: it is the one step before they start. TO CONFIRM (owner): the exact wording of the two texts below.
      ...(live ? [] : [{ name: "confirmLive", label: ctx.t("confirmLabel"), help: ctx.t("confirmHelp"), kind: "switch", value: "" }]),
    ] });
  }
  blocks.push(connectionBlock(ctx, d, hasKey, hasMerchant));
  const last = (await ctx.api.store.page("sumupTests", { limit: 1 })).items[0];
  if (d.ready) {
    blocks.push({ type: "adminForm", action: "testPayment", submitLabel: ctx.t("testPayment"), submitStyle: "secondary", fields: [{ name: "confirmReal", label: ctx.t("confirmRealLabel"), help: ctx.t("confirmRealHelp"), kind: "switch", value: "" }] });   // TO CONFIRM (owner): the wording of these two texts
    if (last?.data.checkoutUrl) blocks.push({ type: "links", items: [{ label: ctx.t("openTest"), href: last.data.checkoutUrl }] });
  }
  return blocks;
}

const actions = {
  /** Never stores nonsense; an empty field keeps what is there. The message never repeats what was typed. The mode is saved with the codes; real payments need the confirmation box. */
  async saveCodes(ctx, values) {
    if (!can(ctx)) return { error: ctx.t("reserved") };
    const key = String(values?.[KEY_NAME] ?? "").trim(), merchant = String(values?.[MERCHANT_NAME] ?? "").trim();
    const errors = {};
    if (!key && !(await ctx.api.secrets.has(KEY_NAME))) errors[KEY_NAME] = ctx.t("errBadKey");
    else if (key && !accessCodeOk(key)) errors[KEY_NAME] = ctx.t("errBadKey");
    if (!merchant && !(await ctx.api.secrets.has(MERCHANT_NAME))) errors[MERCHANT_NAME] = ctx.t("errBadMerchant");
    else if (merchant && !merchantCodeOk(merchant)) errors[MERCHANT_NAME] = ctx.t("errBadMerchant");
    const wantLive = values?.mode === "live";
    if (wantLive && !(await S.liveOn(ctx)) && values?.confirmLive !== "on") errors.confirmLive = ctx.t("errConfirm");   // nothing is stored without the confirmation
    if (Object.keys(errors).length) return { errors: errors };
    for (const [name, value] of [[KEY_NAME, key], [MERCHANT_NAME, merchant]]) {
      if (!value) continue;
      const r = await ctx.api.secrets.set(name, value);
      if (!r.ok) return { error: ctx.t("errSave") };
    }
    await S.setLive(ctx, wantLive);
    return { ok: ctx.t("saved") };
  },

  /** One REAL payment of 1.00 EUR (it is charged if paid), only in real-payments mode and only with the confirmation box. The result is a page to open. */
  async testPayment(ctx, values) {
    if (!can(ctx)) return { error: ctx.t("reserved") };
    const d = await S.describe(ctx);
    if (!d.ready) return { error: ctx.t("testNotReady") };
    if (values?.confirmReal !== "on") return { errors: { confirmReal: ctx.t("errConfirmReal") } };   // a real charge: refused on the server without the box
    const base = String(ctx.api.siteUrl ?? "").replace(/\/+$/, "") || "https://example.org";
    const r = await S.createCheckout(ctx, { idempotencyKey: `test:${Date.now()}`, amount: 100, currency: "EUR", description: "Payment of 1.00 EUR", returnUrl: `${base}/` });
    if (!r.ok) return { error: ctx.t("testFailed") };
    await ctx.api.store.add("sumupTests", { checkoutUrl: r.checkoutUrl, at: Date.now() });
    return { ok: ctx.t("testCreated"), redirect: "?" };
  },
};
/** The core checks the right (`payment.edit`, with the right to open the page) before an action runs: a bare function would be for the Administration role only and could not be given to a custom role. */
export const adminActions = Object.fromEntries(Object.entries(actions).map(([name, run]) => [name, { right: RIGHT, run }]));
