// Mollie payments (EXPERIMENTAL prototype): the setup page. Three steps with their state, no key ever shown.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const S = await import(`./service.mjs${v}`);
const { KEY_NAME, keyMode, isLiveKey } = await import(`./lib.mjs${v}`);

export async function adminPanel(ctx) {
  const d = await S.describe(ctx);
  const tick = (ok) => (ok ? "✓" : "○");
  const blocks = [
    { type: "heading", text: ctx.t("title") },
    { type: "banner", tone: d.ready ? "success" : "warning", text: ctx.t(d.ready ? "readyTest" : `problem_${d.problems[0]}`) },
    { type: "markdown", text: [
      ctx.t("step1"),
      `${tick(d.problems.every((p) => p !== "no_key" && p !== "bad_key"))} ${ctx.t("step2")}`,
      `${tick(d.publicSite)} ${ctx.t(d.publicSite ? "siteOk" : "sitePrivate")}`,
    ].join("  \n") },
    { type: "links", items: [{ label: ctx.t("openMollie"), href: "https://www.mollie.com" }] },
    // The access code is kept sealed (ctx.api.secrets), never as a setting: a set code shows as dots, never as an empty field.
    { type: "adminForm", action: "saveKey", submitLabel: ctx.t("saveKey"), fields: [{ name: KEY_NAME, label: ctx.t("keyLabel"), kind: "secret", help: ctx.t("keyHelp"), example: ctx.t("keyExample"), ...(await ctx.api.secrets.has(KEY_NAME) ? { valueHint: "kept" } : { required: true }) }] },
  ];
  const last = (await ctx.api.store.page("tests", { limit: 1 })).items[0];
  if (d.ready && d.mode === "test") {
    blocks.push({ type: "adminForm", action: "testPayment", submitLabel: ctx.t("testPayment"), fields: [{ name: "go", kind: "hidden", value: "1" }] });
    if (last?.data.checkoutUrl) blocks.push({ type: "links", items: [{ label: ctx.t("openTest"), href: last.data.checkoutUrl }] });
  }
  return blocks;
}

export const adminActions = {
  /** Test codes only: a code that starts with live_ is refused with a clear message and is never stored. The message never repeats what was typed. */
  async saveKey(ctx, values) {
    const key = String(values?.[KEY_NAME] ?? "").trim();
    if (!key) return (await ctx.api.secrets.has(KEY_NAME)) ? { ok: ctx.t("keyKept"), redirect: "?" } : { errors: { [KEY_NAME]: ctx.t("errBadKey") } };
    if (isLiveKey(key)) return { errors: { [KEY_NAME]: ctx.t("errLiveKey") } };
    if (keyMode(key) !== "test") return { errors: { [KEY_NAME]: ctx.t("errBadKey") } };
    const r = await ctx.api.secrets.set(KEY_NAME, key);
    if (!r.ok) return { error: ctx.t("errKeySave") };
    return { ok: ctx.t("keySaved"), redirect: "?" };
  },

  /** One test payment of 1.00, only with a test key (never real money). The result is a page to open. */
  async testPayment(ctx) {
    const d = await S.describe(ctx);
    if (!d.ready || d.mode !== "test") return { error: ctx.t("testOnlyTestKey") };
    const base = String(ctx.api.siteUrl ?? "").replace(/\/+$/, "") || "https://example.org";
    const r = await S.createCheckout(ctx, { idempotencyKey: `test:${Date.now()}`, amount: 100, currency: "EUR", description: "Test payment", returnUrl: `${base}/` });
    if (!r.ok) return { error: ctx.t("testFailed") };
    await ctx.api.store.add("tests", { checkoutUrl: r.checkoutUrl, at: Date.now() });
    return { ok: ctx.t("testCreated"), redirect: "?" };
  },
};
