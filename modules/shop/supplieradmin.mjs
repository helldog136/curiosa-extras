// Shop (beta): the WORKSHOP screens. The tab "Workshop" of the module's page (one sentence, one card: the state and ONE "Edit" button that opens a window with the switch and the terms),
// and, per product, one window "For other shops" reached from the line's menu (the template image and the print zone in view, the product sheet folded).
// Everything here asks for the right "supplier.manage", on the page AND again in every action: the core checks it before an action runs, and the action checks it once more.
// Nothing here reaches the network; the rules (what a terms document or a zone is) are in supplier.mjs.
// Since T-088 T4-2 this file reaches the rest of the shop through the hinge host.mjs only (the contract shop.network: offerRead, offerWrite, shopState); the rules
// and the workshop's own documents (config/supplier, config/supplierTerms) are read with the copies of supplier.mjs in workshop.lib.mjs. A host that does not
// answer gives a clean refusal: the window of a product is not drawn (« Not found »), a save changes nothing and says it failed.
const v = new URL(import.meta.url).search;   // the module's version travels to the neighbour files, so an update never keeps old code in memory
const Sup = await import(`./workshop.lib.mjs${v}`);   // the workshop's plain tools (copies of lib.mjs and supplier.mjs: T-088 T4-2)
const { idOk, clipText } = Sup;
const host = (await import(`./host.mjs${v}`)).host;   // the offer of a product is read and written through the contract shop.network (host.mjs offerRead, offerWrite, T-088 T4-1)

export const TAB = "workshop", RIGHT = "supplier.manage";
export const HERE = `?tab=${TAB}`;
const can = (ctx) => typeof ctx.can === "function" && ctx.can(RIGHT) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
const fail = (ctx, key) => ({ error: ctx.t(key) });
const segmented = (ctx, prefix, list) => list.map((x) => ({ value: x, label: ctx.t(`${prefix}_${x}`) }));

/** One line that says what the terms are, for the card: the delay and what returns the workshop takes. */
const summaryOf = (ctx, t) => ctx.t("workshopSummary", { days: t.delayDays, returns: ctx.t(`workshopSumReturns_${t.returns}`) });

/** The blocks of the tab (and its window). Only for the people with the right: for the others nothing is drawn, not even in the main tab. */
export async function workshopBlocks(ctx, query) {
  if (!can(ctx)) return [];
  const q = query && typeof query === "object" ? query : {};
  const [enabled, terms] = [await Sup.isEnabled(ctx), await Sup.readTerms(ctx)];
  const blocks = [];
  if (one(q.workshop) === "1") blocks.push(await workshopDialog(ctx, enabled, terms));
  blocks.push({ type: "markdown", text: ctx.t("workshopIntro"), tab: TAB });
  const card = { type: "connection", id: "workshop", tab: TAB, title: ctx.t("fWorkshopEnabled") };
  if (enabled && terms) blocks.push({ ...card, state: "configured", summary: summaryOf(ctx, terms), edit: { href: `${HERE}&workshop=1` } });
  // On with no terms saved (the terms were damaged or never written): degraded, with the way to write them.
  else if (enabled) blocks.push({ ...card, state: "degraded", summary: "", reason: ctx.t("workshopNoTerms"), primary: { label: ctx.t("workshopSetUp"), href: `${HERE}&workshop=1`, presentation: "dialog" }, edit: { href: `${HERE}&workshop=1` } });
  else blocks.push({ ...card, state: "notConfigured", summary: "", reason: ctx.t("workshopOff"), primary: { label: ctx.t("workshopSetUp"), href: `${HERE}&workshop=1`, presentation: "dialog" } });
  return blocks;
}

/**
 * The window of the workshop. In view: the switch and three answers (making time, returns, who pays for a return); the VAT answer, the reprint rule and the question of the artwork are folded.
 * Every answer starts from the terms already saved, then from a sensible default; the VAT status starts from what the seller said about the shop, and from nothing else.
 */
async function workshopDialog(ctx, enabled, terms) {
  const t = terms ?? { ...Sup.DEFAULT_TERMS, vatStatus: await vatOfShop(ctx) };
  return {
    type: "adminForm", touch: true, presentation: "dialog", action: "saveWorkshop", cancelHref: HERE, tab: TAB, title: ctx.t("workshopTitle"), submitLabel: ctx.t("saveWorkshop"),
    fields: [
      { name: "enabled", label: ctx.t("fWorkshopEnabled"), kind: "switch", value: enabled ? "on" : "" },
      { name: "delayDays", label: ctx.t("fDelayDays"), kind: "number", min: Sup.DELAY.min, max: Sup.DELAY.max, step: 1, unit: ctx.t("days"), value: String(t.delayDays) },
      { name: "returns", label: ctx.t("fReturns"), kind: "segmented", value: t.returns, options: segmented(ctx, "returns", Sup.RETURNS) },
      { name: "returnCostBy", label: ctx.t("fReturnCostBy"), kind: "segmented", value: t.returnCostBy, options: segmented(ctx, "returnCostBy", Sup.RETURN_COST_BY) },
      { name: "vatStatus", label: ctx.t("fWorkshopVat"), kind: "segmented", value: t.vatStatus ?? "", options: segmented(ctx, "workshopVat", Sup.VAT_STATUSES), folded: true },
      { name: "reprintPolicy", label: ctx.t("fReprint"), kind: "segmented", value: t.reprintPolicy, options: segmented(ctx, "reprint", Sup.REPRINT_POLICIES), folded: true },
      { name: "artworkResponsibility", label: ctx.t("fArtwork"), kind: "segmented", value: t.artworkResponsibility, options: segmented(ctx, "artwork", Sup.ARTWORK_RESPONSIBILITY), folded: true },
      // the ways of settling other shops may choose (« Payment link » is a test-only beta); one field, three choices: one, the other, or both
      { name: "settlementModes", label: ctx.t("fSettleModes"), kind: "segmented", value: t.settlementModes.join(","), options: [...Sup.SETTLEMENT_MODES.map((m) => ({ value: m, label: ctx.t(`settle_${m}`) })), { value: Sup.SETTLEMENT_MODES.join(","), label: ctx.t("settleBoth") }], folded: true },
    ],
  };
}

