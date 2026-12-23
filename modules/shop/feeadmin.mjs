// Shop (beta): the screen of the optional directory: ONE card (a `connection` block), drawn only when a directory is configured and the person may set up the shop. With no
// directory the functions here return nothing at once: no block, no text, no network call. The words of the card are in the files of languages under the keys `fee*`.
// `previewText` is the line that shows the workshop AND the shop that sells what the directory's rule says before a pairing: the figures are read from the signed rule,
// none is written here. The customer of a shop never sees this card, this line, or any word of them (the sentinel test reads every text a visitor can get).
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const L = await import(`./lib.mjs${v}`);
const P = await import(`./feepolicy.mjs${v}`);
const Dir = await import(`./feedir.mjs${v}`);

const can = (ctx, right) => typeof ctx.can === "function" && ctx.can(right) === true;
export const RIGHT = "setup";
const lang = (ctx) => String(ctx.locale ?? "en");

/** The card, or [] (no directory, or a person who cannot set the shop up). "Degraded" says since when and how to fix it; "configured" says when the rule was last checked. */
export async function blocks(ctx, q = {}, now = Date.now()) {
  if (!can(ctx, RIGHT)) return [];
  const h = await Dir.health(ctx, now);
  if (h.state === "off") return [];
  const t = ctx.t, title = t("feeTitle"), again = { label: t("feeCheckAgain"), action: "feeRefresh" }, edit = { href: "?fee=edit" };
  const date = L.dayText(h.since, lang(ctx));
  // the window of « Edit »: one action, no field (the address and the key of the directory are pinned when registering and do not change)
  const dialog = q?.fee === "edit" ? [{ type: "adminForm", presentation: "dialog", action: "feeRefresh", cancelHref: "?", title, submitLabel: t("feeCheckAgain"), fields: [] }] : [];
  if (h.state === "degraded") return [...dialog, { type: "connection", id: "directory", title, state: "degraded", reason: t("feeStale", { date }), primary: again, edit }];
  return [...dialog, { type: "connection", id: "directory", title, state: "configured", summary: t("feeChecked", { date }), edit }];
}

/** The line shown before a pairing, from the rule in force (the newest version held): null with no directory or no rule. */
export async function previewText(ctx) {
  if (!(await Dir.configured(ctx))) return null;
  const doc = P.newest(await Dir.held(ctx));
  if (!doc) return null;
  const percent = new Intl.NumberFormat(lang(ctx), { style: "percent", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(doc.base.rateBp / 10_000);
  return ctx.t("feePreview", { rate: percent, threshold: L.formatMoney(doc.base.thresholdCents, doc.base.currency, lang(ctx)) });
}

export const actions = {
  /** « Check again »: read the rule now. A failure is said where the person clicked. */
  async feeRefresh(ctx) {
    if (!can(ctx, RIGHT)) return { error: ctx.t("noRight") };
    if (!(await Dir.configured(ctx))) return { error: ctx.t("feeRefreshFailed") };
    const r = await Dir.refresh(ctx, Date.now(), { force: true });
    return r.ok ? { ok: ctx.t("feeRefreshed"), redirect: "?" } : { error: ctx.t("feeRefreshFailed") };
  },
};
