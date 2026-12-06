// Mollie payments (EXPERIMENTAL prototype): the setup page. ONE card says where the payment stands (Configured, Degraded or Not configured) with ONE "Edit" button that opens the form
// in a window; no key is ever shown. Only people with the right to change the payment settings see it (the Administration role by default); everyone else sees who can help.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const S = await import(`./service.mjs${v}`);
const { KEY_NAME, keyMode, isLiveKey } = await import(`./lib.mjs${v}`);

const RIGHT = "payment.edit";
const can = (ctx) => typeof ctx.can === "function" && ctx.can(RIGHT) === true;

/** The state of the payment in the person's words: where it stands, why when it is not fine, and the one thing to do. */
function connectionBlock(ctx, d, hasKey) {
  const base = { type: "connection", id: "payment", title: ctx.t("title") }, edit = { href: "?edit=code" };
  if (!hasKey) return { ...base, state: "notConfigured", reason: ctx.t("problem_no_key"), primary: { label: ctx.t("addCode"), href: "?edit=code" }, setup: [{ type: "links", items: [{ label: ctx.t("openMollie"), href: "https://www.mollie.com" }] }] };
  const net = [{ host: "api.mollie.com", label: "Mollie" }];
  if (!d.ready) return { ...base, edit, state: "degraded", summary: ctx.t("summaryTest"), reason: ctx.t(`problem_${d.problems[0]}`), primary: { label: ctx.t("replaceCode"), href: "?edit=code" }, net };
  // The code works. Without a public secure address Mollie cannot tell the site about a payment: the shop asks for it itself, a little later.
  if (!d.publicSite) return { ...base, edit, state: "degraded", summary: ctx.t("summaryTest"), reason: ctx.t("sitePrivate"), primary: { label: ctx.t("siteSettings"), href: "/admin/settings" }, net };
  return { ...base, edit, state: "configured", summary: ctx.t("summaryTest"), net };
}

export async function adminPanel(ctx, { query } = {}) {
  if (!can(ctx)) return [{ type: "markdown", text: ctx.t("reserved") }];
  const q = query && typeof query === "object" ? query : {};
  const d = await S.describe(ctx);
  const hasKey = await ctx.api.secrets.has(KEY_NAME);
  const blocks = [{ type: "markdown", text: ctx.t("pageIntro") }];
  // The access code is kept sealed (ctx.api.secrets), never as a setting: a set code shows as dots, never as an empty field.
  if (q.edit === "code") blocks.push({ type: "adminForm", presentation: "dialog", action: "saveKey", cancelHref: "?", title: ctx.t("editTitle"), submitLabel: ctx.t("saveKey"), fields: [{ name: KEY_NAME, label: ctx.t("keyLabel"), kind: "secret", help: ctx.t("keyHelp"), example: ctx.t("keyExample"), ...(hasKey ? { valueHint: "kept" } : { required: true }) }] });
  blocks.push(connectionBlock(ctx, d, hasKey));
  const last = (await ctx.api.store.page("tests", { limit: 1 })).items[0];
  if (d.ready && d.mode === "test") {
    blocks.push({ type: "adminForm", action: "testPayment", submitLabel: ctx.t("testPayment"), submitStyle: "secondary", fields: [{ name: "go", kind: "hidden", value: "1" }] });
    if (last?.data.checkoutUrl) blocks.push({ type: "links", items: [{ label: ctx.t("openTest"), href: last.data.checkoutUrl }] });
  }
  return blocks;
}

const actions = {
  /** Test codes only: a code that starts with live_ is refused with a clear message and is never stored. The message never repeats what was typed. */
  async saveKey(ctx, values) {
    if (!can(ctx)) return { error: ctx.t("reserved") };
    const key = String(values?.[KEY_NAME] ?? "").trim();
    if (!key) return (await ctx.api.secrets.has(KEY_NAME)) ? { ok: ctx.t("keyKept") } : { errors: { [KEY_NAME]: ctx.t("errBadKey") } };
    if (isLiveKey(key)) return { errors: { [KEY_NAME]: ctx.t("errLiveKey") } };
    if (keyMode(key) !== "test") return { errors: { [KEY_NAME]: ctx.t("errBadKey") } };
    const r = await ctx.api.secrets.set(KEY_NAME, key);
    if (!r.ok) return { error: ctx.t("errKeySave") };
    return { ok: ctx.t("keySaved") };
  },

  /** One test payment of 1.00, only with a test key (never real money). The result is a page to open. */
  async testPayment(ctx) {
    if (!can(ctx)) return { error: ctx.t("reserved") };
    const d = await S.describe(ctx);
    if (!d.ready || d.mode !== "test") return { error: ctx.t("testOnlyTestKey") };
    const base = String(ctx.api.siteUrl ?? "").replace(/\/+$/, "") || "https://example.org";
    const r = await S.createCheckout(ctx, { idempotencyKey: `test:${Date.now()}`, amount: 100, currency: "EUR", description: "Test payment", returnUrl: `${base}/` });
    if (!r.ok) return { error: ctx.t("testFailed") };
    await ctx.api.store.add("tests", { checkoutUrl: r.checkoutUrl, at: Date.now() });
    return { ok: ctx.t("testCreated"), redirect: "?" };
  },
};
/** The core checks the right (`payment.edit`, with the right to open the page) before an action runs: a bare function would be for the Administration role only and could not be given to a custom role. */
export const adminActions = Object.fromEntries(Object.entries(actions).map(([name, run]) => [name, { right: RIGHT, run }]));