/** What the seller said about the shop's VAT, as the terms say it (host shopState: supplier.mjs vatFromIdentity), or "" (nothing said, or the host does not answer). */
async function vatOfShop(ctx) {
  const s = await host.shopState(ctx);
  return s?.ok === true && Sup.VAT_STATUSES.includes(s.vatStatus) ? s.vatStatus : "";
}

/** The window of one product: offered or not, the template image and the print zone in view; the product sheet folded. Only while the workshop is on. */
export async function productDialog(ctx, id) {
  if (!can(ctx) || !(await Sup.isEnabled(ctx))) return [];
  const p = idOk(id) ? (await host.offerRead(ctx, { productId: id }))?.product : null;   // the fields of the product the workshop reads (host offerRead)
  if (!p) return [{ type: "banner", tone: "warning", text: ctx.t("notFound") }];
  const s = Sup.supplierOf(p) ?? { offered: false, templateUrl: "", zone: null, gpsr: { material: "", care: "", manufacturer: "" } };
  return [{
    type: "adminForm", touch: true, presentation: "dialog", action: "saveSupplierProduct", cancelHref: "?", title: ctx.t("supplierProductTitle", { name: clipText(p.title, 14) }), submitLabel: ctx.t("saveSupplierProduct"),
    fields: [
      { name: "id", kind: "hidden", value: p.id },
      { name: "offered", label: ctx.t("fOffered"), kind: "switch", value: s.offered ? "on" : "" },
      { name: "template", label: ctx.t("fTemplate"), kind: "gallery", accept: ["image"], max: 1, value: JSON.stringify(s.templateUrl ? [{ src: s.templateUrl }] : []), help: ctx.t("templateHelp") },
      { name: "zone", label: ctx.t("fZone"), value: Sup.zoneText(s.zone ?? Sup.ZONE_DEFAULT), help: ctx.t("zoneHelp") },
      { name: "material", label: ctx.t("fMaterial"), value: s.gpsr.material, example: ctx.t("exMaterial"), folded: true },
      { name: "care", label: ctx.t("fCare"), value: s.gpsr.care, example: ctx.t("exCare"), folded: true },
      { name: "manufacturer", label: ctx.t("fManufacturer"), value: s.gpsr.manufacturer, example: ctx.t("exManufacturer"), folded: true },
    ],
  }];
}

/** The line action of the products list: only for the people with the right, and only while the workshop is on. */
export const rowAction = (ctx, enabled) => (enabled && can(ctx) ? [{ label: ctx.t("supplierAction"), href: "?supplier={id}", presentation: "dialog", inMenu: true }] : []);

export const actions = {
  /** The switch and the terms. Turned off: only the switch changes (the terms stay for later). Turned on: the terms are checked, and the version goes up only when an answer changed. */
  async saveWorkshop(ctx, values) {
    if (!can(ctx)) return fail(ctx, "noRightWorkshop");
    if (values.enabled !== "on") { await Sup.setEnabled(ctx, false); return { ok: ctx.t("saved") }; }
    const stored = await Sup.readTerms(ctx);
    const r = Sup.normaliseTerms(values, stored);
    if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(`errWorkshop_${code}`, { min: Sup.DELAY.min, max: Sup.DELAY.max })])) };
    if (r.changed && !(await Sup.saveTerms(ctx, r.value))) return fail(ctx, "saveFailed");
    if (!(await Sup.setEnabled(ctx, true))) return fail(ctx, "saveFailed");
    return { ok: ctx.t("saved") };
  },
  /** One product: what is offered and the sheet. The template file is kept (claimed) when new and released when it is replaced or removed, like the photos (host.mjs offerWrite). */
  async saveSupplierProduct(ctx, values) {
    if (!can(ctx) || !idOk(values.id)) return fail(ctx, "noRightWorkshop");
    if (!(await Sup.isEnabled(ctx))) return fail(ctx, "workshopOffError");
    // host offerWrite: the product read, the values checked, the new template kept for this shop with the person who clicked (ctx.can, the right above), the
    // offer written, the template replaced or removed released: the same steps as before, in the same order
    const r = await host.offerWrite(ctx, { productId: values.id, values });
    if (r.ok) return { ok: ctx.t("saved") };
    if (r.reason === "unknown") return fail(ctx, "notFound");
    if (r.errors) return { errors: Object.fromEntries(Object.entries(r.errors).map(([k, code]) => [k, ctx.t(`errSupplier_${code}`)])) };
    if (r.reason === "template") return { errors: { template: ctx.t("errPhotoKept") } };
    return fail(ctx, "saveFailed");
  },
};
