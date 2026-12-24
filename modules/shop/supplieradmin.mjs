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
const NOA = await import(`./netorderadmin.workshop.mjs${v}`);   // the table « Orders to make » (T-088 T4-3)
const DA = await import(`./designadmin.workshop.mjs${v}`);   // the table « Designs to validate » (T-088 T4-3)

export const TAB = "workshop", RIGHT = "supplier.manage";
export const HERE = `?tab=${TAB}`;
const can = (ctx, right = RIGHT) => typeof ctx.can === "function" && ctx.can(right) === true;
const one = (x) => (typeof x === "string" ? x : Array.isArray(x) ? String(x[0] ?? "") : "");
const fail = (ctx, key) => ({ error: ctx.t(key) });
const segmented = (ctx, prefix, list) => list.map((x) => ({ value: x, label: ctx.t(`${prefix}_${x}`) }));

/** One line that says what the terms are, for the card: the delay and what returns the workshop takes. */
const summaryOf = (ctx, t) => ctx.t("workshopSummary", { days: t.delayDays, returns: ctx.t(`workshopSumReturns_${t.returns}`) });

/**
 * The blocks of the tab « Workshop » (and its windows). The tab groups what the workshop side of the shop does, each part for ITS right (R35): the card of the terms and the
 * list of the products offered for `supplier.manage`; the two tables « Orders to make » and « Designs to validate » (a customer's name and address are one click away)
 * for `network.orders`, once a shop is paired or there is something to show. For a person with none of these nothing is drawn, so the tab disappears.
 */
export async function workshopBlocks(ctx, query) {
  const manage = can(ctx), orders = can(ctx, "network.orders");
  if (!manage && !orders) return [];
  const q = query && typeof query === "object" ? query : {};
  const blocks = [];
  let enabled = false;
  if (manage) {
    const [on, terms] = [await Sup.isEnabled(ctx), await Sup.readTerms(ctx)];
    enabled = on;
    if (one(q.workshop) === "1") blocks.push(await workshopDialog(ctx, enabled, terms));
    blocks.push({ type: "markdown", text: ctx.t("workshopIntro"), tab: TAB });
    const card = { type: "connection", id: "workshop", tab: TAB, title: ctx.t("fWorkshopEnabled") };
    if (enabled && terms) blocks.push({ ...card, state: "configured", summary: summaryOf(ctx, terms), edit: { href: `${HERE}&workshop=1` } });
    // On with no terms saved (the terms were damaged or never written): degraded, with the way to write them.
    else if (enabled) blocks.push({ ...card, state: "degraded", summary: "", reason: ctx.t("workshopNoTerms"), primary: { label: ctx.t("workshopSetUp"), href: `${HERE}&workshop=1`, presentation: "dialog" }, edit: { href: `${HERE}&workshop=1` } });
    else blocks.push({ ...card, state: "notConfigured", summary: "", reason: ctx.t("workshopOff"), primary: { label: ctx.t("workshopSetUp"), href: `${HERE}&workshop=1`, presentation: "dialog" } });
  }
  if (orders) {
    // the shops paired to this workshop: their names for both tables, and the reason to show them while they are still empty (a host that does not answer: none)
    const list = await host.pairingList(ctx);
    const items = list?.ok === true && Array.isArray(list.items) ? list.items : [];
    const names = new Map(items.map((p) => [p.id, Sup.clean(p.peerName || p.host, Sup.LIMITS.name)]));
    blocks.push(...(await NOA.ordersToMake(ctx, names, items.length > 0)), ...(await DA.workshopSection(ctx, names, items.length > 0)));
  }
  if (manage && enabled) blocks.push(...(await offeredBlocks(ctx)));
  return blocks;
}

/**
 * The products offered to other shops (the workshop is on): one table, live search, ONE « Edit » a row (the window of the offer), and the way to offer one more (a page
 * of the products not offered yet, with a search). Nothing while no product is offered and none can be (a host that does not answer: nothing).
 */
async function offeredBlocks(ctx) {
  const [offered, candidates] = [await host.offerList(ctx), await host.offerCandidates(ctx)];
  const items = offered?.ok === true && Array.isArray(offered.items) ? offered.items : [];
  const more = candidates?.ok === true && Array.isArray(candidates.items) && candidates.items.length > 0;
  if (!items.length && !more) return [];
  const blocks = [{ type: "heading", text: ctx.t("workshopOffersTitle"), tab: TAB }];
  if (items.length) blocks.push({
    type: "table", touch: true, tab: TAB, columns: [ctx.t("designColProduct")], searchable: true, truncate: [0], pageSize: 50, rowIds: items.map((p) => p.id),
    rows: items.map((p) => [{ text: clipText(p.title, 80), title: p.title }]),
    rowActions: [{ label: ctx.t("edit"), href: `${HERE}&supplier={id}`, presentation: "dialog" }],
  });
  if (more) blocks.push({ type: "links", touch: true, tab: TAB, items: [{ label: ctx.t("workshopOfferAdd"), href: `${HERE}&offer=1` }] });
  return blocks;
}

/** `?offer=1`: the products not offered yet, a page of its own (a window holds a form only): live search, ONE button a row that opens the window of the offer. */
export async function offerPage(ctx) {
  const back = { type: "links", touch: true, items: [{ label: ctx.t("back"), href: HERE }] };
  if (!can(ctx)) return [{ type: "banner", tone: "warning", text: ctx.t("noRightWorkshop") }, back];
  if (!(await Sup.isEnabled(ctx))) return [{ type: "banner", tone: "warning", text: ctx.t("workshopOffError") }, back];
  const r = await host.offerCandidates(ctx);
  const items = r?.ok === true && Array.isArray(r.items) ? r.items : [];
  return [{ type: "heading", text: ctx.t("workshopOfferPick") }, back, {
    type: "table", touch: true, columns: [ctx.t("designColProduct")], searchable: true, truncate: [0], pageSize: 50, empty: ctx.t("workshopOfferNone"), rowIds: items.map((p) => p.id),
    rows: items.map((p) => [{ text: clipText(p.title, 80), title: p.title }]),
    rowActions: [{ label: ctx.t("workshopOfferChoose"), href: `${HERE}&supplier={id}`, presentation: "dialog" }],
  }];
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
    type: "adminForm", touch: true, presentation: "dialog", action: "saveSupplierProduct", cancelHref: HERE, tab: TAB, title: ctx.t("supplierProductTitle", { name: clipText(p.title, 14) }), submitLabel: ctx.t("saveSupplierProduct"),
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
